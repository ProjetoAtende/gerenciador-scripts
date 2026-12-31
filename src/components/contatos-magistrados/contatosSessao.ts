/** O que fica guardado na aba do navegador: a tela aberta e o preenchimento ainda não salvo. */
export type TelaContatos =
  | 'inicio' | 'vara' | 'atualizar' | 'programar' | 'reportes' | 'substituicoes' | 'impressao' | 'historico' | 'designacoes' | 'configuracoes' | 'preferencias' | 'log' | 'creditos';

const CHAVE_SESSAO = 'atende.contatos.sessao';
const CHAVE_RASCUNHO = 'atende.contatos.rascunho';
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

export interface SessaoContatos {
  reabrir: boolean;
  tela: TelaContatos;
  vara: number;
  /** Substituição em alteração e reporte em correção. */
  substituicaoId: number | null;
  reporteId: number | null;
}
export const lerContatosSessao = () => ler<SessaoContatos>(CHAVE_SESSAO);
export const salvarContatosSessao = (s: SessaoContatos | null) => gravar(CHAVE_SESSAO, s);

interface Guardado<T> {
  usuarioId: string;
  /** Formulário e o que ele edita: "atualizar:5", "programar:nova"… */
  de: string;
  em: number;
  dados: T;
}
export const salvarRascunho = <T>(usuarioId: string, de: string, dados: T) => gravar(CHAVE_RASCUNHO, { usuarioId, de, em: Date.now(), dados } satisfies Guardado<T>);
/** Sem `de`, apaga qualquer rascunho; com ele, só o daquele formulário. */
export function limparRascunho(de?: string): void {
  if (!de || ler<Guardado<unknown>>(CHAVE_RASCUNHO)?.de === de) gravar(CHAVE_RASCUNHO, null);
}
/** Só o da própria pessoa, para o mesmo formulário e com menos de 12 horas. */
export function lerRascunho<T>(usuarioId: string, de: string): T | null {
  const r = ler<Guardado<T>>(CHAVE_RASCUNHO);
  return r && r.usuarioId === usuarioId && r.de === de && Date.now() - r.em < VALIDADE_RASCUNHO_MS ? r.dados : null;
}
