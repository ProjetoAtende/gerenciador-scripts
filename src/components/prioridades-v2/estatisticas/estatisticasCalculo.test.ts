import { describe, expect, it } from 'vitest';
import type { AnotacaoEstatistica, FatoEstatistica, LinhaMensal } from '../../../services/prioridadesEstatisticasService';
import {
  atalhosDePeriodo,
  atendimentosDoPeriodo,
  formatarDuracao,
  indexarAnotacoes,
  itensDoTipo,
  mesesEntre,
  ordenarTaxas,
  percentual,
  porAtendente,
  porCategoria,
  porTipo,
  porUpj,
  porVara,
  regressaoLinear,
  resumoTempo,
  serieMensal,
  tempoMedioMensal,
  taxasPorAtendente,
  tempoPorUpj,
} from './estatisticasCalculo';

function anot(id: number, extra: Partial<AnotacaoEstatistica> = {}): AnotacaoEstatistica {
  return {
    id,
    processo: '40000011120268260100',
    data_anotacao: '2026-11-03T12:00:00Z',
    criador_id: 'u1',
    criador_nome: 'Ana',
    criador_perfil: 'atendente',
    upj_id: 'upj9',
    vara: 13,
    tipo_prioridade: 'prazo-excedido',
    categoria: 'mle',
    status: 'upj-resolvida',
    urgentissima: false,
    reiterada: false,
    ...extra,
  };
}

function fato(anotacao_id: number, tipo: FatoEstatistica['tipo'], extra: Partial<FatoEstatistica> = {}): FatoEstatistica {
  return { anotacao_id, tipo, detalhe: null, quando: '2026-11-04T12:00:00Z', horas: null, horas_leitura: null, ...extra };
}

const anotacoes = [
  anot(1),
  anot(2, { criador_id: 'u2', criador_nome: 'Bruno', vara: 11 }),
  anot(3, { criador_id: 'u2', criador_nome: 'Bruno', upj_id: 'upj6', vara: null, tipo_prioridade: 'urgente' }),
  anot(4, { criador_id: 'u3', criador_nome: 'Carla', criador_perfil: 'gestor', vara: 13 }),
];
const porId = indexarAnotacoes(anotacoes);
const eventos: FatoEstatistica[] = [
  fato(1, 'aprovada'),
  fato(2, 'aprovada'),
  fato(3, 'aprovada'),
  fato(4, 'criada', { detalhe: 'direta' }),
  fato(4, 'encaminhada'),
];
const upjs = [
  { id: 'upj6', rotulo: 'UPJ VI' },
  { id: 'upj8', rotulo: 'UPJ VIII' },
  { id: 'upj9', rotulo: 'UPJ IX' },
];

describe('rankings', () => {
  const aprovadas = itensDoTipo(eventos, porId, 'aprovada');

  it('por atendente: do maior para o menor, com o perfil', () => {
    expect(porAtendente(aprovadas)).toEqual([
      { chave: 'u2', rotulo: 'Bruno', complemento: 'Atendente', n: 2 },
      { chave: 'u1', rotulo: 'Ana', complemento: 'Atendente', n: 1 },
    ]);
  });

  it('por tipo de prioridade, com o rótulo do catálogo', () => {
    const r = porTipo(aprovadas, (c) => ({ 'prazo-excedido': 'Prazo excedido', urgente: 'Consta URGENTE' })[c] ?? c);
    expect(r.map((l) => [l.rotulo, l.n])).toEqual([
      ['Prazo excedido', 2],
      ['Consta URGENTE', 1],
    ]);
  });

  it('por UPJ: todas as UPJs aparecem, inclusive com zero', () => {
    expect(porUpj(aprovadas, upjs).map((l) => [l.rotulo, l.n])).toEqual([
      ['UPJ IX', 2],
      ['UPJ VI', 1],
      ['UPJ VIII', 0],
    ]);
  });

  it('por Vara: as 5 Varas da UPJ e a linha "Vara a confirmar"', () => {
    const daUpj9 = aprovadas.filter((i) => i.anotacao.upj_id === 'upj9');
    expect(porVara(daUpj9, [11, 12, 13, 14, 15]).map((l) => [l.rotulo, l.n])).toEqual([
      ['11.ª Vara Cível', 1],
      ['13.ª Vara Cível', 1],
      ['12.ª Vara Cível', 0],
      ['14.ª Vara Cível', 0],
      ['15.ª Vara Cível', 0],
    ]);
    expect(porVara(aprovadas.filter((i) => i.anotacao.upj_id === 'upj6')).map((l) => l.rotulo)).toEqual(['Vara a confirmar']);
  });

  it('filtra as diretas do Gestor', () => {
    expect(itensDoTipo(eventos, porId, 'criada', (i) => i.fato.detalhe === 'direta')).toHaveLength(1);
  });
});

