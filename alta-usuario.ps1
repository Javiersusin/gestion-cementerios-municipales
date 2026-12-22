<#
.SYNOPSIS
    Da de alta, baja o lista usuarios de la app desplegada con Docker.

.DESCRIPTION
    La app no tiene pantalla de registro (y el registro público está
    desactivado a propósito), así que las cuentas se crean desde aquí, que
    habla con la API de administración de GoTrue dentro de la red del compose.

    Se usa el contenedor `db` como trampolín porque es el único que trae
    `curl` y está siempre en marcha: la imagen de GoTrue no lo lleva y su
    `wget` (busybox) ni siquiera sabe hacer DELETE.

.PARAMETER Email
    Correo del usuario a crear.

.PARAMETER Password
    Contraseña a asignar. Si se omite se genera una aleatoria y se imprime:
    hay que comunicársela a la persona y cambiarla después.

.PARAMETER Listar
    Muestra los usuarios existentes y termina.

.PARAMETER Borrar
    Correo del usuario a eliminar. Pierde el acceso de inmediato.

.EXAMPLE
    .\alta-usuario.ps1 -Listar
    .\alta-usuario.ps1 -Email ana@ayuntamiento.es
    .\alta-usuario.ps1 -Email ana@ayuntamiento.es -Password "MiClave123"
    .\alta-usuario.ps1 -Borrar ana@ayuntamiento.es
#>
[CmdletBinding(DefaultParameterSetName = "Alta")]
param(
    [Parameter(ParameterSetName = "Alta", Mandatory = $true)]
    [string]$Email,

    [Parameter(ParameterSetName = "Alta")]
    [string]$Password,

    [Parameter(ParameterSetName = "Listar", Mandatory = $true)]
    [switch]$Listar,

    [Parameter(ParameterSetName = "Borrar", Mandatory = $true)]
    [string]$Borrar
)

$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $raiz

# ── Utilidades ────────────────────────────────────────────────────────────────

function Nueva-Clave([int]$Longitud = 16) {
    # Sin caracteres ambiguos (0/O, 1/l/I) para que se pueda teclear a mano.
    $alfabeto = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    -join (1..$Longitud | ForEach-Object { $alfabeto[(Get-Random -Minimum 0 -Maximum $alfabeto.Length)] })
}

function Leer-Env {
    $ruta = Join-Path $raiz ".env"
    if (-not (Test-Path $ruta)) {
        Write-Host "No existe .env. Ejecuta primero .\arrancar.ps1" -ForegroundColor Red
        exit 1
    }
    $pares = @{}
    Get-Content $ruta | Where-Object { $_ -match "^[A-Z_]+=" } | ForEach-Object {
        $k, $v = $_.Split("=", 2)
        $pares[$k] = $v
    }
    if (-not $pares.ContainsKey("SERVICE_ROLE_KEY")) {
        Write-Host ".env no contiene SERVICE_ROLE_KEY. Ejecuta .\arrancar.ps1" -ForegroundColor Red
        exit 1
    }
    $pares
}

# Llama a la API de administración de GoTrue a través del contenedor `db`.
# El cuerpo viaja en base64: así evitamos comillas anidadas, que PowerShell 5.1
# y `sh -c` interpretan de forma distinta y rompen la petición (se comprobó:
# un JSON directo devolvía 400 Bad Request).
function Llamar-Admin([string]$Metodo, [string]$Ruta, [object]$Cuerpo = $null, [switch]$Crudo) {
    $pares = Leer-Env
    $clave = $pares["SERVICE_ROLE_KEY"]

    $b64 = ""
    if ($null -ne $Cuerpo) {
        $json = $Cuerpo | ConvertTo-Json -Compress
        $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json))
    }

    $orden = "curl -s -X $Metodo http://auth:9999$Ruta -H 'Authorization: Bearer $clave'"
    if ($b64) { $orden += " -H 'Content-Type: application/json' -d @-" }
    if ($Crudo) { $orden += " -w '\n%{http_code}'" }

    $salida = if ($b64) {
        docker compose exec -T db sh -c "printf '%s' $b64 | base64 -d | $orden"
    } else {
        docker compose exec -T db sh -c $orden
    }

    if ($LASTEXITCODE -ne 0) {
        Write-Host "No se pudo contactar con el servicio de autenticación." -ForegroundColor Red
        Write-Host "¿Está el stack en marcha? (`docker compose ps`)" -ForegroundColor Yellow
        exit 1
    }
    $salida
}

