import { describe, expect, it } from 'vitest';
import { completo, dataRef, ehFuturo, maisAntigo, mesesRecentes, semanasDoMes, situacaoAtualizacao, textoPrazo, type Prazo } from './prazosRegras';

const HOJE = '2027-03-10';

describe('contas de data (iguais às do banco: teste-v3-pacote-4.sql)', () => {
  it.each<[Prazo, string | null]>([
    [{ f: 'emdia' }, '2027-03-10'],
    [{ f: 'data', data: '2026-12-07' }, '2026-12-07'],
    [{ f: 'mes', mes: '2026-11' }, '2026-11-01'],
    [{ f: 'quinzena', n: 1, mes: '2026-11' }, '2026-11-01'],
    [{ f: 'quinzena', n: 2, mes: '2027-02' }, '2027-02-16'],
    [{ f: 'semana', n: 1, mes: '2026-11' }, '2026-11-01'],
    [{ f: 'semana', n: 4, mes: '2027-02' }, '2027-02-22'],
    [{ f: 'semana', n: 5, mes: '2026-12' }, '2026-12-29'],
    [{ f: 'outros', txt: 'Suspenso' }, null],
  ])('%j vale %s', (p, esperado) => {
    expect(completo(p)).toBe(true);
    expect(dataRef(p, HOJE)).toBe(esperado);
  });

  it('fevereiro só tem a 5.ª semana em ano bissexto', () => {
    expect(semanasDoMes('2027-02')).toBe(4);
    expect(semanasDoMes('2028-02')).toBe(5);
    expect(completo({ f: 'semana', n: 5, mes: '2027-02' })).toBe(false);
  });

  it('recusa data posterior ao dia do informe', () => {
    expect(ehFuturo({ f: 'data', data: '2027-03-11' }, HOJE)).toBe(true);
    expect(ehFuturo({ f: 'quinzena', n: 2, mes: '2027-03' }, HOJE)).toBe(true);
    expect(ehFuturo({ f: 'mes', mes: '2027-03' }, HOJE)).toBe(false);
    expect(ehFuturo({ f: 'emdia' }, HOJE)).toBe(false);
  });

  it('nos desdobramentos vale o mais antigo; sem datas, o primeiro', () => {
    const l = (prazo: Prazo) => ({ plat: 'SAJ', tipo: '', prazo });
    expect(maisAntigo([l({ f: 'outros', txt: 'x' }), l({ f: 'data', data: '2026-10-15' }), l({ f: 'data', data: '2026-09-14' })], HOJE)).toEqual({ f: 'data', data: '2026-09-14' });
    expect(maisAntigo([l({ f: 'outros', txt: 'x' }), l({ f: 'outros', txt: 'y' })], HOJE).txt).toBe('x');
  });
});

describe('textos', () => {
  it.each<[Prazo, string, string]>([
    [{ f: 'emdia' }, 'Em Dia', 'Em Dia'],
    [{ f: 'semana', n: 1, mes: '2026-11' }, '1.ª semana de novembro/2026', '1.ª sem. nov/26'],
    [{ f: 'quinzena', n: 2, mes: '2026-11' }, '2.ª quinzena de novembro/2026', '2.ª quinz. nov/26'],
    [{ f: 'mes', mes: '2026-11' }, 'Novembro/2026', 'Nov/26'],
  ])('%j', (p, longo, curto) => {
    expect(textoPrazo(p)).toBe(longo);
    expect(textoPrazo(p, true)).toBe(curto);
  });

  it('meses do atual para trás, passando pela virada do ano', () => {
    expect(mesesRecentes('2027-01-18', 3)).toEqual(['2027-01', '2026-12', '2026-11']);
  });

  it('indicador muda depois de 7 e de 14 dias', () => {
    expect(['2027-03-03', '2027-03-02', '2027-02-24', '2027-02-23', null].map((d) => situacaoAtualizacao(d, HOJE).cor)).toEqual(['verde', 'amarelo', 'amarelo', 'vermelho', 'vermelho']);
  });
});
