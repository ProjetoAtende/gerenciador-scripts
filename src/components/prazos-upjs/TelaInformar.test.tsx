// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuadroPrazos } from '../../services/prazosUpjsService';
import type { Upj } from '../../types/Prioridades';
import type { CategoriaPrazo } from './prazosRegras';
import { TelaInformar } from './TelaInformar';

const informar = vi.hoisted(() => vi.fn());
vi.mock('../../services/prazosUpjsService', () => ({ informarPrazos: informar }));
vi.mock('../../services/prioridadesV2Service', () => ({ localizarProcesso: vi.fn() }));
vi.mock('../../services/supabaseClient', () => ({ supabase: {} }));

const upj = (id: string, codigo: string) => ({ id, codigo, nome: codigo, foro: null, ativa: true }) as unknown as Upj;
const V = upj('u5', 'FCC-16-20');
const VI = upj('u6', 'FCC-01-05');
const quadro: QuadroPrazos = {
  hoje: '2027-01-18',
  prazos: [{ id: 1, upj_id: 'u5', item: 'decurso', prazo: { f: 'data', data: '2026-12-10' }, linhas: null, data_ref: '2026-12-10', dia: '2027-01-11' }],
  observacoes: [{ upj_id: 'u5', categoria: 'decurso', texto: 'Nota antiga', dia: '2027-01-11' }],
};
const montar = (categorias: CategoriaPrazo[] = ['decurso'], escolhida: Upj | null = V, fixa = true) => {
  const enviado = vi.fn();
  render(<TelaInformar usuarioId="eu" quadro={quadro} upjs={[VI, V]} upj={escolhida} fixa={fixa} categorias={categorias} onUpj={vi.fn()} onEnviado={enviado} onVoltar={vi.fn()} />);
  return enviado;
};
const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome }) as HTMLButtonElement;

beforeEach(() => {
  sessionStorage.clear();
  informar.mockReset().mockResolvedValue({ sucesso: true });
});
afterEach(cleanup);

describe('Informar Prazo', () => {
  it('envia só o que mudou, depois da conferência', async () => {
    const enviado = montar();
    expect(botao('Conferir e enviar').disabled).toBe(true);
    fireEvent.click(botao('Mês'));
    fireEvent.change(screen.getByLabelText(/^Mês:/), { target: { value: '2026-11' } });
    expect(screen.getByText('01/11/2026')).toBeTruthy();
    fireEvent.click(botao('Conferir e enviar'));
    const dialogo = within(screen.getByRole('dialog'));
    expect(dialogo.getByText('10/12/2026')).toBeTruthy();
    expect(dialogo.getByText(/Mais antigo que o anterior/)).toBeTruthy();
    expect(informar).not.toHaveBeenCalled();
    fireEvent.click(dialogo.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(enviado).toHaveBeenCalledWith('1 prazo atualizado na UPJ V.'));
    expect(informar).toHaveBeenCalledWith('u5', [{ item: 'decurso', prazo: { f: 'mes', mes: '2026-11' } }], {});
    expect(sessionStorage.length).toBe(0);
  });

  it('data futura e linha incompleta travam o envio', () => {
    montar();
    fireEvent.click(botao('Quinzena'));
    fireEvent.click(botao('2.ª'));
    fireEvent.click(botao('Mês'));
    fireEvent.click(botao('Data'));
    fireEvent.change(screen.getByLabelText(/^Data:/), { target: { value: '2027-01-19' } });
    expect(screen.getByRole('alert').textContent).toContain('posterior a 18/01/2027');
    expect(botao('Conferir e enviar').disabled).toBe(true);
    fireEvent.click(botao('Detalhar'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Em Dia' })[0]);
    expect(botao('Conferir e enviar').disabled).toBe(true);
    fireEvent.click(screen.getAllByRole('button', { name: 'Em Dia' })[1]);
    expect(botao('Conferir e enviar').disabled).toBe(false);
  });

  it('trocar para fevereiro desfaz a 5.ª semana', () => {
    const f = { ...quadro, hoje: '2027-03-31' };
    render(<TelaInformar usuarioId="eu" quadro={f} upjs={[V]} upj={V} fixa categorias={['decurso']} onUpj={vi.fn()} onEnviado={vi.fn()} onVoltar={vi.fn()} />);
    fireEvent.click(botao('Semana'));
    fireEvent.click(botao('5.ª'));
    expect(botao('Conferir e enviar').disabled).toBe(false);
    fireEvent.change(screen.getByLabelText(/^Mês:/), { target: { value: '2027-02' } });
    expect(screen.queryByRole('button', { name: '5.ª' })).toBeNull();
    expect(botao('Conferir e enviar').disabled).toBe(true);
  });

  it('recupera o preenchimento depois de recarregar, só na mesma UPJ e para a mesma pessoa', () => {
    montar();
    fireEvent.click(botao('Em Dia'));
    cleanup();
    montar(['decurso'], VI, false);
    expect(screen.queryByText(/Recuperamos/)).toBeNull();
    cleanup();
    montar();
    expect(screen.getByText(/Recuperamos/)).toBeTruthy();
    expect(botao('Em Dia').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(botao('Limpar tudo'));
    expect(botao('Em Dia').getAttribute('aria-pressed')).toBe('false');
    expect(sessionStorage.length).toBe(0);
  });

  it('falha do servidor mantém tudo preenchido', async () => {
    informar.mockResolvedValue({ sucesso: false, erro: 'Sem conexão.' });
    const enviado = montar();
    fireEvent.change(screen.getByLabelText('Observação: Decurso de Prazo'), { target: { value: '' } });
    fireEvent.click(botao('Conferir e enviar'));
    fireEvent.click(botao('Enviar'));
    expect((await screen.findByRole('alert')).textContent).toBe('Sem conexão.');
    expect(informar).toHaveBeenCalledWith('u5', [], { decurso: '' });
    expect(enviado).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(1);
  });

  it('o Informante só vê as categorias dele', () => {
    montar(['mle']);
    expect(screen.queryByText('Data mais antiga do Decurso de Prazo')).toBeNull();
    expect(screen.queryByLabelText('Observações Gerais')).toBeNull();
    expect(screen.getByText('0 de 2 prazos preenchidos')).toBeTruthy();
  });
});
