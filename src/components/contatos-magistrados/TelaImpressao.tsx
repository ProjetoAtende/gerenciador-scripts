/** Versão para Impressão: folhas A4 em pé, no modelo publicado no Balcão Virtual. */
import React, { useLayoutEffect, useRef, useState } from 'react';
import type { Unidade } from '../../services/contatosMagistradosService';
import { TituloTela } from '../prazos-upjs/pecas';
import { atendimento, contatoDoSubstituto, dataBr, DIAS, porExtenso, VAGAS, VARAS, type Cadastro, type Textos } from './contatosRegras';
import { Caixa, Erro } from './pecasContatos';

interface LinhaFolha {
  vaga: string;
  nome: string;
  nota: string;
  dias: string[];
  email: string;
}
/** Linhas de uma Vara no PDF público: sem sala, observações nem campos personalizados. */
export function linhasDaVara(c: Cadastro, vara: number, dia: string): LinhaFolha[] {
  return VAGAS.flatMap((g): LinhaFolha[] => {
    const { titular: t, substituicao: s, ativos } = atendimento(c, vara, g, dia);
    if (s && ativos.length) {
      return ativos.map((x, i) => {
        const fim = x.fim || s.fim;
        const partes = [`respondendo por ${t?.nome ?? 'titular'}${fim ? ` até ${dataBr(fim)}` : ''}`, x.crit];
        return { vaga: i ? '' : g, nome: x.nome, nota: `(${partes.filter(Boolean).join('; ')})`, dias: x.dias, email: contatoDoSubstituto(x, t).email };
      });
    }
    // Ausência sem substituto naquele dia: sai o titular, com o contato do gabinete.
    return [{ vaga: g, nome: t?.nome ?? '—', nota: t?.responde ? '(responde pela vara)' : '', dias: t?.dias ?? [], email: t?.email ?? '' }];
  });
}

const Grupo: React.FC<{ cadastro: Cadastro; vara: number; dia: string; emailVara: string }> = ({ cadastro, vara, dia, emailVara }) => {
  const linhas = linhasDaVara(cadastro, vara, dia);
  return (
    <tbody data-vara={vara}>
      {linhas.map((x, i) => (
        <tr key={i}>
          {i === 0 && (
            <th rowSpan={linhas.length} scope="rowgroup">
              <b>{vara}ª</b>
              {emailVara && <a href={`mailto:${emailVara}`}>{emailVara}</a>}
            </th>
          )}
          <td className="t">{x.vaga}</td>
          <td className="n">
            {x.nome} {x.nota && <small>{x.nota}</small>}
          </td>
          <td className="d">
            {DIAS.map((d) => (
              <i key={d} className={x.dias.includes(d) ? 'on' : ''}>
                {d}
              </i>
            ))}
          </td>
          <td className="e">{x.email && <a href={`mailto:${x.email}`}>{x.email}</a>}</td>
        </tr>
      ))}
    </tbody>
  );
};
const Cabecalho = () => (
  <thead>
    <tr>
      <th>Vara e e-mail</th>
      <th>Tit.</th>
      <th>Magistrado</th>
      <th>Atendimento presencial</th>
      <th>E-mail do gabinete</th>
    </tr>
  </thead>
);
const Capa: React.FC<{ textos: Textos }> = ({ textos }) => (
  <div className="bv-capa">
    <div className="bv-tit">
      <img src={`${import.meta.env.BASE_URL}tjsp-atende-logo.png`} alt="TJSP Atende" />
      <div>
        <h1>Atendimento dos magistrados</h1>
        <p>1ª a 45ª Varas Cíveis do Foro Central da Comarca da Capital – Fórum João Mendes Júnior. Dias de atendimento presencial e e-mail do gabinete para agendamento.</p>
      </div>
    </div>
    <p className="bv-nota">As varas estão em ordem numérica. Para localizar uma vara ou um magistrado, use Ctrl+F (Cmd+F no Mac). Os endereços de e-mail são clicáveis.</p>
    {textos.aviso && (
      <div className="bv-aviso">
        <b>Antes de escrever ao gabinete</b>
        <br />
        {textos.aviso}
      </div>
    )}
  </div>
);
const Fim: React.FC<{ textos: Textos }> = ({ textos }) => (
  <div className="bv-fim">
    <p>
      <b>SEG</b> dia de atendimento presencial&nbsp; •&nbsp; <i>SEG</i> teletrabalho
    </p>
    {textos.fontes && <p>{textos.fontes}</p>}
    <p>Para dúvidas sobre o seu processo, utilize o Balcão Virtual do TJSP Atende.</p>
  </div>
);

/** Altura útil de cada folha para a tabela, em pontos (A4 = 1.122, menos faixa do alto e rodapé). */
const ALTURA_UTIL = 1000;
/** A capa dispensa a faixa do alto (42 + 19 de margem). */
const FAIXA_DO_ALTO = 61;

