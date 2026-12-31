/**
 * Serviços próprios da v2 (etapa 2). Usam as funções `prioridades_v2_*` do banco e a
 * Edge Function `prioridades-localizar`; a v1 continua com `prioridadesService.ts`.
 */
import type {
  AnotacaoPrioridade,
  ContaPrazo,
  HistoricoAnotacao,
  NovaAnotacaoPayload,
  PrioridadePerfil,
  PrioridadeStatus,
  RespostaRpc,
} from '../types/Prioridades';
import type { ResultadoLocalizacao } from '../../supabase/functions/_shared/localizador';
import { supabase } from './supabaseClient';

export type { ResultadoLocalizacao } from '../../supabase/functions/_shared/localizador';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, '') ?? '';
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';
const URL_LOCALIZAR = SUPABASE_URL ? `${SUPABASE_URL}/functions/v1/prioridades-localizar` : '';

async function rpc(nome: string, args: Record<string, unknown>): Promise<RespostaRpc> {
  const { data, error } = await supabase.rpc(nome, args);
  if (error) {
    console.error(`[prioridadesV2Service] ${nome}:`, error);
    if (error.code === 'PGRST202' || /could not find/i.test(error.message)) {
      return { sucesso: false, erro: 'Esta função da versão nova ainda não foi instalada no banco.' };
    }
    return { sucesso: false, erro: error.message };
  }
  return data && typeof data === 'object' ? (data as RespostaRpc) : { sucesso: false, erro: 'Resposta inesperada do servidor.' };
}

// ── A: localização (Datajud + DJEN) ─────────────────────────────────────────

