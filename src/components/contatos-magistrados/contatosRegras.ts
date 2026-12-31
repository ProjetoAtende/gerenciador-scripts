/** Regras do Contatos de Magistrados: quem atende cada vaga em um dia, textos e validações. */

export type Vaga = 'I' | 'II';
export const VAGAS: Vaga[] = ['I', 'II'];
export const VARAS = Array.from({ length: 45 }, (_, i) => i + 1);
export const DIAS = ['SEG', 'TER', 'QUA', 'QUI', 'SEX'];

/** r = nome do campo; v = conteúdo. */
export interface CampoExtra {
  r: string;
  v: string;
}
export type Tratamento = '' | 'Dr.' | 'Dra.';
export interface Titular {
  trat: Tratamento;
  nome: string;
  /** Não é titular: responde pela Vara por designação. */
  responde: boolean;
  email: string;
  sala: string;
  dias: string[];
  obs: string;
  campos: CampoExtra[];
}
export interface Substituto {
  trat: Tratamento;
  nome: string;
  /** Usa o e-mail (ou a sala) do titular em vez do próprio. */
  emailTit: boolean;
  email: string;
  salaTit: boolean;
  sala: string;
  dias: string[];
  obs: string;
  /** Divisão do trabalho entre os substitutos. */
  crit: string;
  /** Período próprio, dentro do da ausência; vazio = o mesmo. */
  ini: string;
  fim: string;
  campos: CampoExtra[];
}
export interface Substituicao {
  id: number;
  vara: number;
  vaga: Vaga;
  inicio: string;
  /** Vazio = sem data de término. */
  fim: string;
  lista: Substituto[];
  /** Só para Gestor e Curador. */
  por: string | null;
}
/** Só os campos que mudaram, valendo a partir de `inicio`. */
export interface Alteracao {
  id: number;
  vara: number;
  vaga: Vaga;
  inicio: string;
  dados: Partial<Titular>;
}
export interface Cadastro {
  /** Em ordem de início e de inclusão. */
  alteracoes: Alteracao[];
  substituicoes: Substituicao[];
}
export interface Textos {
  aviso: string;
  fontes: string;
}

export const TEXTOS_ORIGINAIS: Textos = {
  aviso:
    'O art. 3º, caput, do Provimento CG nº 09/2023 determina que os e-mails institucionais dos gabinetes sejam usados por advogados, promotores de justiça e defensores públicos exclusivamente para agendamento de atendimento por videoconferência.',
  fontes:
    'Consolidado a partir da Lista de Antiguidade dos Magistrados de 1º Grau, da Escala de Trabalho Presencial da SEMA 3, do Livro de Designações Atuais – Capital, da escala consolidada pela Secretaria da Primeira Instância e do levantamento realizado junto às unidades.',
};

