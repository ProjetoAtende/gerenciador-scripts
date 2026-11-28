-- ════════════════════════════════════════════════════════════════════════════
-- Gerenciador — nome editado no Boss Only e card da versão antiga (28/11/2026)
-- ════════════════════════════════════════════════════════════════════════════
--
-- 7  O nome alterado no Boss Only voltava à grafia antiga.
--    Causa: o gatilho on_auth_user_profile_created (AFTER INSERT OR UPDATE ON
--    auth.users) roda a cada login, porque o login atualiza auth.users. Ele
--    regravava public.users.nome com o nome guardado na criação da conta
--    (raw_user_meta_data). Agora o nome só é preenchido na criação ou quando
--    estiver vazio; o e-mail e as demais regras continuam iguais.
--
-- 8  Card "Prioridades e Urgências (versão antiga)": Admin deixa de vê-lo
--    automaticamente. Para isso, permissoes_minhas_codigos passa a devolver ao
--    Admin, além de '*', os códigos concedidos a ele de forma explícita
--    (por usuário, por role 'admin' ou por equipe). Para quem não é Admin,
--    nada muda. A tela decide quais objetos respeitam a concessão explícita
--    (OBJETOS_QUE_RESPEITAM_ADMIN em src/services/permissoesService.ts).
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 7 ──────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.handle_auth_user_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_nome text := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'nome'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, ''), '@', 1),
    'Usuário'
  );
  v_role public.user_role := public.normalize_user_role(new.raw_user_meta_data ->> 'role');
BEGIN
  INSERT INTO public.users (id, email, nome, role, ativo, updated_at)
  VALUES (
    new.id,
    lower(coalesce(new.email, '')),
    v_nome,
    v_role,
    true,
    timezone('utc', now())
  )
  ON CONFLICT (id) DO UPDATE
  SET email = excluded.email,
      -- 28/11/2026: o nome do Gerenciador (editado no Boss Only) prevalece.
      nome = case
        when coalesce(trim(public.users.nome), '') = '' then excluded.nome
        else public.users.nome
      end,
      role = case
        when public.users.role is null then excluded.role
        when public.users.role = 'catequista'::public.user_role then excluded.role
        else public.users.role
      end,
      ativo = coalesce(public.users.ativo, true),
      updated_at = timezone('utc', now());

  RETURN new;
END;
$$;

-- ── 8 ──────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.permissoes_minhas_codigos()
RETURNS TABLE(codigo text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_role    TEXT;
  v_equipe  UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN;
  END IF;

  SELECT role::TEXT, equipe_id INTO v_role, v_equipe
  FROM public.users WHERE id = v_user_id;

  IF v_role = 'admin' THEN
    RETURN QUERY SELECT '*'::TEXT;
  END IF;

  RETURN QUERY
  SELECT DISTINCT g.objeto_codigo
  FROM public.permissoes_grants g
  WHERE
    (g.target_type = 'usuario' AND g.target_id = v_user_id::TEXT)
    OR (v_role IS NOT NULL AND g.target_type = 'role' AND g.target_id = v_role)
    OR (v_equipe IS NOT NULL AND g.target_type = 'equipe' AND g.target_id = v_equipe::TEXT);
END;
$$;

COMMIT;
