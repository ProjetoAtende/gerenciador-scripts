/** Peças da tela Estatísticas: cartões, painel de detalhe, rankings e listas. */
import React from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatarProcessoCnj } from '../../../services/prioridadesDjenService';
import { STATUS_LABEL } from '../../../types/Prioridades';
import type { ItemFato, LinhaRanking, LinhaTaxas, TaxaAtendente } from './estatisticasCalculo';
import { COR_UNICA, formatarDataHora, formatarDuracao, formatarNumero, formatarPercentual, percentual } from './estatisticasCalculo';


export interface BotaoCartao {
  rotulo: string;
  ativo: boolean;
  onClick: () => void;
}

export const CartaoMetrica: React.FC<{
  titulo: string;
  valor: number | string;
  nota?: React.ReactNode;
  botoes?: BotaoCartao[];
}> = ({ titulo, valor, nota, botoes }) => (
  <div className="pu2-est-cartao">
    <div className="pu2-est-cartao-titulo">{titulo}</div>
    <div className="pu2-est-cartao-valor">{typeof valor === 'number' ? formatarNumero(valor) : valor}</div>
    {nota && <div className="pu2-est-cartao-nota">{nota}</div>}
    {botoes && botoes.length > 0 && (
      <div className="pu2-est-cartao-botoes pu2-sem-impressao">
        {botoes.map((b) => (
          <button key={b.rotulo} type="button" className={`pu2-est-mini${b.ativo ? ' ativo' : ''}`} onClick={b.onClick} aria-pressed={b.ativo}>
            {b.rotulo}
          </button>
        ))}
      </div>
    )}
  </div>
);

export const PainelDetalhe: React.FC<{ titulo: string; subtitulo?: string; onFechar: () => void; children: React.ReactNode }> = ({
  titulo,
  subtitulo,
  onFechar,
  children,
}) => (
  <section className="pu2-est-detalhe" aria-label={titulo}>
    <div className="pu2-est-detalhe-topo">
      <div>
        <h3>{titulo}</h3>
        {subtitulo && <p className="pu2-ajuda">{subtitulo}</p>}
      </div>
      <button type="button" className="pu2-botao pu2-botao-link pu2-sem-impressao" onClick={onFechar} aria-label="Fechar o detalhe">
        Fechar ×
      </button>
    </div>
    {children}
  </section>
);

export const Secao: React.FC<{ titulo: string; ajuda?: React.ReactNode; children: React.ReactNode; acoes?: React.ReactNode }> = ({
  titulo,
  ajuda,
  children,
  acoes,
}) => (
  <section className="pu2-est-secao">
    <div className="pu2-est-secao-topo">
      <h3>{titulo}</h3>
      {acoes}
    </div>
    {ajuda && <p className="pu2-ajuda">{ajuda}</p>}
    {children}
  </section>
);

/**
 * Barras horizontais: uma barra por pessoa, tipo, categoria, UPJ ou Vara (cabe o nome inteiro).
 * Com `percentual`, os valores são de 0 a 100 e o eixo vai até 100%.
 */
