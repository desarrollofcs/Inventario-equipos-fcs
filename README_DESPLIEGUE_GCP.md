# Guía Completa de Configuración SMTP y Despliegue en Google Cloud Run

Este documento explica paso a paso cómo **configurar el servidor SMTP de correo** y cómo **desplegar la aplicación en Google Cloud Run** escuchando en el puerto 8080.

---

## Parte 1: Configuración del Servidor SMTP de Correo

El sistema utiliza **Nodemailer** en el backend para enviar correos electrónicos físicos (códigos de verificación 2FA e invitaciones). Si las variables de entorno de SMTP no están presentes, el sistema opera automáticamente en **Modo Simulado** (mostrando el código en pantalla para desarrollo).

### 1. Variables de Entorno Requeridas para SMTP

Para activar el envío real de correos, debes agregar las siguientes variables de entorno en tu entorno de hosting o archivo `.env`:

| Variable | Descripción | Ejemplo (Microsoft 365) | Ejemplo (Gmail) |
| :--- | :--- | :--- | :--- |
| `SMTP_HOST` | Servidor SMTP de salida | `smtp.office365.com` | `smtp.gmail.com` |
| `SMTP_PORT` | Puerto SMTP (587 para STARTTLS, 465 para SSL) | `587` | `587` o `465` |
| `SMTP_USER` | Usuario / Correo remitente | `soporte@fundacioncarlosslim.org` | `mi.cuenta@gmail.com` |
| `SMTP_PASS` | Contraseña o App Password | `TuPasswordOAppKey` | `xxxx xxxx xxxx xxxx` |
| `SMTP_FROM` | Nombre e email remitente en el encabezado | `"Seguridad TI" <soporte@fundacioncarlosslim.org>` | `"Soporte TI" <mi.cuenta@gmail.com>` |

---

### 2. Ejemplos de Configuración según Proveedor

#### Opción A: Microsoft 365 / Outlook / Exchange (Fundación Carlos Slim)
* **SMTP_HOST**: `smtp.office365.com`
* **SMTP_PORT**: `587`
* **SMTP_USER**: `tu-correo@fundacioncarlosslim.org`
* **SMTP_PASS**: Contraseña de la cuenta (o Contraseña de Aplicación si MFA está activo).
* *Nota:* Asegúrate de tener habilitada la opción **SMTP AUTH** en el panel de administración de Microsoft 365 para esa casilla de correo.

#### Opción B: Gmail / Google Workspace
1. Ve a tu cuenta de Google -> **Seguridad** -> **Verificación en 2 pasos** (debe estar activada).
2. Busca la sección **Contraseñas de aplicaciones** (App Passwords).
3. Genera una contraseña de 16 caracteres para "Correo".
4. Usa los datos:
   * **SMTP_HOST**: `smtp.gmail.com`
   * **SMTP_PORT**: `587`
   * **SMTP_USER**: `tu-correo@empresa.com`
   * **SMTP_PASS**: `16-caracteres-generados-sin-espacios`

#### Opción C: SendGrid / Mailgun / Amazon SES
* **SendGrid**: `SMTP_HOST=smtp.sendgrid.net`, `SMTP_PORT=587`, `SMTP_USER=apikey`, `SMTP_PASS=SG.xxxx`
* **Amazon SES**: `SMTP_HOST=email-smtp.us-east-1.amazonaws.com`, `SMTP_PORT=587`, `SMTP_USER=AKIAxxxx`, `SMTP_PASS=xxxx`

---

## Parte 2: Despliegue en Google Cloud Run (Puerto 8080)

La aplicación ya cuenta con un `Dockerfile` optimizado (multi-etapa), `.dockerignore`, `cloudbuild.yaml` y script `deploy.sh`.

### Requisitos Previos
1. Tener instalado [Google Cloud CLI (`gcloud`)](https://cloud.google.com/sdk/docs/install).
2. Iniciar sesión en tu cuenta de GCP:
   ```bash
   gcloud auth login
   ```
3. Seleccionar tu proyecto en GCP:
   ```bash
   gcloud config set project ID_DE_TU_PROYECTO
   ```

---

### Método 1: Despliegue con un Solo Comando (Recomendado)

Ejecuta en la terminal la siguiente línea desde la raíz del proyecto:

```bash
gcloud run deploy inventario-app \
  --source . \
  --region us-central1 \
  --platform managed \
  --allow-unauthenticated \
  --port 8080
```

Cloud Run se encargará automáticamente de:
1. Empaquetar el proyecto usando el `Dockerfile` proporcionado.
2. Escuchar las peticiones en el **puerto 8080**.
3. Generar una URL HTTPS pública (ej. `https://inventario-app-xxxx-uc.a.run.app`).

---

### Método 2: Usando el script helper `deploy.sh`

Da permisos de ejecución al script y corre el comando:

```bash
chmod +x deploy.sh
./deploy.sh ID_DE_TU_PROYECTO us-central1
```

---

### Método 3: Integración Continua con Cloud Build (`cloudbuild.yaml`)

Si deseas activar despliegues automáticos cada vez que subas cambios a un repositorio de GitHub o Cloud Source Repositories, ejecuta:

```bash
gcloud builds submit --config cloudbuild.yaml
```

---

## Parte 3: Configurar Variables de Entorno en Cloud Run

Una vez desplegado el servicio en Cloud Run, debes pasarle las credenciales SMTP y la clave de Gemini a través de la consola de GCP o por línea de comandos:

### Desde la Consola Web de GCP:
1. Entra a **Cloud Run** en Google Cloud Console.
2. Selecciona el servicio **`inventario-app`**.
3. Haz clic en **EDITAR Y DESPLEGAR NUEVA REVISIÓN**.
4. Ve a la pestaña **Variables de entorno y secretos**.
5. Añade las siguientes variables:
   * `GEMINI_API_KEY`: Tu clave de API de Google AI Studio.
   * `SMTP_HOST`: `smtp.office365.com` (o tu servidor SMTP).
   * `SMTP_PORT`: `587`
   * `SMTP_USER`: `tu-correo@fundacioncarlosslim.org`
   * `SMTP_PASS`: `tu-password-smtp`
   * `SMTP_FROM`: `"Seguridad TI" <tu-correo@fundacioncarlosslim.org>`
6. Haz clic en **DESPLEGAR**.

### Desde la Terminal CLI:
```bash
gcloud run services update inventario-app \
  --region us-central1 \
  --set-env-vars "GEMINI_API_KEY=tu_api_key_aqui,SMTP_HOST=smtp.office365.com,SMTP_PORT=587,SMTP_USER=tu-correo@fundacioncarlosslim.org,SMTP_PASS=tu_password,SMTP_FROM=\"Seguridad TI <tu-correo@fundacioncarlosslim.org>\""
```

---

## Verificación de Funcionamiento

1. Abre la URL generada por Cloud Run en tu navegador.
2. Inicia sesión con tu correo.
3. El servidor utilizará la conexión SMTP configurada y enviará el código de 6 dígitos directamente a tu bandeja de entrada.
