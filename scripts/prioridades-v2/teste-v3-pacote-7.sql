-- Teste do Pacote 7 da v3 (migration 20261231200000): Contatos de Magistrados.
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
CREATE FUNCTION pg_temp.titular(v int, g text, d date) RETURNS jsonb LANGUAGE sql SECURITY DEFINER AS $$ SELECT public.contatos_titular(v, g, d) $$;
DO $$
DECLARE
  h date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  r jsonb; x record; t text; n bigint; v_id bigint; v_ok text[] := '{}';
  novo jsonb := '{"trat":"Dra.","nome":"Alice  Fictícia","responde":false,"email":"GabAlice@exemplo.jus.br","sala":"1230","dias":["QUA","SEG"],"obs":"","campos":[]}';
  sub jsonb := '{"trat":"Dr.","nome":"Rafael Substituto","emailTit":true,"salaTit":true,"dias":["TER"],"obs":"","crit":"","ini":"","fim":"","campos":[]}';
BEGIN
  DELETE FROM public.contatos_alteracoes; DELETE FROM public.contatos_substituicoes; DELETE FROM public.contatos_reportes;
  DELETE FROM public.contatos_historico; DELETE FROM public.contatos_curadores; DELETE FROM public.contatos_textos; DELETE FROM public.contatos_log_acessos;

  -- 1. Papéis
  FOR x IN SELECT * FROM (VALUES ('gestor', 'gestor'), ('conferente', 'atendente'), ('atendente', 'atendente'), ('coord.upj9', NULL), ('analista.upj9', NULL)) v(q, p) LOOP
    PERFORM pg_temp.como(x.q); r := public.contatos_dados(); PERFORM pg_temp.igual(r->>'papel', x.p, 'papel ' || x.q);
  END LOOP;
  PERFORM pg_temp.nao(r, 'analista da UPJ lendo os contatos');
  PERFORM pg_temp.nao(public.contatos_reportar(1, 'I', ARRAY['Sala'], 'texto de teste'), 'analista da UPJ reportando');
  v_ok := v_ok || '1 papéis'::text;

  -- 2. Designação
  PERFORM pg_temp.como('atendente'); PERFORM pg_temp.nao(public.contatos_designar(pg_temp.uid('atendente2')), 'atendente designando');
  PERFORM pg_temp.como('gestor');
  PERFORM pg_temp.nao(public.contatos_designar(pg_temp.uid('analista.upj9')), 'curador da UPJ');
  PERFORM pg_temp.nao(public.contatos_designar(pg_temp.uid('gestor')), 'gestor como curador');
  PERFORM pg_temp.sim(public.contatos_designar(pg_temp.uid('atendente2')), 'designar');
  PERFORM pg_temp.igual(jsonb_array_length(public.contatos_curadores_listar()), 1, 'curadores');
  PERFORM pg_temp.igual((SELECT count(*) FROM jsonb_array_elements(public.contatos_buscar_pessoas('')) p WHERE p->>'email' LIKE 'atendente2%'), 0::bigint, 'já designado some da busca');
  PERFORM pg_temp.como('atendente2'); PERFORM pg_temp.igual(public.contatos_dados()->>'papel', 'curador', 'papel do curador');
  PERFORM pg_temp.nao(public.contatos_designar(pg_temp.uid('atendente')), 'curador designando');
  PERFORM pg_temp.nao(public.contatos_salvar_textos('a', 'b'), 'curador nos textos');
  PERFORM pg_temp.nao(public.contatos_log_acessos_listar(), 'curador no log');
  v_ok := v_ok || '2 designação'::text;

  -- 3. Atualizar: cadastro, alteração parcial, agendada e correção no meio-tempo
  PERFORM pg_temp.sim(public.contatos_atualizar(5, h, jsonb_build_object('I', novo)), 'cadastro');
  PERFORM pg_temp.igual(pg_temp.titular(5, 'I', h)->>'email', 'gabalice@exemplo.jus.br', 'e-mail limpo');
  PERFORM pg_temp.igual(pg_temp.titular(5, 'I', h)->>'nome', 'Alice Fictícia', 'nome limpo');
  PERFORM pg_temp.igual(pg_temp.titular(5, 'I', h)->'dias', '["SEG","QUA"]'::jsonb, 'dias em ordem');
  PERFORM pg_temp.igual(pg_temp.titular(5, 'I', h - 1), NULL::jsonb, 'antes do cadastro');
  PERFORM pg_temp.nao(public.contatos_atualizar(5, h, jsonb_build_object('I', novo)), 'nada mudou');
  PERFORM pg_temp.sim(public.contatos_atualizar(5, h + 10, '{"I":{"sala":"1300"}}'), 'agendar sala');
  PERFORM pg_temp.sim(public.contatos_atualizar(5, h, '{"I":{"email":"novo@exemplo.jus.br","obs":"Nota"}}'), 'e-mail hoje');
  PERFORM pg_temp.igual(pg_temp.titular(5, 'I', h)->>'sala', '1230', 'sala hoje');
  PERFORM pg_temp.igual(pg_temp.titular(5, 'I', h + 10)->>'sala', '1300', 'sala no dia');
  PERFORM pg_temp.igual(pg_temp.titular(5, 'I', h + 10)->>'email', 'novo@exemplo.jus.br', 'agendada não desfaz a correção');
  SELECT (a->>'id')::bigint INTO v_id FROM jsonb_array_elements(public.contatos_dados()->'alteracoes') a WHERE a->>'inicio' = (h + 10)::text;
  PERFORM pg_temp.sim(public.contatos_cancelar_alteracao(v_id), 'cancelar agendada');
  PERFORM pg_temp.nao(public.contatos_cancelar_alteracao(v_id), 'cancelar de novo');
  PERFORM pg_temp.igual(pg_temp.titular(5, 'I', h + 10)->>'sala', '1230', 'sala depois do cancelamento');
  FOREACH t IN ARRAY ARRAY['{"I":{"email":"sem arroba"}}', '{"I":{"nome":""}}', '{"I":{"dias":["SAB"]}}', '{"III":{"sala":"1"}}', '{"I":{"xx":1}}', '{"II":{"sala":"1"}}',
    '{"I":{"campos":[{"r":"","v":"x"}]}}', '{"I":{"sala":"9"},"II":{"sala":"9"}}', '[]', 'null'] LOOP
    PERFORM pg_temp.nao(public.contatos_atualizar(5, h, t::jsonb), t);
  END LOOP;
  PERFORM pg_temp.igual(pg_temp.titular(5, 'I', h)->>'sala', '1230', 'tudo ou nada');
  PERFORM pg_temp.nao(public.contatos_atualizar(5, h - 1, '{"I":{"sala":"9"}}'), 'retroativa');
  PERFORM pg_temp.nao(public.contatos_atualizar(46, h, '{"I":{"sala":"9"}}'), 'Vara 46');
  PERFORM pg_temp.como('atendente'); PERFORM pg_temp.nao(public.contatos_atualizar(5, h, '{"I":{"sala":"9"}}'), 'atendente atualizando');
  v_ok := v_ok || '3 atualizar'::text;

  -- 4. Substituições
  PERFORM pg_temp.nao(public.contatos_substituir(NULL, 5, 'I', h, h + 5, jsonb_build_array(sub)), 'atendente substituindo');
  PERFORM pg_temp.como('atendente2');
  PERFORM pg_temp.sim(public.contatos_substituir(NULL, 5, 'I', h - 3, h + 5, jsonb_build_array(sub)), 'substituição');
  PERFORM pg_temp.nao(public.contatos_substituir(NULL, 5, 'I', h + 5, NULL, jsonb_build_array(sub)), 'choque no último dia');
  PERFORM pg_temp.sim(public.contatos_substituir(NULL, 5, 'I', h + 6, NULL, jsonb_build_array(sub)), 'seguinte sem término');
  PERFORM pg_temp.nao(public.contatos_substituir(NULL, 5, 'I', h + 300, h + 301, jsonb_build_array(sub)), 'choque com a sem término');
  PERFORM pg_temp.sim(public.contatos_substituir(NULL, 5, 'II', h, h, jsonb_build_array(sub)), 'outra vaga');
  PERFORM pg_temp.nao(public.contatos_substituir(NULL, 6, 'I', h, h - 1, jsonb_build_array(sub)), 'término antes');
  PERFORM pg_temp.nao(public.contatos_substituir(NULL, 6, 'I', h, h + 5, '[]'), 'sem substituto');
  PERFORM pg_temp.nao(public.contatos_substituir(NULL, 6, 'I', h, h + 5, jsonb_build_array(sub || '{"emailTit":false,"email":""}')), 'e-mail próprio vazio');
  PERFORM pg_temp.nao(public.contatos_substituir(NULL, 6, 'I', h, h + 5, jsonb_build_array(sub || jsonb_build_object('fim', (h + 6)::text))), 'substituto além da ausência');
  PERFORM pg_temp.nao(public.contatos_substituir(NULL, 6, 'I', h, h + 5, jsonb_build_array(sub || '{"ini":"2027-02-30"}')), 'data inexistente');
  PERFORM pg_temp.sim(public.contatos_substituir(NULL, 6, 'I', h - 9, h + 9, jsonb_build_array(sub || jsonb_build_object('fim', (h - 5)::text), sub || jsonb_build_object('nome', 'Lúcia Substituta', 'ini', (h - 4)::text, 'fim', (h + 4)::text, 'emailTit', false, 'email', 'l@exemplo.jus.br'),
    sub || jsonb_build_object('nome', 'Tiago Substituto', 'ini', (h + 5)::text))), 'múltipla');
  r := public.contatos_dados();
  SELECT (s->>'id')::bigint INTO v_id FROM jsonb_array_elements(r->'substituicoes') s WHERE s->>'vara' = '6';
  PERFORM pg_temp.sim(public.contatos_encerrar_substituicao(v_id), 'encerrar'); PERFORM pg_temp.nao(public.contatos_encerrar_substituicao(v_id), 'encerrar de novo');
  SELECT s INTO r FROM jsonb_array_elements(public.contatos_dados()->'substituicoes') s WHERE s->>'vara' = '6';
  PERFORM pg_temp.igual(r->>'fim', (h - 1)::text, 'fim ontem'); PERFORM pg_temp.igual(jsonb_array_length(r->'lista'), 2, 'quem não começou sai');
  PERFORM pg_temp.igual(r#>>'{lista,1,fim}', '', 'período próprio aparado');
  PERFORM pg_temp.nao(public.contatos_substituir(v_id, 6, 'I', h - 9, h + 9, jsonb_build_array(sub)), 'alterar encerrada');
  SELECT (s->>'id')::bigint INTO v_id FROM jsonb_array_elements(public.contatos_dados()->'substituicoes') s WHERE s->>'inicio' = (h - 3)::text;
  PERFORM pg_temp.nao(public.contatos_substituir(v_id, 5, 'I', h - 3, h + 6, jsonb_build_array(sub)), 'alterar com choque');
  PERFORM pg_temp.sim(public.contatos_substituir(v_id, 5, 'I', h - 3, h + 4, jsonb_build_array(sub)), 'alterar');
  PERFORM pg_temp.nao(public.contatos_substituir(v_id, 5, 'I', h - 3, h + 4, jsonb_build_array(sub)), 'alterar sem mudar');
  SELECT (s->>'id')::bigint INTO v_id FROM jsonb_array_elements(public.contatos_dados()->'substituicoes') s WHERE s->>'inicio' = (h + 6)::text;
  PERFORM pg_temp.sim(public.contatos_encerrar_substituicao(v_id), 'cancelar futura');
  PERFORM pg_temp.igual((SELECT count(*) FROM jsonb_array_elements(public.contatos_dados()->'substituicoes')), 3::bigint, 'cancelada some');
  v_ok := v_ok || '4 substituições'::text;

  -- 5. Reportes
  PERFORM pg_temp.como('atendente');
  PERFORM pg_temp.sim(public.contatos_reportar(5, 'I', ARRAY['Sala'], 'A sala mudou.'), 'reportar'); PERFORM pg_temp.sim(public.contatos_reportar(7, NULL, ARRAY['Outro'], 'Vara toda.'), 'reportar a Vara');
  PERFORM pg_temp.nao(public.contatos_reportar(5, 'I', ARRAY['xx'], 'A sala mudou.'), 'opção inexistente'); PERFORM pg_temp.nao(public.contatos_reportar(5, 'I', ARRAY['Sala'], 'oi'), 'texto curto');
  r := public.contatos_dados()->'reportes';
  PERFORM pg_temp.igual(jsonb_array_length(r), 2, 'atendente vê que há reporte'); PERFORM pg_temp.igual(r->0 ? 'por', false, 'sem o nome de quem reportou');
  PERFORM pg_temp.igual((SELECT count(*) FROM jsonb_array_elements(public.contatos_dados()->'substituicoes') s WHERE s->>'por' IS NOT NULL), 0::bigint, 'atendente não vê quem incluiu');
  PERFORM pg_temp.nao(public.contatos_fechar_reporte((r#>>'{0,id}')::bigint, 'dispensado', 'teste'), 'atendente fechando');
  PERFORM pg_temp.nao(public.contatos_historico_listar(), 'atendente no histórico');
  PERFORM pg_temp.como('gestor');
  PERFORM pg_temp.nao(public.contatos_fechar_reporte((r#>>'{0,id}')::bigint, 'dispensado', ''), 'sem justificativa');
  PERFORM pg_temp.sim(public.contatos_fechar_reporte((r#>>'{0,id}')::bigint, 'dispensado', 'Está certo.'), 'dispensar');
  PERFORM pg_temp.nao(public.contatos_fechar_reporte((r#>>'{0,id}')::bigint, 'corrigido', 'De novo.'), 'fechar de novo');
  PERFORM pg_temp.sim(public.contatos_atualizar(5, h, '{"I":{"sala":"1255"}}', (r#>>'{1,id}')::bigint), 'corrigir pelo reporte');
  PERFORM pg_temp.igual((SELECT count(*) FROM jsonb_array_elements(public.contatos_dados()->'reportes') q WHERE q->>'situacao' = 'aberto'), 0::bigint, 'nenhum aberto');
  v_ok := v_ok || '5 reportes'::text;

  -- 6. Histórico, textos e log
  r := public.contatos_historico_listar(5); PERFORM pg_temp.sim(r, 'histórico');
  PERFORM pg_temp.igual(r#>>'{registros,0,antes}' || '>' || (r#>>'{registros,0,agora}'), '1230>1255', 'antes e agora');
  PERFORM pg_temp.sim(public.contatos_salvar_textos('Aviso', 'Fontes'), 'textos'); PERFORM pg_temp.igual(public.contatos_dados()#>>'{textos,aviso}', 'Aviso', 'aviso');
  PERFORM pg_temp.sim(public.contatos_salvar_textos(NULL, NULL), 'restaurar'); PERFORM pg_temp.igual(public.contatos_dados()->>'textos', NULL::text, 'original');
  PERFORM public.contatos_registrar_acesso(); PERFORM public.contatos_registrar_acesso();
  PERFORM pg_temp.igual(jsonb_array_length(public.contatos_log_acessos_listar()->'acessos'), 1, 'um acesso a cada 30 minutos');
  PERFORM pg_temp.sim(public.contatos_encerrar_designacao(pg_temp.uid('atendente2')), 'encerrar designação');
  PERFORM pg_temp.como('atendente2'); PERFORM pg_temp.igual(public.contatos_dados()->>'papel', 'atendente', 'ex-curador');
  v_ok := v_ok || '6 histórico, textos e log'::text;

  -- 7. Tabelas e funções de apoio fechadas
  FOREACH t IN ARRAY ARRAY['SELECT count(*) FROM public.contatos_alteracoes', 'SELECT count(*) FROM public.contatos_reportes', 'SELECT public.contatos_titular(5, ''I'', now()::date)'] LOOP
    BEGIN EXECUTE t; RAISE EXCEPTION USING ERRCODE = 'XX000', MESSAGE = 'acesso direto: ' || t; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
  PERFORM set_config('role', 'anon', true);
  BEGIN PERFORM public.contatos_dados(); RAISE EXCEPTION USING ERRCODE = 'XX000', MESSAGE = 'anônimo leu'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('role', 'postgres', true);
  v_ok := v_ok || '7 acesso direto fechado'::text;
  RAISE EXCEPTION 'RESULTADO: tudo certo (%)', array_to_string(v_ok, '; ');
END $$;
