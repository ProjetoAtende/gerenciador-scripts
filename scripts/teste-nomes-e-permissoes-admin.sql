-- Teste da migration 20261128110000 — SÓ no projeto de TESTES. Termina com erro proposital (desfaz tudo).
--   node_modules/supabase/bin/supabase db query --linked -f scripts/teste-nomes-e-permissoes-admin.sql
DO $$
DECLARE
  v_ok text[] := ARRAY[]::text[];
  v_uid uuid := (SELECT id FROM public.users WHERE email = 'atendente.teste@example.com');
  v_admin uuid := (SELECT id FROM public.users WHERE email = 'admin.teste@example.com');
  v_nome text;
  v_cods text[];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'auth.users'::regclass AND tgname = 'on_auth_user_profile_created') THEN
    RAISE EXCEPTION 'Preparo: o gatilho on_auth_user_profile_created não existe neste projeto';
  END IF;

  -- 7: nome editado sobrevive a um "login" (UPDATE em auth.users)
  UPDATE public.users SET nome = 'Mônica Atendente Editada' WHERE id = v_uid;
  UPDATE auth.users SET last_sign_in_at = now() WHERE id = v_uid;
  SELECT nome INTO v_nome FROM public.users WHERE id = v_uid;
  IF v_nome <> 'Mônica Atendente Editada' THEN RAISE EXCEPTION '7a falhou: nome voltou para "%"', v_nome; END IF;
  v_ok := array_append(v_ok, '7a Nome editado continua depois de um login');

  UPDATE public.users SET nome = '' WHERE id = v_uid;
  UPDATE auth.users SET last_sign_in_at = now() WHERE id = v_uid;
  SELECT nome INTO v_nome FROM public.users WHERE id = v_uid;
  IF coalesce(v_nome, '') = '' THEN RAISE EXCEPTION '7b falhou: nome vazio não foi preenchido'; END IF;
  v_ok := array_append(v_ok, '7b Nome vazio é preenchido com o do cadastro: ' || v_nome);

  -- 8: Admin recebe '*' e só as concessões explícitas
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  DELETE FROM public.permissoes_grants WHERE objeto_codigo = 'home.card.prioridades_urgencias'
    AND ((target_type = 'role' AND target_id = 'admin') OR (target_type = 'usuario' AND target_id = v_admin::text));
  SELECT array_agg(codigo) INTO v_cods FROM public.permissoes_minhas_codigos();
  IF NOT ('*' = ANY (v_cods)) OR 'home.card.prioridades_urgencias' = ANY (v_cods) THEN
    RAISE EXCEPTION '8a falhou: %', v_cods;
  END IF;
  v_ok := array_append(v_ok, '8a Admin sem concessão: recebe * e não recebe o card da versão antiga');

  INSERT INTO public.permissoes_grants (objeto_codigo, target_type, target_id) VALUES ('home.card.prioridades_urgencias', 'role', 'admin');
  SELECT array_agg(codigo) INTO v_cods FROM public.permissoes_minhas_codigos();
  IF NOT ('home.card.prioridades_urgencias' = ANY (v_cods)) THEN RAISE EXCEPTION '8b falhou: %', v_cods; END IF;
  v_ok := array_append(v_ok, '8b Concedido ao role Admin no Boss Only: o card volta');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
  SELECT array_agg(codigo) INTO v_cods FROM public.permissoes_minhas_codigos();
  IF '*' = ANY (coalesce(v_cods, ARRAY[]::text[])) THEN RAISE EXCEPTION '8c falhou: não-admin recebeu *'; END IF;
  v_ok := array_append(v_ok, '8c Quem não é Admin continua sem *: ' || coalesce(array_length(v_cods, 1), 0) || ' códigos');

  RAISE EXCEPTION E'RESULTADO: TODOS OS % TESTES PASSARAM (nada foi gravado)\n- %', array_length(v_ok, 1), array_to_string(v_ok, E'\n- ');
END $$;
