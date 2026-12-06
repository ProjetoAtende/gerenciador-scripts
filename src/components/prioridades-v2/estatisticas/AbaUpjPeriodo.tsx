/** Aba "UPJs · Período": o que chegou às UPJs, o que elas decidiram, rankings por UPJ e Vara e tempos. */
import React, { useMemo, useState } from 'react';
import type { AnotacaoEstatistica, DadosPeriodo } from '../../../services/prioridadesEstatisticasService';
import { CartaoMetrica, GraficoRanking, PainelDetalhe, Secao, TabelaFatos, TabelaRanking } from './componentes';
import {
  CHAVE_VARA_A_CONFIRMAR,
  formatarDuracao,
  formatarNumero,
  formatarPercentual,
  itensDoTipo,
  type ItemFato,
  type LinhaRanking,
  percentual,
  porCategoria,
  porTipo,
  porVara,
  resumoTempo,
  tempoPorUpj,
} from './estatisticasCalculo';

type Metrica = 'encaminhada' | 'resolvida' | 'retornada' | 'rejeitada' | 'urgentissima' | 'reiterada';
type MetricaRanking = 'encaminhada' | 'resolvida' | 'retornada' | 'rejeitada';

const METRICAS: { chave: Metrica; titulo: string; plural: string; data: string }[] = [
  { chave: 'encaminhada', titulo: 'Encaminhadas', plural: 'Anotações encaminhadas às UPJs', data: 'Encaminhada em' },
  { chave: 'resolvida', titulo: 'Resolvidas', plural: 'Anotações resolvidas', data: 'Resolvida em' },
  { chave: 'retornada', titulo: 'Retornadas', plural: 'Anotações retornadas', data: 'Retornada em' },
  { chave: 'rejeitada', titulo: 'Rejeitadas', plural: 'Anotações rejeitadas', data: 'Rejeitada em' },
  { chave: 'urgentissima', titulo: 'Urgentíssimas', plural: 'Urgentíssimas encaminhadas', data: 'Encaminhada em' },
  { chave: 'reiterada', titulo: 'Reiteradas', plural: 'Reiteradas encaminhadas', data: 'Encaminhada em' },
];
const METRICAS_RANKING = METRICAS.slice(0, 4) as { chave: MetricaRanking; titulo: string; plural: string; data: string }[];

type VisaoUpj = 'lista' | 'categoria' | 'tipo';
const VISOES_UPJ: { chave: VisaoUpj; rotulo: string }[] = [
  { chave: 'lista', rotulo: 'Listar todas' },
  { chave: 'categoria', rotulo: 'Por categoria' },
  { chave: 'tipo', rotulo: 'Por tipo' },
];

export interface UpjEstatistica {
  id: string;
  rotulo: string;
  faixa: string | null;
  varas: number[];
}

interface Props {
  dados: DadosPeriodo;
  porId: Map<number, AnotacaoEstatistica>;
  upjs: UpjEstatistica[];
  rotuloUpj: (id: string | null) => string;
  rotuloTipo: (codigo: string) => string;
}

