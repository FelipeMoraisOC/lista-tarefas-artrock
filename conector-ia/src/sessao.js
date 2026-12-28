// ── Login do conector: o mesmo email e senha do app ───────

import { signInWithEmailAndPassword } from 'firebase/auth';
import { criarServico, ErroDeUso } from './tarefas.js';

const ERROS_LOGIN = {
  'auth/invalid-email':          'O email configurado no conector é inválido.',
  'auth/user-disabled':          'Esta conta está desativada. Fale com o setor Admin.',
  'auth/user-not-found':         'Email ou senha incorretos.',
  'auth/wrong-password':         'Email ou senha incorretos.',
  'auth/invalid-credential':     'Email ou senha incorretos.',
  'auth/too-many-requests':      'Muitas tentativas de login. Espere alguns minutos.',
  'auth/network-request-failed': 'Sem conexão com a internet.',
};

// Entra só na primeira pergunta; se falhar, a próxima tenta de novo.
export function criarSessao({ auth, db, email, senha, espelho = null }) {
  let servico = null;

  async function entrar() {
    if (!email || !senha) throw new ErroDeUso('Preencha o email e a senha do ArtRock Tarefas nas configurações da extensão, no Claude.');
    try {
      const { user } = await signInWithEmailAndPassword(auth, email.trim(), senha);
      return criarServico({ db, uid: user.uid, espelho });
    } catch (err) {
      const texto = ERROS_LOGIN[err.code];
      if (!texto) throw err;
      throw new ErroDeUso(`Não consegui entrar no ArtRock Tarefas: ${texto} Confira nas configurações da extensão, no Claude.`);
    }
  }

  return () => {
    servico ??= entrar().catch(err => { servico = null; throw err; });
    return servico;
  };
}
