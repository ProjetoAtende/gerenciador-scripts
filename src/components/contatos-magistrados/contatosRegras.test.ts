import { describe, expect, it } from 'vitest';
import {
  atendimento, campoPelaMetade, comparar, diaSemSubstituto, erroDaSubstituicao, limparSubstituto, situacao, substitutoVazio, textoDaVaga, titularNoDia,
  type Cadastro, type FormularioSubstituicao, type Substituicao, type Substituto, type Titular,
} from './contatosRegras';
import { linhasDaVara } from './TelaImpressao';

const T: Titular = { trat: 'Dra.', nome: 'Alice Fictícia', responde: false, email: 'gaba@exemplo.jus.br', sala: '1230', dias: ['SEG'], obs: 'Nota interna', campos: [{ r: 'Ramal', v: '1' }] };
const sub = (p: Partial<Substituto>): Substituto => ({ ...substitutoVazio(), trat: 'Dr.', nome: 'Rafael Modelo', dias: ['TER'], ...p });
const subst = (p: Partial<Substituicao>): Substituicao => ({ id: 1, vara: 5, vaga: 'I', inicio: '2027-01-11', fim: '2027-01-30', lista: [sub({})], por: null, ...p });
const cadastro = (substituicoes: Substituicao[] = []): Cadastro => ({
  alteracoes: [
    // Fora de ordem de propósito: a agendada foi incluída antes da correção.
    { id: 2, vara: 5, vaga: 'I', inicio: '2027-02-01', dados: { sala: '1300' } },
    { id: 1, vara: 5, vaga: 'I', inicio: '2026-11-29', dados: T },
    { id: 3, vara: 5, vaga: 'I', inicio: '2027-01-18', dados: { email: 'novo@exemplo.jus.br' } },
  ],
  substituicoes,
});
const form = (p: Partial<FormularioSubstituicao>): FormularioSubstituicao => ({ vara: 5, vaga: 'I', inicio: '2027-03-01', fim: '2027-03-12', semTermino: false, lista: [sub({})], ...p });

describe('quem atende', () => {
  it('soma as alterações até o dia, sem a agendada desfazer a correção', () => {
    const c = cadastro();
    expect(titularNoDia(c, 5, 'I', '2026-11-28')).toBeNull();
    expect(titularNoDia(c, 5, 'I', '2027-01-17')?.email).toBe('gaba@exemplo.jus.br');
    expect(titularNoDia(c, 5, 'I', '2027-01-18')).toMatchObject({ email: 'novo@exemplo.jus.br', sala: '1230' });
    expect(titularNoDia(c, 5, 'I', '2027-02-01')).toMatchObject({ email: 'novo@exemplo.jus.br', sala: '1300' });
    expect(titularNoDia(c, 5, 'II', '2027-02-01')).toBeNull();
  });
  it('o substituto entra no primeiro dia e sai depois do último', () => {
    const c = cadastro([subst({})]);
    expect(['2027-01-10', '2027-01-11', '2027-01-30', '2027-01-31'].map((d) => atendimento(c, 5, 'I', d).ativos.length)).toEqual([0, 1, 1, 0]);
    expect(atendimento(cadastro([subst({ fim: '' })]), 5, 'I', '2030-01-01').ativos).toHaveLength(1);
  });
  it('respeita o período próprio de cada substituto', () => {
    const c = cadastro([subst({ lista: [sub({ fim: '2027-01-15' }), sub({ nome: 'Lúcia Modelo', ini: '2027-01-18' })] })]);
    expect(atendimento(c, 5, 'I', '2027-01-15').ativos.map((s) => s.nome)).toEqual(['Rafael Modelo']);
    expect(atendimento(c, 5, 'I', '2027-01-16')).toMatchObject({ ativos: [], substituicao: { id: 1 } });
    expect(atendimento(c, 5, 'I', '2027-01-18').ativos.map((s) => s.nome)).toEqual(['Lúcia Modelo']);
  });
  it('classifica a situação pelo dia', () => {
    expect(['2027-01-10', '2027-01-11', '2027-01-30', '2027-01-31'].map((d) => situacao(subst({}), d))).toEqual(['programada', 'vigor', 'vigor', 'encerrada']);
  });
  it('"Copiar tudo" usa o contato que o Atendente deve ver', () => {
    const texto = textoDaVaga(cadastro([subst({ lista: [sub({ salaTit: false, sala: '99', crit: 'final 0 a 4' })] })]), 5, 'I', '2027-01-18');
    expect(texto).toContain('Dr. Rafael Modelo (respondendo por Dra. Alice Fictícia até 30/01/2027; final 0 a 4)');
    expect(texto).toContain('E-mail: novo@exemplo.jus.br\nSala: 99\nPresencial: TER');
  });
});

