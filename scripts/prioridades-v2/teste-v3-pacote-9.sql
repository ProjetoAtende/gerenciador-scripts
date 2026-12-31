-- Teste do Pacote 9 da v3 (migration 20270102100000): Escala de Atendentes.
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
CREATE FUNCTION pg_temp.mexer(p text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN EXECUTE p; END $$;
CREATE FUNCTION pg_temp.pessoa(p text) RETURNS bigint LANGUAGE sql SECURITY DEFINER AS $$ SELECT id FROM public.escala_at_pessoas WHERE usuario_id = pg_temp.uid(p) $$;
CREATE FUNCTION pg_temp.conta(p text, d date) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT NOT fora @> d FROM public.escala_at_pessoas WHERE usuario_id = pg_temp.uid(p) $$;
CREATE FUNCTION pg_temp.util(d date, passo int) RETURNS date LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN WHILE public.escala_at_sem_expediente(d) LOOP d := d + passo; END LOOP; RETURN d; END $$;
DO $$
DECLARE
  h date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  u date := pg_temp.util((now() AT TIME ZONE 'America/Sao_Paulo')::date, -1);
  f date; r jsonb; x record; t text; a bigint; b bigint; v_id bigint; v_ok text[] := '{}';
BEGIN
  DELETE FROM public.escala_at_eventos; DELETE FROM public.escala_at_pessoas; DELETE FROM public.escala_at_atendimentos; DELETE FROM public.escala_at_historico;
  DELETE FROM public.escala_at_consultas; DELETE FROM public.escala_at_log_acessos;
  UPDATE public.escala_at_config SET equipe_id = (SELECT id FROM public.equipes WHERE nome = 'Atende'), minimo = NULL, iniciada_em = NULL;
  UPDATE public.users SET equipe_id = (SELECT id FROM public.equipes WHERE nome = 'Atende') WHERE email LIKE '%.teste@example.com';
  f := pg_temp.util(h + 40, 1);
  -- Gestor com UPJ vinculada no perfil (migration 20270102120000): continua na equipe.
  UPDATE public.prioridades_usuarios_perfil SET upj_id = (SELECT id FROM public.prioridades_upjs ORDER BY codigo LIMIT 1) WHERE usuario_id = pg_temp.uid('gestor');

  -- 1. Papéis: só o Gestor
  FOR x IN SELECT * FROM (VALUES ('conferente'), ('atendente'), ('coord.upj9'), ('analista.upj9')) v(q) LOOP
    PERFORM pg_temp.como(x.q); PERFORM pg_temp.nao(public.escala_at_dados(), x.q || ' lendo');
    PERFORM pg_temp.nao(public.escala_at_lancar(NULL, ARRAY[1], 'falta', u, NULL, NULL, NULL), x.q || ' lançando');
    PERFORM pg_temp.nao(public.escala_at_liberar(pg_temp.uid(x.q)), x.q || ' liberando a si mesmo');
    PERFORM pg_temp.nao(public.escala_at_historico_listar(), x.q || ' no histórico');
  END LOOP;
  PERFORM pg_temp.como('gestor'); r := public.escala_at_dados(); PERFORM pg_temp.igual(r->>'papel', 'gestor', 'papel');
  a := pg_temp.pessoa('atendente'); b := pg_temp.pessoa('atendente2');
  IF a IS NULL OR b IS NULL THEN RAISE EXCEPTION 'equipe não carregada: %', r->'pessoas'; END IF;
  PERFORM pg_temp.igual(pg_temp.pessoa('coord.upj9'), NULL::bigint, 'UPJ fora da equipe');
  IF pg_temp.pessoa('gestor') IS NULL THEN RAISE EXCEPTION 'gestor com UPJ ficou fora da equipe'; END IF;
  PERFORM pg_temp.igual(pg_temp.conta('atendente', h - 100), true, 'equipe inicial conta no passado');
  v_ok := v_ok || '1 papéis'::text;

  -- 2. Eventos: validações, choque e tudo ou nada
  PERFORM pg_temp.sim(public.escala_at_lancar(NULL, ARRAY[a, b], 'expediente', '2026-01-05', NULL, 540, 1020), 'expediente');
  PERFORM pg_temp.nao(public.escala_at_lancar(NULL, ARRAY[a], 'expediente', '2026-01-05', NULL, 600, 1080), 'expediente repetido no dia');
  PERFORM pg_temp.sim(public.escala_at_lancar(NULL, ARRAY[a], 'expediente', h + 10, h + 12, 600, 1080), 'expediente temporário');
  PERFORM pg_temp.sim(public.escala_at_lancar(NULL, ARRAY[a], 'ferias', f, f + 5, NULL, NULL), 'férias');
  PERFORM pg_temp.nao(public.escala_at_lancar(NULL, ARRAY[a, b], 'licenca', f + 5, f + 9, NULL, NULL), 'licença sobre férias');
  PERFORM pg_temp.igual((SELECT count(*) FROM jsonb_array_elements(public.escala_at_dados()->'eventos') e WHERE e->>'tipo' = 'licenca'), 0::bigint, 'tudo ou nada');
  PERFORM pg_temp.nao(public.escala_at_lancar(NULL, ARRAY[a], 'consulta', f, NULL, 600, 660), 'consulta nas férias');
  PERFORM pg_temp.nao(public.escala_at_lancar(NULL, ARRAY[a], 'ferias', h, NULL, NULL, NULL), 'férias sem término');
  PERFORM pg_temp.nao(public.escala_at_lancar(NULL, ARRAY[a], 'ferias', h, h - 1, NULL, NULL), 'término antes');
  PERFORM pg_temp.nao(public.escala_at_lancar(NULL, ARRAY[a], 'consulta', u, NULL, 660, 600), 'horas trocadas');
  PERFORM pg_temp.nao(public.escala_at_lancar(NULL, ARRAY[a], 'consulta', u, NULL, 60, 600), 'hora fora');
  PERFORM pg_temp.nao(public.escala_at_lancar(NULL, ARRAY[a], 'atraso', u, NULL, NULL, NULL), 'atraso sem hora');
  PERFORM pg_temp.nao(public.escala_at_lancar(NULL, ARRAY[a], 'falta', date '2027-01-09', NULL, NULL, NULL), 'falta no sábado');
  PERFORM pg_temp.nao(public.escala_at_lancar(NULL, ARRAY[a], 'folga', u, u, NULL, NULL), 'tipo inventado');
  PERFORM pg_temp.nao(public.escala_at_lancar(NULL, '{}', 'falta', u, NULL, NULL, NULL), 'sem pessoa');
  PERFORM pg_temp.nao(public.escala_at_lancar(NULL, ARRAY[-1], 'falta', u, NULL, NULL, NULL), 'pessoa inexistente');
  PERFORM pg_temp.sim(public.escala_at_lancar(NULL, ARRAY[a], 'atraso', u, NULL, 1, 600), 'atraso');
  PERFORM pg_temp.nao(public.escala_at_lancar(NULL, ARRAY[a], 'atraso', u, NULL, NULL, 660), 'dois atrasos');
  PERFORM pg_temp.sim(public.escala_at_lancar(NULL, ARRAY[a], 'consulta', u, NULL, 840, 900), 'consulta no dia do atraso');
  SELECT (e->>'id')::bigint INTO v_id FROM jsonb_array_elements(public.escala_at_dados()->'eventos') e WHERE e->>'tipo' = 'ferias';
  PERFORM pg_temp.nao(public.escala_at_lancar(v_id, ARRAY[a], 'ferias', f, f + 5, NULL, NULL), 'nada mudou');
  PERFORM pg_temp.nao(public.escala_at_lancar(v_id, ARRAY[b], 'ferias', f, f + 6, NULL, NULL), 'trocar pessoa');
  PERFORM pg_temp.sim(public.escala_at_lancar(v_id, ARRAY[a], 'ferias', f, f + 6, NULL, NULL), 'alterar');
  v_ok := v_ok || '2 eventos'::text;

  -- 3. Quem conta
  PERFORM pg_temp.sim(public.escala_at_contar(b, false, false), 'não conta de hoje em diante');
  PERFORM pg_temp.igual(pg_temp.conta('atendente2', h - 1), true, 'passado mantido'); PERFORM pg_temp.igual(pg_temp.conta('atendente2', h), false, 'hoje fora');
  PERFORM pg_temp.sim(public.escala_at_contar(b, true, false), 'volta'); PERFORM pg_temp.igual(pg_temp.conta('atendente2', h), true, 'voltou');
  PERFORM pg_temp.sim(public.escala_at_contar(b, false, true), 'nunca atendeu'); PERFORM pg_temp.igual(pg_temp.conta('atendente2', h - 50), false, 'fora do passado');
  PERFORM pg_temp.sim(public.escala_at_contar(b, true, true), 'foi engano');
  PERFORM pg_temp.mexer($x$UPDATE public.escala_at_config SET iniciada_em = iniciada_em - 30$x$);
  PERFORM pg_temp.mexer($x$UPDATE public.users SET ativo = false WHERE email = 'atendente2.teste@example.com'$x$); PERFORM public.escala_at_dados();
  PERFORM pg_temp.igual(pg_temp.conta('atendente2', h), false, 'saiu da equipe'); PERFORM pg_temp.igual(pg_temp.conta('atendente2', h - 1), true, 'quem saiu continua no passado');
  PERFORM pg_temp.nao(public.escala_at_contar(b, true, false), 'contar quem saiu');
  PERFORM pg_temp.mexer($x$UPDATE public.users SET ativo = true WHERE email = 'atendente2.teste@example.com'$x$); PERFORM public.escala_at_dados();
  PERFORM pg_temp.igual(pg_temp.conta('atendente2', h), true, 'voltou à equipe');
  PERFORM pg_temp.mexer($x$DELETE FROM public.escala_at_pessoas WHERE usuario_id = pg_temp.uid('conferente')$x$); PERFORM public.escala_at_dados();
  PERFORM pg_temp.igual(pg_temp.conta('conferente', h - 1), false, 'quem chegou depois não conta antes'); PERFORM pg_temp.igual(pg_temp.conta('conferente', h), true, 'conta desde a chegada');
  v_ok := v_ok || '3 quem conta'::text;

  -- 4. Mínimo e atendimentos
  PERFORM pg_temp.sim(public.escala_at_configurar((public.escala_at_dados()->>'equipe')::uuid, 3), 'mínimo');
  PERFORM pg_temp.igual((public.escala_at_dados()->>'minimo')::int, 3, 'mínimo gravado');
  PERFORM pg_temp.nao(public.escala_at_configurar(NULL, 3), 'sem equipe'); PERFORM pg_temp.nao(public.escala_at_configurar((public.escala_at_dados()->>'equipe')::uuid, 0), 'mínimo zero');
  PERFORM pg_temp.sim(public.escala_at_salvar_atendimentos(jsonb_build_array(jsonb_build_object('dia', u, 'v', 180, 'p', 0))), 'atendimentos');
  PERFORM pg_temp.nao(public.escala_at_salvar_atendimentos(jsonb_build_array(jsonb_build_object('dia', u, 'v', 180, 'p', 0))), 'atendimentos iguais');
  PERFORM pg_temp.nao(public.escala_at_salvar_atendimentos(jsonb_build_array(jsonb_build_object('dia', u, 'v', 180, 'p', NULL))), 'só um balcão');
  PERFORM pg_temp.nao(public.escala_at_salvar_atendimentos(jsonb_build_array(jsonb_build_object('dia', h + 1, 'v', 1, 'p', 1))), 'dia futuro');
  PERFORM pg_temp.nao(public.escala_at_salvar_atendimentos(jsonb_build_array(jsonb_build_object('dia', '2026-10-10', 'v', 1, 'p', 1))), 'sábado');
  PERFORM pg_temp.nao(public.escala_at_salvar_atendimentos('[{"dia":"x","v":1,"p":1}]'), 'data inválida');
  PERFORM pg_temp.igual(public.escala_at_dados()->'atendimentos'->(u::text), '[180, 0]'::jsonb, 'atendimentos lidos');
  v_ok := v_ok || '4 mínimo e atendimentos'::text;

  -- 5. Consulta: vence o perfil de Gestor, não vê motivo nem grava
  PERFORM pg_temp.nao(public.escala_at_liberar(pg_temp.uid('gestor')), 'gestor rebaixando a si mesmo');
  PERFORM pg_temp.nao(public.escala_at_liberar(pg_temp.uid('analista.upj9')), 'liberar para a UPJ');
  PERFORM pg_temp.sim(public.escala_at_liberar(pg_temp.uid('conferente')), 'liberar');
  PERFORM pg_temp.igual(jsonb_array_length(public.escala_at_consultas_listar()), 1, 'lista de consulta');
  PERFORM pg_temp.como('conferente'); r := public.escala_at_dados(); PERFORM pg_temp.igual(r->>'papel', 'consulta', 'papel consulta');
  PERFORM pg_temp.igual((SELECT string_agg(DISTINCT e->>'tipo', ',' ORDER BY e->>'tipo') FROM jsonb_array_elements(r->'eventos') e), 'ausente,expediente', 'tipos sem motivo');
  IF r::text ~* '(ferias|licenca|atraso|falta|consulta")' AND r::text !~ '"papel": "consulta"' THEN RAISE EXCEPTION 'motivo vazou'; END IF;
  PERFORM pg_temp.igual((SELECT count(*) FROM jsonb_array_elements(r->'eventos') e WHERE e->>'tipo' = 'ausente' AND e->>'h2' = '600' AND e->>'h1' = '540'), 1::bigint, 'atraso sem se denunciar');
  PERFORM pg_temp.nao(public.escala_at_lancar(NULL, ARRAY[b], 'falta', u, NULL, NULL, NULL), 'consulta lançando'); PERFORM pg_temp.nao(public.escala_at_excluir(v_id), 'consulta excluindo');
  PERFORM pg_temp.nao(public.escala_at_historico_listar(), 'consulta no histórico'); PERFORM pg_temp.nao(public.escala_at_log_acessos_listar(), 'consulta no log');
  PERFORM pg_temp.nao(public.escala_at_salvar_atendimentos(jsonb_build_array(jsonb_build_object('dia', u, 'v', 1, 'p', 1))), 'consulta nos atendimentos');
  PERFORM pg_temp.nao(public.escala_at_contar(b, false, true), 'consulta mudando a equipe'); PERFORM pg_temp.nao(public.escala_at_configurar((r->>'equipe')::uuid, NULL), 'consulta no mínimo');
  PERFORM public.escala_at_registrar_acesso(); PERFORM public.escala_at_registrar_acesso();
  PERFORM pg_temp.como('gestor'); PERFORM pg_temp.igual(jsonb_array_length(public.escala_at_log_acessos_listar()->'acessos'), 1, 'um acesso a cada 30 minutos');
  PERFORM pg_temp.sim(public.escala_at_encerrar_consulta(pg_temp.uid('conferente')), 'encerrar');
  PERFORM pg_temp.como('conferente'); PERFORM pg_temp.nao(public.escala_at_dados(), 'ex-consulta lendo');
  v_ok := v_ok || '5 consulta'::text;

  -- 6. Exclusão e histórico
  PERFORM pg_temp.como('gestor'); PERFORM pg_temp.sim(public.escala_at_excluir(v_id), 'excluir'); PERFORM pg_temp.nao(public.escala_at_excluir(v_id), 'excluir de novo');
  PERFORM pg_temp.igual((SELECT count(*) FROM jsonb_array_elements(public.escala_at_dados()->'eventos') e WHERE e->>'tipo' = 'ferias'), 0::bigint, 'excluído some');
  r := public.escala_at_historico_listar(0, 200);
  FOREACH t IN ARRAY ARRAY['Lançado para', 'Alterado para', 'Excluído de', 'deixou de contar', 'Mínimo de Atendentes: 3', 'Virtual 180, Presencial 0', 'Consulta liberada'] LOOP
    IF r::text NOT LIKE '%' || t || '%' THEN RAISE EXCEPTION 'histórico sem: %', t; END IF;
  END LOOP;
  v_ok := v_ok || '6 exclusão e histórico'::text;

  -- 7. Tabelas e funções de apoio fechadas
  FOREACH t IN ARRAY ARRAY['SELECT count(*) FROM public.escala_at_eventos', 'SELECT count(*) FROM public.escala_at_historico', 'SELECT public.escala_at_sincronizar()', 'SELECT public.escala_at_anotar(''x'')'] LOOP
    BEGIN EXECUTE t; RAISE EXCEPTION USING ERRCODE = 'XX000', MESSAGE = 'acesso direto: ' || t; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
  PERFORM set_config('role', 'anon', true);
  BEGIN PERFORM public.escala_at_dados(); RAISE EXCEPTION USING ERRCODE = 'XX000', MESSAGE = 'anônimo leu'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('role', 'postgres', true);
  v_ok := v_ok || '7 acesso direto fechado'::text;

  -- 8. Dados da pessoa (migration 20270102110000)
  PERFORM pg_temp.como('gestor');
  PERFORM pg_temp.sim(public.escala_at_salvar_ficha(a, ' m 000123 ', ARRAY[3, 1, 1]::smallint[], ' UPJ  Modelo ', '02-29'), 'ficha');
  PERFORM pg_temp.igual((SELECT q - 'pessoa' FROM jsonb_array_elements(public.escala_at_fichas()->'fichas') q WHERE (q->>'pessoa')::bigint = a),
    '{"matricula": "M000123", "home": [1, 3], "origem": "UPJ Modelo", "aniversario": "02-29"}'::jsonb, 'ficha lida');
  PERFORM pg_temp.nao(public.escala_at_salvar_ficha(a, 'M000123', ARRAY[1, 3]::smallint[], 'UPJ Modelo', '02-29'), 'ficha igual');
  PERFORM pg_temp.nao(public.escala_at_salvar_ficha(a, 'M/1', NULL, NULL, NULL), 'matrícula inválida');
  PERFORM pg_temp.nao(public.escala_at_salvar_ficha(a, NULL, ARRAY[6]::smallint[], NULL, NULL), 'home no sábado');
  PERFORM pg_temp.nao(public.escala_at_salvar_ficha(a, NULL, ARRAY[1, NULL]::smallint[], NULL, NULL), 'home com vazio');
  PERFORM pg_temp.nao(public.escala_at_salvar_ficha(a, NULL, NULL, NULL, '1985-02-29'), 'data inexistente');
  PERFORM pg_temp.nao(public.escala_at_salvar_ficha(a, NULL, NULL, NULL, (h + 1)::text), 'nascido amanhã');
  PERFORM pg_temp.nao(public.escala_at_salvar_ficha(-1, 'M1', NULL, NULL, NULL), 'pessoa inexistente');
  r := public.escala_at_historico_listar(0, 1);
  IF r::text NOT LIKE '%alterados: matrícula, home office, unidade de origem, aniversário.%' OR r::text LIKE '%000123%' THEN RAISE EXCEPTION 'histórico da ficha: %', r; END IF;
  IF public.escala_at_dados()::text LIKE '%M000123%' THEN RAISE EXCEPTION 'ficha junto com a escala'; END IF;
  PERFORM pg_temp.sim(public.escala_at_liberar(pg_temp.uid('conferente')), 'liberar de novo');
  FOREACH t IN ARRAY ARRAY['conferente', 'atendente', 'coord.upj9'] LOOP
    PERFORM pg_temp.como(t); PERFORM pg_temp.nao(public.escala_at_fichas(), t || ' lendo ficha'); PERFORM pg_temp.nao(public.escala_at_salvar_ficha(a, 'M1', NULL, NULL, NULL), t || ' gravando ficha');
  END LOOP;
  BEGIN EXECUTE 'SELECT matricula FROM public.escala_at_pessoas'; RAISE EXCEPTION USING ERRCODE = 'XX000', MESSAGE = 'leitura direta da ficha'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('role', 'anon', true);
  BEGIN PERFORM public.escala_at_fichas(); RAISE EXCEPTION USING ERRCODE = 'XX000', MESSAGE = 'anônimo leu a ficha'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('role', 'postgres', true);
  v_ok := v_ok || '8 dados da pessoa'::text;
  RAISE EXCEPTION 'RESULTADO: tudo certo (%)', array_to_string(v_ok, '; ');
END $$;
