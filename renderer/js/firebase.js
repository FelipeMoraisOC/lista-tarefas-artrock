// ── Firebase — inicialização do app, auth e Firestore ─────
//
// Os valores do projeto ficam em firebase-config.js.

import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  enableIndexedDbPersistence,
} from 'firebase/firestore';
import { firebaseConfig } from './firebase-config.js';

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db   = getFirestore(app);

// ── Persistência offline (IndexedDB) ──────────────────────
// Permite que o app funcione sem internet — os dados já carregados
// permanecem acessíveis e escritas são enfileiradas até reconectar.
enableIndexedDbPersistence(db).catch(err => {
  if (err.code === 'failed-precondition')
    console.warn('[Firebase] Persistência offline indisponível — múltiplas abas abertas.');
  else if (err.code === 'unimplemented')
    console.warn('[Firebase] Persistência offline não suportada neste ambiente.');
});

// ── Emuladores locais (descomentar para desenvolvimento local) ─
// connectAuthEmulator(auth, 'http://127.0.0.1:9099');
// connectFirestoreEmulator(db, '127.0.0.1', 8080);
