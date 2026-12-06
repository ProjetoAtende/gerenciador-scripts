/**
 * Relatórios da tela Estatísticas: Excel (uma planilha por bloco), CSV dos dados
 * brutos e impressão/PDF (uma janela só com o relatório, pronta para "Salvar como PDF").
 */
import * as XLSX from 'xlsx';
import type { AnotacaoEstatistica, DadosMensais, DadosPeriodo } from '../../../services/prioridadesEstatisticasService';
import { formatarProcessoCnj } from '../../../services/prioridadesDjenService';
import { STATUS_LABEL } from '../../../types/Prioridades';
import {
  atendimentosDoPeriodo,
  formatarDataBr,
  indexarAnotacoes,
  itensDoTipo,
  percentual,
  porAtendente,
  porCategoria,
  porTipo,
  resumoTempo,
  rotuloMes,
  serieMensal,
  tempoMedioMensal,
  taxasPorAtendente,
  tempoPorUpj,
} from './estatisticasCalculo';

export interface ContextoRelatorio {
  inicio: string;
  fim: string;
  upjs: { id: string; rotulo: string; varas: number[] }[];
  rotuloUpj: (id: string | null) => string;
  rotuloTipo: (codigo: string) => string;
  /** Atendimentos digitados para o período (quando não há meses gravados). */
  atendimentosAvulso: number | null;
}

const NOME_FATO: Record<string, string> = {
  criada: 'Criada',
  devolvida: 'Devolvida',
  aprovada: 'Aprovada na conferência',
  reprovada: 'Reprovada',
  encaminhada: 'Encaminhada à UPJ',
  resolvida: 'Resolvida',
  retornada: 'Retornada',
  rejeitada: 'Rejeitada',
  conferencia: 'Conferência (1.ª decisão)',
  resposta_upj: 'Decisão da UPJ',
};

const dec = (n: number | null | undefined, casas = 1) => (n == null ? '' : Math.round(n * 10 ** casas) / 10 ** casas);

/** Uma linha por fato, com os dados da anotação (planilha "Dados" e o CSV). */
function linhasDados(dados: DadosPeriodo, ctx: ContextoRelatorio): (string | number | boolean)[][] {
  const porId = indexarAnotacoes(dados.anotacoes);
  const cab = [
    'Fato', 'Detalhe', 'Data e hora do fato', 'Horas (dias com expediente)', 'Horas até a 1.ª leitura',
    'N.º da anotação', 'Processo', 'Quem criou', 'Perfil de quem criou', 'Criada em', 'UPJ', 'Vara',
    'Tipo da prioridade', 'Categoria', 'Situação atual', 'Urgentíssima', 'Reiterada',
  ];
  const linhas = dados.eventos.map((e) => {
    const a = porId.get(e.anotacao_id) as AnotacaoEstatistica | undefined;
    return [
      NOME_FATO[e.tipo] ?? e.tipo,
      e.detalhe ?? '',
      new Date(e.quando).toLocaleString('pt-BR'),
      dec(e.horas, 2),
      dec(e.horas_leitura, 2),
      e.anotacao_id,
      a ? formatarProcessoCnj(a.processo) : '',
      a?.criador_nome ?? '',
      a?.criador_perfil ?? '',
      a ? new Date(a.data_anotacao).toLocaleString('pt-BR') : '',
      a ? ctx.rotuloUpj(a.upj_id) : '',
      a?.vara ?? 'a confirmar',
      a ? ctx.rotuloTipo(a.tipo_prioridade) : '',
      a?.categoria ?? '',
      a ? STATUS_LABEL[a.status] ?? a.status : '',
      a?.urgentissima ? 'sim' : 'não',
      a?.reiterada ? 'sim' : 'não',
    ];
  });
  return [cab, ...linhas];
}

