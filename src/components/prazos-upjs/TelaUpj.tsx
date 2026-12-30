/** Prazos de uma UPJ: seis quadros e o indicador de atualização. */
import React, { useEffect, useRef, useState } from 'react';
import type { PrazoAtual, QuadroPrazos } from '../../services/prazosUpjsService';
import type { Upj } from '../../types/Prioridades';
import { ICONE_CATEGORIA_PRAZO, IconePrazos } from './IconePrazos';
import { faixaCurta, NomeItem, nomeUpj, TituloTela } from './pecas';
import { CATEGORIAS_E_OBS, dataBr, haDias, ITENS, rotuloLinha, situacaoAtualizacao, textoPrazo, type CategoriaPrazo } from './prazosRegras';

export const prazoDe = (q: QuadroPrazos, upjId: string, item: string): PrazoAtual | undefined => q.prazos.find((p) => p.upj_id === upjId && p.item === item);
export const notaDe = (q: QuadroPrazos, upjId: string, cat: string): string => q.observacoes.find((o) => o.upj_id === upjId && o.categoria === cat)?.texto ?? '';
export const ultimoDia = (q: QuadroPrazos, upjId: string): string | null =>
  q.prazos.filter((p) => p.upj_id === upjId).reduce<string | null>((m, p) => (!m || p.dia > m ? p.dia : m), null);

export const Indicador: React.FC<{ quadro: QuadroPrazos; upjId: string }> = ({ quadro, upjId }) => {
  const s = situacaoAtualizacao(ultimoDia(quadro, upjId), quadro.hoje);
  return (
    <div className="pz-indicador">
      <i className={s.cor} aria-hidden="true" />
      {s.texto}
    </div>
  );
};

/** Texto simples de um quadro, para colar no Teams ou no e-mail. */
export function textoDaCategoria(q: QuadroPrazos, upjId: string, cat: CategoriaPrazo): string {
  const nota = notaDe(q, upjId, cat);
  const linhas = ITENS.filter((i) => i.cat === cat).flatMap((i) => {
    const p = prazoDe(q, upjId, i.id);
    return [`${i.nome}: ${p ? textoPrazo(p.prazo) : 'não informado'}`, ...(p?.linhas ?? []).map((l) => `  ${rotuloLinha(l)}: ${textoPrazo(l.prazo)}`)];
  });
  if (cat === 'obs') linhas.push(nota || 'Sem observações.');
  else if (nota) linhas.push(`Observação: ${nota}`);
  return [CATEGORIAS_E_OBS.find((c) => c.id === cat)?.nome, ...linhas].join('\n');
}

interface Props {
  quadro: QuadroPrazos;
  upj: Upj;
  achado: string | null;
  onInformar?: () => void;
  onVoltar: () => void;
}
export const TelaUpj: React.FC<Props> = ({ quadro, upj, achado, onInformar, onVoltar }) => {
  const [copiado, setCopiado] = useState<string | null>(null);
  const relogio = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(relogio.current), []);
  const copiar = async (chave: string, texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(chave);
    } catch {
      setCopiado(`erro-${chave}`);
    }
    window.clearTimeout(relogio.current);
    relogio.current = window.setTimeout(() => setCopiado(null), 1800);
  };
  const tudo = () => `${nomeUpj(upj)} (${faixaCurta(upj)} Varas Cíveis)\n\n${CATEGORIAS_E_OBS.map((c) => textoDaCategoria(quadro, upj.id, c.id)).join('\n\n')}`;

  return (
    <div>
      <TituloTela
        icone="balanca"
        onVoltar={onVoltar}
        acoes={
          <>
            {onInformar && (
              <button type="button" className="pu2-botao pu2-botao-primario" onClick={onInformar}>
                <IconePrazos nome="nova" tamanho={16} />
                Informar Prazo
              </button>
            )}
            <button type="button" className="pu2-botao pu2-botao-secundario" onClick={() => void copiar('tudo', tudo())}>
              {copiado === 'tudo' ? 'Copiado!' : copiado === 'erro-tudo' ? 'Não copiou' : 'Copiar tudo'}
            </button>
          </>
        }
      >
        {nomeUpj(upj)} (<em>{faixaCurta(upj)} Varas Cíveis</em>)
      </TituloTela>
      {achado && (
        <div className="pu2-caixa pu2-caixa-sucesso pz-achado" role="status">
          {achado}
        </div>
      )}
      <div className="pz-cartoes">
        {CATEGORIAS_E_OBS.map((c) => {
          const itens = ITENS.filter((i) => i.cat === c.id);
          const nota = notaDe(quadro, upj.id, c.id);
          const dia = itens.map((i) => prazoDe(quadro, upj.id, i.id)?.dia ?? '').sort().pop();
          return (
            <section key={c.id} className="pz-cartao" aria-label={c.nome}>
              <header>
                <IconePrazos nome={ICONE_CATEGORIA_PRAZO[c.id]} tamanho={24} />
                <h3>{c.nome}</h3>
                <button
                  type="button"
                  className="pu2-copiar"
                  title={copiado === `erro-${c.id}` ? 'O navegador não deixou copiar' : 'Copiar'}
                  aria-label={copiado === c.id ? 'Copiado' : `Copiar ${c.nome}`}
                  onClick={() => void copiar(c.id, textoDaCategoria(quadro, upj.id, c.id))}
                >
                  <IconePrazos nome={copiado === c.id ? 'check' : copiado === `erro-${c.id}` ? 'alerta' : 'copiar'} tamanho={17} />
                </button>
              </header>
              {itens.map((i) => {
                const p = prazoDe(quadro, upj.id, i.id);
                return (
                  <div key={i.id} className="pz-item">
                    <div className="pz-item-nome">
                      <NomeItem id={i.id} />
                    </div>
                    {p ? (
                      <div className="pz-item-valor">
                        {textoPrazo(p.prazo)}
                        {p.prazo.f !== 'emdia' && p.data_ref && <small>{haDias(p.data_ref, quadro.hoje)}</small>}
                      </div>
                    ) : (
                      <div className="pz-item-valor vazio">Ainda não informado</div>
                    )}
                    {p?.linhas && (
                      <ul>
                        {p.linhas.map((l, k) => (
                          <li key={k}>
                            <span>{rotuloLinha(l)}</span>
                            <b>{textoPrazo(l.prazo)}</b>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
              {c.id === 'obs' ? <p className={`pz-obs${nota ? '' : ' vazio'}`}>{nota || 'Sem observações.'}</p> : nota && <p className="pz-nota">{nota}</p>}
              {dia && <footer>Informado em {dataBr(dia)}</footer>}
            </section>
          );
        })}
      </div>
      <Indicador quadro={quadro} upjId={upj.id} />
    </div>
  );
};
