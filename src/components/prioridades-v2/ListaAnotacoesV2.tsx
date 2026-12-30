/**
 * Lista de anotações (maquetes 003 e 004): barra de filtro, título com o total
 * e um cartão por anotação. Desde o Pacote C (06/12/2026), a lista, o total, a
 * busca e o filtro de categoria vêm do servidor (prioridades_v2_listar).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AnotacaoPrioridade, CategoriaAnotacao, PrioridadePerfil, Upj } from '../../types/Prioridades';
import { STATUS_LABEL } from '../../types/Prioridades';
import { formatarProcessoCnj } from '../../services/prioridadesDjenService';
import { listarListaV2, type ChaveListaV2, type RotulosBuscaV2 } from '../../services/prioridadesV2Service';
import { CATEGORIAS_ANOTACAO } from '../prioridades/prioridadesCategorias';
import { ehUrgentissima } from '../prioridades/prioridadesListas';
import { prazoRestante } from '../prioridades/prioridadesUtils';
import { EtiquetaReiterada, EtiquetaStatus, EtiquetaUrgentissima } from './EtiquetasV2';
import { Icone } from './Icone';
import type { NomeIcone } from './icones';
import { citarAnotacoes } from './RetencaoCategoria';
import { ICONE_CATEGORIA, SIGLA_CATEGORIA, faixaVaras, upjCurta, varaOrdinal } from './prioridadesV2Rotulos';

const CartaoAnotacao: React.FC<{
  a: AnotacaoPrioridade;
  upj: Upj | null;
  rotuloTipo: (c: string) => string;
  onAbrir: (a: AnotacaoPrioridade) => void;
}> = ({ a, upj, rotuloTipo, onAbrir }) => {
  const urgentissima = ehUrgentissima(a);
  const devolvida = a.status === 'gestor-devolvida' || a.status === 'upj-devolvida';
  const prazo = devolvida ? prazoRestante(a.prazo_resposta_em) : null;
  const data = new Date(a.data_anotacao);
  const cat = a.categoria as CategoriaAnotacao | null;

  return (
    <button type="button" className={`pu2-cartao${urgentissima ? ' destaque' : ''}`} onClick={() => onAbrir(a)}>
      <span className="pu2-cartao-cat" aria-hidden>
        {cat ? (
          <>
            <Icone nome={ICONE_CATEGORIA[cat]} tamanho={46} />
            <span className="pu2-cartao-sigla">{SIGLA_CATEGORIA[cat]}</span>
          </>
        ) : (
          <span className="pu2-cartao-sigla">—</span>
        )}
      </span>
      <span className="pu2-cartao-corpo">
        <span className="pu2-cartao-linha1">
          <span className="pu2-cartao-numero">{formatarProcessoCnj(a.processo)}</span>
          {urgentissima && <EtiquetaUrgentissima />}
          {a.reiterada && <EtiquetaReiterada />}
          <EtiquetaStatus status={a.status} />
        </span>
        <span className="pu2-cartao-titulo">{rotuloTipo(a.tipo_prioridade)}</span>
        {/* G: Descrição Resumida, na linha abaixo do tipo. */}
        {a.descricao_resumida && <span className="pu2-cartao-resumida">{a.descricao_resumida}</span>}
        <span className="pu2-cartao-descricao">{a.descricao_prioridade}</span>
        <span className="pu2-cartao-meta">
          <span>
            <strong>{data.toLocaleDateString('pt-BR')}</strong>, {data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          </span>
          <span className="sep">|</span>
          <span>
            <strong>{upjCurta(upj)}</strong>
            {faixaVaras(upj) && ` (${faixaVaras(upj)})`}
          </span>
          {a.vara && (
            <>
              <span className="sep">|</span>
              <span>
                <strong>{varaOrdinal(a.vara)}</strong> Vara Cível
              </span>
            </>
          )}
          {a.status === 'gestor-retida' && a.retida_ate && (
            <>
              <span className="sep">|</span>
              <span>
                <strong>Retida até {new Date(a.retida_ate).toLocaleDateString('pt-BR')}</strong>, aguardando {citarAnotacoes(a.retida_aguarda ?? [])}
              </span>
            </>
          )}
          {prazo && (
            <>
              <span className="sep">|</span>
              <span className={prazo.expirado ? 'prazo expirado' : 'prazo'}>
                {prazo.expirado ? 'Prazo encerrado' : `Prazo para resposta: ${prazo.texto}`}
              </span>
            </>
          )}
        </span>
      </span>
      <span className="pu2-cartao-numero-anotacao" title="Número da anotação">
        n.º {a.id}
      </span>
    </button>
  );
};