// ── Datas (AAAA-MM-DD) ──────────────────────────────────────────────────────
export const dataBr = (d: string) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
export function somarDias(d: string, n: number): string {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
export const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/** 0 = domingo. */
export const diaDaSemana = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
export const periodo = (ini: string, fim: string) => (fim ? `de ${dataBr(ini)} a ${dataBr(fim)}` : `a partir de ${dataBr(ini)}, sem data de término`);
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const porExtenso = (d: string) => `${Number(d.slice(8, 10))} de ${MESES[Number(d.slice(5, 7)) - 1]} de ${d.slice(0, 4)}`;
const dentro = (dia: string, ini: string, fim: string) => (!ini || ini <= dia) && (!fim || dia <= fim);

// ── Textos ──────────────────────────────────────────────────────────────────
export const nomeVara = (n: number) => `${n}.ª Vara Cível`;
export const nomeVaga = (v: Vaga | null) => (v ? `Titular ${v}` : 'Vara toda');
export const comTratamento = (p: { trat: string; nome: string }) => `${p.trat} ${p.nome}`.trim();
export const nomes = (l: { trat: string; nome: string }[]) => l.map(comTratamento).join(' e ');

// ── Quem atende ─────────────────────────────────────────────────────────────
const VAZIO: Titular = { trat: '', nome: '', responde: false, email: '', sala: '', dias: [], obs: '', campos: [] };
/** Soma das alterações até o dia; nulo se ainda não havia cadastro. */
export function titularNoDia(c: Cadastro, vara: number, vaga: Vaga, dia: string): Titular | null {
  const partes = c.alteracoes.filter((a) => a.vara === vara && a.vaga === vaga && a.inicio <= dia).sort((a, b) => a.inicio.localeCompare(b.inicio) || a.id - b.id);
  return partes.length ? partes.reduce<Titular>((t, a) => ({ ...t, ...a.dados }), VAZIO) : null;
}
export interface Atendimento {
  titular: Titular | null;
  substituicao: Substituicao | null;
  /** Substitutos que atendem naquele dia (pode não haver, se os períodos próprios deixarem um vão). */
  ativos: Substituto[];
}
export function atendimento(c: Cadastro, vara: number, vaga: Vaga, dia: string): Atendimento {
  const s = c.substituicoes.find((x) => x.vara === vara && x.vaga === vaga && dentro(dia, x.inicio, x.fim)) ?? null;
  return { titular: titularNoDia(c, vara, vaga, dia), substituicao: s, ativos: s ? s.lista.filter((x) => dentro(dia, x.ini, x.fim)) : [] };
}
export const contatoDoSubstituto = (s: Substituto, t: Titular | null) => ({ email: s.emailTit ? (t?.email ?? '') : s.email, sala: s.salaTit ? (t?.sala ?? '') : s.sala });

export type Situacao = 'vigor' | 'programada' | 'encerrada';
export const situacao = (s: Pick<Substituicao, 'inicio' | 'fim'>, hoje: string): Situacao => (s.inicio > hoje ? 'programada' : !s.fim || s.fim >= hoje ? 'vigor' : 'encerrada');

/** Texto do botão "Copiar tudo". */
export function textoDaVaga(c: Cadastro, vara: number, vaga: Vaga, dia: string): string {
  const { titular: t, substituicao, ativos } = atendimento(c, vara, vaga, dia);
  const linhas = (nome: string, email: string, sala: string, dias: string[]) => `${nome}\nE-mail: ${email || 'não informado'}\nSala: ${sala || 'não informada'}\nPresencial: ${dias.join(', ') || 'não informado'}`;
  const cabeca = `${nomeVara(vara)}, ${nomeVaga(vaga)}\n`;
  if (!t) return `${cabeca}Sem cadastro`;
  if (!substituicao) return cabeca + linhas(comTratamento(t) + (t.responde ? ' (responde pela Vara)' : ''), t.email, t.sala, t.dias);
  if (!ativos.length) return `${cabeca}${comTratamento(t)}: ausência ${periodo(substituicao.inicio, substituicao.fim)}. Sem substituto informado.`;
  return (
    cabeca +
    ativos
      .map((s) => {
        const k = contatoDoSubstituto(s, t);
        const fim = s.fim || substituicao.fim;
        return linhas(`${comTratamento(s)} (respondendo por ${comTratamento(t)}${fim ? ` até ${dataBr(fim)}` : ''}${s.crit ? `; ${s.crit}` : ''})`, k.email, k.sala, s.dias);
      })
      .join('\n\n')
  );
}

// ── Atualizar contato ───────────────────────────────────────────────────────
export const emailValido = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.trim());
const camposCheios = (l: CampoExtra[]) => l.map((c) => ({ r: c.r.trim(), v: c.v.trim() })).filter((c) => c.r && c.v);
/** Campo personalizado com só uma das partes preenchida: seria descartado sem aviso. */
export const campoPelaMetade = (l: CampoExtra[]) => l.some((c) => Boolean(c.r.trim()) !== Boolean(c.v.trim()));
const limpar = (t: string) => t.replace(/\s+/g, ' ').trim();
export const limparTitular = (t: Titular): Titular => ({ ...t, nome: limpar(t.nome), email: t.email.trim().toLowerCase(), sala: limpar(t.sala), obs: limpar(t.obs), campos: camposCheios(t.campos) });
export const limparSubstituto = (s: Substituto): Substituto => ({ ...s, nome: limpar(s.nome), email: s.emailTit ? '' : s.email.trim().toLowerCase(), sala: s.salaTit ? '' : limpar(s.sala), obs: limpar(s.obs), crit: limpar(s.crit), campos: camposCheios(s.campos) });