describe('atualizar contato', () => {
  it('compara e envia só os campos que mudaram', () => {
    const { mudancas, dados } = comparar('I', T, { ...T, nome: ' Alice  Fictícia ', email: 'GABA@exemplo.jus.br', sala: '1255', dias: ['SEG', 'QUA'], campos: [...T.campos, { r: '', v: '' }] });
    expect(mudancas.map((m) => `${m.rotulo}: ${m.antes} > ${m.agora}`)).toEqual(['Sala: 1230 > 1255', 'Dias presenciais: SEG > SEG, QUA']);
    expect(dados).toEqual({ sala: '1255', dias: ['SEG', 'QUA'] });
    expect(comparar('I', T, { ...T, trat: 'Dr.' }).mudancas).toHaveLength(1);
    expect(campoPelaMetade([{ r: 'Ramal', v: ' ' }])).toBe(true);
  });
});

describe('substituição', () => {
  const c = cadastro([subst({}), subst({ id: 2, inicio: '2027-04-01', fim: '' })]);
  it.each([
    [{}, ''],
    [{ inicio: '' }, 'início'],
    [{ fim: '' }, 'término'],
    [{ fim: '2027-02-01' }, 'antes do início'],
    [{ inicio: '2027-01-30' }, 'Já existe'],
    [{ semTermino: true }, 'Já existe'],
    [{ inicio: '2028-01-01', fim: '2028-01-02' }, 'Já existe'],
    [{ inicio: '2027-01-15', fim: '2027-01-20', vaga: 'II' as const }, ''],
    [{ lista: [sub({ nome: ' ' })] }, 'nome'],
    [{ lista: [sub({ emailTit: false, email: 'x' })] }, 'e-mail'],
    [{ lista: [sub({ fim: '2027-03-13' })] }, 'caber'],
    [{ lista: [sub({ ini: '2027-02-28' })] }, 'caber'],
    [{ lista: [sub({ ini: '2027-03-10', fim: '2027-03-09' })] }, 'caber'],
  ])('%j', (parte, esperado) => {
    const erro = erroDaSubstituicao(c, form(parte), null);
    if (esperado) expect(erro).toContain(esperado);
    else expect(erro).toBe('');
  });
  it('ao alterar, não colide com ela mesma', () => {
    expect(erroDaSubstituicao(c, form({ inicio: '2027-01-11', fim: '2027-02-05' }), 1)).toBe('');
  });
  it('acha o dia útil sem substituto e ignora o fim de semana', () => {
    const lista = (a: string, b: string) => [sub({ fim: a }), sub({ ini: b })];
    expect(diaSemSubstituto(form({ lista: lista('2027-03-05', '2027-03-08') }))).toBe(''); // sexta e segunda
    expect(diaSemSubstituto(form({ lista: lista('2027-03-04', '2027-03-08') }))).toBe('2027-03-05');
    expect(diaSemSubstituto(form({ semTermino: true, lista: [sub({ fim: '2027-03-05' })] }))).toBe('2027-03-08');
    expect(diaSemSubstituto(form({ semTermino: true }))).toBe('');
  });
  it('não leva o e-mail nem a sala escondidos quando valem os do titular', () => {
    expect(limparSubstituto(sub({ email: 'velho@exemplo.jus.br', sala: '1' }))).toMatchObject({ email: '', sala: '' });
  });
});

describe('PDF público', () => {
  it('traz substituto, prazo e divisão do trabalho, sem sala, observações nem campos personalizados', () => {
    const c = cadastro([subst({ lista: [sub({ crit: 'final 0 a 4', obs: 'Reservado', salaTit: false, sala: '77' }), sub({ nome: 'Lúcia Modelo', emailTit: false, email: 'l@exemplo.jus.br' })] })]);
    const linhas = linhasDaVara(c, 5, '2027-01-18');
    expect(linhas.map((l) => [l.vaga, l.nome, l.nota, l.email])).toEqual([
      ['I', 'Rafael Modelo', '(respondendo por Alice Fictícia até 30/01/2027; final 0 a 4)', 'novo@exemplo.jus.br'],
      ['', 'Lúcia Modelo', '(respondendo por Alice Fictícia até 30/01/2027)', 'l@exemplo.jus.br'],
      ['II', '—', '', ''],
    ]);
    expect(JSON.stringify([linhas, linhasDaVara(c, 5, '2027-02-10')])).not.toMatch(/Reservado|Nota interna|Ramal|"77"|1230|1300/);
  });
});
