-- Teste do Pacote 3 da v3 (migration 20261230200000): apelido e foto.
-- SÓ no projeto de TESTES. Termina com um erro proposital ("RESULTADO"), que desfaz tudo.
DO $$
DECLARE
  v_a uuid := (SELECT id FROM public.users WHERE email = 'atendente.teste@example.com');
  v_g uuid := (SELECT id FROM public.users WHERE email = 'gestor.teste@example.com');
  v_foto text := 'data:image/jpeg;base64,' || repeat('Ab+/', 5000) || 'QQ==';
  r jsonb; n int; v_ok text[] := '{}';
BEGIN
  IF v_a IS NULL OR v_g IS NULL THEN RAISE EXCEPTION 'Usuários de teste não encontrados'; END IF;
  DELETE FROM public.preferencias_apps WHERE user_id IN (v_a, v_g);

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  r := public.preferencias_apps_salvar_apelido(E'  Zé   da\tSilva ');
  IF r->>'apelido' IS DISTINCT FROM 'Zé da Silva' THEN RAISE EXCEPTION '1 falhou: %', r; END IF;
  r := public.preferencias_apps_salvar_apelido(repeat('x', 31));
  IF (r->>'sucesso')::boolean THEN RAISE EXCEPTION '2 falhou: aceitou 31 letras'; END IF;
  v_ok := v_ok || '1-2 apelido: espaços arrumados e limite de 30'::text;

  r := public.preferencias_apps_salvar_foto(v_foto);
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION '3 falhou: %', r; END IF;
  IF (SELECT apelido FROM public.preferencias_apps) <> 'Zé da Silva' THEN RAISE EXCEPTION '3 falhou: a foto apagou o apelido'; END IF;
  FOREACH v_foto IN ARRAY ARRAY['data:image/svg+xml;base64,QQ==', 'https://exemplo.com/a.jpg', 'data:image/jpeg;base64,"><script>', 'data:image/jpeg;base64,' || repeat('A', 90000)] LOOP
    r := public.preferencias_apps_salvar_foto(v_foto);
    IF (r->>'sucesso')::boolean THEN RAISE EXCEPTION '4 falhou: aceitou %', left(v_foto, 40); END IF;
  END LOOP;
  v_ok := v_ok || '3-4 foto: só JPEG pequeno; não mexe no apelido'::text;

  BEGIN
    UPDATE public.preferencias_apps SET apelido = 'direto';
    RAISE EXCEPTION '5 falhou: gravou direto na tabela';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  v_ok := v_ok || '5 gravação direta na tabela recusada'::text;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_g, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO n FROM public.preferencias_apps;
  IF n <> 0 THEN RAISE EXCEPTION '6 falhou: o Gestor vê % linha(s) de outra pessoa', n; END IF;
  v_ok := v_ok || '6 nem o Gestor vê a foto e o apelido dos outros'::text;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  PERFORM public.preferencias_apps_salvar_apelido('');
  PERFORM public.preferencias_apps_salvar_foto(NULL);
  IF NOT EXISTS (SELECT 1 FROM public.preferencias_apps WHERE apelido IS NULL AND foto IS NULL) THEN RAISE EXCEPTION '7 falhou'; END IF;
  v_ok := v_ok || '7 remover apelido e foto'::text;

  PERFORM set_config('role', 'anon', true);
  BEGIN
    PERFORM public.preferencias_apps_salvar_apelido('x');
    RAISE EXCEPTION '8 falhou: anônimo executou a função';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('role', 'postgres', true);
  v_ok := v_ok || '8 sem login, recusado'::text;
  RAISE EXCEPTION 'RESULTADO: % grupos ok: %', array_length(v_ok, 1), array_to_string(v_ok, ' | ');
END $$;
