/** Saídas da tela Gráficos: impressão (janela própria) e planilha Excel. */
import type { Upj } from '../../types/Prioridades';
import { nomeUpj } from './pecas';
import { dataBr } from './prazosRegras';
import { ITENS_GRAFICO, serieDe, tendencia, ultimoComDias, type Indice, type TipoTendencia } from './prazosSeries';

/** A4 deitada menos as margens de 8 mm, a 96 pontos por polegada, com pequena folga. */
const ALTURA_UTIL_PX = 725;

/** Sai sempre no tema claro. Retorna false se o navegador bloqueou a janela. `classe`: outro aplicativo, com as próprias cores. */
export function imprimirGraficos(relatorio: HTMLElement, titulo = 'Gráficos dos Prazos das UPJs', classe = ''): boolean {
  const janela = window.open('', '_blank', 'width=1200,height=860');
  if (!janela) return false;
  const estilos = [...document.querySelectorAll('style, link[rel="stylesheet"]')].map((n) => n.outerHTML).join('\n');
  const base = document.createElement('base');
  base.href = document.baseURI;
  janela.document.open();
  janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">${base.outerHTML}<title>${titulo}</title>${estilos}
<style>@page { size: A4 landscape; margin: 8mm; } html, body { background: #fff !important; margin: 0; height: auto; overflow: visible; }</style>
</head><body class="pu2 prazos ${classe} gf-impressao">${relatorio.outerHTML}</body></html>`);
  janela.document.close();
  // Dá tempo para as fontes e estilos carregarem.
  setTimeout(() => {
    // Cada parte (gráficos, resumo) encolhe até caber na própria folha.
    janela.document.querySelectorAll<HTMLElement>('.gf-folha').forEach((folha) => {
      for (let zoom = 1; zoom > 0.5 && folha.getBoundingClientRect().height > ALTURA_UTIL_PX; ) {
        zoom -= 0.03;
        folha.style.setProperty('zoom', String(zoom));
      }
      // Tabela com muitas semanas não cabe em uma folha: continua nas seguintes, em tamanho legível.
      if (folha.getBoundingClientRect().height > ALTURA_UTIL_PX) folha.style.setProperty('zoom', '0.85');
    });
    janela.focus();
    janela.print();
  }, 700);
  return true;
}

type Celula = string | number;
export interface DadosPlanilha {
  indice: Indice;
  upjs: Upj[];
  semanas: string[];
  hoje: string;
  tipo: TipoTendencia;
}
/** Uma aba com o resumo e outra com um informe por linha. */
export function abasExcel({ indice, upjs, semanas, hoje, tipo }: DadosPlanilha): [string, Celula[][]][] {
  const resumo: Celula[][] = [
    ['Prazos das UPJs · Gráficos'],
    ['Período', `Semanas até ${dataBr(semanas[0])} a ${dataBr(semanas[semanas.length - 1])}`],
    ['Exportado em', dataBr(hoje)],
    ['Regra', 'Dias de espera: da data do prazo até o dia do informe. Vale o último informe de cada semana, que termina na sexta-feira.'],
    [],
    ['UPJ', 'Prazo', 'Último valor (dias de espera)', 'Dia do informe', `Variação por semana (${tipo})`, 'Semanas com número'],
  ];
  const semanal: Celula[][] = [['Semana até', 'UPJ', 'Prazo', 'Dias de espera', 'Prazo informado', 'Dia do informe']];
  for (const upj of upjs) {
    for (const item of ITENS_GRAFICO) {
      const serie = serieDe(indice, upj.id, item.id, semanas);
      const informes = serie.filter((p) => p.dia);
      if (!informes.length) continue;
      const ultimo = ultimoComDias(serie);
      const t = tendencia(serie, tipo);
      const recente = ultimo ?? informes[informes.length - 1];
      resumo.push([nomeUpj(upj), item.nome, ultimo?.dias ?? recente.texto ?? '', dataBr(recente.dia ?? ''), t ? Math.round(t.ritmo * 10) / 10 : '', informes.filter((p) => p.dias !== null).length]);
      for (const p of informes) semanal.push([dataBr(p.semana), nomeUpj(upj), item.nome, p.dias ?? '', p.texto ?? '', dataBr(p.dia ?? '')]);
    }
  }
  return [
    ['Resumo', resumo],
    ['Semanas', semanal],
  ];
}

/** A biblioteca só é baixada quando alguém pede a planilha. */
export async function baixarExcel(dados: DadosPlanilha): Promise<void> {
  const XLSX = await import('xlsx');
  const pasta = XLSX.utils.book_new();
  for (const [nome, linhas] of abasExcel(dados)) {
    const aba = XLSX.utils.aoa_to_sheet(linhas);
    aba['!cols'] = [14, 28, 28, 18, 26, 20].map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(pasta, aba, nome);
  }
  XLSX.writeFile(pasta, `prazos-upjs-graficos_${dados.semanas[0]}_a_${dados.semanas[dados.semanas.length - 1]}.xlsx`);
}
