# 🛠️ Documentación Técnica y de Arquitectura
## Sistema de Control de Inventario y Seguridad TI - Fundación Carlos Slim

---

## 1. Visión General del Sistema

El **Sistema de Control de Inventario y Seguridad TI** es una plataforma integral de nivel empresarial diseñada para la Fundación Carlos Slim. Su objetivo principal es centralizar la gestión de activos informáticos, dar trazabilidad técnica y financiera al ciclo de vida del hardware, supervisar la salud de los agentes de protección perimetral (**Trend Micro Vision One / Apex Central**), automatizar el control de garantías y pólizas de seguro, auditar los accesos forenses de usuarios y proporcionar diagnósticos predictivos mediante **Inteligencia Artificial (Google Gemini)**.

La plataforma implementa una arquitectura híbrida moderna:
- **Frontend SPA reactivo** en React 18 con TypeScript y Vite.
- **Backend API & Middleware** en Node.js con Express (`server.ts`) empaquetado para producción con `esbuild`.
- **Capa de Persistencia y Seguridad** en Google Cloud Firestore y Firebase Authentication, blindado con **Firebase App Check** y reglas de seguridad granulares a nivel de documento y campo (`firestore.rules`).

---

## 2. Arquitectura de Tecnologías

### 2.1 Frontend
- **Framework:** React 18.3+ con TypeScript.
- **Empaquetador y Servidor de Desarrollo:** Vite.
- **Diseño y Estilos:** Tailwind CSS con tokens de diseño sobrios y accesibles.
- **Animaciones e Interacciones:** Motion (`motion/react` / `framer-motion`).
- **Iconografía:** Lucide React (`lucide-react`).
- **Visualización de Datos:** Recharts y D3.js para métricas en tiempo real y gráficos de distribución.
- **Exportación e Informes:** XLSX (`xlsx`) para libros de cálculo Excel, `jspdf` y `html2canvas` para generación de reportes y responsivas ejecutivas en PDF.

### 2.2 Backend & API Layer (Node.js / Express)
- **Servidor:** Express.js (`server.ts`) ejecutado en dev con `tsx` y compilado a CJS monobundle (`dist/server.cjs`) para despliegue en contenedores Docker y Cloud Run.
- **Motor de IA:** SDK oficial de Google GenAI (`@google/genai`) utilizando el modelo **Gemini 2.5 Flash** para extracción de hardware, diagnósticos preventivos y resúmenes ejecutivos.
- **Transporte de Correo:** Nodemailer configurado con protocolo SMTP (soporte para Microsoft 365, Gmail/Google Workspace, SendGrid, Amazon SES) para entrega de códigos 2FA (OTP), alertas tempranas de vencimiento e invitaciones de acceso.
- **Protección Perimetral y Rate Limiting:**
  - `express-rate-limit` y `limiter` para protección contra fuerza bruta por dirección IP.
  - Limitadores dedicados para endpoints críticos: login, envío de códigos 2FA, verificación de 2FA, reseteo de contraseñas e invitaciones de usuarios.
  - Middleware de atestación de cliente mediante **Firebase App Check / reCAPTCHA Enterprise**.

### 2.3 Base de Datos y Autenticación
- **Base de Datos Principal:** Google Cloud Firestore (NoSQL transaccional y tiempo real).
- **Autenticación:** Firebase Authentication (Credenciales de Correo/Contraseña + 2FA obligatorio por correo vía OTP de 6 dígitos con expiración de 10 minutos).
- **Control de Acceso:** Matriz RBAC (Role-Based Access Control) respaldada por `firestore.rules` y validación server-side.

---

## 3. Estructura del Proyecto

