<#
.SYNOPSIS
    Arranca el stack auto-hospedado de la app de gestión de columbarios.

.DESCRIPTION
    Primera vez:
      1. Genera .env con secretos ALEATORIOS (contraseña de Postgres, secreto
         JWT, claves anon/service_role y contraseña del administrador).
      2. Lanza `docker compose up -d --build`.

    Las veces siguientes reutiliza .env tal cual: no se regenera nada y no se
    pierde la contraseña del administrador.

    ¿Por qué el .env se genera AQUÍ y no dentro de los contenedores?
    Porque PostgREST no tiene shell y su imagen no admite fichero de config
    (verificado con postgrest/postgrest:v16.6: PGRST_CONFIG no se lee), así
    que el secreto JWT tiene que existir antes de que arranque compose.

.PARAMETER Puerto
    Puerto HTTP en el que se servirá la app. Por defecto 8080.

.PARAMETER Municipio
    Nombre que aparece en la cabecera de la app.

.EXAMPLE
    .\arrancar.ps1
    .\arrancar.ps1 -Puerto 3000 -Municipio "Villanúa de Jaca"
#>
[CmdletBinding()]
param(
    [int]$Puerto = 8080,
    [string]$Municipio = "Cementerio Municipal de TU-MUNICIPIO",
    [switch]$Reconstruir
)

$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $raiz

# ── Utilidades ────────────────────────────────────────────────────────────────

function Convertir-Base64Url([byte[]]$Bytes) {
    [Convert]::ToBase64String($Bytes).TrimEnd("=").Replace("+", "-").Replace("/", "_")
}

function Nuevo-Secreto([int]$Longitud = 48) {
    $bytes = New-Object byte[] $Longitud
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }

    # Base64 URL-safe sin relleno. IMPRESCINDIBLE: este valor se incrusta tal
    # cual dentro de una URI (postgres://usuario:clave@host:5432/base) y con
    # un `+` o un `/` GoTrue y PostgREST fallan al analizarla con algo tan
    # críptico como "invalid port ... after host". La primera versión generó
    # una clave con `/` y el stack entero no arrancó.
    [Convert]::ToBase64String($bytes).TrimEnd("=").Replace("+", "-").Replace("/", "_")
}

function Nueva-Clave([int]$Longitud = 20) {
    # Sin caracteres ambiguos (0/O, 1/l/I) para que se pueda teclear a mano.
    $alfabeto = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    -join (1..$Longitud | ForEach-Object { $alfabeto[(Get-Random -Minimum 0 -Maximum $alfabeto.Length)] })
}

function Nuevo-Jwt([string]$Secreto, [string]$Rol) {
    # Segundos desde epoch. `Get-Date -UFormat %s` no es fiable en PowerShell 5.1.
    $epoch = [datetime]::new(1970, 1, 1, 0, 0, 0, [DateTimeKind]::Utc)
    $ahora = [int](([datetime]::UtcNow - $epoch).TotalSeconds)

    $payload = '{"role":"' + $Rol + '","iss":"supabase","iat":' + $ahora + ',"exp":4102444800}'
    $cabecera = Convertir-Base64Url ([Text.Encoding]::UTF8.GetBytes('{"alg":"HS256","typ":"JWT"}'))
    $cuerpo = Convertir-Base64Url ([Text.Encoding]::UTF8.GetBytes($payload))

    # OJO: `New-Object Tipo($byte[])` en PS 5.1 deshace el array y falla con
    # "no hay sobrecarga para N argumentos". Se crea sin clave y se asigna
    # después, que es una vinculación directa a byte[].
    $hmac = [System.Security.Cryptography.HMACSHA256]::new()
    try {
        $hmac.Key = [Text.Encoding]::UTF8.GetBytes($Secreto)
        $firma = Convertir-Base64Url ($hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes("$cabecera.$cuerpo")))
    } finally { $hmac.Dispose() }

    "$cabecera.$cuerpo.$firma"
}

function Escribir-Env([string]$Ruta, [string]$Contenido) {
    # Sin BOM: Docker Compose espera .env en ASCII/UTF-8 plano.
    [System.IO.File]::WriteAllText($Ruta, $Contenido, (New-Object System.Text.UTF8Encoding($false)))
}