/** Abre uma janela só com as folhas e chama a impressão. Retorna false se o navegador bloqueou a janela. */
function imprimirFolhas(folhas: HTMLElement, dia: string): boolean {
  const janela = window.open('', '_blank', 'width=900,height=1000');
  if (!janela) return false;
  const estilos = [...document.querySelectorAll('style, link[rel="stylesheet"]')].map((n) => n.outerHTML).join('\n');
  const base = document.createElement('base');
  base.href = document.baseURI;
  janela.document.open();
  janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">${base.outerHTML}<title>Atendimento dos magistrados - ${dia}</title>${estilos}
<style>@page { size: A4 portrait; margin: 0; } html, body { background: #fff !important; margin: 0; height: auto; overflow: visible; }</style>
</head><body class="bv-impressao">${folhas.innerHTML}</body></html>`);
  janela.document.close();
  // Dá tempo para o logotipo, as fontes e os estilos carregarem.
  setTimeout(() => {
    janela.focus();
    janela.print();
  }, 700);
  return true;
}

export const TelaImpressao: React.FC<{ cadastro: Cadastro; hoje: string; textos: Textos; unidades: Record<string, Unidade>; onVoltar: () => void }> = ({ cadastro, hoje, textos, unidades, onVoltar }) => {
  const [dia, setDia] = useState(hoje);
  const [folhas, setFolhas] = useState<number[][]>([VARAS]);
  const [bloqueada, setBloqueada] = useState(false);
  const medida = useRef<HTMLDivElement>(null);
  const impressao = useRef<HTMLDivElement>(null);

  // Mede cada Vara e distribui pelas folhas, sem partir uma Vara ao meio.
  useLayoutEffect(() => {
    let vivo = true;
    const medir = () => {
      const raiz = medida.current;
      if (!vivo || !raiz) return;
      const altura = (seletor: string) => raiz.querySelector(seletor)?.getBoundingClientRect().height ?? 0;
      const cabecalho = altura('thead');
      let livre = ALTURA_UTIL + FAIXA_DO_ALTO - altura('.bv-capa') - cabecalho;
      const novas: number[][] = [[]];
      VARAS.forEach((n) => {
        const a = altura(`[data-vara="${n}"]`);
        if (a > livre) {
          novas.push([]);
          livre = ALTURA_UTIL - cabecalho;
        }
        novas[novas.length - 1].push(n);
        livre -= a;
      });
      if (altura('.bv-fim') + 10 > livre) novas.push([]);
      setFolhas(novas);
    };
    medir();
    void document.fonts?.ready.then(medir);
    return () => {
      vivo = false;
    };
  }, [cadastro, dia, textos]);

  const emVigor = cadastro.substituicoes.filter((s) => s.inicio <= dia && (!s.fim || s.fim >= dia)).length;
  const grupo = (n: number) => <Grupo key={n} cadastro={cadastro} vara={n} dia={dia} emailVara={unidades[`V${n}`]?.email ?? ''} />;
  return (
    <div>
      <TituloTela
        icone="impressora"
        onVoltar={onVoltar}
        acoes={
          <button type="button" className="pu2-botao pu2-botao-primario" onClick={() => impressao.current && setBloqueada(!imprimirFolhas(impressao.current, dia))}>
            Imprimir / PDF
          </button>
        }
      >
        Versão para Impressão
      </TituloTela>
      <Erro texto={bloqueada ? 'O navegador bloqueou a janela de impressão. Permita janelas pop-up para este site e tente de novo.' : null} />
      <div className="pu2-bloco ct-escolha ct-imp">
        <Caixa rotulo="Contatos em vigor no dia">
          <input type="date" className="pu2-entrada" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
        </Caixa>
        <div className="ct-dica">
          <span>
            <b>
              {emVigor} {emVigor === 1 ? 'substituição' : 'substituições'}
            </b>{' '}
            neste dia, em {folhas.length} folhas A4. Para gerar o arquivo, escolha “Salvar como PDF” na janela de impressão.
          </span>
        </div>
      </div>
      <div className="bv-medida" aria-hidden="true" ref={medida}>
        <Capa textos={textos} />
        <table className="bv-tab">
          <Cabecalho />
          {VARAS.map(grupo)}
        </table>
        <Fim textos={textos} />
      </div>
      <div className="fl-rolagem" ref={impressao}>
        {folhas.map((varas, i) => (
          <div key={i} className="bv-folha">
            {i === 0 ? (
              <Capa textos={textos} />
            ) : (
              <div className="bv-topo">
                <b>TJSP Atende</b>
                <span>Varas Cíveis do Foro Central – Fórum João Mendes Júnior</span>
              </div>
            )}
            {varas.length > 0 && (
              <table className="bv-tab">
                <Cabecalho />
                {varas.map(grupo)}
              </table>
            )}
            {i === folhas.length - 1 && <Fim textos={textos} />}
            <div className="bv-pe">
              <span>
                TJSP Atende – Foro Central Cível&nbsp; |&nbsp; Atendimento dos magistrados&nbsp; |&nbsp; Atualizado em {porExtenso(dia)}
              </span>
              <span>Página {i + 1}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
