/**
 * Contas da Escala de Atendentes. Datas em 'AAAA-MM-DD' e horas em minutos desde a meia-noite.
 *
 * Trabalha no dia: conta na escala e não tem férias, licença ou falta.
 * Disponível no horário: dentro do expediente, fora do almoço e sem consulta ou atraso.
 */
export type TipoEvento = 'ferias' | 'licenca' | 'consulta' | 'atraso' | 'falta' | 'expediente' | 'almoco';
/** 'ausente': como o servidor manda as ausências para o perfil Consulta, sem o motivo. */
export type TipoRecebido = TipoEvento | 'ausente';
export type PapelEscala = 'gestor' | 'consulta';

export interface Evento {
  id: number;
  pessoa: number;
  tipo: TipoRecebido;
  ini: string;
  /** Nulo só nos horários: vale até a próxima mudança. */
  fim: string | null;
  h1: number | null;
  h2: number | null;
}
export interface Pessoa {
  id: number;
  nome: string;
  naEquipe: boolean;
  /** Períodos em que não conta: [início, fim), nulo = sem limite. */
  fora: [string | null, string | null][];
}
export interface DadosEscala {
  papel: PapelEscala;
  hoje: string;
  /** Primeiro dia com dados carregados. */
  desde: string;
  minimo: number | null;
  equipe: string | null;
  equipes: { id: string; nome: string }[];
  pessoas: Pessoa[];
  eventos: Evento[];
  semExpediente: Record<string, string>;
  /** [Balcão Virtual, Balcão Presencial] */
  atendimentos: Record<string, [number, number]>;
}

export const TIPOS: { id: TipoEvento; nome: string; cor: string; dica: string }[] = [
  { id: 'ferias', nome: 'Férias', cor: 'var(--gf-1)', dica: 'Dias inteiros, com início e término.' },
  { id: 'licenca', nome: 'Licença Médica', cor: 'var(--gf-2)', dica: 'Dias inteiros, com início e término.' },
  { id: 'consulta', nome: 'Consulta Médica', cor: 'var(--gf-3)', dica: 'Só as horas da consulta saem da conta.' },
  { id: 'atraso', nome: 'Atraso', cor: 'var(--gf-4)', dica: 'A pessoa conta a partir da hora em que chegou.' },
  { id: 'falta', nome: 'Falta', cor: 'var(--gf-5)', dica: 'O dia inteiro sai da conta.' },
  { id: 'expediente', nome: 'Horário de Expediente', cor: 'var(--es-exp)', dica: 'Vale a partir da data de início, sem mudar o passado.' },
  { id: 'almoco', nome: 'Horário de Almoço', cor: 'var(--es-alm)', dica: 'Vale a partir da data de início, sem mudar o passado.' },
];
export const AUSENCIAS: TipoEvento[] = ['ferias', 'licenca', 'consulta', 'atraso', 'falta'];
export const COR_AUSENTE = 'var(--gf-apagada)';
export const ehHorario = (t: TipoRecebido) => t === 'expediente' || t === 'almoco';
export const nomeTipo = (t: TipoRecebido) => TIPOS.find((x) => x.id === t)?.nome ?? 'Ausente';
export const corTipo = (t: TipoRecebido) => TIPOS.find((x) => x.id === t)?.cor ?? COR_AUSENTE;
/** Ausência sem hora = o dia inteiro. */
const ehDiaTodo = (e: Pick<Evento, 'tipo' | 'h2'>) => !ehHorario(e.tipo) && e.h2 === null;

