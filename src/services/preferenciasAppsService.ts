/**
 * Preferências dos aplicativos do TJSP Atende: apelido e foto de perfil.
 * Só a própria pessoa lê e grava (migration 20261230200000). O tema fica em
 * `userPreferencesService` (dark_mode), porque vale também para o Gerenciador.
 */
import { supabase } from './supabaseClient';

export interface PreferenciasApps {
  apelido: string | null;
  /** JPEG de 256 x 256, em data URL. */
  foto: string | null;
}

export const LIMITE_APELIDO = 30;
const ERRO_PADRAO = 'Não foi possível salvar agora. Tente de novo em instantes.';

export async function obterPreferenciasApps(usuarioId: string): Promise<PreferenciasApps> {
  const { data, error } = await supabase
    .from('preferencias_apps')
    .select('apelido, foto')
    .eq('user_id', usuarioId)
    .maybeSingle();
  // Sem preferências ou com falha, o aplicativo segue com o nome do cadastro e o logotipo.
  if (error) console.error('[preferenciasApps] Erro ao buscar:', error);
  const p = data as Partial<PreferenciasApps> | null;
  return { apelido: p?.apelido ?? null, foto: p?.foto ?? null };
}

type Resposta = { sucesso: boolean; erro?: string };

async function gravar(funcao: string, parametros: Record<string, string | null>): Promise<Resposta> {
  try {
    const { data, error } = await supabase.rpc(funcao, parametros);
    if (error) {
      console.error(`[preferenciasApps] ${funcao}:`, error);
      return { sucesso: false, erro: ERRO_PADRAO };
    }
    const r = data as Resposta | null;
    return r?.sucesso ? { sucesso: true } : { sucesso: false, erro: r?.erro ?? ERRO_PADRAO };
  } catch (e) {
    console.error(`[preferenciasApps] ${funcao}:`, e);
    return { sucesso: false, erro: ERRO_PADRAO };
  }
}

export const salvarApelido = (apelido: string | null) => gravar('preferencias_apps_salvar_apelido', { p_apelido: apelido });
export const salvarFoto = (foto: string | null) => gravar('preferencias_apps_salvar_foto', { p_foto: foto });
