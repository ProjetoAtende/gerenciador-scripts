/** Versão para Impressão: folha A4 deitada, em preto e branco, no modelo da planilha. */
import React, { useRef, useState } from 'react';
import type { QuadroPrazos } from '../../services/prazosUpjsService';
import type { Upj } from '../../types/Prioridades';
import icone from './assets/icone-prazos.png';
import { ICONE_CATEGORIA_PRAZO, IconePrazos } from './IconePrazos';
import { faixaCurta, NomeItem, nomeUpj, TituloTela } from './pecas';
import { CATEGORIAS, dataBr, ITENS, textoPrazo } from './prazosRegras';
import { prazoDe, ultimoDia } from './TelaUpj';

const QuadroFolha: React.FC<{ quadro: QuadroPrazos; upj: Upj }> = ({ quadro, upj }) => {
  const dia = ultimoDia(quadro, upj.id);
  return (
    <div className="fl-quadro">
      <div className="fl-topo">
        <span>{faixaCurta(upj)} Varas Cíveis</span>
        <span>{nomeUpj(upj)}</span>
      </div>
      <div className="fl-corpo">
        {CATEGORIAS.map((c) => (
          <React.Fragment key={c.id}>
            <div className="fl-cat">
              <IconePrazos nome={ICONE_CATEGORIA_PRAZO[c.id]} tamanho={11} />
              {c.id === 'mle' ? c.nome : c.nome.toUpperCase()}
            </div>
            {ITENS.filter((i) => i.cat === c.id).map((i) => {
              const p = prazoDe(quadro, upj.id, i.id);
              const texto = p ? textoPrazo(p.prazo, true) : '—';
              return (
                <div key={i.id} className="fl-lin">
                  <span>
                    <NomeItem id={i.id} />
                  </span>
                  <b className={texto.length > 24 ? 'menor quebra' : texto.length > 12 ? 'menor' : undefined}>{texto}</b>
                </div>
              );
            })}
          </React.Fragment>
        ))}
      </div>
      <div className="fl-pe">
        <span>Dados atualizados em:</span>
        <span>{dia ? dataBr(dia) : '—'}</span>
      </div>
    </div>
  );
};

/** A4 deitada (210 mm de altura) menos as margens de 7 mm, a 96 pontos por polegada, com pequena folga. */
const ALTURA_UTIL_PX = 736;

/** Abre uma janela só com a folha e chama a impressão. Retorna false se o navegador bloqueou a janela. */
function imprimirFolha(folha: HTMLElement): boolean {
  const janela = window.open('', '_blank', 'width=1200,height=860');
  if (!janela) return false;
  const estilos = [...document.querySelectorAll('style, link[rel="stylesheet"]')].map((n) => n.outerHTML).join('\n');
  const base = document.createElement('base');
  base.href = document.baseURI;
  janela.document.open();
  janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">${base.outerHTML}<title>Prazos das UPJs</title>${estilos}
<style>@page { size: A4 landscape; margin: 7mm; } html, body { background: #fff !important; margin: 0; height: auto; overflow: visible; } body { width: 283mm; }</style>
</head><body class="pz-impressao">${folha.outerHTML}</body></html>`);
  janela.document.close();
  // Dá tempo para as fontes e estilos carregarem.
  setTimeout(() => {
    const pagina = janela.document.querySelector<HTMLElement>('.folha');
    // Muitos textos longos em "Outros" aumentam a folha: ela encolhe até caber em uma página.
    for (let zoom = 0.94; pagina && zoom > 0.6 && pagina.getBoundingClientRect().height > ALTURA_UTIL_PX; ) {
      zoom -= 0.03;
      pagina.style.setProperty('zoom', String(zoom));
    }
    janela.focus();
    janela.print();
  }, 700);
  return true;
}

export const TelaImpressao: React.FC<{ quadro: QuadroPrazos; upjs: Upj[]; upjFixa: Upj | null; onVoltar: () => void }> = ({ quadro, upjs, upjFixa, onVoltar }) => {
  const folha = useRef<HTMLDivElement>(null);
  const [bloqueada, setBloqueada] = useState(false);
  return (
    <div>
      <TituloTela
        icone="impressora"
        onVoltar={onVoltar}
        acoes={
          <button type="button" className="pu2-botao pu2-botao-primario" onClick={() => folha.current && setBloqueada(!imprimirFolha(folha.current))}>
            Imprimir / PDF
          </button>
        }
      >
        Versão para Impressão
      </TituloTela>
      <p className="pu2-subtitulo">
        {upjFixa ? `Só os prazos da ${nomeUpj(upjFixa)}.` : 'Uma folha A4 deitada, com as nove UPJs.'} Nos prazos detalhados, sai o mais antigo. Para gerar o arquivo, escolha “Salvar como PDF” na janela de impressão.
      </p>
      {bloqueada && (
        <div className="pu2-caixa pu2-caixa-erro" role="alert">
          O navegador bloqueou a janela de impressão. Permita janelas pop-up para este site e tente de novo.
        </div>
      )}
      <div className="fl-rolagem">
        <div className={`folha${upjFixa ? ' uma' : ''}`} ref={folha}>
          <div className="fl-cab">
            <img src={icone} alt="" />
            TJSP ATENDE
          </div>
          <div className="fl-sub">
            <span>Prazos de Cumprimento das UPJs</span>
            <span>Impresso em {dataBr(quadro.hoje)}</span>
          </div>
          <div className="fl-grade">
            {(upjFixa ? [upjFixa] : upjs).map((u) => (
              <QuadroFolha key={u.id} quadro={quadro} upj={u} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
