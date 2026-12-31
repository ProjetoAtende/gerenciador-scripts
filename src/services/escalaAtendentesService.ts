/** Escala de Atendentes: chamadas ao banco (funções `escala_at_*`, migration 20270102100000). */
import type { Ficha } from '../components/escala-atendentes/fichaRegras';
import type { DadosEscala, TipoEvento } from '../components/escala-atendentes/escalaRegras';
import { supabase } from './supabaseClient';

export type Resposta = { sucesso: boolean; erro?: string };
export interface PessoaBusca {
  usuario_id: string;
  nome: string;
  email: string;
}
export interface ConsultaLiberada extends PessoaBusca {
  desde: string;
}
export interface RegistroEscala {
  id: number;
  texto: string;
  por: string;
  em: string;
}
export interface NovoEvento {
  tipo: TipoEvento;
  ini: string;
  fim: string | null;
  h1: number | null;
  h2: number | null;
}

const ERRO_PADRAO = 'Não foi possível falar com o servidor. Tente de novo em instantes.';

/** Nunca lança: falha de rede ou de banco vira null. */
async function chamar<T>(funcao: string, parametros: Record<string, unknown> = {}): Promise<T | null> {
  try {
    const { data, error } = await supabase.rpc(funcao, parametros);
    if (error) {
      console.error(`[escalaAtendentes] ${funcao}:`, error);
      return null;
    }
    return data as T;
  } catch (e) {
    console.error(`[escalaAtendentes] ${funcao}:`, e);
    return null;
  }
}
const gravar = async (funcao: string, parametros: Record<string, unknown>): Promise<Resposta> => (await chamar<Resposta>(funcao, parametros)) ?? { sucesso: false, erro: ERRO_PADRAO };

/** 'sem-acesso' = o banco respondeu que o perfil não usa este aplicativo; null = falha. */
export async function obterEscala(): Promise<DadosEscala | 'sem-acesso' | null> {
  const r = await chamar<DadosEscala & Resposta>('escala_at_dados');
  return r ? (r.sucesso ? r : 'sem-acesso') : null;
}
/** `id` nulo = evento novo, para uma ou mais pessoas. */
export const lancarEvento = (id: number | null, pessoas: number[], e: NovoEvento) =>
  gravar('escala_at_lancar', { p_id: id, p_pessoas: pessoas, p_tipo: e.tipo, p_inicio: e.ini, p_fim: e.fim, p_h1: e.h1, p_h2: e.h2 });
export const excluirEvento = (id: number) => gravar('escala_at_excluir', { p_id: id });
export const configurarEscala = (equipe: string, minimo: number | null) => gravar('escala_at_configurar', { p_equipe: equipe, p_minimo: minimo });
/** `sempre`: vale também para os dias passados. */
export const contarPessoa = (pessoa: number, conta: boolean, sempre: boolean) => gravar('escala_at_contar', { p_pessoa: pessoa, p_conta: conta, p_sempre: sempre });
/** Só para o Gestor: não vem junto com os dados da escala. */
export async function listarFichas(): Promise<Ficha[] | null> {
  const r = await chamar<{ sucesso: boolean; fichas?: Ficha[] }>('escala_at_fichas');
  return r?.sucesso ? (r.fichas ?? []) : null;
}
export const salvarFicha = (f: Ficha) =>
  gravar('escala_at_salvar_ficha', { p_pessoa: f.pessoa, p_matricula: f.matricula, p_home: f.home, p_origem: f.origem, p_aniversario: f.aniversario });
export const salvarAtendimentos = (itens: { dia: string; v: number | null; p: number | null }[]) => gravar('escala_at_salvar_atendimentos', { p_itens: itens });

export const TAMANHO_PAGINA = 50;
export async function listarHistoricoEscala(pular = 0): Promise<{ total: number; registros: RegistroEscala[] } | null> {
  const r = await chamar<{ total: number; registros: RegistroEscala[] } & Resposta>('escala_at_historico_listar', { p_pular: pular, p_limite: TAMANHO_PAGINA });
  return r?.sucesso ? r : null;
}

export const listarConsultas = () => chamar<ConsultaLiberada[]>('escala_at_consultas_listar');
export const buscarPessoasEscala = (termo: string) => chamar<PessoaBusca[]>('escala_at_buscar_pessoas', { p_termo: termo });
export const liberarConsulta = (usuarioId: string) => gravar('escala_at_liberar', { p_usuario_id: usuarioId });
export const encerrarConsulta = (usuarioId: string) => gravar('escala_at_encerrar_consulta', { p_usuario_id: usuarioId });

export const registrarAcessoEscala = () => void chamar<null>('escala_at_registrar_acesso');
type Acesso = { id: number; nome: string; email: string; papel: string; criado_em: string };
export async function listarAcessosEscala(): Promise<Acesso[] | null> {
  const r = await chamar<{ acessos: Acesso[] } & Resposta>('escala_at_log_acessos_listar');
  return r?.sucesso ? r.acessos : null;
}
