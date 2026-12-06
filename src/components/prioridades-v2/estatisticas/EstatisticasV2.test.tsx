import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DadosMensais, DadosPeriodo } from '../../../services/prioridadesEstatisticasService';
import type { Upj } from '../../../types/Prioridades';

// Tela Estatísticas com o serviço simulado: números, abas, detalhes e exportação.

const servico = vi.hoisted(() => ({
  carregarPeriodo: vi.fn(),
  carregarMensal: vi.fn(),
  listarAtendimentosMensais: vi.fn(async () => ({ sucesso: true, atendimentos: [] })),
  salvarAtendimentosMes: vi.fn(async () => ({ sucesso: true })),
}));
vi.mock('../../../services/prioridadesEstatisticasService', () => servico);

const xlsx = vi.hoisted(() => ({ planilhas: [] as { nome: string; linhas: unknown[][] }[], arquivo: '' }));
vi.mock('xlsx', () => ({
  utils: {
    book_new: () => ({}),
    aoa_to_sheet: (linhas: unknown[][]) => ({ linhas }),
    book_append_sheet: (_wb: unknown, ws: { linhas: unknown[][] }, nome: string) => xlsx.planilhas.push({ nome, linhas: ws.linhas }),
  },
  writeFile: (_wb: unknown, nome: string) => {
    xlsx.arquivo = nome;
  },
}));

import { EstatisticasV2 } from './EstatisticasV2';

// O jsdom não tem ResizeObserver (usado pelos gráficos).
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const upjs: Upj[] = [
  { id: 'u9', codigo: 'FCC-11-15', nome: 'UPJ 11ª a 15ª', foro: null, ativa: true },
  { id: 'u6', codigo: 'FCC-01-05', nome: 'UPJ 1ª a 5ª', foro: null, ativa: true },
];

function anot(id: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    processo: `40000${id}11120268260100`.slice(0, 20),
    data_anotacao: '2026-11-03T12:00:00Z',
    criador_id: 'a1',
    criador_nome: 'Mônica',
    criador_perfil: 'atendente',
    upj_id: 'u9',
    vara: 13,
    tipo_prioridade: 'prazo',
    categoria: 'mle',
    status: 'upj-resolvida',
    urgentissima: false,
    reiterada: false,
    ...extra,
  };
}
const fato = (anotacao_id: number, tipo: string, extra: Record<string, unknown> = {}) => ({
  anotacao_id,
  tipo,
  detalhe: null,
  quando: '2026-11-04T13:00:00Z',
  horas: null,
  horas_leitura: null,
  ...extra,
});

const periodo: DadosPeriodo = {
  anotacoes: [anot(1), anot(2, { criador_id: 'a2', criador_nome: 'Ricardo', vara: 11 }), anot(3, { upj_id: 'u6', vara: null, urgentissima: true })],
  eventos: [
    fato(1, 'criada'),
    fato(2, 'criada'),
    fato(1, 'aprovada'),
    fato(2, 'aprovada'),
    fato(3, 'devolvida'),
    fato(1, 'encaminhada'),
    fato(2, 'encaminhada'),
    fato(3, 'encaminhada'),
    fato(1, 'resolvida'),
    fato(1, 'conferencia', { detalhe: 'aprovada', horas: 4 }),
    fato(2, 'conferencia', { detalhe: 'aprovada', horas: 10 }),
    fato(1, 'resposta_upj', { detalhe: 'resolvida', horas: 20, horas_leitura: 2 }),
  ],
  atendimentos: [],
  coorte: [
    { anotacao_id: 1, aprovada: true, devolvida: false, reprovada: false },
    { anotacao_id: 2, aprovada: true, devolvida: true, reprovada: false },
  ],
} as unknown as DadosPeriodo;

const mensal: DadosMensais = {
  linhas: [
    { mes: '2026-10-01', upj_id: 'u9', tipo: 'resolvida', n: 10, soma_horas: null, n_horas: 0, soma_leitura: null, n_leitura: 0 },
    { mes: '2026-11-01', upj_id: 'u9', tipo: 'resolvida', n: 14, soma_horas: null, n_horas: 0, soma_leitura: null, n_leitura: 0 },
  ],
  atendimentos: [],
};