function planilhasPeriodo(dados: DadosPeriodo, ctx: ContextoRelatorio): [string, (string | number | boolean)[][]][] {
  const porId = indexarAnotacoes(dados.anotacoes);
  const periodoCoorte = dados.coorte ?? [];
  const n = (tipo: Parameters<typeof itensDoTipo>[2]) => itensDoTipo(dados.eventos, porId, tipo);
  const criadas = n('criada');
  const aprovadas = n('aprovada');
  const encaminhadas = n('encaminhada');
  const conferencias = n('conferencia');
  const respostas = n('resposta_upj');
  const tConf = resumoTempo(conferencias.map((i) => i.fato.horas));
  const tResp = resumoTempo(respostas.map((i) => i.fato.horas));
  const tLeit = resumoTempo(respostas.map((i) => i.fato.horas_leitura));
  const atend = atendimentosDoPeriodo(dados.atendimentos, ctx.inicio, ctx.fim).soma ?? ctx.atendimentosAvulso;
  const base = encaminhadas.length;
  const pct = (v: number | null) => (v == null ? '' : dec(v, 1));

  const resumo: (string | number)[][] = [
    ['Prioridades e Urgências — Estatísticas'],
    ['Período', `${formatarDataBr(ctx.inicio)} a ${formatarDataBr(ctx.fim)}`],
    ['Exportado em', new Date().toLocaleString('pt-BR')],
    ['Regra', 'Cada número conta o que aconteceu no período; tempos em horas de dias com expediente.'],
    [],
    ['TJSP ATENDE', 'Valor'],
    ['Anotações criadas', criadas.length],
    ['  das quais criadas pelo Gestor direto para a UPJ', criadas.filter((i) => i.fato.detalhe === 'direta').length],
    ['Anotações devolvidas', n('devolvida').length],
    ['Anotações aprovadas na conferência', aprovadas.length],
    ['Anotações reprovadas', n('reprovada').length],
    ['Atendimentos resolvidos (Balcão Virtual)', atend ?? ''],
    ['Criadas por atendimentos resolvidos (%)', pct(percentual(criadas.length, atend))],
    ['Aprovadas por atendimentos resolvidos (%)', pct(percentual(aprovadas.length, atend))],
    ['Aprovadas na 1.ª conferência (%)', pct(percentual(conferencias.filter((i) => i.fato.detalhe === 'aprovada').length, conferencias.length))],
    ['Tempo médio de conferência (h)', dec(tConf.media)],
    ['Mediana do tempo de conferência (h)', dec(tConf.mediana)],
    ['Anotações conferidas', tConf.n],
    [],
    ['UPJs', 'Valor'],
    ['Anotações encaminhadas', base],
    ['Anotações resolvidas', n('resolvida').length],
    ['Anotações retornadas', n('retornada').length],
    ['Anotações rejeitadas', n('rejeitada').length],
    ['Urgentíssimas encaminhadas', encaminhadas.filter((i) => i.anotacao.urgentissima).length],
    ['Reiteradas encaminhadas', encaminhadas.filter((i) => i.anotacao.reiterada).length],
    ['Resolvidas por encaminhadas (%)', pct(percentual(n('resolvida').length, base))],
    ['Retornadas por encaminhadas (%)', pct(percentual(n('retornada').length, base))],
    ['Rejeitadas por encaminhadas (%)', pct(percentual(n('rejeitada').length, base))],
    ['Urgentíssimas por encaminhadas (%)', pct(percentual(encaminhadas.filter((i) => i.anotacao.urgentissima).length, base))],
    ['Reiteradas por encaminhadas (%)', pct(percentual(encaminhadas.filter((i) => i.anotacao.reiterada).length, base))],
    ['Tempo médio até a decisão da UPJ (h)', dec(tResp.media)],
    ['Mediana até a decisão da UPJ (h)', dec(tResp.mediana)],
    ['Tempo médio até a 1.ª leitura (h)', dec(tLeit.media)],
    ['Decisões das UPJs', tResp.n],
  ];

  const metricasAtende = ['criada', 'devolvida', 'aprovada', 'reprovada'] as const;
  const atendentes = new Map<string, { nome: string; perfil: string; v: Record<string, number> }>();
  for (const m of metricasAtende) {
    for (const l of porAtendente(n(m))) {
      const atual = atendentes.get(l.chave) ?? { nome: l.rotulo, perfil: l.complemento ?? '', v: {} };
      atual.v[m] = l.n;
      atendentes.set(l.chave, atual);
    }
  }
  const porAtend = [
    ['Quem criou', 'Perfil', 'Criadas', 'Devolvidas', 'Aprovadas', 'Reprovadas'],
    ...[...atendentes.values()]
      .sort((a, b) => (b.v.criada ?? 0) - (a.v.criada ?? 0))
      .map((x) => [x.nome, x.perfil, x.v.criada ?? 0, x.v.devolvida ?? 0, x.v.aprovada ?? 0, x.v.reprovada ?? 0]),
  ];

  const tipos = [
    ['Tipo da prioridade ou urgência', 'Aprovadas na conferência', 'Encaminhadas às UPJs'],
    ...(() => {
      const ap = new Map(porTipo(aprovadas, ctx.rotuloTipo).map((l) => [l.rotulo, l.n]));
      const en = new Map(porTipo(encaminhadas, ctx.rotuloTipo).map((l) => [l.rotulo, l.n]));
      return [...new Set([...ap.keys(), ...en.keys()])]
        .map((r) => [r, ap.get(r) ?? 0, en.get(r) ?? 0] as (string | number)[])
        .sort((a, b) => Number(b[1]) - Number(a[1]));
    })(),
  ];

  // Por categoria: as oito contagens lado a lado.
  const metricasCat = ['criada', 'devolvida', 'aprovada', 'reprovada', 'encaminhada', 'resolvida', 'retornada', 'rejeitada'] as const;
  const cats = new Map<string, Record<string, number>>();
  for (const m of metricasCat) {
    for (const l of porCategoria(n(m))) {
      const v = cats.get(l.rotulo) ?? {};
      v[m] = l.n;
      cats.set(l.rotulo, v);
    }
  }
  const porCat = [
    ['Categoria', 'Criadas', 'Devolvidas', 'Aprovadas', 'Reprovadas', 'Encaminhadas', 'Resolvidas', 'Retornadas', 'Rejeitadas'],
    ...[...cats.entries()]
      .map(([rotulo, v]) => [rotulo, ...metricasCat.map((m) => v[m] ?? 0)])
      .sort((a, b) => Number(b[1]) - Number(a[1])),
  ];

  // Por atendente (%): destino, até hoje, das criadas no período que foram à conferência.
  const pctDe = (parte: number, base: number) => dec(percentual(parte, base), 1);
  const porAtendPct = [
    ['Quem criou', 'Perfil', 'Criadas no período (foram à conferência)', 'Aprovadas (%)', 'Devolvidas (%)', 'Reprovadas (%)', 'Ainda em conferência (%)'],
    ...taxasPorAtendente(periodoCoorte, porId)
      .sort((a, b) => b.criadas - a.criadas)
      .map((l) => [l.rotulo, l.complemento ?? '', l.criadas, pctDe(l.aprovada, l.criadas), pctDe(l.devolvida, l.criadas), pctDe(l.reprovada, l.criadas), pctDe(l.em_conferencia, l.criadas)]),
  ];

  const metricasUpj = ['encaminhada', 'resolvida', 'retornada', 'rejeitada'] as const;
  const contaPor = (chave: (i: ReturnType<typeof n>[number]) => string) => {
    const mapa = new Map<string, Record<string, number>>();
    for (const m of metricasUpj) {
      for (const i of n(m)) {
        const k = chave(i);
        const v = mapa.get(k) ?? {};
        v[m] = (v[m] ?? 0) + 1;
        mapa.set(k, v);
      }
    }
    return mapa;
  };
  const upjMapa = contaPor((i) => i.anotacao.upj_id ?? 'sem-upj');
  const porUpjPlan = [
    ['UPJ', 'Encaminhadas', 'Resolvidas', 'Retornadas', 'Rejeitadas'],
    ...ctx.upjs.map((u) => {
      const v = upjMapa.get(u.id) ?? {};
      return [u.rotulo, v.encaminhada ?? 0, v.resolvida ?? 0, v.retornada ?? 0, v.rejeitada ?? 0];
    }).sort((a, b) => Number(b[1]) - Number(a[1])),
  ];
  const varaMapa = contaPor((i) => `${i.anotacao.upj_id ?? ''}|${i.anotacao.vara ?? ''}`);
  const porVaraPlan = [
    ['UPJ', 'Vara', 'Encaminhadas', 'Resolvidas', 'Retornadas', 'Rejeitadas'],
    ...ctx.upjs.flatMap((u) =>
      [...u.varas.map(String), ''].map((vara) => {
        const v = varaMapa.get(`${u.id}|${vara}`) ?? {};
        return [u.rotulo, vara ? `${vara}.ª Vara Cível` : 'Vara a confirmar', v.encaminhada ?? 0, v.resolvida ?? 0, v.retornada ?? 0, v.rejeitada ?? 0];
      })
    ).filter((l) => l[1] !== 'Vara a confirmar' || l.slice(2).some((x) => Number(x) > 0)),
  ];

  const tempos = [
    ['UPJ', 'Tempo médio até a decisão (h)', 'Mediana (h)', 'Tempo médio até a 1.ª leitura (h)', 'Resolvidas', 'Retornadas', 'Rejeitadas'],
    ...tempoPorUpj(respostas, ctx.upjs).map((t) => [t.rotulo, dec(t.resposta.media), dec(t.resposta.mediana), dec(t.leitura.media), t.resolvidas, t.retornadas, t.rejeitadas]),
  ];

  return [
    ['Resumo', resumo],
    ['Por atendente', porAtend],
    ['Por atendente (%)', porAtendPct],
    ['Por categoria', porCat],
    ['Por tipo', tipos],
    ['Por UPJ', porUpjPlan],
    ['Por Vara', porVaraPlan],
    ['Tempo por UPJ', tempos],
    ['Dados', linhasDados(dados, ctx)],
  ];
}

