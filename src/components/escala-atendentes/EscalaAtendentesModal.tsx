/**
 * App "Escala de Atendentes" (v3, Pacote 9). Só para os Gestores e para quem eles liberarem.
 *
 * Mostra quantos Atendentes trabalham em cada dia e quantos estão disponíveis em cada horário.
 * Usa a moldura do Prioridades e Urgências e as peças do Prazos das UPJs, em verde. O que cada
 * perfil recebe é decidido no banco (funções `escala_at_*`): para a Consulta, o motivo da
 * ausência nem sai do servidor.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/800.css';
import '../prioridades-v2/prioridadesV2.css';
import '../prazos-upjs/prazosUpjs.css';
import './escalaAtendentes.css';
import { useAuth } from '../../contexts/AuthContext';
import { useSettings } from '../../contexts/SettingsContext';
import { listarAcessosEscala, obterEscala, registrarAcessoEscala } from '../../services/escalaAtendentesService';
import { supabase } from '../../services/supabaseClient';
import { IconePrazos, type NomeIconePrazos } from '../prazos-upjs/IconePrazos';
import { CreditosPrazos, LogPrazos } from '../prazos-upjs/outrasTelas';
import fundoEscuro from '../prioridades-v2/assets/fundo-painel-escuro.png';
import fundo from '../prioridades-v2/assets/fundo-painel.png';
import { PreferenciasV2 } from '../prioridades-v2/PreferenciasV2';
import { usePreferenciasApps } from '../prioridades-v2/usePreferenciasApps';
import logo from './assets/logo-escala.svg';
import { criarEscala, type DadosEscala, type PapelEscala, type TipoEvento } from './escalaRegras';
import { lerEscalaSessao, salvarEscalaSessao, type TelaEscala } from './escalaSessao';
import { TelaAtendimentos } from './TelaAtendimentos';
import { TelaCalendario } from './TelaCalendario';
import { TelaDia } from './TelaDia';
import { TelaEquipe } from './TelaEquipe';
import { TelaEventos } from './TelaEventos';
import { TelaGraficos } from './TelaGraficos';
import { TelaHistorico } from './TelaHistorico';
import { TelaLancar } from './TelaLancar';

const PAPEL: Record<PapelEscala, string> = { gestor: 'Gestor(a)', consulta: 'Consulta' };

export function telasDoPapel(papel: PapelEscala | null): Set<TelaEscala> {
  const telas = new Set<TelaEscala>(['dia', 'preferencias', 'creditos']);
  if (!papel) return telas;
  telas.add('calendario').add('graficos');
  if (papel === 'gestor') telas.add('lancar').add('eventos').add('equipe').add('atendimentos').add('historico').add('log');
  return telas;
}

const MENU: [TelaEscala, string, NomeIconePrazos][] = [
  ['dia', 'Escala do dia', 'ampulheta'],
  ['calendario', 'Calendário', 'calendario'],
  ['eventos', 'Eventos lançados', 'notas'],
  ['equipe', 'Equipe e horários', 'designacoes'],
  ['atendimentos', 'Atendimentos', 'lapis'],
  ['graficos', 'Gráficos', 'estatisticas'],
  ['historico', 'Histórico', 'historico'],
  ['preferencias', 'Preferências', 'preferencias'],
  ['log', 'Log de Acessos', 'log-acessos'],
  ['creditos', 'Créditos', 'creditos'],
];
/** De quanto em quanto tempo os dados são atualizados sozinhos, com a aba visível. */
const INTERVALO_MS = 5 * 60_000;

const EscalaAtendentesModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  const { darkMode: escuro, toggleDarkMode } = useSettings();
  const usuarioId = user?.id ?? null;
  const preferencias = usePreferenciasApps(isOpen, usuarioId);

  const [sessao] = useState(lerEscalaSessao);
  const [tela, setTela] = useState<TelaEscala>(sessao?.tela ?? 'dia');
  /** Nulo = hoje. */
  const [dia, setDia] = useState<string | null>(sessao?.dia ?? null);
  const [eventoId, setEventoId] = useState<number | null>(sessao?.eventoId ?? null);
  const [inicial, setInicial] = useState<{ pessoa: number | null; tipo: TipoEvento | null }>({ pessoa: null, tipo: null });
  const [carregando, setCarregando] = useState(true);
  const [dados, setDados] = useState<DadosEscala | null>(null);
  const [semAcesso, setSemAcesso] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const [nomeCadastro, setNomeCadastro] = useState<string | null>(null);
  const [retorno, setRetorno] = useState<string | null>(null);
  const [recolhido, setRecolhido] = useState(false);
  const [menuAberto, setMenuAberto] = useState(false);
  const principal = useRef<HTMLElement>(null);
  const escala = useMemo(() => (dados ? criarEscala(dados) : null), [dados]);

  const recarregar = useCallback(async () => {
    const r = await obterEscala();
    if (r === 'sem-acesso') {
      setDados(null);
      setSemAcesso(true);
    } else if (r) {
      // Sem mudança, mantém o objeto: as contas não são refeitas à toa.
      setDados((antes) => (antes && JSON.stringify(antes) === JSON.stringify(r) ? antes : r));
      setSemAcesso(false);
    }
    setFalhou(!r);
    return r;
  }, []);

  // Depende do ID, não do objeto `user`: ele muda a cada volta para a aba, e recarregar
  // tudo apagaria o que a pessoa está preenchendo.
  useEffect(() => {
    if (!isOpen || !usuarioId) return;
    let ativo = true;
    void (async () => {
      setCarregando(true);
      const [r, cadastro] = await Promise.all([recarregar(), supabase.from('users').select('nome').eq('id', usuarioId).maybeSingle()]);
      if (!ativo) return;
      setNomeCadastro((cadastro.data as { nome?: string } | null)?.nome?.trim() || null);
      if (r && r !== 'sem-acesso') registrarAcessoEscala();
      setCarregando(false);
    })();
    return () => {
      ativo = false;
    };
  }, [isOpen, usuarioId, recarregar]);

  const papel = dados?.papel ?? null;
  useEffect(() => {
    if (!isOpen || !papel) return;
    const seVisivel = () => document.visibilityState === 'visible' && void recarregar();
    const id = window.setInterval(seVisivel, INTERVALO_MS);
    document.addEventListener('visibilitychange', seVisivel);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', seVisivel);
    };
  }, [isOpen, papel, recarregar]);

  useEffect(() => {
    if (isOpen) salvarEscalaSessao({ reabrir: true, tela, dia, eventoId });
  }, [isOpen, tela, dia, eventoId]);

  const fechar = useCallback(() => {
    salvarEscalaSessao(null);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const aoTeclar = (e: KeyboardEvent) => {
      // Esc fecha só quando nenhum quadro próprio está aberto.
      if (e.key !== 'Escape' || document.querySelector('.pu2-dialogo-fundo')) return;
      e.preventDefault();
      if (menuAberto) setMenuAberto(false);
      else fechar();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [isOpen, fechar, menuAberto]);

  if (!isOpen) return null;

  const telas = telasDoPapel(papel);
  const atual: TelaEscala = telas.has(tela) ? tela : 'dia';
  const gestor = papel === 'gestor';

  const ir = (nova: TelaEscala) => {
    setTela(nova);
    setMenuAberto(false);
    setRetorno(null);
    setEventoId(null);
    setInicial({ pessoa: null, tipo: null });
    principal.current?.scrollTo?.({ top: 0 });
  };
  const inicio = () => ir('dia');
  const lancar = (pessoa: number | null = null, tipo: TipoEvento | null = null) => {
    ir('lancar');
    setInicial({ pessoa, tipo });
  };
  /** Recarrega, abre a tela e mostra a mensagem. */
  const salvo = async (destino: TelaEscala, mensagem: string) => {
    await recarregar();
    ir(destino);
    setRetorno(mensagem);
  };

  const metadados = user?.user_metadata as { nome?: string; name?: string } | undefined;
  const nome = nomeCadastro || metadados?.nome?.trim() || metadados?.name?.trim() || user?.email?.split('@')[0] || 'Usuário';
  const primeiroNome = nome.split(/\s+/)[0];

  const conteudo = (() => {
    if (carregando) return <p className="pu2-carregando">Carregando…</p>;
    if (atual === 'creditos') return <CreditosPrazos onVoltar={inicio} />;
    if (atual === 'preferencias') {
      return (
        <PreferenciasV2
          primeiroNome={primeiroNome}
          apelido={preferencias.apelido}
          foto={preferencias.foto}
          escuro={escuro}
          onApelido={preferencias.mudarApelido}
          onFoto={preferencias.mudarFoto}
          onEscuro={(novo) => novo !== escuro && toggleDarkMode()}
          onVoltar={inicio}
        />
      );
    }
    if (semAcesso) return <div className="pu2-caixa pu2-caixa-aviso">Este aplicativo é de uso dos Gestores do TJSP Atende.</div>;
    if (!escala) {
      return (
        <div className="pu2-caixa pu2-caixa-erro" role="alert">
          Não foi possível carregar a escala. Clique em Atualizar, no alto da tela.
        </div>
      );
    }
    const { hoje } = escala.dados;
    const escolhido = dia ?? hoje;
    const abrirDia = (d: string) => setDia(d === hoje ? null : d);
    switch (atual) {
      case 'calendario':
        return (
          <TelaCalendario
            escala={escala}
            dia={escolhido}
            onDia={(d) => {
              abrirDia(d);
              inicio();
            }}
            onVoltar={inicio}
          />
        );
      case 'lancar': {
        const evento = escala.eventos.find((e) => e.id === eventoId) ?? null;
        return (
          <TelaLancar
            key={`${evento?.id ?? 'novo'}-${inicial.pessoa ?? ''}-${inicial.tipo ?? ''}`}
            usuarioId={usuarioId ?? ''}
            escala={escala}
            evento={evento}
            // Mudança de horário vale de hoje em diante; ausência, no dia que está aberto.
            inicial={{ ...inicial, dia: inicial.tipo ? hoje : escolhido }}
            onSalvo={(mensagem) => void salvo(inicial.tipo ? 'equipe' : 'eventos', mensagem)}
            onVoltar={() => ir(evento ? 'eventos' : inicial.tipo ? 'equipe' : 'dia')}
          />
        );
      }
      case 'eventos':
        return (
          <TelaEventos
            escala={escala}
            onNovo={() => lancar()}
            onAlterar={(e) => {
              ir('lancar');
              setEventoId(e.id);
            }}
            onExcluido={(mensagem) => {
              void recarregar();
              setRetorno(mensagem);
            }}
            onVoltar={inicio}
          />
        );
      case 'equipe':
        return (
          <TelaEquipe
            escala={escala}
            onHorario={(pessoa, tipo) => lancar(pessoa, tipo)}
            onMudou={(mensagem) => {
              void recarregar();
              setRetorno(mensagem);
            }}
            onVoltar={inicio}
          />
        );
      case 'atendimentos':
        return <TelaAtendimentos escala={escala} dia={escolhido} onSalvo={(mensagem) => void salvo('atendimentos', mensagem)} onVoltar={inicio} />;
      case 'graficos':
        return <TelaGraficos escala={escala} onVoltar={inicio} />;
      case 'historico':
        return <TelaHistorico onVoltar={inicio} />;
      case 'log':
        return <LogPrazos listar={listarAcessosEscala} onVoltar={inicio} />;
      default:
        return (
          <TelaDia
            escala={escala}
            dia={escolhido}
            onDia={abrirDia}
            onLancar={gestor ? (pessoa) => lancar(pessoa) : undefined}
            onEquipe={gestor ? () => ir('equipe') : undefined}
            onAtendimentos={gestor ? () => ir('atendimentos') : undefined}
          />
        );
    }
  })();

  return (
    <div className="pu2 prazos escala fixed inset-0 z-[9999] flex flex-col" data-tema={escuro ? 'escuro' : 'claro'} role="dialog" aria-modal="true" aria-label="Escala de Atendentes">
      <header className="pu2-topo">
        <div className="pu2-topo-titulo">
          <button type="button" className="pu2-topo-menu" onClick={() => setMenuAberto((m) => !m)} aria-expanded={menuAberto} aria-label={menuAberto ? 'Fechar o menu' : 'Abrir o menu'}>
            <IconePrazos nome="menu" tamanho={22} />
          </button>
          <img src={logo} alt="" />
          <span>
            ESCALA DE ATENDENTES<span className="pu2-so-largo"> | TJSP ATENDE</span>
          </span>
        </div>
        <div className="pu2-topo-acoes">
          <button
            type="button"
            className="pu2-topo-botao"
            title="Atualizar (como o F5, mantendo esta tela)"
            aria-label="Atualizar"
            onClick={() => {
              salvarEscalaSessao({ reabrir: true, tela: atual, dia, eventoId });
              window.location.reload();
            }}
          >
            <IconePrazos nome="fechar" tamanho={16} />
            <span className="pu2-so-largo">Atualizar</span>
          </button>
          <button type="button" className="pu2-topo-botao" onClick={fechar} title="Fechar (Esc)">
            Fechar
          </button>
        </div>
      </header>

      <div className={`pu2-corpo${menuAberto ? ' menu-aberto' : ''}`}>
        <aside className={`pu2-lateral${recolhido ? ' recolhido' : ''}`} aria-label="Menu do aplicativo">
          <button type="button" className="pu2-recolher" onClick={() => setRecolhido((r) => !r)} aria-expanded={!recolhido} aria-label={recolhido ? 'Mostrar o menu' : 'Esconder o menu'} title={recolhido ? 'Mostrar o menu' : 'Esconder o menu'}>
            <IconePrazos nome={recolhido ? 'avancar' : 'voltar'} tamanho={14} />
          </button>
          <div className="pu2-lateral-rolagem">
            <div className="pu2-perfil">
              <button type="button" className="pu2-perfil-logo" onClick={inicio} title="Voltar à escala do dia" aria-label="Voltar à escala do dia">
                <img className={preferencias.foto ? 'pu2-foto' : undefined} src={preferencias.foto ?? logo} alt="" />
              </button>
              <div className="pu2-perfil-nome">{preferencias.apelido ?? nome}</div>
              <div className="pu2-perfil-papel">{carregando ? ' ' : papel ? `${PAPEL[papel]} · TJSP Atende` : 'Sem perfil no app'}</div>
            </div>
            {gestor && (
              <button type="button" className="pu2-botao pu2-botao-primario pu2-lateral-nova" onClick={() => lancar()}>
                <IconePrazos nome="nova" tamanho={20} />
                Lançar evento
              </button>
            )}
            <nav>
              <div className="pu2-faixa">Painel de controle</div>
              <ul className="pz-menu">
                {MENU.filter(([t]) => telas.has(t)).map(([t, rotulo, ic]) => (
                  <li key={t}>
                    <button type="button" className={`pu2-item${atual === t ? ' ativo' : ''}`} aria-current={atual === t ? 'page' : undefined} onClick={() => ir(t)}>
                      <IconePrazos nome={ic} tamanho={18} />
                      <span className="pu2-item-rotulo">
                        <span>{rotulo}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </aside>
        {menuAberto && <button type="button" className="pu2-cortina" onClick={() => setMenuAberto(false)} aria-label="Fechar o menu" />}
        <main
          ref={principal}
          className="pu2-principal"
          style={{ backgroundImage: `linear-gradient(to left, transparent 1840px, ${escuro ? '#1b1c1e' : '#e9e9e9'} 1910px), url(${escuro ? fundoEscuro : fundo})` }}
        >
          <div className="pu2-principal-conteudo">
            {falhou && dados && <div className="pu2-caixa pu2-caixa-aviso">Sem conexão com o servidor: os dados na tela podem não ser os mais recentes.</div>}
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
            {conteudo}
          </div>
        </main>
      </div>
    </div>
  );
};

export default EscalaAtendentesModal;
