// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PontoSemana } from '../../services/prazosUpjsService';
import type { Upj } from '../../types/Prioridades';
import { abasExcel } from './graficosSaida';
import { indexar } from './prazosSeries';
import { TelaGraficos } from './TelaGraficos';

const listarSemanas = vi.hoisted(() => vi.fn());
vi.mock('../../services/prazosUpjsService', () => ({ listarSemanas }));
vi.mock('../../services/prioridadesV2Service', () => ({ localizarProcesso: vi.fn() }));
vi.mock('../../services/supabaseClient', () => ({ supabase: {} }));

const upjs = ['FCC-01-05', 'FCC-06-10', 'FCC-11-15', 'FCC-16-20'].map((codigo) => ({ id: codigo, codigo, nome: codigo, ativa: true }) as unknown as Upj);
const semanas = ['2027-01-01', '2027-01-08', '2027-01-15', '2027-01-22'];
const pontos: PontoSemana[] = upjs.flatMap((u, n) =>
  semanas.map((semana, k): PontoSemana => ({ upj_id: u.id, item: 'cumprimento', semana, dia: semana, dias: 10 + n + 2 * k, prazo: { f: 'data', data: '2026-12-01' } })),
);
pontos.push({ upj_id: upjs[0].id, item: 'sis-an', semana: semanas[3], dia: semanas[3], dias: null, prazo: { f: 'outros', txt: 'Feito pelo Gabinete' } });
const abrir = async (fixa: Upj | null = null) => {
  render(<TelaGraficos upjs={upjs} upjFixa={fixa} onVoltar={() => undefined} />);
  await screen.findByText('Resumo das tendências');
};
const graficos = () => screen.getAllByRole('group', { name: /^Gráfico:/ });
const linhas = () => graficos().flatMap((g) => [...g.querySelectorAll('[data-linha]')].map((l) => l.getAttribute('data-linha')));

beforeEach(() => void listarSemanas.mockResolvedValue({ hoje: '2027-01-18', pontos }));
afterEach(cleanup);

describe('Gestor', () => {
  it('vê um gráfico por UPJ, amplia e consulta a tabela', async () => {
    await abrir();
    expect(graficos()).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'Ampliar a UPJ IX' }));
    expect(graficos()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Ver em tabela' }));
    const tabela = screen.getByRole('region', { name: 'Dias de espera por semana' });
    expect(within(tabela).getAllByRole('row')[1].textContent).toMatch(/^22\/01\/202718/);
  });
  it('compara até três UPJs, e tirar uma não muda a cor das outras', async () => {
    await abrir();
    fireEvent.click(screen.getByRole('tab', { name: 'Comparar UPJs' }));
    const chips = within(screen.getByRole('group', { name: 'UPJs em destaque' }));
    const cor = (nome: RegExp) => chips.getByRole('button', { name: nome }).querySelector('i')?.getAttribute('style');
    fireEvent.click(chips.getByRole('button', { name: /UPJ IX/ }));
    expect((chips.getByRole('button', { name: /UPJ V1/ }) as HTMLButtonElement).disabled).toBe(true);
    const antes = cor(/UPJ IX/);
    fireEvent.click(chips.getByRole('button', { name: /UPJ VI1/ }));
    expect(cor(/UPJ IX/)).toBe(antes);
    fireEvent.click(screen.getByLabelText('Só as destacadas'));
    expect(linhas().sort()).toEqual(['FCC-06-10', 'FCC-11-15']);
  });
  it('filtra prazos e mostra a nota de quem não tem linha', async () => {
    await abrir();
    expect(screen.getByText(/Sisbajud – análise: Feito pelo Gabinete/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Só o Cumprimento Geral' }));
    expect(screen.queryByText(/Sisbajud – análise: Feito pelo Gabinete/)).toBeNull();
    fireEvent.click(within(screen.getByRole('group', { name: 'Prazos exibidos' })).getByRole('button', { name: 'Cumprimento Geral' }));
    expect(screen.getByText(/Escolha pelo menos um prazo/)).toBeTruthy();
  });
  it('percorre as semanas pelo teclado', async () => {
    await abrir();
    fireEvent.keyDown(graficos()[0], { key: 'ArrowLeft' });
    fireEvent.keyDown(graficos()[0], { key: 'ArrowLeft' });
    expect(screen.getByRole('status').textContent).toContain('Semana até 15/01/2027Cumprimento Geral14 dias');
  });
});

describe('Coordenador', () => {
  it('vê só a própria UPJ, sem comparação', async () => {
    await abrir(upjs[3]);
    expect(graficos()).toHaveLength(1);
    expect(screen.queryByRole('tab')).toBeNull();
    expect(document.body.textContent).not.toMatch(/UPJ (VI|VIII|IX)\b/);
  });
});

describe('começo e falhas', () => {
  it('avisa quando ainda não há prazos ou o servidor falhou', async () => {
    listarSemanas.mockResolvedValueOnce({ hoje: '2027-01-18', pontos: [] }).mockResolvedValueOnce(null);
    render(<TelaGraficos upjs={upjs} upjFixa={null} onVoltar={() => undefined} />);
    expect(await screen.findByText(/Ainda não há prazos informados/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Excel' }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    render(<TelaGraficos upjs={upjs} upjFixa={null} onVoltar={() => undefined} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível carregar');
  });
  it('com poucas semanas, explica a falta de tendência e de projeção', async () => {
    listarSemanas.mockResolvedValueOnce({ hoje: '2027-01-18', pontos: pontos.filter((p) => p.semana >= '2027-01-15') });
    await abrir();
    expect(screen.getByText(/a partir da 3.ª semana/)).toBeTruthy();
    expect(screen.getByText(/Ainda não há dados suficientes/)).toBeTruthy();
  });
});

it('a planilha traz o resumo e um informe por linha', () => {
  const [[, resumo], [, semanal]] = abasExcel({ indice: indexar(pontos), upjs, semanas, hoje: '2027-01-18', tipo: 'reta' });
  expect(resumo[6]).toEqual(['UPJ VI', 'Cumprimento Geral', 16, '22/01/2027', 2, 4]);
  expect(resumo[7]).toEqual(['UPJ VI', 'Sisbajud – análise', 'Feito pelo Gabinete', '22/01/2027', '', 0]);
  expect(semanal).toHaveLength(1 + pontos.length);
});
