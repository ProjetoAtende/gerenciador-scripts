/**
 * Apoio da Nova Anotação (v3, item 1.1.1): nada do que o Atendente preencheu se perde.
 *
 *  - Rascunho: o formulário é guardado a cada mudança. Se o navegador recarregar a aba
 *    (ele pode descartá-la enquanto a pessoa busca a Vara no Eproc ou no SAJ), tudo volta.
 *    Fica em sessionStorage, que é só daquela aba e some quando ela é fechada: o texto tem
 *    dados do processo e pode estar num computador compartilhado.
 *  - União das consultas: o Datajud responde até 150 s depois da DJEN. Essa resposta só
 *    ACRESCENTA informação; nunca desfaz o que a primeira já havia confirmado.
 */
import type { NovaAnotacaoPayloadV2, ResultadoLocalizacao } from '../../services/prioridadesV2Service';

const CHAVE = 'atende.prioridades.v2.rascunho-nova';
const VERSAO = 1;
/** Rascunho mais antigo que isso não é oferecido (a situação do processo já pode ser outra). */
export const VALIDADE_RASCUNHO_MS = 12 * 60 * 60 * 1000;

export interface RascunhoNovaAnotacao {
  form: NovaAnotacaoPayloadV2;
  localizacao: ResultadoLocalizacao | null;
  falhaLocalizacao: string | null;
  datajudPendente: boolean;
  avisoDatajud: string | null;
  excecaoAberta: boolean;
  excecaoTexto: string;
  urgentissimo: boolean;
  incluirNomeSolicitante: boolean;
  varaEscolhida: boolean;
}

export function salvarRascunho(usuarioId: string, dados: RascunhoNovaAnotacao): void {
  try {
    sessionStorage.setItem(CHAVE, JSON.stringify({ versao: VERSAO, usuarioId, em: Date.now(), dados }));
  } catch {
    /* sem espaço ou modo privado: o formulário continua funcionando, só sem rascunho */
  }
}

export function limparRascunho(): void {
  try {
    sessionStorage.removeItem(CHAVE);
  } catch {
    /* ignore */
  }
}

/** Rascunho da própria pessoa, ainda válido. De outra pessoa ou vencido: é apagado. */
export function lerRascunho(usuarioId: string | null | undefined): RascunhoNovaAnotacao | null {
  if (!usuarioId) return null;
  try {
    const bruto = sessionStorage.getItem(CHAVE);
    if (!bruto) return null;
    const r = JSON.parse(bruto) as { versao?: number; usuarioId?: string; em?: number; dados?: RascunhoNovaAnotacao };
    const valido =
      r?.versao === VERSAO &&
      r.usuarioId === usuarioId &&
      typeof r.em === 'number' &&
      Date.now() - r.em < VALIDADE_RASCUNHO_MS &&
      Boolean(r.dados?.form?.processo);
    if (!valido) {
      limparRascunho();
      return null;
    }
    return r.dados ?? null;
  } catch {
    limparRascunho();
    return null;
  }
}

/**
 * Junta a resposta tardia (DJEN + Datajud) à primeira (só DJEN).
 * Se a primeira já havia confirmado o Foro Central, isso não muda: na segunda consulta a
 * DJEN pode ter falhado, e o Datajud sozinho costuma apontar o foro antigo.
 */
export function mesclarLocalizacao(primeira: ResultadoLocalizacao, segunda: ResultadoLocalizacao): ResultadoLocalizacao {
  if (primeira.escopo.situacao === 'indeterminado') {
    return segunda.escopo.situacao === 'indeterminado' && !segunda.sistema.valor && primeira.sistema.valor
      ? { ...segunda, sistema: primeira.sistema }
      : segunda;
  }
  const mesmaUpj = !primeira.upj || !segunda.upj || primeira.upj.codigo === segunda.upj.codigo;
  const usarVara = primeira.vara === null && segunda.vara !== null && segunda.escopo.situacao === 'dentro' && mesmaUpj;
  return {
    ...primeira,
    vara: usarVara ? segunda.vara : primeira.vara,
    varaFonte: usarVara ? segunda.varaFonte : primeira.varaFonte,
    upj: primeira.upj ?? (usarVara ? segunda.upj : null),
    sistema: primeira.sistema.valor ? primeira.sistema : segunda.sistema,
    aguardandoDatajud: false,
  };
}
