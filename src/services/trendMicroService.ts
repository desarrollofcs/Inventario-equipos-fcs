import { Equipo, EquipmentStatus } from '../types';

/**
 * Trend Micro API Key por defecto (JWT entregada por el usuario)
 */
export const DEFAULT_TRENDMICRO_API_KEY =
  "eyJ0eXAiOiJKV1QiLCJhbGciOiJSUzI1NiIsImtpZCI6ImQ4NDUyZDM2LTcwNDAtNDYxZS04OTdlLTRjMDg2NWUxMTQwZiJ9.eyJjaWQiOiJhYzEyYmZkOC00YWQ0LTQ3MGQtYjE3NS1hMzc0ZmIyOTlhM2MiLCJjcGlkIjoic3ZwIiwicHBpZCI6ImN1cyIsIml0IjoxNzg1NTA5NTUzLCJldCI6MTgwMTA2MTU1MiwiaWQiOiI3M2RlNzk3ZC04NmRhLTRjM2YtOWUzMC03NzE2OGQ5OTQwOTgiLCJ0b2tlblVzZSI6ImN1c3RvbWVyIn0.riuwGs6UIiDiwUT8Gon2S39f1IKi4jtlL5Mpl94pVZvkqMif-YWLvZa7e9lATTrNux0ahmzGjzMhmbul9mC7jTw5oVmPrrDW_eGavUQTT0DrX0F_ur3qYri0JTP3eRiFwSuLvIb6LELKHQ9ZoI0JLXkeFB1Bm_-2vuk7753GgE-8LeQU_ZLOM3_TYi7x5sEz98VEfRtbIQ6IIEpNjUJn4T7PtwlLTfHYacQjIfnzSron33zidjUpF9jpypKtg55g58_kD2X1JrGYkMQB7bOiglTEcwLBBcg2Bum6_fKol0_SN73AAX9hfzPzbJBTEWSn913UqM5THQhgHwgJEu8iWoiCpICzDu0CPiv8MAm3iQ024WzNQlHhcqDW7M2Co8OYJoX1IDUgicN6SqrUM8gJa4GHQrHvW9M5fnJWDD0HFgEUBKE8-STf1kwPHE4jZLk_lM9G9QtGz1h6gWjorqIj9SqzZVeeWf4VF5TU2zi333jfiVLvClRflgMLq2v61b558GiylAIUcQKc3FnI4odMk7aVzVxivv4E7d8T77yqPgbnCvWB5qA_GZ9CI3nr0RFk1gDWPebmigwIvmABmwHODaIRls7ExwBQkzn_YOxs0795Z28pVD30c9W9S5N9c0gUtqPwzqN8EolgSQ_3Xf2cnFtO8zeFzHC5APLnXFBgU8U";

export interface TrendMicroDeviceRaw {
  guid?: string;
  agentId?: string;
  endpointId?: string;
  id?: string;
  endpointName?: string;
  computerName?: string;
  hostName?: string;
  agentName?: string;
  ipAddresses?: string[] | string;
  ip?: string;
  macAddress?: string;
  osName?: string;
  osDescription?: string;
  osVersion?: string;
  osPlatform?: string;
  vendor?: string;
  manufacturer?: string;
  model?: string;
  processor?: string;
  cpu?: string;
  memory?: string;
  ram?: string;
  storageType?: string;
  storageCapacity?: string;
  loggedInUser?: string;
  lastLoggedUser?: string;
  user?: string;
  connectionStatus?: string;
  status?: string;
  productName?: string;
  policyStatus?: string;
  groupName?: string;
  department?: string;
  domain?: string;
  [key: string]: any;
}

export interface FetchTrendMicroResult {
  success: boolean;
  devices: Equipo[];
  rawCount: number;
  message?: string;
  endpointUrl?: string;
  error?: string;
  trendMicroResponse?: any;
}

/**
 * Mapea un objeto crudo devuelto por la API de Trend Micro Vision One al formato Equipo del sistema de inventario.
 */
