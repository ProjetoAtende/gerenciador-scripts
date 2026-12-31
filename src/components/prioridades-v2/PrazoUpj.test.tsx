// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContaPrazo, PerfilUsuarioPrioridades } from '../../types/Prioridades';
import { providenciasDaCategoria, providenciaValida } from './prazoConferencia';
import { textoHoje } from './PrazoUpj';

// v3, Pacote 8: prazo da UPJ e contatos da Vara na Nova Anotação.

const v2 = vi.hoisted(() => ({
  conferirPrazoV2: vi.fn(), criarAnotacaoV2: vi.fn(), listarAnterioresV2: vi.fn(), listarRegrasV2: vi.fn(), localizarProcesso: vi.fn(), regrasAplicaveis: vi.fn(() => []),
}));
vi.mock('../../services/prioridadesV2Service', () => v2);
const v1 = vi.hoisted(() => ({ listarTiposPrioridade: vi.fn(), listarTiposSolicitante: vi.fn(), listarUpjs: vi.fn() }));
vi.mock('../../services/prioridadesService', () => v1);
const contatos = vi.hoisted(() => ({ obterDados: vi.fn() }));
vi.mock('../../services/contatosMagistradosService', () => contatos);
vi.mock('../../services/supabaseClient', () => ({ supabase: {} }));
vi.mock('../../contexts/SettingsContext', () => ({ useSettings: () => ({ darkMode: false }) }));
vi.mock('./DetalheAnotacaoV2', () => ({ ConsultaAnotacaoV2: () => null }));
vi.setConfig({ testTimeout: 20_000 });

import { NovaAnotacaoV2 } from './NovaAnotacaoV2';

const HOJE = '2027-01-18';
const conta = (c: Partial<ContaPrazo>): ContaPrazo => ({ e: 'falta', item: 'cumprimento', upj_id: 'u9', ...c });
const T = { trat: 'Dra.', nome: 'Alice Fictícia', responde: false, email: 'gaba@exemplo.jus.br', sala: '1301', dias: ['SEG'], obs: '', campos: [] };
const localizacao = (vara: number | null) => ({
  ok: true,
  resultado: {
    sistema: { valor: 'eproc' }, orgao: { original: 'UPJ' }, vara, varaFonte: vara ? 'djen' : null, upj: { codigo: 'FCC-11-15' },
    escopo: { situacao: 'dentro', motivo: '' }, fontes: { djen: { status: 'ok', erro: null } }, idOrgaoDjen: null, avisos: [],
  },
});

beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  v1.listarUpjs.mockResolvedValue([{ id: 'u9', codigo: 'FCC-11-15', nome: 'UPJ da 11ª a 15ª Varas Cíveis', ativa: true }]);
  v1.listarTiposSolicitante.mockResolvedValue([{ codigo: 'autor-exequente', label: 'Autor/Exequente' }]);
  v1.listarTiposPrioridade.mockResolvedValue([
    { codigo: 'prazo-excedido', label: 'Prazo previsto para cumprimento excedido', aviso: 'Verificar previamente os prazos de cada UPJ.', aviso_link_label: 'Prazos para Cumprimento – TJSP Atende' },
    { codigo: 'erro-material', label: 'Possível Erro Material', aviso: 'Agendar com o(a) Magistrado(a).', aviso_link_label: 'Contatos – TJSP Atende' },
    { codigo: 'tutela-urgencia', label: 'Tutela de Urgência' },
  ]);
  v2.listarAnterioresV2.mockResolvedValue([]);
  v2.listarRegrasV2.mockResolvedValue([]);
  v2.localizarProcesso.mockResolvedValue(localizacao(13));
  v2.criarAnotacaoV2.mockResolvedValue({ sucesso: true, anotacao_id: 5, status: 'gestor-conferencia' });
  contatos.obterDados.mockResolvedValue({
    papel: 'atendente', hoje: HOJE, reportes: [], unidades: {}, textos: null, substituicoes: [],
    alteracoes: [{ id: 1, vara: 13, vaga: 'I', inicio: '2026-01-01', dados: T }, { id: 2, vara: 13, vaga: 'II', inicio: '2026-01-01', dados: { ...T, nome: 'Bruno Modelo' } }],
  });
});
afterEach(cleanup);