```text
.
├── Dockerfile                      # Empaquetado de producción multi-etapa
├── cloudbuild.yaml                 # Pipeline de integración y despliegue continuo en GCP
├── deploy.sh                       # Script automatizado de despliegue en Google Cloud Run
├── firebase-applet-config.json     # Configuración de vinculación del proyecto Firebase
├── firebase-blueprint.json         # Especificación declarativa de esquemas de Firestore
├── firestore.rules                 # Reglas de seguridad estrictas y control de acceso
├── documentacion/                  # Documentación oficial del sistema
│   ├── DOCUMENTACION_TECNICA.md    # Este documento (Arquitectura, APIs y Base de Datos)
│   ├── MANUAL_DE_USUARIO.md        # Manual de Operación para usuarios y soporte técnico
│   └── README.md                   # Índice general del centro de documentación
├── server/                         # Módulos y middlewares desacoplados del servidor Express
│   └── middleware/
│       ├── authenticate.ts         # Validación criptográfica de tokens JWT de Firebase
│       └── verifyAppCheck.ts       # Verificación de integridad de cliente con App Check
├── server.ts                       # Servidor backend Express (APIs REST, IA, SMTP 2FA)
├── src/
│   ├── components/                 # Componentes de interfaz (Layout, Modales, Tablas, Gráficos)
│   ├── context/                    # Estado global (AuthContext para sesión, roles y 2FA)
│   ├── lib/                        # Clientes e inicializadores
│   │   ├── fieldSecurity.ts        # Sanitización de campos y control de mutabilidad
│   │   └── firebase.ts             # Inicialización de Firebase SDK y App Check
│   ├── pages/                      # Vistas y pantallas de la aplicación
│   │   ├── Dashboard.tsx           # Panel ejecutivo, KPIs globales y diagnósticos de IA
│   │   ├── Equipos.tsx             # Catálogo maestro de activos TI, pólizas, garantías e historial
│   │   ├── TrendMicroHealth.tsx    # Salud de antivirus, endpoints y cumplimiento de seguridad
│   │   ├── Alertas.tsx             # Centro de incidencias técnicas y tickets de soporte
│   │   ├── Reportes.tsx            # Generador y exportador de informes en Excel y PDF
│   │   ├── Usuarios.tsx            # Directorio de colaboradores, asignación de roles y estados
│   │   ├── Perfil.tsx              # Gestión de datos personales y seguridad del colaborador
│   │   └── Home.tsx                # Pantalla de acceso, recuperación y verificación 2FA
│   ├── services/                   # Clientes de servicios externos y lógica de integración
│   │   ├── apiClient.ts            # Cliente fetch centralizado con inyección de tokens y App Check
│   │   ├── connectionLogService.ts # Telemetría de conexiones, detección de IP y geolocalización
│   │   ├── geminiService.ts        # Métodos clientes para consumo de Gemini AI
│   │   └── trendMicroService.ts    # Lógica de estados y métricas de Trend Micro Vision One
│   ├── types.ts                    # Modelos de datos e interfaces TypeScript compartidas
│   ├── main.tsx                    # Punto de entrada de React
│   └── App.tsx                     # Enrutador principal, guardias de ruta y protección 2FA
├── package.json                    # Dependencias y scripts de construcción
├── tsconfig.json                   # Configuración de compilación TypeScript
└── vite.config.ts                  # Configuración de empaquetado y plugins de Vite
```

---

## 4. Catálogo Detallado de APIs y Endpoints del Servidor

Todas las rutas del backend están prefijadas bajo `/api/*` y ejecutan validación de cliente seguro (`verifyAppCheck`), autenticación criptográfica (`authenticateUser`) y control de privilegios según el rol.

### 4.1 Autenticación, Sesiones y Seguridad

