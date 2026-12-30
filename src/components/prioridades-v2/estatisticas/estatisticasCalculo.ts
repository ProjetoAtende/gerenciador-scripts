/**
 * Cálculos da tela Estatísticas, sem React (testados no Vitest).
 *
 * O banco entrega os fatos de cada anotação (criada, aprovada, resolvida...) já
 * contados uma vez por anotação; aqui eles são somados, ranqueados e listados.
 */
import type {
  AnotacaoEstatistica,
  AtendimentosMes,
  DestinoCriada,
  FatoEstatistica,
  LinhaMensal,
  TipoFato,
} from '../../../services/prioridadesEstatisticasService';
import { rotuloCategoria } from '../../prioridades/prioridadesCategorias';
import type { CategoriaAnotacao } from '../../prioridades/prioridadesCategorias';

/**
 * Cores das séries, tiradas das etiquetas do app (pedido do Celso em 06/12/2026).
 * As combinações usadas nos gráficos mensais foram conferidas no validador de
 * paleta (daltonismo e contraste) na ordem em que aparecem; o violeta só entra
 * quando as cores do app se esgotam (5.ª série das UPJs).
 *
 * Tema escuro: as variáveis `--pu2e-*` (prioridadesV2.css) trazem tons próprios, conferidos
 * no mesmo validador sobre o fundo escuro. A impressão não as define e sai clara.
 */
export const CORES_APP = {
  dourado: 'var(--pu2e-dourado, #b8620f)', // etiqueta "Nova"
  vermelho: 'var(--pu2e-vermelho, #a11116)', // etiquetas "Devolvida" e "Retornada"
  verde: 'var(--pu2e-verde, #10a137)', // cor de sucesso do app
  framboesa: 'var(--pu2e-framboesa, #c2185b)', // etiqueta "Reiterada"
  violeta: 'var(--pu2e-violeta, #6250d6)', // fora do app: só na 5.ª série
} as const;
/** Gráficos de uma série só (rankings e tempos): o dourado da etiqueta "Nova". */
export const COR_UNICA = CORES_APP.dourado;

export interface ItemFato {
  fato: FatoEstatistica;
  anotacao: AnotacaoEstatistica;
}

export interface LinhaRanking {
  chave: string;
  rotulo: string;
  /** Texto menor ao lado do rótulo (ex.: o perfil de quem criou). */
  complemento?: string;
  n: number;
}

export interface ResumoTempo {
  n: number;
  media: number | null;
  mediana: number | null;
  maximo: number | null;
}

/** Junta cada fato aos dados da anotação. */
export function itensDoTipo(
  eventos: FatoEstatistica[],
  porId: Map<number, AnotacaoEstatistica>,
  tipo: TipoFato,
  filtro?: (i: ItemFato) => boolean
): ItemFato[] {
  const itens: ItemFato[] = [];
  for (const fato of eventos) {
    if (fato.tipo !== tipo) continue;
    const anotacao = porId.get(fato.anotacao_id);
    if (!anotacao) continue;
    const item = { fato, anotacao };
    if (!filtro || filtro(item)) itens.push(item);
  }
  return itens;
}

export function indexarAnotacoes(anotacoes: AnotacaoEstatistica[]): Map<number, AnotacaoEstatistica> {
  return new Map(anotacoes.map((a) => [a.id, a]));
}

