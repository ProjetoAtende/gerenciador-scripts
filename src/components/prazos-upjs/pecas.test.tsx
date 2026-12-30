// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Upj } from '../../types/Prioridades';
import { BuscaProcesso, BuscaVara } from './pecas';

const localizar = vi.hoisted(() => vi.fn());
vi.mock('../../services/prioridadesV2Service', () => ({ localizarProcesso: localizar }));
vi.mock('../../services/supabaseClient', () => ({ supabase: {} }));

const upjs = ['FCC-01-05', 'FCC-16-20'].map((codigo) => ({ id: codigo, codigo, nome: codigo, ativa: true }) as unknown as Upj);
const resposta = (r: object) => ({ ok: true, resultado: { escopo: { situacao: 'dentro' }, vara: null, upj: null, ...r } });
const pesquisar = (numero: string) => {
  const achar = vi.fn();
  render(<BuscaProcesso upjs={upjs} onAchar={achar} />);
  fireEvent.change(screen.getByLabelText('Número do processo'), { target: { value: numero } });
  fireEvent.click(screen.getByRole('button', { name: 'Pesquisar' }));
  return achar;
};

beforeEach(() => void localizar.mockReset());
afterEach(cleanup);

describe('pesquisa por processo', () => {
  it('completa o número e abre a UPJ sem precisar da consulta demorada', async () => {
    localizar.mockResolvedValue(resposta({ upj: { codigo: 'FCC-16-20' } }));
    const achar = pesquisar('1076547-84.2025');
    await waitFor(() => expect(achar).toHaveBeenCalledWith('1076547-84.2025.8.26.0100', null, upjs[1]));
    expect(localizar).toHaveBeenCalledTimes(1);
  });
  it('se a rápida não souber, tenta a completa', async () => {
    localizar.mockResolvedValueOnce(resposta({ escopo: { situacao: 'indeterminado' } })).mockResolvedValueOnce(resposta({ vara: 3 }));
    const achar = pesquisar('1076547-84.2025');
    await waitFor(() => expect(achar).toHaveBeenCalledWith('1076547-84.2025.8.26.0100', 3, upjs[0]));
    expect(localizar.mock.calls.map((c) => c[1])).toEqual(['rapido', 'completo']);
  });
  it('avisa quando é de fora, quando falta número e quando não acha', async () => {
    localizar.mockResolvedValue(resposta({ escopo: { situacao: 'fora' } }));
    pesquisar('1076547-84.2025');
    expect((await screen.findByRole('alert')).textContent).toContain('não é das UPJs Cíveis');
    cleanup();
    pesquisar('123');
    expect(screen.getByRole('alert').textContent).toContain('Número incompleto');
    cleanup();
    localizar.mockResolvedValue(resposta({ escopo: { situacao: 'indeterminado' } }));
    pesquisar('1076547-84.2025');
    expect((await screen.findByRole('alert')).textContent).toContain('Não encontrei a UPJ');
  });
  it('mudar o número descarta a resposta atrasada', async () => {
    let responder: (v: unknown) => void = () => {};
    localizar.mockReturnValue(new Promise((ok) => (responder = ok)));
    const achar = pesquisar('1076547-84.2025');
    fireEvent.change(screen.getByLabelText('Número do processo'), { target: { value: '9' } });
    responder(resposta({ upj: { codigo: 'FCC-16-20' } }));
    await new Promise((ok) => setTimeout(ok, 0));
    expect(achar).not.toHaveBeenCalled();
  });
});

describe('pesquisa por Vara', () => {
  it('digitar 2 e Enter escolhe a 2.ª, não a 20.ª', () => {
    const escolher = vi.fn();
    render(<BuscaVara upjs={upjs} onVara={escolher} />);
    const campo = screen.getByRole('combobox');
    fireEvent.change(campo, { target: { value: '2' } });
    fireEvent.keyDown(campo, { key: 'Enter' });
    expect(escolher).toHaveBeenCalledWith(2, upjs[0]);
    fireEvent.change(campo, { target: { value: '99' } });
    expect(screen.getByText(/Não há essa Vara/)).toBeTruthy();
  });
});
