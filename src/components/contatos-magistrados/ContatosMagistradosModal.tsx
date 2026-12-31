/**
 * App "Contatos de Magistrados" (v3, Pacote 7). Uso só do TJSP Atende.
 *
 * Mostra quem atende cada vaga das 45 Varas, com e-mail, sala e dias presenciais. As
 * substituições e as alterações agendadas entram e saem sozinhas, pela data. Usa a moldura
 * do Prioridades e Urgências e as peças do Prazos das UPJs, em azul. O que cada perfil pode
 * fazer é decidido no banco (funções `contatos_*`); aqui só se escondem os botões que ele recusaria.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/800.css';
import '../prioridades-v2/prioridadesV2.css';
import '../prazos-upjs/prazosUpjs.css';
import './contatosMagistrados.css';
import { useAuth } from '../../contexts/AuthContext';
import { useSettings } from '../../contexts/SettingsContext';
import { listarAcessos, obterDados, registrarAcesso, type DadosContatos, type PapelContatos } from '../../services/contatosMagistradosService';
import { listarUpjs } from '../../services/prioridadesService';
import { codigoUpjPorVara } from '../../services/prioridadesUpjFaixa';
import { supabase } from '../../services/supabaseClient';
import type { Upj } from '../../types/Prioridades';
import { IconePrazos, type NomeIconePrazos } from '../prazos-upjs/IconePrazos';
import { CreditosPrazos, LogPrazos } from '../prazos-upjs/outrasTelas';
import { BuscaProcesso, BuscaVara } from '../prazos-upjs/pecas';
import fundoEscuro from '../prioridades-v2/assets/fundo-painel-escuro.png';
import fundo from '../prioridades-v2/assets/fundo-painel.png';
import { PreferenciasV2 } from '../prioridades-v2/PreferenciasV2';
import { usePreferenciasApps } from '../prioridades-v2/usePreferenciasApps';
import icone from './assets/icone-contatos.png';
import logo from './assets/logo-contatos.png';
import { nomeVaga, nomeVara, TEXTOS_ORIGINAIS } from './contatosRegras';
import { lerContatosSessao, salvarContatosSessao, type TelaContatos } from './contatosSessao';
import { TelaAtualizar } from './TelaAtualizar';
import { TelaHistorico } from './TelaHistorico';
import { TelaImpressao } from './TelaImpressao';
import { TelaProgramar } from './TelaProgramar';
import { TelaReportes } from './TelaReportes';
import { TelaConfiguracoes, TelaDesignacoes } from './telasGestor';
import { TelaSubstituicoes } from './TelaSubstituicoes';
import { TelaVara } from './TelaVara';

const PAPEL: Record<PapelContatos, string> = { gestor: 'Gestor(a)', curador: 'Curador(a)', atendente: 'Atendente' };

export function telasDoPapel(papel: PapelContatos | null): Set<TelaContatos> {
  const telas = new Set<TelaContatos>(['inicio', 'preferencias', 'creditos']);
  if (!papel) return telas;
  telas.add('vara').add('impressao');
  if (papel !== 'atendente') telas.add('atualizar').add('programar').add('reportes').add('substituicoes').add('historico');
  if (papel === 'gestor') telas.add('designacoes').add('configuracoes').add('log');
  return telas;
}

const MENU: [TelaContatos, string, NomeIconePrazos][] = [
  ['reportes', 'Erros Reportados', 'reporte'],
  ['substituicoes', 'Substituições', 'calendario'],
  ['impressao', 'Versão para Impressão', 'impressora'],
  ['historico', 'Histórico', 'historico'],
  ['designacoes', 'Designações', 'designacoes'],
  ['configuracoes', 'Configurações', 'configuracoes'],
  ['preferencias', 'Preferências', 'preferencias'],
  ['log', 'Log de Acessos', 'log-acessos'],
  ['creditos', 'Créditos', 'creditos'],
];
const DICA_PROCESSO = 'Digite o número do processo para localizar os contatos da Vara';
/** De quanto em quanto tempo os contatos são atualizados sozinhos, com a aba visível. */
const INTERVALO_MS = 5 * 60_000;

const ContatosMagistradosModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  const { darkMode: escuro, toggleDarkMode } = useSettings();
  const usuarioId = user?.id ?? null;
  const preferencias = usePreferenciasApps(isOpen, usuarioId);

  const [sessao] = useState(lerContatosSessao);
  const [tela, setTela] = useState<TelaContatos>(sessao?.tela ?? 'inicio');
  const [vara, setVara] = useState(sessao?.vara ?? 1);
  const [substituicaoId, setSubstituicaoId] = useState<number | null>(sessao?.substituicaoId ?? null);
  const [reporteId, setReporteId] = useState<number | null>(sessao?.reporteId ?? null);
  const [carregando, setCarregando] = useState(true);
  const [dados, setDados] = useState<DadosContatos | null>(null);
  const [semAcesso, setSemAcesso] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const [upjs, setUpjs] = useState<Upj[]>([]);
  const [nomeCadastro, setNomeCadastro] = useState<string | null>(null);
  const [achado, setAchado] = useState<string | null>(null);
  const [retorno, setRetorno] = useState<string | null>(null);
  const [recolhido, setRecolhido] = useState(false);
  const [menuAberto, setMenuAberto] = useState(false);
  const principal = useRef<HTMLElement>(null);

  const recarregar = useCallback(async () => {
    const r = await obterDados();
    if (r === 'sem-acesso') {
      setDados(null);
      setSemAcesso(true);
    } else if (r) {
      setDados(r);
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
      const [r, lista, cadastro] = await Promise.all([recarregar(), listarUpjs(), supabase.from('users').select('nome').eq('id', usuarioId).maybeSingle()]);
      if (!ativo) return;
      setUpjs(lista);
      setNomeCadastro((cadastro.data as { nome?: string } | null)?.nome?.trim() || null);
      if (r && r !== 'sem-acesso') registrarAcesso();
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
    if (isOpen) salvarContatosSessao({ reabrir: true, tela, vara, substituicaoId, reporteId });
  }, [isOpen, tela, vara, substituicaoId, reporteId]);

  const fechar = useCallback(() => {
    salvarContatosSessao(null);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const aoTeclar = (e: KeyboardEvent) => {
      // Esc fecha só quando nenhum quadro próprio está aberto.
      if (e.key !== 'Escape' || document.querySelector('.pu2-dialogo-fundo')) return;
      // Aberto por cima do Prioridades: este Esc não pode fechar os dois.
      e.preventDefault();
      if (menuAberto) setMenuAberto(false);
      else fechar();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [isOpen, fechar, menuAberto]);

  if (!isOpen) return null;

  const telas = telasDoPapel(papel);
  const atual: TelaContatos = telas.has(tela) ? tela : 'inicio';
  const edita = telas.has('atualizar');
  const reportes = dados?.reportes ?? [];
  const abertos = reportes.filter((r) => r.situacao === 'aberto');
  // Já analisado por outra pessoa: a atualização segue, sem o reporte.
  const reporteAtual = abertos.some((r) => r.id === reporteId && r.vara === vara) ? reporteId : null;

  const ir = (nova: TelaContatos) => {
    setTela(nova);
    setMenuAberto(false);
    setRetorno(null);
    setAchado(null);
    setSubstituicaoId(null);
    setReporteId(null);
    principal.current?.scrollTo?.({ top: 0 });
  };
  const inicio = () => ir('inicio');
  const abrirVara = (n: number, texto: string | null = null) => {
    setVara(n);
    ir('vara');
    setAchado(texto);
  };
  const porProcesso = (processo: string, n: number | null) => {
    if (n) abrirVara(n, `Processo ${processo}: ${nomeVara(n)}.`);
  };
  /** Recarrega e abre a Vara com a mensagem. */
  const salvo = (n: number, mensagem: string) => {
    void recarregar();
    abrirVara(n);
    setRetorno(mensagem);
  };

  const metadados = user?.user_metadata as { nome?: string; name?: string } | undefined;
  const nome = nomeCadastro || metadados?.nome?.trim() || metadados?.name?.trim() || user?.email?.split('@')[0] || 'Usuário';
  const primeiroNome = nome.split(/\s+/)[0];

  const botaoAtualizar = (classe: string, tamanho: number | string) => (
    <button type="button" className={`pu2-botao pu2-botao-primario ${classe}`} onClick={() => ir('atualizar')}>
      <IconePrazos nome="nova" tamanho={tamanho} />
      Atualizar Contato
    </button>
  );

  const conteudo = (() => {
    if (carregando) return <p className="pu2-carregando">Carregando…</p>;
    if (atual === 'creditos') return <CreditosPrazos criadoPor="Celso Luis de Araújo Guimarães Filho e Silvio José Machado Araújo" onVoltar={inicio} />;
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
    if (semAcesso) return <div className="pu2-caixa pu2-caixa-aviso">Este aplicativo é de uso do TJSP Atende. Se você é da equipe, peça ao Gestor para liberar o acesso.</div>;
    if (!dados) {
      return (
        <div className="pu2-caixa pu2-caixa-erro" role="alert">
          Não foi possível carregar os contatos. Clique em Atualizar, no alto da tela.
        </div>
      );
    }
    const { hoje } = dados;
    const textos = dados.textos ?? TEXTOS_ORIGINAIS;
    switch (atual) {
      case 'vara':
        return (
          <TelaVara
            key={vara}
            cadastro={dados}
            vara={vara}
            hoje={hoje}
            upj={upjs.find((u) => u.codigo === codigoUpjPorVara(vara)) ?? null}
            unidades={dados.unidades}
            reportes={reportes}
            achado={achado}
            onEditar={edita ? () => ir('atualizar') : undefined}
            onSubstituir={edita ? () => ir('programar') : undefined}
            onReportado={() => {
              void recarregar();
              setRetorno('Recebemos o seu reporte. O Gestor ou Curador vai conferir.');
              principal.current?.scrollTo?.({ top: 0 });
            }}
            onVara={(n) => abrirVara(n)}
            onVoltar={inicio}
          />
        );
      case 'atualizar':
        return (
          <TelaAtualizar
            usuarioId={usuarioId ?? ''}
            cadastro={dados}
            vara={vara}
            hoje={hoje}
            reporteId={reporteAtual}
            onVara={setVara}
            onSubstituir={() => ir('programar')}
            onSalvo={(mensagem) => salvo(vara, mensagem)}
            onRecarregar={() => {
              void recarregar();
              setRetorno('Agendamento cancelado.');
            }}
            onVoltar={() => (reporteAtual ? ir('reportes') : abrirVara(vara))}
          />
        );
      case 'programar': {
        const atualSubst = dados.substituicoes.find((s) => s.id === substituicaoId) ?? null;
        return <TelaProgramar key={atualSubst?.id ?? 'nova'} usuarioId={usuarioId ?? ''} cadastro={dados} atual={atualSubst} vara={vara} hoje={hoje} onSalvo={salvo} onVoltar={() => ir('substituicoes')} />;
      }
      case 'substituicoes':
        return (
          <TelaSubstituicoes
            cadastro={dados}
            hoje={hoje}
            onNova={() => ir('programar')}
            onAlterar={(s) => {
              ir('programar');
              setSubstituicaoId(s.id);
            }}
            onEncerrada={(mensagem) => {
              void recarregar();
              setRetorno(mensagem);
            }}
            onVara={(n) => abrirVara(n)}
            onVoltar={inicio}
          />
        );
      case 'reportes':
        return (
          <TelaReportes
            reportes={reportes}
            onCorrigir={(r) => {
              setVara(r.vara);
              ir('atualizar');
              setReporteId(r.id);
            }}
            onFechado={() => {
              void recarregar();
              setRetorno('Reporte analisado.');
            }}
            onVara={(n) => abrirVara(n)}
            onVoltar={inicio}
          />
        );
      case 'historico':
        return <TelaHistorico cadastro={dados} hoje={hoje} vara={vara} onVoltar={inicio} />;
      case 'impressao':
        return <TelaImpressao cadastro={dados} hoje={hoje} textos={textos} unidades={dados.unidades} onVoltar={inicio} />;
      case 'designacoes':
        return <TelaDesignacoes onVoltar={inicio} />;
      case 'configuracoes':
        return (
          <TelaConfiguracoes
            key={textos.aviso + textos.fontes}
            textos={textos}
            onSalvo={() => {
              void recarregar();
              setRetorno('Os textos já valem para a próxima impressão.');
            }}
            onVoltar={inicio}
          />
        );
      case 'log':
        return <LogPrazos listar={listarAcessos} onVoltar={inicio} />;
      default:
        return (
          <div className="pu2-inicial">
            <div className="pu2-marca">
              <div className="pu2-marca-sup">
                TJSP <span>ATENDE</span>
              </div>
              <div className="pu2-marca-inf">CONTATOS DE MAGISTRADOS</div>
            </div>
            <div className="pu2-inicial-centro">
              <img className="pu2-inicial-logo" src={logo} alt="" />
              <h2 className="pu2-saudacao">Olá, {preferencias.apelido ?? primeiroNome}!</h2>
              {edita && botaoAtualizar('pu2-botao-gigante', '1.1em')}
              <div className="pz-buscas">
                <BuscaProcesso upjs={upjs} onAchar={porProcesso} dica={DICA_PROCESSO} exigeVara grande />
                <BuscaVara upjs={upjs} onVara={(n) => abrirVara(n)} grande />
              </div>
              {edita && abertos.length > 0 && (
                <section className="ct-ini-rep">
                  <h3>
                    <span>Erros reportados para analisar ({abertos.length})</span>
                    <button type="button" className="pz-botao-leve" onClick={() => ir('reportes')}>
                      Ver todos
                    </button>
                  </h3>
                  {abertos.slice(0, 2).map((r) => (
                    <button type="button" key={r.id} className="ct-ini-item" onClick={() => ir('reportes')}>
                      <b>
                        {nomeVara(r.vara)}, {nomeVaga(r.vaga)}
                      </b>
                      <span>
                        {r.oque.join(', ')}: {r.texto}
                      </span>
                    </button>
                  ))}
                </section>
              )}
            </div>
          </div>
        );
    }
  })();

  return (
    <div className="pu2 prazos contatos fixed inset-0 z-[9999] flex flex-col" data-tema={escuro ? 'escuro' : 'claro'} role="dialog" aria-modal="true" aria-label="Contatos de Magistrados">
      <header className="pu2-topo">
        <div className="pu2-topo-titulo">
          <button type="button" className="pu2-topo-menu" onClick={() => setMenuAberto((m) => !m)} aria-expanded={menuAberto} aria-label={menuAberto ? 'Fechar o menu' : 'Abrir o menu'}>
            <IconePrazos nome="menu" tamanho={22} />
          </button>
          <img src={icone} alt="" />
          <span>
            CONTATOS DE MAGISTRADOS<span className="pu2-so-largo"> | TJSP ATENDE</span>
          </span>
        </div>
        <div className="pu2-topo-acoes">
          <button
            type="button"
            className="pu2-topo-botao"
            title="Atualizar (como o F5, mantendo esta tela)"
            aria-label="Atualizar"
            onClick={() => {
              salvarContatosSessao({ reabrir: true, tela: atual, vara, substituicaoId, reporteId });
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
              <div className="pu2-perfil-papel">{carregando ? ' ' : papel ? `${PAPEL[papel]} · TJSP Atende` : 'Sem perfil no app'}</div>
            </div>
            {edita && botaoAtualizar('pu2-lateral-nova', 20)}
            {papel && (
              <>
                <div className="pu2-faixa">Pesquisa</div>
                <div className="pu2-divisor">Por processo</div>
                <BuscaProcesso upjs={upjs} onAchar={porProcesso} exigeVara />
                <div className="pu2-divisor">Por Vara</div>
                <BuscaVara upjs={upjs} onVara={(n) => abrirVara(n)} />
              </>
            )}
            <nav>
              <div className="pu2-faixa">Painel de controle</div>
              <ul className="pz-menu">
                {MENU.filter(([t]) => telas.has(t)).map(([t, rotulo, ic]) => {
                  const alerta = t === 'reportes' && abertos.length > 0;
                  return (
                    <li key={t}>
                      <button type="button" className={`pu2-item${atual === t ? ' ativo' : ''}${alerta ? ' realce' : ''}`} aria-current={atual === t ? 'page' : undefined} onClick={() => ir(t)}>
                        <IconePrazos nome={ic} tamanho={18} />
                        <span className="pu2-item-rotulo">
                          <span>{rotulo}</span>
                        </span>
                        {alerta && <span className="pu2-contador alerta">{abertos.length}</span>}
                      </button>
                    </li>
                  );
                })}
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
            {falhou && dados && <div className="pu2-caixa pu2-caixa-aviso">Sem conexão com o servidor: os contatos na tela podem não ser os mais recentes.</div>}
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

export default ContatosMagistradosModal;
