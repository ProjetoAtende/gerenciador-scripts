import React from 'react';
import type { TelaPrioridades } from '../../hooks/usePrioridadesModal';
import type { PerfilUsuarioPrioridades, PrioridadePerfil, Upj } from '../../types/Prioridades';
import type { ChaveLista } from '../prioridades/prioridadesListas';
import { Icone } from './Icone';
import type { NomeIcone } from './icones';
import { PERFIL_CURTO, ehPerfilGestao, ehPerfilUpj, upjCurta } from './prioridadesV2Rotulos';
import logo from './assets/logo-prioridades.png';

/** Páginas só da v2 (o tipo de tela da v1 não as conhece). */
export type PaginaExtraV2 = 'creditos' | 'estatisticas' | 'preferencias';

interface Contagem {
  total: number;
  reiteradas: number;
  urgentissimas: number;
}

interface Item {
  chave: string;
  rotulo: string;
  icone: NomeIcone;
  tela: TelaPrioridades;
  /** Pede atenção quando há itens (rótulo e contador em vermelho). */
  alerta?: boolean;
  /** Mostra, ao lado do total, quantas são também urgentíssimas e reiteradas. */
  selos?: boolean;
  /** Item sem contador (telas que não são listas). */
  semContador?: boolean;
  /** Abre uma página própria da v2, que não é uma tela da v1 (Créditos, Estatísticas). */
  acao?: PaginaExtraV2;
}

/** Faixa branca ("ATENDENTES", "UPJs", "PAINEL DE CONTROLE") com divisórias e itens. */
interface Secao {
  faixa?: string;
  grupos: { divisor?: string; itens: Item[] }[];
}

interface Props {
  perfil: PerfilUsuarioPrioridades | null;
  perfilEfetivo: PrioridadePerfil | null;
  /** Apelido escolhido em Preferências ou, sem ele, o nome do cadastro. */
  nome: string;
  /** Foto de perfil; sem ela, o logotipo. */
  foto: string | null;
  upjs: Upj[];
  contadores: Record<string, Contagem>;
  tela: TelaPrioridades;
  irPara: (t: TelaPrioridades) => void;
  podeCriar: boolean;
  temDesignacoes: boolean;
  temConfiguracoes: boolean;
  temLogAcessos: boolean;
  /** Estatísticas: só o Gestor (o servidor também confere). */
  temEstatisticas: boolean;
  recolhido: boolean;
  alternarRecolhido: () => void;
  abrirPagina: (p: PaginaExtraV2) => void;
  paginaAtiva: PaginaExtraV2 | null;
}

const lista = (chave: ChaveLista, rotulo: string, icone: NomeIcone, extra: Partial<Item> = {}): Item => ({
  chave,
  rotulo,
  icone,
  tela: { tipo: 'lista', grupo: chave },
  ...extra,
});

