/** Regras do aplicativo Prazos das UPJs: itens, formatos e contas de data. O servidor confere tudo de novo. */

export type FormatoPrazo = 'emdia' | 'data' | 'semana' | 'quinzena' | 'mes' | 'outros';

export interface Prazo {
  f: FormatoPrazo;
  /** AAAA-MM-DD (formato "data"). */
  data?: string;
  /** 1.ª, 2.ª… (semana e quinzena). */
  n?: number;
  /** AAAA-MM (semana, quinzena e mês). */
  mes?: string;
  txt?: string;
}
export interface LinhaPrazo {
  plat: string;
  tipo: string;
  prazo: Prazo;
}
/** Linha ainda em preenchimento. */
export type LinhaRascunho = Omit<LinhaPrazo, 'prazo'> & { prazo: Prazo | null };

export type CategoriaPrazo = 'cumprimento' | 'decurso' | 'mle' | 'sisbajud' | 'pesquisas' | 'obs';
export type ItemPrazo = 'cumprimento' | 'decurso' | 'mle-exp' | 'mle-conf' | 'sis-det' | 'sis-an' | 'pesquisas';

export const PLATAFORMAS = ['Geral', 'SAJ', 'Eproc'];
export const OUTROS_PRONTOS = ['Feito pelo Gabinete', 'Suspenso'];

export const CATEGORIAS: { id: CategoriaPrazo; nome: string; ajuda: string; tipos: string[] }[] = [
  { id: 'cumprimento', nome: 'Cumprimento Geral', ajuda: 'Mandados, cartas, ofícios, precatórias e atos correlatos.', tipos: ['Mandados', 'Cartas', 'Ofícios', 'Precatórias', 'Outros'] },
  { id: 'decurso', nome: 'Decurso de Prazo', ajuda: 'Processos com prazo encerrado, aguardando análise da UPJ.', tipos: [] },
  { id: 'mle', nome: 'MLEs', ajuda: 'Mandados de Levantamento Eletrônico.', tipos: [] },
  { id: 'sisbajud', nome: 'Sisbajud', ajuda: 'Bloqueios de valores.', tipos: [] },
  { id: 'pesquisas', nome: 'Pesquisas Patrimoniais', ajuda: 'Infojud, Renajud, Sniper e demais sistemas.', tipos: ['Infojud', 'Renajud', 'Sniper', 'Petrus', 'Serasajud', 'Arisp', 'Prevjud', 'CNIB', 'SREI', 'Outros'] },
];
export const OBSERVACOES_GERAIS = { id: 'obs' as const, nome: 'Observações Gerais' };
export const CATEGORIAS_E_OBS: { id: CategoriaPrazo; nome: string }[] = [...CATEGORIAS, OBSERVACOES_GERAIS];
export const nomeCategoria = (id: string) => CATEGORIAS_E_OBS.find((c) => c.id === id)?.nome ?? id;

/** Nomes iguais aos da planilha; `forte` é o trecho em negrito. */
export const ITENS: { id: ItemPrazo; cat: CategoriaPrazo; nome: string; forte?: string }[] = [
  { id: 'cumprimento', cat: 'cumprimento', nome: 'Data mais antiga do Cumprimento Geral' },
  { id: 'decurso', cat: 'decurso', nome: 'Data mais antiga do Decurso de Prazo' },
  { id: 'mle-exp', cat: 'mle', nome: 'Data mais antiga da fila de expedição de MLEs', forte: 'expedição' },
  { id: 'mle-conf', cat: 'mle', nome: 'Data mais antiga da fila de conferência de MLEs', forte: 'conferência' },
  { id: 'sis-det', cat: 'sisbajud', nome: 'Data da determinação de bloqueio mais antiga', forte: 'bloqueio' },
  { id: 'sis-an', cat: 'sisbajud', nome: 'Data da análise de bloqueio mais antiga', forte: 'análise' },
  { id: 'pesquisas', cat: 'pesquisas', nome: 'Ordem de pesquisa patrimonial mais antiga' },
];
export const itemPorId = (id: string) => ITENS.find((i) => i.id === id);

const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dois = (n: number) => String(n).padStart(2, '0');

