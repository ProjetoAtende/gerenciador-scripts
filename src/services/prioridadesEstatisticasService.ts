/**
 * Estatísticas da v2 (pedido do Celso e da Dra. Paula, 06/12/2026).
 * Funções do banco: prioridades_v2_estatisticas_periodo / _mensal e
 * prioridades_v2_atendimentos_salvar (migration 20261207100000). Só o Gestor consulta.
 */
import type { PrioridadePerfil, PrioridadeStatus } from '../types/Prioridades';
import { supabase } from './supabaseClient';

/** Fatos lidos do histórico (ver o comentário de prioridades_v2_estat_eventos). */
export type TipoFato =
  | 'criada'
  | 'devolvida'
  | 'aprovada'
  | 'reprovada'
  | 'encaminhada'
  | 'resolvida'
  | 'retornada'
  | 'rejeitada'
  | 'conferencia'
  | 'resposta_upj';

export interface FatoEstatistica {
  anotacao_id: number;
  tipo: TipoFato;
  /** 'direta' (criada pelo Gestor direto para a UPJ); na conferência e na resposta da UPJ, a decisão. */
  detalhe: string | null;
  quando: string;
  /** Horas com expediente (só em conferencia e resposta_upj). */
  horas: number | null;
  /** Horas até a primeira leitura pela UPJ (só em resposta_upj). */
  horas_leitura: number | null;
}

export interface AnotacaoEstatistica {
  id: number;
  processo: string;
  data_anotacao: string;
  criador_id: string | null;
  criador_nome: string | null;
  criador_perfil: PrioridadePerfil | null;
  upj_id: string | null;
  vara: number | null;
  tipo_prioridade: string;
  categoria: string | null;
  status: PrioridadeStatus;
  urgentissima: boolean;
  reiterada: boolean;
}

export interface AtendimentosMes {
  /** Primeiro dia do mês (AAAA-MM-01). */
  mes: string;
  quantidade: number;
}

/** Destino, até hoje, de uma anotação criada no período que passou pela conferência. */
export interface DestinoCriada {
  anotacao_id: number;
  aprovada: boolean;
  devolvida: boolean;
  reprovada: boolean;
}

export interface DadosPeriodo {
  eventos: FatoEstatistica[];
  anotacoes: AnotacaoEstatistica[];
  atendimentos: AtendimentosMes[];
  /** Base do "Por atendente (%)" (pedido da Dra. Paula em 06/12/2026). */
  coorte: DestinoCriada[];
}

export interface LinhaMensal {
  mes: string;
  upj_id: string | null;
  tipo: TipoFato | 'urgentissima' | 'reiterada';
  n: number;
  soma_horas: number | null;
  n_horas: number;
  soma_leitura: number | null;
  n_leitura: number;
}

export interface DadosMensais {
  linhas: LinhaMensal[];
  atendimentos: AtendimentosMes[];
}

type Resposta<T> = { sucesso: true; dados: T } | { sucesso: false; erro: string };

async function chamar<T>(funcao: string, args: Record<string, unknown>, montar: (r: Record<string, unknown>) => T): Promise<Resposta<T>> {
  const { data, error } = await supabase.rpc(funcao, args);
  if (error) {
    console.error(`[prioridadesEstatisticasService] ${funcao} error:`, error);
    return { sucesso: false, erro: 'Não foi possível carregar as estatísticas. Tente novamente.' };
  }
  const r = (data ?? {}) as Record<string, unknown>;
  if (!r.sucesso) return { sucesso: false, erro: String(r.erro ?? 'Não foi possível carregar as estatísticas.') };
  return { sucesso: true, dados: montar(r) };
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/** Datas no formato AAAA-MM-DD (inclusivas). */
export function carregarPeriodo(inicio: string, fim: string): Promise<Resposta<DadosPeriodo>> {
  return chamar('prioridades_v2_estatisticas_periodo', { p_inicio: inicio, p_fim: fim }, (r) => ({
    eventos: ((r.eventos ?? []) as FatoEstatistica[]).map((e) => ({ ...e, horas: num(e.horas), horas_leitura: num(e.horas_leitura) })),
    anotacoes: (r.anotacoes ?? []) as AnotacaoEstatistica[],
    atendimentos: (r.atendimentos ?? []) as AtendimentosMes[],
    coorte: (r.coorte ?? []) as DestinoCriada[],
  }));
}

export function carregarMensal(inicio: string, fim: string): Promise<Resposta<DadosMensais>> {
  return chamar('prioridades_v2_estatisticas_mensal', { p_inicio: inicio, p_fim: fim }, (r) => ({
    linhas: ((r.linhas ?? []) as LinhaMensal[]).map((l) => ({
      ...l,
      n: Number(l.n),
      soma_horas: num(l.soma_horas),
      n_horas: Number(l.n_horas ?? 0),
      soma_leitura: num(l.soma_leitura),
      n_leitura: Number(l.n_leitura ?? 0),
    })),
    atendimentos: (r.atendimentos ?? []) as AtendimentosMes[],
  }));
}

/** Grava (ou apaga, com null) os atendimentos resolvidos de um mês encerrado. */
export async function salvarAtendimentosMes(mes: string, quantidade: number | null): Promise<{ sucesso: boolean; erro?: string }> {
  const { data, error } = await supabase.rpc('prioridades_v2_atendimentos_salvar', { p_mes: mes, p_quantidade: quantidade });
  if (error) {
    console.error('[prioridadesEstatisticasService] salvarAtendimentosMes error:', error);
    return { sucesso: false, erro: 'Não foi possível gravar. Tente novamente.' };
  }
  const r = (data ?? {}) as { sucesso?: boolean; erro?: string };
  return r.sucesso ? { sucesso: true } : { sucesso: false, erro: r.erro ?? 'Não foi possível gravar.' };
}

/** Atendimentos gravados (do mês mais recente para o mais antigo). */
export async function listarAtendimentosMensais(): Promise<{ sucesso: boolean; atendimentos: AtendimentosMes[]; erro?: string }> {
  const { data, error } = await supabase.rpc('prioridades_v2_atendimentos_listar');
  if (error) {
    console.error('[prioridadesEstatisticasService] listarAtendimentosMensais error:', error);
    return { sucesso: false, atendimentos: [], erro: 'Não foi possível carregar os atendimentos.' };
  }
  const r = (data ?? {}) as { sucesso?: boolean; erro?: string; atendimentos?: AtendimentosMes[] };
  return r.sucesso ? { sucesso: true, atendimentos: r.atendimentos ?? [] } : { sucesso: false, atendimentos: [], erro: r.erro };
}
