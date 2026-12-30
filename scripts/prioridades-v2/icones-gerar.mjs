// Gera src/components/prioridades-v2/icones.ts a partir dos pacotes @iconify-json e de SVGs do Penpot.
import fs from 'node:fs'; import path from 'node:path';
const [iconifyDir, penpotDir, saida] = process.argv.slice(2);
const MAPA = {
  nova: 'el:plus-sign', voltar: 'akar-icons:triangle-left-fill', avancar: 'akar-icons:triangle-right-fill',
  aviso: 'bi:exclamation-octagon-fill', info: 'bi:info-circle', fechar: 'mdi:refresh', copiar: 'mdi:content-copy',
  check: 'mdi:checkbox-marked', alerta: 'mdi:alert-circle', 'radio-on': 'mdi:radiobox-marked', 'radio-off': 'mdi:radiobox-blank',
  'ag-conferencia': 'ix:eye-magnifying-glass', devolvidas: 'akar-icons:arrow-back-thick-fill',
  aprovadas: 'ic:round-thumb-up-off-alt', reprovadas: 'ic:round-thumb-down-alt',
  urgentissimas: 'mdi:fire', reiteradas: 'penpot:Item_-_Reiteradas__svg__14',
  novas: 'boxicons:sparkles-alt-filled', 'em-analise': 'mingcute:loading-4-fill', retornadas: 'glyphs:stop-hand-bold',
  resolvidas: 'penpot:Item_-_Resolvidas__svg__19', rejeitadas: 'penpot:Item_-_Rejeitadas__svg__18',
  historico: 'hugeicons:transaction-history', designacoes: 'carbon:user-filled',
  configuracoes: 'material-symbols:manufacturing-rounded', 'log-acessos': 'icon-park-outline:log',
  estatisticas: 'bi:bar-chart-fill', creditos: 'streamline-sharp:attribution-solid',
  'cat-mle': 'fa6-solid:money-check-dollar', 'cat-sisbajud': 'lets-icons:lock-fill', 'cat-pesquisas': 'ant-design:home-filled',
  'cat-cadastro': 'fa6-solid:user-tag', 'cat-expedicao': 'reicon:award-certificate-filled',
  'cat-movimentacao': 'fa6-solid:arrow-right-arrow-left', 'cat-publicacao': 'boxicons:newspaper-filled',
  'cat-audiencias': 'fluent-mdl2:decision-solid',
};
const sets = {}; const creditos = new Map();
const out = {};
for (const [nome, ref] of Object.entries(MAPA)) {
  const [prefixo, icone] = ref.split(':');
  if (prefixo === 'penpot') {
    const svg = fs.readFileSync(path.join(penpotDir, icone + '.svg'), 'utf8');
    const vb = svg.match(/viewBox="([^"]+)"/)[1];
    const corpo = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')
      .replace(/fill="#(?:ffffff|fff)"/gi, 'fill="currentColor"').replace(/stroke="#(?:ffffff|fff)"/gi, 'stroke="currentColor"');
    out[nome] = { viewBox: vb, body: corpo };
    creditos.set('Desenhos do Penpot (TJSP Atende)', 'maquete');
    continue;
  }
  const j = sets[prefixo] ??= JSON.parse(fs.readFileSync(path.join(iconifyDir, 'node_modules/@iconify-json', prefixo, 'icons.json'), 'utf8'));
  let ic = j.icons[icone]; let base = icone;
  if (!ic && j.aliases?.[icone]) { base = j.aliases[icone].parent; ic = j.icons[base]; }
  if (!ic) throw new Error('Ícone não encontrado: ' + ref);
  const w = ic.width ?? j.width ?? 16, h = ic.height ?? j.height ?? 16, l = ic.left ?? 0, t = ic.top ?? 0;
  out[nome] = { viewBox: `${l} ${t} ${w} ${h}`, body: ic.body };
  { const info = JSON.parse(fs.readFileSync(path.join(iconifyDir, 'node_modules/@iconify-json', prefixo, 'info.json'), 'utf8')); creditos.set(info.name ?? prefixo, `${info.author?.name ?? ''} — ${info.license?.title ?? ''}`); }
}
// Desenhos próprios (v3, 29/12/2026): categorias "E-mail" e "Físicos".
out['cat-email'] = { viewBox: '0 0 24 24', body: '<path fill="currentColor" d="M3 4h18a2 2 0 0 1 2 1.7L12 13 1 5.7A2 2 0 0 1 3 4"/><path fill="currentColor" d="m1 8.2 10.45 6.9a1 1 0 0 0 1.1 0L23 8.2V18a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2z"/>' };
out['cat-fisicos'] = { viewBox: '0 0 24 24', body: '<path fill="currentColor" d="M2 3h20a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1"/><path fill="currentColor" fill-rule="evenodd" d="M2.5 9.5h19V19a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2zM9 12a1 1 0 0 0 0 2h6a1 1 0 0 0 0-2z"/>' };
// Lista "Retidas" (v3, 30/12/2026).
out['retidas'] = { viewBox: '0 0 24 24', body: '<path fill="currentColor" fill-rule="evenodd" d="M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21M8 7h2.8v10H8zm5.2 0H16v10h-2.8z"/>' };
// Preferências, foto e menu do celular (v3, 30/12/2026).
out['preferencias'] = { viewBox: '0 0 24 24', body: '<path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M3 6h7m6 0h5M3 12h3m6 0h9M3 18h9m6 0h3"/><circle cx="13" cy="6" r="2.6" fill="currentColor"/><circle cx="9" cy="12" r="2.6" fill="currentColor"/><circle cx="15" cy="18" r="2.6" fill="currentColor"/>' };
out['pessoa'] = { viewBox: '0 0 24 24', body: '<path fill="currentColor" d="M12 12a4.6 4.6 0 1 0 0-9.2 4.6 4.6 0 0 0 0 9.2m0 2.2c-4.600 0-8.400 2.400-8.400 5.600v1.400h16.800v-1.400c0-3.200-3.800-5.600-8.400-5.600"/>' };
out['menu'] = { viewBox: '0 0 24 24', body: '<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M4 6.500h16M4 12h16M4 17.500h16"/>' };
const ts = `/* Arquivo GERADO por scripts de apoio (não editar à mão).
 * Ícones da v2 de Prioridades e Urgências, embutidos (sem chamadas externas).
 * Origem: conjuntos do Iconify indicados no guia de ícones das maquetes, e alguns desenhos do próprio Penpot.
 */
export const ICONES = ${JSON.stringify(out, null, 1)} as const;

export type NomeIcone = keyof typeof ICONES;

/** Conjuntos usados e licenças (exibidos na tela Créditos). */
export const CREDITOS_ICONES: { conjunto: string; autorLicenca: string }[] = ${JSON.stringify([...creditos].map(([conjunto, autorLicenca]) => ({ conjunto, autorLicenca })), null, 1)};
`;
fs.writeFileSync(saida, ts);
console.log(Object.keys(out).length, 'ícones;', [...creditos.keys()].join(', '));