export const dataBr = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
export const mesTexto = (mes: string) => `${MES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;

/** Do mês atual para trás. */
export function mesesRecentes(hoje: string, quantos = 24): string[] {
  const fim = Number(hoje.slice(0, 4)) * 12 + Number(hoje.slice(5, 7)) - 1;
  return Array.from({ length: quantos }, (_, k) => `${Math.floor((fim - k) / 12)}-${dois(((fim - k) % 12) + 1)}`);
}

/** Fevereiro de 28 dias não tem a 5.ª semana (que começa no dia 29). */
export const semanasDoMes = (mes: string) => (new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate() < 29 ? 4 : 5);

export function textoPrazo(p: Prazo, curto = false): string {
  if (p.f === 'emdia') return 'Em Dia';
  if (p.f === 'data') return dataBr(p.data ?? '');
  if (p.f === 'outros') return p.txt ?? '';
  const mes = p.mes ?? '';
  const mesFinal = curto ? `${MES[Number(mes.slice(5, 7)) - 1].slice(0, 3)}/${mes.slice(2, 4)}` : mesTexto(mes);
  if (p.f === 'mes') return mesFinal.charAt(0).toUpperCase() + mesFinal.slice(1);
  const nome = p.f === 'semana' ? (curto ? 'sem.' : 'semana de') : curto ? 'quinz.' : 'quinzena de';
  return `${p.n}.ª ${nome} ${mesFinal}`;
}

export function completo(p: Prazo | null | undefined): p is Prazo {
  if (!p) return false;
  if (p.f === 'emdia') return true;
  if (p.f === 'data') return /^20\d\d-\d\d-\d\d$/.test(p.data ?? '');
  if (p.f === 'outros') return Boolean(p.txt?.trim());
  if (p.f === 'mes') return Boolean(p.mes);
  return Boolean(p.mes && p.n && (p.f !== 'semana' || p.n <= semanasDoMes(p.mes)));
}

/** Data usada nas contas (mesma regra de prazos_data_ref no banco). "Outros" não vira data. */
export function dataRef(p: Prazo, informadoEm: string): string | null {
  switch (p.f) {
    case 'emdia':
      return informadoEm.slice(0, 10);
    case 'data':
      return p.data ?? null;
    case 'mes':
      return `${p.mes}-01`;
    case 'quinzena':
      return `${p.mes}-${p.n === 2 ? '16' : '01'}`;
    case 'semana':
      return `${p.mes}-${dois(1 + ((p.n ?? 1) - 1) * 7)}`;
    default:
      return null;
  }
}

/** O prazo é a data mais antiga da fila: não pode ser posterior ao dia em que foi informado. */
export function ehFuturo(p: Prazo | null, informadoEm: string): boolean {
  const d = completo(p) ? dataRef(p, informadoEm) : null;
  return d !== null && d > informadoEm.slice(0, 10);
}
export const pronto = (p: Prazo | null | undefined, informadoEm: string): p is Prazo => completo(p) && !ehFuturo(p, informadoEm);

/** Entre os desdobramentos, vale o mais antigo; se nenhum tiver data, o primeiro. */
export function maisAntigo(linhas: LinhaPrazo[], informadoEm: string): Prazo {
  let melhor: { prazo: Prazo; data: string } | null = null;
  for (const l of linhas) {
    const data = dataRef(l.prazo, informadoEm);
    if (data && (!melhor || data < melhor.data)) melhor = { prazo: l.prazo, data };
  }
  return melhor?.prazo ?? linhas[0].prazo;
}

export const diasEntre = (de: string, ate: string) => Math.round((Date.parse(ate.slice(0, 10)) - Date.parse(de.slice(0, 10))) / 864e5);
export function haDias(de: string, hoje: string): string {
  const n = diasEntre(de, hoje);
  return n <= 0 ? 'hoje' : n === 1 ? 'há 1 dia' : `há ${n} dias`;
}

export type CorIndicador = 'verde' | 'amarelo' | 'vermelho';
/** Indicador do quadro: conta do último prazo informado pela UPJ. */
export function situacaoAtualizacao(ultimo: string | null, hoje: string): { cor: CorIndicador; texto: string } {
  if (!ultimo) return { cor: 'vermelho', texto: 'Ainda sem prazos informados' };
  const d = diasEntre(ultimo, hoje);
  if (d <= 7) return { cor: 'verde', texto: 'Atualizado há menos de uma semana' };
  if (d <= 14) return { cor: 'amarelo', texto: 'Atualizado há mais de uma semana' };
  return { cor: 'vermelho', texto: 'Atualizado há mais de duas semanas' };
}

export const rotuloLinha = (l: Pick<LinhaPrazo, 'plat' | 'tipo'>) => [l.plat === 'Geral' ? '' : l.plat, l.tipo].filter(Boolean).join(' · ') || 'Geral';