function planilhasMensais(dados: DadosMensais, meses: string[], ctx: ContextoRelatorio): [string, (string | number)[][]][] {
  const cab = ['Métrica', ...meses.map(rotuloMes)];
  const linha = (rotulo: string, valores: (number | string | null)[]) => [rotulo, ...valores.map((v) => (v == null ? '' : v))];
  const s = serieMensal(dados.linhas, meses, ['criada', 'devolvida', 'aprovada', 'reprovada', 'encaminhada', 'resolvida', 'retornada', 'rejeitada', 'urgentissima', 'reiterada']);
  const atend = new Map(dados.atendimentos.map((a) => [a.mes.slice(0, 10), a.quantidade]));
  const conf = tempoMedioMensal(dados.linhas, meses, 'conferencia');
  const resp = tempoMedioMensal(dados.linhas, meses, 'resposta_upj');
  const leit = tempoMedioMensal(dados.linhas, meses, 'resposta_upj', 'leitura');
  const atende = [
    cab,
    linha('Criadas', s.map((p) => p.criada)),
    linha('Devolvidas', s.map((p) => p.devolvida)),
    linha('Aprovadas', s.map((p) => p.aprovada)),
    linha('Reprovadas', s.map((p) => p.reprovada)),
    linha('Atendimentos resolvidos', meses.map((m) => atend.get(m) ?? null)),
    linha('Criadas por atendimentos (%)', s.map((p) => dec(percentual(p.criada, atend.get(p.mes)), 1))),
    linha('Aprovadas por atendimentos (%)', s.map((p) => dec(percentual(p.aprovada, atend.get(p.mes)), 1))),
    linha('Tempo médio de conferência (h)', conf.map((t) => dec(t.valor))),
  ];
  const upj = [
    cab,
    linha('Encaminhadas', s.map((p) => p.encaminhada)),
    linha('Resolvidas', s.map((p) => p.resolvida)),
    linha('Retornadas', s.map((p) => p.retornada)),
    linha('Rejeitadas', s.map((p) => p.rejeitada)),
    linha('Urgentíssimas', s.map((p) => p.urgentissima)),
    linha('Reiteradas', s.map((p) => p.reiterada)),
    linha('Tempo médio até a decisão (h)', resp.map((t) => dec(t.valor))),
    linha('Tempo médio até a 1.ª leitura (h)', leit.map((t) => dec(t.valor))),
  ];
  // Uma linha por UPJ e mês, para cruzar fora do app.
  const porUpj: (string | number)[][] = [['Mês', 'UPJ', 'Encaminhadas', 'Resolvidas', 'Retornadas', 'Rejeitadas', 'Urgentíssimas', 'Reiteradas', 'Tempo médio até a decisão (h)']];
  for (const u of ctx.upjs) {
    const su = serieMensal(dados.linhas, meses, ['encaminhada', 'resolvida', 'retornada', 'rejeitada', 'urgentissima', 'reiterada'], u.id);
    const tu = tempoMedioMensal(dados.linhas, meses, 'resposta_upj', 'horas', u.id);
    su.forEach((p, i) =>
      porUpj.push([rotuloMes(p.mes), u.rotulo, p.encaminhada, p.resolvida, p.retornada, p.rejeitada, p.urgentissima, p.reiterada, dec(tu[i].valor)])
    );
  }
  return [
    ['Mensal TJSP Atende', atende],
    ['Mensal UPJs', upj],
    ['Mensal por UPJ', porUpj],
  ];
}