// ── Datas e horas ──
export const data = (s: string) => new Date(`${s}T12:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
export const somar = (s: string, dias: number) => {
  const d = data(s);
  d.setUTCDate(d.getUTCDate() + dias);
  return iso(d);
};
export const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const diaSemana = (s: string) => data(s).getUTCDay();
export const semana = (s: string) => DIAS_SEMANA[diaSemana(s)];
export const dataBr = (s: string) => s.split('-').reverse().join('/');
export const diaMes = (s: string) => dataBr(s).slice(0, 5);
/** 'AAAA-MM' */
export const somarMes = (mes: string, n: number) => iso(new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5) - 1 + n, 1, 12))).slice(0, 7);
export const nomeMes = (mes: string) => `${MESES[+mes.slice(5) - 1]} de ${mes.slice(0, 4)}`;
export const ultimoDia = (mes: string) => somar(`${somarMes(mes, 1)}-01`, -1);
export function entre(a: string, b: string, limite = 800): string[] {
  const r: string[] = [];
  for (let d = a; d <= b && r.length < limite; d = somar(d, 1)) r.push(d);
  return r;
}
export const ehData = (s: string) => /^20\d\d-\d\d-\d\d$/.test(s);
/** 570 → "9h30" */
export const hora = (m: number) => `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
export const paraCampo = (m: number | null | undefined) => (m === null || m === undefined ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
export const doCampo = (s: string): number | null => (/^\d\d:\d\d$/.test(s) ? +s.slice(0, 2) * 60 + +s.slice(3) : null);
export const numero = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
export const media = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);

/** "de 01/02/2027 a 10/02/2027", "a partir de…", com as horas. */
export function dizerPeriodo(e: Pick<Evento, 'tipo' | 'ini' | 'fim' | 'h1' | 'h2'>): string {
  const dias = e.fim === null ? `A partir de ${dataBr(e.ini)}` : e.fim === e.ini ? dataBr(e.ini) : `${dataBr(e.ini)} a ${dataBr(e.fim)}`;
  if (e.tipo === 'atraso' && e.h2 !== null) return `${dias}, chegou às ${hora(e.h2)}`;
  return e.h1 !== null && e.h2 !== null ? `${dias}, ${hora(e.h1)} às ${hora(e.h2)}` : dias;
}

// ── Escala ──
export interface Jornada {
  /** Nulo = horário ainda não informado. */
  exp: [number, number] | null;
  almoco: [number, number] | null;
  /** Ausência do dia inteiro. */
  fora: Evento | null;
  partes: { evento: Evento; de: number; ate: number }[];
}
export const livre = (j: Jornada, m: number) =>
  !j.fora && !!j.exp && m >= j.exp[0] && m < j.exp[1] && !(j.almoco && m >= j.almoco[0] && m < j.almoco[1]) && !j.partes.some((p) => m >= p.de && m < p.ate);

/** Faixa em que o mínimo é conferido: das 11h às 17h. */
const MINIMO_DE = 660;
const MINIMO_ATE = 1020;

export type Escala = ReturnType<typeof criarEscala>;

/** `mudar`: simula um lançamento (eventos novos no lugar do evento em alteração). */
export function criarEscala(d: DadosEscala, mudar?: { sem: number | null; novos: Omit<Evento, 'id'>[] }) {
  const eventos: Evento[] = mudar ? [...d.eventos.filter((e) => e.id !== mudar.sem), ...mudar.novos.map((e, i) => ({ ...e, id: Number.MAX_SAFE_INTEGER - 1000 + i }))] : d.eventos;
  const porPessoa = new Map<number, Evento[]>();
  let de = 540;
  let ate = 1140;
  for (const e of eventos) {
    const lista = porPessoa.get(e.pessoa);
    if (lista) lista.push(e);
    else porPessoa.set(e.pessoa, [e]);
    if (e.tipo === 'expediente' && e.h1 !== null && e.h2 !== null) {
      de = Math.min(de, Math.floor(e.h1 / 60) * 60);
      ate = Math.max(ate, Math.ceil(e.h2 / 60) * 60);
    }
  }
  /** Meias horas cobertas pelos gráficos: das 9h às 19h, ou mais, se alguém trabalha fora disso. */
  const faixas = Array.from({ length: (ate - de) / 30 }, (_, i) => de + i * 30);

  const parado = (dia: string): string | null => d.semExpediente[dia] ?? (diaSemana(dia) % 6 === 0 ? 'Fim de semana' : null);
  const conta = (p: Pessoa, dia: string) => !p.fora.some(([a, b]) => (a === null || dia >= a) && (b === null || dia < b));

  const jornada = (pessoa: number, dia: string): Jornada => {
    const doDia = (porPessoa.get(pessoa) ?? []).filter((e) => e.ini <= dia && (e.fim === null || e.fim >= dia));
    // Vale o que começou por último; no empate, o temporário antes do permanente.
    const vigente = (t: TipoRecebido): [number, number] | null => {
      const e = doDia.filter((x) => x.tipo === t).sort((a, b) => b.ini.localeCompare(a.ini) || Number(a.fim === null) - Number(b.fim === null) || b.id - a.id)[0];
      return e && e.h1 !== null && e.h2 !== null ? [e.h1, e.h2] : null;
    };
    const exp = vigente('expediente');
    return {
      exp,
      almoco: exp ? vigente('almoco') : null,
      fora: doDia.find(ehDiaTodo) ?? null,
      partes: doDia
        .filter((e) => !ehHorario(e.tipo) && e.h2 !== null)
        .map((evento) => ({ evento, de: Math.max(exp?.[0] ?? de, evento.h1 ?? 0), ate: Math.min(exp?.[1] ?? ate, evento.h2 ?? 0) }))
        .sort((a, b) => a.de - b.de),
    };
  };

  interface Dia {
    linhas: { pessoa: Pessoa; j: Jornada }[];
    trabalham: number;
    semHorario: number;
    porHora: number[];
    /** Horário mais apertado das 11h às 17h. */
    menor: { n: number; as: number };
    /** Pessoas em cada tipo de ausência. */
    situacoes: Partial<Record<TipoRecebido, number>>;
  }
  const guardados = new Map<string, Dia>();
  const doDia = (dia: string): Dia => {
    const pronto = guardados.get(dia);
    if (pronto) return pronto;
    const linhas = d.pessoas.filter((p) => conta(p, dia)).map((pessoa) => ({ pessoa, j: jornada(pessoa.id, dia) }));
    const porHora = faixas.map((m) => linhas.filter(({ j }) => livre(j, m)).length);
    let menor = { n: Infinity, as: MINIMO_DE };
    faixas.forEach((m, i) => {
      if (m >= MINIMO_DE && m < MINIMO_ATE && porHora[i] < menor.n) menor = { n: porHora[i], as: m };
    });
    const situacoes: Dia['situacoes'] = {};
    for (const { j } of linhas) {
      const tipos = new Set<TipoRecebido>([...(j.fora ? [j.fora.tipo] : []), ...j.partes.map((p) => p.evento.tipo)]);
      tipos.forEach((t) => (situacoes[t] = (situacoes[t] ?? 0) + 1));
    }
    const r: Dia = { linhas, trabalham: linhas.filter(({ j }) => !j.fora).length, semHorario: linhas.filter(({ j }) => !j.fora && !j.exp).length, porHora, menor, situacoes };
    guardados.set(dia, r);
    return r;
  };

  return {
    dados: d,
    eventos,
    faixas,
    de,
    ate,
    parado,
    conta,
    jornada,
    dia: doDia,
    /** Abaixo do mínimo em algum horário das 11h às 17h. Sem horários informados, não há o que conferir. */
    abaixo: (dia: string) => {
      const x = doDia(dia);
      return d.minimo !== null && x.linhas.some(({ j }) => j.exp) && x.menor.n < d.minimo;
    },
    uteis: (a: string, b: string) => entre(a, b).filter((x) => !parado(x)),
    /** Próximo dia com expediente, para frente (1) ou para trás (-1). */
    proximo: (dia: string, passo: 1 | -1) => {
      let x = somar(dia, passo);
      for (let i = 0; i < 60 && parado(x); i++) x = somar(x, passo);
      return x;
    },
  };
}

// ── Lançamento ──
export interface Formulario {
  pessoas: number[];
  tipo: TipoEvento | null;
  ini: string;
  fim: string;
  h1: string;
  h2: string;
}
export const pedeFim = (t: TipoEvento | null) => t === 'ferias' || t === 'licenca';
export const pedeHoras = (t: TipoEvento | null) => t === 'consulta' || t === 'expediente' || t === 'almoco';

/** Confere o formulário. O banco confere tudo de novo ao salvar. */
export function conferir(f: Formulario, e: Escala, editando: number | null): { erro: string } | { evento: { tipo: TipoEvento; ini: string; fim: string | null; h1: number | null; h2: number | null } } {
  const { tipo } = f;
  if (!f.pessoas.length) return { erro: 'Escolha pelo menos uma pessoa.' };
  if (!tipo) return { erro: 'Escolha o evento.' };
  if (!ehData(f.ini)) return { erro: pedeFim(tipo) ? 'Informe o início.' : 'Informe a data.' };
  if (pedeFim(tipo) && !ehData(f.fim)) return { erro: 'Informe o término.' };
  const horario = ehHorario(tipo);
  const fim = horario ? f.fim || null : pedeFim(tipo) ? f.fim : f.ini;
  if (fim && fim < f.ini) return { erro: 'O término não pode ser antes do início.' };
  const parado = !horario && !pedeFim(tipo) ? e.parado(f.ini) : null;
  if (parado) return { erro: `Não há expediente em ${dataBr(f.ini)}: ${parado}.` };
  const h1 = pedeHoras(tipo) ? doCampo(f.h1) : null;
  const h2 = pedeHoras(tipo) || tipo === 'atraso' ? doCampo(f.h2) : null;
  if (pedeHoras(tipo) && (h1 === null || h2 === null || h2 <= h1)) return { erro: 'Informe os horários de início e término.' };
  if (tipo === 'atraso' && h2 === null) return { erro: 'Informe a hora em que a pessoa chegou.' };
  const evento = { tipo, ini: f.ini, fim, h1, h2 };
  const choque = e.eventos.find(
    (x) =>
      x.id !== editando &&
      f.pessoas.includes(x.pessoa) &&
      (horario
        ? x.tipo === tipo && x.ini === f.ini && (x.fim === null) === (fim === null)
        : !ehHorario(x.tipo) && x.ini <= (fim ?? '') && (x.fim ?? '') >= f.ini && (ehDiaTodo(x) || ehDiaTodo(evento) || (x.tipo === 'atraso' && tipo === 'atraso'))),
  );
  if (choque) {
    const nome = e.dados.pessoas.find((p) => p.id === choque.pessoa)?.nome ?? 'A pessoa';
    return { erro: `${nome} já tem ${nomeTipo(choque.tipo)}: ${dizerPeriodo(choque)}. Altere esse evento em Eventos lançados.` };
  }
  return { evento };
}
