# Guía de instalación desde cero

# Paso 1 · Instalar Docker Desktop

Docker es el programa que hace que la app funcione sin tener que instalar nada
más. Es gratuito para uso personal y en ayuntamientos.

### 1.1 Descárgalo

Abre el navegador y ve a:

```
https://www.docker.com/products/docker-desktop/
```

Haz clic en **Download for Windows** y espera a que se descargue el fichero.

### 1.2 Instálalo

1. Abre el fichero que se ha descargado (suele estar en `Descargas`).
2. Si Windows te pregunta *"¿Quieres permitir que esta aplicación haga cambios
   en tu dispositivo?"*, pulsa **Sí**.
3. En las pantallas del asistente, **déjalo todo como viene** y pulsa
   **Aceptar** / **Next** / **Install**.
4. Espera. Al terminar, puede pedirte **reiniciar el PC**. Hazlo.

### 1.3 Comprueba que funciona

Después de reiniciar:

1. Abre el menú **Inicio** y escribe `Docker Desktop`.
2. Ábrelo.
3. Espera unos 30 segundos. En la esquina inferior derecha del escritorio
   (junto al reloj) debe aparecer **una ballena con unos cubos**.
4. Cuando la ballena **deje de moverse**, Docker está listo.

---

# Paso 2 · Descargar el proyecto

### 2.1 Baja los ficheros

Ve al proyecto en GitHub:

```
https://github.com/Javiersusin/gestion-cementerios-municipales
```

1. En el selector de ramas, elige **openresource**.
2. Pulsa el botón verde **<> Code**.
3. Elige **Download ZIP**.
4. Se descargará un fichero `gestion-cementerios-municipales-openresource.zip`.

### 2.2 Descomprímelo

1. Ve a tu carpeta `Descargas`.
2. Clic derecho sobre el ZIP → **Extraer todo** → **Extraer**.
3. Mueve la carpeta resultante a un sitio sencillo, por ejemplo directamente a
   la raíz del disco `C:\`:

```
C:\gestion-cementerios-municipales
```

---

# Paso 3 · Arrancar la app

### 3.1 Abre la ventana de comandos

1. Abre el **Explorador de archivos** y abre la carpeta del proyecto
   (`C:\gestion-cementerios-municipales`).
2. Haz clic derecho con el ratón.
3. Pulsa: Abrir en Terminal
4. Pulsa **Enter**.



### 3.2 Escribe el comando de arranque

Copia y pega este comando y pulsa **Enter**:

```powershell
.\arrancar.ps1
```
**Al terminar** debe aparecer un recuadro verde parecido a este:

```
  ============================================================
  ARRANCADO
  ============================================================
  Web:        http://localhost:8080

  Administrador:
      admin@ayuntamiento.es
      RpxkrfEHCy8xVWCM

  Guardado en: C:\gestion-cementerios-municipales\.env
  ============================================================
```

---

# Paso 4 · Entrar en la app

1. Abre tu navegador (Chrome, Edge, Firefox…).
2. Escribe en la barra de direcciones:

```
http://localhost:8080
```

3. Pulsa Enter.
4. Introduce:
   - **Correo:** `admin@ayuntamiento.es`
   - **Contraseña:** la que te imprimió el comando del paso 3.
5. Pulsa **Sign in** / **Entrar**.

Ya estás dentro.

> Si algún día olvidas la contraseña, está guardada en el fichero `.env` de la
> carpeta del proyecto. Ábrelo con el **Bloc de notas** (clic derecho → Abrir
> con → Bloc de notas) y busca la línea `ADMIN_PASSWORD=`.

---

# Uso diario



1. **Comprueba que Docker Desktop está abierto**. Si no lo está, ábrelo.
2. Abre el navegador y ve a `http://localhost:8080`.
3. Entra con tu usuario.

### Si un día NO carga

En la ventana de comandos, dentro de la carpeta del proyecto, ejecuta:

```powershell
.\arrancar.ps1
```

---

# Parar la app

Si quieres dejarla de usar temporalmente, en la ventana de comandos:

```powershell
docker compose down
```

**Tus datos NO se borran.** Para volver a ponerla en marcha, repite el paso 3.

---

# Copias de seguridad

### Lo que se hace solo

El sistema crea una copia de la base de datos:

- **Cada vez que arrancas**, una copia inmediata.
- **Todos los días a las 03:00**, otra.
- Se conservan **30 días**; las más antiguas se borran solas.

Cada uno pesa ~22 KB, así que un mes entero ocupa menos de 1 MB.

### Lo que SÍ debes hacer tú

Las copias viven **en la misma máquina que los datos**. Si se estropea el PC,
se pierden los dos a la vez. Saca una copia fuera de vez en cuando:

```powershell
docker compose cp backup:/backups .\respaldos
```

Se creará una carpeta `respaldos` dentro del proyecto con todos los ficheros.
Cópiala a un **pen drive, disco externo o nube**.

### Restaurar una copia

Solo si has perdido datos o necesitas volver a un momento anterior. Es el
único procedimiento algo técnico de esta guía: **si no te sientes cómodo,
pide ayuda técnica**.

En la ventana de comandos, dentro de la carpeta del proyecto, pega estos
bloques **uno a uno**, esperando a que cada termine:

**1. Ver qué copias tienes:**

```powershell
docker compose exec backup ls /backups/
```

Anota el nombre de la que quieras restaurar, por ejemplo
`postgres-20261124T121632Z.sql.gz`.