| Método | Endpoint | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/me` | Autenticado | Devuelve los datos del perfil activo, rol verificado e información de la sesión. |
| `GET` | `/api/auth/session-status` | Autenticado | Comprueba si la sesión, el token y el estado 2FA del colaborador siguen vigentes en el servidor. |
| `POST` | `/api/auth/logout` | Autenticado | Revoca la sesión 2FA y Custom Claims en el servidor al cerrar sesión. |
| `POST` | `/api/auth/check-lockout` | Público (Rate limited) | Comprueba si una cuenta está bloqueada temporalmente por exceso de intentos fallidos. |
| `POST` | `/api/auth/report-failure` | Público (Rate limited) | Registra un fallo de login e incrementa el contador anti-fuerza bruta. Aplica bloqueo automático a los 5 intentos fallidos. |
| `POST` | `/api/auth/report-success` | Autenticado (Token Propio) | Restablece el contador de intentos fallidos al autenticarse legítimamente (impide reseteo de cuentas ajenas). |
| `POST` | `/api/auth/admin-recovery-request` | Público (Rate limited) | Despacha un enlace oficial de recuperación administrativa vía Firebase Admin SDK a correos administradores autorizados. |
| `POST` | `/api/auth/send-code` | Público (Rate limited) | Genera un desafío criptográfico OTP de 6 dígitos en Firestore con hash HMAC y lo despacha vía SMTP con TLS estricto (fail-closed). |
| `POST` | `/api/auth/verify-code` | Público (Rate limited) | Valida atómicamente el código PIN de 6 dígitos, aplica protección contra repetición y establece la sesión 2FA en el servidor. |
| `POST` | `/api/auth/send-password-reset` | Público (Rate limited) | Despacha un enlace oficial de recuperación de contraseña vía Firebase Auth y SMTP corporativo. |
| `GET` | `/api/auth/smtp-diagnostic` | Administrador | Realiza un test de conexión al servidor SMTP y reporta el diagnóstico del transporte de correo. |

### 4.2 Inventario de Activos y Equipos

| Método | Endpoint | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/equipos` | Soporte TI / Admin | Registra un nuevo equipo aplicando sanitización estricta de campos permitidos y validación de tipos. |
| `PATCH` | `/api/equipos/:id` | Soporte TI / Admin | Actualiza las especificaciones, datos financieros, póliza, garantía o asignación del equipo. |

### 4.3 Inteligencia Artificial (Google Gemini 2.5 Flash)

| Método | Endpoint | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/hardware-info` | Soporte TI / Admin | Procesa el fabricante y número de serie o modelo para inferir automáticamente especificaciones técnicas detalladas. |
| `POST` | `/api/dashboard/ai-interpret` | Autenticado | Genera un diagnóstico ejecutivo integral sobre la salud del inventario, obsolescencia y riesgos de seguridad. |
| `POST` | `/api/equipo/ai-interpret` | Autenticado (con alcance) | Analiza la ficha técnica de un equipo en particular y produce recomendaciones de actualización y mantenimiento. |

### 4.4 Gestión de Colaboradores y Roles

| Método | Endpoint | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `PATCH` | `/api/users/profile` | Autenticado | Permite al usuario en sesión actualizar sus propios datos de contacto (teléfono, fotografía). |
| `PATCH` | `/api/admin/users/:id/role` | Administrador | Actualiza el rol del colaborador (`Administrador`, `Soporte TI`, `Consulta`) en Firestore. |
| `PATCH` | `/api/admin/users/:id/status` | Administrador | Cambia el estado de una cuenta (`activo` / `inactivo`). |
| `PATCH` | `/api/admin/users/:id` | Administrador | Edición integral del expediente del colaborador (puesto, dirección, área, datos laborales). |
| `POST` | `/api/invite` | Administrador | Genera una invitación de acceso y envía un correo con el enlace de registro pre-autorizado. |

### 4.5 Alertas, Telemetría y Diagnóstico de Plataforma

| Método | Endpoint | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/alerts/notify` | Soporte TI / Admin | Dispara notificaciones por correo electrónico a los custodios de equipos cuyas pólizas o garantías están por vencer. |
| `POST` | `/api/admin/monitoring/explain` | Administrador | Ejecuta diagnóstico y análisis de ejecución de consultas en Firestore para optimización de lecturas. |
| `GET` | `/api/client-info` | Público | Retorna la dirección IP y headers de la solicitud para auditoría forense de conexiones. |
| `GET` | `/health` y `/api/health` | Público | Endpoints de verificación de estado y liveness probe para Kubernetes / Google Cloud Run. |