// Renderizar os gráficos no jsdom é lento quando a suíte inteira roda junto.
describe('EstatisticasV2', { timeout: 20000 }, () => {
  beforeEach(() => {
    servico.carregarPeriodo.mockResolvedValue({ sucesso: true, dados: periodo });
    servico.carregarMensal.mockResolvedValue({ sucesso: true, dados: mensal });
    xlsx.planilhas = [];
  });

  const montar = () => render(<EstatisticasV2 upjs={upjs} rotuloTipo={(c) => (c === 'prazo' ? 'Prazo excedido' : c)} onVoltar={() => {}} />);

  it('abre nas UPJs por período, com os números e o ranking por UPJ e por Vara', async () => {
    montar();
    await waitFor(() => expect(screen.getByText('Encaminhadas')).toBeTruthy());
    expect(servico.carregarPeriodo).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText('33,3% das encaminhadas')).toHaveLength(2); // 1 resolvida e 1 urgentíssima de 3

    // Clique no número da UPJ IX abre o detalhe por Vara, com as 5 Varas.
    fireEvent.click(screen.getAllByTitle('Ver encaminhadas por Vara')[0]);
    expect(screen.getByText(/Encaminhadas · UPJ IX/)).toBeTruthy();
    expect(screen.getAllByText('12.ª Vara Cível').length).toBeGreaterThan(0);
  });

  it('TJSP Atende: por atendente, por tipo e percentual com os atendimentos digitados', async () => {
    montar();
    await waitFor(() => expect(screen.getByText('Encaminhadas')).toBeTruthy());
    fireEvent.click(screen.getAllByRole('tab', { name: 'Por período' })[0]);

    fireEvent.click(screen.getAllByRole('button', { name: 'Por atendente' })[2]); // Aprovadas
    expect(screen.getByText(/aprovadas na conferência · por atendente/i)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Por tipo' })[2]);
    expect(screen.getAllByText('Prazo excedido').length).toBeGreaterThan(0);

    // Ordem dos botões pedida pela Dra. Paula.
    const cartaoAprovadas = screen.getAllByRole('button', { name: 'Por tipo' })[2].parentElement!;
    expect([...cartaoAprovadas.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
      'Listar todas',
      'Por atendente',
      'Por atendente (%)',
      'Por categoria',
      'Por tipo',
    ]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Por categoria' })[2]);
    expect(screen.getAllByText('MLE').length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Por atendente (%)' })[2]);
    expect(screen.getByText('Ainda em conferência')).toBeTruthy();
    expect(screen.getAllByText('100,0%').length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText('Atendimentos resolvidos no período'), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Calcular' }));
    expect(screen.getAllByText('1,0%').length).toBe(2); // 2 criadas e 2 aprovadas em 200 atendimentos
  });

  it('exporta o Excel com as planilhas do período', async () => {
    montar();
    await waitFor(() => expect(screen.getByText('Encaminhadas')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Excel' }));
    expect(xlsx.planilhas.map((p) => p.nome)).toEqual([
      'Resumo',
      'Por atendente',
      'Por atendente (%)',
      'Por categoria',
      'Por tipo',
      'Por UPJ',
      'Por Vara',
      'Tempo por UPJ',
      'Dados',
    ]);
    expect(xlsx.arquivo).toMatch(/^estatisticas-prioridades_\d{4}-\d{2}-\d{2}_a_\d{4}-\d{2}-\d{2}\.xlsx$/);
    const resumo = xlsx.planilhas[0].linhas;
    expect(resumo).toContainEqual(['Anotações encaminhadas', 3]);
    expect(resumo).toContainEqual(['Tempo médio de conferência (h)', 7]);
    expect(xlsx.planilhas[8].linhas).toHaveLength(1 + periodo.eventos.length);
    // Por atendente (%): Mônica criou 1 (aprovada); Ricardo criou 1 (devolvida e depois aprovada).
    expect(xlsx.planilhas[2].linhas.slice(1)).toEqual([
      ['Mônica', 'Atendente', 1, 100, 0, 0, 0],
      ['Ricardo', 'Atendente', 1, 100, 100, 0, 0],
    ]);
    expect(xlsx.planilhas[3].linhas[1]).toEqual(['MLE', 2, 1, 2, 0, 3, 1, 0, 0]); // as 3 anotações são de MLE
  });

  it('aba mensal carrega o intervalo de meses e mostra a tabela por mês', async () => {
    montar();
    await waitFor(() => expect(screen.getByText('Encaminhadas')).toBeTruthy());
    fireEvent.click(screen.getAllByRole('tab', { name: 'Mensal' })[1]);
    await waitFor(() => expect(servico.carregarMensal).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('Resolvidas', { selector: 'td' })).toBeTruthy());
    expect(screen.getByRole('option', { name: /UPJ IX/ })).toBeTruthy();
  });

  it('mostra o erro do servidor (ex.: quem não é Gestor)', async () => {
    servico.carregarPeriodo.mockResolvedValueOnce({ sucesso: false, erro: 'As estatísticas são exclusivas do Gestor.' });
    montar();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/exclusivas do Gestor/));
  });
});
