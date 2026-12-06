-- Teste do Pacote C (migration 20261206100000): listas e contadores no servidor.
-- SÓ no projeto de TESTES:
--
--   node_modules/supabase/bin/supabase db query --linked -f scripts/prioridades-v2/teste-pacote-c.sql
--
-- Cria 3.000 anotações fictícias, confere com cada perfil de teste (seed-testes.mjs)
-- que o número do painel é igual ao total da lista, e termina com um erro
-- proposital ("RESULTADO: ..."), que DESFAZ tudo.

DO $$
DECLARE
  v_ok text[] := ARRAY[]::text[];
  v_u record;
  v_c record;
  v_r jsonb;
  v_n integer;
  v_total integer;
  v_vis integer;
  v_ids bigint[];
  v_pag jsonb;
  v_off integer;
  v_t0 timestamptz;
  v_ms_cont numeric;
  v_ms_lista numeric;
  v_upj9 uuid := (SELECT id FROM public.prioridades_upjs WHERE codigo = 'FCC-11-15');
  v_upj6 uuid := (SELECT id FROM public.prioridades_upjs WHERE codigo = 'FCC-01-05');
  v_gestor uuid := (SELECT id FROM public.users WHERE email = 'gestor.teste@example.com');
  v_conf uuid := (SELECT id FROM public.users WHERE email = 'conferente.teste@example.com');
  v_atd uuid := (SELECT id FROM public.users WHERE email = 'atendente.teste@example.com');
  v_atd2 uuid := (SELECT id FROM public.users WHERE email = 'atendente2.teste@example.com');
  v_especial bigint;
  v_rot jsonb;
  v_status public.prioridades_status[] := ARRAY['gestor-conferencia', 'gestor-devolvida', 'gestor-rejeitada', 'upj-pendente',
    'upj-analisada', 'upj-devolvida', 'upj-resolvida', 'upj-rejeitada']::public.prioridades_status[];
  v_cats text[] := ARRAY['mle', 'sisbajud', 'pesquisas', 'cadastro', 'expedicao', 'movimentacao', 'publicacao', 'audiencias'];
