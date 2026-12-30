/** Categoria da anotação (direcionamento UPJ). */
export type CategoriaAnotacao =
  | 'mle'
  | 'sisbajud'
  | 'pesquisas'
  | 'cadastro'
  | 'expedicao'
  | 'movimentacao'
  | 'publicacao'
  | 'email'
  | 'fisicos'
  | 'audiencias';

export interface CategoriaAnotacaoDef {
  codigo: CategoriaAnotacao;
  label: string;
  /** Nome abreviado, para os quadros em que o nome inteiro não cabe. */
  labelCurto?: string;
  dica: string;
}

/** Na ordem dos quadros (definida pelo Celso em 29/12/2026): cinco por linha. */
export const CATEGORIAS_ANOTACAO: CategoriaAnotacaoDef[] = [
  { codigo: 'mle', label: 'MLE', dica: 'Levantamentos e transferências de valores' },
  { codigo: 'sisbajud', label: 'Sisbajud', dica: 'Bloqueios e desbloqueios de valores' },
  { codigo: 'pesquisas', label: 'Pesquisas', dica: 'Infojud, Renajud, Serasajud, Petrus, Arisp/ONR etc.' },
  { codigo: 'expedicao', label: 'Expedição', dica: 'Cartas, mandados, ofícios etc.' },
  { codigo: 'movimentacao', label: 'Movimentação', labelCurto: 'Movim.', dica: 'Desarquivamento, redistribuição etc.' },
  { codigo: 'publicacao', label: 'Publicação', labelCurto: 'Public.', dica: 'Falhas, pendências etc.' },
  { codigo: 'cadastro', label: 'Cadastro', dica: 'Inclusão de partes, exclusão de advogados etc.' },
  { codigo: 'email', label: 'E-mail', dica: 'Respostas a ofícios, nomeações de peritos e outras mensagens enviadas ao e-mail da UPJ' },
  { codigo: 'fisicos', label: 'Físicos', dica: 'Processos físicos: desarquivamento, consulta etc.' },
  { codigo: 'audiencias', label: 'Audiências', dica: 'Links de sala virtual, cancelamentos etc.' },
];

export const CODIGOS_CATEGORIA: CategoriaAnotacao[] = CATEGORIAS_ANOTACAO.map((c) => c.codigo);

export function rotuloCategoria(codigo: CategoriaAnotacao | null | undefined): string {
  if (!codigo) return '—';
  return CATEGORIAS_ANOTACAO.find((c) => c.codigo === codigo)?.label ?? codigo;
}

export function categoriaValida(codigo: string): codigo is CategoriaAnotacao {
  return (CODIGOS_CATEGORIA as string[]).includes(codigo);
}
