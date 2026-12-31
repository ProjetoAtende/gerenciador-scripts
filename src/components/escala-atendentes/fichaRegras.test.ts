import { expect, it } from 'vitest';
import { aniversarioBr, dizerHome, fichaVazia, lerAniversario, proximosAniversarios, UPJS_ORIGEM } from './fichaRegras';

it('lê o aniversário com ou sem o ano', () => {
  expect(['25/8', '25/08/1990', '29/02', ' '].map(lerAniversario)).toEqual(['08-25', '1990-08-25', '02-29', null]);
  expect(['29/02/1985', '31/04', '25-8', '25/08/90', '00/10'].map(lerAniversario)).toEqual(Array(5).fill(undefined));
  expect([aniversarioBr('1990-08-25'), aniversarioBr('08-25'), aniversarioBr(null)]).toEqual(['25/08/1990', '25/08', '']);
});
it('próximos aniversários atravessam o ano', () => {
  const f = (pessoa: number, aniversario: string) => ({ ...fichaVazia(pessoa), aniversario });
  const lista = [f(1, '1990-01-05'), f(2, '12-31'), f(3, '12-30'), f(4, '03-01'), fichaVazia(5)];
  expect(proximosAniversarios(lista, '2026-12-31')).toEqual([{ pessoa: 2, dia: '2026-12-31' }, { pessoa: 1, dia: '2027-01-05' }]);
  expect(proximosAniversarios([f(1, '02-29')], '2027-02-20')).toEqual([{ pessoa: 1, dia: '2027-03-01' }]);
});
it('textos', () => {
  expect([null, [], [1, 5], [1, 2, 3, 4, 5]].map(dizerHome)).toEqual([null, 'Sem home office', 'Home office: segunda, sexta', 'Home office: todos os dias']);
  expect(UPJS_ORIGEM).toHaveLength(9);
  expect(UPJS_ORIGEM[5]).toBe('UPJ VI (1.ª a 5.ª Varas Cíveis)');
});
