/** Histórico dos prazos informados. Gestor e Coordenador corrigem; o valor anterior continua registrado. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { corrigirPrazo, listarHistorico, type InformeHistorico } from '../../services/prazosUpjsService';
import type { Upj } from '../../types/Prioridades';
import { ICONE_CATEGORIA_PRAZO, IconePrazos } from './IconePrazos';
import { CampoPrazo, Dialogo, faixaCurta, nomeUpj, TituloTela } from './pecas';
import { CATEGORIAS, dataBr, itemPorId, pronto, rotuloLinha, textoPrazo, type CategoriaPrazo, type LinhaPrazo, type Prazo } from './prazosRegras';

const textoLinhas = (ls: LinhaPrazo[]) => ls.map((l) => `${rotuloLinha(l)}: ${textoPrazo(l.prazo, true)}`).join(' | ');

interface Props {
  upjs: Upj[];
  /** UPJ da própria pessoa; null para o TJSP Atende (vê todas). */
  upjFixa: Upj | null;
  categorias: CategoriaPrazo[];
  podeCorrigir: boolean;
  onCorrigido: () => void;
  onVoltar: () => void;
}
export const TelaHistorico: React.FC<Props> = ({ upjs, upjFixa, categorias, podeCorrigir, onCorrigido, onVoltar }) => {
  const [upjId, setUpjId] = useState('');
  const [cat, setCat] = useState('');
  const [lista, setLista] = useState<{ total: number; informes: InformeHistorico[] } | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [emCorrecao, setEmCorrecao] = useState<InformeHistorico | null>(null);
  const pedido = useRef(0);

  const carregar = useCallback(async () => {
    const id = ++pedido.current;
    setFalhou(false);
    const r = await listarHistorico(upjFixa?.id ?? (upjId || null), cat || null);
    if (id !== pedido.current) return;
    if (r) setLista(r);
    else setFalhou(true);
  }, [upjFixa?.id, upjId, cat]);
  useEffect(() => {
    setLista(null);
    void carregar();
  }, [carregar]);

  const mais = async () => {
    if (!lista) return;
    const id = pedido.current;
    setCarregandoMais(true);
    const r = await listarHistorico(upjFixa?.id ?? (upjId || null), cat || null, lista.informes.length);
    setCarregandoMais(false);
    if (id !== pedido.current) return;
    if (!r) return setFalhou(true);
    // Se alguém informou prazos nesse meio-tempo, a página seguinte repete alguns: não duplica.
    const vistos = new Set(lista.informes.map((x) => x.id));
    setLista({ total: r.total, informes: [...lista.informes, ...r.informes.filter((x) => !vistos.has(x.id))] });
  };

  return (
    <div>
      <TituloTela icone="historico" onVoltar={onVoltar}>
        Histórico{lista && <> (<em>{lista.total}</em>)</>}
      </TituloTela>
      <div className="pu2-filtro pz-filtro">
        {!upjFixa && (
          <select className="pu2-selecao" aria-label="UPJ" value={upjId} onChange={(e) => setUpjId(e.target.value)}>
            <option value="">Todas as UPJs</option>
            {upjs.map((u) => (
              <option key={u.id} value={u.id}>
                {nomeUpj(u)} ({faixaCurta(u)})
              </option>
            ))}
          </select>
        )}
        <select className="pu2-selecao" aria-label="Categoria" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Todas as categorias</option>
          {CATEGORIAS.filter((c) => categorias.includes(c.id)).map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
      </div>
      {falhou && (
        <div className="pu2-caixa pu2-caixa-erro" role="alert">
          Não foi possível carregar o histórico.{' '}
          <button type="button" className="pz-botao-leve" onClick={() => void carregar()}>
            Tentar de novo
          </button>
        </div>
      )}
      {!lista ? (
        !falhou && <p className="pu2-carregando">Carregando…</p>
      ) : lista.informes.length === 0 ? (
        <div className="pu2-vazio">Nenhum prazo informado.</div>
      ) : (
        <div className="pz-hist">
          {lista.informes.map((x) => {
            const item = itemPorId(x.item);
            return (
              <article key={x.id}>
                <div className="pz-h-quando">
                  <b>{dataBr(x.dia)}</b>
                  {!upjFixa && <span>{nomeUpj(upjs.find((u) => u.id === x.upj_id))}</span>}
                </div>
                <div className="pz-h-oque">
                  {item && <IconePrazos nome={ICONE_CATEGORIA_PRAZO[item.cat]} tamanho={18} />}
                  <span>{item?.nome ?? x.item}</span>
                </div>
                <div className="pz-h-valor">
                  <b>{textoPrazo(x.prazo)}</b>
                  {x.linhas && <small>{textoLinhas(x.linhas)}</small>}
                  {x.correcoes.map((c, k) => (
                    <small key={k} className="pz-corrigido">
                      Corrigido por {c.por} em {dataBr(c.dia)}. Antes: <s>{textoPrazo(c.antes)}</s>
                      {c.antes_linhas && ` (${textoLinhas(c.antes_linhas)})`}. Motivo: {c.motivo}
                    </small>
                  ))}
                </div>
                <div className="pz-h-quem">{x.por}</div>
                {podeCorrigir && (
                  <button type="button" className="pz-botao-leve" aria-label={`Corrigir: ${item?.nome}, ${dataBr(x.dia)}`} onClick={() => setEmCorrecao(x)}>
                    <IconePrazos nome="lapis" tamanho={14} />
                    Corrigir
                  </button>
                )}
              </article>
            );
          })}
          {lista.informes.length < lista.total && (
            <div className="pz-mais">
              <button type="button" className="pu2-botao pu2-botao-secundario" disabled={carregandoMais} onClick={() => void mais()}>
                {carregandoMais ? 'Carregando…' : 'Mostrar mais'}
              </button>
            </div>
          )}
        </div>
      )}
      {emCorrecao && (
        <Correcao
          informe={emCorrecao}
          upj={upjs.find((u) => u.id === emCorrecao.upj_id)}
          onFechar={() => setEmCorrecao(null)}
          onSalvo={() => {
            setEmCorrecao(null);
            void carregar();
            onCorrigido();
          }}
        />
      )}
    </div>
  );
};

const Correcao: React.FC<{ informe: InformeHistorico; upj: Upj | undefined; onFechar: () => void; onSalvo: () => void }> = ({ informe, upj, onFechar, onSalvo }) => {
  const [prazo, setPrazo] = useState<Prazo | null>({ ...informe.prazo });
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const salvar = async () => {
    if (!prazo) return;
    setSalvando(true);
    setErro(null);
    const r = await corrigirPrazo(informe.id, prazo, motivo.trim());
    setSalvando(false);
    if (r.sucesso) onSalvo();
    else setErro(r.erro ?? 'Não foi possível salvar.');
  };
  return (
    <Dialogo titulo="Corrigir prazo informado" ocupado={salvando} onFechar={onFechar}>
      <p className="pu2-ajuda">
        {nomeUpj(upj)}, informado em {dataBr(informe.dia)} por {informe.por}. O valor anterior continua no histórico.
        {informe.linhas && ' O prazo passa a ser um só, sem as linhas detalhadas.'}
      </p>
      <p>
        <strong>{itemPorId(informe.item)?.nome}</strong>
      </p>
      <CampoPrazo rotulo="Prazo corrigido" valor={prazo} informadoEm={informe.dia} onMudar={setPrazo} />
      <label className="pz-observa">
        Motivo da correção
        <input className="pu2-entrada" maxLength={120} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      {erro && (
        <div className="pu2-caixa pu2-caixa-erro" role="alert">
          {erro}
        </div>
      )}
      <div className="pu2-acoes">
        <button type="button" className="pu2-botao pu2-botao-secundario" disabled={salvando} onClick={onFechar}>
          Cancelar
        </button>
        <button type="button" className="pu2-botao pu2-botao-primario" disabled={salvando || !pronto(prazo, informe.dia) || motivo.trim().length < 3} onClick={() => void salvar()}>
          {salvando ? 'Salvando…' : 'Salvar correção'}
        </button>
      </div>
    </Dialogo>
  );
};
