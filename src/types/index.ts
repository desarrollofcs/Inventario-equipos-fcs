export interface Equipment {
  id: string;
  name: string;
  brand: string;
  model: string;
  serialNumber: string;
  category: EquipmentCategory;
  status: EquipmentStatus;
  purchaseDate: string;
  notes: string;
  assignedTo?: string;
  assignedDate?: string;
  createdAt: string;
  updatedAt: string;
}

export type EquipmentCategory =
  | 'laptop'
  | 'desktop'
  | 'monitor'
  | 'printer'
  | 'network'
  | 'phone'
  | 'tablet'
  | 'accessory'
  | 'other';

export type EquipmentStatus =
  | 'available'
  | 'assigned'
  | 'maintenance'
  | 'retired';

export interface Assignment {
  id: string;
  equipmentId: string;
  assigneeName: string;
  assigneeArea: string;
  assignedDate: string;
  returnDate?: string;
  notes: string;
}

export interface User {
  id: string;
  username: string;
  password: string;
  name: string;
  role: 'admin' | 'viewer';
}

export const CATEGORY_LABELS: Record<EquipmentCategory, string> = {
  laptop: 'Laptop',
  desktop: 'Desktop',
  monitor: 'Monitor',
  printer: 'Impresora',
  network: 'Red',
  phone: 'Teléfono',
  tablet: 'Tablet',
  accessory: 'Accesorio',
  other: 'Otro',
};

export const STATUS_LABELS: Record<EquipmentStatus, string> = {
  available: 'Disponible',
  assigned: 'Asignado',
  maintenance: 'En mantenimiento',
  retired: 'Dado de baja',
};

export const STATUS_COLORS: Record<EquipmentStatus, string> = {
  available: 'bg-green-100 text-green-800',
  assigned: 'bg-blue-100 text-blue-800',
  maintenance: 'bg-yellow-100 text-yellow-800',
  retired: 'bg-red-100 text-red-800',
};
