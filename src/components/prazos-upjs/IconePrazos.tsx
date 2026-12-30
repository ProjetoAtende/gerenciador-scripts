import React from 'react';
import { Icone } from '../prioridades-v2/Icone';
import { ICONES, type NomeIcone } from '../prioridades-v2/icones';
import type { CategoriaPrazo } from './prazosRegras';

/** Desenhados para este aplicativo (traço de 24 x 24). */
const PROPRIOS = {
  balanca: <path d="M12 3v17M7 20.5h10M4 6.5h16M4 6.5 1.5 13a3 3 0 0 0 5.5 0zM20 6.5 17.5 13a3 3 0 0 0 5 0z" />,
  ampulheta: <path d="M6 3h12M6 21h12M7.5 3v3.500L12 12l4.500-5.500V3M7.500 21v-3.500L12 12l4.500 5.500V21" />,
  impressora: <path d="M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z" />,
  lapis: <path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" />,
  notas: <path d="M4 4h16v12H9l-5 4zM8 8.500h8M8 12h5" />,
} as const;
export type NomeIconePrazos = keyof typeof PROPRIOS | NomeIcone;

export const IconePrazos: React.FC<{ nome: NomeIconePrazos; tamanho?: number | string }> = ({ nome, tamanho = '1em' }) =>
  nome in ICONES ? (
    <Icone nome={nome as NomeIcone} tamanho={tamanho} />
  ) : (
    <svg viewBox="0 0 24 24" width={tamanho} height={tamanho} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      {PROPRIOS[nome as keyof typeof PROPRIOS]}
    </svg>
  );

export const ICONE_CATEGORIA_PRAZO: Record<CategoriaPrazo, NomeIconePrazos> = {
  cumprimento: 'cat-expedicao',
  decurso: 'ampulheta',
  mle: 'cat-mle',
  sisbajud: 'cat-sisbajud',
  pesquisas: 'cat-pesquisas',
  obs: 'notas',
};