describe('tempos', () => {
  it('média, mediana e máximo, ignorando vazios', () => {
    expect(resumoTempo([4, null, 10, 1])).toEqual({ n: 3, media: 5, mediana: 4, maximo: 10 });
    expect(resumoTempo([2, 4]).mediana).toBe(3);
    expect(resumoTempo([])).toEqual({ n: 0, media: null, mediana: null, maximo: null });
  });

  it('tempo por UPJ: do menor para o maior; UPJ sem resposta vai para o fim', () => {
    const respostas = [
      { fato: fato(1, 'resposta_upj', { horas: 30, horas_leitura: 5, detalhe: 'resolvida' }), anotacao: anot(1) },
      { fato: fato(2, 'resposta_upj', { horas: 10, horas_leitura: 3, detalhe: 'retornada' }), anotacao: anot(2) },
      { fato: fato(3, 'resposta_upj', { horas: 8, horas_leitura: null, detalhe: 'rejeitada' }), anotacao: anot(3, { upj_id: 'upj6' }) },
    ];
    const r = tempoPorUpj(respostas, upjs);
    expect(r.map((l) => [l.rotulo, l.resposta.media])).toEqual([
      ['UPJ VI', 8],
      ['UPJ IX', 20],
      ['UPJ VIII', null],
    ]);
    expect(r[1]).toMatchObject({ resolvidas: 1, retornadas: 1, rejeitadas: 0, leitura: { media: 4 } });
  });

  it('duração em horas com expediente', () => {
    expect(formatarDuracao(9.75)).toBe('9,8 h');
    expect(formatarDuracao(53)).toBe('2 d 5 h');
    expect(formatarDuracao(48)).toBe('2 d');
    expect(formatarDuracao(null)).toBe('—');
  });
});

describe('percentuais e atendimentos', () => {
  it('percentual com base zero ou vazia fica sem valor', () => {
    expect(percentual(25, 200)).toBe(12.5);
    expect(percentual(5, 0)).toBeNull();
    expect(percentual(5, null)).toBeNull();
  });

  it('soma os meses gravados só quando o período cobre meses inteiros', () => {
    const gravados = [
      { mes: '2026-10-01', quantidade: 900 },
      { mes: '2026-11-01', quantidade: 1100 },
    ];
    expect(atendimentosDoPeriodo(gravados, '2026-10-01', '2026-11-30').soma).toBe(2000);
    expect(atendimentosDoPeriodo(gravados, '2026-11-01', '2026-11-15').soma).toBeNull();
    const faltando = atendimentosDoPeriodo(gravados, '2026-11-01', '2026-12-31');
    expect(faltando.soma).toBeNull();
    expect(faltando.faltando).toEqual(["2026-12-01"]);
    expect(atendimentosDoPeriodo(gravados, "2026-12-01", "2026-12-06").inteiros).toBe(false);
  });
});

describe('períodos e meses', () => {
  it('atalhos a partir de um domingo (06/12/2026)', () => {
    const a = Object.fromEntries(atalhosDePeriodo(new Date(2026, 11, 6)).map((x) => [x.rotulo, [x.inicio, x.fim]]));
    expect(a['Esta semana']).toEqual(['2026-11-30', '2026-12-06']);
    expect(a['Semana passada']).toEqual(['2026-11-23', '2026-11-29']);
    expect(a['Este mês']).toEqual(['2026-12-01', '2026-12-06']);
    expect(a['Mês passado']).toEqual(['2026-11-01', '2026-11-30']);
  });

  it('meses entre duas datas, inclusive na virada do ano', () => {
    expect(mesesEntre('2026-11-15', '2027-02-03')).toEqual(['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01']);
  });
});

