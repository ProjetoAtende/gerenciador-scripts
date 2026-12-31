/** Peças comuns às telas da Escala de Atendentes. */
import React, { useState } from 'react';
import { corTipo, nomeTipo, numero, type TipoRecebido } from './escalaRegras';

export const Etiqueta: React.FC<{ tipo: TipoRecebido; children?: React.ReactNode }> = ({ tipo, children }) => (
  <span className="es-tag">
    <i style={{ background: corTipo(tipo) }} />
    {children ?? nomeTipo(tipo)}
  </span>
);

export const Legenda: React.FC<{ itens: [cor: string, rotulo: string][] }> = ({ itens }) => (
  <div className="es-leg">
    {itens.map(([cor, rotulo]) => (
      <span key={rotulo}>
        <i style={{ background: cor }} />
        {rotulo}
      </span>
    ))}
  </div>
);

export interface Coluna {
  /** Texto do eixo; vazio = sem texto. */
  rotulo: string;
  nome: string;
  partes: { valor: number; cor: string; nome: string }[];
}
interface BarrasProps {
  colunas: Coluna[];
  altura?: number;
  minimo?: number | null;
  escolhida?: number;
  onEscolher?: (i: number) => void;
  /** Texto abaixo do gráfico quando nenhuma coluna está sob o mouse. */
  padrao: string;
  unidade?: string;
}
const PASSOS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];

/** Colunas simples ou empilhadas. O valor aparece ao passar o mouse, tocar ou navegar pelo teclado. */
export const Barras: React.FC<BarrasProps> = ({ colunas, altura = 190, minimo, escolhida, onEscolher, padrao, unidade = '' }) => {
  const [foco, setFoco] = useState<number | null>(null);
  const totais = colunas.map((c) => c.partes.reduce((s, p) => s + p.valor, 0));
  const maior = Math.max(1, minimo ?? 0, ...totais);
  const passo = PASSOS.find((p) => maior / p <= 5) ?? 10000;
  const topo = Math.ceil((maior * 1.08) / passo) * passo;
  const y = (v: number) => (v / topo) * altura;
  const cada = Math.max(1, Math.ceil(colunas.length / (colunas.some((c) => !c.rotulo) ? 40 : 11)));
  // No celular, números de três caracteres (ou muitas colunas) ficariam uns sobre os outros.
  const apertadas = colunas.length > 20 || (colunas.length > 12 && totais.some((v) => numero(v).length > 2));
  const vista = foco !== null ? colunas[foco] : undefined;

  return (
    <>
      <div className={`es-bar${apertadas ? ' apertadas' : ''}`}>
        <div className="cols" style={{ height: altura }} onPointerLeave={() => setFoco(null)}>
          {Array.from({ length: Math.round(topo / passo) }, (_, i) => (i + 1) * passo).map((v) => (
            <div key={v} className="gr" style={{ bottom: y(v) }}>
              <em>{numero(v)}</em>
            </div>
          ))}
          {minimo ? <div className="min" style={{ bottom: y(minimo) }} /> : null}
          {colunas.map((c, i) => (
            <button
              key={c.nome}
              type="button"
              className={escolhida === i ? 'sel' : ''}
              aria-label={`${c.nome}: ${numero(totais[i])}${unidade}`}
              aria-pressed={onEscolher ? escolhida === i : undefined}
              onPointerEnter={() => setFoco(i)}
              onFocus={() => setFoco(i)}
              onBlur={() => setFoco(null)}
              onClick={() => onEscolher?.(i)}
            >
              {colunas.length <= 24 && totais[i] > 0 && <strong>{numero(totais[i])}</strong>}
              {[...c.partes].reverse().map((p) => p.valor > 0 && <i key={p.nome} style={{ height: Math.max(2, y(p.valor) - 2), background: p.cor }} />)}
            </button>
          ))}
        </div>
        <div className="eixo" aria-hidden="true">
          {colunas.map((c, i) => (
            <span key={c.nome}>{i % cada ? '' : c.rotulo}</span>
          ))}
        </div>
      </div>
      {minimo ? <p className="es-min">Linha tracejada: mínimo de {minimo}</p> : null}
      <p className="es-info">
        {!vista || foco === null
          ? padrao
          : `${vista.nome}: ${
              vista.partes.length > 1
                ? [...vista.partes.filter((p) => p.valor).map((p) => `${p.nome} ${numero(p.valor)}`), `Total ${numero(totais[foco])}`].join(' · ')
                : numero(totais[foco]) + unidade
            }`}
      </p>
    </>
  );
};
