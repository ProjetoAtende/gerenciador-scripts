import { describe, expect, it } from 'vitest';
import { conferir, criarEscala, dizerPeriodo, livre, ultimoDia, somarMes, type DadosEscala, type Evento, type Formulario } from './escalaRegras';
import { abasEscala } from './escalaSaida';

// 18/01/2027 é segunda-feira.
const HOJE = '2027-01-18';
const ev = (id: number, pessoa: number, tipo: Evento['tipo'], ini: string, fim: string | null = ini, h1: number | null = null, h2: number | null = null): Evento => ({ id, pessoa, tipo, ini, fim, h1, h2 });
const dados = (eventos: Evento[], extra: Partial<DadosEscala> = {}): DadosEscala => ({
  papel: 'gestor', hoje: HOJE, desde: '2026-01-01', minimo: 2, equipe: 'e', equipes: [],
  pessoas: [1, 2, 3].map((id) => ({ id, nome: `Pessoa ${id}`, naEquipe: true, fora: [] })),
  eventos: [...[1, 2, 3].flatMap((p) => [ev(p * 10, p, 'expediente', '2026-01-05', null, 540, 1020), ev(p * 10 + 1, p, 'almoco', '2026-01-05', null, 720, 780)]), ...eventos],
  semExpediente: { '2027-01-25': 'Aniversário de São Paulo' }, atendimentos: { [HOJE]: [100, 20] }, ...extra,
});
const as = (e: ReturnType<typeof criarEscala>, dia: string, m: number) => e.dia(dia).porHora[e.faixas.indexOf(m)];

describe('disponibilidade', () => {
  it('ausência do dia inteiro tira do dia; consulta, atraso e almoço tiram só as horas', () => {
    const e = criarEscala(dados([ev(1, 1, 'ferias', '2027-01-15', '2027-01-20'), ev(2, 2, 'consulta', HOJE, HOJE, 840, 900), ev(3, 3, 'atraso', HOJE, HOJE, null, 600)]));
    expect(e.dia(HOJE).trabalham).toBe(2);
    expect([540, 600, 720, 780, 840, 900, 1020].map((m) => as(e, HOJE, m))).toEqual([1, 2, 0, 2, 1, 2, 0]);
    expect(e.dia(HOJE).situacoes).toEqual({ ferias: 1, consulta: 1, atraso: 1 });
    expect(e.dia(HOJE).menor).toEqual({ n: 0, as: 720 });
    expect(e.dia('2027-01-21').trabalham).toBe(3);
  });
  it('o horário novo não muda o passado, e o temporário devolve o anterior', () => {
    const e = criarEscala(dados([ev(1, 1, 'expediente', '2027-01-20', null, 660, 1140), ev(2, 1, 'expediente', '2027-01-26', '2027-01-27', 780, 1020), ev(3, 2, 'expediente', '2026-01-05', '2026-01-06', 600, 660)]));
    expect(e.jornada(1, '2027-01-19').exp).toEqual([540, 1020]);
    expect(e.jornada(1, '2027-01-20').exp).toEqual([660, 1140]);
    expect(e.jornada(1, '2027-01-27').exp).toEqual([780, 1020]);
    expect(e.jornada(1, '2027-01-28').exp).toEqual([660, 1140]);
    expect(e.jornada(2, '2026-01-05').exp).toEqual([600, 660]); // mesmo início: vale o temporário
  });
  it('quem não conta em um período some só dele', () => {
    const e = criarEscala(dados([], { pessoas: [{ id: 1, nome: 'A', naEquipe: true, fora: [[null, '2027-01-10'], [HOJE, null]] }] }));
    expect(['2027-01-08', '2027-01-11', '2027-01-15', HOJE].map((d) => e.dia(d).linhas.length)).toEqual([0, 1, 1, 0]);
  });
  it('sem horário informado: conta no dia, não no horário, e não dispara o mínimo', () => {
    const e = criarEscala(dados([], { eventos: [] }));
    expect(e.dia(HOJE)).toMatchObject({ trabalham: 3, semHorario: 3 });
    expect(as(e, HOJE, 660)).toBe(0);
    expect(e.abaixo(HOJE)).toBe(false);
  });
  it('mínimo conferido só das 11h às 17h', () => {
    const almoco = [1, 2, 3].map((p) => ev(100 + p, p, 'almoco', '2026-02-01', null, 600 + 60 * p, 660 + 60 * p));
    expect(criarEscala(dados(almoco)).abaixo(HOJE)).toBe(false);
    expect(criarEscala(dados(almoco, { minimo: 3 })).abaixo(HOJE)).toBe(true);
    expect(criarEscala(dados(almoco, { minimo: null })).abaixo(HOJE)).toBe(false);
  });
  it('a faixa dos gráficos cresce com quem trabalha fora das 9h às 19h', () => {
    const e = criarEscala(dados([ev(1, 1, 'expediente', HOJE, null, 465, 1200)]));
    expect([e.faixas[0], e.ate]).toEqual([420, 1200]);
  });
  it('perfil Consulta: ausência sem motivo entra na conta do mesmo jeito', () => {
    const e = criarEscala(dados([ev(1, 1, 'ausente', HOJE), ev(2, 2, 'ausente', HOJE, HOJE, 540, 600)], { papel: 'consulta' }));
    expect(e.dia(HOJE)).toMatchObject({ trabalham: 2, situacoes: { ausente: 2 } });
    expect(livre(e.jornada(2, HOJE), 570)).toBe(false);
    expect(livre(e.jornada(2, HOJE), 600)).toBe(true);
  });
  it('dias sem expediente', () => {
    const e = criarEscala(dados([]));
    expect([e.parado('2027-01-25'), e.parado('2027-01-23'), e.parado(HOJE)]).toEqual(['Aniversário de São Paulo', 'Fim de semana', null]);
    expect([e.proximo('2027-01-22', 1), e.proximo('2027-01-26', -1)]).toEqual(['2027-01-26', '2027-01-22']);
    expect(e.uteis('2027-01-22', '2027-01-26')).toEqual(['2027-01-22', '2027-01-26']);
  });
});

