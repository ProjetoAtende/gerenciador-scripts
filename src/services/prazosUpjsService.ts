/** Prazos das UPJs: chamadas ao banco (funções `prazos_*`, migrations 20261230230000 e 20261231120000). */
import type { CategoriaPrazo, ItemPrazo, LinhaPrazo, Prazo } from '../components/prazos-upjs/prazosRegras';
import { supabase } from './supabaseClient';

/** 'upj' = pessoa da UPJ sem designação: só consulta os prazos da própria UPJ. */
export type PapelPrazos = 'gestor' | 'curador' | 'atendente' | 'coordenador' | 'informante' | 'upj';

export interface AcessoPrazos {
  papel: PapelPrazos | null;
  upj_id: string | null;
  /** Categorias que a pessoa pode informar. */
  categorias: CategoriaPrazo[];
}
export interface PrazoAtual {
  id: number;
  upj_id: string;
  item: ItemPrazo;
  prazo: Prazo;
  linhas: LinhaPrazo[] | null;
  data_ref: string | null;
  /** Dia em que foi informado (AAAA-MM-DD, horário de São Paulo). */
  dia: string;
}
export interface ObservacaoAtual {
  upj_id: string;
  categoria: CategoriaPrazo;
  texto: string;
  dia: string;
}
export interface QuadroPrazos {
  hoje: string;
  prazos: PrazoAtual[];
  observacoes: ObservacaoAtual[];
}
export interface CorrecaoPrazo {
  antes: Prazo;
  antes_linhas: LinhaPrazo[] | null;
  motivo: string;
  por: string;
  dia: string;
}
export interface InformeHistorico extends PrazoAtual {
  por: string;
  correcoes: CorrecaoPrazo[];
}
export interface PessoaPrazos {
  usuario_id: string;
  nome: string;
  email: string;
}
export interface InformantePrazos extends PessoaPrazos {
  upj_id: string;
  categorias: CategoriaPrazo[];
}
export interface AcessoRegistrado {
  id: number;
  nome: string;
  email: string;
  papel: PapelPrazos;
  criado_em: string;
}
/** Último prazo informado em uma semana (que termina na sexta-feira). */
export interface PontoSemana {
  upj_id: string;
  item: ItemPrazo;
  semana: string;
  dia: string;
  prazo: Prazo;
  /** Da data do prazo até o dia do informe; nulo em "Outros". */
  dias: number | null;
}
export interface SemanasPrazos {
  hoje: string;
  pontos: PontoSemana[];
}
export type ItemInformado = { item: ItemPrazo; prazo: Prazo } | { item: ItemPrazo; linhas: LinhaPrazo[] };
export type RespostaPrazos = { sucesso: boolean; erro?: string };

const ERRO_PADRAO = 'Não foi possível falar com o servidor. Tente de novo em instantes.';

/** Nunca lança: falha de rede ou de banco vira null. */
async function chamar<T>(funcao: string, parametros: Record<string, unknown> = {}): Promise<T | null> {
  try {
    const { data, error } = await supabase.rpc(funcao, parametros);
    if (error) {
      console.error(`[prazosUpjs] ${funcao}:`, error);
      return null;
    }
    return data as T;
  } catch (e) {
    console.error(`[prazosUpjs] ${funcao}:`, e);
    return null;
  }
}
const gravar = async (funcao: string, parametros: Record<string, unknown>): Promise<RespostaPrazos> =>
  (await chamar<RespostaPrazos>(funcao, parametros)) ?? { sucesso: false, erro: ERRO_PADRAO };

export const obterAcesso = () => chamar<AcessoPrazos>('prazos_meu_acesso');
export async function obterQuadro(): Promise<QuadroPrazos | null> {
  const r = await chamar<QuadroPrazos & RespostaPrazos>('prazos_quadro');
  return r?.sucesso ? r : null;
}
export const informarPrazos = (upjId: string, itens: ItemInformado[], observacoes: Partial<Record<CategoriaPrazo, string>>) =>
  gravar('prazos_informar', { p_upj_id: upjId, p_itens: itens, p_observacoes: observacoes });

export const TAMANHO_PAGINA = 50;
export async function listarHistorico(upjId: string | null, categoria: string | null, pular = 0): Promise<{ total: number; informes: InformeHistorico[] } | null> {
  const r = await chamar<{ total: number; informes: InformeHistorico[] } & RespostaPrazos>('prazos_historico', {
    p_upj_id: upjId,
    p_categoria: categoria,
    p_pular: pular,
    p_limite: TAMANHO_PAGINA,
  });
  return r?.sucesso ? r : null;
}
export const corrigirPrazo = (id: number, prazo: Prazo, motivo: string) =>
  gravar('prazos_corrigir', { p_informe_id: id, p_prazo: prazo, p_motivo: motivo });

export const buscarPessoas = (upjId: string, termo: string) => chamar<PessoaPrazos[]>('prazos_buscar_pessoas', { p_upj_id: upjId, p_termo: termo });
export const listarInformantes = () => chamar<InformantePrazos[]>('prazos_informantes_listar');
export const designarInformante = (usuarioId: string, upjId: string, categorias: CategoriaPrazo[]) =>
  gravar('prazos_designar', { p_usuario_id: usuarioId, p_upj_id: upjId, p_categorias: categorias });
export const encerrarInformante = (usuarioId: string) => gravar('prazos_encerrar_designacao', { p_usuario_id: usuarioId });

export const registrarAcesso = () => void chamar<null>('prazos_registrar_acesso');
export async function listarAcessos(): Promise<AcessoRegistrado[] | null> {
  const r = await chamar<{ acessos: AcessoRegistrado[] } & RespostaPrazos>('prazos_log_acessos_listar');
  return r?.sucesso ? r.acessos : null;
}

/** Só Gestor (todas as UPJs) e Coordenador (a própria); o banco recusa os demais. */
export async function listarSemanas(): Promise<SemanasPrazos | null> {
  const r = await chamar<SemanasPrazos & RespostaPrazos>('prazos_semanas');
  return r?.sucesso ? r : null;
}