async function chamarLocalizar(corpo: Record<string, unknown>, timeoutMs: number): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sessão expirada. Entre novamente.');
  if (!URL_LOCALIZAR) throw new Error('Endereço do servidor não configurado (VITE_SUPABASE_URL).');
  return fetch(URL_LOCALIZAR, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

/**
 * 'rapido'  : só a DJEN (fração de segundo).
 * 'completo': DJEN + Datajud — pode levar até 2 minutos; a tela chama em segundo plano.
 * Nunca lança: falha vira { ok: false, erro }.
 */
export async function localizarProcesso(
  processo: string,
  modo: 'rapido' | 'completo'
): Promise<{ ok: true; resultado: ResultadoLocalizacao } | { ok: false; erro: string }> {
  try {
    const r = await chamarLocalizar({ processo, modo }, modo === 'rapido' ? 25_000 : 150_000);
    const corpo = (await r.json().catch(() => ({}))) as ResultadoLocalizacao & { erro?: string };
    if (!r.ok) return { ok: false, erro: corpo.erro ?? `A localização falhou (HTTP ${r.status}).` };
    return { ok: true, resultado: corpo };
  } catch (e) {
    const tempo = e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError');
    return { ok: false, erro: tempo ? 'A consulta demorou demais.' : e instanceof Error ? e.message : 'Falha na localização.' };
  }
}

/**
 * Anotação enviada antes de o Datajud responder: o servidor termina a consulta
 * sozinho e grava a Vara (só se ela estiver vazia). Não espera o resultado.
 */
export function completarLocalizacaoDepois(anotacaoId: number): void {
  void chamarLocalizar({ modo: 'completar', anotacao_id: anotacaoId }, 30_000).catch((e) =>
    console.warn('[prioridadesV2Service] completar localização:', e)
  );
}

// ── Prazo da UPJ (v3, 1.3.1) ────────────────────────────────────────────────

export type ContaPrazoV2 = ContaPrazo;
export interface DadosPrazoV2 {
  item: string;
  /** Nulo = ainda não escolhido. */
  tipo: string | null;
  /** AAAA-MM-DD */
  entrada: string;
  /** Justificativa do Gestor; nulo = "Enviar mesmo assim" não foi acionado. */
  excecao: string | null;
}

/** Compara com o último prazo informado pela UPJ. Nulo = falha. */
export async function conferirPrazoV2(
  upjId: string,
  plataforma: string | null,
  dados: Omit<DadosPrazoV2, 'excecao'>
): Promise<ContaPrazoV2 | null> {
  try {
    const r = (await rpc('prioridades_v2_conferir_prazo', { p_upj_id: upjId, p_plataforma: plataforma, p_dados: dados })) as RespostaRpc & { conta?: ContaPrazoV2 };
    return r.sucesso ? r.conta ?? null : null;
  } catch (e) {
    console.error('[prioridadesV2Service] conferirPrazoV2:', e);
    return null;
  }
}

// ── Criação (C, D, G) ───────────────────────────────────────────────────────

export interface NovaAnotacaoPayloadV2 extends NovaAnotacaoPayload {
  descricao_resumida?: string;
  vara_fonte?: 'datajud' | 'djen' | 'atendente' | null;
  urgentissimo?: boolean;
  competencia_excecao?: string;
  /** Só no tipo "Prazo previsto para cumprimento excedido". */
  prazo_upj?: DadosPrazoV2;
}

export interface RespostaCriacaoV2 extends RespostaRpc {
  fora_competencia?: boolean;
  pode_excecao?: boolean;
}

export async function criarAnotacaoV2(payload: NovaAnotacaoPayloadV2): Promise<RespostaCriacaoV2> {
  return rpc('prioridades_v2_criar_anotacao', { p_dados: payload });
}

// ── Conferência (N) ─────────────────────────────────────────────────────────

/** Só as chaves presentes são aplicadas; '' limpa um campo opcional. */
export interface AlteracoesConferenciaV2 {
  descricao_prioridade?: string;
  descricao_resumida?: string;
  evento_folha?: string;
  categoria?: string;
  tipo_solicitante?: string;
  descricao_solicitante?: string;
  nome_solicitante?: string;
  tipo_prioridade?: string;
  descricao_tipo_outros?: string;
  plataforma?: string;
  vara?: string;
  observacao_adicional_atende?: string;
  observacao_adicional_gestor?: string;
  upj_id?: string;
  /** Só na decisão 'reter': de 1 a 5 dias úteis. */
  retencao_dias?: string;
}

export async function conferirAnotacaoV2(d: {
  anotacaoId: number;
  decisao: 'aprovar' | 'devolver' | 'rejeitar' | 'reter';
  justificativa?: string;
  urgentissimo?: boolean;
  correcaoAutomatica?: boolean;
  textoCorrecao?: string;
  alteracoes: AlteracoesConferenciaV2;
}): Promise<RespostaRpc> {
  return rpc('prioridades_v2_conferir', {
    p_anotacao_id: d.anotacaoId,
    p_decisao: d.decisao,
    p_justificativa: d.justificativa ?? null,
    p_urgentissimo: d.urgentissimo ?? false,
    p_correcao_automatica: d.correcaoAutomatica ?? false,
    p_texto_correcao: d.textoCorrecao ?? null,
    p_alteracoes: d.alteracoes,
  });
}

/** 1.1.7: o Gestor exclui uma anotação ainda Nova (vira Reprovada, com justificativa automática). */
export async function excluirNovaV2(anotacaoId: number): Promise<RespostaRpc> {
  return rpc('prioridades_v2_excluir_nova', { p_anotacao_id: anotacaoId });
}

// ── v3, Pacote 2: Retida e Mudar Categoria ──────────────────────────────────

export interface OpcoesRetencaoV2 {
  /** Outras anotações do processo Novas ou Em Análise na UPJ. */
  aguarda: { id: number; status: PrioridadeStatus }[];
  /** Fim do prazo para 1, 2, 3, 4 e 5 dias úteis. */
  prazos: string[];
  /** Dias de semana sem expediente dentro do prazo maior (AAAA-MM-DD). */
  sem_expediente: string[];
}

export async function opcoesRetencaoV2(anotacaoId: number): Promise<OpcoesRetencaoV2> {
  const r = (await rpc('prioridades_v2_retencao_opcoes', { p_anotacao_id: anotacaoId })) as RespostaRpc & Partial<OpcoesRetencaoV2>;
  return { aguarda: r.aguarda ?? [], prazos: r.prazos ?? [], sem_expediente: r.sem_expediente ?? [] };
}

/** Gestor/Conferente para de esperar: a anotação volta para Ag. Conferência. */
export async function encerrarRetencaoV2(anotacaoId: number): Promise<RespostaRpc> {
  return rpc('prioridades_v2_encerrar_retencao', { p_anotacao_id: anotacaoId });
}

/** UPJ muda a categoria: a anotação volta a ser Nova, com a mesma data de chegada. */
export async function mudarCategoriaV2(anotacaoId: number, categoria: string): Promise<RespostaRpc> {
  return rpc('prioridades_v2_mudar_categoria', { p_anotacao_id: anotacaoId, p_categoria: categoria });
}

/** Categorias sem nenhum Analista habilitado na UPJ da anotação (só para o aviso na tela). */
export async function categoriasSemAnalistaV2(anotacaoId: number): Promise<string[]> {
  const { data, error } = await supabase.rpc('prioridades_v2_categorias_sem_analista', { p_anotacao_id: anotacaoId });
  if (error) {
    console.error('[prioridadesV2Service] categoriasSemAnalistaV2:', error);
    return [];
  }
  return (data ?? []) as string[];
}

// ── E: anotações anteriores com a resposta da UPJ ───────────────────────────

export interface AnotacaoAnteriorV2 {
  id: number;
  status: PrioridadeStatus;
  data_anotacao: string;
  descricao_prioridade: string;
  descricao_resumida: string | null;
  criador_nome: string;
  tipo_prioridade: string;
  upj_codigo: string | null;
  observacao_adicional_upj: string | null;
  justificativa_devolucao_upj: string | null;
  justificativa_rejeicao_upj: string | null;
  /** Só vem para o lado do TJSP Atende (nulo para a UPJ). */
  justificativa_devolucao_gestor: string | null;
  justificativa_rejeicao_gestor: string | null;
  data_resolucao_upj: string | null;
}

export async function listarAnterioresV2(processo: string, dias = 120): Promise<AnotacaoAnteriorV2[]> {
  const { data, error } = await supabase.rpc('prioridades_v2_anteriores', { p_processo: processo, p_dias: dias });
  if (error) {
    console.error('[prioridadesV2Service] listarAnterioresV2:', error);
    return [];
  }
  return (data ?? []) as AnotacaoAnteriorV2[];
}

/**
 * Textos que a v1 gravava no campo de justificativa quando alguém ACEITAVA a
 * devolução ou o retorno. Não explicam nada (o motivo real é o da devolução),
 * então não aparecem como "motivo" (pedido do Celso em 28/11/2026).
 */
const TEXTOS_DE_ACEITE = [
  'Os motivos da reprovação foram compreendidos',
  'Os motivos do retorno foram entendidos',
  'Rejeição aceita pelo Gestor/Conferente antes do prazo',
];

export function ehTextoDeAceite(texto: string | null | undefined): boolean {
  const t = texto?.trim() ?? '';
  return t !== '' && TEXTOS_DE_ACEITE.some((inicio) => t.startsWith(inicio));
}

function textoUtil(texto: string | null | undefined): string | null {
  const t = texto?.trim();
  return t && !ehTextoDeAceite(t) ? t : null;
}

/** O que a UPJ ou o Gestor responderam, com o motivo real de devoluções e retornos. */
export function respostasDaAnterior(a: AnotacaoAnteriorV2): { rotulo: string; texto: string }[] {
  const lista: { rotulo: string; texto: string }[] = [];
  const obsUpj = textoUtil(a.observacao_adicional_upj);
  const retornoUpj = textoUtil(a.justificativa_devolucao_upj);
  const rejeicaoUpj = textoUtil(a.justificativa_rejeicao_upj);
  const devolucaoGestor = textoUtil(a.justificativa_devolucao_gestor);
  const reprovacaoGestor = textoUtil(a.justificativa_rejeicao_gestor);

  if (obsUpj) lista.push({ rotulo: 'Informação a ser repassada ao Solicitante', texto: obsUpj });
  if (rejeicaoUpj && rejeicaoUpj !== retornoUpj) lista.push({ rotulo: 'Motivo da rejeição pela UPJ', texto: rejeicaoUpj });
  if (retornoUpj) lista.push({ rotulo: 'Motivo do retorno pela UPJ', texto: retornoUpj });
  if (reprovacaoGestor && reprovacaoGestor !== devolucaoGestor) {
    lista.push({ rotulo: 'Motivo da reprovação pelo Gestor', texto: reprovacaoGestor });
  }
  if (devolucaoGestor) lista.push({ rotulo: 'Motivo da devolução pelo Gestor', texto: devolucaoGestor });
  return lista;
}

/** Consulta só de leitura (botão "Ver anotação" do quadro dos 120 dias). */
export async function consultarAnotacaoV2(id: number): Promise<{
  sucesso: boolean;
  anotacao?: AnotacaoPrioridade;
  historico?: HistoricoAnotacao[];
  erro?: string;
}> {
  const r = (await rpc('prioridades_v2_consultar', { p_anotacao_id: id })) as RespostaRpc & {
    anotacao?: AnotacaoPrioridade;
    historico?: HistoricoAnotacao[];
  };
  if (!r.sucesso || !r.anotacao) return { sucesso: false, erro: r.erro ?? 'Não foi possível carregar a anotação.' };
  return { sucesso: true, anotacao: r.anotacao, historico: r.historico ?? [] };
}

/** Atendente aceita a reprovação (devolução do Gestor). */
export async function aceitarReprovacaoV2(anotacaoId: number): Promise<RespostaRpc> {
  return rpc('prioridades_v2_aceitar_reprovacao', { p_anotacao_id: anotacaoId });
}

/** Gestor/Conferente aceita a rejeição (retorno da UPJ). */
export async function aceitarRejeicaoRetornoV2(anotacaoId: number): Promise<RespostaRpc> {
  return rpc('prioridades_v2_aceitar_rejeicao_retorno', { p_anotacao_id: anotacaoId });
}

// ── Pacote C (06/12/2026): listas e contadores calculados no servidor ───────

/** Listas do painel e o Histórico Geral. */
export type ChaveListaV2 =
  | 'ag-conferencia'
  | 'devolvidas'
  | 'retidas'
  | 'aprovadas'
  | 'reprovadas'
  | 'urgentissimas'
  | 'reiteradas'
  | 'retornadas'
  | 'novas'
  | 'em-analise'
  | 'resolvidas'
  | 'rejeitadas'
  | 'historico';

export interface ContagemListaV2 {
  total: number;
  reiteradas: number;
  urgentissimas: number;
}

/**
 * Números do painel lateral, pela mesma regra que monta as listas
 * (prioridades_v2_na_lista). Retorna null se a consulta falhar, para a tela
 * manter os números anteriores em vez de zerar tudo.
 */
export async function contarListasV2(
  perfilEfetivo: PrioridadePerfil | null,
  somenteVinculadas: boolean
): Promise<Record<string, ContagemListaV2> | null> {
  const { data, error } = await supabase.rpc('prioridades_v2_contadores', {
    p_perfil: perfilEfetivo,
    p_somente_vinculadas: somenteVinculadas,
  });
  if (error) {
    console.error('[prioridadesV2Service] contarListasV2 error:', error);
    return null;
  }
  const resultado: Record<string, ContagemListaV2> = {};
  for (const linha of (data ?? []) as Array<{ chave: string } & ContagemListaV2>) {
    resultado[linha.chave] = { total: linha.total, reiteradas: linha.reiteradas, urgentissimas: linha.urgentissimas };
  }
  return resultado;
}

/**
 * Textos que aparecem nos cartões, enviados para a busca do servidor achar
 * o que a pessoa vê ("UPJ IX", "MLE", "Em Análise", rótulo do tipo...).
 */
export interface RotulosBuscaV2 {
  upj: Record<string, string>;
  tipo: Record<string, string>;
  categoria: Record<string, string>;
  status: Record<string, string>;
}

export interface FiltroListaV2 {
  chave: ChaveListaV2;
  perfilEfetivo: PrioridadePerfil | null;
  somenteVinculadas: boolean;
  busca?: string;
  categoria?: string | null;
  somenteMinhas?: boolean;
  rotulos?: RotulosBuscaV2;
  limite: number;
  offset: number;
}

/** Uma página de uma lista. `total` já considera a busca e a categoria. */
export async function listarListaV2(f: FiltroListaV2): Promise<{
  sucesso: boolean;
  total: number;
  itens: AnotacaoPrioridade[];
  erro?: string;
}> {
  const { data, error } = await supabase.rpc('prioridades_v2_listar', {
    p_chave: f.chave,
    p_perfil: f.perfilEfetivo,
    p_somente_vinculadas: f.somenteVinculadas,
    p_busca: f.busca?.trim() || null,
    p_categoria: f.categoria || null,
    p_somente_minhas: f.somenteMinhas ?? false,
    p_rotulos: f.rotulos ?? {},
    p_limite: f.limite,
    p_offset: f.offset,
  });
  if (error) {
    console.error('[prioridadesV2Service] listarListaV2 error:', error);
    return { sucesso: false, total: 0, itens: [], erro: error.message };
  }
  const r = (data ?? {}) as { total?: number; itens?: AnotacaoPrioridade[] };
  return { sucesso: true, total: r.total ?? 0, itens: r.itens ?? [] };
}

// ── F: regras especiais por UPJ + Categoria + Tipo ──────────────────────────

export interface RegraEspecialV2 {
  id: string;
  upj_id: string;
  /** null = todos os tipos */
  tipo_prioridade: string | null;
  /** null = todas as categorias */
  categoria: string | null;
  texto: string;
}

export async function listarRegrasV2(): Promise<RegraEspecialV2[]> {
  const { data, error } = await supabase.rpc('prioridades_v2_regras_listar');
  if (error) {
    console.error('[prioridadesV2Service] listarRegrasV2:', error);
    return [];
  }
  return (data ?? []) as RegraEspecialV2[];
}

export async function salvarRegraV2(upjId: string, tipo: string | null, categoria: string | null, texto: string): Promise<RespostaRpc> {
  return rpc('prioridades_v2_regra_salvar', { p_upj_id: upjId, p_tipo: tipo, p_categoria: categoria, p_texto: texto });
}

/**
 * Regras que valem para a combinação escolhida, das mais específicas para as mais gerais.
 * Regras diferentes com o mesmo texto aparecem uma vez só.
 */
export function regrasAplicaveis(
  regras: RegraEspecialV2[],
  upjId: string | null,
  tipo: string,
  categoria: string
): RegraEspecialV2[] {
  if (!upjId || !tipo) return [];
  const abrangencia = (r: RegraEspecialV2) => (r.categoria === null ? 1 : 0) + (r.tipo_prioridade === null ? 2 : 0);
  const vistos = new Set<string>();
  return regras
    .filter(
      (r) =>
        r.upj_id === upjId &&
        r.texto.trim() &&
        (r.tipo_prioridade === null || r.tipo_prioridade === tipo) &&
        (r.categoria === null || r.categoria === categoria)
    )
    .sort((x, y) => abrangencia(x) - abrangencia(y))
    .filter((r) => {
      const texto = r.texto.trim();
      if (vistos.has(texto)) return false;
      vistos.add(texto);
      return true;
    });
}

// ── B: designações (com a trava da UPJ do Coordenador) ──────────────────────

export async function designarUsuarioV2(params: {
  usuarioId: string;
  perfil: PrioridadePerfil;
  inicio?: string | null;
  fim?: string | null;
  upjId?: string | null;
}): Promise<RespostaRpc> {
  return rpc('prioridades_v2_designar', {
    p_usuario_id: params.usuarioId,
    p_perfil: params.perfil,
    p_inicio: params.inicio || undefined,
    p_fim: params.fim || null,
    p_upj_id: params.upjId || null,
  });
}