# ── Comprobación previa ───────────────────────────────────────────────────────

docker info --format "{{.ServerVersion}}" 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host "El demonio de Docker no está arrancado." -ForegroundColor Red
    exit 1
}

# ── Listar ────────────────────────────────────────────────────────────────────

if ($Listar) {
    $salida = Llamar-Admin "GET" "/admin/users"
    try {
        $usuarios = ($salida | Out-String | ConvertFrom-Json).users
    } catch {
        Write-Host "Respuesta inesperada de GoTrue:" -ForegroundColor Red
        Write-Host ($salida | Out-String)
        exit 1
    }
    Write-Host ""
    Write-Host "  Usuarios ($($usuarios.Count)):" -ForegroundColor Cyan
    $usuarios | Sort-Object email | ForEach-Object { Write-Host "    - $($_.email)" }
    Write-Host ""
    exit 0
}

# ── Borrar ────────────────────────────────────────────────────────────────────

if ($Borrar) {
    $salida = Llamar-Admin "GET" "/admin/users"
    $usuarios = ($salida | Out-String | ConvertFrom-Json).users
    $objetivo = $usuarios | Where-Object { $_.email -eq $Borrar } | Select-Object -First 1

    if (-not $objetivo) {
        Write-Host "No existe ningún usuario con el correo $Borrar" -ForegroundColor Red
        exit 1
    }

    $respuesta = Llamar-Admin "DELETE" "/admin/users/$($objetivo.id)" -Crudo
    $codigo = ($respuesta | Select-Object -Last 1)

    if ($codigo -eq "200" -or $codigo -eq "204") {
        Write-Host ""
        Write-Host "  Usuario eliminado: $Borrar" -ForegroundColor Green
        Write-Host "  Ya no puede iniciar sesión." -ForegroundColor DarkGray
        Write-Host ""
    } else {
        Write-Host "GoTrue devolvió HTTP $codigo al borrar." -ForegroundColor Red
        Write-Host ($respuesta | Out-String)
        exit 1
    }
    exit 0
}

# ── Alta ──────────────────────────────────────────────────────────────────────

$clave = if ($Password) { $Password } else { Nueva-Clave 16 }
$generada = -not $Password

$cuerpo = @{
    email         = $Email
    password      = $clave
    email_confirm = $true
}

$salida = Llamar-Admin "POST" "/admin/users" $cuerpo -Crudo
$codigo = ($salida | Select-Object -Last 1)

if ($codigo -eq "200" -or $codigo -eq "201") {
    Write-Host ""
    Write-Host "  ============================================================" -ForegroundColor Green
    Write-Host "  Usuario creado"
    Write-Host "  ============================================================"
    Write-Host "      $Email"
    Write-Host "      $clave"
    Write-Host ""
    if ($generada) {
        Write-Host "  Contraseña generada: comunícasela y pide que la cambie." -ForegroundColor Yellow
    }
    Write-Host "  ============================================================"
    Write-Host ""
} elseif ($codigo -eq "422") {
    Write-Host ""
    Write-Host "  Ya existía un usuario con el correo $Email (no se toca su contraseña)." -ForegroundColor Yellow
    Write-Host "  Para cambiar la contraseña, bórralo y vuelve a darlo de alta." -ForegroundColor DarkGray
    Write-Host ""
} else {
    Write-Host "GoTrue devolvió HTTP $codigo al crear el usuario." -ForegroundColor Red
    Write-Host ($salida | Out-String)
    exit 1
}
