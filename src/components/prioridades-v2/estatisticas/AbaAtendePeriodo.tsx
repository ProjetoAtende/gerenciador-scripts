/** Aba "TJSP Atende · Período": criadas, devolvidas, aprovadas, reprovadas e tempo de conferência. */
import React, { useEffect, useMemo, useState } from 'react';
import type { AnotacaoEstatistica, DadosPeriodo } from '../../../services/prioridadesEstatisticasService';
import { CartaoMetrica, GraficoRanking, PainelDetalhe, Secao, TabelaFatos, TabelaRanking, TabelaTaxas } from './componentes';
import {
  atendimentosDoPeriodo,
  formatarDuracao,
  formatarNumero,
  formatarPercentual,
  itensDoTipo,
  ordenarTaxas,
  percentual,
  porAtendente,
  porCategoria,
  porTipo,
  resumoTempo,
  rotuloMes,
  taxasPorAtendente,
} from './estatisticasCalculo';

type Metrica = 'criada' | 'devolvida' | 'aprovada' | 'reprovada';
type Visao = 'lista' | 'atendente' | 'atendente-pct' | 'categoria' | 'tipo';

const METRICAS: { chave: Metrica; titulo: string; plural: string; data: string }[] = [
  { chave: 'criada', titulo: 'Criadas', plural: 'Anotações criadas', data: 'Criada em' },
  { chave: 'devolvida', titulo: 'Devolvidas', plural: 'Anotações devolvidas', data: 'Devolvida em' },
  { chave: 'aprovada', titulo: 'Aprovadas', plural: 'Anotações aprovadas na conferência', data: 'Aprovada em' },
  { chave: 'reprovada', titulo: 'Reprovadas', plural: 'Anotações reprovadas', data: 'Reprovada em' },
];

// Ordem pedida pela Dra. Paula (06/12/2026).
const VISOES: { chave: Visao; rotulo: string }[] = [
  { chave: 'lista', rotulo: 'Listar todas' },
  { chave: 'atendente', rotulo: 'Por atendente' },
  { chave: 'atendente-pct', rotulo: 'Por atendente (%)' },
  { chave: 'categoria', rotulo: 'Por categoria' },
  { chave: 'tipo', rotulo: 'Por tipo' },
];

interface Props {
  dados: DadosPeriodo;
  porId: Map<number, AnotacaoEstatistica>;
  inicio: string;
  fim: string;
  rotuloUpj: (id: string | null) => string;
  rotuloTipo: (codigo: string) => string;
  /** Valor avulso digitado pelo Gestor (vale só para esta consulta). */
  atendimentosAvulso: string;
  onAtendimentosAvulso: (v: string) => void;
  onEditarAtendimentos: () => void;
}

