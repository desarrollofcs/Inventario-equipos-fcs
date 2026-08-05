# 🛠️ Documentación Técnica y de Arquitectura
## Sistema de Control de Inventario y Seguridad TI - Fundación Carlos Slim

---

## 1. Visión General del Sistema
El **Sistema de Control de Inventario y Seguridad TI** es una solución integral diseñada para la gestión de activos tecnológicos, seguimiento de usuarios, monitoreo de salud de licencias/agentes de seguridad (Trend Micro), y administración de alertas y tickets de soporte.

La aplicación utiliza un enfoque híbrido full-stack con **React + Vite** en el cliente, **Express.js** en el servidor de aplicación para servicios seguros de correo (2FA por SMTP) e integraciones backend, y **Firebase Firestore** como base de datos en la nube no relacional con autenticación y reglas de seguridad avanzadas.

---

## 2. Arquitectura de Tecnologías

### Frontend
- **Framework:** React 18 con TypeScript
- **Bundler / Dev Server:** Vite
- **Estilos:** Tailwind CSS con animaciones fluidas (`framer-motion` / `motion`)
- **Iconografía:** Lucide React (`lucide-react`)
- **Visualización de Datos:** Recharts / D3.js

### Backend & API Proxy
- **Servidor:** Node.js con Express (`server.ts`)
- **Transporte de Correo:** Nodemailer (SMTP para el envío de códigos de verificación 2FA de 6 dígitos)
- **Integraciones:** API REST para Trend Micro Apex Central/Vision One y diagnósticos inteligentes vía Google Gemini AI SDK (`@google/genai`).

### Base de Datos & Autenticación
- **Base de Datos Principal:** Google Firebase Firestore
- **Autenticación:** Firebase Authentication (Email/Contraseña + Verificación 2FA obligatoria por correo)
- **Seguridad y Control de Acceso:** Reglas de seguridad nativas de Firestore (`firestore.rules`) con evaluación de roles y cuentas autorizadas.

---

## 3. Estructura del Proyecto

```text
.
├── documentacion/
│   ├── DOCUMENTACION_TECNICA.md    # Este documento (Arquitectura y Desarrollo)
│   └── MANUAL_DE_USUARIO.md        # Manual de Usuario y Guía Operativa
├── src/
│   ├── components/                 # Componentes reutilizables (Layout, Modales, Tablas)
│   ├── context/                    # Contextos globales (AuthContext para estado de sesión y 2FA)
│   ├── lib/                        # Clientes inicializadores (firebase.ts)
│   ├── pages/                      # Páginas y vistas principales de la aplicación
│   │   ├── Dashboard.tsx           # Panel principal de control y métricas
│   │   ├── Equipos.tsx             # Catálogo y gestión de activos TI
│   │   ├── TrendMicroHealth.tsx    # Monitoreo de salud de antivirus
│   │   ├── Alertas.tsx             # Gestión de alertas y tickets
│   │   ├── Reportes.tsx            # Exportación e informes ejecutivos
│   │   ├── Usuarios.tsx            # Administración de usuarios y roles
│   │   ├── Perfil.tsx              # Configuración de la cuenta personal
│   │   └── Home.tsx                # Pantalla de bienvenida / Landing de inicio
│   ├── services/                   # Servicios de integración y APIs
│   │   ├── connectionLogService.ts # Registro de bitácora e historial de accesos
│   │   ├── geminiService.ts        # Diagnósticos y análisis con Inteligencia Artificial
│   │   └── trendMicroService.ts    # Conexión con servicios de seguridad Trend Micro
│   ├── types.ts                    # Definiciones de tipos e interfaces de TypeScript
│   ├── main.tsx                    # Punto de entrada del cliente
│   └── App.tsx                     # Ruteador principal y flujo de autenticación
├── server.ts                       # Servidor backend Express (SMTP 2FA, APIs)
├── firestore.rules                 # Reglas de seguridad para Firestore
├── firebase-blueprint.json         # Definición de esquema de colecciones
└── package.json                    # Dependencias y scripts del proyecto
```

---

