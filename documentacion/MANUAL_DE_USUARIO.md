# 📘 Manual de Usuario y Guía Operativa
## Sistema de Control de Inventario y Seguridad TI - Fundación Carlos Slim

---

## 💻 1. Introducción y Propósito
Este manual está dirigido al personal administrativo, técnicos de Soporte TI y colaboradores de la **Fundación Carlos Slim**. El sistema permite centralizar el control de los activos informáticos, asegurar el cumplimiento de las políticas de seguridad de la información, monitorear la protección de los antivirus (Trend Micro) y dar seguimiento a alertas e incidencias técnicas en tiempo real.

---

## 🔑 2. Acceso e Inicio de Sesión (Autenticación 2FA)

Para garantizar la máxima seguridad en los accesos al inventario de la institución, la plataforma utiliza un proceso de **Autenticación en Dos Pasos (2FA)**.

### Paso 1: Ingreso de Credenciales
1. Ingrese a la dirección web oficial del sistema.
2. Introduzca su **Correo Electrónico Institucional** (ejemplo: `usuario@fundacioncarlosslim.org`).
3. Introduzca su **Contraseña** registrada.
4. Haga clic en el botón **"Iniciar Sesión"**.

### Paso 2: Verificación de Código de Seguridad (2FA)
1. Al validar sus credenciales, se desplegará una pantalla solicitando un **Código de Verificación de 6 dígitos**.
2. Revise la bandeja de entrada de su correo institucional. Recibirá un mensaje proveniente de `Seguridad TI - FCS` con el título **"Código de Verificación de Seguridad (2FA)"**.
3. Ingrese los 6 dígitos en la casilla correspondiente.
4. Haga clic en **"Validar e Ingresar"**.

> 💡 **Nota:** Si no recibe el código dentro de 60 segundos, haga clic en el botón **"Reenviar código"**. Asegúrese de revisar la carpeta de *Spam* o *Correo no deseado*.

---

## 📊 3. Módulo 1: Dashboard (Panel Principal)

Al ingresar a la plataforma, la pantalla principal muestra un resumen ejecutivo con los datos clave del estado actual del parque informático:

- **Métricas Principales (KPIs):**
  - **Total de Equipos:** Cantidad total de activos registrados.
  - **Equipos Protegidos:** Porcentaje y número de equipos con protección antivirus actualizada.
  - **Alertas Pendientes:** Incidencias o amenazas que requieren atención técnica inmediata.
  - **Usuarios Activos:** Total de colaboradores con cuenta activa en el sistema.
- **Gráficos de Distribución:** Visualización por tipo de equipo (Laptops, Desktops, Servidores, Impresoras, etc.) y por sucursal/departamento.
- **Lista de Actividad Reciente:** Historial de las últimas asignaciones, cambios de estado y mantenimiento realizador en los activos.

---

## 💻 4. Módulo 2: Inventario de Equipos

El módulo de **Equipos** es el núcleo de la gestión del patrimonio tecnológico.

### Registro de un Nuevo Equipo (Solo Administradores y Soporte TI)
1. Diríjase a la sección **Equipos** en el menú lateral.
2. Haga clic en el botón **"+ Registrar Equipo"** en la parte superior derecha.
3. Complete el formulario con la información requerida:
   - **Nombre/Identificador del Equipo:** Ej. `DESK-TI-01`.
   - **Tipo de Activo:** Seleccione entre Laptop, Desktop, Servidor, Impresora, Smartphone, etc.
   - **Marca y Modelo:** Ej. `Dell Latitude 5420`.
   - **Número de Serie:** Código único del fabricante.
   - **Responsable Asignado:** Nombre del colaborador a cargo.
   - **Ubicación / Departamento:** Ej. `Sistemas / Sede Central`.
   - **Estado Operativo:** Activo, En Mantenimiento, Reservado o Baja.
4. Oprima **"Guardar Equipo"**.

### Buscador y Filtros Avanzados
Puede localizar cualquier equipo rápidamente utilizando la barra de búsqueda superior filtrando por:
- Nombre o Número de Serie.
- Responsable del equipo.
- Estado de garantía o estado de protección.

