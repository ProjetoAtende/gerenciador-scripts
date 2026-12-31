-- Teste do Pacote 8 da v3 (migration 20270101100000): prazo da UPJ na Nova Anotação.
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
-- Informe com o dia escolhido.
CREATE FUNCTION pg_temp.informe(p_upj uuid, p_item text, p_ha int, p_prazo jsonb, p_linhas jsonb DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.prazos_informes (upj_id, item, categoria, prazo, linhas, data_ref, informado_em, informado_por_nome)
  VALUES (p_upj, p_item, public.prazos_categoria_do_item(p_item), p_prazo, p_linhas, public.prazos_data_ref(p_prazo, public.prazos_hoje() - p_ha), now() - make_interval(days => p_ha), 'Teste') $$;
CREATE FUNCTION pg_temp.dado(d date) RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('f', 'data', 'data', d) $$;
DO $$
DECLARE
  ix uuid := (SELECT id FROM public.prioridades_upjs WHERE codigo = 'FCC-11-15');
  vi uuid := (SELECT id FROM public.prioridades_upjs WHERE codigo = 'FCC-01-05');
  h date := public.prazos_hoje();
  r jsonb; x record; t text; id1 bigint; id0 bigint; v_ok text[] := '{}';
  base jsonb;
BEGIN
  DELETE FROM public.prazos_correcoes; DELETE FROM public.prazos_informes;
  PERFORM pg_temp.informe(ix, 'cumprimento', 9, pg_temp.dado(h - 5));  -- superado pelo de baixo
  PERFORM pg_temp.informe(ix, 'cumprimento', 3, pg_temp.dado(h - 60),
    jsonb_build_array(jsonb_build_object('plat', 'SAJ', 'tipo', '', 'prazo', pg_temp.dado(h - 60)), jsonb_build_object('plat', 'Eproc', 'tipo', '', 'prazo', pg_temp.dado(h - 40))));
  PERFORM pg_temp.informe(ix, 'pesquisas', 15, pg_temp.dado(h - 45));
  PERFORM pg_temp.informe(ix, 'decurso', 14, pg_temp.dado(h - 45));
  PERFORM pg_temp.informe(ix, 'sis-det', 3, '{"f":"outros","txt":"Feito pelo Gabinete"}');
  PERFORM pg_temp.informe(ix, 'mle-conf', 3, '{"f":"outros","txt":"Suspenso"}');
  PERFORM pg_temp.informe(ix, 'mle-exp', 3, '{"f":"emdia"}');
  PERFORM pg_temp.informe(vi, 'cumprimento', 3, pg_temp.dado(h - 60), jsonb_build_array(
    jsonb_build_object('plat', 'SAJ', 'tipo', 'Mandados', 'prazo', pg_temp.dado(h - 60)), jsonb_build_object('plat', 'Geral', 'tipo', 'Cartas', 'prazo', pg_temp.dado(h - 20)),
    jsonb_build_object('plat', 'Geral', 'tipo', 'Mandados', 'prazo', pg_temp.dado(h - 30))));
  PERFORM pg_temp.informe(vi, 'decurso', 3, pg_temp.dado(h - 30), jsonb_build_array(jsonb_build_object('plat', 'SAJ', 'tipo', '', 'prazo', pg_temp.dado(h - 30))));

  -- 1. A conta
  PERFORM pg_temp.como('atendente');
  FOR x IN SELECT * FROM (VALUES
    ('eproc: antes', ix, 'eproc', 'cumprimento', NULL, h - 41, 'passou', 1), ('eproc: mesmo dia', ix, 'eproc', 'cumprimento', NULL, h - 40, 'dentro', 0),
    ('eproc: depois', ix, 'eproc', 'cumprimento', NULL, h - 39, 'dentro', -1), ('saj usa o do saj', ix, 'saj', 'cumprimento', NULL, h - 41, 'dentro', -19),
    ('sistema desconhecido: mais antigo', ix, NULL, 'cumprimento', NULL, h - 41, 'dentro', -19), ('sem entrada', ix, 'eproc', 'cumprimento', NULL, NULL, 'falta', NULL),
    ('futura', ix, 'eproc', 'cumprimento', NULL, h + 1, 'falta', NULL), ('hoje', ix, 'eproc', 'cumprimento', NULL, h, 'dentro', -40),
    ('informe de 15 dias', ix, 'saj', 'pesquisas', NULL, h - 45, 'velho', 0), ('informe de 14 dias', ix, 'saj', 'decurso', NULL, h - 45, 'dentro', 0),
    ('antigo, mas passou', ix, 'saj', 'pesquisas', NULL, h - 46, 'passou', 1), ('gabinete', ix, 'saj', 'sis-det', NULL, NULL, 'gabinete', NULL),
    ('suspenso', ix, 'saj', 'mle-conf', NULL, NULL, 'texto', NULL), ('em dia: antes do informe', ix, 'saj', 'mle-exp', NULL, h - 4, 'passou', 1),
    ('em dia: no dia do informe', ix, 'saj', 'mle-exp', NULL, h - 3, 'dentro', 0), ('não informado', ix, 'saj', 'sis-an', NULL, h - 3, 'sem', NULL),
    ('outra', ix, 'saj', 'outra', NULL, NULL, 'outra', NULL), ('providência inválida', ix, 'saj', 'xyz', NULL, h - 3, 'falta', NULL), ('sem UPJ', NULL, 'saj', 'cumprimento', NULL, h - 90, 'falta', NULL),
    ('por tipo: pergunta', vi, 'saj', 'cumprimento', NULL, h - 41, 'falta_tipo', NULL), ('por tipo: próprio sistema', vi, 'saj', 'cumprimento', 'Mandados', h - 41, 'dentro', -19),
    ('por tipo: geral', vi, 'eproc', 'cumprimento', 'Mandados', h - 41, 'passou', 11), ('por tipo: cartas', vi, 'saj', 'cumprimento', 'Cartas', h - 41, 'passou', 21),
    ('por tipo: nenhum', vi, 'saj', 'cumprimento', '*', h - 41, 'sem', NULL), ('por tipo: desconhecido', vi, 'saj', 'cumprimento', 'Ofícios', h - 41, 'falta_tipo', NULL),
    ('só o outro sistema informado', vi, 'eproc', 'decurso', NULL, h - 41, 'sem', NULL)) v(nome, upj, plat, item, tipo, entrada, e, dias) LOOP
    r := public.prioridades_v2_conferir_prazo(x.upj, x.plat, jsonb_build_object('item', x.item, 'tipo', x.tipo, 'entrada', x.entrada));
    PERFORM pg_temp.sim(r, x.nome);
    PERFORM pg_temp.igual(r->'conta'->>'e', x.e, x.nome);
    PERFORM pg_temp.igual((r->'conta'->>'dias')::int, x.dias, x.nome || ' (dias)');
  END LOOP;
  PERFORM pg_temp.igual(public.prioridades_v2_conferir_prazo(ix, 'saj', '{"item":"cumprimento","entrada":"2026-02-30"}')->'conta'->>'e', 'falta', 'data inexistente');
  v_ok := v_ok || '1 a conta (27 casos)'::text;

  -- 2. Quem consulta
  FOREACH t IN ARRAY ARRAY['atendente', 'gestor', 'conferente'] LOOP
    PERFORM pg_temp.como(t); PERFORM pg_temp.sim(public.prioridades_v2_conferir_prazo(ix, 'saj', '{}'), t); END LOOP;
  FOREACH t IN ARRAY ARRAY['coord.upj9', 'analista.upj9'] LOOP
    PERFORM pg_temp.como(t); PERFORM pg_temp.nao(public.prioridades_v2_conferir_prazo(ix, 'saj', '{}'), t); END LOOP;
  BEGIN PERFORM public.prioridades_v2_avaliar_prazo(ix, 'saj', '{}'); RAISE EXCEPTION USING ERRCODE = 'XX000', MESSAGE = 'função interna aberta';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  v_ok := v_ok || '2 só o TJSP Atende consulta'::text;

  -- 3. Envio pelo Atendente
  base := jsonb_build_object('processo', '99001013920268260100', 'upj_id', ix, 'vara', 13, 'plataforma', 'eproc', 'tipo_solicitante', 'autor-exequente', 'categoria', 'expedicao',
    'tipo_prioridade', 'prazo-excedido', 'evento_folha', '12', 'descricao_prioridade', 'Teste automático do Pacote 8.');
  PERFORM pg_temp.como('atendente');
  PERFORM pg_temp.nao(public.prioridades_v2_criar_anotacao(base || jsonb_build_object('prazo_upj', jsonb_build_object('item', 'cumprimento', 'entrada', h - 40))), 'dentro');
  PERFORM pg_temp.nao(public.prioridades_v2_criar_anotacao(base || jsonb_build_object('prazo_upj', jsonb_build_object('item', 'cumprimento', 'entrada', h - 40, 'excecao', 'quero'))), 'Atendente com exceção');
  PERFORM pg_temp.nao(public.prioridades_v2_criar_anotacao(base || '{"prazo_upj":{"item":"sis-det"}}'), 'gabinete');
  PERFORM pg_temp.nao(public.prioridades_v2_criar_anotacao(base || '{"prazo_upj":{}}'), 'vazio');
  PERFORM pg_temp.nao(public.prioridades_v2_criar_anotacao(base || '{"prazo_upj":null}'), 'nulo');
  r := public.prioridades_v2_criar_anotacao(base || jsonb_build_object('prazo_upj', jsonb_build_object('item', 'cumprimento', 'entrada', h - 41, 'excecao', 'ignorada')));
  PERFORM pg_temp.sim(r, 'passou'); id1 := (r->>'anotacao_id')::bigint; id0 := id1;
  SELECT a.prazo_upj, a.prazo_excecao INTO x FROM public.prioridades_anotacoes a WHERE a.id = id1;
  PERFORM pg_temp.igual(x.prazo_upj->>'e' || (x.prazo_upj->>'dias') || (x.prazo_upj->>'plat') || (x.prazo_upj->>'entrada'), 'passou1Eproc' || (h - 41)::text, 'registro');
  PERFORM pg_temp.igual(x.prazo_excecao, NULL::text, 'exceção só quando precisa');
  PERFORM pg_temp.sim(public.prioridades_v2_criar_anotacao(base || '{"prazo_upj":{"item":"sis-an"}}'), 'sem prazo informado segue');
  PERFORM pg_temp.sim(public.prioridades_v2_criar_anotacao(base), 'tela anterior ainda envia');
  r := public.prioridades_v2_criar_anotacao(base || '{"tipo_prioridade":"tutela-urgencia","prazo_upj":{"item":"sis-det"}}');
  PERFORM pg_temp.sim(r, 'outro tipo ignora a conferência');
  PERFORM pg_temp.como('gestor'); PERFORM set_config('role', 'postgres', true);
  PERFORM pg_temp.igual((SELECT a.prazo_upj FROM public.prioridades_anotacoes a WHERE a.id = (r->>'anotacao_id')::bigint), NULL::jsonb, 'outro tipo não grava');
  SELECT q.conteudo INTO t FROM public.prioridades_anotacoes_historico q WHERE q.anotacao_id = id1 AND q.conteudo LIKE 'Prazo da UPJ%';
  IF t IS NULL OR t NOT LIKE '%Cumprimento Geral. Entrada%' || to_char(h - 41, 'DD/MM/YYYY') || '%' || to_char(h - 40, 'DD/MM/YYYY') || '%' THEN RAISE EXCEPTION 'histórico: %', t; END IF;
  v_ok := v_ok || '3 envio do Atendente e registro'::text;

  -- 4. Exceção do Gestor
  PERFORM pg_temp.como('gestor');
  PERFORM pg_temp.nao(public.prioridades_v2_criar_anotacao(base || jsonb_build_object('prazo_upj', jsonb_build_object('item', 'cumprimento', 'entrada', h - 40, 'excecao', '  '))), 'Gestor sem justificativa');
  r := public.prioridades_v2_criar_anotacao(base || jsonb_build_object('prazo_upj', jsonb_build_object('item', 'cumprimento', 'entrada', h - 40, 'excecao', ' Combinado com a UPJ ')));
  PERFORM pg_temp.sim(r, 'Gestor com justificativa');
  PERFORM pg_temp.igual((SELECT a.prazo_excecao FROM public.prioridades_anotacoes a WHERE a.id = (r->>'anotacao_id')::bigint), 'Combinado com a UPJ', 'justificativa');
  PERFORM pg_temp.sim(public.prioridades_v2_criar_anotacao(base || '{"prazo_upj":{"item":"sis-det","excecao":"Gabinete pediu"}}'), 'Gestor, gabinete');
  id1 := (r->>'anotacao_id')::bigint;
  PERFORM pg_temp.igual(public.prioridades_v2_consultar(id1)->'anotacao'->>'prazo_excecao', 'Combinado com a UPJ', 'o Gestor consulta a justificativa');
  PERFORM pg_temp.como('coord.upj9');
  r := public.prioridades_v2_consultar(id1);
  PERFORM pg_temp.sim(r, 'UPJ consulta');
  IF r->'anotacao'->>'prazo_excecao' IS NOT NULL OR r->'anotacao'->'prazo_upj'->>'e' IS DISTINCT FROM 'dentro' THEN RAISE EXCEPTION 'consulta da UPJ: %', r; END IF;
  PERFORM pg_temp.como('gestor');
  v_ok := v_ok || '4 exceção só do Gestor, com justificativa'::text;

  -- 5. Conferência: igual mantém; outra UPJ ou outro tipo apaga
  id1 := id0;
  PERFORM pg_temp.sim(public.prioridades_v2_conferir(id1, 'aprovar', NULL, false, false, NULL, '{"evento_folha":"13"}'), 'aprovar');
  IF (SELECT a.prazo_upj FROM public.prioridades_anotacoes a WHERE a.id = id1) IS NULL THEN RAISE EXCEPTION 'a aprovação apagou o registro'; END IF;
  PERFORM pg_temp.como('coord.upj9');
  IF (SELECT a.prazo_upj->>'e' FROM public.prioridades_anotacoes a WHERE a.id = id1) IS DISTINCT FROM 'passou' THEN RAISE EXCEPTION 'a UPJ não vê o registro'; END IF;
  FOREACH t IN ARRAY ARRAY['{"tipo_prioridade":"tutela-urgencia"}', jsonb_build_object('upj_id', vi, 'vara', '3')::text] LOOP
    PERFORM pg_temp.como('atendente');
    r := public.prioridades_v2_criar_anotacao(base || jsonb_build_object('prazo_upj', jsonb_build_object('item', 'cumprimento', 'entrada', h - 41)));
    PERFORM pg_temp.sim(r, 'preparo'); id1 := (r->>'anotacao_id')::bigint;
    PERFORM pg_temp.como('gestor');
    PERFORM pg_temp.sim(public.prioridades_v2_conferir(id1, 'aprovar', NULL, false, false, NULL, t::jsonb), 'aprovar com ' || t);
    PERFORM pg_temp.igual((SELECT a.prazo_upj FROM public.prioridades_anotacoes a WHERE a.id = id1), NULL::jsonb, 'registro depois de ' || t);
  END LOOP;
  v_ok := v_ok || '5 conferência'::text;

  -- 6. Contatos: Atendente vê; UPJ não
  PERFORM pg_temp.como('atendente'); PERFORM pg_temp.sim(public.contatos_dados(), 'contatos do Atendente');
  PERFORM pg_temp.como('coord.upj9'); PERFORM pg_temp.nao(public.contatos_dados(), 'contatos da UPJ');
  v_ok := v_ok || '6 contatos só do TJSP Atende'::text;

  -- 7. Textos do histórico
  PERFORM set_config('role', 'postgres', true);
  FOR x IN SELECT * FROM (VALUES ('{"f":"emdia"}', 'Em Dia'), ('{"f":"mes","mes":"2026-03"}', 'março/2026'), ('{"f":"quinzena","n":2,"mes":"2026-12"}', '2.ª quinzena de dezembro/2026'),
    ('{"f":"semana","n":1,"mes":"2027-01"}', '1.ª semana de janeiro/2027'), ('{"f":"data","data":"2026-12-07"}', '07/12/2026'), ('{"f":"outros","txt":"Suspenso"}', 'Suspenso')) v(p, d) LOOP
    PERFORM pg_temp.igual(public.prazos_texto(x.p::jsonb), x.d, 'texto'); END LOOP;
  v_ok := v_ok || '7 textos'::text;

  RAISE EXCEPTION E'RESULTADO: TODOS OS % GRUPOS PASSARAM (nada foi gravado)\n- %', array_length(v_ok, 1), array_to_string(v_ok, E'\n- ');
END $$;