export const AbaAtendePeriodo: React.FC<Props> = ({
  dados,
  porId,
  inicio,
  fim,
  rotuloUpj,
  rotuloTipo,
  atendimentosAvulso,
  onAtendimentosAvulso,
  onEditarAtendimentos,
}) => {
  const [detalhe, setDetalhe] = useState<{ metrica: Metrica; visao: Visao } | null>(null);
  const [listaConferencia, setListaConferencia] = useState(false);
  const [calculado, setCalculado] = useState<number | null>(null);

  const itens = useMemo(
    () => Object.fromEntries(METRICAS.map((m) => [m.chave, itensDoTipo(dados.eventos, porId, m.chave)])) as Record<Metrica, ReturnType<typeof itensDoTipo>>,
    [dados, porId]
  );
  const diretas = useMemo(() => itens.criada.filter((i) => i.fato.detalhe === 'direta').length, [itens]);
  const taxas = useMemo(() => taxasPorAtendente(dados.coorte, porId), [dados.coorte, porId]);

  const conferencias = useMemo(() => itensDoTipo(dados.eventos, porId, 'conferencia'), [dados, porId]);
  const tempoConf = useMemo(() => resumoTempo(conferencias.map((i) => i.fato.horas)), [conferencias]);
  const conferenciasOrdenadas = useMemo(
    () => [...conferencias].sort((a, b) => (b.fato.horas ?? 0) - (a.fato.horas ?? 0)),
    [conferencias]
  );
  // Retida não é decisão de mérito: fica fora do percentual da 1.ª conferência.
  const decididas = conferencias.filter((i) => i.fato.detalhe !== 'retida').length;
  const aprovadasNa1a = conferencias.filter((i) => i.fato.detalhe === 'aprovada').length;

  // Atendimentos: soma dos meses gravados quando o período cobre meses inteiros.
  const gravados = useMemo(() => atendimentosDoPeriodo(dados.atendimentos, inicio, fim), [dados.atendimentos, inicio, fim]);
  useEffect(() => {
    if (gravados.soma != null) {
      onAtendimentosAvulso(String(gravados.soma));
      setCalculado(gravados.soma);
    } else {
      setCalculado(null);
    }
    // Só quando o período ou os valores gravados mudam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gravados.soma, inicio, fim]);

  const calcular = () => {
    const n = Number(atendimentosAvulso.replace(/\D/g, ''));
    setCalculado(atendimentosAvulso.trim() && n > 0 ? n : null);
  };

  const alternar = (metrica: Metrica, visao: Visao) =>
    setDetalhe((d) => (d && d.metrica === metrica && d.visao === visao ? null : { metrica, visao }));

  const m = detalhe ? METRICAS.find((x) => x.chave === detalhe.metrica)! : null;

  return (
    <div>
      <div className="pu2-est-cartoes">
        {METRICAS.map((x) => (
          <CartaoMetrica
            key={x.chave}
            titulo={x.titulo}
            valor={itens[x.chave].length}
            nota={x.chave === 'criada' && diretas > 0 ? `${formatarNumero(diretas)} criada(s) pelo Gestor direto para a UPJ` : undefined}
            botoes={VISOES.map((v) => ({
              rotulo: v.rotulo,
              ativo: detalhe?.metrica === x.chave && detalhe.visao === v.chave,
              onClick: () => alternar(x.chave, v.chave),
            }))}
          />
        ))}
      </div>

      {detalhe && m && (
        <PainelDetalhe
          titulo={`${m.plural} · ${VISOES.find((v) => v.chave === detalhe.visao)!.rotulo.toLowerCase()}`}
          subtitulo={
            detalhe.visao === 'atendente-pct' && m.chave !== 'criada'
              ? `Base: ${formatarNumero(dados.coorte.length)} anotação(ões) criadas no período que foram à conferência`
              : `${formatarNumero(itens[m.chave].length)} anotação(ões) no período`
          }
          onFechar={() => setDetalhe(null)}
        >
          {detalhe.visao === 'lista' && (
            <TabelaFatos itens={itens[m.chave]} rotuloUpj={rotuloUpj} rotuloTipo={rotuloTipo} rotuloData={m.data} />
          )}
          {detalhe.visao === 'atendente' && (() => {
            const linhas = porAtendente(itens[m.chave]);
            return (
              <>
                <GraficoRanking linhas={linhas} rotuloValor={m.titulo} />
                <TabelaRanking linhas={linhas} rotuloLinha="Quem criou" rotuloValor={m.titulo} />
              </>
            );
          })()}
          {detalhe.visao === 'atendente-pct' && m.chave === 'criada' && (() => {
            // Em "Criadas", o percentual é a participação de cada pessoa no total criado.
            const linhas = porAtendente(itens.criada);
            const total = itens.criada.length;
            return (
              <>
                <p className="pu2-ajuda">Participação de cada pessoa no total de anotações criadas no período.</p>
                <GraficoRanking linhas={linhas.map((l) => ({ ...l, n: percentual(l.n, total) ?? 0 }))} rotuloValor="Participação" percentual />
                <TabelaRanking linhas={linhas} rotuloLinha="Quem criou" rotuloValor="Criadas" />
              </>
            );
          })()}
          {detalhe.visao === 'atendente-pct' && m.chave !== 'criada' && (() => {
            const taxa = m.chave as 'aprovada' | 'devolvida' | 'reprovada';
            const linhas = ordenarTaxas(taxas, taxa);
            return (
              <>
                <p className="pu2-ajuda">
                  Das anotações que cada pessoa criou no período e que foram à conferência, quantas foram{' '}
                  {m.titulo.toLowerCase()} até hoje. As diretas do Gestor ficam fora. As taxas não somam 100%: uma
                  anotação devolvida e depois aprovada conta nas duas. Repare na quantidade criada: com poucas
                  anotações, uma só já muda muito o percentual.
                </p>
                <GraficoRanking
                  linhas={linhas.map((l) => ({ chave: l.chave, rotulo: l.rotulo, n: percentual(l[taxa], l.criadas) ?? 0 }))}
                  rotuloValor={`% ${m.titulo.toLowerCase()}`}
                  percentual
                />
                <TabelaTaxas linhas={linhas} destaque={taxa} />
              </>
            );
          })()}
          {detalhe.visao === 'categoria' && (() => {
            const linhas = porCategoria(itens[m.chave]);
            return (
              <>
                <GraficoRanking linhas={linhas} rotuloValor={m.titulo} />
                <TabelaRanking linhas={linhas} rotuloLinha="Categoria" rotuloValor={m.titulo} />
              </>
            );
          })()}
          {detalhe.visao === 'tipo' && (() => {
            const linhas = porTipo(itens[m.chave], rotuloTipo);
            return (
              <>
                <GraficoRanking linhas={linhas} rotuloValor={m.titulo} />
                <TabelaRanking linhas={linhas} rotuloLinha="Tipo da prioridade ou urgência" rotuloValor={m.titulo} />
              </>
            );
          })()}
        </PainelDetalhe>
      )}

      <Secao
        titulo="Dados percentuais"
        ajuda="Os atendimentos resolvidos vêm do Balcão Virtual do TJSP Atende. Quando o período cobre meses inteiros já gravados, o número aparece sozinho; senão, digite o valor do período e clique em Calcular (ele não é gravado)."
        acoes={
          <button type="button" className="pu2-botao pu2-botao-link pu2-sem-impressao" onClick={onEditarAtendimentos}>
            Gravar meses encerrados
          </button>
        }
      >
        <div className="pu2-est-atendimentos">
          <label className="pu2-est-campo">
            <span>Atendimentos resolvidos no período</span>
            <input
              className="pu2-entrada"
              inputMode="numeric"
              value={atendimentosAvulso}
              onChange={(e) => onAtendimentosAvulso(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && calcular()}
              placeholder="Ex.: 1250"
              aria-label="Atendimentos resolvidos no período"
            />
          </label>
          <button type="button" className="pu2-botao pu2-botao-primario pu2-sem-impressao" onClick={calcular}>
            Calcular
          </button>
          <span className="pu2-ajuda">
            {gravados.soma != null
              ? `Soma dos meses gravados: ${gravados.meses.map(rotuloMes).join(', ')}.`
              : gravados.inteiros
                ? `Sem valor gravado para: ${gravados.faltando.map(rotuloMes).join(', ')}. Grave o mês ou digite o valor.`
                : 'O período não cobre meses inteiros: digite o valor do período.'}
          </span>
        </div>
        <div className="pu2-est-cartoes pu2-est-cartoes-pequenos">
          <CartaoMetrica titulo="Criadas por atendimentos resolvidos" valor={formatarPercentual(percentual(itens.criada.length, calculado))} />
          <CartaoMetrica titulo="Aprovadas por atendimentos resolvidos" valor={formatarPercentual(percentual(itens.aprovada.length, calculado))} />
          <CartaoMetrica
            titulo="Aprovadas na 1.ª conferência"
            valor={formatarPercentual(percentual(aprovadasNa1a, decididas))}
            nota={`${formatarNumero(aprovadasNa1a)} de ${formatarNumero(decididas)} conferidas no período`}
          />
        </div>
      </Secao>

      <Secao
        titulo="Tempo de conferência"
        ajuda="Da criação da anotação até a primeira decisão do Gestor ou Conferente (aprovar, devolver, reter ou reprovar), contando só dias com expediente. Entram as anotações conferidas no período."
        acoes={
          <button
            type="button"
            className={`pu2-est-mini${listaConferencia ? ' ativo' : ''} pu2-sem-impressao`}
            onClick={() => setListaConferencia((v) => !v)}
            aria-pressed={listaConferencia}
          >
            Listar todas
          </button>
        }
      >
        <div className="pu2-est-cartoes pu2-est-cartoes-pequenos">
          <CartaoMetrica titulo="Tempo médio" valor={formatarDuracao(tempoConf.media)} />
          <CartaoMetrica titulo="Mediana" valor={formatarDuracao(tempoConf.mediana)} nota="Metade das anotações foi conferida em até este tempo" />
          <CartaoMetrica titulo="Maior tempo" valor={formatarDuracao(tempoConf.maximo)} />
          <CartaoMetrica titulo="Anotações conferidas" valor={tempoConf.n} />
        </div>
        {listaConferencia && (
          <PainelDetalhe
            titulo="Tempo de conferência · do maior para o menor"
            onFechar={() => setListaConferencia(false)}
          >
            <TabelaFatos
              itens={conferenciasOrdenadas}
              rotuloUpj={rotuloUpj}
              rotuloTipo={rotuloTipo}
              rotuloData="Conferida em"
              tempo={{ rotulo: 'Tempo de conferência', campo: 'horas' }}
              mostrarDecisao
            />
          </PainelDetalhe>
        )}
      </Secao>
    </div>
  );
};
