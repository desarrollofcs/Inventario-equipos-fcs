import { useState, useEffect, useCallback } from 'react';
import * as fs from '../services/firestore';
import type { Equipment, Assignment, User } from '../types';

export function useEquipment() {
  const [items, setItems] = useState<Equipment[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    const data = await fs.getEquipment();
    setItems(data);
    setLoading(false);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const add = async (eq: Omit<Equipment, 'id'>) => {
    const id = await fs.addEquipment(eq);
    await refresh();
    return id;
  };

  const update = async (id: string, data: Partial<Equipment>) => {
    await fs.updateEquipment(id, data);
    await refresh();
  };

  const remove = async (id: string) => {
    await fs.deleteEquipment(id);
    await refresh();
  };

  return { items, loading, refresh, add, update, remove };
}

export function useAssignments() {
  const [items, setItems] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    const data = await fs.getAssignments();
    setItems(data);
    setLoading(false);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const add = async (a: Omit<Assignment, 'id'>) => {
    const id = await fs.addAssignment(a);
    await refresh();
    return id;
  };

  const update = async (id: string, data: Partial<Assignment>) => {
    await fs.updateAssignment(id, data);
    await refresh();
  };

  return { items, loading, refresh, add, update };
}

export function useUsers() {
  const [items, setItems] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    const data = await fs.getUsers();
    setItems(data);
    setLoading(false);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const add = async (u: Omit<User, 'id'>) => {
    await fs.addUser(u);
    await refresh();
  };

  const remove = async (id: string) => {
    await fs.deleteUser(id);
    await refresh();
  };

  return { items, loading, refresh, add, remove };
}
