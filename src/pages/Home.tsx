import { useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';
import { usePermissoes } from '../contexts/PermissoesContext';
import { OBJETOS_QUE_RESPEITAM_ADMIN } from '../services/permissoesService';
import { Settings, ArrowLeft } from 'lucide-react';
import FooterShadowFlow from '../components/FooterShadowFlow';
import { NotificationBadge } from '../components/NotificationBadge';
import { ScriptNotificacao } from '../services/scriptVersioningService';
import { VersionBadge } from '../components/VersionBadge';
import { useSettings } from '../contexts/SettingsContext';
import { HomeInstitutionalHeader } from '../components/HomeInstitutionalHeader';
import { lerPrioridadesSessao } from '../components/prioridades/prioridadesSessao';
import { lerPrioridadesV2Sessao } from '../components/prioridades-v2/prioridadesV2Sessao';
import { lerPrazosSessao } from '../components/prazos-upjs/prazosSessao';
import { lerContatosSessao } from '../components/contatos-magistrados/contatosSessao';
import { lerEscalaSessao } from '../components/escala-atendentes/escalaSessao';
import logoEscala from '../components/escala-atendentes/assets/logo-escala.svg';
import logoContatos from '../components/contatos-magistrados/assets/logo-contatos.png';
import logoPrazosUpjs from '../components/prazos-upjs/assets/logo-prazos.png';
import logoPrioridadesV2 from '../components/prioridades-v2/assets/logo-prioridades.png';
// Barra de visualização simulada preservada em ../components/HomeVisualizacaoSimulada.tsx (desativada).

const ScriptsModal = lazy(() => import('../components/ScriptsModal').then((m) => ({ default: m.ScriptsModal })));
const ScriptsEmNumerosModal = lazy(() =>
  import('../components/ScriptsEmNumerosModal').then((m) => ({ default: m.ScriptsEmNumerosModal })),
);
const BossOnlyModal = lazy(() => import('../components/BossOnlyModal'));
const OutrosServicosModal = lazy(() => import('../components/OutrosServicosModal').then((m) => ({ default: m.OutrosServicosModal })));
const LinksModal = lazy(() => import('../components/LinksModal').then((m) => ({ default: m.LinksModal })));
const GeradorModal = lazy(() => import('../components/GeradorModal').then((m) => ({ default: m.GeradorModal })));
const MelhorarTextoModal = lazy(() => import('../components/MelhorarTextoModal').then((m) => ({ default: m.MelhorarTextoModal })));
const ConfiguracoesModal = lazy(() => import('../components/ConfiguracoesModal').then((m) => ({ default: m.ConfiguracoesModal })));
const EscalaAtendentesModal = lazy(() => import('../components/escala-atendentes/EscalaAtendentesModal'));
const AtendeStackModal = lazy(() =>
  import('../components/atende-stack/AtendeStackModal').then((m) => ({ default: m.AtendeStackModal })),
);
const PrioridadesModal = lazy(() => import('../components/prioridades/PrioridadesModal'));
// Versão nova (em teste). A v1 acima continua disponível como backup.
const PrioridadesV2Modal = lazy(() => import('../components/prioridades-v2/PrioridadesV2Modal'));
const PrazosUpjsModal = lazy(() => import('../components/prazos-upjs/PrazosUpjsModal'));
const ContatosMagistradosModal = lazy(() => import('../components/contatos-magistrados/ContatosMagistradosModal'));

const containerVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.04 } },
};

const cardVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'tween' as const, duration: 0.15, ease: 'easeOut' as const },
  },
};

const HOME_MODALS = {
  scripts: false,
  scriptsEmNumeros: false,
  links: false,
  outrosServicos: false,
  escala: false,
  copilot: false,
  bossOnly: false,
  atendeStack: false,
  prioridades: false,
  prioridadesV2: false,
  prazosUpjs: false,
  contatosMagistrados: false,
} as const;

type HomeModalKey = keyof typeof HOME_MODALS;

type HomeCardConfig = {
  titulo: string;
  descricao: string;
  cor: string;
  modal: HomeModalKey;
  permissionCode?: string;
  /** Imagem no lugar do emoji (o primeiro "pedaço" da descrição deixa de ser o ícone). */
  imagem?: string;
};

