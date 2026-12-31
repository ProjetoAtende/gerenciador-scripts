// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { telasDoPapel } from './EscalaAtendentesModal';
import { criarEscala, type DadosEscala } from './escalaRegras';
import { lerRascunho } from './escalaSessao';
import { TelaAtendimentos } from './TelaAtendimentos';
import { TelaDia } from './TelaDia';
import { TelaEquipe } from './TelaEquipe';
import { TelaEventos } from './TelaEventos';
import { TelaGraficos } from './TelaGraficos';
import { TelaLancar } from './TelaLancar';

const banco = vi.hoisted(() => ({
  lancarEvento: vi.fn(), excluirEvento: vi.fn(), salvarAtendimentos: vi.fn(), configurarEscala: vi.fn(), contarPessoa: vi.fn(),
  listarFichas: vi.fn(), salvarFicha: vi.fn(), listarConsultas: vi.fn(), buscarPessoasEscala: vi.fn(), liberarConsulta: vi.fn(), encerrarConsulta: vi.fn(),
}));
vi.mock('../../services/escalaAtendentesService', () => banco);
vi.mock('../../services/prioridadesV2Service', () => ({ localizarProcesso: vi.fn() }));
vi.mock('../../services/supabaseClient', () => ({ supabase: {} }));
vi.setConfig({ testTimeout: 20_000 });

const HOJE = '2027-01-18';
const dados = (papel: 'gestor' | 'consulta'): DadosEscala => ({
  papel, hoje: HOJE, desde: '2026-01-01', minimo: 2, equipe: 'e', equipes: [{ id: 'e', nome: 'Equipe Modelo' }],
  pessoas: [{ id: 1, nome: 'Aline Modelo', naEquipe: true, fora: [] }, { id: 2, nome: 'Bruno Exemplo', naEquipe: true, fora: [] }],
  eventos: [
    { id: 10, pessoa: 1, tipo: 'expediente', ini: '2026-01-05', fim: null, h1: 540, h2: 1020 },
    { id: 11, pessoa: 2, tipo: 'expediente', ini: '2026-01-05', fim: null, h1: 660, h2: 1140 },
    { id: 12, pessoa: 2, tipo: papel === 'gestor' ? 'licenca' : 'ausente', ini: HOJE, fim: '2027-01-20', h1: null, h2: null },
  ],
  semExpediente: {}, atendimentos: { '2027-01-15': [100, 20] },
});
const gestor = criarEscala(dados('gestor'));
const consulta = criarEscala(dados('consulta'));
const nada = () => undefined;
const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome }) as HTMLButtonElement;
const texto = () => document.body.textContent ?? '';

beforeEach(() => {
  sessionStorage.clear();
  Object.values(banco).forEach((f) => f.mockReset().mockResolvedValue({ sucesso: true }));
  banco.listarConsultas.mockResolvedValue([]);
  banco.listarFichas.mockResolvedValue([{ pessoa: 1, matricula: 'M000001', home: [1, 3], origem: 'Unidade Modelo', aniversario: '1990-01-20' }]);
});
afterEach(cleanup);

it('cada perfil tem só as suas telas', () => {
  expect([...telasDoPapel(null)]).toEqual(['dia', 'preferencias', 'creditos']);
  expect([...telasDoPapel('consulta')]).toEqual(['dia', 'preferencias', 'creditos', 'calendario', 'graficos']);
  expect([...telasDoPapel('gestor')]).toEqual(expect.arrayContaining(['lancar', 'eventos', 'equipe', 'atendimentos', 'historico', 'log']));
});

it('escala do dia: o Gestor vê o motivo; a Consulta, não', () => {
  render(<TelaDia escala={gestor} dia={HOJE} onDia={nada} onLancar={nada} />);
  expect(texto()).toContain('Licença Médica até 20/01');
  cleanup();
  render(<TelaDia escala={consulta} dia={HOJE} onDia={nada} />);
  expect(texto()).toContain('Ausente');
  expect(texto()).not.toMatch(/Licença|Férias|Consulta Médica|Falta|Atraso/);
  expect(screen.queryByRole('button', { name: /Lançar/ })).toBeNull();
});

it('gráficos da Consulta não falam das situações', () => {
  render(<TelaGraficos escala={consulta} onVoltar={nada} />);
  fireEvent.click(botao('Ver em tabela'));
  expect(texto()).toContain('Com ausência');
  expect(texto()).not.toMatch(/Licença|Férias|Consulta Médica|Falta|Atraso/);
});

