/**
 * Tela "Estatísticas" (só Gestor): TJSP Atende e UPJs, por período e por mês,
 * com impressão/PDF e exportação para Excel e CSV. Pedido do Celso e da
 * Dra. Paula em 06/12/2026; regras no roteiro da v2.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  carregarMensal,
  carregarPeriodo,
  listarAtendimentosMensais,
  salvarAtendimentosMes,
  type AtendimentosMes,
  type DadosMensais,
  type DadosPeriodo,
} from '../../../services/prioridadesEstatisticasService';
import type { Upj } from '../../../types/Prioridades';
import { Icone } from '../Icone';
import { faixaVaras, upjCurta, varasDaUpjV2 } from '../prioridadesV2Rotulos';
import { AbaAtendePeriodo } from './AbaAtendePeriodo';
import { AbaMensal } from './AbaMensal';
import { AbaUpjPeriodo, type UpjEstatistica } from './AbaUpjPeriodo';
import {
  CORES_APP,
  atalhosDePeriodo,
  atendimentosDoPeriodo,
  formatarDataBr,
  formatarNumero,
  indexarAnotacoes,
  isoLocal,
  mesesEntre,
  rotuloMes,
  ultimoDiaDoMes,
} from './estatisticasCalculo';
import { exportarCsv, exportarExcel, imprimirRelatorio } from './estatisticasExportar';

type Aba = 'atende-periodo' | 'atende-mensal' | 'upj-periodo' | 'upj-mensal';

const ABAS: { chave: Aba; rotulo: string; grupo: string }[] = [
  { chave: 'atende-periodo', rotulo: 'Por período', grupo: 'TJSP Atende' },
  { chave: 'atende-mensal', rotulo: 'Mensal', grupo: 'TJSP Atende' },
  { chave: 'upj-periodo', rotulo: 'Por período', grupo: 'UPJs' },
  { chave: 'upj-mensal', rotulo: 'Mensal', grupo: 'UPJs' },
];

interface Props {
  upjs: Upj[];
  rotuloTipo: (codigo: string) => string;
  onVoltar: () => void;
}

/** Edição dos atendimentos resolvidos de meses encerrados. */
const EditorAtendimentos: React.FC<{ onFechar: (mudou: boolean) => void }> = ({ onFechar }) => {
  const hoje = new Date();
  const mesesEncerrados = useMemo(() => {
    const lista: string[] = [];
    for (let i = 1; i <= 24; i++) lista.push(isoLocal(new Date(hoje.getFullYear(), hoje.getMonth() - i, 1)));
    return lista;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [gravados, setGravados] = useState<AtendimentosMes[] | null>(null);
  const [mes, setMes] = useState(mesesEncerrados[0]);
  const [valor, setValor] = useState('');
  const [mensagem, setMensagem] = useState<{ tipo: 'erro' | 'sucesso'; texto: string } | null>(null);
  const [mudou, setMudou] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const recarregar = useCallback(async () => {
    const r = await listarAtendimentosMensais();
    setGravados(r.atendimentos);
    if (!r.sucesso) setMensagem({ tipo: 'erro', texto: r.erro ?? 'Não foi possível carregar.' });
  }, []);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);
  useEffect(() => {
    const atual = gravados?.find((g) => g.mes.slice(0, 10) === mes);
    setValor(atual ? String(atual.quantidade) : '');
  }, [mes, gravados]);

  const gravar = async (apagar = false) => {
    const n = Number(valor.replace(/\D/g, ''));
    if (!apagar && (!valor.trim() || !Number.isFinite(n))) {
      setMensagem({ tipo: 'erro', texto: 'Digite a quantidade de atendimentos resolvidos.' });
      return;
    }
    setSalvando(true);
    const r = await salvarAtendimentosMes(mes, apagar ? null : n);
    setSalvando(false);
    if (!r.sucesso) {
      setMensagem({ tipo: 'erro', texto: r.erro ?? 'Não foi possível gravar.' });
      return;
    }
    setMudou(true);
    setMensagem({ tipo: 'sucesso', texto: apagar ? `${rotuloMes(mes)} apagado.` : `${rotuloMes(mes)} gravado.` });
    await recarregar();
  };

  return (
    <div className="pu2-consulta-fundo" role="dialog" aria-modal="true" aria-label="Atendimentos resolvidos por mês" onClick={() => onFechar(mudou)}>
      <div className="pu2-consulta-janela pu2-est-editor" onClick={(e) => e.stopPropagation()}>
        <h3>Atendimentos resolvidos por mês</h3>
        <p className="pu2-ajuda">Números do Balcão Virtual do TJSP Atende. Só meses já encerrados podem ser gravados.</p>
        <div className="pu2-est-atendimentos">
          <label className="pu2-est-campo">
            <span>Mês</span>
            <select className="pu2-selecao" value={mes} onChange={(e) => setMes(e.target.value)}>
              {mesesEncerrados.map((m) => (
                <option key={m} value={m}>
                  {rotuloMes(m)}
                </option>
              ))}
            </select>
          </label>
          <label className="pu2-est-campo">
            <span>Atendimentos resolvidos</span>
            <input className="pu2-entrada" inputMode="numeric" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="Ex.: 1250" />
          </label>
          <button type="button" className="pu2-botao pu2-botao-primario" onClick={() => void gravar()} disabled={salvando}>
            Gravar
          </button>
          {gravados?.some((g) => g.mes.slice(0, 10) === mes) && (
            <button type="button" className="pu2-botao pu2-botao-link" onClick={() => void gravar(true)} disabled={salvando}>
              Apagar este mês
            </button>
          )}
        </div>
        {mensagem && (
          <div className={`pu2-caixa ${mensagem.tipo === 'erro' ? 'pu2-caixa-erro' : 'pu2-caixa-sucesso'}`} role="status">
            {mensagem.texto}
          </div>
        )}
        {gravados && gravados.length > 0 && (
          <div className="pu2-tabela-moldura">
            <table className="pu2-tabela pu2-est-tabela">
              <thead>
                <tr>
                  <th>Mês</th>
                  <th className="num">Atendimentos resolvidos</th>
                </tr>
              </thead>
              <tbody>
                {gravados.map((g) => (
                  <tr key={g.mes}>
                    <td>{rotuloMes(g.mes)}</td>
                    <td className="num">{formatarNumero(g.quantidade)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="pu2-acoes">
          <button type="button" className="pu2-botao pu2-botao-secundario" onClick={() => onFechar(mudou)}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};

export const EstatisticasV2: React.FC<Props> = ({ upjs, rotuloTipo, onVoltar }) => {
  const hoje = useMemo(() => new Date(), []);
  const atalhos = useMemo(() => atalhosDePeriodo(hoje), [hoje]);
  const [aba, setAba] = useState<Aba>('upj-periodo');
  const [inicio, setInicio] = useState(atalhos.find((a) => a.rotulo === 'Este mês')!.inicio);
  const [fim, setFim] = useState(atalhos.find((a) => a.rotulo === 'Este mês')!.fim);
  const [mesInicio, setMesInicio] = useState(isoLocal(new Date(hoje.getFullYear(), hoje.getMonth() - 5, 1)).slice(0, 7));
  const [mesFim, setMesFim] = useState(isoLocal(hoje).slice(0, 7));
  const [periodo, setPeriodo] = useState<DadosPeriodo | null>(null);
  const [mensal, setMensal] = useState<DadosMensais | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [atendimentosAvulso, setAtendimentosAvulso] = useState('');
  const [editorAberto, setEditorAberto] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const relatorio = useRef<HTMLDivElement>(null);

  const ehMensal = aba.endsWith('mensal');
  const periodoValido = Boolean(inicio && fim && inicio <= fim);
  const mesesValidos = Boolean(mesInicio && mesFim && mesInicio <= mesFim);
  const meses = useMemo(() => (mesesValidos ? mesesEntre(`${mesInicio}-01`, `${mesFim}-01`) : []), [mesInicio, mesFim, mesesValidos]);

  // UPJs do Foro Central na ordem dos códigos, com o rótulo usado na tela.
  const upjsEst: UpjEstatistica[] = useMemo(
    () =>
      [...upjs]
        .filter((u) => u.ativa !== false)
        .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }))
        .map((u) => ({ id: u.id, rotulo: upjCurta(u), faixa: faixaVaras(u), varas: varasDaUpjV2(u) })),
    [upjs]
  );
  const rotuloUpj = useCallback(
    (id: string | null) => {
      if (!id) return 'UPJ não definida';
      const u = upjsEst.find((x) => x.id === id);
      return u ? u.rotulo : 'UPJ';
    },
    [upjsEst]
  );

  // Carrega o período (as duas abas "Por período" usam os mesmos dados).
  useEffect(() => {
    if (ehMensal || !periodoValido) return;
    let ativo = true;
    setCarregando(true);
    setErro(null);
    void carregarPeriodo(inicio, fim).then((r) => {
      if (!ativo) return;
      if (r.sucesso) setPeriodo(r.dados);
      else setErro(r.erro);
      setCarregando(false);
    });
    return () => {
      ativo = false;
    };
  }, [ehMensal, inicio, fim, periodoValido, versao]);

  useEffect(() => {
    if (!ehMensal || !mesesValidos) return;
    let ativo = true;
    setCarregando(true);
    setErro(null);
    void carregarMensal(`${mesInicio}-01`, ultimoDiaDoMes(`${mesFim}-01`)).then((r) => {
      if (!ativo) return;
      if (r.sucesso) setMensal(r.dados);
      else setErro(r.erro);
      setCarregando(false);
    });
    return () => {
      ativo = false;
    };
  }, [ehMensal, mesInicio, mesFim, mesesValidos, versao]);

  const porId = useMemo(() => indexarAnotacoes(periodo?.anotacoes ?? []), [periodo]);

  const contexto = () => ({
    inicio: ehMensal ? `${mesInicio}-01` : inicio,
    fim: ehMensal ? ultimoDiaDoMes(`${mesFim}-01`) : fim,
    upjs: upjsEst,
    rotuloUpj,
    rotuloTipo,
    atendimentosAvulso: (() => {
      const n = Number(atendimentosAvulso.replace(/\D/g, ''));
      return atendimentosAvulso.trim() && n > 0 ? n : null;
    })(),
  });

  const abaAtual = ABAS.find((a) => a.chave === aba)!;
  const tituloRelatorio = `${abaAtual.grupo} · ${abaAtual.rotulo === 'Mensal' ? 'Levantamento mensal' : 'Levantamento por período'}`;
  const textoPeriodo = ehMensal
    ? meses.length > 0
      ? `${rotuloMes(meses[0])} a ${rotuloMes(meses[meses.length - 1])}`
      : ''
    : periodoValido
      ? `${formatarDataBr(inicio)} a ${formatarDataBr(fim)}`
      : '';

  const imprimir = () => {
    if (!relatorio.current) return;
    if (!imprimirRelatorio(relatorio.current, `Estatísticas — ${tituloRelatorio} — ${textoPeriodo}`)) {
      setAviso('O navegador bloqueou a janela de impressão. Permita janelas pop-up para este site e tente de novo.');
    }
  };

  const dadosProntos = ehMensal ? Boolean(mensal) : Boolean(periodo);
  const gravadosNoPeriodo = periodo ? atendimentosDoPeriodo(periodo.atendimentos, inicio, fim) : null;

  return (
    <div className="pu2-est">
      <div className="pu2-titulo-tela">
        <h2>
          <Icone nome="estatisticas" tamanho="0.9em" />
          Estatísticas
        </h2>
        <button type="button" className="pu2-botao pu2-botao-link" onClick={onVoltar}>
          <Icone nome="voltar" tamanho={14} />
          Voltar
        </button>
      </div>

      <div className="pu2-est-abas" role="tablist" aria-label="Levantamentos">
        {['TJSP Atende', 'UPJs'].map((grupo) => (
          <div key={grupo} className="pu2-est-abas-grupo">
            <span className="pu2-est-abas-rotulo">{grupo}</span>
            {ABAS.filter((a) => a.grupo === grupo).map((a) => (
              <button
                key={a.chave}
                type="button"
                role="tab"
                aria-selected={aba === a.chave}
                className={`pu2-est-aba${aba === a.chave ? ' ativa' : ''}`}
                onClick={() => setAba(a.chave)}
              >
                {a.rotulo}
              </button>
            ))}
          </div>
        ))}
      </div>

      <div className="pu2-est-barra">
        {ehMensal ? (
          <div className="pu2-est-periodo">
            <label className="pu2-est-campo">
              <span>De</span>
              <input className="pu2-entrada" type="month" value={mesInicio} onChange={(e) => setMesInicio(e.target.value)} max={mesFim} />
            </label>
            <label className="pu2-est-campo">
              <span>Até</span>
              <input className="pu2-entrada" type="month" value={mesFim} onChange={(e) => setMesFim(e.target.value)} min={mesInicio} />
            </label>
          </div>
        ) : (
          <div className="pu2-est-periodo">
            <label className="pu2-est-campo">
              <span>De</span>
              <input className="pu2-entrada" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} max={fim} />
            </label>
            <label className="pu2-est-campo">
              <span>Até</span>
              <input className="pu2-entrada" type="date" value={fim} onChange={(e) => setFim(e.target.value)} min={inicio} />
            </label>
            <div className="pu2-est-atalhos" role="group" aria-label="Atalhos de período">
              {atalhos.map((a) => (
                <button
                  key={a.rotulo}
                  type="button"
                  className={`pu2-est-mini${a.inicio === inicio && a.fim === fim ? ' ativo' : ''}`}
                  onClick={() => {
                    setInicio(a.inicio);
                    setFim(a.fim);
                  }}
                >
                  {a.rotulo}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="pu2-est-acoes">
          <button type="button" className="pu2-botao pu2-botao-secundario" onClick={() => setVersao((v) => v + 1)} disabled={carregando}>
            Atualizar
          </button>
          <button type="button" className="pu2-botao pu2-botao-secundario" onClick={imprimir} disabled={!dadosProntos}>
            Imprimir / PDF
          </button>
          <button
            type="button"
            className="pu2-botao pu2-botao-secundario"
            disabled={!dadosProntos}
            onClick={() => exportarExcel(contexto(), ehMensal ? null : periodo, ehMensal && mensal ? { dados: mensal, meses } : null)}
          >
            Excel
          </button>
          {!ehMensal && (
            <button type="button" className="pu2-botao pu2-botao-secundario" disabled={!periodo} onClick={() => periodo && exportarCsv(contexto(), periodo)}>
              CSV
            </button>
          )}
        </div>
      </div>

      {aviso && (
        <div className="pu2-caixa pu2-caixa-aviso" role="alert">
          {aviso}
        </div>
      )}
      {!ehMensal && !periodoValido && <div className="pu2-caixa pu2-caixa-aviso">A data inicial precisa ser anterior à final.</div>}
      {ehMensal && !mesesValidos && <div className="pu2-caixa pu2-caixa-aviso">O mês inicial precisa ser anterior ao final.</div>}
      {erro && (
        <div className="pu2-caixa pu2-caixa-erro" role="alert">
          {erro}
        </div>
      )}

      <div ref={relatorio} className={`pu2-est-relatorio${carregando ? ' atualizando' : ''}`} aria-busy={carregando}>
        <div className="pu2-est-cabecalho-impressao">
          <strong>Prioridades e Urgências · TJSP Atende — Estatísticas</strong>
          <span>
            {tituloRelatorio} · {textoPeriodo}
            {!ehMensal && gravadosNoPeriodo?.soma == null && contexto().atendimentosAvulso != null
              ? ` · atendimentos informados: ${formatarNumero(contexto().atendimentosAvulso)}`
              : ''}
          </span>
          <span>Emitido em {new Date().toLocaleString('pt-BR')}. Tempos em dias com expediente.</span>
        </div>

        {!dadosProntos ? (
          <p className="pu2-carregando">{carregando ? 'Calculando…' : ''}</p>
        ) : aba === 'atende-periodo' && periodo ? (
          <AbaAtendePeriodo
            dados={periodo}
            porId={porId}
            inicio={inicio}
            fim={fim}
            rotuloUpj={rotuloUpj}
            rotuloTipo={rotuloTipo}
            atendimentosAvulso={atendimentosAvulso}
            onAtendimentosAvulso={setAtendimentosAvulso}
            onEditarAtendimentos={() => setEditorAberto(true)}
          />
        ) : aba === 'upj-periodo' && periodo ? (
          <AbaUpjPeriodo dados={periodo} porId={porId} upjs={upjsEst} rotuloUpj={rotuloUpj} rotuloTipo={rotuloTipo} />
        ) : aba === 'atende-mensal' && mensal ? (
          <AbaMensal
            key="atende"
            dados={mensal}
            meses={meses}
            series={[
              { tipo: 'criada', rotulo: 'Criadas', cor: CORES_APP.dourado },
              { tipo: 'devolvida', rotulo: 'Devolvidas', cor: CORES_APP.vermelho },
              { tipo: 'aprovada', rotulo: 'Aprovadas', cor: CORES_APP.verde },
              { tipo: 'reprovada', rotulo: 'Reprovadas', cor: CORES_APP.framboesa },
            ]}
            tempo={{
              tipo: 'conferencia',
              rotulo: 'Tempo médio de conferência',
              ajuda: 'Da criação até a primeira decisão da conferência, por mês da decisão, em dias com expediente.',
            }}
            percentuaisAtendimentos={[
              { tipo: 'criada', rotulo: 'Criadas por atendimentos resolvidos' },
              { tipo: 'aprovada', rotulo: 'Aprovadas por atendimentos resolvidos' },
            ]}
          />
        ) : aba === 'upj-mensal' && mensal ? (
          <AbaMensal
            key="upj"
            dados={mensal}
            meses={meses}
            series={[
              { tipo: 'resolvida', rotulo: 'Resolvidas', cor: CORES_APP.verde },
              { tipo: 'retornada', rotulo: 'Retornadas', cor: CORES_APP.vermelho },
              { tipo: 'rejeitada', rotulo: 'Rejeitadas', cor: CORES_APP.dourado },
              { tipo: 'urgentissima', rotulo: 'Urgentíssimas', cor: CORES_APP.violeta },
              { tipo: 'reiterada', rotulo: 'Reiteradas', cor: CORES_APP.framboesa },
            ]}
            tempo={{
              tipo: 'resposta_upj',
              rotulo: 'Tempo médio de resolução, retorno ou rejeição',
              ajuda: 'Da entrada como "Nova" até a decisão da UPJ, por mês da decisão, em dias com expediente.',
            }}
            upjs={upjsEst.map((u) => ({ id: u.id, rotulo: `${u.rotulo}${u.faixa ? ` (${u.faixa})` : ''}` }))}
          />
        ) : null}
      </div>

      {editorAberto && (
        <EditorAtendimentos
          onFechar={(mudou) => {
            setEditorAberto(false);
            if (mudou) setVersao((v) => v + 1);
          }}
        />
      )}
    </div>
  );
};
