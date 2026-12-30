/** Gráfico de linhas por semana: dica com todos os números, trechos pontilhados onde faltou informe. */
import React, { useEffect, useRef, useState } from 'react';
import { dataBr } from './prazosRegras';
import { escala, semanasDesde, ultimoComDias, type PontoSerie, type Tendencia } from './prazosSeries';

export interface LinhaGrafico {
  id: string;
  nome: string;
  cor: string;
  serie: PontoSerie[];
  tendencia?: Tendencia | null;
  /** Em cinza, só de referência. */
  apagada?: boolean;
}
const COR_APAGADA = 'var(--gf-apagada)';
const LARGURA_ROTULOS = 190;
const diaMes = (iso: string) => dataBr(iso).slice(0, 5);

/** Trechos cheios (semanas seguidas) e pontilhados (por cima das semanas sem número). */
function tracos(serie: PontoSerie[], x: (iso: string) => number, y: (v: number) => number) {
  let cheio = '';
  let falha = '';
  let anterior: { k: number; em: string } | null = null;
  serie.forEach((p, k) => {
    if (p.dias === null) return;
    const em = `${x(p.semana).toFixed(1)},${y(p.dias).toFixed(1)}`;
    if (anterior && k - anterior.k > 1) falha += `M${anterior.em}L${em}`;
    cheio += (anterior && k - anterior.k === 1 ? 'L' : 'M') + em;
    anterior = { k, em };
  });
  return { cheio, falha };
}