const ROTULOS: [keyof Titular, string][] = [
  ['nome', 'Magistrado(a)'],
  ['responde', 'Situação'],
  ['email', 'E-mail'],
  ['sala', 'Sala'],
  ['dias', 'Dias presenciais'],
  ['obs', 'Observações'],
  ['campos', 'Campos personalizados'],
];
function dizer(t: Titular, k: keyof Titular): string {
  if (k === 'nome') return comTratamento(t);
  if (k === 'responde') return t.responde ? 'Responde pela Vara' : 'Titular';
  if (k === 'dias') return t.dias.join(', ');
  if (k === 'campos') return t.campos.map((c) => `${c.r}: ${c.v}`).join('; ');
  return String(t[k]);
}
export interface Mudanca {
  vaga: Vaga;
  rotulo: string;
  antes: string;
  agora: string;
}
/** O que mudou, para conferir (texto) e para enviar (só os campos diferentes). */
export function comparar(vaga: Vaga, antes: Titular, depois: Titular): { mudancas: Mudanca[]; dados: Partial<Titular> } {
  const novo = limparTitular(depois);
  const mudancas = ROTULOS.map(([k, rotulo]) => ({ vaga, rotulo, antes: dizer(antes, k) || '(vazio)', agora: dizer(novo, k) || '(vazio)' })).filter((m) => m.antes !== m.agora);
  const dados = Object.fromEntries(Object.entries(novo).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(antes[k as keyof Titular]))) as Partial<Titular>;
  return { mudancas, dados };
}
export const titularVazio = (): Titular => ({ ...VAZIO, dias: [], campos: [] });

// ── Substituições ───────────────────────────────────────────────────────────
export const substitutoVazio = (): Substituto => ({ trat: '', nome: '', emailTit: true, email: '', salaTit: true, sala: '', dias: [], obs: '', crit: '', ini: '', fim: '', campos: [] });
export interface FormularioSubstituicao {
  vara: number;
  vaga: Vaga;
  inicio: string;
  fim: string;
  semTermino: boolean;
  lista: Substituto[];
}
/** O que falta ou está errado; texto vazio = pode salvar. */
export function erroDaSubstituicao(c: Cadastro, f: FormularioSubstituicao, idAtual: number | null): string {
  const fim = f.semTermino ? '' : f.fim;
  if (!f.inicio) return 'Informe a data de início.';
  if (!f.semTermino && !fim) return 'Informe a data de término ou marque "Sem data de término".';
  if (fim && fim < f.inicio) return 'O término vem antes do início.';
  const choque = c.substituicoes.find((s) => s.id !== idAtual && s.vara === f.vara && s.vaga === f.vaga && s.inicio <= (fim || '9999') && (s.fim || '9999') >= f.inicio);
  if (choque) return `Já existe uma substituição desta vaga ${periodo(choque.inicio, choque.fim)}.`;
  if (f.lista.some((s) => limpar(s.nome).length < 3)) return 'Informe o nome de cada substituto.';
  if (f.lista.some((s) => !s.emailTit && !emailValido(s.email))) return 'Confira o e-mail do substituto.';
  if (f.lista.some((s) => campoPelaMetade(s.campos))) return 'Complete o nome e o conteúdo dos campos personalizados.';
  if (f.lista.some((s) => (s.ini && (s.ini < f.inicio || (fim && s.ini > fim))) || (s.fim && ((fim && s.fim > fim) || s.fim < (s.ini || f.inicio))))) return 'O período de cada substituto deve caber no da ausência.';
  return '';
}
/** Primeiro dia útil sem nenhum substituto (só ocorre com períodos próprios); vazio se não houver. */
export function diaSemSubstituto(f: FormularioSubstituicao): string {
  const fim = f.semTermino ? '' : f.fim;
  if (!f.inicio) return '';
  // Sem término, basta olhar até o dia seguinte ao último limite informado.
  const ultimo = fim || somarDias([f.inicio, ...f.lista.flatMap((s) => [s.ini, s.fim])].sort().pop() ?? f.inicio, 7);
  for (let d = f.inicio, n = 0; d <= ultimo && n < 800; d = somarDias(d, 1), n++) {
    if (![0, 6].includes(diaDaSemana(d)) && !f.lista.some((s) => dentro(d, s.ini, s.fim))) return d;
  }
  return '';
}
