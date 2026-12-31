// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// v3, Pacote 8: "Abrir no aplicativo" mostra os Contatos por cima do Prioridades.
const contatos = vi.hoisted(() => ({ obterDados: vi.fn(), registrarAcesso: vi.fn(), registrarLog: vi.fn() }));
vi.mock('../../services/contatosMagistradosService', async (original) => ({ ...(await original<object>()), ...contatos }));
vi.mock('../../services/supabaseClient', () => {
  const consulta: Record<string, unknown> = { maybeSingle: async () => ({ data: null, error: null }), single: async () => ({ data: null, error: null }) };
  for (const m of ['select', 'eq', 'order', 'limit']) consulta[m] = () => consulta;
  return { supabase: { from: () => consulta, rpc: async () => ({ data: { sucesso: true }, error: null }) } };
});
vi.mock('../../services/prioridadesService', () => ({ listarTiposPrioridade: async () => [], listarTiposSolicitante: async () => [], listarUpjs: async () => [] }));
vi.mock('../../contexts/SettingsContext', () => ({ useSettings: () => ({ darkMode: false, toggleDarkMode: vi.fn() }) }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'x' } }) }));
vi.mock('../../contexts/PermissoesContext', () => ({ usePermissoes: () => ({ isAdmin: false }) }));
vi.mock('./usePreferenciasApps', () => ({ usePreferenciasApps: () => ({ apelido: null, foto: null }) }));
vi.mock('./usePrioridadesV2', () => {
  const estado = { tela: { tipo: 'nova' }, irPara: vi.fn(), atualizar: vi.fn(), perfilEfetivo: 'atendente', perfil: { usuario_id: 'u1', perfil: 'atendente' }, upjs: [], contadores: {}, voltarInicial: vi.fn(), carregando: false, erro: null, designacoes: [] };
  return { usePrioridadesV2: () => estado };
});
vi.mock('./PainelLateralV2', () => ({ PainelLateralV2: () => null }));
vi.mock('./NovaAnotacaoV2', async () => {
  const { useState } = await import('react');
  return {
    NovaAnotacaoV2: ({ onAbrirContatos }: { onAbrirContatos: (v: number) => void }) => {
      const [texto, setTexto] = useState('');
      return (
        <form>
          <input aria-label="Descrição" value={texto} onChange={(e) => setTexto(e.target.value)} />
          <button type="button" onClick={() => onAbrirContatos(13)}>
            Abrir no aplicativo
          </button>
        </form>
      );
    },
  };
});
vi.setConfig({ testTimeout: 20_000 });
import PrioridadesV2Modal from './PrioridadesV2Modal';

beforeEach(() => {
  sessionStorage.clear();
  contatos.obterDados.mockResolvedValue({
    papel: 'atendente', hoje: '2027-01-18', reportes: [], unidades: {}, textos: null, substituicoes: [],
    alteracoes: [{ id: 1, vara: 13, vaga: 'I', inicio: '2026-01-01', dados: { trat: 'Dra.', nome: 'Alice Fictícia', responde: false, email: 'a@exemplo.jus.br', sala: '1', dias: [], obs: '', campos: [] } }],
  });
});
afterEach(cleanup);

describe('Contatos por cima da Nova Anotação', () => {
  it('abre na Vara; o Esc fecha só os Contatos e nada do que foi digitado se perde', async () => {
    const onClose = vi.fn();
    render(<PrioridadesV2Modal isOpen onClose={onClose} />);
    fireEvent.change(await screen.findByLabelText('Descrição'), { target: { value: 'em andamento' } });
    fireEvent.click(screen.getByText('Abrir no aplicativo'));
    const janela = await screen.findByRole('dialog', { name: 'Contatos de Magistrados' }, { timeout: 10_000 });
    await screen.findByText('Dra. Alice Fictícia');
    expect(janela.closest('form')).toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Contatos de Magistrados' })).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByLabelText('Descrição') as HTMLInputElement).value).toBe('em andamento');
    expect(sessionStorage.getItem('atende.contatos.sessao')).toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
