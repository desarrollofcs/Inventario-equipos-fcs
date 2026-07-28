import { collection, addDoc, doc, setDoc, serverTimestamp, getDocs, query, limit } from 'firebase/firestore';
import { db } from '../lib/firebase';

const EQUIPOS_SEED: any[] = [];

const USUARIOS_SEED = [
  { 
    id: 'admin-ejmora-uid',
    nombreCompleto: 'Enrique Juárez Mora', 
    correo: import.meta.env.VITE_ADMIN_BYPASS_EMAIL_1 || 'ejmora@fundacioncarlosslim.org', 
    rol: 'Administrador', 
    area: 'Dirección TI', 
    puesto: 'Director', 
    estado: 'activo',
    telefono: '',
    fotoPerfil: ''
  },
];

const ALERTAS_SEED: any[] = [];

export async function seedDatabase() {
  // Check if data already exists to avoid duplicates
  const q = query(collection(db, 'usuarios'), limit(1));
  const snap = await getDocs(q);
  if (!snap.empty) return;

  console.log("Seeding database...");

  for (const e of EQUIPOS_SEED) {
    await addDoc(collection(db, 'equipos'), {
      ...e,
      tipoAlmacenamiento: 'SSD',
      capacidadAlmacenamiento: '512GB',
      tamanoPantalla: '14"',
      creadoPor: 'system',
      creadoEn: serverTimestamp(),
      actualizadoEn: serverTimestamp()
    });
  }

  for (const u of USUARIOS_SEED) {
    await setDoc(doc(db, 'usuarios', u.id), {
      ...u,
      fechaCreacion: serverTimestamp(),
      ultimoAcceso: serverTimestamp()
    });
  }

  for (const a of ALERTAS_SEED) {
    await addDoc(collection(db, 'alertas'), {
      ...a,
      creadaEn: serverTimestamp()
    });
  }

  console.log("Database seeded successfully!");
}
