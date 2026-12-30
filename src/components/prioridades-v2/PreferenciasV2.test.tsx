import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// v3, Pacote 3: apelido, foto de perfil e tema.

const servicos = vi.hoisted(() => ({
  LIMITE_APELIDO: 30,
  obterPreferenciasApps: vi.fn(),
  salvarApelido: vi.fn(),
  salvarFoto: vi.fn(),
}));
vi.mock('../../services/preferenciasAppsService', () => servicos);

import { escalaDaFoto, LADO_RECORTE, limitarPosicao } from './fotoPerfil';
import { PainelLateralV2 } from './PainelLateralV2';
import { PreferenciasV2 } from './PreferenciasV2';
import { usePreferenciasApps } from './usePreferenciasApps';

const FOTO = 'data:image/jpeg;base64,QQ==';
const montar = (extra: Partial<React.ComponentProps<typeof PreferenciasV2>> = {}) => {
  const p = {
    primeiroNome: 'Mônica',
    apelido: null,
    foto: null,
    escuro: false,
    onApelido: vi.fn().mockResolvedValue({ sucesso: true }),
    onFoto: vi.fn().mockResolvedValue({ sucesso: true }),
    onEscuro: vi.fn(),
    onVoltar: vi.fn(),
    ...extra,
  };
  render(<PreferenciasV2 {...p} />);
  return p;
};
const salvar = () => screen.getByText('Salvar') as HTMLButtonElement;

describe('PreferenciasV2', () => {
  it('só salva quando o apelido muda, sem espaços sobrando, e mostra a saudação', async () => {
    const p = montar();
    expect(salvar().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Apelido'), { target: { value: '  Zé   Silva ' } });
    expect(screen.getByText('Olá, Zé Silva!')).toBeTruthy();
    await act(async () => void fireEvent.click(salvar()));
    expect(p.onApelido).toHaveBeenCalledWith('Zé Silva');
    expect(screen.getByRole('status').textContent).toContain('chama você de Zé Silva');
  });

  it('em branco remove o apelido', async () => {
    const p = montar({ apelido: 'Zé' });
    fireEvent.change(screen.getByLabelText('Apelido'), { target: { value: '   ' } });
    await act(async () => void fireEvent.click(salvar()));
    expect(p.onApelido).toHaveBeenCalledWith(null);
  });

  it('mostra o erro do servidor', async () => {
    montar({ foto: FOTO, onFoto: vi.fn().mockResolvedValue({ sucesso: false, erro: 'Falhou.' }) });
    await act(async () => void fireEvent.click(screen.getByText('Remover')));
    expect(screen.getByRole('alert').textContent).toContain('Falhou.');
  });

  it('troca o tema', () => {
    const p = montar();
    fireEvent.click(screen.getByLabelText('Escuro'));
    expect(p.onEscuro).toHaveBeenCalledWith(true);
  });
});

describe('enquadramento da foto', () => {
  it('a imagem sempre cobre o quadro', () => {
    const img = { largura: 640, altura: 480 };
    const e = escalaDaFoto(img, 1);
    expect(img.altura * e).toBeCloseTo(LADO_RECORTE);
    // Sobra só dos lados: na vertical não há para onde mover.
    const p = limitarPosicao({ x: 999, y: 50 }, img, e);
    expect(p.y).toBeCloseTo(0);
    expect(p.x).toBeCloseTo((640 * e - LADO_RECORTE) / 2);
  });
});

describe('usePreferenciasApps', () => {
  beforeEach(() => vi.clearAllMocks());

  it('carrega e só muda a tela quando o servidor confirma', async () => {
    servicos.obterPreferenciasApps.mockResolvedValue({ apelido: 'Zé', foto: null });
    const { result } = renderHook(() => usePreferenciasApps(true, 'u1'));
    await waitFor(() => expect(result.current.apelido).toBe('Zé'));

    servicos.salvarApelido.mockResolvedValueOnce({ sucesso: false, erro: 'x' });
    await act(async () => void (await result.current.mudarApelido('Outro')));
    expect(result.current.apelido).toBe('Zé');

    servicos.salvarFoto.mockResolvedValueOnce({ sucesso: true });
    await act(async () => void (await result.current.mudarFoto(FOTO)));
    expect(result.current).toMatchObject({ apelido: 'Zé', foto: FOTO });
  });
});

describe('painel lateral', () => {
  const painel = (foto: string | null, perfilEfetivo: 'analista' | 'gestor') => {
    const abrirPagina = vi.fn();
    const r = render(
      <PainelLateralV2
        perfil={null}
        perfilEfetivo={perfilEfetivo}
        nome="Zé"
        foto={foto}
        upjs={[]}
        contadores={{}}
        tela={{ tipo: 'inicial' }}
        irPara={() => {}}
        podeCriar={false}
        temDesignacoes={false}
        temConfiguracoes={false}
        temLogAcessos={false}
        temEstatisticas={false}
        recolhido={false}
        alternarRecolhido={() => {}}
        abrirPagina={abrirPagina}
        paginaAtiva={null}
      />
    );
    return { ...r, abrirPagina };
  };

  it('mostra a foto no lugar do logotipo e Preferências para qualquer perfil', () => {
    const { container, abrirPagina, unmount } = painel(FOTO, 'analista');
    expect(container.querySelector('.pu2-perfil img')?.getAttribute('src')).toBe(FOTO);
    fireEvent.click(screen.getByText('Preferências'));
    expect(abrirPagina).toHaveBeenCalledWith('preferencias');
    unmount();
    expect(painel(null, 'gestor').container.querySelector('.pu2-foto')).toBeNull();
  });
});
