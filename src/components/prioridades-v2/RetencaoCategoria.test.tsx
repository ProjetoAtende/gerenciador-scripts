import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnotacaoPrioridade } from '../../types/Prioridades';

// v3, Pacote 2: Mudar Categoria (UPJ) e Reter Anotação (Gestor/Conferente).

const servicos = vi.hoisted(() => ({
  categoriasSemAnalistaV2: vi.fn(),
  encerrarRetencaoV2: vi.fn(),
  mudarCategoriaV2: vi.fn(),
  opcoesRetencaoV2: vi.fn(),
}));
vi.mock('../../services/prioridadesV2Service', () => servicos);

import { citarAnotacoes, EncerrarRetencao, MudarCategoria, ReterAnotacao, textoDiasUteis } from './RetencaoCategoria';

const a = { id: 10, status: 'upj-analisada', categoria: 'expedicao' } as unknown as AnotacaoPrioridade;
const prazos = ['2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-26'].map((d) => `${d}T17:20:00+00:00`);

describe('textos', () => {
  it('cita uma ou várias anotações e os dias úteis', () => {
    expect(citarAnotacoes([10])).toBe('a n.º 10');
    expect(citarAnotacoes([10, 12, 15])).toBe('as n.º 10, n.º 12 e n.º 15');
    expect(textoDiasUteis(1)).toBe('1 dia útil');
    expect(textoDiasUteis(5)).toBe('5 dias úteis');
  });
});

describe('MudarCategoria', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    servicos.categoriasSemAnalistaV2.mockResolvedValue(['fisicos']);
    servicos.mudarCategoriaV2.mockResolvedValue({ sucesso: true });
  });

  it('só confirma com outra categoria, avisa quando não há Analista e envia a escolha', async () => {
    const onConcluir = vi.fn();
    render(<MudarCategoria a={a} upj={null} aberto setAberto={() => {}} onConcluir={onConcluir} />);
    await act(async () => {});
    const confirmar = screen.getByText('Confirmar mudança') as HTMLButtonElement;
    expect(confirmar.disabled).toBe(true);

    fireEvent.click(document.querySelector('input[value="fisicos"]')!);
    expect(confirmar.disabled).toBe(false);
    expect(screen.getByRole('status').textContent).toContain('só a Coordenação');

    fireEvent.click(document.querySelector('input[value="mle"]')!);
    expect(screen.queryByRole('status')).toBeNull();

    fireEvent.click(confirmar);
    await waitFor(() => expect(onConcluir).toHaveBeenCalled());
    expect(servicos.mudarCategoriaV2).toHaveBeenCalledWith(10, 'mle');
    expect(onConcluir.mock.calls[0][0]).toContain('voltou a ser Nova');
  });

  it('mostra a recusa do servidor e não conclui', async () => {
    servicos.mudarCategoriaV2.mockResolvedValue({ sucesso: false, erro: 'A anotação não está na fila da UPJ.' });
    const onConcluir = vi.fn();
    render(<MudarCategoria a={a} upj={null} aberto setAberto={() => {}} onConcluir={onConcluir} />);
    await act(async () => {});
    fireEvent.click(document.querySelector('input[value="mle"]')!);
    fireEvent.click(screen.getByText('Confirmar mudança'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('fila da UPJ'));
    expect(onConcluir).not.toHaveBeenCalled();
  });
});

describe('ReterAnotacao', () => {
  const comum = { setAberto: () => {}, enviando: false, erro: null, onReter: () => {} };
  const opcoes = { aguarda: [{ id: 10, status: 'upj-analisada' as const }], prazos, sem_expediente: ['2027-01-25'] };

  it('fica desabilitado sem outra anotação em andamento', () => {
    const { rerender } = render(<ReterAnotacao {...comum} aberto={false} opcoes={{ ...opcoes, aguarda: [] }} />);
    expect((screen.getByText('Reter Anotação') as HTMLButtonElement).disabled).toBe(true);
    rerender(<ReterAnotacao {...comum} aberto={false} opcoes={opcoes} />);
    expect((screen.getByText('Reter Anotação') as HTMLButtonElement).disabled).toBe(false);
  });

  it('começa em 5 dias, mostra a data do servidor e o dia pulado, e envia os dias escolhidos', () => {
    const onReter = vi.fn();
    const { container } = render(<ReterAnotacao {...comum} aberto opcoes={opcoes} onReter={onReter} />);
    expect(container.textContent).toContain('Retida até 26/01/2027 (terça-feira), às 14:20.');
    expect(container.textContent).toContain('não conta: 25/01');
    fireEvent.click(container.querySelector('input[value="2"]')!);
    expect(container.textContent).toContain('Retida até 20/01/2027');
    expect(container.textContent).not.toContain('25/01');
    fireEvent.click(screen.getByText('Confirmar retenção'));
    expect(onReter).toHaveBeenCalledWith(2);
  });
});

describe('EncerrarRetencao', () => {
  it('chama o servidor e conclui', async () => {
    servicos.encerrarRetencaoV2.mockResolvedValue({ sucesso: true });
    const onConcluir = vi.fn();
    render(<EncerrarRetencao a={a} onConcluir={onConcluir} />);
    fireEvent.click(screen.getByText('Encerrar a retenção'));
    await waitFor(() => expect(onConcluir).toHaveBeenCalled());
    expect(servicos.encerrarRetencaoV2).toHaveBeenCalledWith(10);
  });
});