const campo = (id: string) => document.getElementById(id) as HTMLInputElement;
const escrever = (id: string, value: string) => fireEvent.change(campo(id), { target: { value } });
const enviar = () => fireEvent.click(screen.getByText('Enviar Anotação'));
const onAbrirContatos = vi.fn();
const onCriada = vi.fn();
async function abrir(tipo: string, { perfil = 'atendente', categoria = 'expedicao' } = {}) {
  render(<NovaAnotacaoV2 perfil={{ usuario_id: 'p1', perfil } as unknown as PerfilUsuarioPrioridades} onCriada={onCriada} onVoltar={vi.fn()} onAbrirContatos={onAbrirContatos} />);
  await waitFor(() => expect(v1.listarUpjs).toHaveBeenCalled());
  escrever('pu2-processo', '40001013920268260100');
  await waitFor(() => expect(campo('pu2-solicitante')).not.toBeNull());
  escrever('pu2-solicitante', 'autor-exequente');
  fireEvent.click(document.querySelector(`input[value="${categoria}"]`)!);
  escrever('pu2-tipo', tipo);
}

describe('providências', () => {
  it('seguem a categoria, e a única já vem escolhida', () => {
    expect(providenciasDaCategoria('mle').map((p) => p.id)).toEqual(['mle-exp', 'mle-conf', 'outra']);
    expect(providenciasDaCategoria('movimentacao')).toHaveLength(8);
    expect(providenciaValida('', 'expedicao')).toBe('cumprimento');
    expect(providenciaValida('cumprimento', 'mle')).toBe('');
    expect(providenciaValida('outra', 'expedicao')).toBe('outra');
    expect(providenciaValida('', 'movimentacao')).toBe('');
  });
});

describe('textoHoje', () => {
  const envio = conta({ e: 'passou', dia: '2027-01-15', plat: 'Eproc', prazo: { f: 'data', data: '2026-12-01' } });
  it('compara o prazo do envio com o de agora', () => {
    expect(textoHoje(envio, { ...envio, e: 'velho' })).toMatch(/não informou prazo mais novo/);
    const novo = { ...envio, e: 'dentro' as const, dia: '2027-01-20', prazo: { f: 'data' as const, data: '2026-11-05' } };
    expect(textoHoje(envio, novo)).toBe('A UPJ informou 05/11/2026 (Eproc) em 20/01/2027. Por este prazo, o processo ainda está dentro do prazo.');
  });
});