const HOME_CARD_CONFIGS: HomeCardConfig[] = [
  {
    titulo: 'Scripts',
    descricao: '🧩 Scripts prontos e customizados',
    cor: 'bg-orange-100 dark:bg-orange-900/30',
    modal: 'scripts',
    permissionCode: 'home.card.scripts',
  },
  {
    // Substitui o módulo Escala antigo (components/escala), que ficou no repositório, sem cartão.
    titulo: 'Escala de Atendentes',
    descricao: 'Atendentes disponíveis por dia e horário, ausências e atendimentos',
    cor: 'bg-gradient-to-br from-emerald-100 via-green-100 to-teal-100 dark:from-emerald-900/30 dark:via-green-900/30 dark:to-teal-900/30',
    modal: 'escala',
    permissionCode: 'home.card.escala_atendentes',
    imagem: logoEscala,
  },
  {
    titulo: 'Pasquale',
    descricao: '✨ Melhorar textos com IA',
    cor: 'bg-gradient-to-br from-pink-100 to-purple-100 dark:from-pink-900/30 dark:to-purple-900/30',
    modal: 'copilot',
    permissionCode: 'home.card.pasquale',
  },
  {
    titulo: 'Links Úteis',
    descricao: '🔗 Endereços web da equipe',
    cor: 'bg-blue-100 dark:bg-blue-900/30',
    modal: 'links',
    permissionCode: 'home.card.links_uteis',
  },
  {
    titulo: 'Atende Stack',
    descricao: '🗨 Perguntas e respostas da operação',
    cor: 'bg-gradient-to-br from-indigo-100 via-violet-100 to-purple-100 dark:from-indigo-900/30 dark:via-violet-900/30 dark:to-purple-900/30',
    modal: 'atendeStack',
    permissionCode: 'home.card.atende_stack',
  },
  {
    // Versão atual (v2), com o visual redesenhado.
    titulo: 'Prioridades e Urgências',
    descricao: 'Anotações de prioridade e urgência entre o TJSP Atende e as UPJs',
    cor: 'bg-gradient-to-br from-rose-100 via-red-100 to-orange-100 dark:from-rose-900/30 dark:via-red-900/30 dark:to-orange-900/30',
    modal: 'prioridadesV2',
    permissionCode: 'home.card.prioridades_urgencias_v2',
    imagem: logoPrioridadesV2,
  },
  {
    titulo: 'Prazos das UPJs',
    descricao: 'Prazos de cumprimento informados pelas UPJs',
    cor: 'bg-gradient-to-br from-amber-100 via-yellow-100 to-orange-100 dark:from-amber-900/30 dark:via-yellow-900/30 dark:to-orange-900/30',
    modal: 'prazosUpjs',
    permissionCode: 'home.card.prazos_upjs',
    imagem: logoPrazosUpjs,
  },
  {
    titulo: 'Contatos de Magistrados',
    descricao: 'E-mail, sala e dias presenciais dos gabinetes das 45 Varas',
    cor: 'bg-gradient-to-br from-sky-100 via-blue-100 to-cyan-100 dark:from-sky-900/30 dark:via-blue-900/30 dark:to-cyan-900/30',
    modal: 'contatosMagistrados',
    permissionCode: 'home.card.contatos_magistrados',
    imagem: logoContatos,
  },
  {
    // Versão antiga (v1), mantida como reserva enquanto a v2 se firma.
    titulo: 'Prioridades e Urgências (versão antiga)',
    descricao: '⚖️ Versão anterior, mantida como reserva',
    cor: 'bg-gradient-to-br from-rose-100 via-red-100 to-orange-100 dark:from-rose-900/30 dark:via-red-900/30 dark:to-orange-900/30',
    modal: 'prioridades',
    permissionCode: 'home.card.prioridades_urgencias',
  },
  {
    titulo: 'Outros Serviços',
    descricao: '📋 Registro de serviços operacionais',
    cor: 'bg-gradient-to-br from-amber-100 via-orange-100 to-yellow-100 dark:from-amber-900/30 dark:via-orange-900/30 dark:to-yellow-900/30',
    modal: 'outrosServicos',
    permissionCode: 'home.card.outros_servicos',
  },
  {
    titulo: 'Scripts em Números',
    descricao: '📊 Estatísticas do sistema de scripts',
    cor: 'bg-gradient-to-br from-indigo-100 via-violet-100 to-purple-100 dark:from-indigo-900/30 dark:via-violet-900/30 dark:to-purple-900/30',
    modal: 'scriptsEmNumeros',
    permissionCode: 'scripts.em_numeros_modal',
  },
  {
    titulo: 'Boss Only',
    descricao: '👔 Setores, equipes, usuários e permissões',
    cor: 'bg-amber-100 dark:bg-amber-900/30',
    modal: 'bossOnly',
    permissionCode: 'admin.boss_only_modal',
  },
];

