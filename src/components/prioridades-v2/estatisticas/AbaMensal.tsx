/**
 * Abas mensais (TJSP Atende e UPJs): barras por mês, com linhas de evolução (pelo
 * topo de cada barra) e de tendência (reta de mínimos quadrados) que o Gestor
 * liga e desliga. Tempo médio fica num gráfico próprio: horas e quantidades na
 * mesma escala ficariam ilegíveis.
 */
import React, { useMemo, useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, Customized, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DadosMensais } from '../../../services/prioridadesEstatisticasService';
import { Secao } from './componentes';
import {
  COR_UNICA,
  formatarDuracao,
  formatarNumero,
  formatarPercentual,
  percentual,
  regressaoLinear,
  rotuloMes,
  serieMensal,
  tempoMedioMensal,
  type TipoMensal,
} from './estatisticasCalculo';

export interface SerieMensal {
  tipo: TipoMensal;
  rotulo: string;
  /** Cor fixa da série (segue a métrica, mesmo se outra série for escondida). */
  cor: string;
}

export interface TempoMensal {
  tipo: 'conferencia' | 'resposta_upj';
  rotulo: string;
  ajuda: string;
}

interface Props {
  dados: DadosMensais;
  meses: string[];
  series: SerieMensal[];
  tempo: TempoMensal;
  /** Filtro de UPJ (só na aba das UPJs). */
  upjs?: { id: string; rotulo: string }[];
  /** Linhas de percentual sobre os atendimentos resolvidos (só na aba do TJSP Atende). */
  percentuaisAtendimentos?: { tipo: TipoMensal; rotulo: string }[];
}

interface RetanguloBarra {
  x: number;
  y: number;
  width: number;
  payload?: { mes?: string };
}

interface PropsSobreposicao {
  formattedGraphicalItems?: Array<{ item?: { props?: { dataKey?: string; fill?: string } }; props?: { data?: RetanguloBarra[] } }>;
  yAxisMap?: Record<string, { scale?: (v: number) => number }>;
}

