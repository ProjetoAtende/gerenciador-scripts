/** O que fica guardado na aba do navegador: a tela aberta e o lançamento ainda não salvo. */
import type { Formulario } from './escalaRegras';

export type TelaEscala = 'dia' | 'calendario' | 'lancar' | 'eventos' | 'equipe' | 'atendimentos' | 'graficos' | 'historico' | 'preferencias' | 'log' | 'creditos';

const CHAVE_SESSAO = 'atende.escala.sessao';
const CHAVE_RASCUNHO = 'atende.escala.rascunho';
const VALIDADE_MS = 12 * 60 * 60 * 1000;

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

export interface SessaoEscala {
  reabrir: boolean;
  tela: TelaEscala;
  dia: string | null;
  /** Evento em alteração. */
  eventoId: number | null;
}
export const lerEscalaSessao = () => ler<SessaoEscala>(CHAVE_SESSAO);
export const salvarEscalaSessao = (s: SessaoEscala | null) => gravar(CHAVE_SESSAO, s);

interface Rascunho {
  usuarioId: string;
  eventoId: number | null;
  em: number;
  dados: Formulario;
}
export const salvarRascunho = (usuarioId: string, eventoId: number | null, dados: Formulario) => gravar(CHAVE_RASCUNHO, { usuarioId, eventoId, em: Date.now(), dados } satisfies Rascunho);
export const limparRascunho = () => gravar(CHAVE_RASCUNHO, null);
/** Só o da própria pessoa, para o mesmo evento e com menos de 12 horas. */
export function lerRascunho(usuarioId: string, eventoId: number | null): Formulario | null {
  const r = ler<Rascunho>(CHAVE_RASCUNHO);
  return r && r.usuarioId === usuarioId && r.eventoId === eventoId && Date.now() - r.em < VALIDADE_MS ? r.dados : null;
}
