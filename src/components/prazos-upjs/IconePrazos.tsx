import React from 'react';
import { Icone } from '../prioridades-v2/Icone';
import { ICONES, type NomeIcone } from '../prioridades-v2/icones';
import type { CategoriaPrazo } from './prazosRegras';

/** Desenhados para Prazos das UPJs e Contatos de Magistrados (traço de 24 x 24). */
const PROPRIOS = {
  balanca: <path d="M12 3v17M7 20.5h10M4 6.5h16M4 6.5 1.5 13a3 3 0 0 0 5.5 0zM20 6.5 17.5 13a3 3 0 0 0 5 0z" />,
  ampulheta: <path d="M6 3h12M6 21h12M7.5 3v3.500L12 12l4.500-5.500V3M7.500 21v-3.500L12 12l4.500 5.500V21" />,
  impressora: <path d="M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z" />,
  lapis: <path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" />,
  calendario: <path d="M4 6h16v14H4zM4 10.500h16M8 3v5M16 3v5M8 14.500h3M8 17h6" />,
  email: <path d="M3 5.500h18v13H3zM3.500 6.500 12 13l8.500-6.500" />,
  sala: <path d="M5 21V3h11v18M3 21h18M16 6h3v15M12.500 12v1" />,
  martelo: <path d="m13 4 6 6M10.500 6.500l6 6M14.500 5.500l-5 5 3 3 5-5M11 12l-7 7M12 21h9" />,
  reporte: <path d="M4 4h16v12H9.500L5 20v-4H4zM12 7v4M12 13.300v.1" />,
  mais: <path d="M12 5v14M5 12h14" />,
  informe: <path d="M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 11v5.500M12 7.500v.1" />,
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
