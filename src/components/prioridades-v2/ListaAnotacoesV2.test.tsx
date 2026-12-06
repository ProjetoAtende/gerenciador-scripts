import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnotacaoPrioridade } from '../../types/Prioridades';

// Pacote C (06/12/2026): a lista vem do servidor. O título mostra o total do
// servidor (igual ao painel), as arquivadas vêm de 100 em 100 e a busca vai ao servidor.

const servicos = vi.hoisted(() => ({ listarListaV2: vi.fn() }));
vi.mock('../../services/prioridadesV2Service', () => servicos);

import { ListaServidorV2 } from './ListaAnotacoesV2';

function anotacao(id: number): AnotacaoPrioridade {
  return {
    id,
    status: 'upj-resolvida',
    processo: '40000011120268260100',
    data_anotacao: '2026-12-04T15:00:00Z',
    tipo_prioridade: 'outros',
    descricao_prioridade: `Anotação ${id}`,
    reiterada: false,
    urgentissimo: false,
    urgentissimo_auto: false,
    categoria: 'mle',
    upj_id: null,
    vara: 13,
  } as unknown as AnotacaoPrioridade;
}

function pagina(inicio: number, n: number) {
  return Array.from({ length: n }, (_, i) => anotacao(inicio + i));
}

const props = {
  titulo: 'Aprovadas',
  icone: 'aprovadas' as const,
  perfilEfetivo: 'gestor' as const,
  somenteVinculadas: false,
  upjs: [],
  rotuloTipo: (c: string) => c,
  tipos: new Map<string, string>(),
  onAbrir: () => {},
  versao: 0,
};

describe('ListaServidorV2', () => {
  beforeEach(() => {
    servicos.listarListaV2.mockReset();
  });

  it('mostra no título o total do servidor e carrega a página seguinte', async () => {
    servicos.listarListaV2
      // Poucos cartões por página, só para o teste ser rápido; o pedido é de 100.
      .mockResolvedValueOnce({ sucesso: true, total: 482, itens: pagina(1, 3) })
      .mockResolvedValueOnce({ sucesso: true, total: 482, itens: pagina(4, 3) });

    render(<ListaServidorV2 {...props} chave="aprovadas" />);

    await waitFor(() => expect(screen.getByText('482')).toBeTruthy());
    expect(screen.getByText('Mostrando 3 de 482')).toBeTruthy();
    expect(servicos.listarListaV2).toHaveBeenLastCalledWith(
      expect.objectContaining({ chave: 'aprovadas', perfilEfetivo: 'gestor', limite: 100, offset: 0 })
    );

    fireEvent.click(screen.getByRole('button', { name: 'Carregar mais' }));
    await waitFor(() => expect(screen.getByText('Mostrando 6 de 482')).toBeTruthy());
    expect(servicos.listarListaV2).toHaveBeenLastCalledWith(expect.objectContaining({ limite: 100, offset: 3 }));
  });

  it('lista em andamento vem inteira (até 500) e sem botão quando cabe tudo', async () => {
    servicos.listarListaV2.mockResolvedValueOnce({ sucesso: true, total: 2, itens: pagina(1, 2) });

    render(<ListaServidorV2 {...props} titulo="Ag. Conferência" icone="ag-conferencia" chave="ag-conferencia" />);

    await waitFor(() => expect(screen.getByText('2')).toBeTruthy());
    expect(servicos.listarListaV2).toHaveBeenLastCalledWith(expect.objectContaining({ limite: 500, offset: 0 }));
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).toBeNull();
  });

  it('a busca e a categoria vão ao servidor (busca com atraso, uma consulta só)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      servicos.listarListaV2.mockResolvedValue({ sucesso: true, total: 0, itens: [] });
      render(<ListaServidorV2 {...props} chave="resolvidas" />);
      await waitFor(() => expect(servicos.listarListaV2).toHaveBeenCalledTimes(1));

      fireEvent.change(screen.getByLabelText('Filtrar anotações'), { target: { value: 'upj' } });
      fireEvent.change(screen.getByLabelText('Filtrar anotações'), { target: { value: 'upj ix' } });
      await act(async () => {
        vi.advanceTimersByTime(400);
      });
      await waitFor(() =>
        expect(servicos.listarListaV2).toHaveBeenLastCalledWith(expect.objectContaining({ busca: 'upj ix', offset: 0 }))
      );
      expect(servicos.listarListaV2).toHaveBeenCalledTimes(2);

      fireEvent.change(screen.getByLabelText('Filtrar por categoria'), { target: { value: 'mle' } });
      await waitFor(() =>
        expect(servicos.listarListaV2).toHaveBeenLastCalledWith(expect.objectContaining({ busca: 'upj ix', categoria: 'mle' }))
      );
      expect(screen.getByText('Nenhuma anotação encontrada com esse filtro.')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('recarrega do começo quando a versão muda (após uma alteração)', async () => {
    servicos.listarListaV2.mockResolvedValue({ sucesso: true, total: 1, itens: pagina(1, 1) });
    const { rerender } = render(<ListaServidorV2 {...props} chave="novas" />);
    await waitFor(() => expect(servicos.listarListaV2).toHaveBeenCalledTimes(1));

    rerender(<ListaServidorV2 {...props} chave="novas" versao={1} />);
    await waitFor(() => expect(servicos.listarListaV2).toHaveBeenCalledTimes(2));
  });

  it('avisa quando a consulta falha', async () => {
    servicos.listarListaV2.mockResolvedValueOnce({ sucesso: false, total: 0, itens: [], erro: 'x' });
    render(<ListaServidorV2 {...props} chave="novas" />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Não foi possível carregar a lista/));
  });
});
