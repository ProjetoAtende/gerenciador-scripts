import { describe, expect, it } from 'vitest';
import type { PontoSemana } from '../../services/prazosUpjsService';
import { escala, indexar, ITENS_GRAFICO, notaSemLinha, projetar, semanasDosPontos, sentido, serieDe, sextaDe, somarDias, tendencia, type PontoSerie } from './prazosSeries';
import { ITENS } from './prazosRegras';

const ponto = (semana: string, dias: number | null, txt = 'Suspenso'): PontoSemana => ({
  upj_id: 'u',
  item: 'decurso',
  semana,
  dia: somarDias(semana, -2),
  dias,
  prazo: dias === null ? { f: 'outros', txt } : { f: 'data', data: somarDias(semana, -2 - dias) },
});
const serie = (...valores: (number | null)[]): PontoSerie[] => {
  const pontos = valores.map((v, k) => ponto(somarDias('2027-01-01', 7 * k), v)).filter((p) => p.dias !== null);
  return serieDe(indexar(pontos), 'u', 'decurso', valores.map((_, k) => somarDias('2027-01-01', 7 * k)));
};

describe('semanas', () => {
  it('terminam na sexta-feira, como no banco', () => {
    expect(['2027-01-18', '2027-01-22', '2027-01-23', '2027-01-24', '2026-12-28'].map(sextaDe)).toEqual(['2027-01-22', '2027-01-22', '2027-01-29', '2027-01-29', '2027-01-01']);
  });
  it('vão do primeiro informe até hoje, sem pular as vazias', () => {
    expect(semanasDosPontos([ponto('2027-01-08', 3), ponto('2026-12-25', 1)], '2027-01-18')).toEqual(['2026-12-25', '2027-01-01', '2027-01-08', '2027-01-15', '2027-01-22']);
    expect(semanasDosPontos([], '2027-01-18')).toEqual([]);
  });
  it('mostram todos os prazos do aplicativo', () => expect(ITENS_GRAFICO.map((i) => i.id)).toEqual(ITENS.map((i) => i.id)));
});

describe('nota de série sem linha', () => {
  const semanas = ['2027-01-01', '2027-01-08', '2027-01-15', '2027-01-22'];
  const nota = (...p: PontoSemana[]) => notaSemLinha(serieDe(indexar(p), 'u', 'decurso', semanas));
  it('distingue sem informe, sempre em texto e interrompida', () => {
    expect(nota()).toBe('sem informe no período');
    expect(nota(ponto('2027-01-01', null, 'Feito pelo Gabinete'))).toBe('Feito pelo Gabinete');
    expect(nota(ponto('2027-01-01', 5), ponto('2027-01-08', null), ponto('2027-01-22', null))).toBe('Suspenso desde 06/01/2027');
    expect(nota(ponto('2027-01-01', null), ponto('2027-01-08', 5))).toBeNull();
  });
});

describe('tendência', () => {
  it('reta exata, mesmo com semana sem informe', () => {
    const t = tendencia(serie(10, 12, null, 16, 18), 'reta');
    expect(t?.ritmo).toBeCloseTo(2);
    expect(t?.r2).toBeCloseTo(1);
    expect(t?.valor(6)).toBeCloseTo(22);
    expect(t?.semanas).toBe(4);
  });
  it('curva exata, com o ritmo mais recente', () => {
    const t = tendencia(serie(1, 2, 5, 10, 17), 'curva');
    expect(t?.valor(5)).toBeCloseTo(26);
    expect(t?.ritmo).toBeCloseTo(8);
  });
  it('precisa de 3 semanas na reta e 4 na curva', () => {
    expect(tendencia(serie(1, null, 2), 'reta')).toBeNull();
    expect(tendencia(serie(1, 2, 3), 'curva')).toBeNull();
    expect(tendencia([], 'reta')).toBeNull();
  });
  it('valor constante não tem qualidade de ajuste', () => expect(tendencia(serie(5, 5, 5), 'reta')).toMatchObject({ r2: null }));
  it('até meio dia por semana é estável', () => expect([0.5, 0.51, -0.5, -0.51].map(sentido)).toEqual(['igual', 'sobe', 'igual', 'desce']));
});

describe('projeção', () => {
  it('calcula os dias, o item mais antigo e quando a fila fica em dia', () => {
    const t = tendencia(serie(20, 18, 16, 14), 'reta')!;
    expect(projetar(t, 'reta', 14, '2027-02-05')).toEqual({ dias: 10, maisAntigo: '2027-01-26', emDia: '2027-03-12', alertas: [] });
    expect(projetar(t, 'reta', 14, '2027-04-02').dias).toBe(0);
  });
  it('alerta sobre oscilação, distância, curva e valor parado', () => {
    expect(projetar(tendencia(serie(5, 30, 2, 28, 6), 'reta')!, 'reta', 6, '2027-02-12').alertas[0]).toContain('oscilaram');
    expect(projetar(tendencia(serie(5, 5, 5, 5), 'curva')!, 'curva', 5, '2027-12-31').alertas).toHaveLength(3);
  });
  it('não promete data quando a espera não cai', () => expect(projetar(tendencia(serie(1, 2, 3), 'reta')!, 'reta', 3, '2027-02-12').emDia).toBeNull());
});

it('eixo com divisões redondas', () => {
  expect(escala(0)).toEqual({ passo: 1, topo: 1 });
  expect(escala(63)).toEqual({ passo: 20, topo: 80 });
  expect(escala(7)).toEqual({ passo: 2, topo: 8 });
});