BEGIN
  -- ── Preparo: 3.000 anotações variadas (como postgres, sem RLS) ──
  INSERT INTO public.prioridades_anotacoes (
    status, criador_id, criador_nome, criador_perfil, data_anotacao, processo, vara, upj_id,
    tipo_solicitante, tipo_prioridade, evento_folha, descricao_prioridade, reiterada, urgentissimo, urgentissimo_auto,
    categoria, conferente_vinculado_id, conferido_por_id, analista_vinculado_id)
  SELECT
    v_status[1 + (g % 8)],
    CASE WHEN g % 3 = 0 THEN v_atd WHEN g % 3 = 1 THEN v_atd2 ELSE v_gestor END,
    'Teste Pacote C', 'atendente', now() - (g || ' minutes')::interval,
    lpad((4000000 + g)::text, 7, '0') || '1120268260100',
    CASE WHEN g % 2 = 0 THEN 11 + (g % 5) ELSE 1 + (g % 5) END,
    CASE WHEN g % 17 = 0 THEN NULL WHEN g % 2 = 0 THEN v_upj9 ELSE v_upj6 END,
    'autor-exequente', 'prazo-excedido', '1', 'Anotação fictícia do teste do Pacote C n. ' || g,
    g % 7 = 0, g % 11 = 0, g % 13 = 0,
    CASE WHEN g % 19 = 0 THEN NULL ELSE v_cats[1 + ((g / 8) % 8)] END,
    CASE WHEN g % 4 = 0 THEN v_conf WHEN g % 4 = 1 THEN v_gestor END,
    CASE WHEN g % 5 = 0 THEN v_conf END,
    CASE WHEN g % 9 = 0 THEN (SELECT id FROM public.users WHERE email = 'analista.upj9.teste@example.com') END
  FROM generate_series(1, 3000) g;

  INSERT INTO public.prioridades_anotacoes (
    status, criador_id, criador_nome, criador_perfil, data_anotacao, processo, vara, upj_id,
    tipo_solicitante, tipo_prioridade, evento_folha, descricao_prioridade, categoria)
  VALUES ('upj-resolvida', v_atd, 'Teste Pacote C', 'atendente', now() - interval '10 days',
          '98765431120268260100', 13, v_upj9, 'autor-exequente', 'prazo-excedido', '1',
          'Ação de cobrança com EXPEDIÇÃO pendente', 'expedicao')
  RETURNING id INTO v_especial;
  v_ok := array_append(v_ok, '0 Preparo: 3.001 anotações fictícias');

  -- ── 1: para cada perfil, painel = total da lista, em todas as listas ──
  FOR v_u IN
    SELECT * FROM (VALUES
      ('gestor.teste@example.com', 'gestor', false),
      ('gestor.teste@example.com', 'gestor', true),
      ('conferente.teste@example.com', 'conferente', false),
      ('atendente.teste@example.com', 'atendente', false),
      ('coord.upj9.teste@example.com', 'coordenador', false),
      ('analista.upj9.teste@example.com', 'analista', false),
      ('coord.upj6.teste@example.com', 'coordenador', false)
    ) t(email, perfil, vinc)
  LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = v_u.email), 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;

    SELECT count(*) INTO v_vis FROM public.prioridades_anotacoes;
    v_r := public.prioridades_v2_listar('historico', v_u.perfil, v_u.vinc, NULL, NULL, false, '{}', 1, 0);
    IF (v_r->>'total')::int <> v_vis THEN
      RAISE EXCEPTION '1 falhou (%/%): Histórico % ≠ visíveis %', v_u.email, v_u.perfil, v_r->>'total', v_vis;
    END IF;

    v_n := 0;
    FOR v_c IN SELECT * FROM public.prioridades_v2_contadores(v_u.perfil, v_u.vinc) LOOP
      v_n := v_n + 1;
      v_r := public.prioridades_v2_listar(v_c.chave, v_u.perfil, v_u.vinc, NULL, NULL, false, '{}', 1000, 0);
      IF (v_r->>'total')::int <> v_c.total THEN
        RAISE EXCEPTION '1 falhou (%/%): % painel=% lista=%', v_u.email, v_u.perfil, v_c.chave, v_c.total, v_r->>'total';
      END IF;
      SELECT count(*) FILTER (WHERE (e->>'reiterada')::boolean),
             count(*) FILTER (WHERE (e->>'urgentissimo')::boolean OR (e->>'urgentissimo_auto')::boolean)
        INTO v_total, v_off
        FROM jsonb_array_elements(v_r->'itens') e;
      IF v_c.total <= 1000 AND (v_total <> v_c.reiteradas OR v_off <> v_c.urgentissimas) THEN
        RAISE EXCEPTION '1 falhou (%/%): selos de % (painel %/%, lista %/%)', v_u.email, v_u.perfil, v_c.chave,
          v_c.reiteradas, v_c.urgentissimas, v_total, v_off;
      END IF;
    END LOOP;
    IF v_n <> 11 THEN RAISE EXCEPTION '1 falhou: % listas no painel (esperado 11)', v_n; END IF;

    v_ok := array_append(v_ok, format('1 %s (%s%s): 11 listas, painel = lista; vê %s anotações; Aprovadas=%s, Ag.Conf=%s, Novas=%s',
      v_u.email, v_u.perfil, CASE WHEN v_u.vinc THEN ', só vinculadas' ELSE '' END, v_vis,
      (SELECT total FROM public.prioridades_v2_contadores(v_u.perfil, v_u.vinc) WHERE chave = 'aprovadas'),
      (SELECT total FROM public.prioridades_v2_contadores(v_u.perfil, v_u.vinc) WHERE chave = 'ag-conferencia'),
      (SELECT total FROM public.prioridades_v2_contadores(v_u.perfil, v_u.vinc) WHERE chave = 'novas')));
    RESET ROLE;
  END LOOP;

  -- ── 2: Atendente só vê as dele; Conferente só as vinculadas em Ag. Conferência ──
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_atd, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_r := public.prioridades_v2_listar('aprovadas', 'atendente', false, NULL, NULL, false, '{}', 1000, 0);
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_r->'itens') e WHERE (e->>'criador_id')::uuid <> v_atd) THEN
    RAISE EXCEPTION '2a falhou: Atendente recebeu anotação de outra pessoa';
  END IF;
  v_ok := array_append(v_ok, '2a Atendente: só as próprias');
  RESET ROLE;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_conf, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_r := public.prioridades_v2_listar('ag-conferencia', 'conferente', false, NULL, NULL, false, '{}', 1000, 0);
  IF (v_r->>'total')::int = 0 OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_r->'itens') e
            WHERE (e->>'conferente_vinculado_id') IS DISTINCT FROM v_conf::text AND (e->>'conferido_por_id') IS DISTINCT FROM v_conf::text) THEN
    RAISE EXCEPTION '2b falhou: Conferente recebeu anotação não vinculada (total %)', v_r->>'total';
  END IF;
  v_ok := array_append(v_ok, format('2b Conferente: Ag. Conferência só com as vinculadas (%s)', v_r->>'total'));
  RESET ROLE;

  -- ── 3: páginas de 100 juntas = lista inteira, sem repetir, na ordem certa ──
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_gestor, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_total := (public.prioridades_v2_listar('aprovadas', 'gestor', false, NULL, NULL, false, '{}', 1, 0)->>'total')::int;
  v_ids := ARRAY[]::bigint[];
  v_off := 0;
  LOOP
    v_pag := public.prioridades_v2_listar('aprovadas', 'gestor', false, NULL, NULL, false, '{}', 100, v_off);
    EXIT WHEN jsonb_array_length(v_pag->'itens') = 0;
    v_ids := v_ids || ARRAY(SELECT (e->>'id')::bigint FROM jsonb_array_elements(v_pag->'itens') e);
    v_off := v_off + 100;
  END LOOP;
  IF cardinality(v_ids) <> v_total OR (SELECT count(DISTINCT x) FROM unnest(v_ids) x) <> v_total THEN
    RAISE EXCEPTION '3a falhou: páginas somaram % (distintas %), total %', cardinality(v_ids),
      (SELECT count(DISTINCT x) FROM unnest(v_ids) x), v_total;
  END IF;
  v_ok := array_append(v_ok, format('3a Aprovadas em %s páginas de 100: %s anotações, nenhuma repetida', v_off / 100, v_total));

  -- Urgentíssimas primeiro, depois reiteradas, depois as demais (mais recentes primeiro em cada grupo).
  v_pag := public.prioridades_v2_listar('aprovadas', 'gestor', false, NULL, NULL, false, '{}', 1000, 0);
  IF EXISTS (
    SELECT 1 FROM (
      SELECT n,
             CASE WHEN (e->>'urgentissimo')::boolean OR (e->>'urgentissimo_auto')::boolean THEN 0
                  WHEN (e->>'reiterada')::boolean THEN 1 ELSE 2 END AS peso,
             (e->>'data_anotacao')::timestamptz AS dt
      FROM jsonb_array_elements(v_pag->'itens') WITH ORDINALITY x(e, n)
    ) s, LATERAL (SELECT 1) l
    WHERE EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_pag->'itens') WITH ORDINALITY y(e2, m)
      WHERE y.m = s.n + 1
        AND (CASE WHEN (e2->>'urgentissimo')::boolean OR (e2->>'urgentissimo_auto')::boolean THEN 0
                  WHEN (e2->>'reiterada')::boolean THEN 1 ELSE 2 END < s.peso
             OR (CASE WHEN (e2->>'urgentissimo')::boolean OR (e2->>'urgentissimo_auto')::boolean THEN 0
                      WHEN (e2->>'reiterada')::boolean THEN 1 ELSE 2 END = s.peso
                 AND (e2->>'data_anotacao')::timestamptz > s.dt))
    )
  ) THEN
    RAISE EXCEPTION '3b falhou: ordem errada';
  END IF;
  v_ok := array_append(v_ok, '3b Ordem: urgentíssimas, reiteradas, demais; mais recentes primeiro');

  -- ── 4: busca e filtro de categoria no servidor ──
  v_rot := jsonb_build_object(
    'upj', jsonb_build_object(v_upj9::text, 'UPJ IX 11.ª a 15.ª Varas Cíveis', v_upj6::text, 'UPJ VI 1.ª a 5.ª Varas Cíveis'),
    'categoria', jsonb_build_object('expedicao', 'Expedição EXP', 'mle', 'MLE MLE'),
    'status', jsonb_build_object('upj-resolvida', 'Resolvida'));

  v_r := public.prioridades_v2_listar('resolvidas', 'gestor', false, 'acao COBRANÇA', NULL, false, v_rot, 100, 0);
  IF (v_r->>'total')::int <> 1 OR (v_r->'itens'->0->>'id')::bigint <> v_especial THEN
    RAISE EXCEPTION '4a falhou (sem acento/maiúsculas): %', left(v_r::text, 200);
  END IF;
  v_ok := array_append(v_ok, '4a "acao COBRANÇA" acha "Ação de cobrança"');

  v_r := public.prioridades_v2_listar('resolvidas', 'gestor', false, '9876543-11.2026', NULL, false, v_rot, 100, 0);
  IF (v_r->>'total')::int <> 1 THEN RAISE EXCEPTION '4b falhou (número em parte): %', v_r->>'total'; END IF;
  v_r := public.prioridades_v2_listar('resolvidas', 'gestor', false, '9876543-11.2026.8.26.0100', NULL, false, v_rot, 100, 0);
  IF (v_r->>'total')::int <> 1 THEN RAISE EXCEPTION '4b falhou (número com máscara): %', v_r->>'total'; END IF;
  v_ok := array_append(v_ok, '4b Número do processo em parte ou com máscara');

  SELECT count(*) INTO v_n FROM public.prioridades_anotacoes WHERE status = 'upj-resolvida' AND upj_id = v_upj9;
  v_r := public.prioridades_v2_listar('resolvidas', 'gestor', false, 'upj ix', NULL, false, v_rot, 1, 0);
  IF (v_r->>'total')::int <> v_n THEN RAISE EXCEPTION '4c falhou (UPJ IX): % ≠ %', v_r->>'total', v_n; END IF;
  v_r := public.prioridades_v2_listar('resolvidas', 'gestor', false, '13ª vara exp', NULL, false, v_rot, 100, 0);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_r->'itens') e WHERE (e->>'id')::bigint = v_especial) THEN
    RAISE EXCEPTION '4c falhou (Vara + sigla)';
  END IF;
  v_ok := array_append(v_ok, format('4c "upj ix" (%s) e "13ª vara exp" pelos rótulos da tela', v_n));

  SELECT count(*) INTO v_n FROM public.prioridades_anotacoes WHERE status = 'upj-resolvida' AND categoria = 'mle';
  IF v_n = 0 THEN RAISE EXCEPTION '4d preparo: nenhuma Resolvida de MLE'; END IF;
  v_r := public.prioridades_v2_listar('resolvidas', 'gestor', false, NULL, 'mle', false, v_rot, 1, 0);
  IF (v_r->>'total')::int <> v_n THEN RAISE EXCEPTION '4d falhou (categoria): % ≠ %', v_r->>'total', v_n; END IF;
  v_ok := array_append(v_ok, format('4d Filtro de categoria MLE: %s', v_n));

  -- "Só as que eu anotei" no Histórico Geral
  SELECT count(*) INTO v_n FROM public.prioridades_anotacoes WHERE criador_id = v_gestor;
  v_r := public.prioridades_v2_listar('historico', 'gestor', false, NULL, NULL, true, v_rot, 1, 0);
  IF (v_r->>'total')::int <> v_n THEN RAISE EXCEPTION '4e falhou: % ≠ %', v_r->>'total', v_n; END IF;
  v_ok := array_append(v_ok, format('4e Histórico "Só as que eu anotei": %s', v_n));

  -- ── 5: tempo com ~3.000 anotações ──
  v_t0 := clock_timestamp();
  PERFORM * FROM public.prioridades_v2_contadores('gestor', false);
  v_ms_cont := round(extract(epoch FROM clock_timestamp() - v_t0) * 1000);
  v_t0 := clock_timestamp();
  PERFORM public.prioridades_v2_listar('aprovadas', 'gestor', false, 'cobranca', NULL, false, v_rot, 100, 0);
  v_ms_lista := round(extract(epoch FROM clock_timestamp() - v_t0) * 1000);
  v_ok := array_append(v_ok, format('5 Tempo (Gestor, ~3.000): contadores %s ms; lista com busca %s ms', v_ms_cont, v_ms_lista));
  RESET ROLE;

  -- ── 6: quem não está logado não chama ──
  IF has_function_privilege('anon', 'public.prioridades_v2_listar(text,text,boolean,text,text,boolean,jsonb,integer,integer)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.prioridades_v2_contadores(text,boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION '6 falhou: anon pode executar';
  END IF;
  v_ok := array_append(v_ok, '6 Sem login: não executa');

  -- ── 7: prioridades_v2_visiveis() devolve exatamente o que a RLS deixa ver ──
  -- Rodada 1 com os perfis do seed; rodada 2 com designações, categorias do
  -- Analista e um administrador sem perfil, para passar por todos os passos.
  FOR v_off IN 1..2 LOOP
    IF v_off = 2 THEN
      INSERT INTO public.prioridades_designacoes (usuario_id, perfil, upj_id) VALUES
        (v_atd, 'gestor', v_upj9),
        (v_atd2, 'conferente', NULL),
        ((SELECT id FROM users WHERE email = 'coord.upj6.teste@example.com'), 'analista', v_upj9);
      UPDATE public.prioridades_usuarios_perfil SET categorias_habilitadas = ARRAY['mle', 'expedicao']
        WHERE usuario_id = (SELECT id FROM users WHERE email = 'analista.upj9.teste@example.com');
      UPDATE public.prioridades_usuarios_perfil SET ativo = false
        WHERE usuario_id = (SELECT id FROM users WHERE email = 'admin.teste@example.com');
    END IF;
    FOR v_u IN SELECT u.id, u.email FROM public.users u WHERE u.email LIKE '%.teste@example.com' ORDER BY u.email LOOP
      PERFORM set_config('request.jwt.claims', json_build_object('sub', v_u.id, 'role', 'authenticated')::text, true);
      SET LOCAL ROLE authenticated;
      SELECT count(*) INTO v_vis FROM public.prioridades_anotacoes;
      SELECT count(*) INTO v_n FROM (
        (SELECT id FROM public.prioridades_anotacoes EXCEPT SELECT id FROM public.prioridades_v2_visiveis())
        UNION ALL
        (SELECT id FROM public.prioridades_v2_visiveis() EXCEPT SELECT id FROM public.prioridades_anotacoes)
      ) dif;
      RESET ROLE;
      IF v_n <> 0 THEN
        RAISE EXCEPTION '7 falhou (rodada %, %): % anotações diferentes entre visiveis() e a RLS', v_off, v_u.email, v_n;
      END IF;
      v_ok := array_append(v_ok, format('7 rodada %s, %s: visiveis() = RLS (%s)', v_off, v_u.email, v_vis));
    END LOOP;
  END LOOP;

  RAISE EXCEPTION 'RESULTADO (tudo desfeito): % testes OK%', cardinality(v_ok), E'\n - ' || array_to_string(v_ok, E'\n - ');
END $$;
