import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NovaAnotacaoPayloadV2, RegraEspecialV2, ResultadoLocalizacao } from '../../services/prioridadesV2Service';

vi.mock('../../services/supabaseClient', () => ({ supabase: {} }));

import { regrasAplicaveis } from '../../services/prioridadesV2Service';
import {
  VALIDADE_RASCUNHO_MS,
  lerRascunho,
  limparRascunho,
  mesclarLocalizacao,
  salvarRascunho,
  type RascunhoNovaAnotacao,
} from './novaAnotacaoApoio';

const loc = (p: Record<string, unknown>) =>
  ({
    vara: null,
    varaFonte: null,
    upj: null,
    sistema: { valor: null, origem: null },
    escopo: { situacao: 'dentro', motivo: '' },
    aguardandoDatajud: true,
    avisos: [],
    ...p,
  }) as unknown as ResultadoLocalizacao;
const upj = (codigo: string) => ({ codigo });

describe('mesclarLocalizacao', () => {
  const primeira = loc({ upj: upj('FCC-11-15'), sistema: { valor: 'eproc', origem: 'DJEN' } });

  it('a segunda resposta "fora" não desfaz a primeira "dentro"', () => {
    const r = mesclarLocalizacao(primeira, loc({ escopo: { situacao: 'fora', motivo: 'outro foro' } }));
    expect(r.escopo.situacao).toBe('dentro');
    expect(r.upj?.codigo).toBe('FCC-11-15');
    expect(r.sistema.valor).toBe('eproc');
  });
  it('acrescenta a Vara da mesma UPJ', () => {
    const r = mesclarLocalizacao(primeira, loc({ vara: 13, varaFonte: 'datajud', upj: upj('FCC-11-15') }));
    expect(r.vara).toBe(13);
    expect(r.varaFonte).toBe('datajud');
  });
  it('ignora Vara de outra UPJ e não troca a que já havia', () => {
    expect(mesclarLocalizacao(primeira, loc({ vara: 20, upj: upj('FCC-16-20') })).vara).toBeNull();
    expect(mesclarLocalizacao(loc({ vara: 11 }), loc({ vara: 12 })).vara).toBe(11);
  });
  it('se a primeira não sabia, vale a segunda', () => {
    const r = mesclarLocalizacao(loc({ escopo: { situacao: 'indeterminado', motivo: '' } }), loc({ vara: 7 }));
    expect(r.vara).toBe(7);
    expect(r.escopo.situacao).toBe('dentro');
  });
});

describe('rascunho', () => {
  const dados = { form: { processo: '1', vara: 13 } as unknown as NovaAnotacaoPayloadV2 } as RascunhoNovaAnotacao;
  let guardado: Record<string, string>;
  beforeEach(() => {
    guardado = {};
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => guardado[k] ?? null,
      setItem: (k: string, v: string) => void (guardado[k] = v),
      removeItem: (k: string) => void delete guardado[k],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('volta para a própria pessoa', () => {
    salvarRascunho('a', dados);
    expect(lerRascunho('a')?.form.vara).toBe(13);
  });
  it('de outra pessoa é apagado', () => {
    salvarRascunho('a', dados);
    expect(lerRascunho('b')).toBeNull();
    expect(Object.keys(guardado)).toHaveLength(0);
  });
  it('vence, e some ao limpar', () => {
    vi.useFakeTimers();
    salvarRascunho('a', dados);
    vi.advanceTimersByTime(VALIDADE_RASCUNHO_MS + 1);
    expect(lerRascunho('a')).toBeNull();
    salvarRascunho('a', dados);
    limparRascunho();
    expect(lerRascunho('a')).toBeNull();
  });
  it('conteúdo estragado não derruba a tela', () => {
    guardado['atende.prioridades.v2.rascunho-nova'] = '{x';
    expect(lerRascunho('a')).toBeNull();
  });
});

describe('regrasAplicaveis com "Todos os tipos"', () => {
  const regra = (id: number, tipo: string | null, categoria: string | null, texto: string) =>
    ({ id, upj_id: 'u', tipo_prioridade: tipo, categoria, texto }) as unknown as RegraEspecialV2;
  it('da mais específica à mais geral, sem textos repetidos', () => {
    const r = regrasAplicaveis(
      [regra(1, null, null, 'geral'), regra(2, null, 'mle', 'mle'), regra(3, 'outros', 'mle', 'exata'), regra(4, 'outros', null, 'geral'), regra(5, 'prazo-excedido', null, 'não')],
      'u',
      'outros',
      'mle'
    );
    expect(r.map((x) => x.texto)).toEqual(['exata', 'geral', 'mle']);
  });
});
