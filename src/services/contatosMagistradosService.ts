/** Contatos de Magistrados: chamadas ao banco (funções `contatos_*`, migration 20261231200000). */
import type { Alteracao, Substituicao, Substituto, Textos, Titular, Vaga } from '../components/contatos-magistrados/contatosRegras';
import { supabase } from './supabaseClient';

export type PapelContatos = 'gestor' | 'curador' | 'atendente';
export interface Reporte {
  id: number;
  vara: number;
  /** Nula = Vara toda. */
  vaga: Vaga | null;
  oque: string[];
  situacao: 'aberto' | 'corrigido' | 'dispensado';
  dia: string;
  /** Daqui em diante, só para Gestor e Curador. */
  texto?: string;
  por?: string;
  resposta?: string | null;
  quem?: string | null;
}
export interface Unidade {
  email: string;
  local: string;
}
export interface DadosContatos {
  papel: PapelContatos;
  hoje: string;
  alteracoes: Alteracao[];
  substituicoes: Substituicao[];
  reportes: Reporte[];
  /** 'V1' a 'V45' (Varas) e código da UPJ. */
  unidades: Record<string, Unidade>;
  /** Nulo = textos originais. */
  textos: Textos | null;
}
export interface RegistroHistorico {
  id: number;
  vara: number;
  vaga: Vaga;
  tipo: string;
  antes: string | null;
  agora: string;
  por: string;
  dia: string;
}
export interface PessoaContatos {
  usuario_id: string;
  nome: string;
  email: string;
}
export interface Curador extends PessoaContatos {
  desde: string;
}
export type Resposta = { sucesso: boolean; erro?: string };

const ERRO_PADRAO = 'Não foi possível falar com o servidor. Tente de novo em instantes.';

/** Nunca lança: falha de rede ou de banco vira null. */
async function chamar<T>(funcao: string, parametros: Record<string, unknown> = {}): Promise<T | null> {
  try {
    const { data, error } = await supabase.rpc(funcao, parametros);
    if (error) {
      console.error(`[contatosMagistrados] ${funcao}:`, error);
      return null;
    }
    return data as T;
  } catch (e) {
    console.error(`[contatosMagistrados] ${funcao}:`, e);
    return null;
  }
}
const gravar = async (funcao: string, parametros: Record<string, unknown>): Promise<Resposta> => (await chamar<Resposta>(funcao, parametros)) ?? { sucesso: false, erro: ERRO_PADRAO };

/** 'sem-acesso' = o banco respondeu que o perfil não usa este aplicativo; null = falha. */
export async function obterDados(): Promise<DadosContatos | 'sem-acesso' | null> {
  const r = await chamar<DadosContatos & Resposta>('contatos_dados');
  return r ? (r.sucesso ? r : 'sem-acesso') : null;
}
export const atualizarContato = (vara: number, inicio: string, mudancas: Partial<Record<Vaga, Partial<Titular>>>, reporteId: number | null) =>
  gravar('contatos_atualizar', { p_vara: vara, p_inicio: inicio, p_mudancas: mudancas, p_reporte_id: reporteId });
export const cancelarAlteracao = (id: number) => gravar('contatos_cancelar_alteracao', { p_id: id });
export const salvarSubstituicao = (id: number | null, vara: number, vaga: Vaga, inicio: string, fim: string, lista: Substituto[]) =>
  gravar('contatos_substituir', { p_id: id, p_vara: vara, p_vaga: vaga, p_inicio: inicio, p_fim: fim || null, p_lista: lista });
export const encerrarSubstituicao = (id: number) => gravar('contatos_encerrar_substituicao', { p_id: id });
export const reportar = (vara: number, vaga: Vaga | null, oque: string[], texto: string) => gravar('contatos_reportar', { p_vara: vara, p_vaga: vaga, p_oque: oque, p_texto: texto });
export const fecharReporte = (id: number, situacao: 'corrigido' | 'dispensado', resposta: string) => gravar('contatos_fechar_reporte', { p_id: id, p_situacao: situacao, p_resposta: resposta });

export const TAMANHO_PAGINA = 50;
export async function listarHistorico(vara: number | null, pular = 0): Promise<{ total: number; registros: RegistroHistorico[] } | null> {
  const r = await chamar<{ total: number; registros: RegistroHistorico[] } & Resposta>('contatos_historico_listar', { p_vara: vara, p_pular: pular, p_limite: TAMANHO_PAGINA });
  return r?.sucesso ? r : null;
}

/** Nulo volta aos textos originais. */
export const salvarTextos = (t: Textos | null) => gravar('contatos_salvar_textos', { p_aviso: t?.aviso ?? null, p_fontes: t?.fontes ?? null });
export const buscarPessoas = (termo: string) => chamar<PessoaContatos[]>('contatos_buscar_pessoas', { p_termo: termo });
export const listarCuradores = () => chamar<Curador[]>('contatos_curadores_listar');
export const designarCurador = (usuarioId: string) => gravar('contatos_designar', { p_usuario_id: usuarioId });
export const encerrarCurador = (usuarioId: string) => gravar('contatos_encerrar_designacao', { p_usuario_id: usuarioId });

export const registrarAcesso = () => void chamar<null>('contatos_registrar_acesso');
export async function listarAcessos(): Promise<{ id: number; nome: string; email: string; papel: string; criado_em: string }[] | null> {
  const r = await chamar<{ acessos: { id: number; nome: string; email: string; papel: string; criado_em: string }[] } & Resposta>('contatos_log_acessos_listar');
  return r?.sucesso ? r.acessos : null;
}