/** Tamanho da página: as listas em andamento são curtas e vêm inteiras; as arquivadas, aos poucos. */
const PAGINA_ARQUIVADAS = 100;
const PAGINA_EM_ANDAMENTO = 500;
const LISTAS_ARQUIVADAS: ChaveListaV2[] = ['aprovadas', 'reprovadas', 'resolvidas', 'rejeitadas', 'historico'];

function tamanhoPagina(chave: ChaveListaV2): number {
  return LISTAS_ARQUIVADAS.includes(chave) ? PAGINA_ARQUIVADAS : PAGINA_EM_ANDAMENTO;
}

interface ListaServidorProps {
  chave: ChaveListaV2;
  titulo: string;
  icone: NomeIcone;
  perfilEfetivo: PrioridadePerfil | null;
  somenteVinculadas: boolean;
  /** "Só as que eu anotei" (Histórico Geral). */
  somenteMinhas?: boolean;
  upjs: Upj[];
  rotuloTipo: (codigo: string) => string;
  /** Rótulos dos tipos, para a busca do servidor. */
  tipos: Map<string, string>;
  onAbrir: (a: AnotacaoPrioridade) => void;
  /** Muda quando algo foi alterado (a lista recarrega do começo). */
  versao: number;
  extraFiltro?: React.ReactNode;
}

/**
 * Lista montada no servidor (Pacote C, 06/12/2026): a regra é a mesma dos
 * números do painel, e a busca e a categoria procuram em todas as anotações,
 * não só nas que já estão na tela.
 */
export const ListaServidorV2: React.FC<ListaServidorProps> = ({
  chave,
  titulo,
  icone,
  perfilEfetivo,
  somenteVinculadas,
  somenteMinhas = false,
  upjs,
  rotuloTipo,
  tipos,
  onAbrir,
  versao,
  extraFiltro,
}) => {
  const [busca, setBusca] = useState('');
  const [buscaAplicada, setBuscaAplicada] = useState('');
  const [categoria, setCategoria] = useState<CategoriaAnotacao | ''>('');
  const [itens, setItens] = useState<AnotacaoPrioridade[]>([]);
  const [total, setTotal] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const pedido = useRef(0);

  // Busca com atraso, para não consultar o servidor a cada tecla.
  useEffect(() => {
    const t = window.setTimeout(() => setBuscaAplicada(busca.trim()), 350);
    return () => window.clearTimeout(t);
  }, [busca]);

  // Textos dos cartões, para a busca achar o que aparece na tela.
  const rotulos = useMemo<RotulosBuscaV2>(
    () => ({
      upj: Object.fromEntries(upjs.map((u) => [u.id, `${upjCurta(u)} ${faixaVaras(u) ?? ''} ${u.nome}`])),
      tipo: Object.fromEntries(tipos),
      categoria: Object.fromEntries(
        CATEGORIAS_ANOTACAO.map((c) => [c.codigo, `${c.label} ${SIGLA_CATEGORIA[c.codigo]}`])
      ),
      status: { ...STATUS_LABEL },
    }),
    [upjs, tipos]
  );
  const rotulosRef = useRef(rotulos);
  rotulosRef.current = rotulos;

  const filtro = useMemo(
    () => ({
      chave,
      perfilEfetivo,
      somenteVinculadas,
      somenteMinhas,
      busca: buscaAplicada,
      categoria: categoria || null,
    }),
    [chave, perfilEfetivo, somenteVinculadas, somenteMinhas, buscaAplicada, categoria]
  );

  // Primeira página: ao entrar, ao mudar busca/categoria e após alterações (versao).
  useEffect(() => {
    const meu = ++pedido.current;
    setCarregando(true);
    setErro(null);
    void listarListaV2({ ...filtro, rotulos: rotulosRef.current, limite: tamanhoPagina(chave), offset: 0 }).then((r) => {
      if (meu !== pedido.current) return;
      if (r.sucesso) {
        setItens(r.itens);
        setTotal(r.total);
      } else {
        setErro('Não foi possível carregar a lista. Tente o botão Atualizar.');
      }
      setCarregando(false);
    });
  }, [filtro, chave, versao]);

  const carregarMais = async () => {
    const meu = pedido.current;
    setCarregandoMais(true);
    const r = await listarListaV2({ ...filtro, rotulos: rotulosRef.current, limite: tamanhoPagina(chave), offset: itens.length });
    if (meu === pedido.current && r.sucesso) {
      // Evita repetir um cartão se a lista mudou no meio do caminho.
      setItens((atuais) => {
        const ids = new Set(atuais.map((a) => a.id));
        return [...atuais, ...r.itens.filter((a) => !ids.has(a.id))];
      });
      setTotal(r.total);
    }
    setCarregandoMais(false);
  };

  return (
    <ListaAnotacoesV2
      titulo={titulo}
      icone={icone}
      itens={itens}
      total={total}
      upjs={upjs}
      rotuloTipo={rotuloTipo}
      onAbrir={onAbrir}
      carregando={carregando}
      erro={erro}
      busca={busca}
      onBusca={setBusca}
      categoria={categoria}
      onCategoria={setCategoria}
      carregandoMais={carregandoMais}
      onCarregarMais={itens.length < total ? carregarMais : undefined}
      extraFiltro={extraFiltro}
    />
  );
};

