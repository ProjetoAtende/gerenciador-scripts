/**
 * App "Prioridades e Urgências" — VERSÃO NOVA (v2), em teste.
 *
 * Convive com a v1 (`components/prioridades/`), que segue intacta como backup.
 * As duas usam o mesmo banco e as mesmas funções do servidor: a v2 muda a
 * apresentação. Telas ainda não redesenhadas são exibidas com o visual da v1
 * dentro desta moldura, para o app continuar completo durante os testes.
 */
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/800.css';
import './prioridadesV2.css';
import { useAuth } from '../../contexts/AuthContext';
import { useSettings } from '../../contexts/SettingsContext';
import { usePermissoes } from '../../contexts/PermissoesContext';
import {
  listarTiposPrioridade,
  listarTiposSolicitante,
  marcarEmAnalise,
  obterAnotacao,
  registrarAcessoPrivilegiado,
} from '../../services/prioridadesService';
import type { AnotacaoPrioridade } from '../../types/Prioridades';
import { PrioridadesContent } from '../prioridades/PrioridadesContent';
import type { ChaveLista } from '../prioridades/prioridadesListas';
import { DetalheAnotacaoV2, type ModoDetalhe } from './DetalheAnotacaoV2';
import { Icone } from './Icone';
import type { NomeIcone } from './icones';
import { ListaServidorV2 } from './ListaAnotacoesV2';
import { ConfiguracoesV2 } from './ConfiguracoesV2';
import { CreditosV2 } from './CreditosV2';
import { DesignacoesV2 } from './DesignacoesV2';
import { LogAcessosV2 } from './LogAcessosV2';
import { ehPerfilGestao, ehPerfilUpj } from './prioridadesV2Rotulos';
import { NovaAnotacaoV2 } from './NovaAnotacaoV2';
import { salvarContatosSessao } from '../contatos-magistrados/contatosSessao';
import { PainelLateralV2, type PaginaExtraV2 } from './PainelLateralV2';
import { PreferenciasV2 } from './PreferenciasV2';
import { EstatisticasV2 } from './estatisticas/EstatisticasV2';
import { TelaInicialV2 } from './TelaInicialV2';
import { limparPrioridadesV2Sessao, recarregarPrioridadesV2 } from './prioridadesV2Sessao';
import { usePreferenciasApps } from './usePreferenciasApps';
import { usePrioridadesV2 } from './usePrioridadesV2';
import fundo from './assets/fundo-painel.png';
import fundoEscuro from './assets/fundo-painel-escuro.png';
import logo from './assets/logo-prioridades.png';

const ContatosMagistradosModal = lazy(() => import('../contatos-magistrados/ContatosMagistradosModal'));

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

const LISTAS: Record<ChaveLista, { titulo: string; icone: NomeIcone }> = {
  'ag-conferencia': { titulo: 'Ag. Conferência', icone: 'ag-conferencia' },
  devolvidas: { titulo: 'Devolvidas', icone: 'devolvidas' },
  retidas: { titulo: 'Retidas', icone: 'retidas' },
  aprovadas: { titulo: 'Aprovadas', icone: 'aprovadas' },
  reprovadas: { titulo: 'Reprovadas', icone: 'reprovadas' },
  urgentissimas: { titulo: 'Urgentíssimas', icone: 'urgentissimas' },
  reiteradas: { titulo: 'Reiteradas', icone: 'reiteradas' },
  retornadas: { titulo: 'Retornadas', icone: 'retornadas' },
  novas: { titulo: 'Novas', icone: 'novas' },
  'em-analise': { titulo: 'Em Análise', icone: 'em-analise' },
  resolvidas: { titulo: 'Resolvidas', icone: 'resolvidas' },
  rejeitadas: { titulo: 'Rejeitadas', icone: 'rejeitadas' },
};