describe('conferência do lançamento', () => {
  const e = criarEscala(dados([ev(1, 1, 'ferias', '2027-01-20', '2027-01-29'), ev(2, 2, 'consulta', HOJE, HOJE, 600, 660)]));
  const f = (p: Partial<Formulario>): Formulario => ({ pessoas: [1], tipo: 'falta', ini: HOJE, fim: '', h1: '', h2: '', ...p });
  const erro = (p: Partial<Formulario>, id: number | null = null) => {
    const r = conferir(f(p), e, id);
    return 'erro' in r ? r.erro : '';
  };
  it.each([
    [{ pessoas: [] }, /pelo menos uma pessoa/],
    [{ tipo: null }, /Escolha o evento/],
    [{ tipo: 'ferias' as const }, /Informe o término/],
    [{ tipo: 'ferias' as const, fim: '2027-01-10' }, /antes do início/],
    [{ ini: '2027-01-25' }, /Aniversário/],
    [{ tipo: 'consulta' as const, h1: '10:00', h2: '09:00' }, /horários/],
    [{ tipo: 'atraso' as const }, /chegou/],
    [{ ini: '2027-01-21' }, /Pessoa 1 já tem Férias: 20\/01\/2027 a 29\/01\/2027/],
    [{ pessoas: [3, 2], tipo: 'licenca' as const, fim: '2027-01-19' }, /Pessoa 2 já tem Consulta/],
    [{ tipo: 'expediente' as const, ini: '2026-01-05', h1: '10:00', h2: '18:00' }, /já tem Horário de Expediente/],
  ])('recusa %o', (p, texto) => expect(erro(p)).toMatch(texto));
  it('aceita o que não choca', () => {
    expect(erro({})).toBe('');
    expect(erro({ pessoas: [2], tipo: 'consulta', h1: '14:00', h2: '15:00' })).toBe('');
    expect(erro({ tipo: 'ferias', ini: '2027-01-21', fim: '2027-02-01' }, 1)).toBe(''); // o próprio evento
    expect(conferir(f({ tipo: 'almoco', h1: '12:30', h2: '13:30' }), e, null)).toEqual({ evento: { tipo: 'almoco', ini: HOJE, fim: null, h1: 750, h2: 810 } });
  });
});

it('textos e meses', () => {
  expect(dizerPeriodo(ev(1, 1, 'atraso', HOJE, HOJE, null, 630))).toBe('18/01/2027, chegou às 10h30');
  expect(dizerPeriodo(ev(1, 1, 'expediente', HOJE, null, 540, 1020))).toBe('A partir de 18/01/2027, 9h às 17h');
  expect([ultimoDia('2027-02'), ultimoDia('2028-02'), somarMes('2027-01', -1)]).toEqual(['2027-02-28', '2028-02-29', '2026-12']);
});

it('planilha: a Consulta não recebe as situações', () => {
  const linhas = (papel: 'gestor' | 'consulta', tipo: Evento['tipo']) => abasEscala(criarEscala(dados([ev(1, 1, tipo, HOJE)], { papel })), [HOJE])[0][1];
  expect(linhas('gestor', 'ferias')[1]).toEqual(['18/01/2027', 'Segunda', 3, 2, 1, 0, 0, 0, 0, 100, 20, 120]);
  expect(linhas('consulta', 'ausente')).toEqual([
    ['Dia', 'Semana', 'Na escala', 'Trabalham', 'Com ausência', 'Balcão Virtual', 'Balcão Presencial', 'Total de atendimentos'],
    ['18/01/2027', 'Segunda', 3, 2, 1, 100, 20, 120],
  ]);
});
