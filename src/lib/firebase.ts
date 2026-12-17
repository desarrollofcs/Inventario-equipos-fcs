import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyB8DqNGEyAHgtQFH2qQVECcZJ_ONrEpXl0",
  authDomain: "inventario-de-equipo-fcs.firebaseapp.com",
  projectId: "inventario-de-equipo-fcs",
  storageBucket: "inventario-de-equipo-fcs.firebasestorage.app",
  messagingSenderId: "684480608516",
  appId: "1:684480608516:web:2a6859cda35e342b4df851"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
