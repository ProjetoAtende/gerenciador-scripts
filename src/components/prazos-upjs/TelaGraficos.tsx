/**
 * Gráficos: a evolução dos dias de espera, semana a semana.
 * O Gestor vê todas as UPJs e pode compará-las; o Coordenador recebe do banco só a própria.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { listarSemanas, type SemanasPrazos } from '../../services/prazosUpjsService';
import type { Upj } from '../../types/Prioridades';
import { imprimirGraficos, baixarExcel } from './graficosSaida';
import { GraficoSemanas, type LinhaGrafico } from './GraficoSemanas';
import { faixaCurta, nomeUpj, TituloTela } from './pecas';
import { dataBr, type ItemPrazo } from './prazosRegras';
import {
  indexar,
  ITENS_GRAFICO,
  MINIMO_TENDENCIA,
  nomeItemGrafico,
  notaSemLinha,
  projetar,
  semanasDosPontos,
  sentido,
  serieDe,
  somarDias,
  tendencia,
  ultimoComDias,
  type Indice,
  type PontoSerie,
  type TipoTendencia,
} from './prazosSeries';

const corItem = (id: string) => `var(--gf-${ITENS_GRAFICO.findIndex((i) => i.id === id) + 1})`;
const emDias = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
const maiorValor = (linhas: LinhaGrafico[]) => Math.max(1, ...linhas.flatMap((l) => l.serie.map((p) => p.dias ?? 0)));
const notas = (linhas: LinhaGrafico[]) =>
  linhas.flatMap((l) => {
    const nota = notaSemLinha(l.serie);
    return nota ? [`${l.nome}: ${nota}`] : [];
  });
const PERIODOS: [string, number][] = [
  ['8 semanas', 8],
  ['12 semanas', 12],
  ['6 meses', 26],
];
/** Mais do que isto numa tela só vira emaranhado; "Tudo" continua a um clique. */
const SEMANAS_INICIAIS = 26;

function Alternador<T extends string>({ rotulo, valor, opcoes, onMudar }: { rotulo: string; valor: T; opcoes: [T, string][]; onMudar: (v: T) => void }) {
  return (
    <div className="pu2-est-campo" role="group" aria-label={rotulo}>
      <span>{rotulo}</span>
      <div className="pu2-est-alternador">
        {opcoes.map(([v, texto]) => (
          <button key={v} type="button" aria-pressed={valor === v} className={valor === v ? 'ativo' : ''} onClick={() => onMudar(v)}>
            {texto}
          </button>
        ))}
      </div>
    </div>
  );
}

const Notas: React.FC<{ linhas: LinhaGrafico[] }> = ({ linhas }) => {
  const lista = notas(linhas);
  return lista.length ? <p className="gf-notas">{lista.join(' · ')}</p> : null;
};