### 4.6 Gestión y Almacenamiento Seguro de Archivos y Evidencias

| Método | Endpoint | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/upload` | Autenticado | Recibe archivos adjuntos (imágenes JPEG/PNG/WebP, documentos PDF de reportes técnicos) en Base64, los guarda de manera segura en el servidor y devuelve URLs optimizadas (`/api/files/...`), previniendo que documentos pesados excedan el límite de 1 MB por documento de Firestore. |
| `GET` | `/api/files/:folder/:filename` | Acceso Web | Servidor estático Express que entrega de forma directa y de alto rendimiento los archivos adjuntos, evidencias y reportes almacenados en el servidor. |

---

## 5. APIs Externas y Servicios de Terceros

1. **Google Gemini API (`@google/genai`):**
   - Utilizado en el backend de forma segura mediante la clave `GEMINI_API_KEY`.
   - Emplea el modelo `gemini-2.5-flash` para optimizar velocidad y costo con salidas estructuradas en formato JSON o Markdown.

2. **Firebase App Check / reCAPTCHA Enterprise:**
   - Protege los recursos en la nube contra bots, scraping y abusos no autorizados mediante atestación criptográfica en cada petición HTTP y conexión de Firestore.

3. **Servicio SMTP (Nodemailer):**
   - Encargado de la entrega fiable de correos con formato corporativo institucional (Fundación Carlos Slim).

4. **Ipify API (`https://api.ipify.org`):**
   - Consumido desde el cliente para resolver con precisión la IP pública de salida del colaborador durante el inicio de sesión.

5. **IPapi Geolocation (`https://ipapi.co/{ip}/json/`):**
   - Enriquece la bitácora de conexiones identificando país, región, ciudad y proveedor de servicios (ISP) con propósitos de seguridad y prevención de accesos sospechosos.

---

## 6. Esquema de Base de Datos en Cloud Firestore

### 6.1 Colección `equipos`
Representa los activos de hardware registrados en el inventario.

