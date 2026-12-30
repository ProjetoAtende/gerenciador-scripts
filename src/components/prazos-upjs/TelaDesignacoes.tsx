/** Designações: quem informa os prazos de cada UPJ, e de quais categorias. */
import React, { useCallback, useEffect, useState } from 'react';
import { buscarPessoas, designarInformante, encerrarInformante, listarInformantes, type InformantePrazos, type PessoaPrazos, type RespostaPrazos } from '../../services/prazosUpjsService';
import type { Upj } from '../../types/Prioridades';
import { Dialogo, nomeUpj, TituloTela } from './pecas';
import { CATEGORIAS_E_OBS, type CategoriaPrazo } from './prazosRegras';

const TODAS = CATEGORIAS_E_OBS.map((c) => c.id);
const alternar = (lista: CategoriaPrazo[], c: CategoriaPrazo) => TODAS.filter((x) => (x === c ? !lista.includes(x) : lista.includes(x)));

const Categorias: React.FC<{ de: string; marcadas: CategoriaPrazo[]; ocupado?: boolean; onAlternar: (c: CategoriaPrazo) => void }> = ({ de, marcadas, ocupado, onAlternar }) => (
  <div className="pz-chips" role="group" aria-label={`Categorias: ${de}`}>
    {CATEGORIAS_E_OBS.map((c) => (
      <button type="button" key={c.id} disabled={ocupado} className={marcadas.includes(c.id) ? 'marcado' : ''} aria-pressed={marcadas.includes(c.id)} onClick={() => onAlternar(c.id)}>
        {marcadas.includes(c.id) && '✓ '}
        {c.nome}
      </button>
    ))}
  </div>
);

