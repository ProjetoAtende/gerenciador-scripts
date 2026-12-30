/**
 * Quadro de categorias (Nova Anotação e conferência): duas linhas de cinco.
 * A fonte não diminui: os nomes longos têm forma curta ("Movim.", "Public.") e, se ainda
 * faltar largura, o texto termina em "…". O nome inteiro aparece ao passar o mouse.
 */
import React from 'react';
import type { CategoriaAnotacao } from '../../types/Prioridades';
import { CATEGORIAS_ANOTACAO } from '../prioridades/prioridadesCategorias';
import { Icone } from './Icone';
import { ICONE_CATEGORIA } from './prioridadesV2Rotulos';

interface Props {
  /** `name` dos botões de opção (único na tela). */
  nome: string;
  valor: CategoriaAnotacao | '';
  onChange: (codigo: CategoriaAnotacao) => void;
}

export const SeletorCategoria: React.FC<Props> = ({ nome, valor, onChange }) => (
  <div className="pu2-categorias-moldura">
    <div className="pu2-categorias">
      {CATEGORIAS_ANOTACAO.map((cat) => {
        const marcada = valor === cat.codigo;
        return (
          <label key={cat.codigo} className={`pu2-categoria${marcada ? ' marcada' : ''}`} title={`${cat.label}: ${cat.dica}`}>
            <input
              type="radio"
              name={nome}
              value={cat.codigo}
              checked={marcada}
              aria-label={cat.label}
              onChange={() => onChange(cat.codigo)}
            />
            <Icone className="radio" nome={marcada ? 'radio-on' : 'radio-off'} tamanho={20} />
            <Icone className="icone-cat" nome={ICONE_CATEGORIA[cat.codigo]} tamanho={22} />
            <span className="pu2-categoria-nome">{cat.labelCurto ?? cat.label}</span>
            <span className="dica" aria-hidden>
              <Icone nome="info" tamanho={13} />
            </span>
          </label>
        );
      })}
    </div>
  </div>
);
