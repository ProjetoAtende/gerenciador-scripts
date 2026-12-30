-- ════════════════════════════════════════════════════════════════════════════
-- Preferências dos aplicativos: apelido e foto de perfil (v3, Pacote 3)
-- ════════════════════════════════════════════════════════════════════════════
-- Base comum aos aplicativos do TJSP Atende. O tema continua em user_preferences
-- (dark_mode), porque vale também para o Gerenciador.
--
-- Só a própria pessoa lê e grava. Apelido e foto não entram em anotações, histórico
-- nem Estatísticas, que continuam com o nome do cadastro.
--
-- A foto chega já reduzida (JPEG de 256 x 256) e fica na própria linha: são poucos KB
-- por pessoa e não é preciso criar um espaço de arquivos.
--
-- Aditiva e idempotente.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE TABLE IF NOT EXISTS public.preferencias_apps (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  apelido text,
  foto text,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT preferencias_apps_apelido_chk CHECK (char_length(apelido) BETWEEN 1 AND 30),
  CONSTRAINT preferencias_apps_foto_chk CHECK (
    char_length(foto) <= 90000 AND foto ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$')
);

ALTER TABLE public.preferencias_apps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS preferencias_apps_ler_propria ON public.preferencias_apps;
CREATE POLICY preferencias_apps_ler_propria ON public.preferencias_apps
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Gravação só pelas funções abaixo.
REVOKE ALL ON public.preferencias_apps FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.preferencias_apps TO authenticated;
GRANT ALL ON public.preferencias_apps TO service_role;

-- Vazio ou nulo remove o apelido.
CREATE OR REPLACE FUNCTION public.preferencias_apps_salvar_apelido(p_apelido text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_apelido text := NULLIF(btrim(regexp_replace(COALESCE(p_apelido, ''), '[[:space:][:cntrl:]]+', ' ', 'g')), '');
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Entre de novo no Gerenciador.');
  END IF;
  IF char_length(v_apelido) > 30 THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'O apelido pode ter até 30 letras.');
  END IF;
  INSERT INTO public.preferencias_apps (user_id, apelido) VALUES (v_uid, v_apelido)
  ON CONFLICT (user_id) DO UPDATE SET apelido = EXCLUDED.apelido, atualizado_em = now();
  RETURN jsonb_build_object('sucesso', true, 'apelido', v_apelido);
END;
$$;

-- Nulo remove a foto.
CREATE OR REPLACE FUNCTION public.preferencias_apps_salvar_foto(p_foto text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Entre de novo no Gerenciador.');
  END IF;
  IF p_foto IS NOT NULL AND (char_length(p_foto) > 90000 OR p_foto !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$') THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'A foto não está no formato esperado.');
  END IF;
  INSERT INTO public.preferencias_apps (user_id, foto) VALUES (v_uid, p_foto)
  ON CONFLICT (user_id) DO UPDATE SET foto = EXCLUDED.foto, atualizado_em = now();
  RETURN jsonb_build_object('sucesso', true);
END;
$$;

REVOKE ALL ON FUNCTION public.preferencias_apps_salvar_apelido(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.preferencias_apps_salvar_foto(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preferencias_apps_salvar_apelido(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.preferencias_apps_salvar_foto(text) TO authenticated, service_role;

COMMIT;
