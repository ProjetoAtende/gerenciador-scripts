/** Contas da tela Gráficos: semanas, séries e linhas de tendência. A semana termina na sexta-feira. */
import type { PontoSemana } from '../../services/prazosUpjsService';
import { dataBr, diasEntre, textoPrazo, type ItemPrazo } from './prazosRegras';

/** Nomes curtos para legenda e colunas, na ordem fixa das cores. */
export const ITENS_GRAFICO: { id: ItemPrazo; nome: string }[] = [
  { id: 'cumprimento', nome: 'Cumprimento Geral' },
  { id: 'decurso', nome: 'Decurso de Prazo' },
  { id: 'mle-exp', nome: 'MLEs – fila de expedição' },
  { id: 'mle-conf', nome: 'MLEs – fila de conferência' },
  { id: 'sis-det', nome: 'Sisbajud – bloqueio' },
  { id: 'sis-an', nome: 'Sisbajud – análise' },
  { id: 'pesquisas', nome: 'Pesquisas Patrimoniais' },
];
export const nomeItemGrafico = (id: string) => ITENS_GRAFICO.find((i) => i.id === id)?.nome ?? id;

export function somarDias(iso: string, dias: number): string {
  return new Date(Date.parse(iso.slice(0, 10)) + dias * 864e5).toISOString().slice(0, 10);
}
/** Sexta-feira que fecha a semana (mesma regra de prazos_sexta no banco). */
export const sextaDe = (iso: string) => somarDias(iso, (12 - new Date(iso.slice(0, 10)).getUTCDay()) % 7);

/** Da primeira semana com prazo informado até a semana atual, sem pular nenhuma. */
export function semanasDosPontos(pontos: PontoSemana[], hoje: string): string[] {
  if (!pontos.length) return [];
  const primeira = pontos.reduce((menor, p) => (p.semana < menor ? p.semana : menor), pontos[0].semana);
  const total = diasEntre(primeira, sextaDe(hoje)) / 7;
  return Array.from({ length: total + 1 }, (_, k) => somarDias(primeira, k * 7));
}

export interface PontoSerie {
  semana: string;
  /** Dias de espera; nulo quando não houve informe ou o prazo é "Outros". */
  dias: number | null;
  /** Dia do informe; nulo quando não houve. */
  dia: string | null;
  texto: string | null;
}
export type Indice = Map<string, PontoSemana>;
const chave = (upjId: string, item: string, semana: string) => `${upjId}|${item}|${semana}`;
export const indexar = (pontos: PontoSemana[]): Indice => new Map(pontos.map((p) => [chave(p.upj_id, p.item, p.semana), p]));

export const serieDe = (indice: Indice, upjId: string, item: string, semanas: string[]): PontoSerie[] =>
  semanas.map((semana) => {
    const p = indice.get(chave(upjId, item, semana));
    return { semana, dias: p?.dias ?? null, dia: p?.dia ?? null, texto: p ? textoPrazo(p.prazo) : null };
  });

export const ultimoComDias = (serie: PontoSerie[]) => serie.filter((p) => p.dias !== null).pop() ?? null;

/** Texto para a série que não tem linha, ou que deixou de ter ("Suspenso desde…"). */
export function notaSemLinha(serie: PontoSerie[]): string | null {
  const informes = serie.filter((p) => p.dia);
  const ultimo = informes[informes.length - 1];
  if (!ultimo) return 'sem informe no período';
  if (ultimo.dias !== null) return null;
  if (informes.every((p) => p.dias === null)) return ultimo.texto;
  let k = informes.length - 1;
  while (informes[k - 1].dias === null && informes[k - 1].texto === ultimo.texto) k--;
  return `${ultimo.texto} desde ${dataBr(informes[k].dia ?? '')}`;
}

export type TipoTendencia = 'reta' | 'curva';
export interface Tendencia {
  /** Valor da linha em x, contado em semanas a partir de `origem`. */
  valor: (x: number) => number;
  origem: string;
  /** Qualidade do ajuste, de 0 a 1; nula quando o valor nunca mudou. */
  r2: number | null;
  /** Dias a mais (ou a menos) por semana; na curva, o ritmo mais recente. */
  ritmo: number;
  semanas: number;
  de: number;
  ate: number;
}
export const semanasDesde = (origem: string, iso: string) => diasEntre(origem, iso) / 7;
export const MINIMO_TENDENCIA: Record<TipoTendencia, number> = { reta: 3, curva: 4 };