```typescript
interface Equipo {
  id?: string;
  // Identificación y Hardware
  nombre: string;                        // Ej: "LAP-TI-01"
  tipo: string;                          // "Laptop" | "Desktop" | "Servidor" | "Impresora" | "Otro"
  marca: string;                         // Ej: "Lenovo", "Dell", "HP"
  modelo: string;                        // Ej: "ThinkPad T14 Gen 3"
  numeroSerie: string;                   // Código único de serie
  procesador?: string;                   // Ej: "Intel Core i7-1270P"
  memoriaRam?: string;                   // Ej: "16 GB DDR4"
  almacenamiento?: string;               // Ej: "512 GB SSD NVMe"
  sistemaOperativo?: string;             // Ej: "Windows 11 Pro 64-bit"
  ip?: string;                           // Dirección IP asignada
  macAddress?: string;                   // Dirección física MAC

  // Asignación de Usuario y Estado de Asignación
  estaAsignado?: boolean;                // Flag booleano de asignación activa
  usuarioAsignadoId?: string;            // ID del colaborador en la colección 'usuarios'
  usuarioAsignadoNombre?: string;        // Nombre completo del colaborador
  usuarioAsignadoPuesto?: string;        // Puesto / Cargo laboral
  usuarioAsignadoDireccion?: string;     // Dirección a la que pertenece (Dirección institucional)
  area?: string;                         // Área o departamento (ej: "Infraestructura TI")
  ubicacion?: string;                    // Sede física (ej: "Presa Falcón - Piso 20" / "Home Office")
  usuarioAsignadoTipo?: 'Interno' | 'Externo';
  usuarioAsignadoNoEmpleado?: string;    // Número de empleado o clave interna
  fechaInicioAsignacion?: string;        // Fecha ISO (YYYY-MM-DD)
  fechaFinAsignacion?: string;           // Fecha estimada de devolución
  observacionesAsignacion?: string;      // Notas de la asignación

  // Datos Financieros y Adquisición
  empresa?: string;                      // Razón social o empresa propietaria
  ordenCompra?: string;                  // Número de orden de compra
  factura?: string;                      // Folio fiscal de la factura
  montoFactura?: number;                 // Importe total facturado
  costoAdquisicion?: number;             // Costo del activo
  fechaCompra?: string;                  // Fecha de compra
  proveedor?: string;                    // Nombre del distribuidor o proveedor

  // Póliza de Seguro
  tienePolizaSeguro?: boolean;           // Check booleano de vigencia de póliza de seguro
  aseguradora?: string;                  // Nombre de la aseguradora (AXA, GNP, etc.)
  numeroPoliza?: string;                 // Número o folio de la póliza
  vigenciaPolizaInicio?: string;         // Inicio de cobertura
  vigenciaPolizaFin?: string;            // Término de cobertura

  // Garantía del Fabricante / Proveedor
  tieneGarantia?: boolean;               // Check booleano de vigencia técnica de garantía
  fechaInicioGarantia?: string;          // Inicio de vigencia de garantía
  fechaVencimientoGarantia?: string;     // Fin de vigencia de garantía
  tipoGarantia?: string;                 // "On-site", "Carry-in", "Extendida"
  proveedorGarantia?: string;            // Entidad que otorga el soporte

  // Protección Antivirus
  tieneAntivirus?: boolean;              // Check de instalación de antivirus
  antivirusTieneVigencia?: boolean;      // Check booleano de vigencia de licencia de antivirus
  antivirusMarca?: string;               // "Trend Micro", "ESET", etc.
  antivirusAplicativo?: string;          // "Trend Micro Vision One Endpoint Security"
  antivirusVersion?: string;             // Versión del agente instalado
  antivirusEstado?: 'Protegido' | 'Advertencia' | 'Vulnerable' | 'Sin Protección';
  antivirusVigencia?: string;            // Fecha de expiración de licencia
  antivirusUltimaActualizacion?: string; // Última sincronización de firmas

  // Estado del Activo
  estado: 'Asignado' | 'Disponible' | 'Mantenimiento' | 'Baja';
  operatividad?: 'Operativo' | 'Dañado' | 'Inoperativo' | 'En Reparación';
  fechaCreacion?: string;
  fechaModificacion?: string;
}
```

### 6.2 Colección `usuarios`
Expedientes de los colaboradores y cuentas con acceso al sistema.

```typescript
interface Usuario {
  id: string;                            // UID del usuario en Firebase Auth
  email: string;                         // Correo electrónico institucional
  nombreCompleto: string;                // Nombre y apellidos
  rol: 'Administrador' | 'Soporte TI' | 'Consulta';
  puesto?: string;                       // Puesto o cargo del colaborador
  direccion?: string;                    // Dirección a la que pertenece
  area?: string;                         // Área o departamento de adscripción
  ubicacion?: string;                    // Edificio / Sede / Oficina física
  telefono?: string;                     // Teléfono o extensión de contacto
  numeroEmpleado?: string;               // Número de empleado
  estado: 'activo' | 'inactivo';         // Estado del acceso
  fotoPerfil?: string;                   // URL o referencia a imagen de perfil
  intentosFallidos?: number;             // Contador anti-fuerza bruta
  bloqueadoHasta?: string | null;        // Marca temporal de bloqueo temporal
  ultimoAcceso?: string;                 // Último inicio de sesión registrado
  fechaCreacion?: string;
}
```