interface Props {
  titulo: string;
  icone: NomeIcone;
  itens: AnotacaoPrioridade[];
  /** Total da lista no servidor (com a busca e a categoria aplicadas). */
  total: number;
  upjs: Upj[];
  rotuloTipo: (codigo: string) => string;
  onAbrir: (a: AnotacaoPrioridade) => void;
  carregando: boolean;
  erro?: string | null;
  busca: string;
  onBusca: (texto: string) => void;
  categoria: CategoriaAnotacao | '';
  onCategoria: (c: CategoriaAnotacao | '') => void;
  carregandoMais?: boolean;
  /** Presente quando há mais anotações para buscar. */
  onCarregarMais?: () => void;
  /** Controle extra na barra de filtro (ex.: "Só as que eu anotei" no Histórico). */
  extraFiltro?: React.ReactNode;
}

export const ListaAnotacoesV2: React.FC<Props> = ({
  titulo,
  icone,
  itens,
  total,
  upjs,
  rotuloTipo,
  onAbrir,
  carregando,
  erro,
  busca,
  onBusca,
  categoria,
  onCategoria,
  carregandoMais = false,
  onCarregarMais,
  extraFiltro,
}) => {
  const upjPorId = useMemo(() => new Map(upjs.map((u) => [u.id, u])), [upjs]);
  const filtrando = Boolean(busca.trim() || categoria);

  return (
    <div>
      <div className="pu2-filtro">
        <input
          className="pu2-entrada"
          type="search"
          value={busca}
          onChange={(e) => onBusca(e.target.value)}
          placeholder="Filtrar por número de processo, descrição, detalhes, UPJ, Vara etc."
          aria-label="Filtrar anotações"
        />
        <select
          className="pu2-selecao"
          value={categoria}
          onChange={(e) => onCategoria(e.target.value as CategoriaAnotacao | '')}
          aria-label="Filtrar por categoria"
        >
          <option value="">Todas as categorias</option>
          {CATEGORIAS_ANOTACAO.map((c) => (
            <option key={c.codigo} value={c.codigo}>
              {c.label}
            </option>
          ))}
        </select>
        {extraFiltro}
      </div>

      <div className="pu2-titulo-tela">
        <h2>
          <Icone nome={icone} tamanho="0.9em" />
          {titulo}
          <span className="pu2-titulo-total">
            (<span>{carregando && itens.length === 0 ? '…' : total}</span>)
          </span>
        </h2>
      </div>

      {erro ? (
        <div className="pu2-caixa pu2-caixa-erro" role="alert">
          {erro}
        </div>
      ) : carregando && itens.length === 0 ? (
        <p className="pu2-carregando">Carregando anotações…</p>
      ) : itens.length === 0 ? (
        <div className="pu2-vazio">
          {filtrando ? 'Nenhuma anotação encontrada com esse filtro.' : 'Nenhuma anotação nesta lista.'}
        </div>
      ) : (
        <>
          <div className={`pu2-cartoes${carregando ? ' pu2-cartoes-atualizando' : ''}`} aria-busy={carregando}>
            {itens.map((a) => (
              <CartaoAnotacao
                key={a.id}
                a={a}
                upj={a.upj_id ? upjPorId.get(a.upj_id) ?? null : null}
                rotuloTipo={rotuloTipo}
                onAbrir={onAbrir}
              />
            ))}
          </div>
          {onCarregarMais && (
            <div className="pu2-carregar-mais">
              <span>
                Mostrando {itens.length} de {total}
              </span>
              <button
                type="button"
                className="pu2-botao pu2-botao-secundario"
                onClick={onCarregarMais}
                disabled={carregandoMais}
              >
                {carregandoMais ? 'Carregando…' : 'Carregar mais'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
