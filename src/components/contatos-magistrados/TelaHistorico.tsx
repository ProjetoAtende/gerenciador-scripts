/** Histórico: quem atendia em um dia e todas as alterações, com o responsável por cada uma. */
import React, { useEffect, useState } from 'react';
import { listarHistorico, type RegistroHistorico } from '../../services/contatosMagistradosService';
import { IconePrazos } from '../prazos-upjs/IconePrazos';
import { TituloTela } from '../prazos-upjs/pecas';
import { atendimento, comTratamento, contatoDoSubstituto, dataBr, nomeVaga, nomeVara, periodo, somarDias, VAGAS, VARAS, type Cadastro, type Vaga } from './contatosRegras';
import { Caixa, Erro, EscolhaVara } from './pecasContatos';

const NoDia: React.FC<{ cadastro: Cadastro; vara: number; vaga: Vaga; dia: string }> = ({ cadastro, vara, vaga, dia }) => {
  const { titular: t, substituicao: s, ativos } = atendimento(cadastro, vara, vaga, dia);
  const pessoas = s ? ativos.map((x) => ({ nome: comTratamento(x), ...contatoDoSubstituto(x, t) })) : t ? [{ nome: comTratamento(t), email: t.email, sala: t.sala }] : [];
  return (
    <div>
      <span className="ct-selo">{nomeVaga(vaga)}</span>
      {pessoas.map((p, i) => (
        <p key={i}>
          <b>{p.nome}</b>
          <br />
          {p.email || 'E-mail não informado'}
          <br />
          {p.sala ? `Sala ${p.sala}` : 'Sala não informada'}
        </p>
      ))}
      {!pessoas.length && <p>{s ? 'Sem substituto informado neste dia.' : 'Sem registro neste dia: é anterior ao cadastro no aplicativo.'}</p>}
      {s && (
        <small>
          {t ? `No lugar de ${comTratamento(t)}, ` : 'Substituição '}
          {periodo(s.inicio, s.fim)}. {s.por && `Incluída por ${s.por}.`}
        </small>
      )}
    </div>
  );
};

export const TelaHistorico: React.FC<{ cadastro: Cadastro; hoje: string; vara: number; onVoltar: () => void }> = ({ cadastro, hoje, vara: varaInicial, onVoltar }) => {
  const [vara, setVara] = useState(varaInicial);
  const [dia, setDia] = useState(hoje);
  const [filtro, setFiltro] = useState(0);
  const [registros, setRegistros] = useState<RegistroHistorico[] | null>(null);
  const [total, setTotal] = useState(0);
  const [buscandoMais, setBuscandoMais] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    setRegistros(null);
    setErro(null);
    void listarHistorico(filtro || null).then((r) => {
      if (!ativo) return;
      setRegistros(r?.registros ?? []);
      setTotal(r?.total ?? 0);
      if (!r) setErro('Não foi possível carregar o Histórico.');
    });
    return () => {
      ativo = false;
    };
  }, [filtro]);
  const mais = async () => {
    const de = filtro;
    setBuscandoMais(true);
    const r = await listarHistorico(de || null, registros?.length ?? 0);
    setBuscandoMais(false);
    if (!r) return setErro('Não foi possível carregar mais registros.');
    setRegistros((x) => {
      const vistos = new Set(x?.map((y) => y.id));
      return [...(x ?? []), ...r.registros.filter((y) => !vistos.has(y.id) && (!de || y.vara === de))];
    });
  };

  return (
    <div className="ct-tela">
      <TituloTela icone="historico" onVoltar={onVoltar}>
        Histórico
      </TituloTela>
      <section className="pu2-secao">
        <h3 className="pu2-secao-rotulo">Quem atendia em determinado dia</h3>
        <div className="pu2-bloco">
          <div className="ct-quem ct-dois">
            <EscolhaVara vara={vara} onMudar={setVara} />
            <Caixa rotulo="Dia">
              <input type="date" className="pu2-entrada" value={dia} max={somarDias(hoje, 365)} onChange={(e) => e.target.value && setDia(e.target.value)} />
            </Caixa>
          </div>
          <div className="ct-naquele">
            {VAGAS.map((g) => (
              <NoDia key={g} cadastro={cadastro} vara={vara} vaga={g} dia={dia} />
            ))}
          </div>
        </div>
      </section>
      <section className="pu2-secao">
        <h3 className="pu2-secao-rotulo">Alterações{registros && ` (${total})`}</h3>
        <div className="pu2-filtro pz-filtro">
          <select className="pu2-selecao" aria-label="Filtrar por Vara" value={filtro} onChange={(e) => setFiltro(Number(e.target.value))}>
            <option value={0}>Todas as Varas</option>
            {VARAS.map((n) => (
              <option key={n} value={n}>
                {nomeVara(n)}
              </option>
            ))}
          </select>
        </div>
        <Erro texto={erro} />
        {!registros ? (
          <p className="pu2-carregando">Carregando…</p>
        ) : (
          <div className="pz-hist ct-hist">
            {registros.map((r) => (
              <article key={r.id}>
                <div className="pz-h-quando">
                  <b>{dataBr(r.dia)}</b>
                  <span>
                    {r.vara}.ª, {nomeVaga(r.vaga)}
                  </span>
                </div>
                <div className="pz-h-oque">
                  <IconePrazos nome={r.tipo.startsWith('Subst') ? 'calendario' : 'lapis'} tamanho={18} />
                  <span>{r.tipo}</span>
                </div>
                <div className="pz-h-valor">
                  <b>{r.agora}</b>
                  {r.antes && <small>Antes: {r.antes}</small>}
                </div>
                <div className="pz-h-quem">{r.por}</div>
              </article>
            ))}
            {!registros.length && !erro && <div className="pu2-vazio">Nenhuma alteração registrada.</div>}
            {registros.length < total && (
              <div className="pz-mais">
                <button type="button" className="pu2-botao pu2-botao-secundario" disabled={buscandoMais} onClick={() => void mais()}>
                  {buscandoMais ? 'Carregando…' : 'Mostrar mais'}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
