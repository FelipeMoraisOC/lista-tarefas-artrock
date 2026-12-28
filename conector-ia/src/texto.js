// ── Texto e datas: comparar nomes como uma pessoa falaria ──

// "Kaká " → "kaka"
export const norm = s => String(s ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Acha um item pelo nome (sem ligar para acento e maiúsculas): primeiro o nome
 * exato; senão, quem tem todas as palavras pedidas no começo de alguma palavra.
 * Nunca escolhe entre dois: devolve o erro com as opções para a IA perguntar.
 *
 * @returns {{ item?: object, erro?: string }}
 */
export function acharPorNome(lista, nome, rotulo) {
  const alvo = norm(nome);
  if (!alvo) return { erro: `Informe ${rotulo}.` };

  let achados = lista.filter(x => norm(x.name) === alvo);
  if (!achados.length) {
    const palavras = alvo.split(' ');
    achados = lista.filter(x => {
      const doNome = norm(x.name).split(' ');
      return palavras.every(p => doNome.some(n => n.startsWith(p)));
    });
  }
  if (achados.length === 1) return { item: achados[0] };

  const nomes = (achados.length ? achados : lista).map(x => x.name).join(', ');
  return {
    erro: achados.length
      ? `"${nome}" serve para mais de um cadastro em ${rotulo}: ${nomes}. Pergunte qual é.`
      : `Não encontrei "${nome}" em ${rotulo}. Opções: ${nomes || 'nenhuma'}.`,
  };
}

// "2026-12-28" que existe no calendário (31/02 não passa)
export function dataValida(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s ?? '')) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function somarDias(dia, n) {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