function nomeArquivo(ctx: ContextoRelatorio, ext: string): string {
  return `estatisticas-prioridades_${ctx.inicio}_a_${ctx.fim}.${ext}`;
}

export function exportarExcel(ctx: ContextoRelatorio, periodo: DadosPeriodo | null, mensal: { dados: DadosMensais; meses: string[] } | null): void {
  const wb = XLSX.utils.book_new();
  const planilhas = [
    ...(periodo ? planilhasPeriodo(periodo, ctx) : []),
    ...(mensal ? planilhasMensais(mensal.dados, mensal.meses, ctx) : []),
  ];
  for (const [nome, linhas] of planilhas) {
    const ws = XLSX.utils.aoa_to_sheet(linhas);
    ws['!cols'] = (linhas[0] ?? []).map((_, i) => ({ wch: i === 0 ? 42 : 18 }));
    XLSX.utils.book_append_sheet(wb, ws, nome.slice(0, 31));
  }
  XLSX.writeFile(wb, nomeArquivo(ctx, 'xlsx'));
}

/** CSV dos dados brutos do período (separador ";" e acentos corretos no Excel). */
export function exportarCsv(ctx: ContextoRelatorio, periodo: DadosPeriodo): void {
  const linhas = linhasDados(periodo, ctx);
  const celula = (v: string | number | boolean) => {
    const t = String(v ?? '');
    return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const texto = '﻿' + linhas.map((l) => l.map(celula).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo(ctx, 'csv');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Abre uma janela só com o relatório (estilos do app copiados) e chama a
 * impressão; no diálogo, "Salvar como PDF" gera o arquivo.
 * Retorna false se o navegador bloqueou a janela.
 */
export function imprimirRelatorio(elemento: HTMLElement, titulo: string): boolean {
  const janela = window.open('', '_blank', 'width=1200,height=860');
  if (!janela) return false;
  const estilos = [...document.querySelectorAll('style, link[rel="stylesheet"]')].map((n) => n.outerHTML).join('\n');
  const escapar = (t: string) => t.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c] ?? c);
  janela.document.open();
  janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><base href="${escapar(document.baseURI)}"><title>${escapar(titulo)}</title>${estilos}
<style>
  @page { size: A4 landscape; margin: 10mm; }
  html, body { background: #fff !important; margin: 0; }
  body { padding: 0 6mm; }
  .pu2-sem-impressao { display: none !important; }
  .pu2-est-rolagem, .pu2-est-rolagem-h { max-height: none !important; overflow: visible !important; }
  .pu2-est-secao, .pu2-est-detalhe, .pu2-est-cartao, .pu2-est-grafico, tr { break-inside: avoid; }
</style></head><body class="pu2 pu2-impressao">${elemento.outerHTML}</body></html>`);
  janela.document.close();
  // Dá tempo para as fontes e estilos carregarem.
  setTimeout(() => {
    janela.focus();
    janela.print();
  }, 700);
  return true;
}
