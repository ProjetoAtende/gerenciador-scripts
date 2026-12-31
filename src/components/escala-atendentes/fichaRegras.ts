/** Dados da pessoa (matrícula, home office, origem e aniversário): só o Gestor recebe. */
import { data, DIAS_SEMANA, somar } from './escalaRegras';

export interface Ficha {
  pessoa: number;
  matricula: string | null;
  /** 1 = segunda … 5 = sexta. Nulo = não informado; vazio = não faz. */
  home: number[] | null;
  origem: string | null;
  /** 'MM-DD' ou 'AAAA-MM-DD'. */
  aniversario: string | null;
}
export const fichaVazia = (pessoa: number): Ficha => ({ pessoa, matricula: null, home: null, origem: null, aniversario: null });

/** Sugestões do campo Unidade de origem; ele aceita qualquer outra. */
export const UPJS_ORIGEM = [
  ['I', 41], ['II', 26], ['III', 21], ['IV', 31], ['V', 16], ['VI', 1], ['VII', 36], ['VIII', 6], ['IX', 11],
].map(([n, a]) => `UPJ ${n} (${a}.ª a ${+a + 4}.ª Varas Cíveis)`);

export function dizerHome(home: number[] | null): string | null {
  if (!home) return null;
  if (!home.length) return 'Sem home office';
  if (home.length === 5) return 'Home office: todos os dias';
  return `Home office: ${home.map((d) => DIAS_SEMANA[d].toLowerCase()).join(', ')}`;
}

/** '1990-08-25' → '25/08/1990'; '08-25' → '25/08'. */
export const aniversarioBr = (s: string | null) => (s ? s.split('-').reverse().join('/') : '');
/** '25/8' ou '25/08/1990' → formato do banco; vazio → nulo; inválido → undefined. */
export function lerAniversario(texto: string): string | null | undefined {
  const t = texto.trim();
  if (!t) return null;
  const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(t);
  if (!m) return undefined;
  const mmdd = `${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  // Sem o ano, confere em um ano bissexto, para aceitar 29/02.
  const inteira = `${m[3] ?? '2000'}-${mmdd}`;
  const d = data(inteira);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== inteira) return undefined;
  return m[3] ? inteira : mmdd;
}

/** Quem faz aniversário de hoje até `dias` à frente, em ordem. */
export function proximosAniversarios(fichas: Ficha[], hoje: string, dias = 45): { pessoa: number; dia: string }[] {
  return fichas
    .flatMap((f) => {
      if (!f.aniversario) return [];
      const mmdd = f.aniversario.slice(-5);
      // somar(…, 0) leva 29/02 para 01/03 nos anos comuns.
      const neste = somar(`${hoje.slice(0, 4)}-${mmdd}`, 0);
      const dia = neste >= hoje ? neste : somar(`${+hoje.slice(0, 4) + 1}-${mmdd}`, 0);
      return dia <= somar(hoje, dias) ? [{ pessoa: f.pessoa, dia }] : [];
    })
    .sort((a, b) => a.dia.localeCompare(b.dia));
}