export const TelaDesignacoes: React.FC<{ upjs: Upj[]; upjFixa: Upj | null; onVoltar: () => void }> = ({ upjs, upjFixa, onVoltar }) => {
  const [informantes, setInformantes] = useState<InformantePrazos[] | null>(null);
  const [upjId, setUpjId] = useState(upjFixa?.id ?? '');
  const [termo, setTermo] = useState('');
  const [achados, setAchados] = useState<PessoaPrazos[]>([]);
  const [pessoa, setPessoa] = useState<PessoaPrazos | null>(null);
  const [cats, setCats] = useState<CategoriaPrazo[]>(TODAS);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(null);
  const [encerrar, setEncerrar] = useState<InformantePrazos | null>(null);

  const carregar = useCallback(async () => {
    const r = await listarInformantes();
    if (r) setInformantes(r);
    else setAviso({ erro: true, texto: 'Não foi possível carregar as designações. Tente de novo em instantes.' });
  }, []);
  useEffect(() => void carregar(), [carregar]);

  useEffect(() => {
    if (!upjId || pessoa) return setAchados([]);
    let ativo = true;
    const t = window.setTimeout(() => {
      void buscarPessoas(upjId, termo).then((r) => {
        if (ativo) setAchados(r ?? []);
      });
    }, 250);
    return () => {
      ativo = false;
      window.clearTimeout(t);
    };
  }, [upjId, termo, pessoa]);

  /** Grava, recarrega a lista e mostra o resultado. */
  const executar = async (acao: Promise<RespostaPrazos>, texto: string): Promise<boolean> => {
    setOcupado(true);
    setAviso(null);
    const r = await acao;
    if (r.sucesso) await carregar();
    setOcupado(false);
    setAviso(r.sucesso ? { erro: false, texto } : { erro: true, texto: r.erro ?? 'Não foi possível salvar.' });
    return r.sucesso;
  };

  const incluir = async () => {
    if (!pessoa || !(await executar(designarInformante(pessoa.usuario_id, upjId, cats), `${pessoa.nome} já pode informar prazos.`))) return;
    setPessoa(null);
    setTermo('');
    setCats(TODAS);
  };

  return (
    <div>
      <TituloTela icone="designacoes" onVoltar={onVoltar}>
        Designações
      </TituloTela>
      {aviso && (
        <div className={`pu2-caixa ${aviso.erro ? 'pu2-caixa-erro' : 'pu2-caixa-sucesso'}`} role={aviso.erro ? 'alert' : 'status'}>
          {aviso.texto}
        </div>
      )}
      <section className="pu2-secao">
        <h3 className="pu2-secao-rotulo">Designar Informante</h3>
        <div className="pu2-bloco pz-designar">
          <div className={`pz-duas${upjFixa ? ' so-uma' : ''}`}>
            {!upjFixa && (
              <label>
                <span className="pu2-rotulo">UPJ</span>
                <select
                  className="pu2-selecao"
                  value={upjId}
                  onChange={(e) => {
                    setUpjId(e.target.value);
                    setPessoa(null);
                  }}
                >
                  <option value="">Selecione…</option>
                  {upjs.map((u) => (
                    <option key={u.id} value={u.id}>
                      {nomeUpj(u)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div>
              <label className="pu2-rotulo" htmlFor="pz-pessoa">
                Pessoa
              </label>
              {pessoa ? (
                <div className="pz-escolhida">
                  <span>
                    <strong>{pessoa.nome}</strong> <small>{pessoa.email}</small>
                  </span>
                  <button type="button" className="pz-botao-leve" onClick={() => setPessoa(null)}>
                    Trocar
                  </button>
                </div>
              ) : (
                <input id="pz-pessoa" className="pu2-entrada" autoComplete="off" disabled={!upjId} placeholder={upjId ? 'Digite o nome ou o e-mail' : 'Escolha a UPJ primeiro'} value={termo} onChange={(e) => setTermo(e.target.value)} />
              )}
            </div>
          </div>
          {!pessoa && upjId && (
            <ul className="pz-achados" aria-label="Pessoas encontradas">
              {achados.map((a) => (
                <li key={a.usuario_id}>
                  <button
                    type="button"
                    onClick={() => {
                      setPessoa(a);
                      // Quem já é Informante aparece com o que já pode informar.
                      setCats(informantes?.find((i) => i.usuario_id === a.usuario_id)?.categorias ?? TODAS);
                    }}
                  >
                    <strong>{a.nome}</strong>
                    <small>{a.email}</small>
                  </button>
                </li>
              ))}
              {achados.length === 0 && (
                <li className="pu2-ajuda">
                  {upjFixa ? 'Ninguém encontrado entre os Analistas da sua UPJ.' : 'Ninguém encontrado entre os Analistas desta UPJ. Para quem ainda não tem perfil, digite ao menos 3 letras.'}
                </li>
              )}
            </ul>
          )}
          <div>
            <span className="pu2-rotulo">O que pode informar</span>
            <Categorias de="nova designação" marcadas={cats} onAlternar={(c) => setCats(alternar(cats, c))} />
          </div>
          <div className="pu2-acoes">
            <button type="button" className="pu2-botao pu2-botao-primario" disabled={ocupado || !pessoa || cats.length === 0} onClick={() => void incluir()}>
              Incluir designação
            </button>
          </div>
        </div>
      </section>
      <section className="pu2-secao">
        <h3 className="pu2-secao-rotulo">Informantes{informantes && ` (${informantes.length})`}</h3>
        {!informantes ? (
          <p className="pu2-carregando">Carregando…</p>
        ) : informantes.length === 0 ? (
          <div className="pu2-vazio">Ninguém designado ainda.</div>
        ) : (
          informantes.map((x) => (
            <div key={x.usuario_id} className="pu2-bloco pz-des">
              <div className="pz-linha-topo">
                <div>
                  <strong>{x.nome}</strong>
                  <div className="pu2-ajuda">{nomeUpj(upjs.find((u) => u.id === x.upj_id))}</div>
                </div>
                <button type="button" className="pz-botao-leve" disabled={ocupado} aria-label={`Encerrar a designação de ${x.nome}`} onClick={() => setEncerrar(x)}>
                  Encerrar
                </button>
              </div>
              <Categorias
                de={x.nome}
                marcadas={x.categorias}
                ocupado={ocupado}
                onAlternar={(c) => {
                  const novas = alternar(x.categorias, c);
                  if (novas.length === 0) setAviso({ erro: true, texto: 'Deixe ao menos uma categoria ou encerre a designação.' });
                  else void executar(designarInformante(x.usuario_id, x.upj_id, novas), `Categorias de ${x.nome} atualizadas.`);
                }}
              />
            </div>
          ))
        )}
      </section>
      {!upjFixa && <p className="pu2-ajuda">Os Curadores Designados são os mesmos Conferentes Designados do Prioridades e Urgências: não é preciso cadastrar de novo.</p>}
      {encerrar && (
        <Dialogo titulo="Encerrar designação" ocupado={ocupado} onFechar={() => setEncerrar(null)}>
          <p>
            <strong>{encerrar.nome}</strong> deixa de informar prazos. O que já foi informado continua no histórico.
          </p>
          <div className="pu2-acoes">
            <button type="button" className="pu2-botao pu2-botao-secundario" disabled={ocupado} onClick={() => setEncerrar(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="pu2-botao pu2-botao-primario"
              disabled={ocupado}
              onClick={() => void executar(encerrarInformante(encerrar.usuario_id), `Designação de ${encerrar.nome} encerrada.`).then(() => setEncerrar(null))}
            >
              Encerrar
            </button>
          </div>
        </Dialogo>
      )}
    </div>
  );
};
