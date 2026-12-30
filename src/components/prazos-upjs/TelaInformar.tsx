/** Informar Prazo: a pessoa preenche só o que mudou e confere antes de enviar. */
import React, { useEffect, useMemo, useState } from 'react';
import { informarPrazos, type ItemInformado, type QuadroPrazos } from '../../services/prazosUpjsService';
import type { Upj } from '../../types/Prioridades';
import { ICONE_CATEGORIA_PRAZO, IconePrazos } from './IconePrazos';
import { CampoPrazo, Dialogo, faixaCurta, GradeUpj, nomeUpj, TituloTela } from './pecas';
import { CATEGORIAS, dataBr, dataRef, itemPorId, ITENS, maisAntigo, nomeCategoria, PLATAFORMAS, pronto, textoPrazo, type CategoriaPrazo, type ItemPrazo, type LinhaPrazo, type LinhaRascunho } from './prazosRegras';
import { lerRascunhoPrazos, limparRascunhoPrazos, salvarRascunhoPrazos, type CampoRascunho, type RascunhoPrazos } from './prazosSessao';
import { notaDe, prazoDe } from './TelaUpj';

const VAZIO: CampoRascunho = { prazo: null, linhas: null };
const MAXIMO_LINHAS = 20;

interface Props {
  usuarioId: string;
  quadro: QuadroPrazos;
  upjs: Upj[];
  upj: Upj | null;
  /** UPJ da própria pessoa: não há o que escolher. */
  fixa: boolean;
  categorias: CategoriaPrazo[];
  onUpj: (id: string) => void;
  onEnviado: (mensagem: string) => void;
  onVoltar: () => void;
}

export const TelaInformar: React.FC<Props> = (props) => (
  <div className="pz-informar">
    <TituloTela icone="nova" onVoltar={props.onVoltar}>
      Informar Prazo
    </TituloTela>
    {props.fixa && props.upj ? (
      <p className="pu2-subtitulo">
        {nomeUpj(props.upj)} ({faixaCurta(props.upj)} Varas Cíveis). Preencha só o que mudou: o restante continua como está.
      </p>
    ) : (
      <section className="pu2-secao">
        <h3 className="pu2-secao-rotulo">UPJ</h3>
        <GradeUpj upjs={props.upjs} escolhida={props.upj?.id ?? null} onEscolher={props.onUpj} grande />
      </section>
    )}
    {/* A chave zera o formulário ao trocar de UPJ: nada passa de uma para outra. */}
    {props.upj && <Formulario key={props.upj.id} {...props} upj={props.upj} />}
  </div>
);