---

## 🛡️ 5. Módulo 3: Salud del Antivirus (Trend Micro)

El módulo **Trend Micro / Salud de Seguridad** permite verificar la salud de los agentes de protección instalados en cada terminal.

### Estados de Salud:
- 🟢 **Protegido:** El agente antivirus está instalado, activo y con las firmas de virus actualizadas a la última versión.
- 🟡 **En Riesgo / Advertencia:** El agente requiere actualización de parches o lleva más de 7 días sin conectarse a la consola central.
- 🔴 **Desactualizado / Vulnerable:** Sin protección antivirus activa o con amenazas no neutralizadas detectadas.

### Diagnóstico por Inteligencia Artificial (Gemini)
El sistema incluye un asistente que analiza automáticamente los códigos de error reportados por los agentes Trend Micro y proporciona recomendaciones de solución paso a paso para los técnicos de soporte.

---

## 🚨 6. Módulo 4: Alertas y Tickets

Este módulo administra las solicitudes de soporte y las alertas de seguridad generadas automáticamente por el sistema.

- **Niveles de Prioridad:**
  - 🔴 **Crítica:** Falla total de servidor o detección de malware activo.
  - 🟠 **Alta:** Equipo inoperativo o sin antivirus.
  - 🟡 **Media:** Mantenimiento preventivo o solicitud de perifericos.
  - 🔵 **Baja:** Ajustes menores de configuración.
- **Cambio de Estado de un Ticket:**
  Los técnicos pueden cambiar el estado de las incidencias a `Pendiente`, `En Proceso` o `Resuelta`, agregando notas de seguimiento del trabajo realizado.

---

## 📈 7. Módulo 5: Reportes y Exportación

Para auditorías e informes directivos, la sección de **Reportes** permite generar y exportar la información del sistema en múltiples formatos:

- **Formatos Disponibles:** PDF Ejecutivo, Archivo de Excel (.xlsx) o CSV.
- **Tipos de Informe:**
  - Inventario completo de activos por sucursal.
  - Reporte de cumplimiento de antivirus Trend Micro.
  - Bitácora de movimientos y asignaciones de equipos.
  - Historial de accesos y conexiones de usuarios.

---

## 👥 8. Módulo 6: Gestión de Usuarios (Administradores)

La administración de cuentas está reservada para el rol de **Administrador**:

- **Roles del Sistema:**
  - **Administrador:** Acceso completo, alta/baja de usuarios, eliminación de registros y configuración general.
  - **Soporte TI:** Creación y edición de equipos, gestión de alertas y resolución de tickets.
  - **Usuario:** Consulta de equipos asignados y reporte de fallas.
- **Activar / Inactivar Usuarios:** Si un colaborador deja la institución, su cuenta puede ser marcada como `Inactiva` inmediatamente para revocar el acceso sin perder el historial de sus actividades.

---

## ❓ 9. Preguntas Frecuentes y Solución de Problemas

### 1. ¿Qué hago si no me llega el correo con el código 2FA?
- Verifique que el correo ingresado en el paso 1 sea correcto.
- Revise la carpeta de *Correo no deseado (Spam)* o *Promociones*.
- Espere 60 segundos y presione **"Reenviar código"**.
- Si el problema persiste, contacte al Administrador del sistema o al departamento de Soporte TI.

### 2. ¿Cómo solicito un cambio de equipo o reporte de falla?
- Ingrese al menú **Alertas / Tickets**, haga clic en **"+ Crear Ticket"** y describa la falla junto con el número de serie o nombre del equipo afectado.

### 3. Muestra el mensaje "Permisos insuficientes" al intentar editar un registro.
- Ciertas acciones (como dar de baja un equipo o eliminar un usuario) están restringidas a usuarios con rol de **Administrador**. Solicite apoyo a su jefe de área o administrador del sistema.

---
*Para mayor información o soporte técnico adicional, comuníquese con el departamento de TI en `desarrollo@desarrollofcs.mx`.*