describe('Nova Anotação: prazo da UPJ', () => {
  it('dentro do prazo: não mostra os campos seguintes nem envia; Atendente não tem exceção', async () => {
    v2.conferirPrazoV2.mockResolvedValue(conta({ e: 'dentro', entrada: '2026-12-14', dias: -13, prazo: { f: 'data', data: '2026-12-01' }, plat: 'Eproc', dia: '2027-01-15' }));
    await abrir('prazo-excedido');
    expect(screen.queryByText(/Verificar previamente/)).toBeNull();
    escrever('pu2-cprazo-entrada', '2026-12-14');
    await screen.findByText('A UPJ ainda está dentro do prazo informado');
    expect(v2.conferirPrazoV2).toHaveBeenLastCalledWith('u9', 'eproc', { item: 'cumprimento', tipo: null, entrada: '2026-12-14' });
    expect(campo('pu2-evento')).toBeNull();
    expect(screen.queryByText('Enviar mesmo assim')).toBeNull();
    enviar();
    expect(screen.getByText('Conferência do prazo da UPJ')).toBeTruthy();
    expect(v2.criarAnotacaoV2).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Escolher outro tipo'));
    expect(campo('pu2-tipo').value).toBe('');
  });

  it('prazo passado: segue e envia a data junto', async () => {
    v2.conferirPrazoV2.mockResolvedValue(conta({ e: 'passou', entrada: '2026-11-30', dias: 1, prazo: { f: 'data', data: '2026-12-01' }, plat: 'Geral', dia: '2027-01-15' }));
    await abrir('prazo-excedido');
    escrever('pu2-cprazo-entrada', '2026-11-30');
    await screen.findByText('1 dia antes');
    escrever('pu2-evento', '58');
    escrever('pu2-descricao', 'Texto');
    enviar();
    await waitFor(() => expect(onCriada).toHaveBeenCalled());
    expect(v2.criarAnotacaoV2.mock.calls[0][0].prazo_upj).toEqual({ item: 'cumprimento', tipo: null, entrada: '2026-11-30', excecao: null });
  });

  it('Gestor segue mesmo assim, com justificativa; mudar a data pede outra', async () => {
    v2.conferirPrazoV2.mockResolvedValue(conta({ e: 'dentro', entrada: '2026-12-14', prazo: { f: 'data', data: '2026-12-01' }, dia: '2027-01-15' }));
    await abrir('prazo-excedido', { perfil: 'gestor' });
    escrever('pu2-cprazo-entrada', '2026-12-14');
    fireEvent.click(await screen.findByText('Enviar mesmo assim'));
    escrever('pu2-evento', '58');
    escrever('pu2-descricao', 'Texto');
    enviar();
    expect(screen.getByText('Justificativa para enviar com a UPJ dentro do prazo')).toBeTruthy();
    escrever('pu2-cprazo-excecao', 'Combinado');
    enviar();
    await waitFor(() => expect(v2.criarAnotacaoV2).toHaveBeenCalled());
    expect(v2.criarAnotacaoV2.mock.calls[0][0].prazo_upj.excecao).toBe('Combinado');
  });

  it('mudar a data desfaz a exceção', async () => {
    v2.conferirPrazoV2.mockResolvedValue(conta({ e: 'dentro', entrada: '2026-12-14', prazo: { f: 'data', data: '2026-12-01' }, dia: '2027-01-15' }));
    await abrir('prazo-excedido', { perfil: 'gestor' });
    escrever('pu2-cprazo-entrada', '2026-12-14');
    fireEvent.click(await screen.findByText('Enviar mesmo assim'));
    expect(campo('pu2-evento')).not.toBeNull();
    escrever('pu2-cprazo-entrada', '2026-12-15');
    expect(campo('pu2-evento')).toBeNull();
  });

  it('detalhado por tipo: pergunta qual é', async () => {
    v2.conferirPrazoV2.mockImplementation(async (_u: string, _p: string, d: { tipo: string | null }) =>
      d.tipo === '*' ? conta({ e: 'sem', tipo: '*', tipos: ['Cartas', 'Mandados'] }) : conta({ e: 'falta_tipo', tipos: ['Cartas', 'Mandados'] })
    );
    await abrir('prazo-excedido');
    await screen.findByText('A UPJ informou um prazo para cada um.');
    expect(campo('pu2-evento')).toBeNull();
    escrever('pu2-cprazo-tipo', '*');
    await screen.findByText('Sem prazo informado para comparar');
    expect(campo('pu2-cprazo-entrada')).toBeNull();
    expect(campo('pu2-evento')).not.toBeNull();
  });

  it('falha na consulta: não libera e deixa tentar de novo', async () => {
    v2.conferirPrazoV2.mockResolvedValueOnce(null).mockResolvedValue(conta({ e: 'outra', item: 'cumprimento' }));
    await abrir('prazo-excedido');
    fireEvent.click(await screen.findByText('Tentar de novo'));
    await waitFor(() => expect(campo('pu2-evento')).not.toBeNull());
  });

  it('recusa do servidor ao enviar: confere de novo e mostra o prazo novo', async () => {
    const base = { entrada: '2026-11-30', prazo: { f: 'data' as const, data: '2026-12-01' }, dia: '2027-01-15' };
    v2.conferirPrazoV2.mockResolvedValueOnce(conta({ ...base, e: 'falta' })).mockResolvedValueOnce(conta({ ...base, e: 'passou', dias: 1 })).mockResolvedValue(conta({ ...base, e: 'dentro' }));
    v2.criarAnotacaoV2.mockResolvedValue({ sucesso: false, erro: 'x', campos_pendentes: ['Conferência do prazo da UPJ'] });
    await abrir('prazo-excedido');
    await waitFor(() => expect(v2.conferirPrazoV2).toHaveBeenCalledTimes(1));
    escrever('pu2-cprazo-entrada', '2026-11-30');
    await screen.findByText('1 dia antes');
    escrever('pu2-evento', '58');
    escrever('pu2-descricao', 'Texto que não se perde');
    enviar();
    await screen.findByText('A UPJ ainda está dentro do prazo informado');
    expect(JSON.parse(sessionStorage.getItem('atende.prioridades.v2.rascunho-nova')!).dados.form.descricao_prioridade).toBe('Texto que não se perde');
  });
});

