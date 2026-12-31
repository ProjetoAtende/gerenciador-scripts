/**
 * Prazo da UPJ na Nova Anotação (v3, 1.3.1). A conta é feita só no banco
 * (prioridades_v2_avaliar_prazo): aqui ficam as opções da tela e a consulta.
 */
import { useCallback, useEffect, useState } from 'react';
import { conferirPrazoV2, type ContaPrazoV2, type DadosPrazoV2 } from '../../services/prioridadesV2Service';
import type { PlataformaProcessual } from '../../types/Prioridades';

export const TIPO_PRAZO = 'prazo-excedido';
export const PRAZO_VAZIO: DadosPrazoV2 = { item: '', tipo: null, entrada: '', excecao: null };

/** Mesmos nomes de prazos_item_nome no banco, com a explicação do Cumprimento Geral. */
export const PROVIDENCIAS: { id: string; nome: string; ajuda?: string }[] = [
  { id: 'cumprimento', nome: 'Cumprimento Geral', ajuda: 'mandados, cartas, ofícios etc.' },
  { id: 'decurso', nome: 'Decurso de Prazo' },
  { id: 'mle-exp', nome: 'MLE: expedição' },
  { id: 'mle-conf', nome: 'MLE: conferência' },
  { id: 'sis-det', nome: 'Sisbajud: determinação de bloqueio' },
  { id: 'sis-an', nome: 'Sisbajud: análise de bloqueio' },
  { id: 'pesquisas', nome: 'Pesquisas Patrimoniais' },
  { id: 'outra', nome: 'Outra, sem prazo informado pelas UPJs' },
];
export const nomeProvidencia = (id: string) => PROVIDENCIAS.find((p) => p.id === id)?.nome ?? id;

const DA_CATEGORIA: Record<string, string[]> = {
  mle: ['mle-exp', 'mle-conf'],
  sisbajud: ['sis-det', 'sis-an'],
  pesquisas: ['pesquisas'],
  expedicao: ['cumprimento'],
};
/** As da categoria; categorias sem prazo próprio mostram todas. "Outra" está sempre na lista. */
export function providenciasDaCategoria(categoria: string) {
  const ids = DA_CATEGORIA[categoria];
  return PROVIDENCIAS.filter((p) => !ids || p.id === 'outra' || ids.includes(p.id));
}
/** Mudou a categoria: a providência que não é dela deixa de valer; se só há uma, já vem escolhida. */
export function providenciaValida(item: string, categoria: string): string {
  const lista = providenciasDaCategoria(categoria);
  if (lista.some((p) => p.id === item)) return item;
  return lista.length === 2 ? lista[0].id : '';
}

export const impedeEnvio = (c: ContaPrazoV2) => c.e === 'dentro' || c.e === 'gabinete';
export function prazoLibera(c: ContaPrazoV2 | null, dados: DadosPrazoV2, souGestor: boolean): boolean {
  if (!c || c.e === 'falta' || c.e === 'falta_tipo') return false;
  return !impedeEnvio(c) || (souGestor && dados.excecao !== null);
}

export const hojeEmSaoPaulo = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());

export interface ConsultaPrazo {
  /** Última resposta para a mesma UPJ e providência: durante uma nova consulta, a tela não pisca. */
  conta: ContaPrazoV2 | null;
  conferindo: boolean;
  falhou: boolean;
  conferir: () => void;
}
export function usePrazoUpj(ativo: boolean, upjId: string | null, plataforma: PlataformaProcessual | null, { item, tipo, entrada }: DadosPrazoV2): ConsultaPrazo {
  const [versao, setVersao] = useState(0);
  const [resposta, setResposta] = useState<{ chave: string; conta: ContaPrazoV2 | null } | null>(null);
  const chave = JSON.stringify([upjId, plataforma, item, tipo, entrada, versao]);
  const consultar = ativo && Boolean(upjId && item);

  useEffect(() => {
    if (!consultar || !upjId) return;
    let valida = true;
    // Espera curta: a data é digitada em partes.
    const relogio = window.setTimeout(() => {
      void conferirPrazoV2(upjId, plataforma, { item, tipo, entrada }).then((conta) => {
        if (valida) setResposta({ chave, conta });
      });
    }, 200);
    return () => {
      valida = false;
      window.clearTimeout(relogio);
    };
  }, [consultar, chave, upjId, plataforma, item, tipo, entrada]);

  const conferir = useCallback(() => setVersao((v) => v + 1), []);
  const conta = consultar && resposta?.conta && resposta.conta.item === item && resposta.conta.upj_id === upjId ? resposta.conta : null;
  const conferindo = consultar && resposta?.chave !== chave;
  return { conta, conferindo, falhou: consultar && !conferindo && !resposta?.conta, conferir };
}
