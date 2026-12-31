// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// v3, Pacote 8: os contatos da Vara só abrem quando o Atendente clica no botão.
const contatos = vi.hoisted(() => ({ obterDados: vi.fn() }));
vi.mock('../../services/contatosMagistradosService', async (original) => ({ ...(await original<object>()), ...contatos }));
vi.mock('../../services/supabaseClient', () => {
  const consulta: Record<string, unknown> = { then: (f: (r: unknown) => unknown) => f({ data: [], error: null }) };
  for (const m of ['select', 'eq', 'order', 'limit', 'in', 'gte', 'neq', 'is']) consulta[m] = () => consulta;
  return { supabase: { from: () => consulta, rpc: async () => ({ data: [], error: null }) } };
});
vi.mock('../../services/prioridadesService', async (original) => ({
  ...(await original<object>()),
  listarTiposPrioridade: async () => [
    { codigo: 'erro-material', label: 'Tipo com contatos', aviso: 'Aviso fictício.', aviso_link_label: 'Contatos – TJSP Atende', aviso_link_url: null, ordem: 1, ativo: true },
    { codigo: 'fora-localizador', label: 'Tipo sem contatos', aviso: 'Outro aviso.', aviso_link_label: null, aviso_link_url: null, ordem: 2, ativo: true },
  ],
  listarTiposSolicitante: async () => [{ codigo: 'autor-exequente', label: 'Autor', ordem: 1, ativo: true }],
  listarUpjs: async () => [{ id: 'u', codigo: 'FCC-11-15', nome: 'UPJ fictícia', foro: 'x', ativa: true }],
}));
vi.mock('../../contexts/SettingsContext', () => ({ useSettings: () => ({ darkMode: false }) }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'x' } }) }));
vi.mock('../../contexts/PermissoesContext', () => ({ usePermissoes: () => ({ isAdmin: false }) }));
vi.setConfig({ testTimeout: 20_000 });
import { NovaAnotacaoV2 } from './NovaAnotacaoV2';
import { salvarRascunho, type RascunhoNovaAnotacao } from './novaAnotacaoApoio';

const PESSOA = { trat: 'Dra.', nome: 'Alice Fictícia', responde: false, email: 'a@exemplo.jus.br', sala: '1', dias: [], obs: '', campos: [] };
const VER = 'Ver os contatos da Vara';
const OCULTAR = 'Ocultar os contatos da Vara';
const quadros = () => screen.queryAllByRole('region', { name: 'Contatos da Vara' });

function abrir(vara: number | null) {
  salvarRascunho('u1', {
    form: {
      processo: '4000101-39.2026.8.26.0100', vara, vara_fonte: vara ? 'djen' : null, upj_id: 'u', plataforma: 'eproc', tipo_solicitante: 'autor-exequente',
      descricao_solicitante: '', nome_solicitante: '', categoria: 'expedicao', tipo_prioridade: 'erro-material', descricao_tipo_outros: '', evento_folha: '',
      descricao_prioridade: '', descricao_resumida: '', observacao_adicional_atende: '',
    },
    localizacao: {
      numero: '4000101-39.2026.8.26.0100', digitos: '40001013920268260100', completado: false, nivel: 'ok', aguardandoDatajud: false,
      fontes: { datajud: { status: 'ok', erro: null }, djen: { status: 'ok', erro: null } }, sistema: { valor: 'eproc', origem: 'DJEN' },
      orgao: { original: 'UPJ fictícia', padronizado: null, tipo: 'upj' }, vara, varaFonte: vara ? 'djen' : null, varasPossiveis: [], upj: { codigo: 'FCC-11-15', inicio: 11, fim: 15 },
      escopo: { situacao: 'dentro', motivo: '' }, avisos: [],
    },
    falhaLocalizacao: null, datajudPendente: false, avisoDatajud: null, excecaoAberta: false, excecaoTexto: '', urgentissimo: false, incluirNomeSolicitante: false, varaEscolhida: false,
  } as unknown as RascunhoNovaAnotacao);
  render(<NovaAnotacaoV2 perfil={{ usuario_id: 'u1', perfil: 'atendente' } as never} onCriada={vi.fn()} onVoltar={vi.fn()} onAbrirContatos={vi.fn()} />);
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  contatos.obterDados.mockClear();
  contatos.obterDados.mockResolvedValue({
    papel: 'atendente', hoje: '2027-01-18', reportes: [], unidades: {}, textos: null, substituicoes: [], alteracoes: [{ id: 1, vara: 13, vaga: 'I', inicio: '2026-01-01', dados: PESSOA }],
  });
});
afterEach(cleanup);

describe('botão dos contatos da Vara', () => {
  it('nada abre sozinho; há um botão na localização e outro no aviso, e só um quadro por vez', async () => {
    abrir(13);
    await screen.findByText('Aviso fictício.');
    expect(screen.getAllByRole('button', { name: VER })).toHaveLength(2);
    expect(quadros()).toHaveLength(0);
    expect(contatos.obterDados).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole('button', { name: VER })[1]);
    await screen.findByText('Dra. Alice Fictícia');
    expect(quadros()).toHaveLength(1);
    expect(screen.getByText('Aviso fictício.').compareDocumentPosition(quadros()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: VER }));
    expect(quadros()).toHaveLength(1);
    expect(screen.getByText('Aviso fictício.').compareDocumentPosition(quadros()[0]) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: OCULTAR }));
    expect(quadros()).toHaveLength(0);
  });

  it('trocar o tipo fecha os contatos do aviso; tipo sem contatos fica só com o botão de cima', async () => {
    abrir(13);
    await screen.findByText('Aviso fictício.');
    fireEvent.click(screen.getAllByRole('button', { name: VER })[1]);
    expect(quadros()).toHaveLength(1);
    const tipo = document.querySelector('#pu2-tipo') as HTMLSelectElement;
    fireEvent.change(tipo, { target: { value: 'fora-localizador' } });
    expect(quadros()).toHaveLength(0);
    expect(screen.getAllByRole('button', { name: VER })).toHaveLength(1);
    fireEvent.change(tipo, { target: { value: 'erro-material' } });
    expect(quadros()).toHaveLength(0);
  });

  it('sem Vara, o quadro aberto no aviso pede a Vara e preenche a anotação', async () => {
    abrir(null);
    await screen.findByText('Aviso fictício.');
    fireEvent.click(screen.getAllByRole('button', { name: VER })[1]);
    fireEvent.change(screen.getByLabelText(/Qual é a Vara\?/), { target: { value: '13' } });
    await screen.findByText('Dra. Alice Fictícia');
    expect((document.querySelector('#pu2-vara') as HTMLSelectElement).value).toBe('13');
  });
});