function secoesDoPerfil(
  p: PrioridadePerfil | null,
  props: Pick<Props, 'temDesignacoes' | 'temConfiguracoes' | 'temLogAcessos' | 'temEstatisticas'>
): Secao[] {
  const gestao = ehPerfilGestao(p);
  const upj = ehPerfilUpj(p);

  // Atendente (e quem ainda não tem perfil): só o bloco ATENDENTES, do ponto de vista de quem anota.
  const atendentes: Secao = {
    faixa: 'Atendentes',
    grupos: [
      {
        divisor: 'Em andamento',
        itens: gestao
          ? [lista('ag-conferencia', 'Ag. Conferência', 'ag-conferencia', { alerta: true }), lista('devolvidas', 'Devolvidas', 'devolvidas'), lista('retidas', 'Retidas', 'retidas')]
          : [lista('ag-conferencia', 'Ag. Conferência', 'ag-conferencia'), lista('devolvidas', 'Devolvidas', 'devolvidas', { alerta: true }), lista('retidas', 'Retidas', 'retidas')],
      },
      { divisor: 'Arquivadas', itens: [lista('aprovadas', 'Aprovadas', 'aprovadas'), lista('reprovadas', 'Reprovadas', 'reprovadas')] },
    ],
  };

  const upjs: Secao = {
    faixa: 'UPJs',
    grupos: [
      {
        divisor: 'Especiais',
        itens: [
          lista('urgentissimas', 'Urgentíssimas', 'urgentissimas', { alerta: true }),
          lista('reiteradas', 'Reiteradas', 'reiteradas', { alerta: true }),
        ],
      },
      {
        divisor: 'Em andamento',
        itens: [
          lista('novas', 'Novas', 'novas', { selos: true, alerta: upj }),
          lista('em-analise', 'Em Análise', 'em-analise', { selos: true }),
          lista('retornadas', 'Retornadas', 'retornadas', { alerta: gestao }),
        ],
      },
      { divisor: 'Arquivadas', itens: [lista('resolvidas', 'Resolvidas', 'resolvidas'), lista('rejeitadas', 'Rejeitadas', 'rejeitadas')] },
    ],
  };

  const historico: Item = { chave: 'historico', rotulo: 'Histórico Geral', icone: 'historico', tela: { tipo: 'historico' }, semContador: true };

  const controle: Item[] = [];
  if (props.temEstatisticas) {
    controle.push({ chave: 'estatisticas', rotulo: 'Estatísticas', icone: 'estatisticas', tela: { tipo: 'inicial' }, semContador: true, acao: 'estatisticas' });
  }
  if (props.temDesignacoes) {
    controle.push({ chave: 'designacoes', rotulo: 'Designações', icone: 'designacoes', tela: { tipo: 'designacoes' }, semContador: true });
  }
  if (props.temConfiguracoes) {
    controle.push({ chave: 'configuracoes', rotulo: 'Configurações', icone: 'configuracoes', tela: { tipo: 'configuracoes' }, semContador: true });
  }
  if (props.temLogAcessos) {
    controle.push({ chave: 'log-acessos', rotulo: 'Log de Acessos', icone: 'log-acessos', tela: { tipo: 'log-acessos' }, semContador: true });
  }

  const secoes: Secao[] = [];
  if (upj) {
    secoes.push({ ...upjs, grupos: [...upjs.grupos, { divisor: 'Histórico', itens: [historico] }] });
  } else if (gestao) {
    secoes.push(atendentes, { ...upjs, grupos: [...upjs.grupos, { divisor: 'Histórico', itens: [historico] }] });
  } else {
    secoes.push({ ...atendentes, grupos: [...atendentes.grupos, { divisor: 'Histórico', itens: [historico] }] });
  }
  controle.push({ chave: 'preferencias', rotulo: 'Preferências', icone: 'preferencias', tela: { tipo: 'inicial' }, semContador: true, acao: 'preferencias' });
  controle.push({ chave: 'creditos', rotulo: 'Créditos', icone: 'creditos', tela: { tipo: 'inicial' }, semContador: true, acao: 'creditos' });
  secoes.push({ faixa: 'Painel de Controle', grupos: [{ itens: controle }] });
  return secoes;
}

function estaAtivo(tela: TelaPrioridades, item: Item, paginaAtiva: PaginaExtraV2 | null): boolean {
  if (item.acao || paginaAtiva) return item.acao === paginaAtiva;
  if (item.tela.tipo === 'lista') return tela.tipo === 'lista' && tela.grupo === item.tela.grupo;
  return tela.tipo === item.tela.tipo;
}