it('clicar em um horário mostra só quem está disponível', () => {
  render(<TelaDia escala={gestor} dia="2027-01-21" onDia={nada} onLancar={nada} />);
  fireEvent.click(botao(/^Das 9h às 9h30/));
  expect(botao('Aline Modelo')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Bruno Exemplo' })).toBeNull();
});

it('lança férias, avisa do mínimo e guarda o rascunho até salvar', async () => {
  const salvo = vi.fn();
  render(<TelaLancar usuarioId="u" escala={gestor} evento={null} inicial={{ pessoa: null, tipo: null, dia: HOJE }} onSalvo={salvo} onVoltar={nada} />);
  fireEvent.click(botao('Salvar'));
  expect(screen.getByRole('alert').textContent).toContain('pelo menos uma pessoa');
  fireEvent.change(screen.getByLabelText('Incluir pessoa'), { target: { value: '1' } });
  fireEvent.click(botao('Férias'));
  fireEvent.change(screen.getByLabelText('Início'), { target: { value: '2027-01-21' } });
  fireEvent.change(screen.getByLabelText('Término'), { target: { value: '2027-01-22' } });
  expect(texto()).toMatch(/em 2 dias, algum horário fica abaixo do mínimo de 2/);
  expect(lerRascunho('u', null)).toMatchObject({ pessoas: [1], tipo: 'ferias' });
  expect(lerRascunho('outra', null)).toBeNull();
  fireEvent.click(botao('Salvar'));
  await waitFor(() => expect(salvo).toHaveBeenCalledWith('Férias de Aline Modelo: 21/01/2027 a 22/01/2027.'));
  expect(banco.lancarEvento).toHaveBeenCalledWith(null, [1], { tipo: 'ferias', ini: '2027-01-21', fim: '2027-01-22', h1: null, h2: null });
  expect(lerRascunho('u', null)).toBeNull();
});

it('recusa do servidor aparece na tela, sem perder o preenchido', async () => {
  banco.lancarEvento.mockResolvedValue({ sucesso: false, erro: 'Recusado.' });
  render(<TelaLancar usuarioId="u" escala={gestor} evento={null} inicial={{ pessoa: 1, tipo: null, dia: HOJE }} onSalvo={nada} onVoltar={nada} />);
  fireEvent.click(botao('Falta'));
  fireEvent.click(botao('Salvar'));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Recusado.'));
  expect(botao('Tirar Aline Modelo')).toBeTruthy();
});

it('exclui só depois de confirmar', async () => {
  const excluido = vi.fn();
  render(<TelaEventos escala={gestor} onNovo={nada} onAlterar={nada} onExcluido={excluido} onVoltar={nada} />);
  fireEvent.click(botao('Excluir Licença Médica de Bruno Exemplo'));
  expect(banco.excluirEvento).not.toHaveBeenCalled();
  fireEvent.click(botao('Excluir'));
  await waitFor(() => expect(excluido).toHaveBeenCalled());
  expect(banco.excluirEvento).toHaveBeenCalledWith(12);
});

it('atendimentos: pede os dois balcões, aceita zero e apaga o dia vazio', async () => {
  render(<TelaAtendimentos escala={gestor} dia={HOJE} onSalvo={nada} onVoltar={nada} />);
  const campo = (n: string) => screen.getByLabelText(n);
  fireEvent.change(campo('Balcão Virtual, 18/01/2027'), { target: { value: '18a0' } });
  fireEvent.click(botao('Salvar (1 dia)'));
  expect(screen.getByRole('alert').textContent).toContain('Preencha os dois balcões em 18/01/2027');
  fireEvent.change(campo('Balcão Presencial, 18/01/2027'), { target: { value: '0' } });
  fireEvent.change(campo('Balcão Virtual, 15/01/2027'), { target: { value: '' } });
  fireEvent.change(campo('Balcão Presencial, 15/01/2027'), { target: { value: '' } });
  fireEvent.click(botao('Salvar (2 dias)'));
  await waitFor(() => expect(banco.salvarAtendimentos).toHaveBeenCalledWith([{ dia: '2027-01-15', v: null, p: null }, { dia: '2027-01-18', v: 180, p: 0 }]));
});

it('tirar da contagem pergunta desde quando', async () => {
  const mudou = vi.fn();
  render(<TelaEquipe escala={gestor} onHorario={nada} onMudou={mudou} onVoltar={nada} />);
  fireEvent.click(screen.getByLabelText('Aline Modelo conta na escala'));
  expect(banco.contarPessoa).not.toHaveBeenCalled();
  fireEvent.click(botao('A partir de hoje'));
  await waitFor(() => expect(mudou).toHaveBeenCalled());
  expect(banco.contarPessoa).toHaveBeenCalledWith(1, false, false);
});

it('dados da pessoa: mostra, valida e salva', async () => {
  render(<TelaEquipe escala={gestor} onHorario={nada} onMudou={nada} onVoltar={nada} />);
  await waitFor(() => expect(texto()).toContain('Matrícula M000001 · Unidade Modelo · Home office: segunda, quarta · Aniversário: 20/01'));
  expect(texto()).toContain('20/01, quarta: Aline Modelo');
  expect(texto()).not.toContain('1990');
  fireEvent.click(botao('Dados de Bruno Exemplo'));
  fireEvent.change(screen.getByLabelText('Aniversário'), { target: { value: '31/02' } });
  const salvar = () => fireEvent.click(screen.getAllByRole('button', { name: 'Salvar' }).slice(-1)[0]);
  salvar();
  expect(screen.getByRole('alert').textContent).toContain('Confira o aniversário');
  fireEvent.change(screen.getByLabelText('Aniversário'), { target: { value: '25/8' } });
  fireEvent.change(screen.getByLabelText('Faz home office?'), { target: { value: 'sim' } });
  salvar();
  expect(screen.getByRole('alert').textContent).toContain('Marque os dias');
  fireEvent.click(screen.getByLabelText('Sexta'));
  fireEvent.click(screen.getByLabelText('Terça'));
  salvar();
  await waitFor(() => expect(banco.salvarFicha).toHaveBeenCalledWith({ pessoa: 2, matricula: null, home: [2, 5], origem: null, aniversario: '08-25' }));
});