function Actualizar-EnvClave([string]$Ruta, [string]$Clave, [string]$Valor) {
    # -Puerto y -Municipio solo se usaban al GENERAR .env, así que en un
    # despliegue ya existente se ignoraban en silencio: el usuario cambiaba el
    # puerto y la app seguía en el viejo. Ahora se reescribe la clave.
    $contenido = [System.IO.File]::ReadAllText($Ruta)

    # `$` es especial en la cadena de sustitución de Regex.Replace: escaparlo
    # para que un nombre con ese carácter no rompa la sustitución.
    $valorSeguro = $Valor.Replace('$', '$$')

    if ($contenido -match "(?m)^$Clave=") {
        $contenido = [regex]::Replace($contenido, "(?m)^$Clave=.*$", "$Clave=$valorSeguro")
    } else {
        $contenido = $contenido.TrimEnd() + "`r`n$Clave=$Valor`r`n"
    }

    Escribir-Env $Ruta $contenido
}

# ── Comprobaciones previas ───────────────────────────────────────────────────

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Host "No se encuentra Docker. Instala Docker Desktop: https://www.docker.com/products/docker-desktop/" -ForegroundColor Red
    exit 1
}

# OJO con $ErrorActionPreference = 'Stop' + `2>$null` en un comando nativo:
# PowerShell 5.1 convierte el stderr en un error terminante y el script moría
# AQUÍ, sin llegar a imprimir el aviso de abajo. Ese aviso es justo lo que
# necesita ver alguien que acaba de instalar Docker y no lo tiene abierto, así
# que solo se silencia la comprobación.
$ErrorActionPreference = "SilentlyContinue"
docker info --format "{{.ServerVersion}}" 2>$null | Out-Null
$dockerOk = $LASTEXITCODE -eq 0
$ErrorActionPreference = "Stop"

if (-not $dockerOk) {
    Write-Host ""
    Write-Host "  Docker no está arrancado." -ForegroundColor Red
    Write-Host ""
    Write-Host "  1. Busca el icono de la ballena de Docker en la bandeja" -ForegroundColor Yellow
    Write-Host "     (abajo a la derecha, junto al reloj)." -ForegroundColor Yellow
    Write-Host "  2. Si no está, ábrelo desde el menú Inicio: 'Docker Desktop'." -ForegroundColor Yellow
    Write-Host "  3. Espera a que la ballena deje de moverse (unos 30 segundos)." -ForegroundColor Yellow
    Write-Host "  4. Vuelve a lanzar este mismo script." -ForegroundColor Yellow
    Write-Host ""
    Write-Host "  Si Docker no está instalado: https://www.docker.com/products/docker-desktop/" -ForegroundColor DarkGray
    Write-Host ""
    exit 1
}

# ── .env ─────────────────────────────────────────────────────────────────────

$rutaEnv = Join-Path $raiz ".env"