### 6.3 Colección `alertas`
Gestión de incidencias, tickets de soporte y alertas de vencimiento de garantías y pólizas.

```typescript
interface Alerta {
  id?: string;
  equipoId?: string;
  equipoNombre?: string;
  titulo: string;
  mensaje: string;
  tipoAlerta: 'Garantía' | 'Póliza' | 'Antivirus' | 'Mantenimiento' | 'Falla Técnica';
  nivel: 'Crítica' | 'Alta' | 'Media' | 'Baja';
  estado: 'Pendiente' | 'En Proceso' | 'Resuelta';
  responsable?: string;
  notificado?: boolean;
  fechaCreacion: string;
  fechaResolucion?: string;
}
```

### 6.4 Colección `historial` / Subcolecciones de Auditoría
Trazabilidad de modificaciones, mantenimientos y cambios de asignación sobre los activos.

```typescript
interface RegistroHistorial {
  id?: string;
  equipoId: string;
  tipoAccion: 'Creación' | 'Asignación' | 'Desasignación' | 'Mantenimiento' | 'Actualización' | 'Baja';
  descripcion: string;
  usuarioEjecutor: string;               // Correo o nombre de quien realizó el cambio
  datosAnteriores?: Record<string, any>;
  datosNuevos?: Record<string, any>;
  fecha: string;
}
```

### 6.5 Colección `bitacoraConexiones` / `historialConexiones`
Registro de telemetría de seguridad para cumplimiento y auditoría de accesos.

```typescript
interface LogConexion {
  id?: string;
  usuarioId: string;
  email: string;
  nombre?: string;
  ip: string;
  pais?: string;
  region?: string;
  ciudad?: string;
  isp?: string;
  userAgent: string;
  exitoso: boolean;
  metodo2FA?: 'SMTP_EMAIL';
  motivoFallo?: string;
  fechaConexion: string;
}
```

### 6.6 Colección `tickets`
Registro formal de reportes de soporte técnico, diagnósticos, mantenimientos preventivos y correctivos vinculados a los activos de cómputo.

```typescript
interface Ticket {
  id?: string;
  equipoId: string;                      // ID del equipo en la colección 'equipos'
  folio: string;                         // Folio visible del ticket (ej: TK-8492 o correlativo asignado)
  tipo: 'Falla de Hardware' | 'Soporte de Software' | 'Mantenimiento Preventivo' | 'Reparación Externa' | 'En Garantía';
  descripcion: string;                   // Detalle de la falla o trabajos ejecutados
  personalSoporte: string;               // Nombre o correo del ingeniero de soporte técnico
  fechaTicket: string;                   // Fecha del reporte (YYYY-MM-DD)
  estado: 'Pendiente' | 'En Proceso' | 'Resuelto' | 'Cancelado';
  evidenciaUrl?: string;                 // URL o Data URL de la imagen o documento de evidencia
  evidenciaNombre?: string;              // Nombre del archivo adjunto
  informeUrl?: string;                   // URL o Data URL del informe técnico externo (PDF)
  informeNombre?: string;                // Nombre del PDF del informe
  usuarioAsignadoNombre?: string;        // Nombre del colaborador asignado al momento de la falla
  usuarioAsignadoId?: string;
  usuarioAsignadoPuesto?: string;
  usuarioAsignadoDireccion?: string;
  creadoPorNombre?: string;
  creadoEn: any;                         // Timestamp de Firestore
}
```

### 6.7 Colección `invitaciones`
Control de invitaciones emitidas por administradores para nuevos colaboradores.

```typescript
interface Invitacion {
  id?: string;
  token: string;
  email: string;
  nombre?: string;
  rol: 'Administrador' | 'Soporte TI' | 'Consulta';
  puesto?: string;
  direccion?: string;
  area?: string;
  creadoPor: string;
  expiraEn: string;
  usado: boolean;
}
```

---

