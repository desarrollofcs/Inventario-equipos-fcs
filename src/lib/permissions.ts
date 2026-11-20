import { Equipo, Usuario, Alerta } from '../types';

/**
 * Enterprise Scope and Permissions Service
 * 
 * Provides centralized, deterministic access control and scope resolution
 * to protect against IDOR (Insecure Direct Object References) and BOLA (Broken Object Level Authorization).
 */

const ROOT_ADMIN_EMAILS = [
  'ejmora@fundacioncarlosslim.org',
  'desarrollo@desarrollofcs.mx'
];

export function isUserAdmin(userData: Usuario | null, userEmail?: string | null): boolean {
  if (!userData && !userEmail) return false;
  const email = (userData?.correo || userEmail || '').toLowerCase().trim();
  if (ROOT_ADMIN_EMAILS.includes(email)) return true;
  return userData?.rol === 'Administrador';
}

export function isUserSupport(userData: Usuario | null, userEmail?: string | null): boolean {
  if (isUserAdmin(userData, userEmail)) return true;
  return userData?.rol === 'Soporte TI';
}

export function isUserConsulta(userData: Usuario | null, userEmail?: string | null): boolean {
  return !isUserAdmin(userData, userEmail) && !isUserSupport(userData, userEmail);
}

export function canUserCreate(userData: Usuario | null, userEmail?: string | null): boolean {
  return isUserSupport(userData, userEmail);
}

export function canUserEdit(userData: Usuario | null, userEmail?: string | null): boolean {
  return isUserSupport(userData, userEmail);
}

export function canUserDelete(userData: Usuario | null, userEmail?: string | null): boolean {
  return isUserAdmin(userData, userEmail);
}

export function canUserExport(userData: Usuario | null, userEmail?: string | null): boolean {
  // Allow export for all authenticated users to facilitate external audit and reporting,
  // respecting their scoped visibility defined by filterEquiposByScope.
  return true;
}

/**
 * Validates if the authenticated user has authorization to view or interact with a specific equipment item.
 * Protects against URL parameter / ID tampering (IDOR).
 */
export function canUserAccessEquipment(userData: Usuario | null, equipo: Equipo, userEmail?: string | null): boolean {
  if (!userData && !userEmail) return false;
  
  // Administrators and Support TI have operational scope across all assets
  if (isUserSupport(userData, userEmail)) return true;

  // Lector / Consulta is scoped to their designated department or directly assigned assets
  const userArea = (userData?.area || '').trim().toLowerCase();
  const equipoArea = (equipo.area || '').trim().toLowerCase();
  const assignedUserId = equipo.usuarioAsignadoId || '';
  const currentUserId = userData?.id || '';

  // If assigned directly to user
  if (assignedUserId && assignedUserId === currentUserId) return true;

  // If in the same organizational area
  if (userArea && equipoArea && userArea === equipoArea) return true;

  // If user has no specific area configured and is in consultation, allow general view unless restricted
  if (!userArea) return true;

  return false;
}

export function canUserModifyEquipment(userData: Usuario | null, equipo: Equipo, userEmail?: string | null): boolean {
  if (!canUserEdit(userData, userEmail)) return false;
  return canUserAccessEquipment(userData, equipo, userEmail);
}

export function canUserDeleteEquipment(userData: Usuario | null, equipo: Equipo, userEmail?: string | null): boolean {
  if (!canUserDelete(userData, userEmail)) return false;
  return canUserAccessEquipment(userData, equipo, userEmail);
}

/**
 * Filters a list of equipment strictly by the authorized scope of the user
 */
export function filterEquiposByScope(userData: Usuario | null, equipos: Equipo[], userEmail?: string | null): Equipo[] {
  if (!userData && !userEmail) return [];
  if (isUserSupport(userData, userEmail)) return equipos;

  return equipos.filter(equipo => canUserAccessEquipment(userData, equipo, userEmail));
}

/**
 * Filters alerts to only include those belonging to equipment within the user's authorized scope
 */
export function filterAlertasByScope(
  userData: Usuario | null,
  alertas: Alerta[],
  equipos: Equipo[],
  userEmail?: string | null
): Alerta[] {
  if (!userData && !userEmail) return [];
  if (isUserSupport(userData, userEmail)) return alertas;

  const allowedEquipoIds = new Set(
    filterEquiposByScope(userData, equipos, userEmail).map(e => e.id)
  );

  return alertas.filter(alerta => allowedEquipoIds.has(alerta.equipoId));
}

/**
 * Filters tickets by authorized scope
 */
export function filterTicketsByScope(
  userData: Usuario | null,
  tickets: any[],
  equipos: Equipo[],
  userEmail?: string | null
): any[] {
  if (!userData && !userEmail) return [];
  if (isUserSupport(userData, userEmail)) return tickets;

  const allowedEquipoIds = new Set(
    filterEquiposByScope(userData, equipos, userEmail).map(e => e.id)
  );

  return tickets.filter(ticket => {
    if (ticket.equipoId && allowedEquipoIds.has(ticket.equipoId)) return true;
    if (ticket.usuarioId && ticket.usuarioId === userData?.id) return true;
    return false;
  });
}