const Formulario: React.FC<Props & { upj: Upj }> = ({ usuarioId, quadro, upj, categorias, onEnviado }) => {
  const { hoje } = quadro;
  const guardado = useMemo(() => lerRascunhoPrazos(usuarioId, upj.id), [usuarioId, upj.id]);
  const [dados, setDados] = useState<RascunhoPrazos>(guardado ?? { campos: {}, notas: {} });
  const [recuperado, setRecuperado] = useState(Boolean(guardado));
  const [conferindo, setConferindo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const temAlgo = Object.values(dados.campos).some((c) => c.prazo || c.linhas) || Object.keys(dados.notas).length > 0;
  useEffect(() => {
    if (temAlgo) salvarRascunhoPrazos(usuarioId, upj.id, dados);
    else if (lerRascunhoPrazos(usuarioId, upj.id)) limparRascunhoPrazos();
  }, [temAlgo, dados, usuarioId, upj.id]);

  const campo = (id: ItemPrazo) => dados.campos[id] ?? VAZIO;
  const mudar = (id: ItemPrazo, novo: CampoRascunho) => setDados((d) => ({ ...d, campos: { ...d.campos, [id]: novo } }));
  const mudarNota = (cat: CategoriaPrazo, texto: string) => setDados((d) => ({ ...d, notas: { ...d.notas, [cat]: texto } }));
  const nota = (cat: CategoriaPrazo) => dados.notas[cat] ?? notaDe(quadro, upj.id, cat);

  const itens = ITENS.filter((i) => categorias.includes(i.cat));
  const linhasProntas = (ls: LinhaRascunho[]): ls is LinhaPrazo[] => ls.length > 0 && ls.every((l) => pronto(l.prazo, hoje));
  const prontos = itens.flatMap((i): ItemInformado[] => {
    const { prazo, linhas } = campo(i.id);
    if (linhas) return linhasProntas(linhas) ? [{ item: i.id, linhas }] : [];
    return pronto(prazo, hoje) ? [{ item: i.id, prazo }] : [];
  });
  const pendentes = itens.filter((i) => (campo(i.id).prazo || campo(i.id).linhas) && !prontos.some((p) => p.item === i.id));
  const notasMudadas = (Object.entries(dados.notas) as [CategoriaPrazo, string][]).filter(([cat, t]) => categorias.includes(cat) && t.trim() !== notaDe(quadro, upj.id, cat));

  const enviar = async () => {
    setEnviando(true);
    setErro(null);
    const r = await informarPrazos(upj.id, prontos, Object.fromEntries(notasMudadas));
    setEnviando(false);
    if (!r.sucesso) return setErro(r.erro ?? 'Não foi possível enviar.');
    limparRascunhoPrazos();
    const n = prontos.length;
    onEnviado(n ? `${n} ${n === 1 ? 'prazo atualizado' : 'prazos atualizados'} na ${nomeUpj(upj)}.` : `Observações da ${nomeUpj(upj)} atualizadas.`);
  };

  return (
    <>
      {recuperado && (
        <div className="pu2-caixa pu2-caixa-aviso pz-recuperado" role="status">
          <span>Recuperamos o que você tinha preenchido e ainda não enviou.</span>
          <button
            type="button"
            className="pz-botao-leve"
            onClick={() => {
              setDados({ campos: {}, notas: {} });
              setRecuperado(false);
            }}
          >
            Limpar tudo
          </button>
        </div>
      )}
      {CATEGORIAS.filter((c) => categorias.includes(c.id)).map((c) => (
        <section key={c.id} className="pu2-secao">
          <h3 className="pu2-secao-rotulo pz-cat">
            <IconePrazos nome={ICONE_CATEGORIA_PRAZO[c.id]} tamanho={20} />
            {c.nome}
            <small>{c.ajuda}</small>
          </h3>
          <div className="pu2-bloco pz-bloco">
            {ITENS.filter((i) => i.cat === c.id).map((i) => {
              const atual = prazoDe(quadro, upj.id, i.id);
              const { prazo, linhas } = campo(i.id);
              const mudarLinha = (k: number, parte: Partial<LinhaRascunho>) => mudar(i.id, { prazo: null, linhas: (linhas ?? []).map((l, j) => (j === k ? { ...l, ...parte } : l)) });
              const nova = (plat: string): LinhaRascunho => ({ plat, tipo: '', prazo: null });
              return (
                <div key={i.id} className="pz-linha">
                  <div className="pz-linha-topo">
                    <div>
                      <strong>{i.nome}</strong>
                      <div className="pu2-ajuda">
                        {atual ? (
                          <>
                            Último: <b>{textoPrazo(atual.prazo)}</b>, informado em {dataBr(atual.dia)}
                          </>
                        ) : (
                          'Ainda não informado'
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="pz-botao-leve"
                      aria-expanded={Boolean(linhas)}
                      onClick={() => mudar(i.id, linhas ? VAZIO : { prazo: null, linhas: atual?.linhas ? atual.linhas.map((l) => ({ ...l })) : [nova('SAJ'), nova('Eproc')] })}
                    >
                      {linhas ? 'Voltar a um prazo só' : 'Detalhar'}
                    </button>
                  </div>
                  {!linhas ? (
                    <CampoPrazo rotulo={i.nome} valor={prazo} informadoEm={hoje} ultimo={atual && !atual.linhas ? atual.prazo : undefined} onMudar={(p) => mudar(i.id, { prazo: p, linhas: null })} />
                  ) : (
                    <div className="pz-linhas">
                      {linhas.map((l, k) => (
                        <div key={k} className="pz-desdobra">
                          <div className="pz-quem">
                            <select className="pu2-selecao" aria-label={`Plataforma, linha ${k + 1}`} value={l.plat} onChange={(e) => mudarLinha(k, { plat: e.target.value })}>
                              {PLATAFORMAS.map((p) => (
                                <option key={p}>{p}</option>
                              ))}
                            </select>
                            <input className="pu2-entrada" list={c.tipos.length ? `pz-tipos-${c.id}` : undefined} maxLength={40} aria-label={`Tipo, linha ${k + 1} (opcional)`} placeholder="Tipo (opcional)" value={l.tipo} onChange={(e) => mudarLinha(k, { tipo: e.target.value })} />
                            <button type="button" aria-label={`Remover a linha ${k + 1}`} title="Remover" onClick={() => mudar(i.id, { prazo: null, linhas: linhas.length > 1 ? linhas.filter((_, j) => j !== k) : null })}>
                              ×
                            </button>
                          </div>
                          <CampoPrazo menor rotulo={`${i.nome}, linha ${k + 1}`} valor={l.prazo} informadoEm={hoje} onMudar={(p) => mudarLinha(k, { prazo: p })} />
                        </div>
                      ))}
                      <div className="pz-linhas-pe">
                        {linhas.length < MAXIMO_LINHAS && (
                          <button type="button" className="pz-botao-leve" onClick={() => mudar(i.id, { prazo: null, linhas: [...linhas, nova('Eproc')] })}>
                            + Acrescentar linha
                          </button>
                        )}
                        {linhasProntas(linhas) && (
                          <span>
                            No quadro e na impressão: <b>{textoPrazo(maisAntigo(linhas, hoje))}</b> (o mais antigo)
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {c.tipos.length > 0 && (
              <datalist id={`pz-tipos-${c.id}`}>
                {c.tipos.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            )}
            <label className="pz-observa">
              Observação <span>(opcional)</span>
              <input className="pu2-entrada" maxLength={200} aria-label={`Observação: ${c.nome}`} value={nota(c.id)} onChange={(e) => mudarNota(c.id, e.target.value)} />
            </label>
          </div>
        </section>
      ))}
      {categorias.includes('obs') && (
        <section className="pu2-secao">
          <h3 className="pu2-secao-rotulo pz-cat">
            <IconePrazos nome="notas" tamanho={20} />
            Observações Gerais
            <small>Opcional. Aparece para os Atendentes.</small>
          </h3>
          <textarea className="pu2-area" rows={3} maxLength={500} aria-label="Observações Gerais" value={nota('obs')} onChange={(e) => mudarNota('obs', e.target.value)} />
        </section>
      )}
      <div className="pz-pe">
        <span>
          {prontos.length} de {itens.length} {itens.length === 1 ? 'prazo preenchido' : 'prazos preenchidos'}
          {pendentes.length > 0 && (
            <em>
              {' '}
              · {pendentes.length} {pendentes.length === 1 ? 'incompleto' : 'incompletos'}
            </em>
          )}
        </span>
        <button type="button" className="pu2-botao pu2-botao-primario" disabled={pendentes.length > 0 || (!prontos.length && !notasMudadas.length)} onClick={() => setConferindo(true)}>
          Conferir e enviar
        </button>
      </div>

      {conferindo && (
        <Dialogo titulo={`Conferir os prazos da ${nomeUpj(upj)}`} largo ocupado={enviando} onFechar={() => setConferindo(false)}>
          {prontos.length > 0 && (
            <div className="pu2-tabela-moldura">
              <table className="pu2-tabela">
                <thead>
                  <tr>
                    <th>Prazo</th>
                    <th>Antes</th>
                    <th>Agora</th>
                  </tr>
                </thead>
                <tbody>
                  {prontos.map((x) => {
                    const antes = prazoDe(quadro, upj.id, x.item);
                    const agora = 'linhas' in x ? maisAntigo(x.linhas, hoje) : x.prazo;
                    const ref = dataRef(agora, hoje);
                    return (
                      <tr key={x.item}>
                        <td>{itemPorId(x.item)?.nome}</td>
                        <td>{antes ? textoPrazo(antes.prazo) : '—'}</td>
                        <td>
                          <b>{textoPrazo(agora)}</b>
                          {'linhas' in x && (
                            <div className="pu2-ajuda">
                              {x.linhas.length} {x.linhas.length === 1 ? 'linha detalhada' : 'linhas detalhadas'}
                            </div>
                          )}
                          {antes?.data_ref && ref && ref < antes.data_ref && <div className="pz-atencao">Mais antigo que o anterior. Está certo?</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {notasMudadas.length > 0 && <p className="pu2-ajuda">Observações alteradas: {notasMudadas.map(([cat]) => nomeCategoria(cat)).join(', ')}.</p>}
          {erro && (
            <div className="pu2-caixa pu2-caixa-erro" role="alert">
              {erro}
            </div>
          )}
          <div className="pu2-acoes">
            <button type="button" className="pu2-botao pu2-botao-secundario" disabled={enviando} onClick={() => setConferindo(false)}>
              Voltar e corrigir
            </button>
            <button type="button" className="pu2-botao pu2-botao-primario" disabled={enviando} onClick={() => void enviar()}>
              {enviando ? 'Enviando…' : 'Enviar'}
            </button>
          </div>
        </Dialogo>
      )}
    </>
  );
};