export const GraficoRanking: React.FC<{ linhas: LinhaRanking[]; rotuloValor: string; limite?: number; percentual?: boolean }> = ({
  linhas,
  rotuloValor,
  limite = 25,
  percentual: emPercentual = false,
}) => {
  const dados = linhas.slice(0, limite).map((l) => ({ rotulo: l.rotulo, n: l.n }));
  if (dados.length === 0) return null;
  const altura = 40 + dados.length * 30;
  const maiorRotulo = Math.max(...dados.map((d) => d.rotulo.length));
  return (
    <div className="pu2-est-grafico" style={{ height: altura }} role="img" aria-label={`Gráfico de barras: ${rotuloValor}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={dados} layout="vertical" margin={{ top: 4, right: 40, bottom: 4, left: 8 }} barCategoryGap={6}>
          <CartesianGrid horizontal={false} stroke="var(--pu2e-grade, #e6e6e6)" />
          <XAxis
            type="number"
            allowDecimals={emPercentual}
            domain={emPercentual ? [0, 100] : undefined}
            unit={emPercentual ? '%' : undefined}
            tick={{ fontSize: 12, fill: 'var(--pu2e-cinza-letra, #5b5a5a)' }}
            stroke="var(--pu2e-eixo, #c6c6c6)"
          />
          <YAxis
            type="category"
            dataKey="rotulo"
            width={Math.min(320, Math.max(90, maiorRotulo * 7.2))}
            tick={{ fontSize: 12, fill: 'var(--pu2e-letra, #1e1e1e)' }}
            stroke="var(--pu2e-eixo, #c6c6c6)"
            interval={0}
          />
          <Tooltip
            cursor={{ fill: 'var(--pu2e-realce, rgba(0,0,0,0.04))' }}
            formatter={(v: number) => [emPercentual ? formatarPercentual(v) : formatarNumero(v), rotuloValor]}
            contentStyle={{ background: 'var(--pu2e-superficie, #fff)', borderColor: 'var(--pu2e-eixo, #ccc)', borderRadius: 8, fontFamily: 'Montserrat, sans-serif', fontSize: 13 }}
          />
          <Bar
            dataKey="n"
            name={rotuloValor}
            fill={COR_UNICA}
            radius={[0, 4, 4, 0]}
            maxBarSize={22}
            isAnimationActive={false}
            label={{
              position: 'right',
              fontSize: 12,
              fill: 'var(--pu2e-letra, #1e1e1e)',
              formatter: (v: number) => (emPercentual ? formatarPercentual(v) : formatarNumero(v)),
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export const TabelaRanking: React.FC<{ linhas: LinhaRanking[]; rotuloLinha: string; rotuloValor: string }> = ({
  linhas,
  rotuloLinha,
  rotuloValor,
}) => {
  const total = linhas.reduce((s, l) => s + l.n, 0);
  return (
    <div className="pu2-tabela-moldura">
      <table className="pu2-tabela pu2-est-tabela">
        <thead>
          <tr>
            <th className="num">#</th>
            <th>{rotuloLinha}</th>
            <th className="num">{rotuloValor}</th>
            <th className="num">% do total</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={l.chave}>
              <td className="num">{i + 1}</td>
              <td>
                {l.rotulo}
                {l.complemento && <span className="pu2-ajuda"> · {l.complemento}</span>}
              </td>
              <td className="num">{formatarNumero(l.n)}</td>
              <td className="num">{formatarPercentual(percentual(l.n, total))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td />
            <td>Total</td>
            <td className="num">{formatarNumero(total)}</td>
            <td className="num">{total > 0 ? '100%' : '—'}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
};

const ROTULO_TAXA: Record<TaxaAtendente, string> = {
  aprovada: 'Aprovadas',
  devolvida: 'Devolvidas',
  reprovada: 'Reprovadas',
  em_conferencia: 'Ainda em conferência',
};

/** "Por atendente (%)": todas as taxas lado a lado, com a escolhida em destaque. */
export const TabelaTaxas: React.FC<{ linhas: LinhaTaxas[]; destaque: TaxaAtendente }> = ({ linhas, destaque }) => {
  const total = linhas.reduce(
    (t, l) => ({
      criadas: t.criadas + l.criadas,
      aprovada: t.aprovada + l.aprovada,
      devolvida: t.devolvida + l.devolvida,
      reprovada: t.reprovada + l.reprovada,
      em_conferencia: t.em_conferencia + l.em_conferencia,
    }),
    { criadas: 0, aprovada: 0, devolvida: 0, reprovada: 0, em_conferencia: 0 }
  );
  const celula = (n: number, base: number) => (
    <>
      {formatarPercentual(percentual(n, base))}
      <span className="pu2-ajuda"> ({formatarNumero(n)})</span>
    </>
  );
  const taxas: TaxaAtendente[] = ['aprovada', 'devolvida', 'reprovada', 'em_conferencia'];
  return (
    <div className="pu2-tabela-moldura pu2-est-rolagem">
      <table className="pu2-tabela pu2-est-tabela">
        <thead>
          <tr>
            <th className="num">#</th>
            <th>Quem criou</th>
            <th className="num">Criadas no período</th>
            {taxas.map((t) => (
              <th key={t} className={`num${t === destaque ? ' pu2-est-destaque' : ''}`}>
                {ROTULO_TAXA[t]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={l.chave}>
              <td className="num">{i + 1}</td>
              <td>
                {l.rotulo}
                {l.complemento && <span className="pu2-ajuda"> · {l.complemento}</span>}
              </td>
              <td className="num">{formatarNumero(l.criadas)}</td>
              {taxas.map((t) => (
                <td key={t} className={`num${t === destaque ? ' pu2-est-destaque' : ''}`}>
                  {celula(l[t], l.criadas)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td />
            <td>Todos</td>
            <td className="num">{formatarNumero(total.criadas)}</td>
            {taxas.map((t) => (
              <td key={t} className={`num${t === destaque ? ' pu2-est-destaque' : ''}`}>
                {celula(total[t], total.criadas)}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
};

/** Lista de anotações que compõem um número. */
export const TabelaFatos: React.FC<{
  itens: ItemFato[];
  rotuloUpj: (id: string | null) => string;
  rotuloTipo: (codigo: string) => string;
  rotuloData: string;
  tempo?: { rotulo: string; campo: 'horas' | 'horas_leitura' };
  mostrarDecisao?: boolean;
}> = ({ itens, rotuloUpj, rotuloTipo, rotuloData, tempo, mostrarDecisao }) => {
  if (itens.length === 0) return <div className="pu2-vazio">Nenhuma anotação no período.</div>;
  return (
    <div className="pu2-tabela-moldura pu2-est-rolagem">
      <table className="pu2-tabela pu2-est-tabela">
        <thead>
          <tr>
            <th className="num">#</th>
            <th>Processo</th>
            <th>Atendente</th>
            <th>{rotuloData}</th>
            <th>UPJ / Vara</th>
            <th>Tipo</th>
            {mostrarDecisao && <th>Decisão</th>}
            {tempo && <th className="num">{tempo.rotulo}</th>}
            <th>Situação atual</th>
          </tr>
        </thead>
        <tbody>
          {itens.map(({ fato, anotacao: a }, i) => (
            <tr key={`${fato.tipo}-${a.id}-${fato.quando}`}>
              <td className="num">{i + 1}</td>
              <td style={{ whiteSpace: 'nowrap' }}>
                <span className="vermelho">{formatarProcessoCnj(a.processo)}</span>
                <div className="pu2-ajuda">n.º {a.id}</div>
              </td>
              <td>{a.criador_nome ?? '—'}</td>
              <td style={{ whiteSpace: 'nowrap' }}>{formatarDataHora(fato.quando)}</td>
              <td>
                {rotuloUpj(a.upj_id)}
                <div className="pu2-ajuda">{a.vara ? `${a.vara}.ª Vara Cível` : 'Vara a confirmar'}</div>
              </td>
              <td>{rotuloTipo(a.tipo_prioridade)}</td>
              {mostrarDecisao && <td style={{ textTransform: 'capitalize' }}>{fato.detalhe ?? '—'}</td>}
              {tempo && <td className="num" style={{ whiteSpace: 'nowrap' }}>{formatarDuracao(fato[tempo.campo])}</td>}
              <td>{STATUS_LABEL[a.status] ?? a.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