**2. Parar la parte que escribe datos:**

```powershell
docker compose stop app rest auth
```

**3. Meter la copia en la base de datos** (sustituye el nombre por el tuyo):

```powershell
docker compose exec -T backup sh -c "gunzip -c /backups/postgres-20261124T121632Z.sql.gz" | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres
```

**4. Rearreglar permisos y usuarios:**

```powershell
docker compose run -T --rm init
```

**5. Volver a arrancar:**

```powershell
docker compose up -d
```

> El paso **4 no es opcional**: sin él, la app puede quedarse sin permisos
> para leer o escribir.

---

# Personalizar el nombre del municipio (2 opciones)

1. En la ventana de comandos, dentro de la carpeta del proyecto:

```powershell
.\arrancar.ps1 -Municipio "Cementerio Municipal de Villanúa"
```

2. También puedes cambiarlo dentro de la propia app: haz clic en el nombre de la
cabecera, escríbelo y pulsa Enter.

---

# Añadir y quitar usuarios

La app **no tiene registro público** (nadie puede crear su cuenta desde la
pantalla de login): las cuentas las da de alta el gestor.

```powershell
.\alta-usuario.ps1 -Listar                              # ver quién tiene cuenta
.\alta-usuario.ps1 -Email ana@ayuntamiento.es           # dar de alta
.\alta-usuario.ps1 -Borrar ana@ayuntamiento.es          # dar de baja
```

En la alta se imprime una contraseña: comunícasela a la persona. Al borrar una
cuenta, esa persona **pierde el acceso de inmediato**.

---

# Actualizar la app

1. Reemplaza el contenido de la carpeta por el nuevo (guarda antes el fichero
   `.env`, es el único que no debe cambiarse).
2. Ejecuta:

```powershell
.\arrancar.ps1 -Reconstruir
```

---

# Usar la app desde otros equipos o con dominio

### Opción A · Dentro de la red del ayuntamiento (sin dominio)

Si quieres que varios PC de la oficina accedan a la app desde un servidor
compartido:

1. Descubre la IP del PC donde está la app (por ejemplo `192.168.1.50`).
2. En el fichero `.env`, cambia la línea `SUPABASE_PUBLIC_URL`:

```ini
SUPABASE_PUBLIC_URL=http://192.168.1.50:8080
```

3. Reaplica:

```powershell
docker compose up -d
```

Los demás PC abrirán `http://192.168.1.50:8080`.

Dos cosas a comprobar:

- **El cortafuegos** tiene que dejar pasar el puerto 8080 en el PC servidor.
  Si Windows pregunta al arrancar, permite la app en redes privadas.
- **La IP tiene que ser fija.** Si el router cambia la IP, los demás PC
  dejarán de conectar. Se fija en el router o en la configuración de red del
  PC servidor.

> ⚠️ Esto va **sin cifrado**. Solo házlo en una red interna de confianza
> (el PC del ayuntamiento, no una red abierta de visitas).

### Opción B · Con dominio propio y HTTPS

Caddy (el componente que recibe las peticiones) obtiene y renueva el
certificado de Let's Encrypt **solo**, sin tocar nada más.

1. Edita el fichero `docker/Caddyfile` y sustituye el `:80` por tu dominio:

   ```
   ayuntamiento.example.com {
       handle_path /auth/v1/* { reverse_proxy auth:9999 }
       handle_path /rest/v1/* { reverse_proxy rest:3000 }
       handle               { reverse_proxy app:80 }
   }
   ```

2. Edita `compose.yaml` y añade el puerto 443 en el servicio `caddy`:

   ```yaml
       ports:
         - "${PUERTO_HTTP:-8080}:80"
         - "443:443"
   ```

3. En `.env`:

```ini
SUPABASE_PUBLIC_URL=https://ayuntamiento.example.com
SITE_URL=https://ayuntamiento.example.com
PUERTO_HTTP=80
```

4. Aplica:

```powershell
docker compose up -d
```

El dominio tiene que apuntar a esta máquina (registro DNS) y los puertos 80 y
443 tienen que estar abiertos en el cortafuegos.

---

# Problemas frecuentes

| Qué ves | Qué significa | Qué hacer |
| --- | --- | --- |
| *"running scripts is disabled"* | Windows bloquea la ejecución de scripts | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` y vuelve a lanzar |
| *"el archivo no está firmado digitalmente"* | Windows marca los ficheros descargados de internet | `Get-ChildItem *.ps1 \| Unblock-File` y vuelve a lanzar |
| *"Docker no está arrancado"* | Docker Desktop no está abierto | Ábrelo desde el menú Inicio y espera a que la ballena se quede quieta |
| No abre `localhost:8080` | La app no está arrancada | `.\arrancar.ps1` |
| Se queda cargando en blanco | Docker aún está montándose | Espera 1 minuto y recarga (F5) |
| No recuerda la contraseña | — | Está en el fichero `.env`, línea `ADMIN_PASSWORD=` |
| *"puerto 8080 ya en uso"* | Otro programa usa ese puerto | `.\arrancar.ps1 -Puerto 3000` y abre `http://localhost:3000` |
| Error en rojo durante el arranque | Fallo puntual | Vuelve a lanzar `.\arrancar.ps1`; si insiste, copia el mensaje |
| Windows consume mucha memoria | Docker es pesado | Ciérralo cuando no lo uses; la app no se pierde |

---