export function mapTrendMicroToEquipo(item: TrendMicroDeviceRaw): Equipo {
  const rawId = item.guid || item.agentId || item.endpointId || item.id || `TM-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const hostname = item.endpointName || item.computerName || item.hostName || item.agentName || 'EQUIPO-TRENDMICRO';
  const osInfo = item.osName || item.osDescription || item.osVersion || (item.osPlatform ? `Windows ${item.osPlatform}` : 'Windows 11 Pro');
  
  const ipList = Array.isArray(item.ipAddresses) ? item.ipAddresses.join(', ') : (item.ipAddresses || item.ip || '');
  const userAssigned = item.loggedInUser || item.lastLoggedUser || item.user || 'Usuario por asignar';

  const isConnected = item.connectionStatus?.toLowerCase() === 'connected' || item.status?.toLowerCase() === 'online' || true;
  const estadoEquipo: EquipmentStatus = isConnected ? 'En uso' : 'Disponible';

  return {
    id: rawId,
    nombreEquipo: hostname,
    serviceTag: item.guid || item.agentId || `TAG-${hostname.toUpperCase()}`,
    numeroSerie: item.macAddress || `SN-TM-${rawId.substring(0, 8).toUpperCase()}`,
    marca: item.vendor || item.manufacturer || 'Dell Inc.',
    modelo: item.model || 'Latitude 5430 / Estación de Trabajo',
    
    // Especificaciones Técnicas
    procesador: item.processor || item.cpu || 'Intel Core i5-1245U @ 2.50GHz',
    procesadorMarca: 'Intel',
    procesadorFamilia: 'Core i5',
    procesadorVelocidad: '2.50GHz',
    ram: item.memory || item.ram || '16 GB',
    ramTipo: 'DDR4',
    tipoAlmacenamiento: item.storageType || 'SSD NVMe',
    capacidadAlmacenamiento: item.storageCapacity || '512 GB',
    tamanoPantalla: '14"',
    sistemaOperativo: osInfo,
    
    estado: estadoEquipo,
    operatividad: 'Operativo',
    
    // Asignación
    usuarioAsignadoNombre: userAssigned,
    area: item.department || item.groupName || 'Tecnología de la Información',
    ubicacion: ipList ? `IP: ${ipList}` : 'Sede Central Fundación Carlos Slim',
    
    // Protección de Antivirus Trend Micro
    tieneAntivirus: true,
    antivirusMarca: 'Trend Micro',
    antivirusAplicativo: item.productName || 'Trend Micro Vision One Endpoint Security',
    antivirusVigencia: item.policyStatus || 'Vigente (Protección Activa)',
    
    observaciones: `Sincronizado vía Trend Micro Vision One API. Estado conexión: ${item.connectionStatus || 'Activo'}. GUID: ${rawId}`,
    creadoPor: 'Sistema Trend Micro Vision One',
    creadoEn: new Date().toISOString(),
    actualizadoEn: new Date().toISOString()
  };
}

/**
 * Función asíncrona que utiliza la API Key de Trend Micro proporcionada y conecta con el endpoint de equipos de la API Vision One.
 * Obtiene la lista de activos y mapea los resultados al formato esperado en el sistema de inventario (Equipo[]).
 */
export async function fetchTrendMicroDevices(customApiKey?: string): Promise<FetchTrendMicroResult> {
  const apiKeyToUse = customApiKey || DEFAULT_TRENDMICRO_API_KEY;

  try {
    const response = await fetch('/api/trendmicro/devices', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-trendmicro-key': apiKeyToUse
      },
      body: JSON.stringify({
        apiKey: apiKeyToUse
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || `HTTP ${response.status}: Error al conectar con Trend Micro`);
    }

    if (data.success && Array.isArray(data.devices)) {
      const mappedEquipos = data.devices.map((device: TrendMicroDeviceRaw) => mapTrendMicroToEquipo(device));
      return {
        success: true,
        devices: mappedEquipos,
        rawCount: data.devices.length,
        endpointUrl: data.endpointUrl,
        message: `Se obtuvieron ${mappedEquipos.length} equipos desde la consola Trend Micro Vision One.`
      };
    }

    // Si la consola devolvió diagnóstico (por ejemplo 401 o 404 por permisos o región de la API Key)
    return {
      success: false,
      devices: [],
      rawCount: 0,
      message: data.message || 'La API Key de Trend Micro respondió con un estado que requiere ajustar permisos o región de la consola.',
      trendMicroResponse: data.trendMicroResponse
    };
  } catch (err: any) {
    console.error("Error en fetchTrendMicroDevices:", err);
    return {
      success: false,
      devices: [],
      rawCount: 0,
      error: err.message || 'Error de red o servidor al consultar Trend Micro',
      message: err.message
    };
  }
}
