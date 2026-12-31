/** Planilha Excel dos gráficos da Escala. */
import { AUSENCIAS, dataBr, hora, nomeTipo, semana, type Escala } from './escalaRegras';

type Celula = string | number;
/** Uma aba com um dia por linha e outra com os disponíveis em cada meia hora. */
export function abasEscala(escala: Escala, dias: string[]): [string, Celula[][]][] {
  const gestor = escala.dados.papel === 'gestor';
  const porDia: Celula[][] = [
    ['Dia', 'Semana', 'Na escala', 'Trabalham', ...(gestor ? AUSENCIAS.map(nomeTipo) : ['Com ausência']), 'Balcão Virtual', 'Balcão Presencial', 'Total de atendimentos'],
  ];
  const porHora: Celula[][] = [['Dia', ...escala.faixas.map(hora)]];
  for (const d of dias) {
    const x = escala.dia(d);
    const a = escala.dados.atendimentos[d];
    porDia.push([
      dataBr(d), semana(d), x.linhas.length, x.trabalham,
      ...(gestor ? AUSENCIAS.map((t) => x.situacoes[t] ?? 0) : [x.situacoes.ausente ?? 0]),
      a?.[0] ?? '', a?.[1] ?? '', a ? a[0] + a[1] : '',
    ]);
    porHora.push([dataBr(d), ...x.porHora]);
  }
  return [
    ['Dias', porDia],
    ['Horários', porHora],
  ];
}

/** A biblioteca só é baixada quando alguém pede a planilha. */
export async function baixarEscalaExcel(escala: Escala, dias: string[]): Promise<void> {
  const XLSX = await import('xlsx');
  const pasta = XLSX.utils.book_new();
  for (const [nome, linhas] of abasEscala(escala, dias)) {
    const aba = XLSX.utils.aoa_to_sheet(linhas);
    aba['!cols'] = linhas[0].map((c) => ({ wch: Math.max(8, String(c).length + 2) }));
    XLSX.utils.book_append_sheet(pasta, aba, nome);
  }
  XLSX.writeFile(pasta, `escala-atendentes_${dias[0]}_a_${dias[dias.length - 1]}.xlsx`);
}