describe('Nova Anotação: contatos da Vara', () => {
  it('no tipo cujo aviso manda procurar o(a) Magistrado(a), abrem pelo botão do aviso', async () => {
    await abrir('erro-material');
    expect(contatos.obterDados).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByText('Ver os contatos da Vara')[1]);
    await screen.findByText('Dra. Alice Fictícia');
    expect(screen.getByText('Dra. Bruno Modelo')).toBeTruthy();
    expect(screen.queryByText('Contatos – TJSP Atende')).toBeNull();
    expect(campo('pu2-evento')).not.toBeNull();
    fireEvent.click(screen.getByText('Abrir no aplicativo'));
    expect(onAbrirContatos).toHaveBeenCalledWith(13);
  });

  it('nos outros tipos, só pelo botão; o envio não leva prazo', async () => {
    await abrir('tutela-urgencia');
    expect(contatos.obterDados).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Ver os contatos da Vara'));
    await screen.findByText('Dra. Alice Fictícia');
    fireEvent.click(screen.getByText('Ocultar os contatos da Vara'));
    expect(screen.queryByText('Dra. Alice Fictícia')).toBeNull();
    escrever('pu2-evento', '58');
    escrever('pu2-descricao', 'Texto');
    enviar();
    await waitFor(() => expect(v2.criarAnotacaoV2).toHaveBeenCalled());
    expect(v2.criarAnotacaoV2.mock.calls[0][0].prazo_upj).toBeUndefined();
  });

  it('sem Vara: escolher no quadro também preenche a anotação', async () => {
    v2.localizarProcesso.mockResolvedValue(localizacao(null));
    await abrir('tutela-urgencia');
    fireEvent.click(screen.getByText('Ver os contatos da Vara'));
    fireEvent.change(await screen.findByLabelText(/Qual é a Vara/), { target: { value: '13' } });
    await screen.findByText('Dra. Alice Fictícia');
    expect(campo('pu2-vara').value).toBe('13');
  });

  it('sem acesso ou com falha: explica, sem impedir a anotação', async () => {
    contatos.obterDados.mockResolvedValueOnce(null).mockResolvedValue('sem-acesso');
    await abrir('erro-material');
    fireEvent.click(screen.getAllByText('Ver os contatos da Vara')[1]);
    fireEvent.click(await screen.findByText('Tentar de novo'));
    await screen.findByText(/não tem acesso aos contatos/);
    expect(campo('pu2-evento')).not.toBeNull();
  });
});