export const AbaUpjPeriodo: React.FC<Props> = ({ dados, porId, upjs, rotuloUpj, rotuloTipo }) => {
  const [detalhe, setDetalhe] = useState<{ metrica: Metrica; visao: VisaoUpj } | null>(null);
  const [rankingPor, setRankingPor] = useState<'upj' | 'vara'>('upj');
  const [ordenarPor, setOrdenarPor] = useState<MetricaRanking>('encaminhada');
  const [varasDe, setVarasDe] = useState<{ upjId: string; metrica: MetricaRanking } | null>(null);
  const [listaTempos, setListaTempos] = useState(false);

  const itens = useMemo(() => {
    const encaminhadas = itensDoTipo(dados.eventos, porId, 'encaminhada');
    return {
      encaminhada: encaminhadas,
      resolvida: itensDoTipo(dados.eventos, porId, 'resolvida'),
      retornada: itensDoTipo(dados.eventos, porId, 'retornada'),
      rejeitada: itensDoTipo(dados.eventos, porId, 'rejeitada'),
      urgentissima: encaminhadas.filter((i) => i.anotacao.urgentissima),
      reiterada: encaminhadas.filter((i) => i.anotacao.reiterada),
    } as Record<Metrica, ItemFato[]>;
  }, [dados, porId]);
  const diretas = useMemo(() => {
    const ids = new Set(itensDoTipo(dados.eventos, porId, 'criada', (i) => i.fato.detalhe === 'direta').map((i) => i.anotacao.id));
    return itens.encaminhada.filter((i) => ids.has(i.anotacao.id)).length;
  }, [dados, porId, itens]);
  const base = itens.encaminhada.length;

  // Ranking: uma linha por UPJ (ou por Vara) com as quatro contagens.
  const tabelaUpj = useMemo(() => {
    const linhas = upjs.map((u) => ({ chave: u.id, rotulo: u.rotulo, complemento: u.faixa ?? undefined, valores: {} as Record<MetricaRanking, number> }));
    const extra = { chave: 'sem-upj', rotulo: 'UPJ não definida', complemento: undefined as string | undefined, valores: {} as Record<MetricaRanking, number> };
    for (const m of METRICAS_RANKING) {
      for (const l of [...linhas, extra]) l.valores[m.chave] = 0;
      for (const i of itens[m.chave]) {
        const alvo = linhas.find((l) => l.chave === i.anotacao.upj_id) ?? extra;
        alvo.valores[m.chave] += 1;
      }
    }
    const todas = Object.values(extra.valores).some((n) => n > 0) ? [...linhas, extra] : linhas;
    return todas.sort((a, b) => b.valores[ordenarPor] - a.valores[ordenarPor] || a.rotulo.localeCompare(b.rotulo, 'pt-BR', { numeric: true }));
  }, [upjs, itens, ordenarPor]);

  const tabelaVara = useMemo(() => {
    const mapa = new Map<string, { chave: string; rotulo: string; complemento?: string; valores: Record<MetricaRanking, number> }>();
    for (const u of upjs) {
      for (const v of u.varas) {
        mapa.set(String(v), { chave: String(v), rotulo: `${v}.ª Vara Cível`, complemento: u.rotulo, valores: { encaminhada: 0, resolvida: 0, retornada: 0, rejeitada: 0 } });
      }
    }
    for (const m of METRICAS_RANKING) {
      for (const i of itens[m.chave]) {
        const a = i.anotacao;
        const chave = a.vara == null ? `${CHAVE_VARA_A_CONFIRMAR}:${a.upj_id}` : String(a.vara);
        const linha = mapa.get(chave) ?? {
          chave,
          rotulo: a.vara == null ? 'Vara a confirmar' : `${a.vara}.ª Vara Cível`,
          complemento: rotuloUpj(a.upj_id),
          valores: { encaminhada: 0, resolvida: 0, retornada: 0, rejeitada: 0 },
        };
        linha.valores[m.chave] += 1;
        mapa.set(chave, linha);
      }
    }
    return [...mapa.values()].sort((a, b) => b.valores[ordenarPor] - a.valores[ordenarPor] || Number(a.chave) - Number(b.chave));
  }, [upjs, itens, ordenarPor, rotuloUpj]);

  const linhasGrafico: LinhaRanking[] = (rankingPor === 'upj' ? tabelaUpj : tabelaVara).map((l) => ({
    chave: l.chave,
    rotulo: rankingPor === 'upj' ? l.rotulo : `${l.rotulo} (${l.complemento ?? ''})`,
    n: l.valores[ordenarPor],
  }));

  const respostas = useMemo(() => itensDoTipo(dados.eventos, porId, 'resposta_upj'), [dados, porId]);
  const tempos = useMemo(() => tempoPorUpj(respostas, upjs.map((u) => ({ id: u.id, rotulo: u.rotulo }))), [respostas, upjs]);
  const tempoGeral = useMemo(() => resumoTempo(respostas.map((i) => i.fato.horas)), [respostas]);
  const leituraGeral = useMemo(() => resumoTempo(respostas.map((i) => i.fato.horas_leitura)), [respostas]);
  const respostasOrdenadas = useMemo(() => [...respostas].sort((a, b) => (b.fato.horas ?? 0) - (a.fato.horas ?? 0)), [respostas]);

  const m = detalhe ? METRICAS.find((x) => x.chave === detalhe.metrica)! : null;
  const upjVaras = varasDe ? upjs.find((u) => u.id === varasDe.upjId) : null;
  const metricaVaras = varasDe ? METRICAS_RANKING.find((x) => x.chave === varasDe.metrica)! : null;

  return (
    <div>
      <div className="pu2-est-cartoes pu2-est-cartoes-6">
        {METRICAS.map((x) => (
          <CartaoMetrica
            key={x.chave}
            titulo={x.titulo}
            valor={itens[x.chave].length}
            nota={
              x.chave === 'encaminhada'
                ? diretas > 0
                  ? `inclui ${formatarNumero(diretas)} direta(s) do Gestor`
                  : 'base dos percentuais'
                : `${formatarPercentual(percentual(itens[x.chave].length, base))} das encaminhadas`
            }
            botoes={VISOES_UPJ.map((v) => ({
              rotulo: v.rotulo,
              ativo: detalhe?.metrica === x.chave && detalhe.visao === v.chave,
              onClick: () =>
                setDetalhe((d) => (d && d.metrica === x.chave && d.visao === v.chave ? null : { metrica: x.chave, visao: v.chave })),
            }))}
          />
        ))}
      </div>
      <p className="pu2-ajuda">
        Cada número conta o que aconteceu no período. Uma anotação encaminhada no fim do período anterior e resolvida neste entra
        em "Resolvidas", mas não em "Encaminhadas"; por isso os percentuais podem passar de 100% em períodos curtos.
      </p>

      {detalhe && m && (
        <PainelDetalhe
          titulo={`${m.plural} · ${VISOES_UPJ.find((v) => v.chave === detalhe.visao)!.rotulo.toLowerCase()}`}
          subtitulo={`${formatarNumero(itens[m.chave].length)} anotação(ões) no período`}
          onFechar={() => setDetalhe(null)}
        >
          {detalhe.visao === 'lista' ? (
            <TabelaFatos itens={itens[m.chave]} rotuloUpj={rotuloUpj} rotuloTipo={rotuloTipo} rotuloData={m.data} />
          ) : (
            (() => {
              const porCat = detalhe.visao === 'categoria';
              const linhas = porCat ? porCategoria(itens[m.chave]) : porTipo(itens[m.chave], rotuloTipo);
              return (
                <>
                  <GraficoRanking linhas={linhas} rotuloValor={m.titulo} />
                  <TabelaRanking linhas={linhas} rotuloLinha={porCat ? 'Categoria' : 'Tipo da prioridade ou urgência'} rotuloValor={m.titulo} />
                </>
              );
            })()
          )}
        </PainelDetalhe>
      )}

      <Secao
        titulo="Ranking"
        ajuda={
          rankingPor === 'upj'
            ? 'Clique num número para ver as Varas daquela UPJ. Clique no título de uma coluna para ordenar por ela.'
            : 'Todas as Varas das UPJs. "Vara a confirmar": anotações em que a Vara ainda não foi identificada.'
        }
        acoes={
          <div className="pu2-est-alternador pu2-sem-impressao" role="group" aria-label="Ranking por">
            <button type="button" className={rankingPor === 'upj' ? 'ativo' : ''} onClick={() => setRankingPor('upj')} aria-pressed={rankingPor === 'upj'}>
              Por UPJ
            </button>
            <button type="button" className={rankingPor === 'vara' ? 'ativo' : ''} onClick={() => setRankingPor('vara')} aria-pressed={rankingPor === 'vara'}>
              Por Vara
            </button>
          </div>
        }
      >
        <GraficoRanking
          linhas={linhasGrafico.filter((l) => rankingPor === 'upj' || l.n > 0)}
          rotuloValor={METRICAS_RANKING.find((x) => x.chave === ordenarPor)!.titulo}
          limite={rankingPor === 'upj' ? 30 : 20}
        />
        <div className="pu2-tabela-moldura pu2-est-rolagem">
          <table className="pu2-tabela pu2-est-tabela">
            <thead>
              <tr>
                <th className="num">#</th>
                <th>{rankingPor === 'upj' ? 'UPJ' : 'Vara'}</th>
                {METRICAS_RANKING.map((x) => (
                  <th key={x.chave} className="num">
                    <button
                      type="button"
                      className={`pu2-est-ordenar${ordenarPor === x.chave ? ' ativo' : ''}`}
                      onClick={() => setOrdenarPor(x.chave)}
                      aria-sort={ordenarPor === x.chave ? 'descending' : undefined}
                    >
                      {x.titulo}
                      {ordenarPor === x.chave ? ' ▼' : ''}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(rankingPor === 'upj' ? tabelaUpj : tabelaVara).map((l, i) => (
                <tr key={l.chave}>
                  <td className="num">{i + 1}</td>
                  <td>
                    {l.rotulo}
                    {l.complemento && <span className="pu2-ajuda"> · {l.complemento}</span>}
                  </td>
                  {METRICAS_RANKING.map((x) => (
                    <td key={x.chave} className="num">
                      {rankingPor === 'upj' && l.chave !== 'sem-upj' ? (
                        <button
                          type="button"
                          className={`pu2-est-numero${varasDe?.upjId === l.chave && varasDe.metrica === x.chave ? ' ativo' : ''}`}
                          onClick={() =>
                            setVarasDe((v) => (v && v.upjId === l.chave && v.metrica === x.chave ? null : { upjId: l.chave, metrica: x.chave }))
                          }
                          title={`Ver ${x.titulo.toLowerCase()} por Vara`}
                        >
                          {formatarNumero(l.valores[x.chave])}
                        </button>
                      ) : (
                        formatarNumero(l.valores[x.chave])
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {rankingPor === 'upj' && varasDe && upjVaras && metricaVaras && (
          <PainelDetalhe
            titulo={`${metricaVaras.titulo} · ${upjVaras.rotulo}${upjVaras.faixa ? ` (${upjVaras.faixa})` : ''} · por Vara`}
            onFechar={() => setVarasDe(null)}
          >
            {(() => {
              const linhas = porVara(itens[varasDe.metrica].filter((i) => i.anotacao.upj_id === varasDe.upjId), upjVaras.varas);
              return (
                <>
                  <GraficoRanking linhas={linhas} rotuloValor={metricaVaras.titulo} />
                  <TabelaRanking linhas={linhas} rotuloLinha="Vara" rotuloValor={metricaVaras.titulo} />
                </>
              );
            })()}
          </PainelDetalhe>
        )}
      </Secao>

      <Secao
        titulo="Tempo de resposta das UPJs"
        ajuda='Da entrada da anotação como "Nova" até a decisão da UPJ (resolver, retornar ou rejeitar), contando só dias com expediente. "1.ª leitura": até a UPJ abrir a anotação. Entram as decisões tomadas no período.'
        acoes={
          <button
            type="button"
            className={`pu2-est-mini${listaTempos ? ' ativo' : ''} pu2-sem-impressao`}
            onClick={() => setListaTempos((v) => !v)}
            aria-pressed={listaTempos}
          >
            Listar todas
          </button>
        }
      >
        <div className="pu2-est-cartoes pu2-est-cartoes-pequenos">
          <CartaoMetrica titulo="Tempo médio até a decisão" valor={formatarDuracao(tempoGeral.media)} />
          <CartaoMetrica titulo="Mediana" valor={formatarDuracao(tempoGeral.mediana)} nota="Metade das decisões saiu em até este tempo" />
          <CartaoMetrica titulo="Tempo médio até a 1.ª leitura" valor={formatarDuracao(leituraGeral.media)} />
          <CartaoMetrica titulo="Decisões no período" valor={tempoGeral.n} />
        </div>
        <div className="pu2-tabela-moldura">
          <table className="pu2-tabela pu2-est-tabela">
            <thead>
              <tr>
                <th className="num">#</th>
                <th>UPJ (do menor tempo médio para o maior)</th>
                <th className="num">Tempo médio</th>
                <th className="num">Mediana</th>
                <th className="num">1.ª leitura (média)</th>
                <th className="num">Resolvidas</th>
                <th className="num">Retornadas</th>
                <th className="num">Rejeitadas</th>
              </tr>
            </thead>
            <tbody>
              {tempos.map((t, i) => (
                <tr key={t.chave}>
                  <td className="num">{t.resposta.media == null ? '—' : i + 1}</td>
                  <td>{t.rotulo}</td>
                  <td className="num">{formatarDuracao(t.resposta.media)}</td>
                  <td className="num">{formatarDuracao(t.resposta.mediana)}</td>
                  <td className="num">{formatarDuracao(t.leitura.media)}</td>
                  <td className="num">{formatarNumero(t.resolvidas)}</td>
                  <td className="num">{formatarNumero(t.retornadas)}</td>
                  <td className="num">{formatarNumero(t.rejeitadas)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {listaTempos && (
          <PainelDetalhe titulo="Decisões das UPJs · do maior tempo para o menor" onFechar={() => setListaTempos(false)}>
            <TabelaFatos
              itens={respostasOrdenadas}
              rotuloUpj={rotuloUpj}
              rotuloTipo={rotuloTipo}
              rotuloData="Decidida em"
              tempo={{ rotulo: 'Tempo até a decisão', campo: 'horas' }}
              mostrarDecisao
            />
          </PainelDetalhe>
        )}
      </Secao>
    </div>
  );
};