/** Conta por uma chave e ordena do maior para o menor (empate: rótulo em ordem alfabética). */
export function ranquear(
  itens: ItemFato[],
  chaveDe: (i: ItemFato) => { chave: string; rotulo: string; complemento?: string }
): LinhaRanking[] {
  const mapa = new Map<string, LinhaRanking>();
  for (const i of itens) {
    const { chave, rotulo, complemento } = chaveDe(i);
    const atual = mapa.get(chave);
    if (atual) atual.n += 1;
    else mapa.set(chave, { chave, rotulo, complemento, n: 1 });
  }
  return [...mapa.values()].sort((a, b) => b.n - a.n || a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
}

const PERFIL_ROTULO: Record<string, string> = {
  atendente: 'Atendente',
  gestor: 'Gestor(a)',
  conferente: 'Conferente',
  coordenador: 'Coordenador(a)',
  analista: 'Analista',
};

export function porAtendente(itens: ItemFato[]): LinhaRanking[] {
  return ranquear(itens, ({ anotacao: a }) => ({
    chave: a.criador_id ?? `nome:${a.criador_nome ?? '?'}`,
    rotulo: a.criador_nome?.trim() || 'Sem nome',
    complemento: a.criador_perfil ? PERFIL_ROTULO[a.criador_perfil] ?? a.criador_perfil : undefined,
  }));
}

export function porTipo(itens: ItemFato[], rotuloTipo: (codigo: string) => string): LinhaRanking[] {
  return ranquear(itens, ({ anotacao: a }) => ({ chave: a.tipo_prioridade, rotulo: rotuloTipo(a.tipo_prioridade) }));
}

/** Por categoria (MLE, Sisbajud...); sem categoria vira "Sem categoria". */
export function porCategoria(itens: ItemFato[]): LinhaRanking[] {
  return ranquear(itens, ({ anotacao: a }) =>
    a.categoria
      ? { chave: a.categoria, rotulo: rotuloCategoria(a.categoria as CategoriaAnotacao) }
      : { chave: 'sem-categoria', rotulo: 'Sem categoria' }
  );
}

export type TaxaAtendente = 'aprovada' | 'devolvida' | 'reprovada' | 'em_conferencia';

export interface LinhaTaxas {
  chave: string;
  rotulo: string;
  complemento?: string;
  /** Anotações criadas no período que passaram pela conferência. */
  criadas: number;
  aprovada: number;
  devolvida: number;
  reprovada: number;
  /** Ainda sem aprovação nem reprovação (em conferência ou devolvida aguardando resposta). */
  em_conferencia: number;
}

/**
 * "Por atendente (%)": das anotações que cada pessoa criou no período (e que foram à
 * conferência), quantas foram aprovadas, devolvidas e reprovadas até hoje. As taxas
 * não somam 100%: uma anotação devolvida e depois aprovada conta nas duas.
 */
export function taxasPorAtendente(coorte: DestinoCriada[], porId: Map<number, AnotacaoEstatistica>): LinhaTaxas[] {
  const mapa = new Map<string, LinhaTaxas>();
  for (const c of coorte) {
    const a = porId.get(c.anotacao_id);
    if (!a) continue;
    const chave = a.criador_id ?? `nome:${a.criador_nome ?? '?'}`;
    const linha = mapa.get(chave) ?? {
      chave,
      rotulo: a.criador_nome?.trim() || 'Sem nome',
      complemento: a.criador_perfil ? PERFIL_ROTULO[a.criador_perfil] ?? a.criador_perfil : undefined,
      criadas: 0,
      aprovada: 0,
      devolvida: 0,
      reprovada: 0,
      em_conferencia: 0,
    };
    linha.criadas += 1;
    if (c.aprovada) linha.aprovada += 1;
    if (c.devolvida) linha.devolvida += 1;
    if (c.reprovada) linha.reprovada += 1;
    if (!c.aprovada && !c.reprovada) linha.em_conferencia += 1;
    mapa.set(chave, linha);
  }
  return [...mapa.values()];
}

/** Ordena pela taxa escolhida (maior primeiro); empate: quem criou mais. */
export function ordenarTaxas(linhas: LinhaTaxas[], taxa: TaxaAtendente): LinhaTaxas[] {
  const pct = (l: LinhaTaxas) => (l.criadas > 0 ? l[taxa] / l.criadas : 0);
  return [...linhas].sort((a, b) => pct(b) - pct(a) || b.criadas - a.criadas || a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
}

/**
 * Ranking por UPJ, com todas as UPJs (as sem anotação aparecem com zero, para a
 * comparação ficar completa).
 */
export function porUpj(itens: ItemFato[], upjs: { id: string; rotulo: string }[]): LinhaRanking[] {
  const base = new Map(upjs.map((u) => [u.id, { chave: u.id, rotulo: u.rotulo, n: 0 } as LinhaRanking]));
  for (const { anotacao } of itens) {
    const chave = anotacao.upj_id ?? 'sem-upj';
    const linha = base.get(chave) ?? { chave, rotulo: 'UPJ não definida', n: 0 };
    linha.n += 1;
    base.set(chave, linha);
  }
  return [...base.values()].sort((a, b) => b.n - a.n || a.rotulo.localeCompare(b.rotulo, 'pt-BR', { numeric: true }));
}

export const CHAVE_VARA_A_CONFIRMAR = 'a-confirmar';

/**
 * Ranking por Vara. Com `varasDaUpj`, lista todas as Varas daquela UPJ (com zero
 * quando não houver anotação) e a linha "Vara a confirmar" se houver alguma.
 */
export function porVara(itens: ItemFato[], varasDaUpj?: number[]): LinhaRanking[] {
  const base = new Map<string, LinhaRanking>();
  for (const v of varasDaUpj ?? []) base.set(String(v), { chave: String(v), rotulo: `${v}.ª Vara Cível`, n: 0 });
  for (const { anotacao } of itens) {
    const chave = anotacao.vara == null ? CHAVE_VARA_A_CONFIRMAR : String(anotacao.vara);
    const linha = base.get(chave) ?? {
      chave,
      rotulo: anotacao.vara == null ? 'Vara a confirmar' : `${anotacao.vara}.ª Vara Cível`,
      n: 0,
    };
    linha.n += 1;
    base.set(chave, linha);
  }
  return [...base.values()].sort((a, b) => b.n - a.n || Number(a.chave) - Number(b.chave));
}

export function resumoTempo(valores: (number | null)[]): ResumoTempo {
  const v = valores.filter((x): x is number => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return { n: 0, media: null, mediana: null, maximo: null };
  const soma = v.reduce((s, x) => s + x, 0);
  const meio = Math.floor(v.length / 2);
  const mediana = v.length % 2 ? v[meio] : (v[meio - 1] + v[meio]) / 2;
  return { n: v.length, media: soma / v.length, mediana, maximo: v[v.length - 1] };
}

export interface TempoUpj {
  chave: string;
  rotulo: string;
  resposta: ResumoTempo;
  leitura: ResumoTempo;
  resolvidas: number;
  retornadas: number;
  rejeitadas: number;
}

/** Tempo de resposta por UPJ, do menor tempo médio para o maior (sem dados vão para o fim). */
export function tempoPorUpj(respostas: ItemFato[], upjs: { id: string; rotulo: string }[]): TempoUpj[] {
  const grupos = new Map<string, ItemFato[]>(upjs.map((u) => [u.id, []]));
  for (const i of respostas) {
    const chave = i.anotacao.upj_id ?? 'sem-upj';
    grupos.set(chave, [...(grupos.get(chave) ?? []), i]);
  }
  const rotulos = new Map(upjs.map((u) => [u.id, u.rotulo]));
  const linhas = [...grupos.entries()].map(([chave, itens]) => ({
    chave,
    rotulo: rotulos.get(chave) ?? 'UPJ não definida',
    resposta: resumoTempo(itens.map((i) => i.fato.horas)),
    leitura: resumoTempo(itens.map((i) => i.fato.horas_leitura)),
    resolvidas: itens.filter((i) => i.fato.detalhe === 'resolvida').length,
    retornadas: itens.filter((i) => i.fato.detalhe === 'retornada').length,
    rejeitadas: itens.filter((i) => i.fato.detalhe === 'rejeitada').length,
  }));
  return linhas.sort((a, b) => {
    if (a.resposta.media == null) return b.resposta.media == null ? a.rotulo.localeCompare(b.rotulo, 'pt-BR') : 1;
    if (b.resposta.media == null) return -1;
    return a.resposta.media - b.resposta.media;
  });
}

/** Percentual (0–100) ou null quando a base é zero ou desconhecida. */
export function percentual(parte: number, base: number | null | undefined): number | null {
  if (!base || base <= 0) return null;
  return (parte / base) * 100;
}

// ── Datas ─────────────────────────────────────────────────────────────────

/** AAAA-MM-DD de uma data local. */
export function isoLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function dataDe(iso: string): Date {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(a, m - 1, d);
}

export function ultimoDiaDoMes(isoMes: string): string {
  const d = dataDe(isoMes);
  return isoLocal(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

/** Meses (AAAA-MM-01) de `inicio` até `fim`, inclusive. */
export function mesesEntre(inicio: string, fim: string): string[] {
  const meses: string[] = [];
  const d = dataDe(inicio);
  const f = dataDe(fim);
  let cursor = new Date(d.getFullYear(), d.getMonth(), 1);
  while (cursor <= f && meses.length < 120) {
    meses.push(isoLocal(cursor));
    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
  }
  return meses;
}

export interface Atalho {
  rotulo: string;
  inicio: string;
  fim: string;
}

/** Atalhos de período a partir de `hoje`. A semana começa na segunda-feira. */
export function atalhosDePeriodo(hoje: Date): Atalho[] {
  const h = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const diaSemana = (h.getDay() + 6) % 7; // segunda = 0
  const segunda = new Date(h.getFullYear(), h.getMonth(), h.getDate() - diaSemana);
  const iniMes = new Date(h.getFullYear(), h.getMonth(), 1);
  const iniMesPassado = new Date(h.getFullYear(), h.getMonth() - 1, 1);
  const fimMesPassado = new Date(h.getFullYear(), h.getMonth(), 0);
  return [
    { rotulo: 'Esta semana', inicio: isoLocal(segunda), fim: isoLocal(h) },
    { rotulo: 'Semana passada', inicio: isoLocal(new Date(segunda.getFullYear(), segunda.getMonth(), segunda.getDate() - 7)), fim: isoLocal(new Date(segunda.getFullYear(), segunda.getMonth(), segunda.getDate() - 1)) },
    { rotulo: 'Este mês', inicio: isoLocal(iniMes), fim: isoLocal(h) },
    { rotulo: 'Mês passado', inicio: isoLocal(iniMesPassado), fim: isoLocal(fimMesPassado) },
    { rotulo: 'Últimos 30 dias', inicio: isoLocal(new Date(h.getFullYear(), h.getMonth(), h.getDate() - 29)), fim: isoLocal(h) },
  ];
}

/**
 * Atendimentos gravados que cobrem o período. Só há soma "completa" quando o
 * período vai do dia 1.º ao último dia de meses inteiros e todos eles têm valor
 * gravado; caso contrário o Gestor digita o número para aquela consulta.
 */
export function atendimentosDoPeriodo(
  atendimentos: AtendimentosMes[],
  inicio: string,
  fim: string
): { soma: number | null; meses: string[]; faltando: string[]; inteiros: boolean } {
  const meses = mesesEntre(inicio, fim);
  const inteiros = inicio.endsWith('-01') && fim === ultimoDiaDoMes(fim);
  if (!inteiros) return { soma: null, meses, faltando: meses, inteiros };
  const porMes = new Map(atendimentos.map((a) => [a.mes.slice(0, 10), a.quantidade]));
  const faltando = meses.filter((m) => !porMes.has(m));
  if (faltando.length > 0) return { soma: null, meses, faltando, inteiros };
  return { soma: meses.reduce((s, m) => s + (porMes.get(m) ?? 0), 0), meses, faltando, inteiros };
}

// ── Mensal ────────────────────────────────────────────────────────────────

export type TipoMensal = LinhaMensal['tipo'];

/** Uma linha por mês com o total de cada tipo (filtrado por UPJ, se pedido). */
export function serieMensal(
  linhas: LinhaMensal[],
  meses: string[],
  tipos: TipoMensal[],
  upjId?: string | null
): Array<{ mes: string } & Record<string, number>> {
  return meses.map((mes) => {
    const ponto: { mes: string } & Record<string, number> = { mes } as { mes: string } & Record<string, number>;
    for (const t of tipos) ponto[t] = 0;
    for (const l of linhas) {
      if (l.mes.slice(0, 10) !== mes || !tipos.includes(l.tipo)) continue;
      if (upjId && l.upj_id !== upjId) continue;
      ponto[l.tipo] += l.n;
    }
    return ponto;
  });
}

/** Tempo médio por mês (média ponderada das UPJs), ou null no mês sem dado. */
export function tempoMedioMensal(
  linhas: LinhaMensal[],
  meses: string[],
  tipo: 'conferencia' | 'resposta_upj',
  campo: 'horas' | 'leitura' = 'horas',
  upjId?: string | null
): Array<{ mes: string; valor: number | null; n: number }> {
  return meses.map((mes) => {
    let soma = 0;
    let n = 0;
    for (const l of linhas) {
      if (l.mes.slice(0, 10) !== mes || l.tipo !== tipo) continue;
      if (upjId && l.upj_id !== upjId) continue;
      soma += (campo === 'horas' ? l.soma_horas : l.soma_leitura) ?? 0;
      n += campo === 'horas' ? l.n_horas : l.n_leitura;
    }
    return { mes, valor: n > 0 ? soma / n : null, n };
  });
}

/** Reta de mínimos quadrados sobre os pontos (x = 0, 1, 2...), com R². */
export function regressaoLinear(valores: (number | null)[]): { estimar: (x: number) => number; r2: number | null } | null {
  const pontos = valores.map((y, x) => ({ x, y })).filter((p): p is { x: number; y: number } => p.y != null);
  if (pontos.length < 2) return null;
  const n = pontos.length;
  const mx = pontos.reduce((s, p) => s + p.x, 0) / n;
  const my = pontos.reduce((s, p) => s + p.y, 0) / n;
  const sxx = pontos.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  const sxy = pontos.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const b = sxx === 0 ? 0 : sxy / sxx;
  const a = my - b * mx;
  const sst = pontos.reduce((s, p) => s + (p.y - my) ** 2, 0);
  const sse = pontos.reduce((s, p) => s + (p.y - (a + b * p.x)) ** 2, 0);
  return { estimar: (x) => a + b * x, r2: sst === 0 ? null : 1 - sse / sst };
}

// ── Formatação ────────────────────────────────────────────────────────────

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function rotuloMes(isoMes: string): string {
  const d = dataDe(isoMes);
  return `${MESES[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`;
}

export function formatarNumero(n: number | null | undefined, casas = 0): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

export function formatarPercentual(p: number | null): string {
  return p == null ? '—' : `${formatarNumero(p, 1)}%`;
}

/** Horas com expediente: "9,8 h" ou, a partir de 24 h, "2 d 5 h" (dias com expediente). */
export function formatarDuracao(horas: number | null | undefined): string {
  if (horas == null || !Number.isFinite(horas)) return '—';
  if (horas < 24) return `${formatarNumero(horas, 1)} h`;
  const dias = Math.floor(horas / 24);
  const resto = Math.round(horas - dias * 24);
  return resto === 0 ? `${dias} d` : `${dias} d ${resto} h`;
}

export function formatarDataBr(iso: string): string {
  return dataDe(iso).toLocaleDateString('pt-BR');
}

export function formatarDataHora(isoTs: string): string {
  const d = new Date(isoTs);
  return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}
