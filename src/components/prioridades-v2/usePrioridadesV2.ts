/**
 * Estado da v2 de "Prioridades e Urgências".
 *
 * Mesma lógica de `hooks/usePrioridadesModal.ts` (v1), de propósito: a v2 troca
 * a apresentação, não as regras. Diferenças:
 *  - grava a tela aberta numa chave de sessão própria (ver prioridadesV2Sessao);
 *  - busca o nome do usuário para a saudação ("Olá, Mônica!") e o painel lateral;
 *  - Pacote C (06/12/2026): os números do painel vêm do servidor
 *    (prioridades_v2_contadores), pela mesma regra das listas, e são
 *    atualizados a cada minuto enquanto o app está aberto e visível.
 *
 * A v1 continua intacta e é o backup enquanto a v2 estiver em teste.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { listarUpjs, obterMeuPerfil } from '../../services/prioridadesService';
import { contarListasV2, type ContagemListaV2 } from '../../services/prioridadesV2Service';
import { supabase } from '../../services/supabaseClient';
import type { TelaPrioridades, UsePrioridadesModal } from '../../hooks/usePrioridadesModal';
import type { AnotacaoPrioridade, PerfilUsuarioPrioridades, PrioridadeModulo, PrioridadePerfil, Upj } from '../../types/Prioridades';
import { lerPrioridadesV2Sessao, salvarPrioridadesV2Sessao } from './prioridadesV2Sessao';

export interface UsePrioridadesV2 extends UsePrioridadesModal {
  /** Nome completo do cadastro do Gerenciador (ou o e-mail, se não houver). */
  nomeCompleto: string;
  /** Primeiro nome, para a saudação. */
  primeiroNome: string;
}

/** De quanto em quanto tempo os números do painel são atualizados sozinhos. */
export const INTERVALO_CONTADORES_MS = 60_000;

export function usePrioridadesV2(isOpen: boolean): UsePrioridadesV2 {
  const { user } = useAuth();

  const [carregando, setCarregando] = useState(true);
  const [perfil, setPerfil] = useState<PerfilUsuarioPrioridades | null>(null);
  const [perfilEfetivo, setPerfilEfetivo] = useState<PrioridadePerfil | null>(null);
  const [modulo, setModulo] = useState<PrioridadeModulo>('atendente');
  const [upjs, setUpjs] = useState<Upj[]>([]);
  const [contadores, setContadores] = useState<Record<string, ContagemListaV2>>({});
  const [tela, setTela] = useState<TelaPrioridades>(() => lerPrioridadesV2Sessao()?.tela ?? { tipo: 'inicial' });
  const [anotacaoAberta, setAnotacaoAberta] = useState<AnotacaoPrioridade | null>(null);
  const [nomeCadastro, setNomeCadastro] = useState<string | null>(null);

  // Perfil em uso para os contadores (ref: `atualizar` não muda de identidade).
  const contextoRef = useRef<{ perfilEfetivo: PrioridadePerfil | null; somenteVinculadas: boolean }>({
    perfilEfetivo: null,
    somenteVinculadas: false,
  });

  const atualizar = useCallback(async () => {
    const { perfilEfetivo: pe, somenteVinculadas } = contextoRef.current;
    const novos = await contarListasV2(pe, somenteVinculadas);
    if (novos) setContadores(novos);
  }, []);

  // Depende do ID, não do objeto `user`: o Supabase entrega um objeto novo a cada vez
  // que a aba volta a ficar visível (troca de aba ou de programa). Depender do objeto
  // recarregava a tela inteira e apagava o que estava sendo preenchido na Nova Anotação.
  const usuarioId = user?.id ?? null;

  useEffect(() => {
    if (!isOpen || !usuarioId) return;
    let cancelado = false;

    (async () => {
      setCarregando(true);
      try {
        const [resultadoPerfil, listaUpjs, cadastro] = await Promise.all([
          obterMeuPerfil(),
          listarUpjs(),
          supabase.from('users').select('nome').eq('id', usuarioId).maybeSingle(),
        ]);
        if (cancelado) return;

        contextoRef.current = {
          perfilEfetivo: resultadoPerfil.perfil ? resultadoPerfil.perfilEfetivo : null,
          somenteVinculadas: resultadoPerfil.perfil?.ver_somente_vinculadas ?? false,
        };
        if (resultadoPerfil.perfil) {
          setPerfil(resultadoPerfil.perfil);
          setPerfilEfetivo(resultadoPerfil.perfilEfetivo);
          if (resultadoPerfil.modulo) setModulo(resultadoPerfil.modulo);
        } else {
          setPerfil(null);
          setPerfilEfetivo(null);
          setModulo('atendente');
        }
        setUpjs(listaUpjs);
        setNomeCadastro((cadastro.data as { nome?: string } | null)?.nome?.trim() || null);
        await atualizar();
      } finally {
        if (!cancelado) setCarregando(false);
      }
    })();

    return () => {
      cancelado = true;
    };
  }, [isOpen, usuarioId, atualizar]);

  // A preferência "somente vinculadas" pode mudar em Configurações.
  useEffect(() => {
    if (!perfil) return;
    const atual = contextoRef.current;
    const nova = perfil.ver_somente_vinculadas ?? false;
    if (atual.somenteVinculadas !== nova) {
      contextoRef.current = { ...atual, somenteVinculadas: nova };
      void atualizar();
    }
  }, [perfil, atualizar]);

  // Números sempre em dia: a cada minuto e ao voltar para a aba do navegador.
  useEffect(() => {
    if (!isOpen || !usuarioId) return;
    const visivel = () => typeof document === 'undefined' || document.visibilityState === 'visible';
    const id = window.setInterval(() => {
      if (visivel()) void atualizar();
    }, INTERVALO_CONTADORES_MS);
    const aoMudarVisibilidade = () => {
      if (visivel()) void atualizar();
    };
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
    };
  }, [isOpen, usuarioId, atualizar]);

  const irPara = useCallback(
    (nova: TelaPrioridades) => {
      setTela(nova);
      if (isOpen) salvarPrioridadesV2Sessao({ reabrir: true, tela: nova });
    },
    [isOpen]
  );

  useEffect(() => {
    if (!isOpen) return;
    salvarPrioridadesV2Sessao({ reabrir: true, tela });
  }, [isOpen, tela]);

  const voltarInicial = useCallback(() => setTela({ tipo: 'inicial' }), []);

  const trocarModulo = useCallback((m: PrioridadeModulo) => {
    setModulo(m);
    setTela({ tipo: 'inicial' });
  }, []);

  const metadados = user?.user_metadata as { nome?: string; name?: string } | undefined;
  const nomeCompleto =
    nomeCadastro || metadados?.nome?.trim() || metadados?.name?.trim() || user?.email?.split('@')[0] || 'Usuário';
  // "Mônica Atendente (teste)" → "Mônica"
  const primeiroNome = nomeCompleto.split(/\s+/)[0] ?? nomeCompleto;

  return {
    carregando,
    perfil,
    perfilEfetivo,
    modulo,
    setModulo: trocarModulo,
    upjs,
    contadores,
    tela,
    irPara,
    voltarInicial,
    atualizar,
    anotacaoAberta,
    setAnotacaoAberta,
    nomeCompleto,
    primeiroNome,
  };
}
