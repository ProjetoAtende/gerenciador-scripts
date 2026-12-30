/**
 * App "Prazos das UPJs" (v3, Pacote 4).
 *
 * As UPJs (ou o Gestor) informam a data mais antiga de cada fila; os Atendentes consultam
 * pelo processo, pela Vara ou pela UPJ. Usa a moldura e o estilo do Prioridades e Urgências,
 * em dourado. O que cada perfil pode ver e fazer é decidido no banco (funções `prazos_*`);
 * aqui só se escondem os botões que ele recusaria.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/800.css';
import '../prioridades-v2/prioridadesV2.css';
import './prazosUpjs.css';
import { useAuth } from '../../contexts/AuthContext';
import { useSettings } from '../../contexts/SettingsContext';
import { obterAcesso, obterQuadro, registrarAcesso, type AcessoPrazos, type PapelPrazos, type QuadroPrazos } from '../../services/prazosUpjsService';
import { listarUpjs } from '../../services/prioridadesService';
import { supabase } from '../../services/supabaseClient';
import type { Upj } from '../../types/Prioridades';
import fundoEscuro from '../prioridades-v2/assets/fundo-painel-escuro.png';
import fundo from '../prioridades-v2/assets/fundo-painel.png';
import { PreferenciasV2 } from '../prioridades-v2/PreferenciasV2';
import { usePreferenciasApps } from '../prioridades-v2/usePreferenciasApps';
import icone from './assets/icone-prazos.png';
import logo from './assets/logo-prazos.png';
import { IconePrazos, type NomeIconePrazos } from './IconePrazos';
import { CreditosPrazos, LogPrazos } from './outrasTelas';
import { BuscaProcesso, BuscaVara, GradeUpj, nomeUpj, TituloTela } from './pecas';
import { CATEGORIAS_E_OBS } from './prazosRegras';
import { lerPrazosSessao, salvarPrazosSessao, type TelaPrazos } from './prazosSessao';
import { TelaDesignacoes } from './TelaDesignacoes';
import { TelaHistorico } from './TelaHistorico';
import { TelaImpressao } from './TelaImpressao';
import { TelaInformar } from './TelaInformar';
import { Indicador, TelaUpj } from './TelaUpj';

export const PAPEL: Record<PapelPrazos, string> = {
  gestor: 'Gestor(a)',
  curador: 'Curador(a)',
  atendente: 'Atendente',
  coordenador: 'Coordenador(a)',
  informante: 'Informante',
  upj: 'Consulta',
};

/** Telas de cada perfil, na ordem do painel. */
export function telasDoPapel(papel: PapelPrazos | null): Set<TelaPrazos> {
  const telas = new Set<TelaPrazos>(['inicio', 'preferencias', 'creditos']);
  if (!papel) return telas;
  telas.add('upj').add('impressao');
  if (papel === 'gestor' || papel === 'coordenador' || papel === 'informante') telas.add('informar');
  if (papel !== 'atendente' && papel !== 'upj') telas.add('historico');
  if (papel === 'gestor' || papel === 'coordenador') telas.add('graficos').add('designacoes');
  if (papel === 'gestor') telas.add('log');
  return telas;
}

const MENU: [TelaPrazos, string, NomeIconePrazos][] = [
  ['impressao', 'Versão para Impressão', 'impressora'],
  ['graficos', 'Gráficos', 'estatisticas'],
  ['historico', 'Histórico', 'historico'],
  ['designacoes', 'Designações', 'designacoes'],
  ['preferencias', 'Preferências', 'preferencias'],
  ['log', 'Log de Acessos', 'log-acessos'],
  ['creditos', 'Créditos', 'creditos'],
];
/** De quanto em quanto tempo os prazos são atualizados sozinhos, com a aba visível. */
const INTERVALO_QUADRO_MS = 5 * 60_000;

const PrazosUpjsModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  const { darkMode: escuro, toggleDarkMode } = useSettings();
  const usuarioId = user?.id ?? null;
  const preferencias = usePreferenciasApps(isOpen, usuarioId);

  const [sessao] = useState(lerPrazosSessao);
  const [tela, setTela] = useState<TelaPrazos>(sessao?.tela ?? 'inicio');
  const [upjId, setUpjId] = useState<string | null>(sessao?.upjId ?? null);
  const [carregando, setCarregando] = useState(true);
  const [acesso, setAcesso] = useState<AcessoPrazos | null>(null);
  const [upjs, setUpjs] = useState<Upj[]>([]);
  const [quadro, setQuadro] = useState<QuadroPrazos | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [nomeCadastro, setNomeCadastro] = useState<string | null>(null);
  const [achado, setAchado] = useState<string | null>(null);
  const [retorno, setRetorno] = useState<string | null>(null);
  const [recolhido, setRecolhido] = useState(false);
  const [menuAberto, setMenuAberto] = useState(false);
  const principal = useRef<HTMLElement>(null);

  const atualizarQuadro = useCallback(async () => {
    const q = await obterQuadro();
    if (q) setQuadro(q);
    setFalhou(!q);
  }, []);

  // Depende do ID, não do objeto `user`: ele muda a cada volta para a aba, e recarregar
  // tudo apagaria o que a pessoa está preenchendo.
  useEffect(() => {
    if (!isOpen || !usuarioId) return;
    let ativo = true;
    void (async () => {
      setCarregando(true);
      const [a, lista, cadastro] = await Promise.all([
        obterAcesso(),
        listarUpjs(),
        supabase.from('users').select('nome').eq('id', usuarioId).maybeSingle(),
      ]);
      if (!ativo) return;
      setAcesso(a);
      setUpjs(lista);
      setNomeCadastro((cadastro.data as { nome?: string } | null)?.nome?.trim() || null);
      if (a?.papel) {
        registrarAcesso();
        await atualizarQuadro();
      } else setFalhou(!a);
      if (ativo) setCarregando(false);
    })();
    return () => {
      ativo = false;
    };
  }, [isOpen, usuarioId, atualizarQuadro]);

  const papel = acesso?.papel ?? null;
  useEffect(() => {
    if (!isOpen || !papel) return;
    const seVisivel = () => document.visibilityState === 'visible' && void atualizarQuadro();
    const id = window.setInterval(seVisivel, INTERVALO_QUADRO_MS);
    document.addEventListener('visibilitychange', seVisivel);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', seVisivel);
    };
  }, [isOpen, papel, atualizarQuadro]);

  useEffect(() => {
    if (isOpen) salvarPrazosSessao({ reabrir: true, tela, upjId });
  }, [isOpen, tela, upjId]);

  const fechar = useCallback(() => {
    salvarPrazosSessao(null);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const aoTeclar = (e: KeyboardEvent) => {
      // Esc fecha só quando nenhum quadro próprio está aberto.
      if (e.key !== 'Escape' || document.querySelector('.pu2-dialogo-fundo')) return;
      if (menuAberto) setMenuAberto(false);
      else fechar();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [isOpen, fechar, menuAberto]);

  if (!isOpen) return null;

  const telas = telasDoPapel(papel);
  const upjFixa = acesso?.upj_id ? (upjs.find((u) => u.id === acesso.upj_id) ?? null) : null;
  const daUpj = Boolean(acesso?.upj_id);
  const upj = upjFixa ?? upjs.find((u) => u.id === upjId) ?? null;
  // Tela guardada que este perfil não tem, ou sem UPJ escolhida: volta ao início.
  const atual: TelaPrazos = !telas.has(tela) || (tela === 'upj' && !upj) ? 'inicio' : tela;

  const ir = (nova: TelaPrazos) => {
    setTela(nova);
    setMenuAberto(false);
    setRetorno(null);
    setAchado(null);
    principal.current?.scrollTo?.({ top: 0 });
  };
  const inicio = () => ir('inicio');
  const abrirUpj = (id: string, texto: string | null = null) => {
    setUpjId(id);
    ir('upj');
    setAchado(texto);
  };
  const porVara = (vara: number, u: Upj) => abrirUpj(u.id, `${vara}.ª Vara Cível: ${nomeUpj(u)}.`);
  const porProcesso = (processo: string, vara: number | null, u: Upj) => abrirUpj(u.id, `Processo ${processo}: ${vara ? `${vara}.ª Vara Cível, ` : ''}${nomeUpj(u)}.`);

  const metadados = user?.user_metadata as { nome?: string; name?: string } | undefined;
  const nome = nomeCadastro || metadados?.nome?.trim() || metadados?.name?.trim() || user?.email?.split('@')[0] || 'Usuário';
  const primeiroNome = nome.split(/\s+/)[0];

  const botaoInformar = (classe: string, tamanho: number | string) => (
    <button type="button" className={`pu2-botao pu2-botao-primario ${classe}`} onClick={() => ir('informar')}>
      <IconePrazos nome="nova" tamanho={tamanho} />
      Informar Prazo
    </button>
  );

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
    if (acesso && !papel) return <div className="pu2-caixa pu2-caixa-aviso">Seu usuário ainda não tem perfil neste aplicativo. Peça ao Gestor do TJSP Atende para cadastrá-lo.</div>;
    if (!acesso || !quadro) {
      return (
        <div className="pu2-caixa pu2-caixa-erro" role="alert">
          Não foi possível carregar os prazos. Clique em Atualizar, no alto da tela.
        </div>
      );
    }
    switch (atual) {
      case 'upj':
        return upj && <TelaUpj key={upj.id} quadro={quadro} upj={upj} achado={achado} onInformar={telas.has('informar') ? () => ir('informar') : undefined} onVoltar={inicio} />;
      case 'informar':
        return (
          <TelaInformar
            usuarioId={usuarioId ?? ''}
            quadro={quadro}
            upjs={upjs}
            upj={upj}
            fixa={daUpj}
            categorias={acesso.categorias}
            onUpj={setUpjId}
            onVoltar={inicio}
            onEnviado={(mensagem) => {
              void atualizarQuadro();
              ir('upj');
              setRetorno(mensagem);
            }}
          />
        );
      case 'impressao':
        return <TelaImpressao quadro={quadro} upjs={upjs} upjFixa={upjFixa} onVoltar={inicio} />;
      case 'historico':
        return (
          <TelaHistorico
            upjs={upjs}
            upjFixa={upjFixa}
            categorias={papel === 'informante' ? acesso.categorias : CATEGORIAS_E_OBS.map((c) => c.id)}
            podeCorrigir={papel === 'gestor' || papel === 'coordenador'}
            onCorrigido={() => void atualizarQuadro()}
            onVoltar={inicio}
          />
        );
      case 'designacoes':
        return <TelaDesignacoes upjs={upjs} upjFixa={upjFixa} onVoltar={inicio} />;
      case 'log':
        return <LogPrazos onVoltar={inicio} />;
      case 'graficos':
        return (
          <div>
            <TituloTela icone="estatisticas" onVoltar={inicio}>
              Gráficos
            </TituloTela>
            <div className="pu2-bloco">Em breve: a evolução dos prazos ao longo das semanas.</div>
          </div>
        );
      default:
        return (
          <div className="pu2-inicial">
            <div className="pu2-marca">
              <div className="pu2-marca-sup">
                TJSP <span>ATENDE</span>
              </div>
              <div className="pu2-marca-inf">PRAZOS DAS UPJs</div>
            </div>
            <div className="pu2-inicial-centro">
              <img className="pu2-inicial-logo" src={logo} alt="" />
              <h2 className="pu2-saudacao">Olá, {preferencias.apelido ?? primeiroNome}!</h2>
              {telas.has('informar') && botaoInformar('pu2-botao-gigante', '1.1em')}
              {upjFixa ? (
                <div className="pz-minha">
                  <Indicador quadro={quadro} upjId={upjFixa.id} />
                  <button type="button" onClick={() => ir('upj')}>
                    Ver os prazos da {nomeUpj(upjFixa)}
                  </button>
                </div>
              ) : (
                <div className="pz-buscas">
                  <BuscaProcesso upjs={upjs} onAchar={porProcesso} grande />
                  <BuscaVara upjs={upjs} onVara={porVara} grande />
                </div>
              )}
            </div>
          </div>
        );
    }
  })();

  const menu: typeof MENU = [...(daUpj && upjFixa ? ([['upj', `Prazos da ${nomeUpj(upjFixa)}`, 'balanca']] as typeof MENU) : []), ...MENU.filter(([t]) => telas.has(t))];

  return (
    <div className="pu2 prazos fixed inset-0 z-[9999] flex flex-col" data-tema={escuro ? 'escuro' : 'claro'} role="dialog" aria-modal="true" aria-label="Prazos das UPJs">
      <header className="pu2-topo">
        <div className="pu2-topo-titulo">
          <button type="button" className="pu2-topo-menu" onClick={() => setMenuAberto((m) => !m)} aria-expanded={menuAberto} aria-label={menuAberto ? 'Fechar o menu' : 'Abrir o menu'}>
            <IconePrazos nome="menu" tamanho={22} />
          </button>
          <img src={icone} alt="" />
          <span>
            PRAZOS DAS UPJs<span className="pu2-so-largo"> | TJSP ATENDE</span>
          </span>
        </div>
        <div className="pu2-topo-acoes">
          <button
            type="button"
            className="pu2-topo-botao"
            title="Atualizar (como o F5, mantendo esta tela)"
            aria-label="Atualizar"
            onClick={() => {
              salvarPrazosSessao({ reabrir: true, tela: atual, upjId });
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
              <button type="button" className="pu2-perfil-logo" onClick={inicio} title="Voltar à tela inicial" aria-label="Voltar à tela inicial">
                <img className={preferencias.foto ? 'pu2-foto' : undefined} src={preferencias.foto ?? logo} alt="" />
              </button>
              <div className="pu2-perfil-nome">{preferencias.apelido ?? nome}</div>
              <div className="pu2-perfil-papel">{carregando ? ' ' : papel ? `${PAPEL[papel]} · ${upjFixa ? nomeUpj(upjFixa) : 'TJSP Atende'}` : 'Sem perfil no app'}</div>
            </div>
            {telas.has('informar') && botaoInformar('pu2-lateral-nova', 20)}
            {papel && !daUpj && (
              <>
                <div className="pu2-faixa">Pesquisa</div>
                <div className="pu2-divisor">Por processo</div>
                <BuscaProcesso upjs={upjs} onAchar={porProcesso} />
                <div className="pu2-divisor">Por Vara</div>
                <BuscaVara upjs={upjs} onVara={porVara} />
                <div className="pu2-divisor">Por UPJ</div>
                <GradeUpj upjs={upjs} escolhida={atual === 'upj' ? (upj?.id ?? null) : null} onEscolher={(id) => abrirUpj(id)} />
              </>
            )}
            <nav>
              <div className="pu2-faixa">Painel de controle</div>
              <ul className="pz-menu">
                {menu.map(([t, rotulo, ic]) => (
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
          <div className={`pu2-principal-conteudo${atual === 'inicio' && !carregando && papel ? ' pu2-principal-conteudo-inicial' : ''}`}>
            {falhou && quadro && <div className="pu2-caixa pu2-caixa-aviso">Sem conexão com o servidor: os prazos na tela podem não ser os mais recentes.</div>}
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

export default PrazosUpjsModal;