export const GraficoSemanas: React.FC<{
  titulo: string;
  linhas: LinhaGrafico[];
  semanas: string[];
  maximo: number;
  altura: number;
  /** Escreve nome e valor no fim de cada linha, se houver largura. */
  rotulos?: boolean;
}> = ({ titulo, linhas, semanas, maximo, altura, rotulos }) => {
  const quadro = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(0);
  const [foco, setFoco] = useState<number | null>(null);

  useEffect(() => {
    const alvo = quadro.current;
    if (!alvo) return;
    setLargura(Math.round(alvo.getBoundingClientRect().width) || 600);
    if (typeof ResizeObserver === 'undefined') return;
    const observador = new ResizeObserver(([e]) => setLargura(Math.round(e.contentRect.width)));
    observador.observe(alvo);
    return () => observador.disconnect();
  }, []);

  // O período pode encurtar com uma semana ainda em foco.
  const focada = foco !== null && foco < semanas.length ? foco : null;
  const { passo, topo } = escala(maximo);
  const comNumero = linhas.filter((l) => ultimoComDias(l.serie));
  const direita = rotulos && largura > 560 ? LARGURA_ROTULOS : 12;
  const m = { esq: 32, cima: 10, baixo: 24 };
  const larguraUtil = Math.max(10, largura - m.esq - direita);
  const base = altura - m.baixo;
  const fim = Math.max(1, semanas.length - 1);
  const x = (iso: string) => m.esq + (semanas.length === 1 ? larguraUtil / 2 : (semanasDesde(semanas[0], iso) / fim) * larguraUtil);
  const y = (v: number) => base - (Math.min(Math.max(v, 0), topo) / topo) * (base - m.cima);
  const aCada = Math.ceil(semanas.length / Math.max(2, Math.floor(larguraUtil / 48)));

  // Rótulos no fim das linhas: afastados uns dos outros, sem sair do quadro.
  const noFim = comNumero
    .filter((l) => !l.apagada)
    .map((l) => {
      const ultimo = ultimoComDias(l.serie) as PontoSerie;
      return { l, ultimo, alto: y(ultimo.dias ?? 0) };
    })
    .sort((a, b) => a.alto - b.alto);
  noFim.forEach((r, i) => {
    if (i) r.alto = Math.max(r.alto, noFim[i - 1].alto + 17);
  });
  const excesso = noFim.length ? noFim[noFim.length - 1].alto - base : 0;
  if (excesso > 0) noFim.forEach((r) => (r.alto -= excesso));

  const aoMover = (e: React.PointerEvent) => {
    const px = e.clientX - (quadro.current?.getBoundingClientRect().left ?? 0);
    const k = semanas.length === 1 ? 0 : Math.round(((px - m.esq) / larguraUtil) * fim);
    setFoco(Math.min(semanas.length - 1, Math.max(0, k)));
  };
  const aoTeclar = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setFoco((k) => (k === null ? semanas.length - 1 : Math.min(semanas.length - 1, Math.max(0, k + (e.key === 'ArrowRight' ? 1 : -1)))));
  };

  const xFoco = focada === null ? 0 : x(semanas[focada]);
  const naDica = focada === null ? [] : comNumero.map((l) => ({ l, p: l.serie[focada] })).sort((a, b) => (b.p.dias ?? -1) - (a.p.dias ?? -1));

  return (
    <div
      ref={quadro}
      className="gf"
      style={{ height: altura }}
      tabIndex={0}
      role="group"
      aria-label={`Gráfico: ${titulo}. Use as setas para percorrer as semanas.`}
      onPointerMove={aoMover}
      onPointerDown={aoMover}
      onPointerLeave={() => setFoco(null)}
      onBlur={() => setFoco(null)}
      onKeyDown={aoTeclar}
    >
      {largura > 0 && (
        <svg viewBox={`0 0 ${largura} ${altura}`} width={largura} height={altura} aria-hidden="true">
          {Array.from({ length: Math.round(topo / passo) + 1 }, (_, i) => i * passo).map((v) => (
            <g key={v}>
              <line x1={m.esq} x2={m.esq + larguraUtil} y1={y(v)} y2={y(v)} className={v ? 'gf-grade' : 'gf-eixo'} />
              <text x={m.esq - 6} y={y(v) + 4} textAnchor="end">
                {v}
              </text>
            </g>
          ))}
          {semanas.map(
            (s, i) =>
              (semanas.length - 1 - i) % aCada === 0 && (
                <text key={s} x={x(s)} y={altura - 6} textAnchor={direita < 20 && semanas.length > 1 && i === semanas.length - 1 ? 'end' : 'middle'}>
                  {diaMes(s)}
                </text>
              ),
          )}
          {focada !== null && <line x1={xFoco} x2={xFoco} y1={m.cima} y2={base} className="gf-eixo" />}
          {[...comNumero]
            .sort((a, b) => Number(Boolean(b.apagada)) - Number(Boolean(a.apagada)))
            .map((l) => {
              const { cheio, falha } = tracos(l.serie, x, y);
              const ultimo = ultimoComDias(l.serie) as PontoSerie;
              const t = l.tendencia;
              const noFoco = focada === null ? null : l.serie[focada];
              return (
                <g key={l.id} data-linha={l.id} style={{ color: l.apagada ? COR_APAGADA : l.cor }}>
                  {t && (
                    <path
                      className="gf-tendencia"
                      d={Array.from({ length: 31 }, (_, k) => t.de + ((t.ate - t.de) * k) / 30)
                        .map((s, k) => `${k ? 'L' : 'M'}${(m.esq + (s / fim) * larguraUtil).toFixed(1)},${y(t.valor(s)).toFixed(1)}`)
                        .join('')}
                    />
                  )}
                  <path className="gf-falha" d={falha} />
                  <path className={l.apagada ? 'gf-linha fina' : 'gf-linha'} d={cheio} />
                  {l.serie.map(
                    (p, k) =>
                      p.dias !== null &&
                      l.serie[k - 1]?.dias == null &&
                      l.serie[k + 1]?.dias == null && <circle key={p.semana} cx={x(p.semana)} cy={y(p.dias)} r={3} fill="currentColor" />,
                  )}
                  {!l.apagada && <circle className="gf-anel" cx={x(ultimo.semana)} cy={y(ultimo.dias ?? 0)} r={4.5} />}
                  {!l.apagada && noFoco?.dias != null && <circle className="gf-anel" cx={xFoco} cy={y(noFoco.dias)} r={5} />}
                </g>
              );
            })}
          {direita > 20 &&
            noFim.map(({ l, ultimo, alto }) => (
              <g key={l.id}>
                <path d={`M${x(ultimo.semana) + 7},${y(ultimo.dias ?? 0)}L${m.esq + larguraUtil + 12},${alto}`} stroke={l.cor} opacity={0.6} fill="none" />
                <text x={m.esq + larguraUtil + 16} y={alto + 4} className="gf-rotulo">
                  {l.nome} <tspan fontWeight={800}>{ultimo.dias}</tspan>
                </text>
              </g>
            ))}
        </svg>
      )}
      {focada !== null && (
        <div className="gf-dica" role="status" style={xFoco > largura / 2 ? { right: largura - xFoco + 12 } : { left: xFoco + 12 }}>
          <strong>Semana até {dataBr(semanas[focada])}</strong>
          {naDica.map(({ l, p }) => (
            <div key={l.id}>
              <i style={{ background: l.apagada ? COR_APAGADA : l.cor }} />
              <span>{l.nome}</span>
              <b>{p.dias !== null ? `${p.dias} ${p.dias === 1 ? 'dia' : 'dias'}` : (p.texto ?? 'sem informe')}</b>
            </div>
          ))}
          {!naDica.length && <div>Sem números no período.</div>}
        </div>
      )}
    </div>
  );
};