## 7. Arquitectura Resiliente de Adjuntos y Archivos (`fileUploadService.ts` y `/api/upload`)

Para garantizar alta disponibilidad, velocidad y evitar bloqueos en la interfaz o desbordamientos del límite de 1 MB por documento en Firestore, el sistema implementa una arquitectura híbrida de almacenamiento y procesamiento resiliente:

1. **Optimización y Compresión en Cliente**:
   - **Imágenes (Evidencias fotográficas):** Se procesan automáticamente mediante HTML5 Canvas, escalando proporcionalmente a un máximo de 1280x1280px con compresión JPEG optimizada al 78%. Esto reduce archivos de 5–15 MB a 80–180 KB sin pérdida apreciable de nitidez para inspección de hardware y número de serie.
   - **Documentos PDF e Informes:** Se procesan en bloques binarios Base64 manteniendo la fidelidad del documento técnico o reporte de soporte.

2. **Carga Directa a Backend `/api/upload` con Almacenamiento Estático `/api/files/...`:**
   - La aplicación prioriza el endpoint backend `POST /api/upload`, validado mediante token de sesión.
   - El servidor guarda el archivo en el sistema de archivos del servidor bajo `/uploads/{folder}/` y genera una URL pública optimizada (ej: `/api/files/tickets/174148..._evidencia.pdf`).
   - Esto almacena en Firestore únicamente una cadena de texto ligera de 40-60 caracteres, previniendo que Data URLs extensas inflen los documentos de Firestore y bloqueen el guardado con errores de cuota o timeouts.

3. **Estrategia Fallback de Contingencia:**
   - Si el endpoint del servidor no responde o hay pérdida momentánea de conexión, se evalúa Firebase Storage (con timeout controlado de 2.5s).
   - En caso de contingencia extrema, solo se permiten Data URLs directas si el tamaño es estrictamente menor a 650 KB, garantizando que el documento se guarde sin comprometer Firestore.

4. **Prevención de Bloqueos en la Interfaz (UX de Tickets):**
   - El formulario de tickets implementa los estados reactivos `ticketUploadingFile`, `ticketUploadingReport` e `isSubmittingTicket`.
   - Se muestra un indicador de carga animado (*"Guardando reporte..."*) y se deshabilitan los botones de guardado durante la subida, evitando clics duplicados o tickets colgados.

5. **Apertura Universal Segura (`openDocumentOrEvidence`):**
   - Para Data URLs o enlaces directos `/api/files/...`, la función convierte los datos a un objeto `Blob` nativo con `URL.createObjectURL(blob)`, o abre directamente la URL del servidor en una nueva pestaña segura (`noopener,noreferrer`), eludiendo las restricciones de navegación segura de navegadores modernos como Google Chrome.

---

## 8. Matriz de Permisos y Roles (RBAC)

| Módulo / Acción | Administrador | Soporte TI | Consulta / Usuario |
| :--- | :---: | :---: | :---: |
| **Ver Dashboard y Métricas** | ✅ Total | ✅ Total | ✅ Solo Lectura |
| **Consultar Catálogo de Equipos** | ✅ Total | ✅ Total | ✅ Solo Lectura |
| **Registrar y Editar Equipos** | ✅ Sí | ✅ Sí | ❌ No |
| **Eliminar Equipos** | ✅ Sí | ❌ No | ❌ No |
| **Monitoreo Trend Micro / Antivirus** | ✅ Total | ✅ Total | ✅ Solo Lectura |
| **Crear y Resolver Tickets / Alertas** | ✅ Sí | ✅ Sí | ❌ No |
| **Generar Reportes Excel / PDF** | ✅ Total | ✅ Total | ✅ Con filtros |
| **Administrar Usuarios y Asignar Roles** | ✅ Sí | ❌ No | ❌ No |
| **Enviar Invitaciones de Colaborador** | ✅ Sí | ❌ No | ❌ No |
| **Ejecutar Diagnóstico SMTP** | ✅ Sí | ❌ No | ❌ No |
| **Editar Perfil Personal** | ✅ Sí | ✅ Sí | ✅ Sí |

