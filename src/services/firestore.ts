import {
  collection,
  doc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Equipment, Assignment, User } from '../types';

const col = {
  equipos: collection(db, 'equipos'),
  asignaciones: collection(db, 'asignaciones'),
  usuarios: collection(db, 'usuarios'),
  historial: collection(db, 'historial'),
  alertas: collection(db, 'alertas'),
};

export async function getEquipment(): Promise<Equipment[]> {
  const snap = await getDocs(col.equipos);
  return snap.docs.map(d => ({ id: d.id, ...d.data() } as Equipment));
}

export async function addEquipment(eq: Omit<Equipment, 'id'>): Promise<string> {
  const ref = await addDoc(col.equipos, {
    ...eq,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  return ref.id;
}

export async function updateEquipment(id: string, data: Partial<Equipment>): Promise<void> {
  await updateDoc(doc(db, 'equipos', id), {
    ...data,
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteEquipment(id: string): Promise<void> {
  await deleteDoc(doc(db, 'equipos', id));
}

export async function getAssignments(): Promise<Assignment[]> {
  const snap = await getDocs(col.asignaciones);
  return snap.docs.map(d => ({ id: d.id, ...d.data() } as Assignment));
}

export async function addAssignment(a: Omit<Assignment, 'id'>): Promise<string> {
  const ref = await addDoc(col.asignaciones, a);
  return ref.id;
}

export async function updateAssignment(id: string, data: Partial<Assignment>): Promise<void> {
  await updateDoc(doc(db, 'asignaciones', id), data);
}

export async function getUsers(): Promise<User[]> {
  const snap = await getDocs(col.usuarios);
  return snap.docs.map(d => ({ id: d.id, ...d.data() } as User));
}

export async function addUser(u: Omit<User, 'id'>): Promise<string> {
  const ref = await addDoc(col.usuarios, u);
  return ref.id;
}

export async function deleteUser(id: string): Promise<void> {
  await deleteDoc(doc(db, 'usuarios', id));
}

export async function loginUser(username: string, password: string): Promise<User | null> {
  const q = query(col.usuarios, where('username', '==', username));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const userDoc = snap.docs[0];
  const data = userDoc.data() as Omit<User, 'id'>;
  if (data.password !== password) return null;
  return { id: userDoc.id, ...data };
}

export async function addHistorial(entry: {
  tipo: string;
  descripcion: string;
  equipoId?: string;
  usuario?: string;
}): Promise<void> {
  await addDoc(col.historial, {
    ...entry,
    fecha: new Date().toISOString(),
  });
}
