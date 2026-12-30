-- Teste do Pacote 4 da v3 (migration 20261230230000): Prazos das UPJs.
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
  a_ix uuid := pg_temp.uid('analista.upj9'); at2 uuid := pg_temp.uid('atendente2');
  r jsonb; x record; n bigint; t text; v_ok text[] := '{}';
BEGIN
  DELETE FROM public.prazos_correcoes; DELETE FROM public.prazos_informes; DELETE FROM public.prazos_observacoes;
  DELETE FROM public.prazos_informantes; DELETE FROM public.prazos_log_acessos;

  -- 1. Datas das contas
  FOR x IN SELECT * FROM (VALUES
    ('{"f":"emdia"}', '2027-03-10'), ('{"f":"data","data":"2026-12-07"}', '2026-12-07'), ('{"f":"mes","mes":"2026-11"}', '2026-11-01'),
    ('{"f":"quinzena","n":1,"mes":"2026-11"}', '2026-11-01'), ('{"f":"quinzena","n":2,"mes":"2027-02"}', '2027-02-16'),
    ('{"f":"semana","n":1,"mes":"2026-11"}', '2026-11-01'), ('{"f":"semana","n":4,"mes":"2027-02"}', '2027-02-22'),
    ('{"f":"semana","n":5,"mes":"2026-12"}', '2026-12-29'), ('{"f":"outros","txt":"  Feito   pelo Gabinete "}', NULL)) v(p, d) LOOP
    PERFORM pg_temp.igual(public.prazos_data_ref(public.prazos_normalizar(x.p::jsonb, '2027-03-10'), '2027-03-10')::text, x.d, 'conta de ' || x.p);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['{"f":"semana","n":5,"mes":"2027-02"}', '{"f":"semana","n":6,"mes":"2027-01"}', '{"f":"quinzena","n":3,"mes":"2027-01"}',
    '{"f":"quinzena","mes":"2027-01"}', '{"f":"data","data":"2027-02-30"}', '{"f":"data","data":"2027-03-11"}', '{"f":"mes","mes":"2027-04"}', '{"f":"mes","mes":"2027-13"}',
    '{"f":"data"}', '{"f":"outros","txt":" "}', '{"f":"xx"}', '{}', 'null'] LOOP
    BEGIN PERFORM public.prazos_normalizar(t::jsonb, '2027-03-10'); RAISE EXCEPTION USING ERRCODE = 'XX000', MESSAGE = 'aceitou ' || t;
    EXCEPTION WHEN raise_exception THEN NULL; END;
  END LOOP;
  v_ok := v_ok || '1 datas'::text;

  -- 2. Papéis
  FOR x IN SELECT * FROM (VALUES ('gestor', 'gestor', NULL::uuid), ('conferente', 'curador', NULL), ('atendente', 'atendente', NULL),
    ('coord.upj9', 'coordenador', ix), ('coord.upj6', 'coordenador', vi), ('analista.upj9', 'upj', ix)) v(q, p, u) LOOP
    PERFORM pg_temp.como(x.q); r := public.prazos_meu_acesso();
    PERFORM pg_temp.igual(r->>'papel', x.p, 'papel ' || x.q); PERFORM pg_temp.igual(r->>'upj_id', x.u::text, 'upj ' || x.q);
  END LOOP;
  v_ok := v_ok || '2 papéis'::text;

  -- 3. Quem informa
  FOREACH t IN ARRAY ARRAY['conferente', 'atendente', 'analista.upj9'] LOOP
    PERFORM pg_temp.como(t); PERFORM pg_temp.nao(public.prazos_informar(ix, '[{"item":"decurso","prazo":{"f":"emdia"}}]'), t || ' informar');
  END LOOP;
  PERFORM pg_temp.como('coord.upj6');
  PERFORM pg_temp.nao(public.prazos_informar(ix, '[{"item":"decurso","prazo":{"f":"emdia"}}]'), 'coord VI na UPJ IX');
  PERFORM pg_temp.sim(public.prazos_informar(vi, '[{"item":"decurso","prazo":{"f":"mes","mes":"2026-11"}}]', '{"obs":"Aviso da VI"}'), 'coord VI na própria');
  PERFORM pg_temp.como('gestor');
  PERFORM pg_temp.sim(public.prazos_informar(ix, '[{"item":"mle-exp","prazo":{"f":"data","data":"2026-12-01"}},{"item":"cumprimento","linhas":[
    {"plat":"SAJ","tipo":"Mandados","prazo":{"f":"data","data":"2026-10-15"}},{"plat":"Eproc","tipo":"Ofícios","prazo":{"f":"data","data":"2026-09-14"}},
    {"plat":"SAJ","tipo":"Cartas","prazo":{"f":"outros","txt":"Suspenso"}}]}]', '{"mle":"Nota"}'), 'gestor na IX');
  r := public.prazos_quadro();
  PERFORM pg_temp.igual((SELECT p->>'data_ref' FROM jsonb_array_elements(r->'prazos') p WHERE p->>'item' = 'cumprimento'), '2026-09-14', 'mais antigo das linhas');
  PERFORM pg_temp.igual(jsonb_array_length(r->'prazos'), 3, 'gestor vê todas as UPJs');
  v_ok := v_ok || '3 quem informa e desdobramentos'::text;

  -- 4. Tudo ou nada, repetição e formato
  PERFORM pg_temp.nao(public.prazos_informar(ix, '[{"item":"decurso","prazo":{"f":"emdia"}},{"item":"mle-conf","prazo":{"f":"data","data":"2099-01-01"}}]'), 'data futura');
  PERFORM pg_temp.nao(public.prazos_informar(ix, '[{"item":"decurso","prazo":{"f":"emdia"}},{"item":"decurso","prazo":{"f":"emdia"}}]'), 'item repetido');
  PERFORM pg_temp.nao(public.prazos_informar(ix, '[{"item":"xx","prazo":{"f":"emdia"}}]'), 'item inexistente');
  PERFORM pg_temp.nao(public.prazos_informar(ix, '[]', '{"mle":"Nota"}'), 'nada mudou');
  PERFORM pg_temp.nao(public.prazos_informar(ix, '[{"item":"decurso","linhas":[]}]'), 'sem linhas');
  PERFORM pg_temp.igual(jsonb_array_length(public.prazos_quadro()->'prazos'), 3, 'nada gravado nas recusas');
  v_ok := v_ok || '4 tudo ou nada'::text;

  -- 5. Cada UPJ só vê a própria; Atende vê todas; nome de quem informou não vai no quadro
  FOREACH t IN ARRAY ARRAY['coord.upj9', 'analista.upj9'] LOOP
    PERFORM pg_temp.como(t); r := public.prazos_quadro();
    PERFORM pg_temp.igual(jsonb_array_length(r->'prazos'), 2, t || ' quadro');
    IF r::text LIKE '%' || vi::text || '%' THEN RAISE EXCEPTION '% vê a UPJ VI', t; END IF;
  END LOOP;
  PERFORM pg_temp.como('atendente'); r := public.prazos_quadro();
  PERFORM pg_temp.igual(jsonb_array_length(r->'prazos'), 3, 'atendente');
  IF r::text LIKE '%Gustavo%' THEN RAISE EXCEPTION 'o quadro mostra quem informou'; END IF;
  v_ok := v_ok || '5 visibilidade'::text;

  -- 6. Designações
  PERFORM pg_temp.nao(public.prazos_designar(a_ix, ix, ARRAY['mle']), 'atendente designa');
  PERFORM pg_temp.como('coord.upj6');
  PERFORM pg_temp.nao(public.prazos_designar(a_ix, ix, ARRAY['mle']), 'coord VI designa na IX');
  PERFORM pg_temp.nao(public.prazos_designar(a_ix, vi, ARRAY['mle']), 'coord VI designa pessoa da IX');
  PERFORM pg_temp.como('coord.upj9');
  PERFORM pg_temp.nao(public.prazos_designar(at2, ix, ARRAY['mle']), 'coord designa Atendente');
  PERFORM pg_temp.nao(public.prazos_designar(a_ix, ix, ARRAY['xx']), 'categoria inexistente');
  PERFORM pg_temp.igual(jsonb_array_length(public.prazos_buscar_pessoas(vi, '')), 1, 'busca do Coordenador só na própria UPJ');
  PERFORM pg_temp.sim(public.prazos_designar(a_ix, ix, ARRAY['mle', 'mle', 'xx']), 'coord designa');
  PERFORM pg_temp.como('gestor');
  PERFORM pg_temp.nao(public.prazos_designar(at2, ix, ARRAY['mle']), 'gestor designa Atendente');
  PERFORM pg_temp.nao(public.prazos_designar(a_ix, vi, ARRAY['mle']), 'gestor designa em UPJ errada');
  PERFORM pg_temp.igual(public.prazos_buscar_pessoas(ix, '%%%'), '[]'::jsonb, 'curinga na busca');
  PERFORM pg_temp.como('analista.upj9'); r := public.prazos_meu_acesso();
  PERFORM pg_temp.igual(r->'categorias', '["mle"]'::jsonb, 'categorias');
  PERFORM pg_temp.sim(public.prazos_informar(ix, '[{"item":"mle-conf","prazo":{"f":"emdia"}}]', '{"mle":""}'), 'informante informa');
  PERFORM pg_temp.nao(public.prazos_informar(ix, '[{"item":"decurso","prazo":{"f":"emdia"}}]'), 'informante fora da categoria');
  PERFORM pg_temp.nao(public.prazos_informar(ix, '[]', '{"obs":"x"}'), 'informante em Observações Gerais');
  PERFORM pg_temp.nao(public.prazos_informar(vi, '[{"item":"mle-conf","prazo":{"f":"emdia"}}]'), 'informante em outra UPJ');
  IF public.prazos_quadro()->'observacoes' <> '[]'::jsonb THEN RAISE EXCEPTION 'observação vazia deveria sumir'; END IF;
  v_ok := v_ok || '6 designações por categoria'::text;

  -- 7. Histórico e correção
  r := public.prazos_historico(vi);
  PERFORM pg_temp.igual((r->>'total')::int, 2, 'histórico do informante: só a categoria dele');
  n := (r->'informes'->0->>'id')::bigint;
  PERFORM pg_temp.nao(public.prazos_corrigir(n, '{"f":"mes","mes":"2026-10"}', 'teste'), 'informante corrige');
  PERFORM pg_temp.como('atendente'); PERFORM pg_temp.nao(public.prazos_historico(), 'histórico do atendente');
  PERFORM pg_temp.como('conferente'); PERFORM pg_temp.igual((public.prazos_historico()->>'total')::int, 4, 'curador');
  PERFORM pg_temp.nao(public.prazos_corrigir(n, '{"f":"mes","mes":"2026-10"}', 'teste'), 'curador corrige');
  PERFORM pg_temp.como('coord.upj6'); PERFORM pg_temp.igual((public.prazos_historico(ix)->>'total')::int, 1, 'coord VI só vê a própria');
  PERFORM pg_temp.nao(public.prazos_corrigir(n, '{"f":"mes","mes":"2026-10"}', 'teste'), 'coord VI corrige a IX');
  PERFORM pg_temp.como('coord.upj9');
  PERFORM pg_temp.nao(public.prazos_corrigir(n, '{"f":"mes","mes":"2026-10"}', ' '), 'sem motivo');
  PERFORM pg_temp.nao(public.prazos_corrigir(n, '{"f":"emdia"}', 'igual'), 'mesmo valor');
  PERFORM pg_temp.sim(public.prazos_corrigir(n, '{"f":"mes","mes":"2026-10"}', 'Mês trocado'), 'corrigir');
  PERFORM pg_temp.sim(public.prazos_corrigir(n, '{"f":"mes","mes":"2026-11"}', 'De novo'), 'corrigir de novo');
  r := public.prazos_historico(ix, 'mle', 0, 1);
  PERFORM pg_temp.igual(jsonb_array_length(r->'informes'), 1, 'página'); PERFORM pg_temp.igual((r->>'total')::int, 2, 'total da página');
  PERFORM pg_temp.igual(r->'informes'->0->'correcoes'->0->'antes'->>'mes', '2026-10', 'última correção');
  PERFORM pg_temp.igual(r->'informes'->0->'correcoes'->1->'antes'->>'f', 'emdia', 'primeira correção preservada');
  PERFORM pg_temp.igual(r->'informes'->0->>'data_ref', '2026-11-01', 'data das contas após corrigir');
  v_ok := v_ok || '7 histórico e correção'::text;

  -- 8. Encerrar designação, log e acesso direto
  PERFORM pg_temp.como('coord.upj6'); PERFORM pg_temp.nao(public.prazos_encerrar_designacao(a_ix), 'coord VI encerra na IX');
  PERFORM pg_temp.como('coord.upj9'); PERFORM pg_temp.sim(public.prazos_encerrar_designacao(a_ix), 'encerrar');
  PERFORM public.prazos_registrar_acesso(); PERFORM public.prazos_registrar_acesso();
  PERFORM pg_temp.nao(public.prazos_log_acessos_listar(), 'log do coordenador');
  PERFORM pg_temp.como('analista.upj9'); PERFORM pg_temp.igual(public.prazos_meu_acesso()->>'papel', 'upj', 'volta a só consultar');
  PERFORM pg_temp.nao(public.prazos_informar(ix, '[{"item":"mle-conf","prazo":{"f":"emdia"}}]'), 'ex-informante informa');
  PERFORM pg_temp.como('gestor'); PERFORM pg_temp.igual(jsonb_array_length(public.prazos_log_acessos_listar()->'acessos'), 1, 'log sem repetição');
  FOREACH t IN ARRAY ARRAY['prazos_informes', 'prazos_correcoes', 'prazos_observacoes', 'prazos_informantes', 'prazos_log_acessos'] LOOP
    BEGIN EXECUTE format('SELECT 1 FROM public.%I', t); RAISE EXCEPTION 'leu % direto', t;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
  PERFORM set_config('role', 'anon', true);
  BEGIN PERFORM public.prazos_quadro(); RAISE EXCEPTION 'anônimo leu o quadro'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('role', 'postgres', true);
  v_ok := v_ok || '8 encerramento, log e tabelas fechadas'::text;
  RAISE EXCEPTION 'RESULTADO: % grupos ok: %', array_length(v_ok, 1), array_to_string(v_ok, ' | ');
END $$;