const TabelaSemanas: React.FC<{ linhas: LinhaGrafico[]; semanas: string[] }> = ({ linhas, semanas }) => (
  <div className="pu2-est-rolagem" tabIndex={0} role="region" aria-label="Dias de espera por semana">
    <table className="pu2-tabela pu2-est-tabela">
      <thead>
        <tr>
          <th>Semana até</th>
          {linhas.map((l) => (
            <th key={l.id} className="num">
              {l.nome}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {semanas
          .map((s, k) => (
            <tr key={s}>
              <td>{dataBr(s)}</td>
              {linhas.map((l) => (
                <td key={l.id} className="num" title={l.serie[k].texto ?? undefined}>
                  {l.serie[k].dias ?? l.serie[k].texto ?? '–'}
                </td>
              ))}
            </tr>
          ))
          .reverse()}
      </tbody>
    </table>
  </div>
);

const CelulaResumo: React.FC<{ serie: PontoSerie[]; tipo: TipoTendencia }> = ({ serie, tipo }) => {
  const ultimo = ultimoComDias(serie);
  if (!ultimo) return <span className="gf-suave">{serie.filter((p) => p.texto).pop()?.texto ?? 'Sem informe'}</span>;
  const t = tendencia(serie, tipo);
  const s = t ? sentido(t.ritmo) : 'igual';
  const ritmo = t ? Math.abs(t.ritmo).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '';
  return (
    <>
      <b>{emDias(ultimo.dias ?? 0)}</b>
      <small className={`gf-${s}`}>{!t ? 'sem tendência ainda' : s === 'igual' ? '■ estável' : `${s === 'sobe' ? '▲ +' : '▼ −'}${ritmo} por semana`}</small>
    </>
  );
};

const Projecao: React.FC<{ indice: Indice; upjs: Upj[]; semanas: string[]; hoje: string; tipo: TipoTendencia }> = ({ indice, upjs, semanas, hoje, tipo }) => {
  const [upjId, setUpjId] = useState(upjs[0]?.id ?? '');
  const [item, setItem] = useState<ItemPrazo>('cumprimento');
  const [data, setData] = useState(() => somarDias(hoje, 42));
  const upj = upjs.find((u) => u.id === upjId);
  const serie = serieDe(indice, upjId, item, semanas);
  const ultimo = ultimoComDias(serie);
  const t = tendencia(serie, tipo);
  const nome = `${nomeUpj(upj)} · ${nomeItemGrafico(item)}`;

  const resultado = (() => {
    if (!ultimo || !t) {
      return (
        <p>
          Ainda não há dados suficientes para projetar <b>{nome}</b>. A reta precisa de {MINIMO_TENDENCIA.reta} semanas com prazo informado; a curva, de {MINIMO_TENDENCIA.curva}.
        </p>
      );
    }
    if (!data || data <= hoje) return <p>Escolha uma data futura.</p>;
    const p = projetar(t, tipo, ultimo.dias ?? 0, data);
    return (
      <>
        <div>
          <span className="pu2-est-cartao-titulo">{nome}</span>
          <div className="gf-num">
            {p.dias} <small>{p.dias === 1 ? 'dia' : 'dias'} de espera</small>
          </div>
          <span>
            em {dataBr(data)}. No último informe: {emDias(ultimo.dias ?? 0)}.
          </span>
        </div>
        <div>
          <p>
            {p.dias > 0 ? (
              <>
                O item mais antigo da fila seria de cerca de <b>{dataBr(p.maisAntigo)}</b>.
              </>
            ) : (
              <>
                A fila estaria <b>em dia</b> nessa data.
              </>
            )}
          </p>
          {p.emDia && (
            <p>
              Mantido o ritmo, a fila ficaria em dia por volta de <b>{dataBr(p.emDia)}</b>.
            </p>
          )}
          {p.alertas.map((a) => (
            <p key={a} className="gf-atencao">
              Atenção: {a}
            </p>
          ))}
          <p className="gf-suave">
            Conta feita com a {tipo} de tendência sobre {t.semanas} semanas.
          </p>
        </div>
      </>
    );
  })();

  return (
    <section className="pu2-est-secao">
      <h3>Projeção</h3>
      <p className="pu2-ajuda">Estimativa para consulta, com base nas semanas escolhidas acima. Nada é salvo.</p>
      <div className="gf-controles-linha">
        {upjs.length > 1 && (
          <label className="pu2-est-campo">
            <span>UPJ</span>
            <select className="pu2-selecao" value={upjId} onChange={(e) => setUpjId(e.target.value)}>
              {upjs.map((u) => (
                <option key={u.id} value={u.id}>
                  {nomeUpj(u)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="pu2-est-campo">
          <span>Prazo</span>
          <select className="pu2-selecao" value={item} onChange={(e) => setItem(e.target.value as ItemPrazo)}>
            {ITENS_GRAFICO.map((i) => (
              <option key={i.id} value={i.id}>
                {i.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="pu2-est-campo">
          <span>Data futura</span>
          <input className="pu2-entrada" type="date" min={somarDias(hoje, 1)} value={data} onChange={(e) => setData(e.target.value)} />
        </label>
      </div>
      <div className="gf-proj" aria-live="polite">
        {resultado}
      </div>
    </section>
  );
};

const Painel: React.FC<{ dados: SemanasPrazos; upjs: Upj[]; upjFixa: Upj | null; relatorio: React.RefObject<HTMLDivElement | null>; onExcel: (f: () => Promise<void>) => void }> = ({
  dados,
  upjs: todas,
  upjFixa,
  relatorio,
  onExcel,
}) => {
  const upjs = useMemo(() => (upjFixa ? [upjFixa] : todas), [upjFixa, todas]);
  const indice = useMemo(() => indexar(dados.pontos), [dados]);
  const todasSemanas = useMemo(() => semanasDosPontos(dados.pontos, dados.hoje), [dados]);
  const ultima = todasSemanas[todasSemanas.length - 1];

  const [vista, setVista] = useState<'upj' | 'comparar'>('upj');
  const [ampliada, setAmpliada] = useState('');
  const [de, setDe] = useState(() => todasSemanas[Math.max(0, todasSemanas.length - SEMANAS_INICIAIS)]);
  const [ate, setAte] = useState(ultima);
  const [itens, setItens] = useState<ItemPrazo[]>(() => ITENS_GRAFICO.map((i) => i.id));
  const [comparado, setComparado] = useState<ItemPrazo>('cumprimento');
  // Três vagas fixas: tirar uma UPJ do destaque não muda a cor das outras.
  const [destaques, setDestaques] = useState<(string | null)[]>(() => [upjs[0]?.id ?? null, upjs[1]?.id ?? null, null]);
  const [soDestaques, setSoDestaques] = useState(false);
  const [linhaTendencia, setLinhaTendencia] = useState<'nao' | TipoTendencia>('nao');
  const [mesmaEscala, setMesmaEscala] = useState<'nao' | 'sim'>('nao');
  const [tabela, setTabela] = useState(false);

  const semanas = todasSemanas.filter((s) => s >= de && s <= ate);
  const tipo: TipoTendencia = linhaTendencia === 'curva' ? 'curva' : 'reta';
  const comparando = vista === 'comparar' && !upjFixa;
  const unica = comparando ? null : (upjFixa ?? upjs.find((u) => u.id === ampliada) ?? null);
  const visiveis = ITENS_GRAFICO.filter((i) => itens.includes(i.id));

  useEffect(() => {
    onExcel(() => baixarExcel({ indice, upjs: unica ? [unica] : upjs, semanas, hoje: dados.hoje, tipo }));
  });

  const montar = (serie: PontoSerie[], resto: Omit<LinhaGrafico, 'serie' | 'tendencia'>): LinhaGrafico => ({
    ...resto,
    serie,
    tendencia: linhaTendencia === 'nao' || resto.apagada ? null : tendencia(serie, linhaTendencia),
  });
  const linhasDaUpj = (upjId: string) => visiveis.map((i) => montar(serieDe(indice, upjId, i.id, semanas), { id: i.id, nome: i.nome, cor: corItem(i.id) }));
  const linhasComparadas = upjs
    .map((u) => {
      const vaga = destaques.indexOf(u.id);
      return montar(serieDe(indice, u.id, comparado, semanas), { id: u.id, nome: nomeUpj(u), cor: `var(--gf-${vaga + 1})`, apagada: vaga < 0 });
    })
    .filter((l) => !soDestaques || !l.apagada);
  const maximoGeral = mesmaEscala === 'sim' ? Math.max(...upjs.map((u) => maiorValor(linhasDaUpj(u.id)))) : 0;

  const alternarItem = (id: ItemPrazo) => setItens((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const alternarDestaque = (id: string) =>
    setDestaques((l) => {
      if (l.includes(id)) return l.map((x) => (x === id ? null : x));
      const vaga = l.indexOf(null);
      return vaga < 0 ? l : l.map((x, i) => (i === vaga ? id : x));
    });
  const usarPeriodo = (quantas: number) => {
    setDe(todasSemanas[Math.max(0, todasSemanas.length - quantas)]);
    setAte(ultima);
  };

  const seletorSemana = (rotulo: string, valor: string, mudar: (s: string) => void) => (
    <label className="pu2-est-campo">
      <span>{rotulo}</span>
      <select className="pu2-selecao" value={valor} onChange={(e) => mudar(e.target.value)}>
        {todasSemanas.map((s) => (
          <option key={s} value={s}>
            {dataBr(s)}
          </option>
        ))}
      </select>
    </label>
  );
  const botaoTabela = (
    <button type="button" className="pu2-est-mini" onClick={() => setTabela((t) => !t)}>
      {tabela ? 'Ver em gráfico' : 'Ver em tabela'}
    </button>
  );
  const cartaoUnico = (titulo: React.ReactNode, nome: string, linhas: LinhaGrafico[], botoes: React.ReactNode) => (
    <section className="pu2-est-secao gf-cartao">
      <div className="pu2-est-secao-topo">
        <div>
          <h3>{titulo}</h3>
          <p className="pu2-ajuda">Dias de espera, por semana</p>
        </div>
        <div className="gf-botoes">{botoes}</div>
      </div>
      {tabela ? <TabelaSemanas linhas={linhas} semanas={semanas} /> : <GraficoSemanas titulo={nome} linhas={linhas} semanas={semanas} maximo={maiorValor(linhas)} altura={430} rotulos />}
      <Notas linhas={linhas} />
    </section>
  );

  const graficos = (() => {
    if (comparando) return cartaoUnico(nomeItemGrafico(comparado), nomeItemGrafico(comparado), linhasComparadas, botaoTabela);
    if (!visiveis.length) return <div className="pu2-bloco">Escolha pelo menos um prazo para ver os gráficos.</div>;
    if (unica) {
      return cartaoUnico(
        <>
          {nomeUpj(unica)} <small>{faixaCurta(unica)} Varas Cíveis</small>
        </>,
        nomeUpj(unica),
        linhasDaUpj(unica.id),
        <>
          {!upjFixa && (
            <button type="button" className="pu2-est-mini" onClick={() => setAmpliada('')}>
              Ver todas as UPJs
            </button>
          )}
          {botaoTabela}
        </>,
      );
    }
    return (
      <div className="gf-grade3">
        {upjs.map((u) => {
          const linhas = linhasDaUpj(u.id);
          return (
            <section key={u.id} className="pu2-est-secao gf-cartao">
              <div className="pu2-est-secao-topo">
                <h3>
                  {nomeUpj(u)} <small>{faixaCurta(u)}</small>
                </h3>
                <button type="button" className="pu2-est-mini" aria-label={`Ampliar a ${nomeUpj(u)}`} onClick={() => setAmpliada(u.id)}>
                  Ampliar
                </button>
              </div>
              <GraficoSemanas titulo={nomeUpj(u)} linhas={linhas} semanas={semanas} maximo={maximoGeral || maiorValor(linhas)} altura={215} />
              <Notas linhas={linhas} />
            </section>
          );
        })}
      </div>
    );
  })();

  const doResumo = comparando ? ITENS_GRAFICO.filter((i) => i.id === comparado) : visiveis;
  const legenda: { id: string; nome: string; cor: string }[] = comparando ? linhasComparadas.map((l) => ({ ...l, cor: l.apagada ? 'var(--gf-apagada)' : l.cor })) : visiveis.map((i) => ({ ...i, cor: corItem(i.id) }));

  return (
    <>
      {!upjFixa && (
        <div className="pu2-est-abas" role="tablist" aria-label="Visualização">
          <div className="pu2-est-abas-grupo">
            <span className="pu2-est-abas-rotulo">Ver</span>
            {(
              [
                ['upj', 'Por UPJ'],
                ['comparar', 'Comparar UPJs'],
              ] as const
            ).map(([v, texto]) => (
              <button key={v} type="button" role="tab" aria-selected={vista === v} className={`pu2-est-aba${vista === v ? ' ativa' : ''}`} onClick={() => setVista(v)}>
                {texto}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="pu2-bloco gf-filtros">
        <div className="gf-controles-linha">
          {!upjFixa && !comparando && (
            <label className="pu2-est-campo">
              <span>UPJ</span>
              <select className="pu2-selecao" value={ampliada} onChange={(e) => setAmpliada(e.target.value)}>
                <option value="">Todas as UPJs</option>
                {upjs.map((u) => (
                  <option key={u.id} value={u.id}>
                    {nomeUpj(u)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {comparando && (
            <label className="pu2-est-campo">
              <span>Prazo comparado</span>
              <select className="pu2-selecao" value={comparado} onChange={(e) => setComparado(e.target.value as ItemPrazo)}>
                {ITENS_GRAFICO.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          {seletorSemana('Primeira semana', de, (s) => {
            setDe(s);
            if (s > ate) setAte(s);
          })}
          {seletorSemana('Última semana', ate, (s) => {
            setAte(s);
            if (s < de) setDe(s);
          })}
          <div className="pu2-est-atalhos" role="group" aria-label="Atalhos de período">
            {[...PERIODOS.filter(([, n]) => n < todasSemanas.length), ['Tudo', todasSemanas.length] as [string, number]].map(([texto, n]) => (
              <button key={texto} type="button" className={`pu2-est-mini${semanas.length === n && ate === ultima ? ' ativo' : ''}`} onClick={() => usarPeriodo(n)}>
                {texto}
              </button>
            ))}
          </div>
          <Alternador
            rotulo="Linha de tendência"
            valor={linhaTendencia}
            onMudar={setLinhaTendencia}
            opcoes={[
              ['nao', 'Não'],
              ['reta', 'Reta'],
              ['curva', 'Curva'],
            ]}
          />
          {!comparando && !unica && (
            <Alternador
              rotulo="Escala"
              valor={mesmaEscala}
              onMudar={setMesmaEscala}
              opcoes={[
                ['nao', 'De cada UPJ'],
                ['sim', 'Igual para todas'],
              ]}
            />
          )}
        </div>
        {comparando ? (
          <>
            <div className="gf-chips" role="group" aria-label="UPJs em destaque">
              {upjs.map((u) => {
                const vaga = destaques.indexOf(u.id);
                const ultimo = ultimoComDias(serieDe(indice, u.id, comparado, semanas));
                return (
                  <button key={u.id} type="button" aria-pressed={vaga >= 0} disabled={vaga < 0 && !destaques.includes(null)} onClick={() => alternarDestaque(u.id)}>
                    <i style={{ background: vaga >= 0 ? `var(--gf-${vaga + 1})` : 'var(--gf-apagada)' }} />
                    {nomeUpj(u)}
                    <small>{ultimo ? emDias(ultimo.dias ?? 0) : 'sem linha'}</small>
                  </button>
                );
              })}
              <label className="gf-so">
                <input type="checkbox" checked={soDestaques} onChange={(e) => setSoDestaques(e.target.checked)} />
                Só as destacadas
              </label>
            </div>
            <p className="pu2-ajuda">Clique para destacar até três UPJs. As outras ficam em cinza, para servir de referência.</p>
          </>
        ) : (
          <div className="gf-chips" role="group" aria-label="Prazos exibidos">
            {ITENS_GRAFICO.map((i) => (
              <button key={i.id} type="button" className="gf-chip-item" aria-pressed={itens.includes(i.id)} onClick={() => alternarItem(i.id)}>
                <i style={{ background: corItem(i.id) }} />
                {i.nome}
              </button>
            ))}
            <button type="button" className="gf-todos" onClick={() => setItens(itens.length === ITENS_GRAFICO.length ? ['cumprimento'] : ITENS_GRAFICO.map((i) => i.id))}>
              {itens.length === ITENS_GRAFICO.length ? 'Só o Cumprimento Geral' : 'Mostrar todos'}
            </button>
          </div>
        )}
      </div>
      {todasSemanas.length < MINIMO_TENDENCIA.reta && (
        <div className="pu2-caixa pu2-caixa-aviso">Os prazos começaram a ser informados há pouco. As linhas de tendência aparecem a partir da {MINIMO_TENDENCIA.reta}.ª semana.</div>
      )}

      <div ref={relatorio} className="gf-relatorio">
        <div className="gf-folha">
          <div className="gf-imp-cab">
            <strong>Prazos das UPJs · TJSP Atende — Gráficos</strong>
            <span>
              {comparando ? 'Comparação entre UPJs' : unica ? nomeUpj(unica) : 'Todas as UPJs'} · semanas até {dataBr(semanas[0])} a {dataBr(semanas[semanas.length - 1])} · emitido em {dataBr(dados.hoje)}
            </span>
            <div>
              {legenda.map((l) => (
                <span key={l.id}>
                  <i style={{ background: l.cor }} />
                  {l.nome}
                </span>
              ))}
            </div>
          </div>
          {graficos}
          <p className="gf-ler">
            Cada ponto é o último prazo informado na semana, em dias de espera, contados até o dia do informe. As semanas terminam na sexta-feira. Linha subindo: espera aumentando. Trecho pontilhado: semana sem informe.
            {linhaTendencia !== 'nao' && ' Faixa larga e clara: linha de tendência.'}
          </p>
        </div>
        {doResumo.length > 0 && (
          <section className="pu2-est-secao gf-folha gf-secao-resumo">
            <h3>Resumo das tendências</h3>
            <p className="pu2-ajuda">Último valor do período e variação média por semana{tipo === 'curva' ? ' (na curva, a variação mais recente)' : ''}.</p>
            <div className="pu2-est-rolagem-h" tabIndex={0} role="region" aria-label="Resumo das tendências">
              <table className="pu2-tabela pu2-est-tabela gf-resumo">
                <thead>
                  <tr>
                    <th>UPJ</th>
                    {doResumo.map((i) => (
                      <th key={i.id}>{i.nome}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(unica ? [unica] : upjs).map((u) => (
                    <tr key={u.id}>
                      <th scope="row">{nomeUpj(u)}</th>
                      {doResumo.map((i) => (
                        <td key={i.id}>
                          <CelulaResumo serie={serieDe(indice, u.id, i.id, semanas)} tipo={tipo} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
      <Projecao indice={indice} upjs={upjs} semanas={semanas} hoje={dados.hoje} tipo={tipo} />
    </>
  );
};

export const TelaGraficos: React.FC<{ upjs: Upj[]; upjFixa: Upj | null; onVoltar: () => void }> = ({ upjs, upjFixa, onVoltar }) => {
  const [dados, setDados] = useState<SemanasPrazos | null | undefined>(undefined);
  const [aviso, setAviso] = useState<string | null>(null);
  const relatorio = useRef<HTMLDivElement>(null);
  const excel = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    let ativo = true;
    void listarSemanas().then((r) => ativo && setDados(r));
    return () => {
      ativo = false;
    };
  }, []);

  const pronto = Boolean(dados?.pontos.length);
  const imprimir = () => {
    if (relatorio.current) setAviso(imprimirGraficos(relatorio.current) ? null : 'O navegador bloqueou a janela de impressão. Permita janelas pop-up para este site e tente de novo.');
  };
  const planilha = () => {
    setAviso(null);
    excel.current?.().catch((e) => {
      console.error('[prazosUpjs] excel:', e);
      setAviso('Não foi possível gerar a planilha. Atualize a tela e tente de novo.');
    });
  };

  return (
    <div>
      <TituloTela
        icone="estatisticas"
        onVoltar={onVoltar}
        acoes={
          <>
            <button type="button" className="pu2-botao pu2-botao-secundario" disabled={!pronto} onClick={imprimir}>
              Imprimir / PDF
            </button>
            <button type="button" className="pu2-botao pu2-botao-secundario" disabled={!pronto} onClick={planilha}>
              Excel
            </button>
          </>
        }
      >
        Gráficos{upjFixa ? ` · ${nomeUpj(upjFixa)}` : ''}
      </TituloTela>
      {aviso && (
        <div className="pu2-caixa pu2-caixa-erro" role="alert">
          {aviso}
        </div>
      )}
      {dados === undefined && <p className="pu2-carregando">Carregando…</p>}
      {dados === null && (
        <div className="pu2-caixa pu2-caixa-erro" role="alert">
          Não foi possível carregar os gráficos. Clique em Atualizar, no alto da tela.
        </div>
      )}
      {dados && !pronto && <div className="pu2-bloco">Ainda não há prazos informados. Os gráficos começam na primeira semana com informe.</div>}
      {dados && pronto && <Painel dados={dados} upjs={upjs} upjFixa={upjFixa} relatorio={relatorio} onExcel={(f) => (excel.current = f)} />}
    </div>
  );
};