export const PainelLateralV2: React.FC<Props> = (props) => {
  const { perfil, perfilEfetivo, nome, foto, upjs, contadores, tela, irPara, podeCriar, recolhido, alternarRecolhido } = props;
  const secoes = secoesDoPerfil(perfilEfetivo, props);

  const minhaUpj = perfil?.upj_id ? upjs.find((u) => u.id === perfil.upj_id) : null;
  const lotacao = ehPerfilUpj(perfilEfetivo) ? upjCurta(minhaUpj) : 'TJSP Atende';
  const papel = perfilEfetivo ? `${PERFIL_CURTO[perfilEfetivo]} · ${lotacao}` : 'Sem perfil no app';
  const porDesignacao = perfil && perfilEfetivo && perfilEfetivo !== perfil.perfil;

  return (
    <aside className={`pu2-lateral${recolhido ? ' recolhido' : ''}`} aria-label="Menu do aplicativo">
      <button
        type="button"
        className="pu2-recolher"
        onClick={alternarRecolhido}
        aria-expanded={!recolhido}
        aria-label={recolhido ? 'Mostrar o menu' : 'Esconder o menu'}
        title={recolhido ? 'Mostrar o menu' : 'Esconder o menu'}
      >
        <Icone nome={recolhido ? 'avancar' : 'voltar'} tamanho={14} />
      </button>

      <div className="pu2-lateral-rolagem">
        <div className="pu2-perfil">
          <button
            type="button"
            className="pu2-perfil-logo"
            onClick={() => irPara({ tipo: 'inicial' })}
            title="Voltar à tela inicial"
            aria-label="Voltar à tela inicial"
          >
            <img className={foto ? 'pu2-foto' : undefined} src={foto ?? logo} alt="" />
          </button>
          <div className="pu2-perfil-nome">{nome}</div>
          <div className="pu2-perfil-papel">{papel}</div>
          {porDesignacao && <div className="pu2-perfil-papel">(por designação)</div>}
        </div>

        {podeCriar && (
          <button type="button" className="pu2-botao pu2-botao-primario pu2-lateral-nova" onClick={() => irPara({ tipo: 'nova' })}>
            <Icone nome="nova" tamanho={20} />
            Nova Anotação
          </button>
        )}

        <nav>
          {secoes.map((secao) => (
            <div key={secao.faixa ?? 'sem-faixa'}>
              {secao.faixa && <div className="pu2-faixa">{secao.faixa}</div>}
              {secao.grupos.map((grupo, i) => (
                <div key={grupo.divisor ?? i}>
                  {grupo.divisor && <div className="pu2-divisor">{grupo.divisor}</div>}
                  <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                    {grupo.itens.map((item) => {
                      const c = contadores[item.chave] ?? { total: 0, reiteradas: 0, urgentissimas: 0 };
                      const temAlerta = Boolean(item.alerta && c.total > 0);
                      const ativo = estaAtivo(tela, item, props.paginaAtiva);
                      return (
                        <li key={item.chave}>
                          <button
                            type="button"
                            className={`pu2-item${ativo ? ' ativo' : ''}${temAlerta ? ' realce' : ''}`}
                            onClick={() => (item.acao ? props.abrirPagina(item.acao) : irPara(item.tela))}
                            aria-current={ativo ? 'page' : undefined}
                          >
                            <Icone nome={item.icone} tamanho={18} />
                            <span className="pu2-item-rotulo">
                              <span>{item.rotulo}</span>
                            </span>
                            {!item.semContador && (
                              <span className="pu2-contadores">
                                {item.selos && c.urgentissimas > 0 && (
                                  <span className="pu2-contador alerta" title={`${c.urgentissimas} também urgentíssima(s)`}>
                                    <Icone nome="urgentissimas" tamanho={12} />
                                    {c.urgentissimas}
                                  </span>
                                )}
                                {item.selos && c.reiteradas > 0 && (
                                  <span className="pu2-contador alerta" title={`${c.reiteradas} também reiterada(s)`}>
                                    <Icone nome="reiteradas" tamanho={11} />
                                    {c.reiteradas}
                                  </span>
                                )}
                                <span className={`pu2-contador${temAlerta ? ' alerta' : ''}`}>{c.total}</span>
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          ))}
        </nav>
      </div>
    </aside>
  );
};