function emptyModals(): Record<HomeModalKey, boolean> {
  return { ...HOME_MODALS };
}

export default function Home() {
  const [modals, setModals] = useState(emptyModals);
  const { user, logout, isLoggingOut, setEquipeId } = useAuth();
  const { temPermissao, temConcessao } = usePermissoes();
  // O card da versão antiga obedece às permissões até para Admin (28/11/2026).
  const podeVerCard = useCallback(
    (codigo: string) => (OBJETOS_QUE_RESPEITAM_ADMIN.has(codigo) ? temConcessao(codigo) : temPermissao(codigo)),
    [temConcessao, temPermissao],
  );
  const { openCardsInNewTab } = useSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [openedViaQueryParam, setOpenedViaQueryParam] = useState(false);
  const stackPerguntaId = useMemo(() => new URLSearchParams(location.search).get('pergunta'), [location.search]);

  const [selectedScript, setSelectedScript] = useState<{
    nome: string;
    conteudo_bruto: string;
    conteudo_atendente?: string | null;
  } | null>(null);
  const [showGeradorModal, setShowGeradorModal] = useState(false);
  const [scriptNotificacaoPendente, setScriptNotificacaoPendente] = useState<ScriptNotificacao | null>(null);

  useEffect(() => {
    const sessao = lerPrioridadesSessao();
    if (sessao?.reabrir) {
      setModals((prev) => ({ ...prev, prioridades: true }));
    }
    const sessaoV2 = lerPrioridadesV2Sessao();
    if (sessaoV2?.reabrir) {
      setModals((prev) => ({ ...prev, prioridadesV2: true }));
    }
    if (lerPrazosSessao()?.reabrir) {
      setModals((prev) => ({ ...prev, prazosUpjs: true }));
    }
    if (lerContatosSessao()?.reabrir) {
      setModals((prev) => ({ ...prev, contatosMagistrados: true }));
    }
    if (lerEscalaSessao()?.reabrir) {
      setModals((prev) => ({ ...prev, escala: true }));
    }
  }, []);

  const handleOpenScriptNotificacao = useCallback((notificacao: ScriptNotificacao) => {
    setScriptNotificacaoPendente(notificacao);
    setModals((prev) => ({ ...prev, scripts: true }));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const modalParam = params.get('modal') as HomeModalKey | null;
    if (!modalParam || !(modalParam in HOME_MODALS)) return;

    // PU-14: a URL não pode abrir um módulo cujo card o usuário não tem
    // permissão de ver. O servidor já protege os dados, mas a tela não deve
    // abrir por parâmetro aquilo que o card esconde.
    const config = HOME_CARD_CONFIGS.find((card) => card.modal === modalParam);
    if (config?.permissionCode && !podeVerCard(config.permissionCode)) {
      navigate('/home', { replace: true });
      return;
    }

    setModals((prev) => ({ ...prev, [modalParam]: true }));
    setOpenedViaQueryParam(true);
  }, [location.search, podeVerCard, navigate]);

  const handleVoltarAoDashboard = useCallback(() => {
    setOpenedViaQueryParam(false);
    setModals(emptyModals());
    navigate('/home', { replace: true });
  }, [navigate]);

  const toggleModal = useCallback((nome: HomeModalKey) => {
    setModals((prev) => ({ ...prev, [nome]: !prev[nome] }));
  }, []);

  const closeAtendeStack = useCallback(() => {
    setModals((prev) => ({ ...prev, atendeStack: false }));
    const params = new URLSearchParams(location.search);
    if (params.has('modal') || params.has('pergunta')) {
      navigate('/home', { replace: true });
    }
  }, [location.search, navigate]);

  const cards = useMemo(
    () => HOME_CARD_CONFIGS.filter((card) => !card.permissionCode || podeVerCard(card.permissionCode)),
    [podeVerCard],
  );

  const canOpenConfig = temPermissao('home.card.configuracoes');

  return (
    <div className="min-h-screen min-w-0 overflow-x-hidden bg-gray-50 dark:bg-gray-900 flex flex-col">
      <header className="sticky top-0 z-50 w-full border-b border-stone-200 bg-white/95 p-3 shadow-sm backdrop-blur dark:border-gray-700 dark:bg-gray-800/95 sm:p-4">
        <div className="flex w-full flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <HomeInstitutionalHeader />
          <div className="flex flex-wrap items-center justify-end gap-3 sm:gap-4">
            {user && <VersionBadge userId={user.id} />}
            {user && (
              <NotificationBadge
                onOpenScriptNotificacao={handleOpenScriptNotificacao}
                onOpenStackPergunta={(perguntaId) => {
                  setModals((prev) => ({ ...prev, atendeStack: true }));
                  setOpenedViaQueryParam(true);
                  navigate(`/home?modal=atendeStack&pergunta=${perguntaId}`, { replace: true });
                }}
              />
            )}
            {user?.email && (
              <span className="text-sm text-gray-600 dark:text-gray-300">
                Bem-vindo, <strong>{user.email}</strong>
              </span>
            )}
            {canOpenConfig && (
              <button
                type="button"
                onClick={() => setShowConfigModal(true)}
                className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                title="Configurações"
              >
                <Settings className="w-5 h-5 text-gray-600 dark:text-gray-300" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setEquipeId(null)}
              className="px-4 py-2 rounded shadow text-white bg-blue-700 hover:bg-blue-800 transition-colors"
            >
              🔄 Trocar Equipe
            </button>
            <button
              type="button"
              onClick={logout}
              disabled={isLoggingOut}
              className={`px-4 py-2 rounded shadow text-white transition-colors ${
                isLoggingOut ? 'bg-gray-500 cursor-not-allowed' : 'bg-gray-700 hover:bg-gray-800'
              }`}
            >
              {isLoggingOut ? 'Saindo...' : '🚪 Sair'}
            </button>
          </div>
        </div>
      </header>

      {openedViaQueryParam && (
        <div className="w-full bg-blue-50 dark:bg-blue-900/30 border-b border-blue-200 dark:border-blue-800 px-4 py-2">
          <button
            type="button"
            onClick={handleVoltarAoDashboard}
            className="flex items-center gap-2 text-blue-700 dark:text-blue-300 hover:text-blue-900 dark:hover:text-blue-100 font-medium transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar ao Dashboard
          </button>
        </div>
      )}

      <div className="flex-1 p-8 max-w-6xl mx-auto w-full">
        <motion.div
          variants={containerVariants}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6"
        >
          {cards.map((card) => (
            <motion.button
              key={card.titulo}
              type="button"
              variants={cardVariants}
              whileHover={{ scale: 1.03 }}
              transition={{ type: 'tween', duration: 0.15 }}
              className={`cursor-pointer w-full text-left ${card.cor} rounded-xl shadow-md dark:shadow-gray-900/50 p-6 text-center transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-900`}
              onClick={() => {
                if (openCardsInNewTab) {
                  const hash = window.location.hash.split('?')[0];
                  const baseUrl = window.location.href.split('#')[0];
                  window.open(`${baseUrl}${hash}?modal=${card.modal}`, '_blank');
                } else {
                  toggleModal(card.modal);
                }
              }}
            >
              <div className="text-4xl mb-2">
                {card.imagem ? (
                  // Mesma altura do emoji dos outros cards: a linha do text-4xl tem 40px (h-10).
                  <img src={card.imagem} alt="" className="mx-auto block h-10 w-auto" />
                ) : (
                  card.descricao.split(' ')[0]
                )}
              </div>
              <h2 className="text-xl font-semibold dark:text-gray-100">{card.titulo}</h2>
              <p className="text-gray-600 dark:text-gray-300 mt-1">
                {card.imagem ? card.descricao : card.descricao.split(' ').slice(1).join(' ')}
              </p>
            </motion.button>
          ))}
        </motion.div>
      </div>

      {modals.scripts && (
        <Suspense fallback={null}>
          <ScriptsModal
            isOpen
            onClose={() => toggleModal('scripts')}
            onOpenGerador={(script) => {
              setSelectedScript(script);
              setShowGeradorModal(true);
            }}
            notificacaoPendente={scriptNotificacaoPendente}
            onNotificacaoProcessada={() => setScriptNotificacaoPendente(null)}
          />
        </Suspense>
      )}

      {modals.scriptsEmNumeros && (
        <Suspense fallback={null}>
          <ScriptsEmNumerosModal isOpen onClose={() => toggleModal('scriptsEmNumeros')} />
        </Suspense>
      )}

      {modals.links && (
        <Suspense fallback={null}>
          <LinksModal isOpen onClose={() => toggleModal('links')} />
        </Suspense>
      )}

      {modals.outrosServicos && (
        <Suspense fallback={null}>
          <OutrosServicosModal isOpen onClose={() => toggleModal('outrosServicos')} />
        </Suspense>
      )}

      {modals.escala && (
        <Suspense fallback={null}>
          <EscalaAtendentesModal isOpen onClose={() => toggleModal('escala')} />
        </Suspense>
      )}

      {modals.copilot && (
        <Suspense fallback={null}>
          <div className="fixed inset-0 z-[9999] flex flex-col bg-white dark:bg-gray-900">
            <div className="px-4 py-3 border-b dark:border-gray-700 flex items-center justify-between shrink-0">
              <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100">Pasquale</h2>
              <button
                type="button"
                onClick={() => toggleModal('copilot')}
                className="text-sm text-gray-600 dark:text-gray-400 hover:text-red-600"
              >
                Fechar
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <MelhorarTextoModal isOpen showSaveButton={false} isFullscreen onClose={() => toggleModal('copilot')} />
            </div>
          </div>
        </Suspense>
      )}

      {modals.bossOnly && (
        <Suspense fallback={null}>
          <BossOnlyModal isOpen onClose={() => toggleModal('bossOnly')} />
        </Suspense>
      )}

      {modals.atendeStack && (
        <Suspense fallback={null}>
          <AtendeStackModal
            isOpen
            onClose={closeAtendeStack}
            initialPerguntaId={stackPerguntaId}
          />
        </Suspense>
      )}

      {modals.prioridades && (
        <Suspense fallback={null}>
          <PrioridadesModal isOpen onClose={() => toggleModal('prioridades')} />
        </Suspense>
      )}

      {modals.prioridadesV2 && (
        <Suspense fallback={null}>
          <PrioridadesV2Modal isOpen onClose={() => toggleModal('prioridadesV2')} />
        </Suspense>
      )}

      {modals.prazosUpjs && (
        <Suspense fallback={null}>
          <PrazosUpjsModal isOpen onClose={() => toggleModal('prazosUpjs')} />
        </Suspense>
      )}

      {modals.contatosMagistrados && (
        <Suspense fallback={null}>
          <ContatosMagistradosModal isOpen onClose={() => toggleModal('contatosMagistrados')} />
        </Suspense>
      )}

      {selectedScript && showGeradorModal && (
        <Suspense fallback={null}>
          <GeradorModal isOpen onClose={() => setShowGeradorModal(false)} script={selectedScript} />
        </Suspense>
      )}

      {showConfigModal && (
        <Suspense fallback={null}>
          <ConfiguracoesModal isOpen onClose={() => setShowConfigModal(false)} />
        </Suspense>
      )}

      <FooterShadowFlow />
    </div>
  );
}
