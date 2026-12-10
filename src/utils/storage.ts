import type { Equipment, Assignment, User } from '../types';

const KEYS = {
  equipment: 'inventory_equipment',
  assignments: 'inventory_assignments',
  users: 'inventory_users',
  currentUser: 'inventory_current_user',
};

function get<T>(key: string, fallback: T): T {
  const data = localStorage.getItem(key);
  return data ? JSON.parse(data) : fallback;
}

function set<T>(key: string, value: T) {
  localStorage.setItem(key, JSON.stringify(value));
}

export const storage = {
  getEquipment: (): Equipment[] => get(KEYS.equipment, []),
  setEquipment: (data: Equipment[]) => set(KEYS.equipment, data),

  getAssignments: (): Assignment[] => get(KEYS.assignments, []),
  setAssignments: (data: Assignment[]) => set(KEYS.assignments, data),

  getUsers: (): User[] => {
    const users = get<User[]>(KEYS.users, []);
    if (users.length === 0) {
      const defaults: User[] = [
        { id: '1', username: 'admin', password: 'admin123', name: 'Administrador', role: 'admin' },
        { id: '2', username: 'viewer', password: 'viewer123', name: 'Consulta', role: 'viewer' },
      ];
      set(KEYS.users, defaults);
      return defaults;
    }
    return users;
  },
  setUsers: (data: User[]) => set(KEYS.users, data),

  getCurrentUser: (): User | null => get(KEYS.currentUser, null),
  setCurrentUser: (user: User | null) => set(KEYS.currentUser, user),
};
