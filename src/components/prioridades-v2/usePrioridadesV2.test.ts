import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Quando a aba volta a ficar visível, o Supabase reemite o login com um objeto `user`
// NOVO (mesmo ID). A v2 não pode recarregar por isso: a Nova Anotação perdia o que
// estava sendo preenchido.

const auth = vi.hoisted(() => ({ user: { id: 'u1', email: 'a@example.com' } as { id: string; email: string } }));
const servicos = vi.hoisted(() => ({
  obterMeuPerfil: vi.fn(async () => ({ perfil: null, perfilEfetivo: null, modulo: null })),
  listarUpjs: vi.fn(async () => []),
}));
const servicosV2 = vi.hoisted(() => ({
  contarListasV2: vi.fn(async () => ({})),
}));

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }));
vi.mock('../../services/prioridadesService', () => servicos);
vi.mock('../../services/prioridadesV2Service', () => servicosV2);
vi.mock('../../services/supabaseClient', () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { nome: 'Fulana' } }) }) }) }),
  },
}));

import { usePrioridadesV2 } from './usePrioridadesV2';

describe('usePrioridadesV2 — troca de aba', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    auth.user = { id: 'u1', email: 'a@example.com' };
  });

  it('não recarrega quando o Supabase entrega outro objeto do mesmo usuário', async () => {
    const { result, rerender } = renderHook(() => usePrioridadesV2(true));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect(servicos.obterMeuPerfil).toHaveBeenCalledTimes(1);

    act(() => result.current.irPara({ tipo: 'nova' }));
    auth.user = { id: 'u1', email: 'a@example.com' }; // objeto novo, mesmo ID
    rerender();

    expect(result.current.carregando).toBe(false);
    expect(result.current.tela).toEqual({ tipo: 'nova' });
    expect(servicos.obterMeuPerfil).toHaveBeenCalledTimes(1);
  });

  it('recarrega quando é outro usuário', async () => {
    const { result, rerender } = renderHook(() => usePrioridadesV2(true));
    await waitFor(() => expect(result.current.carregando).toBe(false));

    auth.user = { id: 'u2', email: 'b@example.com' };
    rerender();

    await waitFor(() => expect(servicos.obterMeuPerfil).toHaveBeenCalledTimes(2));
  });
});

describe('usePrioridadesV2 — números do painel (Pacote C)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    auth.user = { id: 'u1', email: 'a@example.com' };
  });

  it('pede os números ao servidor com o perfil em uso e a preferência do Gestor', async () => {
    servicos.obterMeuPerfil.mockResolvedValueOnce({
      perfil: { perfil: 'gestor', ver_somente_vinculadas: true },
      perfilEfetivo: 'gestor',
      modulo: 'gestor',
    } as never);
    servicosV2.contarListasV2.mockResolvedValueOnce({ aprovadas: { total: 482, reiteradas: 9, urgentissimas: 3 } } as never);

    const { result } = renderHook(() => usePrioridadesV2(true));
    await waitFor(() => expect(result.current.carregando).toBe(false));

    expect(servicosV2.contarListasV2).toHaveBeenCalledWith('gestor', true);
    expect(result.current.contadores.aprovadas).toEqual({ total: 482, reiteradas: 9, urgentissimas: 3 });
  });

  it('atualiza sozinho a cada minuto e mantém os números se a consulta falhar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      servicosV2.contarListasV2.mockResolvedValueOnce({ novas: { total: 5, reiteradas: 0, urgentissimas: 0 } } as never);
      const { result } = renderHook(() => usePrioridadesV2(true));
      await waitFor(() => expect(result.current.contadores.novas?.total).toBe(5));
      const chamadas = servicosV2.contarListasV2.mock.calls.length;

      servicosV2.contarListasV2.mockResolvedValueOnce(null as never);
      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      expect(servicosV2.contarListasV2.mock.calls.length).toBe(chamadas + 1);
      expect(result.current.contadores.novas?.total).toBe(5);

      servicosV2.contarListasV2.mockResolvedValueOnce({ novas: { total: 6, reiteradas: 0, urgentissimas: 0 } } as never);
      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      await waitFor(() => expect(result.current.contadores.novas?.total).toBe(6));
    } finally {
      vi.useRealTimers();
    }
  });
});
