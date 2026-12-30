-- Teste das correções de 28/11/2026 (migration 20261128100000) — SÓ no projeto de TESTES.
--
--   node_modules/supabase/bin/supabase db query --linked -f scripts/prioridades-v2/teste-correcoes-30-11.sql
--
-- Como em teste-etapa2.sql: tudo roda num bloco que termina com um erro proposital
-- ("RESULTADO: ..."), que DESFAZ tudo. Usa os usuários de seed-testes.mjs.

DO $$
DECLARE
  r jsonb;
  v_id bigint;
  v_id2 bigint;
  v_txt text;
  v_n integer;
  v_ok text[] := ARRAY[]::text[];
  v_row public.prioridades_anotacoes%ROWTYPE;
  v_ant record;
  v_upj9 uuid := (SELECT id FROM public.prioridades_upjs WHERE codigo = 'FCC-11-15');
  v_proc text := '40005255120268260373';
  base jsonb := jsonb_build_object(
    'tipo_solicitante', 'autor-exequente', 'categoria', 'mle', 'tipo_prioridade', 'prazo-excedido',
    'evento_folha', '12', 'descricao_prioridade', 'Teste automático das correções de 28/11.',
    'vara', 13, 'processo', '40005255120268260373',
    'nome_orgao_djen', 'UPJ da 11ª a 15ª Varas Cíveis - Foro Central Cível', 'upj_id',
    (SELECT id FROM public.prioridades_upjs WHERE codigo = 'FCC-11-15'));