if (Test-Path $rutaEnv) {
    Write-Host ""
    Write-Host "  .env ya existe: se reutiliza (no se regeneran los secretos)." -ForegroundColor Green
    Write-Host "  Para rotarlos, borra .env y vuelve a lanzar este script." -ForegroundColor DarkGray

    # Aplicar los parámetros que se hayan pasado a mano en ESTE lanzamiento.
    $parametros = @()
    if ($PSBoundParameters.ContainsKey("Puerto")) {
        Actualizar-EnvClave $rutaEnv "PUERTO_HTTP" "$Puerto"
        $parametros += "puerto -> $Puerto"
    }
    if ($PSBoundParameters.ContainsKey("Municipio")) {
        Actualizar-EnvClave $rutaEnv "MUNICIPIO" $Municipio
        $parametros += "municipio -> $Municipio"
    }
    if ($parametros.Count -gt 0) {
        Write-Host "  Actualizado: $($parametros -join '  |  ')" -ForegroundColor Cyan
    }

    # POSTGRES_PASSWORD se incrusta dentro de una URI de conexión, así que no
    # puede llevar caracteres de URI. Si alguien lo editó a mano con un `/` o
    # un `+`, el fallo posterior es un "invalid port ... after host" imposible
    # de leer. Mejor avisar aquí, donde la solución es evidente.
    $lineaPass = Get-Content $rutaEnv | Where-Object { $_ -match "^POSTGRES_PASSWORD=" } | Select-Object -First 1
    if ($lineaPass) {
        $valorPass = $lineaPass.Substring("POSTGRES_PASSWORD=".Length)
        if ($valorPass -notmatch '^[A-Za-z0-9\-_]+$') {
            Write-Host ""
            Write-Host "  ERROR: POSTGRES_PASSWORD en .env contiene caracteres que rompen" -ForegroundColor Red
            Write-Host "         la conexión (postgres://usuario:clave@host:5432/base)." -ForegroundColor Red
            Write-Host "         Debe ser solo letras, dígitos, guion y guion bajo." -ForegroundColor Red
            Write-Host "         Borra .env y vuelve a lanzar este script para regenerarlo." -ForegroundColor Red
            exit 1
        }
    }
} else {
    Write-Host ""
    Write-Host "  Generando .env con secretos aleatorios..." -ForegroundColor Cyan

    $postgresPassword = Nuevo-Secreto 32
    $jwtSecret = Nuevo-Secreto 48
    $anonKey = Nuevo-Jwt $jwtSecret "anon"
    $serviceKey = Nuevo-Jwt $jwtSecret "service_role"
    $adminPassword = Nueva-Clave 16

    $contenido = @"
# Generado por arrancar.ps1 el $(Get-Date -Format 'yyyy-MM-dd HH:mm').
# NO commitear: .env ya está en .gitignore. Contiene secretos reales.

# ── Base de datos ────────────────────────────────────────────────────────
POSTGRES_PASSWORD=$postgresPassword
POSTGRES_HOST=db
POSTGRES_DB=postgres
POSTGRES_PORT=5432

# ── Seg JWT (HS256) ──────────────────────────────────────────────────────
# De él se derivan las dos claves de abajo. Cambiarlo invalida todas las
# sesiones y obliga a regenerar ANON_KEY y SERVICE_ROLE_KEY.
JWT_SECRET=$jwtSecret
JWT_EXPIRY=3600

# Claves API firmadas con JWT_SECRET. ANON_KEY es pública (va al navegador);
# SERVICE_ROLE_KEY pasa de administrador y NUNCA debe salir del servidor.
ANON_KEY=$anonKey
SERVICE_ROLE_KEY=$serviceKey

# ── URL pública ──────────────────────────────────────────────────────────
# Debe ser una URL que el NAVEGADOR resuelva, no el nombre del contenedor.
SUPABASE_PUBLIC_URL=http://localhost:$Puerto
SITE_URL=http://localhost:$Puerto
ADDITIONAL_REDIRECT_URLS=

# ── Municipio ────────────────────────────────────────────────────────────
MUNICIPIO=$Municipio

# ── Primer usuario administrador ─────────────────────────────────────────
# La app NO tiene pantalla de registro: sin este usuario no se puede entrar.
ADMIN_EMAIL=admin@ayuntamiento.es
ADMIN_PASSWORD=$adminPassword

# ── Puerto del proxy ─────────────────────────────────────────────────────
PUERTO_HTTP=$Puerto
"@

    Escribir-Env $rutaEnv $contenido
    Write-Host "  Escrito: $rutaEnv" -ForegroundColor Green
}

# ── Arranque ────────────────────────────────────────────────────────────────

Write-Host ""
Write-Host "  Construyendo y levantando el stack..." -ForegroundColor Cyan

$argumentos = @("compose", "up", "-d", "--build")
if ($Reconstruir) { $argumentos += "--force-recreate" }
docker @argumentos

if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "  El arranque ha fallado. Últimos registros:" -ForegroundColor Red
    docker compose logs --tail 40
    exit 1
}

# ── Resumen ─────────────────────────────────────────────────────────────────

$envPares = @{}
Get-Content $rutaEnv | Where-Object { $_ -match "^[A-Z_]+=" } | ForEach-Object {
    $k, $v = $_.Split("=", 2)
    $envPares[$k] = $v
}

$puertoEfectivo = if ($envPares.ContainsKey("PUERTO_HTTP")) { $envPares["PUERTO_HTTP"] } else { "8080" }

Write-Host ""
Write-Host "  ============================================================" -ForegroundColor Green
Write-Host "  ARRANCADO"
Write-Host "  ============================================================"
Write-Host "  Web:        http://localhost:$puertoEfectivo"
Write-Host ""
Write-Host "  Administrador:"
Write-Host "      $($envPares['ADMIN_EMAIL'])"
Write-Host "      $($envPares['ADMIN_PASSWORD'])"
Write-Host ""
Write-Host "  Guardado en: $rutaEnv"
Write-Host "  ============================================================"
Write-Host ""
Write-Host "  Para parar:        docker compose down" -ForegroundColor DarkGray
Write-Host "  Para borrar todo:  docker compose down -v" -ForegroundColor DarkGray
Write-Host "  Ver los logs:      docker compose logs -f" -ForegroundColor DarkGray
Write-Host ""