---

## 9. Flujo de Seguridad y Autenticación 2FA

```text
[Cliente] Ingreso Correo + Contraseña
   │
   ├──▶ [POST /api/auth/check-lockout] -> ¿Cuenta bloqueada?
   │        ├── Sí: Retorna 429 con tiempo de espera restante.
   │        └── No: Continúa.
   │
   ├──▶ [Firebase Auth] -> Valida hash de credenciales
   │        ├── Error: [POST /api/auth/report-failure] (Incrementa contador, bloquea si llega a 5)
   │        └── Éxito: Genera token temporal y solicita 2FA
   │
   ├──▶ [POST /api/auth/send-code]
   │        └── Servidor genera OTP de 6 dígitos criptográficamente seguro (TTL 10 min)
   │        └── Nodemailer despacha el código por correo SMTP institucional
   │
   ├──▶ [Cliente] Usuario introduce PIN de 6 dígitos
   │
   └──▶ [POST /api/auth/verify-code]
            ├── Código incorrecto: Rechaza y contabiliza intentos.
            └── Código válido:
                    ├── Registra login exitoso en bitácora de conexiones
                    ├── [POST /api/auth/report-success] (Limpia bloqueos)
                    └── Entrega acceso definitivo y redirige al Dashboard
```

---

## 10. Variables de Entorno y Configuración

El archivo `.env` en la raíz del entorno contiene la configuración requerida:

```env
# ===================================================
# CONFIGURACIÓN DEL SERVIDOR DE CORREO (SMTP - 2FA)
# ===================================================
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=desarrollo@desarrollofcs.mx
SMTP_PASS=tu_clave_de_aplicacion
SMTP_FROM="Seguridad TI - FCS <desarrollo@desarrollofcs.mx>"

# ===================================================
# FIREBASE & GOOGLE CLOUD PROJECT
# ===================================================
GOOGLE_CLOUD_PROJECT=inventario-de-equipo-fcs
VITE_FIREBASE_API_KEY=AIzaSy...
VITE_FIREBASE_AUTH_DOMAIN=inventario-de-equipo-fcs.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=inventario-de-equipo-fcs
VITE_FIREBASE_STORAGE_BUCKET=inventario-de-equipo-fcs.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...

# ===================================================
# GOOGLE GEMINI AI SDK (SERVIDOR)
# ===================================================
GEMINI_API_KEY=AIzaSy...

# ===================================================
# SEGURIDAD RECAPTCHA / APP CHECK (OPCIONAL)
# ===================================================
VITE_RECAPTCHA_ENTERPRISE_KEY=
```

---

## 11. Ciclo de Vida, Compilación y Despliegue

### Comandos de Desarrollo y Construcción
- **Instalación de dependencias:** `npm install`
- **Servidor local (Full-stack Express + Vite):** `npm run dev`
- **Auditoría de tipos (TypeScript Linter):** `npm run lint`
- **Compilación de producción:**
  ```bash
  npm run build
  # Ejecuta: vite build && esbuild server.ts --bundle --platform=node --format=cjs --packages=external --sourcemap --outfile=dist/server.cjs
  ```
- **Inicio de producción en contenedor:** `npm start` (ejecuta `node dist/server.cjs`)

### Despliegue en Google Cloud Run
El proyecto incluye automatización directa para desplegar en Google Cloud Run:
```bash
# Otorgar permisos de ejecución al script
chmod +x deploy.sh

# Ejecutar despliegue guiado a Cloud Run
./deploy.sh
```
El contenedor expone el servicio en el puerto estándar configurado (`8080` en Cloud Run o `3000` en entornos de desarrollo), sirviendo de forma unificada tanto la API REST como la aplicación cliente SPA pre-compilada.