describe('mensal', () => {
  const linhas: LinhaMensal[] = [
    { mes: '2026-10-01', upj_id: 'upj9', tipo: 'resolvida', n: 10, soma_horas: null, n_horas: 0, soma_leitura: null, n_leitura: 0 },
    { mes: '2026-10-01', upj_id: 'upj6', tipo: 'resolvida', n: 5, soma_horas: null, n_horas: 0, soma_leitura: null, n_leitura: 0 },
    { mes: '2026-11-01', upj_id: 'upj9', tipo: 'resolvida', n: 12, soma_horas: null, n_horas: 0, soma_leitura: null, n_leitura: 0 },
    { mes: '2026-11-01', upj_id: 'upj9', tipo: 'resposta_upj', n: 4, soma_horas: 40, n_horas: 4, soma_leitura: 8, n_leitura: 2 },
    { mes: '2026-11-01', upj_id: 'upj6', tipo: 'resposta_upj', n: 1, soma_horas: 30, n_horas: 1, soma_leitura: null, n_leitura: 0 },
  ];
  const meses = ['2026-10-01', '2026-11-01', '2026-12-01'];

  it('soma as UPJs ou filtra uma; mês sem dado fica com zero', () => {
    expect(serieMensal(linhas, meses, ['resolvida']).map((p) => p.resolvida)).toEqual([15, 12, 0]);
    expect(serieMensal(linhas, meses, ['resolvida'], 'upj6').map((p) => p.resolvida)).toEqual([5, 0, 0]);
  });

  it('tempo médio mensal ponderado pelo número de respostas', () => {
    expect(tempoMedioMensal(linhas, meses, 'resposta_upj').map((p) => p.valor)).toEqual([null, 14, null]);
    expect(tempoMedioMensal(linhas, meses, 'resposta_upj', 'leitura').map((p) => p.valor)).toEqual([null, 4, null]);
  });

  it('tendência linear com R²', () => {
    const t = regressaoLinear([10, 20, 30, null]);
    expect(t?.estimar(3)).toBeCloseTo(40);
    expect(t?.r2).toBeCloseTo(1);
    expect(regressaoLinear([5])).toBeNull();
  });
});

describe('por categoria e por atendente (%)', () => {
  it('categoria com o rótulo do app; sem categoria vira "Sem categoria"', () => {
    const itens = [
      { fato: fato(1, 'aprovada'), anotacao: anot(1, { categoria: 'mle' }) },
      { fato: fato(2, 'aprovada'), anotacao: anot(2, { categoria: 'mle' }) },
      { fato: fato(3, 'aprovada'), anotacao: anot(3, { categoria: 'sisbajud' }) },
      { fato: fato(4, 'aprovada'), anotacao: anot(4, { categoria: null }) },
    ];
    expect(porCategoria(itens).map((l) => [l.rotulo, l.n])).toEqual([
      ['MLE', 2],
      ['Sem categoria', 1],
      ['Sisbajud', 1],
    ]);
  });

  it('taxas por atendente sobre as criadas no período, ordenadas pela taxa escolhida', () => {
    const coorte = [
      { anotacao_id: 1, aprovada: true, devolvida: false, reprovada: false },
      { anotacao_id: 2, aprovada: true, devolvida: true, reprovada: false },
      { anotacao_id: 3, aprovada: false, devolvida: true, reprovada: true },
      { anotacao_id: 99, aprovada: true, devolvida: false, reprovada: false }, // sem dados: ignorada
    ];
    const linhas = taxasPorAtendente(coorte, porId);
    const bruno = linhas.find((l) => l.rotulo === 'Bruno')!;
    expect(bruno).toMatchObject({ criadas: 2, aprovada: 1, devolvida: 2, reprovada: 1, em_conferencia: 0 });
    expect(ordenarTaxas(linhas, 'aprovada').map((l) => l.rotulo)).toEqual(['Ana', 'Bruno']);
    expect(ordenarTaxas(linhas, 'devolvida').map((l) => l.rotulo)).toEqual(['Bruno', 'Ana']);
  });
});
