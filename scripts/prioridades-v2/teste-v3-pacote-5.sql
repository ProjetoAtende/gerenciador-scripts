-- Teste do Pacote 5 da v3 (migration 20261231120000): semanas da tela Gráficos.
-- SÓ no projeto de TESTES. Termina com um erro proposital ("RESULTADO"), que desfaz tudo.
CREATE FUNCTION pg_temp.uid(p text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM public.users WHERE email = p || '.teste@example.com' $$;
CREATE FUNCTION pg_temp.como(p text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
  PERFORM set_config('role', 'postgres', true);
  IF pg_temp.uid(p) IS NULL THEN RAISE EXCEPTION 'usuário de teste % não existe', p; END IF;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.uid(p), 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true); END $$;
CREATE FUNCTION pg_temp.sim(r jsonb, t text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
  IF COALESCE((r->>'sucesso')::boolean, false) IS NOT TRUE THEN RAISE EXCEPTION '% falhou: %', t, r; END IF; END $$;
CREATE FUNCTION pg_temp.nao(r jsonb, t text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
  IF COALESCE((r->>'sucesso')::boolean, true) IS NOT FALSE THEN RAISE EXCEPTION '% deveria ser recusado: %', t, r; END IF; END $$;
CREATE FUNCTION pg_temp.igual(a anyelement, b anyelement, t text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
  IF a IS DISTINCT FROM b THEN RAISE EXCEPTION '%: veio %, esperado %', t, a, b; END IF; END $$;
DO $$
DECLARE
  ix uuid := (SELECT id FROM public.prioridades_upjs WHERE codigo = 'FCC-11-15');
  vi uuid := (SELECT id FROM public.prioridades_upjs WHERE codigo = 'FCC-01-05');
  hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  sx date := public.prazos_sexta((now() AT TIME ZONE 'America/Sao_Paulo')::date);
  r jsonb; x record; t text; v_ok text[] := '{}';
BEGIN
  -- 1. Sexta-feira que fecha a semana (sábado e domingo já são da semana seguinte)
  FOR x IN SELECT * FROM (VALUES ('2027-01-18', '2027-01-22'), ('2027-01-21', '2027-01-22'), ('2027-01-22', '2027-01-22'),
    ('2027-01-23', '2027-01-29'), ('2027-01-24', '2027-01-29'), ('2026-12-28', '2027-01-01')) v(d, s) LOOP
    PERFORM pg_temp.igual(public.prazos_sexta(x.d::date), x.s::date, 'sexta de ' || x.d);
  END LOOP;
  v_ok := v_ok || '1 semanas'::text;

  DELETE FROM public.prazos_correcoes; DELETE FROM public.prazos_informes;
  INSERT INTO public.prazos_informes (upj_id, item, categoria, prazo, data_ref, informado_em, informado_por_nome)
  SELECT v.u, v.i, public.prazos_categoria_do_item(v.i), v.p::jsonb, public.prazos_data_ref(v.p::jsonb, v.d), (v.d + v.h::time) AT TIME ZONE 'America/Sao_Paulo', 'Teste'
  FROM (VALUES
    -- mesma semana: vale o último; segunda-feira às 23h30 ainda é segunda-feira
    (ix, 'decurso', '{"f":"data","data":"2026-01-01"}', sx - 18, '09:00'),
    (ix, 'decurso', jsonb_build_object('f', 'data', 'data', sx - 28)::text, sx - 18, '23:30'),
    (ix, 'decurso', '{"f":"emdia"}', sx - 7, '10:00'),
    (ix, 'mle-exp', '{"f":"outros","txt":"Suspenso"}', sx - 7, '10:00'),
    (vi, 'decurso', jsonb_build_object('f', 'data', 'data', sx - 20)::text, sx - 10, '10:00'),
    (vi, 'decurso', jsonb_build_object('f', 'data', 'data', sx - 900)::text, sx - 800, '10:00')) v(u, i, p, d, h);

  -- 2. Contas
  PERFORM pg_temp.como('gestor'); r := public.prazos_semanas(); PERFORM pg_temp.sim(r, 'gestor');
  PERFORM pg_temp.igual(r->>'hoje', hoje::text, 'hoje');
  PERFORM pg_temp.igual(jsonb_array_length(r->'pontos'), 4, 'um ponto por semana, sem os muito antigos');
  SELECT p INTO x FROM jsonb_array_elements(r->'pontos') p WHERE p->>'upj_id' = ix::text AND p->>'item' = 'decurso' AND p->>'semana' = (sx - 14)::text;
  PERFORM pg_temp.igual(x.p->>'dias', '10', 'conta até o dia do informe, não até a sexta-feira');
  PERFORM pg_temp.igual(x.p->>'dia', (sx - 18)::text, 'dia do informe');
  SELECT p INTO x FROM jsonb_array_elements(r->'pontos') p WHERE p->>'prazo' LIKE '%emdia%'; PERFORM pg_temp.igual(x.p->>'dias', '0', 'Em Dia');
  SELECT p INTO x FROM jsonb_array_elements(r->'pontos') p WHERE p->>'item' = 'mle-exp'; PERFORM pg_temp.igual(x.p->>'dias', NULL, 'Outros não vira número');
  PERFORM pg_temp.igual(jsonb_array_length(public.prazos_semanas(1)->'pontos'), 0, 'só a semana atual');
  PERFORM pg_temp.igual(jsonb_array_length(public.prazos_semanas(2)->'pontos'), 3, 'duas semanas');
  PERFORM pg_temp.igual(jsonb_array_length(public.prazos_semanas(99999)->'pontos'), 5, 'limite de três anos');
  IF r::text LIKE '%Teste%' THEN RAISE EXCEPTION 'mostra quem informou'; END IF;
  v_ok := v_ok || '2 contas'::text;

  -- 3. Quem vê
  PERFORM pg_temp.como('coord.upj9'); r := public.prazos_semanas(); PERFORM pg_temp.sim(r, 'coordenador IX');
  PERFORM pg_temp.igual(jsonb_array_length(r->'pontos'), 3, 'coordenador IX só a própria');
  IF r::text LIKE '%' || vi::text || '%' THEN RAISE EXCEPTION 'coordenador IX vê a UPJ VI'; END IF;
  PERFORM pg_temp.como('coord.upj6'); PERFORM pg_temp.igual(jsonb_array_length(public.prazos_semanas()->'pontos'), 1, 'coordenador VI só a própria');
  FOREACH t IN ARRAY ARRAY['conferente', 'atendente', 'analista.upj9'] LOOP
    PERFORM pg_temp.como(t); r := public.prazos_semanas(); PERFORM pg_temp.nao(r, t);
    IF r ? 'pontos' THEN RAISE EXCEPTION '% recebeu pontos', t; END IF;
  END LOOP;
  PERFORM pg_temp.como('coord.upj9'); PERFORM pg_temp.sim(public.prazos_designar(pg_temp.uid('analista.upj9'), ix, ARRAY['mle']), 'designar');
  PERFORM pg_temp.como('analista.upj9'); PERFORM pg_temp.nao(public.prazos_semanas(), 'informante');
  PERFORM set_config('role', 'anon', true);
  BEGIN PERFORM public.prazos_semanas(); RAISE EXCEPTION 'anônimo leu'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('role', 'postgres', true);
  v_ok := v_ok || '3 visibilidade'::text;
  RAISE EXCEPTION 'RESULTADO: % grupos ok: %', array_length(v_ok, 1), array_to_string(v_ok, ' | ');
END $$;