## 4. Esquema de Base de Datos (Firestore)

El sistema utiliza las siguientes colecciones principales en Firestore:

### `equipos`
- **ID:** Autogenerado por Firestore
- **Campos:** `nombre`, `tipo` (Laptop, Desktop, Servidor, etc.), `marca`, `modelo`, `numeroSerie`, `sucursal`, `departamento`, `responsable`, `estado` (Activo, Mantenimiento, Baja), `saludAntivirus` (Protegido, En Riesgo, Desactualizado), `ultimaRevision`, `observaciones`.

### `usuarios`
- **ID:** `uid` del usuario en Firebase Auth
- **Campos:** `nombre`, `email`, `rol` (`Administrador`, `Soporte TI`, `Usuario`), `estado` (`activo`, `inactivo`), `ultimoAcceso`, `departamento`.

### `historial`
- **ID:** Autogenerado
- **Campos:** `equipoId`, `tipoAccion`, `descripcion`, `usuario`, `fecha`.

### `bitacoraConexiones` / `historialConexiones`
- **ID:** Autogenerado
- **Campos:** `usuarioId`, `email`, `ip`, `userAgent`, `fechaConexion`, `exitoso`.

### `alertas`
- **ID:** Autogenerado
- **Campos:** `equipoId`, `titulo`, `nivel` (Critica, Alta, Media, Baja), `estado` (Pendiente, En Proceso, Resuelta), `fechaCreacion`.

---

## 5. Reglas de Seguridad (Firestore Rules)

El archivo `firestore.rules` implementa un control de acceso estricto basado en roles y estado del usuario:

- **Superusuarios / Admins por Correo:** Cuentas clave como `desarrollo@desarrollofcs.mx` y `ejmora@fundacioncarlosslim.org` tienen privilegios administrativos inmediatos.
- **Usuarios Activos (`isUserActive`):** Solo usuarios autenticados con estado `'activo'` en la colección `usuarios` pueden leer colecciones del sistema.
- **Administradores y Soporte TI (`isSupportOrAdmin`):** Tienen permisos de escritura, creación y actualización de equipos, alertas y tickets.
- **Bitácora de Conexiones:** Permite la creación de registros de inicio de sesión (`historialConexiones` / `bitacoraConexiones`) para cualquier usuario autenticado en el proceso de login.

---

## 6. Variables de Entorno

Las variables de entorno se configuran en el archivo `.env` del servidor o plataforma de despliegue:

```env
# Configuración de Correo SMTP para envío de 2FA
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=desarrollo@desarrollofcs.mx
SMTP_PASS="gtaj skos zapq owsa"
SMTP_FROM="Seguridad TI - FCS <desarrollo@desarrollofcs.mx>"

# Credenciales y Configuración de Firebase
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...

# Clave de API de Inteligencia Artificial (Opcional)
GEMINI_API_KEY=...
```

---

## 7. Flujo de Autenticación y Verificación en 2 Pasos (2FA)

1. **Paso 1 (Credenciales):** El usuario ingresa su correo electrónico y contraseña en la pantalla de inicio de sesión.
2. **Paso 2 (Validación 2FA):**
   - El cliente envía una solicitud a `/api/send-2fa` con el correo del usuario.
   - El servidor Express genera un código aleatorio de 6 dígitos con expiración de 10 minutos y lo envía mediante SMTP de Gmail a la casilla del usuario.
   - Si no hay contraseña SMTP configurada en el servidor, el sistema entra en modo de prueba/simulación mostrando el código en pantalla para facilitar pruebas locales.
3. **Paso 3 (Confirmación):** El usuario ingresa los 6 dígitos. Al validarse en `/api/verify-2fa`, la sesión queda completamente establecida y el usuario es redirigido al **Dashboard**.

---

## 8. Comandos de Desarrollo y Compilación

- **Instalar dependencias:** `npm install`
- **Iniciar servidor de desarrollo (Full-Stack):** `npm run dev`
- **Validar tipos y sintaxis (Linter):** `npm run lint`
- **Compilar para producción:** `npm run build`
- **Iniciar en producción:** `npm start`