const PrioridadesV2Modal: React.FC<Props> = ({ isOpen, onClose }) => {
  const { isAdmin } = usePermissoes();
  const { user } = useAuth();
  const estado = usePrioridadesV2(isOpen);
  const { darkMode: escuro, toggleDarkMode } = useSettings();
  const preferencias = usePreferenciasApps(isOpen, user?.id ?? null);
  const [recolhido, setRecolhido] = useState(false);
  /** Contatos de Magistrados aberto por cima, a partir da Nova Anotação. */
  const [contatosAbertos, setContatosAbertos] = useState(false);
  // Celular: o painel lateral vira um menu que abre por cima do conteúdo.
  const [menuAberto, setMenuAberto] = useState(false);
  const [retorno, setRetorno] = useState<string | null>(null);
  // Créditos, Estatísticas e Preferências são páginas só da v2 (o tipo de tela da v1 não as conhece): fecham ao navegar.
  const [paginaExtra, setPaginaExtra] = useState<PaginaExtraV2 | null>(null);
  const creditosAbertos = paginaExtra === 'creditos';
  // Histórico Geral: o Atendente vê só as próprias; os demais podem restringir.
  const [somenteMinhas, setSomenteMinhas] = useState(false);
  // Pacote C: as listas vêm do servidor; `versaoListas` muda quando algo foi alterado.
  const [versaoListas, setVersaoListas] = useState(0);
  // Anotação aberta no detalhe, buscada pelo número (não depende da lista carregada).
  const [emFoco, setEmFoco] = useState<AnotacaoPrioridade | null>(null);
  const [carregandoFoco, setCarregandoFoco] = useState(false);
  const [focoResolvido, setFocoResolvido] = useState<number | null>(null);
  const [versaoFoco, setVersaoFoco] = useState(0);
  const [rotulos, setRotulos] = useState<{ tipos: Map<string, string>; solicitantes: Map<string, string> }>({
    tipos: new Map(),
    solicitantes: new Map(),
  });

  const { tela, irPara, atualizar, perfilEfetivo, perfil } = estado;

  const recarregarListas = useCallback(() => setVersaoListas((v) => v + 1), []);

  // Catálogos (rótulos de tipo e de solicitante), uma vez por abertura.
  useEffect(() => {
    if (!isOpen) return;
    void Promise.all([listarTiposPrioridade(), listarTiposSolicitante()]).then(([tp, ts]) =>
      setRotulos({
        tipos: new Map(tp.map((t) => [t.codigo, t.label])),
        solicitantes: new Map(ts.map((t) => [t.codigo, t.label])),
      })
    );
  }, [isOpen]);

  useEffect(() => {
    setPaginaExtra(null);
  }, [tela]);

  // "Voltar" no detalhe leva à lista de onde a anotação foi aberta.
  const [ultimaLista, setUltimaLista] = useState<string | null>(null);
  useEffect(() => {
    if (tela.tipo === 'lista') setUltimaLista(tela.grupo);
    else if (tela.tipo !== 'detalhe') setUltimaLista(null);
  }, [tela]);

  // Ao entrar numa lista ou no Histórico, os números do painel são atualizados junto,
  // para o título da lista e o painel mostrarem a mesma situação.
  useEffect(() => {
    if (!isOpen) return;
    if (tela.tipo === 'lista' || tela.tipo === 'historico') void atualizar();
  }, [isOpen, tela, atualizar]);

  // Detalhe: busca a anotação pelo número, mesmo que seja antiga.
  const idEmFoco = tela.tipo === 'detalhe' ? tela.anotacaoId : null;
  useEffect(() => {
    if (!isOpen || idEmFoco == null) return;
    let ativo = true;
    setCarregandoFoco(true);
    void obterAnotacao(idEmFoco).then((r) => {
      if (!ativo) return;
      // Falha passageira de rede não apaga o que já está na tela.
      if (r.sucesso || r.anotacao) setEmFoco(r.anotacao);
      setFocoResolvido(idEmFoco);
      setCarregandoFoco(false);
    });
    return () => {
      ativo = false;
    };
  }, [isOpen, idEmFoco, versaoFoco]);

  const rotuloTipo = useCallback((c: string) => rotulos.tipos.get(c) ?? c, [rotulos]);
  const rotuloSolicitante = useCallback((c: string) => rotulos.solicitantes.get(c) ?? c, [rotulos]);

  const contextoLista = useMemo(
    () => ({ perfilEfetivo, usuarioId: user?.id ?? null, somenteVinculadas: perfil?.ver_somente_vinculadas ?? false }),
    [perfilEfetivo, user?.id, perfil?.ver_somente_vinculadas]
  );

  /** Mesma regra da v1 para decidir o que a pessoa pode fazer com a anotação. */
  const abrirAnotacao = useCallback(
    (a: AnotacaoPrioridade) => {
      const podeAnalisar = ehPerfilUpj(perfilEfetivo);
      const podeConferir = ehPerfilGestao(perfilEfetivo);
      if (isAdmin && !podeAnalisar) void registrarAcessoPrivilegiado(a.id);
      // Mostra na hora o que já está na lista; o detalhe busca a versão atual em seguida.
      setEmFoco(a);
      if (podeAnalisar && a.status === 'upj-pendente') {
        void marcarEmAnalise(a.id).then(() => {
          setVersaoFoco((v) => v + 1);
          recarregarListas();
          void atualizar();
        });
      }
      // 1.1.5: quem criou não confere (o servidor também recusa).
      const minhaParaConferir = a.criador_id === user?.id && perfil?.perfil !== 'gestor';
      const modo: ModoDetalhe =
        a.status === 'gestor-conferencia' && podeConferir && !minhaParaConferir
          ? 'conferencia'
          : (a.status === 'upj-pendente' || a.status === 'upj-analisada') && podeAnalisar
            ? 'analise'
            : a.status === 'gestor-devolvida' && perfilEfetivo === 'atendente'
              ? 'resposta'
              : a.status === 'upj-devolvida' && podeConferir
                ? 'correcao'
                : 'consulta';
      irPara({ tipo: 'detalhe', anotacaoId: a.id, modo });
    },
    [perfilEfetivo, perfil?.perfil, user?.id, isAdmin, irPara, recarregarListas, atualizar]
  );

  const aposAcao = useCallback(
    async (mensagem: string) => {
      setRetorno(mensagem);
      recarregarListas();
      setVersaoFoco((v) => v + 1);
      await atualizar();
      irPara({ tipo: 'inicial' });
    },
    [recarregarListas, atualizar, irPara]
  );

  useEffect(() => {
    if (!isOpen) return;
    const aoTeclar = (e: KeyboardEvent) => {
      // Esc fecha só quando nenhum diálogo próprio está aberto.
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.pu2-dialogo-fundo, .pu2.contatos[role="dialog"]')) return;
      if (menuAberto) setMenuAberto(false);
      else onClose();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [isOpen, onClose, menuAberto]);

  // Mensagem de retorno some ao trocar de tela.
  useEffect(() => {
    if (estado.tela.tipo !== 'inicial') setRetorno(null);
  }, [estado.tela]);

  // Escolher um item do menu do celular fecha o menu.
  useEffect(() => {
    setMenuAberto(false);
  }, [tela, paginaExtra]);

  if (!isOpen) return null;

  const pe = estado.perfilEfetivo;
  const ehGestor = estado.perfil?.perfil === 'gestor' || pe === 'gestor';
  const podeCriar = pe === 'atendente' || pe === 'gestor' || pe === 'conferente';
  const temDesignacoes = isAdmin || pe === 'gestor' || pe === 'coordenador';
  const temConfiguracoes = estado.perfil?.perfil === 'gestor';

  const fechar = () => {
    limparPrioridadesV2Sessao();
    onClose();
  };

  // A tela inicial ocupa a altura toda, para o bloco central ficar no meio da tela.
  const telaInicialAberta = !estado.carregando && !paginaExtra && estado.tela.tipo === 'inicial';

  const conteudo = (() => {
    if (estado.carregando) return <p className="pu2-carregando">Carregando…</p>;

    if (creditosAbertos) return <CreditosV2 onVoltar={() => setPaginaExtra(null)} />;
    if (paginaExtra === 'preferencias') {
      return (
        <PreferenciasV2
          primeiroNome={estado.primeiroNome}
          apelido={preferencias.apelido}
          foto={preferencias.foto}
          escuro={escuro}
          onApelido={preferencias.mudarApelido}
          onFoto={preferencias.mudarFoto}
          onEscuro={(novo) => novo !== escuro && toggleDarkMode()}
          onVoltar={() => setPaginaExtra(null)}
        />
      );
    }
    if (paginaExtra === 'estatisticas' && ehGestor) {
      return <EstatisticasV2 upjs={estado.upjs} rotuloTipo={rotuloTipo} onVoltar={() => setPaginaExtra(null)} />;
    }

    if (estado.tela.tipo === 'inicial') {
      return (
        <>
          {retorno && (
            <div className="pu2-caixa pu2-caixa-sucesso pu2-retorno" role="status">
              <span>
                <strong>Pronto!</strong> {retorno}
              </span>
              <button type="button" onClick={() => setRetorno(null)} aria-label="Fechar aviso">
                ×
              </button>
            </div>
          )}
          {!estado.perfil && (
            <div className="pu2-caixa pu2-caixa-aviso">
              {isAdmin
                ? 'Seu usuário não tem perfil neste app, mas você é administrador: use Designações para definir os perfis.'
                : 'Seu usuário ainda não tem perfil neste app. Peça ao Gestor do TJSP Atende para cadastrá-lo.'}
            </div>
          )}
          <TelaInicialV2
            primeiroNome={preferencias.apelido ?? estado.primeiroNome}
            perfilEfetivo={pe}
            contadores={estado.contadores}
            podeCriar={podeCriar}
            irPara={estado.irPara}
          />
        </>
      );
    }

    if (estado.tela.tipo === 'nova') {
      return (
        <NovaAnotacaoV2
          perfil={estado.perfil}
          onVoltar={estado.voltarInicial}
          onAbrirContatos={(vara) => {
            salvarContatosSessao({ reabrir: true, tela: 'vara', vara, substituicaoId: null, reporteId: null });
            setContatosAbertos(true);
          }}
          onCriada={(mensagem) => {
            setRetorno(mensagem);
            void estado.atualizar();
            estado.irPara({ tipo: 'inicial' });
          }}
        />
      );
    }

    if (estado.tela.tipo === 'lista' && estado.tela.grupo in LISTAS) {
      const chave = estado.tela.grupo as ChaveLista;
      return (
        <ListaServidorV2
          key={chave}
          chave={chave}
          titulo={LISTAS[chave].titulo}
          icone={LISTAS[chave].icone}
          perfilEfetivo={contextoLista.perfilEfetivo}
          somenteVinculadas={contextoLista.somenteVinculadas}
          upjs={estado.upjs}
          rotuloTipo={rotuloTipo}
          tipos={rotulos.tipos}
          onAbrir={abrirAnotacao}
          versao={versaoListas}
        />
      );
    }

    if (estado.tela.tipo === 'detalhe') {
      const { anotacaoId, modo } = estado.tela;
      if (!emFoco || emFoco.id !== anotacaoId) {
        // "Não encontrada" só depois que a busca pelo número terminou.
        return carregandoFoco || focoResolvido !== anotacaoId ? (
          <p className="pu2-carregando">Carregando anotação…</p>
        ) : (
          <div className="pu2-vazio">
            Anotação não encontrada ou sem permissão de visualização.{' '}
            <button type="button" className="pu2-botao pu2-botao-link" onClick={estado.voltarInicial}>
              Voltar ao início
            </button>
          </div>
        );
      }
      return (
        <DetalheAnotacaoV2
          key={`${emFoco.id}-${modo}`}
          anotacao={emFoco}
          modo={modo}
          upjs={estado.upjs}
          perfilEfetivo={pe}
          rotuloTipo={rotuloTipo}
          rotuloSolicitante={rotuloSolicitante}
          // Recategorizada pela UPJ: ela já abriu a anotação (o servidor também recusa).
          podeExcluir={ehGestor && !(emFoco.categoria_alterada_em && emFoco.data_remessa_upj && emFoco.categoria_alterada_em >= emFoco.data_remessa_upj)}
          podeEncerrarRetencao={
            ehPerfilGestao(pe) && (ehGestor || emFoco.conferente_vinculado_id === user?.id || emFoco.conferido_por_id === user?.id)
          }
          nota={
            ehPerfilGestao(pe) && estado.perfil?.perfil !== 'gestor' && emFoco.status === 'gestor-conferencia' && emFoco.criador_id === user?.id
              ? 'Você criou esta anotação. A conferência será feita por outra pessoa.'
              : modo === 'conferencia' && emFoco.retencao_desfecho === 'conferencia' && emFoco.retencao_resultado
                ? `${emFoco.retencao_resultado} Confira se esta ainda deve ser enviada.`
                : null
          }
          onConcluir={aposAcao}
          onVoltar={() => (ultimaLista ? irPara({ tipo: 'lista', grupo: ultimaLista }) : estado.voltarInicial())}
        />
      );
    }

    if (estado.tela.tipo === 'historico') {
      const ehAtendente = pe === 'atendente';
      return (
        <ListaServidorV2
          key="historico"
          chave="historico"
          titulo="Histórico Geral"
          icone="historico"
          perfilEfetivo={contextoLista.perfilEfetivo}
          somenteVinculadas={contextoLista.somenteVinculadas}
          somenteMinhas={ehAtendente || somenteMinhas}
          upjs={estado.upjs}
          rotuloTipo={rotuloTipo}
          tipos={rotulos.tipos}
          onAbrir={abrirAnotacao}
          versao={versaoListas}
          extraFiltro={
            ehPerfilGestao(pe) && (
              <label className="pu2-marcacao">
                <input type="checkbox" checked={somenteMinhas} onChange={(e) => setSomenteMinhas(e.target.checked)} />
                Só as que eu anotei
              </label>
            )
          }
        />
      );
    }

    if (estado.tela.tipo === 'configuracoes') {
      return (
        <ConfiguracoesV2
          upjs={estado.upjs}
          somenteVinculadas={estado.perfil?.ver_somente_vinculadas ?? false}
          onVoltar={estado.voltarInicial}
          onAtualizar={estado.atualizar}
        />
      );
    }

    if (estado.tela.tipo === 'log-acessos') return <LogAcessosV2 onVoltar={estado.voltarInicial} />;

    if (estado.tela.tipo === 'designacoes') {
      return (
        <DesignacoesV2
          perfilEfetivo={pe}
          perfil={estado.perfil}
          ehAdmin={isAdmin}
          upjs={estado.upjs}
          onVoltar={estado.voltarInicial}
          onAtualizar={estado.atualizar}
        />
      );
    }

    // Segurança: tela que a v2 não conheça cai no visual da v1.
    return (
      <>
        <p className="pu2-legado-aviso">Esta tela ainda está com o visual anterior. Ela será redesenhada nas próximas entregas.</p>
        <div className="pu2-legado">
          <PrioridadesContent {...estado} nomeUsuario={estado.nomeCompleto} />
        </div>
      </>
    );
  })();

  return (
    <div className="pu2 fixed inset-0 z-[9999] flex flex-col" data-tema={escuro ? 'escuro' : 'claro'} role="dialog" aria-modal="true" aria-label="Prioridades e Urgências">
      <header className="pu2-topo">
        <div className="pu2-topo-titulo">
          <button
            type="button"
            className="pu2-topo-menu"
            onClick={() => setMenuAberto((m) => !m)}
            aria-expanded={menuAberto}
            aria-label={menuAberto ? 'Fechar o menu' : 'Abrir o menu'}
          >
            <Icone nome="menu" tamanho={22} />
          </button>
          <img src={logo} alt="" />
          <span>
            PRIORIDADES e URGÊNCIAS<span className="pu2-so-largo"> | TJSP ATENDE</span>
          </span>
        </div>
        <div className="pu2-topo-acoes">
          <button
            type="button"
            className="pu2-topo-botao"
            onClick={() => recarregarPrioridadesV2(estado.tela)}
            title="Atualizar (como o F5, mantendo esta tela)"
            aria-label="Atualizar"
          >
            <Icone nome="fechar" tamanho={16} />
            <span className="pu2-so-largo">Atualizar</span>
          </button>
          <button type="button" className="pu2-topo-botao" onClick={fechar} title="Fechar (Esc)">
            Fechar
          </button>
        </div>
      </header>

      <div className={`pu2-corpo${menuAberto ? ' menu-aberto' : ''}`}>
        <PainelLateralV2
          perfil={estado.perfil}
          perfilEfetivo={pe}
          nome={preferencias.apelido ?? estado.nomeCompleto}
          foto={preferencias.foto}
          upjs={estado.upjs}
          contadores={estado.contadores}
          tela={estado.tela}
          irPara={estado.irPara}
          podeCriar={podeCriar}
          temDesignacoes={temDesignacoes}
          temConfiguracoes={temConfiguracoes}
          temLogAcessos={ehGestor}
          temEstatisticas={ehGestor}
          recolhido={recolhido}
          alternarRecolhido={() => setRecolhido((r) => !r)}
          abrirPagina={(p) => {
            setPaginaExtra(p);
            setMenuAberto(false);
          }}
          paginaAtiva={paginaExtra}
        />
        {menuAberto && <button type="button" className="pu2-cortina" onClick={() => setMenuAberto(false)} aria-label="Fechar o menu" />}
        <main
          className="pu2-principal"
          style={{
            backgroundImage: `linear-gradient(to left, transparent 1840px, ${escuro ? '#1b1c1e' : '#e9e9e9'} 1910px), url(${escuro ? fundoEscuro : fundo})`,
          }}
        >
          <div className={`pu2-principal-conteudo${telaInicialAberta ? ' pu2-principal-conteudo-inicial' : ''}`}>{conteudo}</div>
        </main>
      </div>
      {contatosAbertos && (
        <Suspense fallback={null}>
          <ContatosMagistradosModal isOpen onClose={() => setContatosAbertos(false)} />
        </Suspense>
      )}
    </div>
  );
};

export default PrioridadesV2Modal;