BEGIN
  -- ── Atendente 1 cria duas anotações do mesmo processo ──
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'atendente.teste@example.com'), 'role', 'authenticated')::text, true);
  r := public.prioridades_v2_criar_anotacao(base);
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'Preparo falhou: %', r; END IF;
  v_id := (r->>'anotacao_id')::bigint;
  r := public.prioridades_v2_criar_anotacao(base || jsonb_build_object('categoria', 'sisbajud'));
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'Preparo 2 falhou: %', r; END IF;
  v_id2 := (r->>'anotacao_id')::bigint;

  -- ── 1: Atendente 2 vê as anotações do colega nos 120 dias e pode abri-las ──
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'atendente2.teste@example.com'), 'role', 'authenticated')::text, true);
  SELECT count(*) INTO v_n FROM public.prioridades_v2_anteriores(v_proc) a WHERE a.id IN (v_id, v_id2);
  IF v_n <> 2 THEN RAISE EXCEPTION '1a falhou: Atendente 2 viu % das 2 anotações do colega', v_n; END IF;
  v_ok := array_append(v_ok, '1a Atendente vê nos 120 dias as anotações de outro Atendente');

  IF public.prioridades_pode_ver(v_id) THEN RAISE EXCEPTION '1b falhou: regra do Histórico Geral mudou'; END IF;
  v_ok := array_append(v_ok, '1b Histórico Geral do Atendente continua só com as dele (prioridades_pode_ver inalterada)');

  r := public.prioridades_v2_consultar(v_id);
  IF NOT (r->>'sucesso')::boolean OR (r->'anotacao'->>'id')::bigint <> v_id OR jsonb_array_length(r->'historico') < 1 THEN
    RAISE EXCEPTION '1c falhou: %', left(r::text, 300);
  END IF;
  v_ok := array_append(v_ok, '1c "Ver anotação": Atendente abre a anotação do colega, com histórico');

  -- UPJ de outra unidade não consegue consultar
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'coord.upj6.teste@example.com'), 'role', 'authenticated')::text, true);
  r := public.prioridades_v2_consultar(v_id);
  IF (r->>'sucesso')::boolean THEN RAISE EXCEPTION '1d falhou: UPJ de outra unidade consultou'; END IF;
  SELECT count(*) INTO v_n FROM public.prioridades_v2_anteriores(v_proc) a WHERE a.id IN (v_id, v_id2);
  IF v_n <> 0 THEN RAISE EXCEPTION '1d falhou: UPJ de outra unidade viu % nos 120 dias', v_n; END IF;
  v_ok := array_append(v_ok, '1d UPJ de outra unidade não vê nem consulta');

  -- ── 6: devolução do Gestor usa o prazo em dias com expediente ──
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'gestor.teste@example.com'), 'role', 'authenticated')::text, true);
  r := public.prioridades_v2_conferir(v_id, 'devolver', 'Já existe anotação para este processo.', false, false, NULL, NULL);
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION '6a preparo falhou: %', r; END IF;
  SELECT * INTO v_row FROM prioridades_anotacoes WHERE id = v_id;
  IF v_row.prazo_resposta_em IS DISTINCT FROM public.prioridades_prazo_24h(now()) THEN
    RAISE EXCEPTION '6a falhou: prazo % ≠ %', v_row.prazo_resposta_em, public.prioridades_prazo_24h(now());
  END IF;
  v_ok := array_append(v_ok, format('6a v2: devolução hoje (%s) vence em %s (dias com expediente)',
    to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'Dy DD/MM HH24:MI'),
    to_char(v_row.prazo_resposta_em AT TIME ZONE 'America/Sao_Paulo', 'Dy DD/MM HH24:MI')));

  -- Simulação: sexta-feira 27/11/2026 às 15h, com segunda 30/11 marcada sem expediente → vence terça 01/12 às 15h.
  INSERT INTO public.prioridades_dias_sem_expediente (data, descricao) VALUES ('2026-11-30', 'teste') ON CONFLICT DO NOTHING;
  IF public.prioridades_prazo_24h('2026-11-27 15:00 America/Sao_Paulo'::timestamptz) <> '2026-12-01 15:00 America/Sao_Paulo'::timestamptz THEN
    RAISE EXCEPTION '6b falhou: %', public.prioridades_prazo_24h('2026-11-27 15:00 America/Sao_Paulo'::timestamptz);
  END IF;
  v_ok := array_append(v_ok, '6b Sexta 15h + segunda sem expediente → vence terça 15h');

  IF position('public.prioridades_prazo_24h(now())' IN pg_get_functiondef('public.prioridades_conferir(bigint,text,text,boolean,boolean,text,jsonb)'::regprocedure)) = 0
     OR position('interval ''24 hours''' IN pg_get_functiondef('public.prioridades_conferir(bigint,text,text,boolean,boolean,text,jsonb)'::regprocedure)) > 0 THEN
    RAISE EXCEPTION '6c falhou: a v1 ainda soma 24 h corridas';
  END IF;
  v_ok := array_append(v_ok, '6c v1 (prioridades_conferir) também usa o prazo em dias com expediente');

  -- ── 3/4: Atendente aceita a reprovação — o motivo real continua aparecendo ──
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'atendente.teste@example.com'), 'role', 'authenticated')::text, true);
  r := public.prioridades_v2_aceitar_reprovacao(v_id);
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION '3a falhou: %', r; END IF;
  SELECT * INTO v_row FROM prioridades_anotacoes WHERE id = v_id;
  IF v_row.status <> 'gestor-rejeitada' OR v_row.justificativa_rejeicao_gestor IS NOT NULL
     OR v_row.justificativa_devolucao_gestor <> 'Já existe anotação para este processo.' THEN
    RAISE EXCEPTION '3a falhou: status %, rejeição "%", devolução "%"', v_row.status, v_row.justificativa_rejeicao_gestor, v_row.justificativa_devolucao_gestor;
  END IF;
  SELECT conteudo INTO v_txt FROM prioridades_anotacoes_historico WHERE anotacao_id = v_id AND evento = 'aceite_reprovacao';
  IF v_txt IS DISTINCT FROM 'Reprovação aceita pelo(a) Atendente.' THEN RAISE EXCEPTION '3b falhou: histórico "%"', v_txt; END IF;
  v_ok := array_append(v_ok, '3a-3b Aceite da reprovação: Reprovada, motivo da devolução preservado, histórico curto');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'atendente2.teste@example.com'), 'role', 'authenticated')::text, true);
  SELECT * INTO v_ant FROM public.prioridades_v2_anteriores(v_proc) a WHERE a.id = v_id;
  IF v_ant.justificativa_devolucao_gestor IS DISTINCT FROM 'Já existe anotação para este processo.' THEN
    RAISE EXCEPTION '3c falhou: quadro dos 120 dias sem o motivo da devolução';
  END IF;
  v_ok := array_append(v_ok, '3c Quadro dos 120 dias recebe o motivo da devolução');

  -- ── 2: aprovação não vincula Analista (sem rodízio na UPJ) ──
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'gestor.teste@example.com'), 'role', 'authenticated')::text, true);
  r := public.prioridades_v2_conferir(v_id2, 'aprovar', NULL, false, false, NULL, jsonb_build_object('vara', '12'));
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION '2a preparo falhou: %', r; END IF;
  SELECT * INTO v_row FROM prioridades_anotacoes WHERE id = v_id2;
  IF v_row.status <> 'upj-pendente' OR v_row.analista_vinculado_id IS NOT NULL THEN
    RAISE EXCEPTION '2a falhou: status %, vinculado a %', v_row.status, v_row.analista_vinculado_nome;
  END IF;
  IF EXISTS (SELECT 1 FROM public.prioridades_proximo_da_fila('upj', v_upj9, 'mle')) THEN
    RAISE EXCEPTION '2b falhou: a fila da UPJ ainda devolve alguém';
  END IF;
  v_ok := array_append(v_ok, '2a-2b Aprovada vai à UPJ sem "Vinculado a"; a fila da UPJ não devolve ninguém');

  -- Analista e Coordenadora da UPJ IX continuam vendo a anotação
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'analista.upj9.teste@example.com'), 'role', 'authenticated')::text, true);
  IF NOT public.prioridades_pode_ver(v_id2) THEN RAISE EXCEPTION '2c falhou: Analista da UPJ IX não vê'; END IF;
  SELECT * INTO v_ant FROM public.prioridades_v2_anteriores(v_proc) a WHERE a.id = v_id2;
  IF v_ant.id IS NULL THEN RAISE EXCEPTION '2c falhou: Analista não vê nos 120 dias'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'coord.upj9.teste@example.com'), 'role', 'authenticated')::text, true);
  IF NOT public.prioridades_pode_ver(v_id2) THEN RAISE EXCEPTION '2c falhou: Coordenadora da UPJ IX não vê'; END IF;
  v_ok := array_append(v_ok, '2c Analista e Coordenadora da UPJ IX veem a anotação sem vínculo');

  -- ── 3/4: UPJ retorna, Gestor aceita a rejeição — o motivo do retorno continua ──
  r := public.prioridades_analisar(v_id2, 'devolver', NULL, 'Processo de outra Vara.', false);
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION '3d preparo falhou: %', r; END IF;
  SELECT * INTO v_row FROM prioridades_anotacoes WHERE id = v_id2;
  IF v_row.prazo_resposta_em IS DISTINCT FROM public.prioridades_prazo_24h(v_row.data_devolucao) AND v_row.prazo_resposta_em IS DISTINCT FROM public.prioridades_prazo_24h(now()) THEN
    RAISE EXCEPTION '3d falhou: prazo do retorno da UPJ %', v_row.prazo_resposta_em;
  END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'gestor.teste@example.com'), 'role', 'authenticated')::text, true);
  r := public.prioridades_v2_aceitar_rejeicao_retorno(v_id2);
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION '3e falhou: %', r; END IF;
  SELECT * INTO v_row FROM prioridades_anotacoes WHERE id = v_id2;
  IF v_row.status <> 'upj-rejeitada' OR v_row.justificativa_rejeicao_upj IS NOT NULL
     OR v_row.justificativa_devolucao_upj <> 'Processo de outra Vara.' THEN
    RAISE EXCEPTION '3e falhou: status %, rejeição "%"', v_row.status, v_row.justificativa_rejeicao_upj;
  END IF;
  SELECT conteudo INTO v_txt FROM prioridades_anotacoes_historico WHERE anotacao_id = v_id2 AND evento = 'aceite_rejeicao_retorno';
  IF v_txt IS DISTINCT FROM 'Rejeição aceita pelo(a) Gestor(a)/Conferente.' THEN RAISE EXCEPTION '3f falhou: histórico "%"', v_txt; END IF;
  v_ok := array_append(v_ok, '3d-3f Retorno da UPJ com prazo em dias úteis; aceite da rejeição preserva o motivo do retorno');

  -- ── 5: Conferente também vê as anotações dos 120 dias ──
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM users WHERE email = 'conferente.teste@example.com'), 'role', 'authenticated')::text, true);
  SELECT count(*) INTO v_n FROM public.prioridades_v2_anteriores(v_proc) a WHERE a.id IN (v_id, v_id2);
  IF v_n <> 2 THEN RAISE EXCEPTION '5 falhou: Conferente viu % de 2', v_n; END IF;
  v_ok := array_append(v_ok, '5 Conferente vê as anotações do processo nos 120 dias');

  RAISE EXCEPTION E'RESULTADO: TODOS OS % TESTES PASSARAM (nada foi gravado)\n- %', array_length(v_ok, 1), array_to_string(v_ok, E'\n- ');
END $$;