/** Mínimos quadrados: reta ou curva de 2.º grau. Nula quando há poucas semanas com número. */
export function tendencia(serie: PontoSerie[], tipo: TipoTendencia): Tendencia | null {
  if (!serie.length) return null;
  const origem = serie[0].semana;
  const p = serie.flatMap((s) => (s.dias === null ? [] : [{ x: semanasDesde(origem, s.semana), y: s.dias }]));
  if (p.length < MINIMO_TENDENCIA[tipo]) return null;
  const n = p.length;
  const media = p.reduce((a, q) => a + q.x, 0) / n;
  const termos = tipo === 'curva' ? 3 : 2;

  // Equações normais, resolvidas por eliminação de Gauss-Jordan com troca de linhas.
  const m = Array.from({ length: termos }, (_, i) => [
    ...Array.from({ length: termos }, (_, j) => p.reduce((a, q) => a + (q.x - media) ** (i + j), 0)),
    p.reduce((a, q) => a + q.y * (q.x - media) ** i, 0),
  ]);
  for (let i = 0; i < termos; i++) {
    let pivo = i;
    for (let j = i + 1; j < termos; j++) if (Math.abs(m[j][i]) > Math.abs(m[pivo][i])) pivo = j;
    [m[i], m[pivo]] = [m[pivo], m[i]];
    if (Math.abs(m[i][i]) < 1e-12) return null;
    for (let j = 0; j < termos; j++) {
      if (j === i) continue;
      const fator = m[j][i] / m[i][i];
      for (let k = i; k <= termos; k++) m[j][k] -= fator * m[i][k];
    }
  }
  const c = m.map((linha, i) => linha[termos] / linha[i]);
  const valor = (x: number) => c.reduce((a, ci, i) => a + ci * (x - media) ** i, 0);

  const mediaY = p.reduce((a, q) => a + q.y, 0) / n;
  const total = p.reduce((a, q) => a + (q.y - mediaY) ** 2, 0);
  const erro = p.reduce((a, q) => a + (q.y - valor(q.x)) ** 2, 0);
  const ate = p[n - 1].x;
  return {
    valor,
    origem,
    r2: total < 1e-9 ? null : Math.max(0, 1 - erro / total),
    ritmo: tipo === 'reta' ? c[1] : valor(ate + 0.5) - valor(ate - 0.5),
    semanas: n,
    de: p[0].x,
    ate,
  };
}

/** Até meio dia por semana, para mais ou para menos, conta como estável. */
export const sentido = (ritmo: number): 'sobe' | 'desce' | 'igual' => (ritmo > 0.5 ? 'sobe' : ritmo < -0.5 ? 'desce' : 'igual');

export interface Projecao {
  dias: number;
  /** Data aproximada do item mais antigo da fila na data pedida. */
  maisAntigo: string;
  /** Sexta-feira em que a fila ficaria em dia, se a tendência levar a isso em até dois anos. */
  emDia: string | null;
  alertas: string[];
}
export function projetar(t: Tendencia, tipo: TipoTendencia, atual: number, data: string): Projecao {
  const x = semanasDesde(t.origem, data);
  const dias = Math.max(0, Math.round(t.valor(x)));
  let emDia: string | null = null;
  if (atual > 0 && t.valor(t.ate) > 0) {
    for (let k = 1; k <= 104 && !emDia; k++) if (t.valor(t.ate + k) <= 0) emDia = somarDias(t.origem, (t.ate + k) * 7);
  }
  const alertas: string[] = [];
  if (t.r2 === null) alertas.push('O valor não mudou no período: a projeção só repete esse número.');
  else if (t.r2 < 0.5) alertas.push('Os prazos oscilaram muito no período: a projeção é pouco confiável.');
  if (x - t.ate > 12) alertas.push('Mais de 12 semanas à frente: use só como ordem de grandeza.');
  if (tipo === 'curva') alertas.push('A curva pode se afastar muito da realidade em datas distantes.');
  return { dias, maisAntigo: somarDias(data, -dias), emDia, alertas };
}

/** Divisões redondas do eixo vertical. */
export function escala(maximo: number): { passo: number; topo: number } {
  const bruto = Math.max(maximo, 4) / 4;
  const grandeza = 10 ** Math.floor(Math.log10(bruto));
  const passo = Math.max(1, [1, 2, 5, 10].map((k) => k * grandeza).find((k) => k >= bruto) ?? bruto);
  return { passo, topo: Math.max(passo, Math.ceil(maximo / passo) * passo) };
}
