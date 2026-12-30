import { useCallback, useEffect, useState } from 'react';
import { obterPreferenciasApps, salvarApelido, salvarFoto, type PreferenciasApps } from '../../services/preferenciasAppsService';

const VAZIAS: PreferenciasApps = { apelido: null, foto: null };

/** Apelido e foto de quem entrou. A tela só muda depois que o servidor confirma a gravação. */
export function usePreferenciasApps(ativo: boolean, usuarioId: string | null) {
  const [preferencias, setPreferencias] = useState<PreferenciasApps>(VAZIAS);

  useEffect(() => {
    if (!ativo || !usuarioId) return;
    let cancelado = false;
    setPreferencias(VAZIAS);
    void obterPreferenciasApps(usuarioId).then((p) => {
      if (!cancelado) setPreferencias(p);
    });
    return () => {
      cancelado = true;
    };
  }, [ativo, usuarioId]);

  const mudarApelido = useCallback(async (apelido: string | null) => {
    const r = await salvarApelido(apelido);
    if (r.sucesso) setPreferencias((p) => ({ ...p, apelido }));
    return r;
  }, []);

  const mudarFoto = useCallback(async (foto: string | null) => {
    const r = await salvarFoto(foto);
    if (r.sucesso) setPreferencias((p) => ({ ...p, foto }));
    return r;
  }, []);

  return { ...preferencias, mudarApelido, mudarFoto };
}
