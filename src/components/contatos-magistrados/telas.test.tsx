// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { telasDoPapel } from './ContatosMagistradosModal';
import { substitutoVazio, type Cadastro, type Titular } from './contatosRegras';
import { TelaAtualizar } from './TelaAtualizar';
import { TelaProgramar } from './TelaProgramar';
import { TelaReportes } from './TelaReportes';
import { TelaVara } from './TelaVara';

const banco = vi.hoisted(() => ({ atualizarContato: vi.fn(), cancelarAlteracao: vi.fn(), salvarSubstituicao: vi.fn(), reportar: vi.fn(), fecharReporte: vi.fn() }));
vi.mock('../../services/contatosMagistradosService', () => banco);
vi.mock('../../services/prioridadesV2Service', () => ({ localizarProcesso: vi.fn() }));
vi.mock('../../services/supabaseClient', () => ({ supabase: {} }));

// Telas com muitos campos: com o computador carregado, 5 s não bastam.
vi.setConfig({ testTimeout: 20_000 });

const HOJE = '2027-01-18';
const T: Titular = { trat: 'Dra.', nome: 'Alice Fictícia', responde: false, email: 'gaba@exemplo.jus.br', sala: '1230', dias: ['SEG'], obs: '', campos: [] };
const cadastro: Cadastro = {
  alteracoes: [
    { id: 1, vara: 5, vaga: 'I', inicio: '2026-11-29', dados: T },
    { id: 2, vara: 5, vaga: 'II', inicio: '2026-11-29', dados: { ...T, trat: 'Dr.', nome: 'Bruno Modelo', email: 'gabb@exemplo.jus.br', sala: '1240', dias: ['QUI'] } },
    { id: 3, vara: 5, vaga: 'I', inicio: '2027-02-01', dados: { sala: '1300' } },
  ],
  substituicoes: [{ id: 7, vara: 5, vaga: 'II', inicio: '2027-01-11', fim: '2027-01-30', por: null, lista: [{ ...substitutoVazio(), trat: 'Dra.', nome: 'Renata Substituta', dias: ['TER'] }] }],
};
const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome }) as HTMLButtonElement;

beforeEach(() => {
  sessionStorage.clear();
  Object.values(banco).forEach((f) => f.mockReset().mockResolvedValue({ sucesso: true }));
});
afterEach(cleanup);

it('cada perfil tem só as suas telas', () => {
  const extras = (p: Parameters<typeof telasDoPapel>[0]) => [...telasDoPapel(p)].filter((t) => !['inicio', 'preferencias', 'creditos'].includes(t));
  expect(extras(null)).toEqual([]);
  expect(extras('atendente')).toEqual(['vara', 'impressao']);
  expect(extras('curador')).toEqual(['vara', 'impressao', 'atualizar', 'programar', 'reportes', 'substituicoes', 'historico']);
  expect(extras('gestor')).toEqual(expect.arrayContaining(['designacoes', 'configuracoes', 'log']));
});

describe('Contatos da Vara', () => {
  const montar = (edita: boolean) => {
    const reportado = vi.fn();
    render(<TelaVara cadastro={cadastro} vara={5} hoje={HOJE} upj={null} unidades={{}} reportes={[]} achado={null} onEditar={edita ? vi.fn() : undefined} onReportado={reportado} onVara={vi.fn()} onVoltar={vi.fn()} />);
    return reportado;
  };
  it('mostra o substituto no lugar do titular, com o contato do titular', () => {
    montar(false);
    const vaga = within(screen.getByRole('region', { name: /Titular II/ }));
    expect(vaga.getByRole('heading').textContent).toBe('Dra. Renata Substituta');
    expect(vaga.getByText('gabb@exemplo.jus.br')).toBeTruthy();
    expect(vaga.getByText(/está ausente até/).textContent).toContain('Dr. Bruno Modelo');
    expect(screen.queryByRole('button', { name: 'Atualizar Contato' })).toBeNull();
  });
  it('reporta com a vaga, os itens e a explicação', async () => {
    const reportado = montar(false);
    fireEvent.click(botao(/Reportar Dados Incorretos/));
    expect(botao('Enviar ao Gestor').disabled).toBe(true);
    fireEvent.click(botao('Vara toda'));
    fireEvent.click(botao('Sala'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'A sala mudou.' } });
    fireEvent.click(botao('Enviar ao Gestor'));
    await waitFor(() => expect(reportado).toHaveBeenCalled());
    expect(banco.reportar).toHaveBeenCalledWith(5, null, ['Sala'], 'A sala mudou.');
  });
});

