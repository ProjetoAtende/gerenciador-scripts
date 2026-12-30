/** O que fica guardado na aba do navegador: a tela aberta e o preenchimento ainda não enviado. */
import type { CategoriaPrazo, ItemPrazo, LinhaRascunho, Prazo } from './prazosRegras';

export type TelaPrazos = 'inicio' | 'upj' | 'informar' | 'impressao' | 'historico' | 'designacoes' | 'graficos' | 'preferencias' | 'log' | 'creditos';

const CHAVE_SESSAO = 'atende.prazos.sessao';
const CHAVE_RASCUNHO = 'atende.prazos.rascunho';
export const VALIDADE_RASCUNHO_MS = 12 * 60 * 60 * 1000;

function ler<T>(chave: string): T | null {
  try {
    const bruto = sessionStorage.getItem(chave);
    return bruto ? (JSON.parse(bruto) as T) : null;
  } catch {
    return null;
  }
}
function gravar(chave: string, valor: unknown): void {
  try {
    if (valor === null) sessionStorage.removeItem(chave);
    else sessionStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    /* modo privado ou sem espaço: o aplicativo segue sem guardar */
  }
}

export interface SessaoPrazos {
  reabrir: boolean;
  tela: TelaPrazos;
  upjId: string | null;
}
export const lerPrazosSessao = () => ler<SessaoPrazos>(CHAVE_SESSAO);
export const salvarPrazosSessao = (s: SessaoPrazos | null) => gravar(CHAVE_SESSAO, s);

export interface CampoRascunho {
  prazo: Prazo | null;
  linhas: LinhaRascunho[] | null;
}
export interface RascunhoPrazos {
  campos: Partial<Record<ItemPrazo, CampoRascunho>>;
  notas: Partial<Record<CategoriaPrazo, string>>;
}
interface RascunhoGuardado extends RascunhoPrazos {
  usuarioId: string;
  upjId: string;
  em: number;
}
export const salvarRascunhoPrazos = (usuarioId: string, upjId: string, r: RascunhoPrazos) =>
  gravar(CHAVE_RASCUNHO, { ...r, usuarioId, upjId, em: Date.now() } satisfies RascunhoGuardado);
export const limparRascunhoPrazos = () => gravar(CHAVE_RASCUNHO, null);
/** Só o da própria pessoa, para a mesma UPJ e com menos de 12 horas. */
export function lerRascunhoPrazos(usuarioId: string, upjId: string): RascunhoPrazos | null {
  const r = ler<RascunhoGuardado>(CHAVE_RASCUNHO);
  if (!r || r.usuarioId !== usuarioId || r.upjId !== upjId || !(Date.now() - r.em < VALIDADE_RASCUNHO_MS) || !r.campos || !r.notas) return null;
  return { campos: r.campos, notas: r.notas };
}
