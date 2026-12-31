-- Escala de Atendentes (v3, Pacote 9): o Gestor faz parte da equipe mesmo que o perfil dele no
-- Prioridades ainda guarde uma UPJ vinculada. Só muda a escolha das pessoas em `escala_at_sincronizar`.

BEGIN;

CREATE OR REPLACE FUNCTION public.escala_at_sincronizar() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  v_hoje date := public.escala_at_hoje();
  c public.escala_at_config%ROWTYPE;
  v_inicial boolean;
BEGIN
  SELECT * INTO c FROM public.escala_at_config WHERE id = 1 FOR UPDATE;
  IF c.equipe_id IS NULL THEN RETURN; END IF;
  v_inicial := COALESCE(c.iniciada_em = v_hoje, true);
  IF c.iniciada_em IS NULL THEN UPDATE public.escala_at_config SET iniciada_em = v_hoje WHERE id = 1; END IF;

  CREATE TEMP TABLE IF NOT EXISTS escala_at_tmp (uid uuid, nome text) ON COMMIT DELETE ROWS;
  DELETE FROM pg_temp.escala_at_tmp WHERE true;
  INSERT INTO pg_temp.escala_at_tmp
  SELECT u.id, COALESCE(NULLIF(btrim(u.nome), ''), split_part(u.email, '@', 1)) FROM public.users u
  WHERE u.equipe_id = c.equipe_id AND u.ativo IS DISTINCT FROM false AND (NOT public.contatos_eh_de_upj(u.id)
      OR EXISTS (SELECT 1 FROM public.prioridades_usuarios_perfil g WHERE g.usuario_id = u.id AND g.ativo AND g.perfil = 'gestor'));

  UPDATE public.escala_at_pessoas p SET na_equipe = false, fora = p.fora + datemultirange(daterange(v_hoje, NULL))
  WHERE p.na_equipe AND NOT EXISTS (SELECT 1 FROM pg_temp.escala_at_tmp t WHERE t.uid = p.usuario_id);
  UPDATE public.escala_at_pessoas p SET na_equipe = true, fora = p.fora - datemultirange(daterange(v_hoje, NULL))
  FROM pg_temp.escala_at_tmp t WHERE t.uid = p.usuario_id AND NOT p.na_equipe;
  UPDATE public.escala_at_pessoas p SET nome = t.nome FROM pg_temp.escala_at_tmp t WHERE t.uid = p.usuario_id AND p.nome <> t.nome;
  INSERT INTO public.escala_at_pessoas (usuario_id, nome, fora)
  SELECT t.uid, t.nome, CASE WHEN v_inicial THEN '{}'::datemultirange ELSE datemultirange(daterange(NULL, v_hoje)) END
  FROM pg_temp.escala_at_tmp t WHERE NOT EXISTS (SELECT 1 FROM public.escala_at_pessoas p WHERE p.usuario_id = t.uid);
END;
$$;

-- Continua sendo só de apoio: ninguém chama direto.
REVOKE ALL ON FUNCTION public.escala_at_sincronizar() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.escala_at_sincronizar() TO service_role;

COMMIT;
