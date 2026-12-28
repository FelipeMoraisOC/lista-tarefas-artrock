// ── Entrada do conector: roda dentro do Claude, no computador ─
//
// O Claude inicia este programa e conversa com ele pela entrada e saída padrão
// (por isso: nunca use console.log aqui, só console.error).

import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore/lite';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { firebaseConfig } from '../../renderer/js/firebase-config.js';
import manifest from '../manifest.json';
import { criarServidor } from './servidor.js';
import { criarSessao } from './sessao.js';
import { criarEspelho } from './obsidian.js';

// Campo opcional: vazio, o Claude pode mandar o próprio marcador "${user_config…}"
const cofre = process.env.ARTROCK_OBSIDIAN?.trim();
const temCofre = !!cofre && !cofre.startsWith('${');

const app = initializeApp(firebaseConfig);
const sessao = criarSessao({
  auth: getAuth(app),
  db: getFirestore(app),
  email: process.env.ARTROCK_EMAIL,
  senha: process.env.ARTROCK_SENHA,
  espelho: temCofre ? criarEspelho(cofre) : null,
});

criarServidor(sessao, { version: manifest.version })
  .connect(new StdioServerTransport())
  .catch(err => { console.error(err); process.exit(1); });