describe('Atualizar Contato', () => {
  const montar = () => {
    const salvo = vi.fn();
    const r = render(<TelaAtualizar usuarioId="eu" cadastro={cadastro} vara={5} hoje={HOJE} reporteId={9} onVara={vi.fn()} onSubstituir={vi.fn()} onSalvo={salvo} onRecarregar={vi.fn()} onVoltar={vi.fn()} />);
    return { salvo, ...r };
  };
  it('envia só o que mudou, depois da conferência, e fecha o reporte', async () => {
    const { salvo } = montar();
    fireEvent.change(screen.getByLabelText('E-mail do gabinete: Titular I'), { target: { value: 'novo@exemplo.jus.br' } });
    fireEvent.click(botao('Revisar e salvar'));
    expect(banco.atualizarContato).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(salvo).toHaveBeenCalledWith('Contato atualizado. O erro reportado foi marcado como corrigido.'));
    expect(banco.atualizarContato).toHaveBeenCalledWith(5, HOJE, { I: { email: 'novo@exemplo.jus.br' } }, 9);
    expect(sessionStorage.length).toBe(0);
  });
  it('mudar só a data não vira alteração, mesmo com outra já agendada', () => {
    montar();
    expect(screen.getByText(/Já agendado para 01\/02\/2027/).parentElement?.textContent).toContain('Sala: 1300');
    fireEvent.change(screen.getByLabelText('Começa a valer em'), { target: { value: '2027-02-10' } });
    expect((screen.getByLabelText('Sala: Titular I') as HTMLInputElement).value).toBe('1300');
    expect(botao('Revisar e salvar').disabled).toBe(true);
  });
  it('recupera o preenchimento depois do F5 e permite descartar', () => {
    const { unmount } = montar();
    fireEvent.change(screen.getByLabelText('Sala: Titular II'), { target: { value: '55' } });
    unmount();
    montar();
    expect((screen.getByLabelText('Sala: Titular II') as HTMLInputElement).value).toBe('55');
    fireEvent.click(botao('Descartar'));
    expect((screen.getByLabelText('Sala: Titular II') as HTMLInputElement).value).toBe('1240');
    expect(sessionStorage.length).toBe(0);
  });
  it('e-mail errado trava, e a recusa do banco aparece', async () => {
    banco.atualizarContato.mockResolvedValue({ sucesso: false, erro: 'Recusado pelo banco.' });
    const { salvo } = montar();
    const email = screen.getByLabelText('E-mail do gabinete: Titular I');
    fireEvent.change(email, { target: { value: 'sem arroba' } });
    expect(botao('Revisar e salvar').disabled).toBe(true);
    fireEvent.change(email, { target: { value: 'x@y.br' } });
    fireEvent.click(botao('Revisar e salvar'));
    fireEvent.click(botao('Salvar'));
    expect(await screen.findByText('Recusado pelo banco.')).toBeTruthy();
    expect(salvo).not.toHaveBeenCalled();
  });
});

describe('Programar substituição', () => {
  const montar = () => {
    const salvo = vi.fn();
    render(<TelaProgramar usuarioId="eu" cadastro={cadastro} atual={null} vara={5} hoje={HOJE} onSalvo={salvo} onVoltar={vi.fn()} />);
    return salvo;
  };
  it('já vem com e-mail e sala do titular; nome conhecido preenche os dias', async () => {
    const salvo = montar();
    fireEvent.change(screen.getByLabelText('Início'), { target: { value: '2027-02-01' } });
    fireEvent.change(screen.getByLabelText('Término'), { target: { value: '2027-02-10' } });
    expect(screen.getByText('1300')).toBeTruthy(); // a sala do titular naquele dia
    fireEvent.change(screen.getByLabelText('Magistrado(a): Substituto'), { target: { value: 'Bruno Modelo' } });
    fireEvent.click(botao('Salvar substituição'));
    await waitFor(() => expect(salvo).toHaveBeenCalledWith(5, 'Substituição programada. Entra em vigor sozinha em 01/02/2027.'));
    const [id, vara, vaga, ini, fim, lista] = banco.salvarSubstituicao.mock.calls[0];
    expect([id, vara, vaga, ini, fim]).toEqual([null, 5, 'I', '2027-02-01', '2027-02-10']);
    expect(lista).toEqual([{ ...substitutoVazio(), trat: 'Dr.', nome: 'Bruno Modelo', dias: ['QUI'] }]);
  });
  it('desmarcar a substituição múltipla não envia o segundo nem o período próprio', async () => {
    const salvo = montar();
    fireEvent.change(screen.getByLabelText('Início'), { target: { value: '2027-02-01' } });
    fireEvent.click(screen.getByLabelText('Sem data de término'));
    fireEvent.click(screen.getByLabelText(/Substituição múltipla/));
    fireEvent.change(screen.getByLabelText('Magistrado(a): Substituto 1'), { target: { value: 'Pessoa Um' } });
    fireEvent.change(screen.getByLabelText('Início próprio: Substituto 1'), { target: { value: '2027-02-03' } });
    expect(botao('Salvar substituição').disabled).toBe(true); // falta o nome do segundo
    fireEvent.click(screen.getByLabelText(/Substituição múltipla/));
    fireEvent.click(botao('Salvar substituição'));
    await waitFor(() => expect(salvo).toHaveBeenCalled());
    expect(banco.salvarSubstituicao.mock.calls[0][4]).toBe('');
    expect(banco.salvarSubstituicao.mock.calls[0][5]).toMatchObject([{ nome: 'Pessoa Um', ini: '' }]);
  });
  it('avisa o choque de períodos', () => {
    montar();
    fireEvent.click(botao('Titular II'));
    fireEvent.change(screen.getByLabelText('Início'), { target: { value: '2027-01-30' } });
    fireEvent.change(screen.getByLabelText('Término'), { target: { value: '2027-02-10' } });
    expect(screen.getByText(/Já existe uma substituição desta vaga de 11\/01\/2027 a 30\/01\/2027/)).toBeTruthy();
  });
});

it('Erros Reportados: dispensar exige justificativa', async () => {
  const fechado = vi.fn();
  render(<TelaReportes reportes={[{ id: 4, vara: 5, vaga: null, oque: ['Outro'], situacao: 'aberto', dia: HOJE, texto: 'Falta o ramal.', por: 'Carla Modelo' }]} onCorrigir={vi.fn()} onFechado={fechado} onVara={vi.fn()} onVoltar={vi.fn()} />);
  fireEvent.click(botao('Não precisa alterar'));
  expect(botao('Confirmar').disabled).toBe(true);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Não divulgamos ramal.' } });
  fireEvent.click(botao('Confirmar'));
  await waitFor(() => expect(fechado).toHaveBeenCalled());
  expect(banco.fecharReporte).toHaveBeenCalledWith(4, 'dispensado', 'Não divulgamos ramal.');
});
