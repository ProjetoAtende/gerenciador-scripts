/**
 * Quadro "Este processo já tem N anotações nos últimos 120 dias" (item E).
 *
 * Aparece na Nova Anotação e, desde 28/11/2026, também na conferência do Gestor
 * ou Conferente. Para o lado do TJSP Atende, lista as anotações de TODOS os
 * usuários (o Histórico Geral do Atendente continua só com as dele).
 */
import React, { useState } from 'react';
import { respostasDaAnterior, type AnotacaoAnteriorV2 } from '../../services/prioridadesV2Service';
import { StatusBadge } from '../prioridades/PrioridadesUi';
import { Icone } from './Icone';

/** Resposta de uma anotação anterior, com botão Copiar. */
const RespostaAnterior: React.FC<{ rotulo: string; texto: string }> = ({ rotulo, texto }) => {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1800);
    } catch {
      /* navegador sem permissão de área de transferência */
    }
  };
  return (
    <div className="pu2-resposta-anterior">
      <div className="pu2-resposta-anterior-rotulo">
        {rotulo}
        <button type="button" className="pu2-copiar" onClick={() => void copiar()} title="Copiar o texto" aria-label={`Copiar: ${rotulo}`}>
          <Icone nome="copiar" tamanho={16} />
        </button>
        {copiado && <span className="pu2-copiado">copiado!</span>}
      </div>
      <p className="pu2-texto-longo">{texto}</p>
    </div>
  );
};

interface Props {
  anteriores: AnotacaoAnteriorV2[];
  onVer: (id: number) => void;
  /** Na conferência a anotação em foco não é "anterior": muda só o texto do título. */
  outras?: boolean;
}

export const AnterioresV2: React.FC<Props> = ({ anteriores, onVer, outras = false }) => {
  if (anteriores.length === 0) return null;
  const quantidade = anteriores.length === 1 ? '1 anotação' : `${anteriores.length} anotações`;
  return (
    <div className="pu2-caixa pu2-caixa-aviso">
      <div className="pu2-caixa-titulo">
        <Icone nome="aviso" tamanho={20} />
        {outras
          ? `Este processo tem mais ${quantidade} nos últimos 120 dias`
          : `Este processo já tem ${quantidade} nos últimos 120 dias`}
      </div>
      <ul className="pu2-anteriores">
        {anteriores.map((a) => {
          const respostas = respostasDaAnterior(a);
          return (
            <li key={a.id} className="pu2-anterior">
              <div className="pu2-anterior-cabeca">
                <strong>n.º {a.id}</strong> · {new Date(a.data_anotacao).toLocaleDateString('pt-BR')} · {a.criador_nome} ·{' '}
                <StatusBadge status={a.status} />
                <button
                  type="button"
                  className="pu2-botao pu2-botao-link"
                  style={{ padding: 0, marginLeft: 'auto', color: 'var(--pu2-vermelho)' }}
                  onClick={() => onVer(a.id)}
                >
                  Ver anotação
                </button>
              </div>
              <div className="pu2-anterior-desc">{a.descricao_resumida || a.descricao_prioridade}</div>
              {respostas.length > 0 ? (
                respostas.map((r) => <RespostaAnterior key={r.rotulo} rotulo={r.rotulo} texto={r.texto} />)
              ) : (
                <div className="pu2-resposta-anterior vazia">Ainda sem resposta da UPJ.</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};