/** Desenha, sobre as barras, a evolução (topo de cada barra) e a tendência de cada série. */
function sobreposicao(evolucao: boolean, tendencia: boolean, dados: Array<Record<string, unknown>>) {
  const Componente = (props: PropsSobreposicao) => {
    const escala = Object.values(props.yAxisMap ?? {})[0]?.scale;
    const meses = dados.map((d) => String(d.mes));
    return (
      <g className="pu2-est-sobreposicao">
        {(props.formattedGraphicalItems ?? []).map((g, gi) => {
          const chave = g.item?.props?.dataKey;
          const cor = g.item?.props?.fill ?? COR_UNICA;
          const rets = g.props?.data ?? [];
          if (!chave || rets.length === 0) return null;
          const pontos = rets
            .map((r) => ({ i: meses.indexOf(r.payload?.mes ?? ''), x: r.x + r.width / 2, y: r.y }))
            .filter((p) => p.i >= 0)
            .sort((a, b) => a.i - b.i);
          // Mês sem dado (temDado = false) e o mês em curso (parcial) não entram na tendência.
          const reta =
            tendencia && escala
              ? regressaoLinear(dados.map((d) => (d.temDado === false || d.parcial ? null : Number(d[chave] ?? 0))))
              : null;
          return (
            <g key={`${chave}-${gi}`}>
              {evolucao && pontos.length > 1 && (
                <>
                  <polyline points={pontos.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={cor} strokeWidth={2} />
                  {pontos.map((p) => (
                    <circle key={p.i} cx={p.x} cy={p.y} r={4} fill={cor} stroke="var(--pu2e-superficie, #fff)" strokeWidth={2} />
                  ))}
                </>
              )}
              {reta && escala && pontos.length > 1 && (
                <line
                  x1={pontos[0].x}
                  y1={escala(Math.max(0, reta.estimar(pontos[0].i)))}
                  x2={pontos[pontos.length - 1].x}
                  y2={escala(Math.max(0, reta.estimar(pontos[pontos.length - 1].i)))}
                  stroke={cor}
                  strokeWidth={2}
                  strokeDasharray="6 4"
                />
              )}
            </g>
          );
        })}
      </g>
    );
  };
  return Componente;
}

/** Mês em curso: os números ainda vão crescer, então ele fica fora da tendência. */
function mesEmCurso(): string {
  const h = new Date();
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-01`;
}

export const AbaMensal: React.FC<Props> = ({ dados, meses, series, tempo, upjs, percentuaisAtendimentos }) => {
  const parcial = mesEmCurso();
  const rotulo = (mes: string) => `${rotuloMes(mes)}${mes === parcial ? '*' : ''}`;
  const [visiveis, setVisiveis] = useState<Set<string>>(() => new Set(series.map((s) => s.tipo)));
  const [evolucao, setEvolucao] = useState(false);
  const [tendencia, setTendencia] = useState(false);
  const [upjId, setUpjId] = useState('');

  const cores = useMemo(() => Object.fromEntries(series.map((s) => [s.tipo, s.cor])), [series]);
  const pontos = useMemo(
    () =>
      serieMensal(dados.linhas, meses, series.map((s) => s.tipo), upjId || null).map(
        (p) => ({ ...p, rotulo: rotulo(p.mes), parcial: p.mes === parcial }) as { mes: string; rotulo: string; parcial: boolean } & Record<string, number>
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dados.linhas, meses, series, upjId, parcial]
  );
  const tempos = useMemo(() => tempoMedioMensal(dados.linhas, meses, tempo.tipo, 'horas', upjId || null), [dados.linhas, meses, tempo.tipo, upjId]);
  const leituras = useMemo(
    () => (tempo.tipo === 'resposta_upj' ? tempoMedioMensal(dados.linhas, meses, 'resposta_upj', 'leitura', upjId || null) : null),
    [dados.linhas, meses, tempo.tipo, upjId]
  );
  const pontosTempo = tempos.map((t) => ({
    mes: t.mes,
    rotulo: rotulo(t.mes),
    horas: t.valor == null ? 0 : Math.round(t.valor * 10) / 10,
    temDado: t.valor != null,
    parcial: t.mes === parcial,
  }));
  const atendimentos = new Map(dados.atendimentos.map((a) => [a.mes.slice(0, 10), a.quantidade]));

  const SobreBarras = useMemo(() => sobreposicao(evolucao, tendencia, pontos), [evolucao, tendencia, pontos]);
  const SobreTempo = useMemo(() => sobreposicao(evolucao, tendencia, pontosTempo), [evolucao, tendencia, pontosTempo]);

  const alternarSerie = (tipo: string) =>
    setVisiveis((v) => {
      const n = new Set(v);
      if (n.has(tipo)) {
        if (n.size > 1) n.delete(tipo);
      } else n.add(tipo);
      return n;
    });

  const estiloTooltip = { background: 'var(--pu2e-superficie, #fff)', borderColor: 'var(--pu2e-eixo, #ccc)', borderRadius: 8, fontFamily: 'Montserrat, sans-serif', fontSize: 13 };

  return (
    <div>
      <div className="pu2-est-controles-grafico pu2-sem-impressao">
        <div className="pu2-est-marcacoes" role="group" aria-label="Métricas no gráfico">
          {series.map((s) => (
            <label key={s.tipo} className="pu2-marcacao">
              <input type="checkbox" checked={visiveis.has(s.tipo)} onChange={() => alternarSerie(s.tipo)} />
              <span className="pu2-est-amostra" style={{ background: cores[s.tipo] }} aria-hidden />
              {s.rotulo}
            </label>
          ))}
        </div>
        <div className="pu2-est-marcacoes">
          <label className="pu2-marcacao">
            <input type="checkbox" checked={evolucao} onChange={(e) => setEvolucao(e.target.checked)} />
            Linha de evolução
          </label>
          <label className="pu2-marcacao">
            <input type="checkbox" checked={tendencia} onChange={(e) => setTendencia(e.target.checked)} />
            Linha de tendência
          </label>
          {upjs && (
            <select className="pu2-selecao" value={upjId} onChange={(e) => setUpjId(e.target.value)} aria-label="Filtrar por UPJ">
              <option value="">Todas as UPJs</option>
              {upjs.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.rotulo}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <Secao titulo={`Por mês${upjId && upjs ? ` · ${upjs.find((u) => u.id === upjId)?.rotulo ?? ''}` : ''}`}>
        <div className="pu2-est-grafico" style={{ height: 360 }} role="img" aria-label="Gráfico de barras por mês">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={pontos} margin={{ top: 16, right: 16, bottom: 4, left: 0 }} barGap={2} barCategoryGap="18%">
              <CartesianGrid vertical={false} stroke="var(--pu2e-grade, #e6e6e6)" />
              <XAxis dataKey="rotulo" tick={{ fontSize: 12, fill: 'var(--pu2e-cinza-letra, #5b5a5a)' }} stroke="var(--pu2e-eixo, #c6c6c6)" />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: 'var(--pu2e-cinza-letra, #5b5a5a)' }} stroke="var(--pu2e-eixo, #c6c6c6)" width={44} />
              <Tooltip cursor={{ fill: 'var(--pu2e-realce, rgba(0,0,0,0.04))' }} contentStyle={estiloTooltip} formatter={(v: number, nome: string) => [formatarNumero(v), nome]} />
              <Legend wrapperStyle={{ fontSize: 13 }} />
              {series
                .filter((s) => visiveis.has(s.tipo))
                .map((s) => (
                  <Bar key={s.tipo} dataKey={s.tipo} name={s.rotulo} fill={cores[s.tipo]} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
                ))}
              {(evolucao || tendencia) && <Customized component={SobreBarras} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="pu2-ajuda">
          {evolucao && 'Linha contínua: evolução mês a mês. '}
          {tendencia && 'Linha tracejada: tendência (reta que melhor acompanha os meses encerrados). '}
          {meses.includes(parcial) && `* ${rotuloMes(parcial)}: mês em curso, ainda parcial (fica fora da tendência).`}
        </p>

        <div className="pu2-tabela-moldura pu2-est-rolagem-h">
          <table className="pu2-tabela pu2-est-tabela">
            <thead>
              <tr>
                <th>Métrica</th>
                {pontos.map((p) => (
                  <th key={p.mes} className="num">
                    {p.rotulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {series.map((s) => (
                <tr key={s.tipo}>
                  <td>
                    <span className="pu2-est-amostra" style={{ background: cores[s.tipo] }} aria-hidden /> {s.rotulo}
                  </td>
                  {pontos.map((p) => (
                    <td key={p.mes} className="num">
                      {formatarNumero(p[s.tipo])}
                    </td>
                  ))}
                </tr>
              ))}
              {percentuaisAtendimentos && (
                <>
                  <tr>
                    <td>Atendimentos resolvidos (Balcão Virtual)</td>
                    {pontos.map((p) => (
                      <td key={p.mes} className="num">
                        {atendimentos.has(p.mes) ? formatarNumero(atendimentos.get(p.mes)) : '—'}
                      </td>
                    ))}
                  </tr>
                  {percentuaisAtendimentos.map((x) => (
                    <tr key={`pct-${x.tipo}`}>
                      <td>{x.rotulo}</td>
                      {pontos.map((p) => (
                        <td key={p.mes} className="num">
                          {formatarPercentual(percentual(p[x.tipo], atendimentos.get(p.mes)))}
                        </td>
                      ))}
                    </tr>
                  ))}
                </>
              )}
            </tbody>
          </table>
        </div>
      </Secao>

      <Secao titulo={tempo.rotulo} ajuda={tempo.ajuda}>
        <div className="pu2-est-grafico" style={{ height: 260 }} role="img" aria-label={`Gráfico: ${tempo.rotulo}`}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={pontosTempo} margin={{ top: 16, right: 16, bottom: 4, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--pu2e-grade, #e6e6e6)" />
              <XAxis dataKey="rotulo" tick={{ fontSize: 12, fill: 'var(--pu2e-cinza-letra, #5b5a5a)' }} stroke="var(--pu2e-eixo, #c6c6c6)" />
              <YAxis tick={{ fontSize: 12, fill: 'var(--pu2e-cinza-letra, #5b5a5a)' }} stroke="var(--pu2e-eixo, #c6c6c6)" width={44} unit=" h" />
              <Tooltip
                cursor={{ fill: 'var(--pu2e-realce, rgba(0,0,0,0.04))' }}
                contentStyle={estiloTooltip}
                formatter={(v: number, _n: string, item: { payload?: { temDado?: boolean } }) => [item.payload?.temDado ? formatarDuracao(v) : 'sem dados', 'Tempo médio']}
              />
              <Bar dataKey="horas" name="Tempo médio" fill={COR_UNICA} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
              {(evolucao || tendencia) && <Customized component={SobreTempo} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="pu2-tabela-moldura pu2-est-rolagem-h">
          <table className="pu2-tabela pu2-est-tabela">
            <thead>
              <tr>
                <th>Tempo (dias com expediente)</th>
                {pontosTempo.map((p) => (
                  <th key={p.mes} className="num">
                    {p.rotulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Tempo médio</td>
                {tempos.map((t) => (
                  <td key={t.mes} className="num">
                    {formatarDuracao(t.valor)}
                  </td>
                ))}
              </tr>
              {leituras && (
                <tr>
                  <td>Até a 1.ª leitura</td>
                  {leituras.map((t) => (
                    <td key={t.mes} className="num">
                      {formatarDuracao(t.valor)}
                    </td>
                  ))}
                </tr>
              )}
              <tr>
                <td>Quantidade</td>
                {tempos.map((t) => (
                  <td key={t.mes} className="num">
                    {formatarNumero(t.n)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </Secao>
    </div>
  );
};
