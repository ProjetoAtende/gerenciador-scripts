-- Teste das Estatísticas (migration 20261207100000) — SÓ no projeto de TESTES,
-- depois de rodar massa-estatisticas.sql:
--
--   node_modules/supabase/bin/supabase db query --linked -f scripts/prioridades-v2/teste-estatisticas.sql
--
-- Confere as contagens contra consultas diretas ao histórico, as horas com
-- expediente, o acesso só do Gestor e os atendimentos mensais. Termina com um
-- erro proposital ("RESULTADO: ..."), que DESFAZ tudo.

DO $$
DECLARE
  v_ok text[] := ARRAY[]::text[];
  v_r jsonb;
  v_m jsonb;
  v_n integer;
  v_esperado integer;
  v_tipo text;
  v_mes date;
  v_ini timestamptz := '2026-11-01 00:00 America/Sao_Paulo';
  v_fim timestamptz := '2026-12-01 00:00 America/Sao_Paulo';
  v_h numeric;
  v_h2 numeric;
  v_t0 timestamptz;
  v_ms numeric;
  v_email text;
BEGIN
  IF (SELECT count(*) FROM public.prioridades_anotacoes WHERE descricao_prioridade LIKE '[MASSA ESTATISTICAS]%') < 500 THEN
    RAISE EXCEPTION 'Rode antes scripts/prioridades-v2/massa-estatisticas.sql';
  END IF;

  -- ── 1: horas com expediente ──
  INSERT INTO public.prioridades_dias_sem_expediente (data, descricao) VALUES ('2026-11-16', 'teste') ON CONFLICT DO NOTHING;
  v_h := public.prioridades_v2_horas_uteis('2026-11-06 17:00 America/Sao_Paulo', '2026-11-09 09:00 America/Sao_Paulo');
  IF v_h <> 16 THEN RAISE EXCEPTION '1a falhou: sexta 17h → segunda 9h = % (esperado 16)', v_h; END IF;
  v_h := public.prioridades_v2_horas_uteis('2026-11-13 17:00 America/Sao_Paulo', '2026-11-17 09:00 America/Sao_Paulo');
  IF v_h <> 16 THEN RAISE EXCEPTION '1b falhou: sexta 17h → terça 9h com segunda sem expediente = % (esperado 16)', v_h; END IF;
  v_h := public.prioridades_v2_horas_uteis('2026-11-10 10:00 America/Sao_Paulo', '2026-11-10 12:30 America/Sao_Paulo');
  IF v_h <> 2.5 THEN RAISE EXCEPTION '1c falhou: mesmo dia = %', v_h; END IF;
  v_h := public.prioridades_v2_horas_uteis('2026-11-14 10:00 America/Sao_Paulo', '2026-11-15 12:00 America/Sao_Paulo');
  IF v_h <> 0 THEN RAISE EXCEPTION '1d falhou: só fim de semana = %', v_h; END IF;
  v_ok := array_append(v_ok, '1 Horas com expediente: sexta 17h→segunda 9h = 16 h; com segunda sem expediente → terça 9h = 16 h; fim de semana = 0');

  -- ── 2: só o Gestor ──
  FOREACH v_email IN ARRAY ARRAY['atendente.teste@example.com', 'conferente.teste@example.com', 'coord.upj9.teste@example.com', 'analista.upj9.teste@example.com'] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = v_email), 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    v_r := public.prioridades_v2_estatisticas_periodo('2026-11-01', '2026-11-30');
    v_m := public.prioridades_v2_estatisticas_mensal('2026-07-01', '2026-11-30');
    RESET ROLE;
    IF (v_r->>'sucesso')::boolean OR (v_m->>'sucesso')::boolean THEN RAISE EXCEPTION '2 falhou: % consultou', v_email; END IF;
  END LOOP;
  IF has_function_privilege('authenticated', 'public.prioridades_v2_estat_eventos(timestamptz,timestamptz)', 'EXECUTE')
     OR has_table_privilege('authenticated', 'public.prioridades_atendimentos_mensais', 'SELECT') THEN
    RAISE EXCEPTION '2 falhou: acesso direto aos fatos ou à tabela de atendimentos';
  END IF;
  v_ok := array_append(v_ok, '2 Atendente, Conferente, Coordenador e Analista não consultam; sem acesso direto à tabela');

  -- ── 3: contagens de novembro = consultas diretas ao histórico ──
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'gestor.teste@example.com'), 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_t0 := clock_timestamp();
  v_r := public.prioridades_v2_estatisticas_periodo('2026-11-01', '2026-11-30');
  v_ms := round(extract(epoch FROM clock_timestamp() - v_t0) * 1000);
  RESET ROLE;
  IF NOT (v_r->>'sucesso')::boolean THEN RAISE EXCEPTION '3 falhou: %', v_r; END IF;

  FOR v_tipo, v_esperado IN
    SELECT 'criada', count(DISTINCT anotacao_id) FROM prioridades_anotacoes_historico WHERE status_anterior IS NULL AND evento = 'criacao' AND criado_em >= v_ini AND criado_em < v_fim
    UNION ALL SELECT 'devolvida', count(DISTINCT anotacao_id) FROM prioridades_anotacoes_historico WHERE evento = 'devolucao_gestor' AND criado_em >= v_ini AND criado_em < v_fim
    UNION ALL SELECT 'aprovada', count(DISTINCT anotacao_id) FROM prioridades_anotacoes_historico WHERE evento = 'aprovacao' AND criado_em >= v_ini AND criado_em < v_fim
    UNION ALL SELECT 'reprovada', count(DISTINCT anotacao_id) FROM prioridades_anotacoes_historico WHERE status_novo = 'gestor-rejeitada' AND criado_em >= v_ini AND criado_em < v_fim
    UNION ALL SELECT 'encaminhada', count(DISTINCT anotacao_id) FROM prioridades_anotacoes_historico WHERE status_novo = 'upj-pendente' AND status_anterior IS DISTINCT FROM 'upj-pendente' AND criado_em >= v_ini AND criado_em < v_fim
    UNION ALL SELECT 'resolvida', count(DISTINCT anotacao_id) FROM prioridades_anotacoes_historico WHERE status_novo = 'upj-resolvida' AND criado_em >= v_ini AND criado_em < v_fim
    UNION ALL SELECT 'retornada', count(DISTINCT anotacao_id) FROM prioridades_anotacoes_historico WHERE status_novo = 'upj-devolvida' AND criado_em >= v_ini AND criado_em < v_fim
    UNION ALL SELECT 'rejeitada', count(DISTINCT anotacao_id) FROM prioridades_anotacoes_historico WHERE status_novo = 'upj-rejeitada' AND criado_em >= v_ini AND criado_em < v_fim
  LOOP
    SELECT count(*) INTO v_n FROM jsonb_array_elements(v_r->'eventos') e WHERE e->>'tipo' = v_tipo;
    IF v_n <> v_esperado THEN RAISE EXCEPTION '3 falhou: % = % (histórico: %)', v_tipo, v_n, v_esperado; END IF;
    v_ok := array_append(v_ok, format('3 Novembro, %s: %s (igual ao histórico)', v_tipo, v_n));
  END LOOP;

  -- Criadas diretas do Gestor = criadas com status inicial Nova.
  SELECT count(*) INTO v_n FROM jsonb_array_elements(v_r->'eventos') e WHERE e->>'tipo' = 'criada' AND e->>'detalhe' = 'direta';
  SELECT count(DISTINCT anotacao_id) INTO v_esperado FROM prioridades_anotacoes_historico
   WHERE status_anterior IS NULL AND evento = 'criacao' AND status_novo = 'upj-pendente' AND criado_em >= v_ini AND criado_em < v_fim;
  IF v_n <> v_esperado OR v_n = 0 THEN RAISE EXCEPTION '3b falhou: diretas % ≠ %', v_n, v_esperado; END IF;
  v_ok := array_append(v_ok, format('3b Diretas do Gestor: %s', v_n));

  -- Todas as anotações citadas vêm com os dados (processo, criador, UPJ...).
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_r->'eventos') e
             WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_r->'anotacoes') a WHERE a->>'id' = e->>'anotacao_id')) THEN
    RAISE EXCEPTION '3c falhou: fato sem os dados da anotação';
  END IF;
  v_ok := array_append(v_ok, format('3c %s anotações com dados completos; consulta em %s ms', jsonb_array_length(v_r->'anotacoes'), v_ms));

  -- ── 4: tempos ──
  -- Conferência: uma por anotação cuja primeira decisão caiu em novembro.
  SELECT count(*) INTO v_esperado FROM (
    SELECT DISTINCT ON (anotacao_id) anotacao_id, criado_em FROM prioridades_anotacoes_historico
    WHERE evento IN ('aprovacao', 'devolucao_gestor', 'rejeicao_gestor') ORDER BY anotacao_id, criado_em) d
  WHERE d.criado_em >= v_ini AND d.criado_em < v_fim;
  SELECT count(*) INTO v_n FROM jsonb_array_elements(v_r->'eventos') e WHERE e->>'tipo' = 'conferencia';
  IF v_n <> v_esperado THEN RAISE EXCEPTION '4a falhou: conferências % ≠ %', v_n, v_esperado; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_r->'eventos') e WHERE e->>'tipo' IN ('conferencia', 'resposta_upj') AND ((e->>'horas')::numeric < 0 OR e->>'horas' IS NULL)) THEN
    RAISE EXCEPTION '4a falhou: tempo negativo ou vazio';
  END IF;
  -- Conferida: tempo de uma anotação recalculado à mão.
  SELECT public.prioridades_v2_horas_uteis(c.criado_em, d.criado_em), (e->>'horas')::numeric INTO v_h, v_h2
  FROM jsonb_array_elements(v_r->'eventos') e
  JOIN prioridades_anotacoes_historico c ON c.anotacao_id = (e->>'anotacao_id')::bigint AND c.evento = 'criacao'
  JOIN LATERAL (SELECT x.criado_em FROM prioridades_anotacoes_historico x WHERE x.anotacao_id = c.anotacao_id
                AND x.evento IN ('aprovacao', 'devolucao_gestor', 'rejeicao_gestor') ORDER BY x.criado_em LIMIT 1) d ON true
  WHERE e->>'tipo' = 'conferencia' LIMIT 1;
  IF v_h IS NULL OR abs(v_h - v_h2) > 0.01 THEN
    RAISE EXCEPTION '4a falhou: tempo de conferência recalculado diferente';
  END IF;
  v_ok := array_append(v_ok, format('4a Tempo de conferência: %s anotações; média %s h', v_n,
    (SELECT round(avg((e->>'horas')::numeric), 1) FROM jsonb_array_elements(v_r->'eventos') e WHERE e->>'tipo' = 'conferencia')));

  -- Resposta da UPJ: só decisões da própria UPJ (não o aceite do retorno pelo Gestor).
  SELECT count(*) INTO v_esperado FROM prioridades_anotacoes_historico
   WHERE status_anterior IN ('upj-pendente', 'upj-analisada') AND status_novo IN ('upj-resolvida', 'upj-devolvida', 'upj-rejeitada')
     AND criado_em >= v_ini AND criado_em < v_fim;
  SELECT count(*) INTO v_n FROM jsonb_array_elements(v_r->'eventos') e WHERE e->>'tipo' = 'resposta_upj';
  IF v_n <> v_esperado THEN RAISE EXCEPTION '4b falhou: respostas % ≠ %', v_n, v_esperado; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_r->'eventos') e WHERE e->>'tipo' = 'resposta_upj'
             AND (e->>'horas_leitura')::numeric > (e->>'horas')::numeric) THEN
    RAISE EXCEPTION '4b falhou: leitura depois da decisão';
  END IF;
  v_ok := array_append(v_ok, format('4b Resposta das UPJs: %s decisões; média %s h; leitura %s h', v_n,
    (SELECT round(avg((e->>'horas')::numeric), 1) FROM jsonb_array_elements(v_r->'eventos') e WHERE e->>'tipo' = 'resposta_upj'),
    (SELECT round(avg((e->>'horas_leitura')::numeric), 1) FROM jsonb_array_elements(v_r->'eventos') e WHERE e->>'tipo' = 'resposta_upj')));

  -- ── 5: mensal = soma dos períodos de cada mês ──
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'gestor.teste@example.com'), 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_t0 := clock_timestamp();
  v_m := public.prioridades_v2_estatisticas_mensal('2026-07-01', '2026-11-30');
  v_ms := round(extract(epoch FROM clock_timestamp() - v_t0) * 1000);
  FOR v_mes IN SELECT generate_series('2026-07-01'::date, '2026-11-01', interval '1 month')::date LOOP
    v_r := public.prioridades_v2_estatisticas_periodo(v_mes, (v_mes + interval '1 month - 1 day')::date);
    FOREACH v_tipo IN ARRAY ARRAY['criada', 'devolvida', 'aprovada', 'reprovada', 'encaminhada', 'resolvida', 'retornada', 'rejeitada', 'conferencia', 'resposta_upj'] LOOP
      SELECT count(*) INTO v_esperado FROM jsonb_array_elements(v_r->'eventos') e WHERE e->>'tipo' = v_tipo;
      SELECT coalesce(sum((l->>'n')::int), 0) INTO v_n FROM jsonb_array_elements(v_m->'linhas') l WHERE (l->>'mes')::date = v_mes AND l->>'tipo' = v_tipo;
      IF v_n <> v_esperado THEN RESET ROLE; RAISE EXCEPTION '5 falhou: % de % mensal=% período=%', v_tipo, v_mes, v_n, v_esperado; END IF;
    END LOOP;
    -- Urgentíssimas e reiteradas entre as encaminhadas.
    SELECT count(*) INTO v_esperado FROM jsonb_array_elements(v_r->'eventos') e
      JOIN jsonb_array_elements(v_r->'anotacoes') a ON a->>'id' = e->>'anotacao_id'
      WHERE e->>'tipo' = 'encaminhada' AND (a->>'urgentissima')::boolean;
    SELECT coalesce(sum((l->>'n')::int), 0) INTO v_n FROM jsonb_array_elements(v_m->'linhas') l WHERE (l->>'mes')::date = v_mes AND l->>'tipo' = 'urgentissima';
    IF v_n <> v_esperado THEN RESET ROLE; RAISE EXCEPTION '5 falhou: urgentíssimas de % mensal=% período=%', v_mes, v_n, v_esperado; END IF;
  END LOOP;
  RESET ROLE;
  v_ok := array_append(v_ok, format('5 Mensal jul–nov = soma dos períodos de cada mês (10 métricas + urgentíssimas); consulta em %s ms', v_ms));

  -- ── 6: atendimentos do Balcão Virtual ──
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'gestor.teste@example.com'), 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_r := public.prioridades_v2_atendimentos_salvar('2026-11-15', 1234);
  IF NOT (v_r->>'sucesso')::boolean THEN RESET ROLE; RAISE EXCEPTION '6a falhou: %', v_r; END IF;
  v_r := public.prioridades_v2_estatisticas_periodo('2026-11-01', '2026-11-30');
  IF v_r->'atendimentos' <> '[{"mes": "2026-11-01", "quantidade": 1234}]'::jsonb THEN RESET ROLE; RAISE EXCEPTION '6a falhou: %', v_r->'atendimentos'; END IF;
  v_r := public.prioridades_v2_atendimentos_salvar(date_trunc('month', now())::date, 10);
  IF (v_r->>'sucesso')::boolean THEN RESET ROLE; RAISE EXCEPTION '6b falhou: gravou o mês corrente'; END IF;
  v_r := public.prioridades_v2_atendimentos_salvar('2026-11-01', NULL);
  v_m := public.prioridades_v2_estatisticas_mensal('2026-11-01', '2026-11-30');
  IF jsonb_array_length(v_m->'atendimentos') <> 0 THEN RESET ROLE; RAISE EXCEPTION '6c falhou: não apagou'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'atendente.teste@example.com'), 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_r := public.prioridades_v2_atendimentos_salvar('2026-10-01', 5);
  RESET ROLE;
  IF (v_r->>'sucesso')::boolean THEN RAISE EXCEPTION '6d falhou: Atendente gravou'; END IF;
  v_ok := array_append(v_ok, '6 Atendimentos: Gestor grava mês encerrado, não grava o mês corrente, apaga com vazio; Atendente não grava');

  -- ── 7: destino das criadas no período (base do "Por atendente (%)") ──
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'gestor.teste@example.com'), 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_r := public.prioridades_v2_estatisticas_periodo('2026-11-01', '2026-11-30');
  RESET ROLE;
  SELECT count(DISTINCT anotacao_id) INTO v_esperado FROM prioridades_anotacoes_historico
   WHERE status_anterior IS NULL AND evento = 'criacao' AND status_novo <> 'upj-pendente' AND criado_em >= v_ini AND criado_em < v_fim;
  IF jsonb_array_length(v_r->'coorte') <> v_esperado THEN
    RAISE EXCEPTION '7a falhou: coorte % ≠ criadas não diretas %', jsonb_array_length(v_r->'coorte'), v_esperado;
  END IF;
  SELECT count(*) INTO v_n FROM jsonb_array_elements(v_r->'coorte') c
   WHERE (c->>'aprovada')::boolean <> EXISTS (SELECT 1 FROM prioridades_anotacoes a WHERE a.id = (c->>'anotacao_id')::bigint
                                               -- v3 (1.1.7): a excluída pelo Gestor foi aprovada antes.
                                               AND (a.status::text LIKE 'upj-%' OR a.excluida_em IS NOT NULL))
      OR (c->>'reprovada')::boolean <> EXISTS (SELECT 1 FROM prioridades_anotacoes a WHERE a.id = (c->>'anotacao_id')::bigint
                                                AND a.status = 'gestor-rejeitada' AND a.excluida_em IS NULL);
  IF v_n <> 0 THEN RAISE EXCEPTION '7b falhou: % anotações com destino diferente da situação atual', v_n; END IF;
  v_ok := array_append(v_ok, format('7 Criadas em novembro que foram à conferência: %s; aprovadas %s, devolvidas %s, reprovadas %s (até hoje)',
    v_esperado,
    (SELECT count(*) FROM jsonb_array_elements(v_r->'coorte') c WHERE (c->>'aprovada')::boolean),
    (SELECT count(*) FROM jsonb_array_elements(v_r->'coorte') c WHERE (c->>'devolvida')::boolean),
    (SELECT count(*) FROM jsonb_array_elements(v_r->'coorte') c WHERE (c->>'reprovada')::boolean)));

  RAISE EXCEPTION 'RESULTADO (tudo desfeito): % testes OK%', cardinality(v_ok), E'\n - ' || array_to_string(v_ok, E'\n - ');
END $$;
