-- Teste do Pacote 2 da v3 (migrations 20261230100000 e 20261230100100) — SÓ no projeto de TESTES.
--
--   npx supabase db query --linked -f scripts/prioridades-v2/teste-v3-pacote-2.sql
--
-- Termina com um erro proposital ("RESULTADO: ..."), que DESFAZ tudo.
-- Usa os usuários de seed-testes.mjs.

CREATE FUNCTION pg_temp.u(p_email text) RETURNS uuid LANGUAGE sql AS
$$ SELECT id FROM public.users WHERE email = p_email || '.teste@example.com' $$;
CREATE FUNCTION pg_temp.vestir(p_email text) RETURNS void LANGUAGE sql AS
$$ SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p_email), 'role', 'authenticated')::text, true) $$;
-- Anotação já na UPJ (o Gestor envia direto).
CREATE FUNCTION pg_temp.na_upj(p_base jsonb) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE r jsonb; BEGIN
  PERFORM pg_temp.vestir('gestor');
  r := public.prioridades_v2_criar_anotacao(p_base);
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'preparo na_upj: %', r; END IF;
  RETURN (r->>'anotacao_id')::bigint;
END $$;
CREATE FUNCTION pg_temp.em_conferencia(p_base jsonb) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE r jsonb; BEGIN
  PERFORM pg_temp.vestir('atendente');
  r := public.prioridades_v2_criar_anotacao(p_base);
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'preparo em_conferencia: %', r; END IF;
  RETURN (r->>'anotacao_id')::bigint;
END $$;
CREATE FUNCTION pg_temp.reter(p_id bigint, p_dias text) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.vestir('gestor');
  RETURN public.prioridades_v2_conferir(p_id, 'reter', NULL, false, false, NULL, jsonb_build_object('retencao_dias', p_dias));
END $$;
CREATE FUNCTION pg_temp.a(p_id bigint) RETURNS public.prioridades_anotacoes LANGUAGE sql AS
$$ SELECT * FROM public.prioridades_anotacoes WHERE id = p_id $$;

DO $$
DECLARE
  r jsonb;
  v_ok text[] := ARRAY[]::text[];
  a1 bigint; a2 bigint; b1 bigint; b2 bigint;
  x public.prioridades_anotacoes%ROWTYPE;
  v_quem text; v_n integer; v_m integer; v_data timestamptz;
  v_upj9 uuid := (SELECT id FROM public.prioridades_upjs WHERE codigo = 'FCC-11-15');
  base jsonb := jsonb_build_object('upj_id', v_upj9, 'vara', 13, 'tipo_solicitante', 'autor-exequente',
    'categoria', 'expedicao', 'tipo_prioridade', 'prazo-excedido', 'evento_folha', '12',
    'descricao_prioridade', 'Teste automático do Pacote 2.');
  p1 jsonb := base || '{"processo":"99001013920268260100"}';
  p2 jsonb := base || '{"processo":"40005255120268260373","nome_orgao_djen":"UPJ da 11ª a 15ª Varas Cíveis - Foro Central Cível"}';
BEGIN
  DELETE FROM prioridades_anotacoes WHERE processo IN ('99001013920268260100', '40005255120268260373');
  UPDATE prioridades_usuarios_perfil SET categorias_habilitadas = ARRAY['expedicao', 'mle'] WHERE usuario_id = pg_temp.u('analista.upj9');

  -- ── Dias úteis ──
  INSERT INTO prioridades_dias_sem_expediente (data, descricao, origem) VALUES ('2027-01-25', 'Teste', 'manual') ON CONFLICT DO NOTHING;
  v_data := '2027-01-18 14:20-03';
  IF public.prioridades_v2_prazo_dias_uteis(v_data, 1) <> '2027-01-19 14:20-03'
     OR public.prioridades_v2_prazo_dias_uteis(v_data, 4) <> '2027-01-22 14:20-03'
     OR public.prioridades_v2_prazo_dias_uteis(v_data, 5) <> '2027-01-26 14:20-03'
     OR public.prioridades_v2_prazo_dias_uteis('2027-01-23 09:00-03', 1) <> '2027-01-26 09:00-03' THEN
    RAISE EXCEPTION 'D1 falhou: %', public.prioridades_v2_prazo_dias_uteis(v_data, 5); END IF;
  v_ok := array_append(v_ok, 'D1 Prazo em dias úteis pula fim de semana e feriado (18/01 + 5 = 26/01)');

  -- ── Reiterada só com o que já foi enviado ──
  a1 := pg_temp.na_upj(p1);
  b1 := pg_temp.em_conferencia(p1);
  IF (pg_temp.a(a1)).reiterada OR NOT (pg_temp.a(b1)).reiterada THEN RAISE EXCEPTION 'M1 falhou'; END IF;
  v_ok := array_append(v_ok, 'M1 Anotação em conferência não marca a anterior como Reiterada na UPJ, mas alerta quem confere');

  -- ── Reter: validações ──
  r := pg_temp.reter(b1, '6');
  IF (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'R1 falhou'; END IF;
  r := pg_temp.reter(b1, NULL);
  IF (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'R1b falhou'; END IF;
  b2 := pg_temp.em_conferencia(p2);
  r := pg_temp.reter(b2, '5');
  IF (r->>'sucesso')::boolean OR r->>'erro' NOT LIKE 'Não há mais outra%' THEN RAISE EXCEPTION 'R2 falhou: %', r; END IF;
  UPDATE prioridades_anotacoes SET vara = NULL WHERE id = b1;
  r := pg_temp.reter(b1, '5');
  IF (r->>'sucesso')::boolean OR r->>'erro' NOT LIKE '%Vara%' THEN RAISE EXCEPTION 'R3 falhou: %', r; END IF;
  UPDATE prioridades_anotacoes SET vara = 13 WHERE id = b1;
  FOREACH v_quem IN ARRAY ARRAY['atendente', 'coord.upj9', 'analista.upj9'] LOOP
    PERFORM pg_temp.vestir(v_quem);
    r := public.prioridades_v2_conferir(b1, 'reter', NULL, false, false, NULL, '{"retencao_dias":"5"}');
    IF (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'R4 falhou: % reteve', v_quem; END IF;
  END LOOP;
  v_ok := array_append(v_ok, 'R1-R4 Reter: de 1 a 5 dias, com Vara, com outra em andamento, só Gestor ou Conferente');

  PERFORM pg_temp.vestir('gestor');
  r := public.prioridades_v2_retencao_opcoes(b1);
  IF jsonb_array_length(r->'prazos') <> 5 OR (r->'aguarda'->0->>'id')::bigint <> a1 THEN RAISE EXCEPTION 'R5 falhou: %', r; END IF;
  r := public.prioridades_v2_conferir(b1, 'reter', NULL, false, false, NULL, '{"retencao_dias":"5","evento_folha":"99"}');
  x := pg_temp.a(b1);
  IF NOT (r->>'sucesso')::boolean OR x.status <> 'gestor-retida' OR x.retida_aguarda <> ARRAY[a1] OR x.evento_folha <> '99'
     OR x.reiterada OR x.retida_ate <> public.prioridades_v2_prazo_dias_uteis(now(), 5) THEN RAISE EXCEPTION 'R6 falhou: % %', r, to_jsonb(x); END IF;
  v_ok := array_append(v_ok, 'R5-R6 Retida: guarda prazo, anterior e as correções do formulário; fica sem a marca Reiterada');

  -- ── Quem vê ──
  FOREACH v_quem IN ARRAY ARRAY['coord.upj9', 'analista.upj9', 'gestor', 'atendente'] LOOP
    PERFORM pg_temp.vestir(v_quem);
    v_n := CASE WHEN public.prioridades_pode_ver(b1) THEN 1 ELSE 0 END;
    SELECT count(*) INTO v_m FROM public.prioridades_v2_visiveis() a WHERE a.id = b1;
    IF v_n <> v_m OR v_n <> (CASE WHEN v_quem IN ('gestor', 'atendente') THEN 1 ELSE 0 END) THEN RAISE EXCEPTION 'V1 falhou: %', v_quem; END IF;
  END LOOP;
  PERFORM pg_temp.vestir('gestor');
  SELECT c.total INTO v_n FROM public.prioridades_v2_contadores('gestor') c WHERE c.chave = 'retidas';
  v_m := (public.prioridades_v2_listar('retidas', 'gestor')->>'total')::integer;
  IF v_n IS DISTINCT FROM v_m OR v_n < 1 THEN RAISE EXCEPTION 'V2 falhou: painel %, lista %', v_n, v_m; END IF;
  v_ok := array_append(v_ok, 'V1-V2 A UPJ não vê a Retida; painel e lista do TJSP Atende batem');

  -- ── Espera e fim do prazo ──
  PERFORM public.prioridades_v2_avaliar_retidas(NULL);
  IF (pg_temp.a(b1)).status <> 'gestor-retida' THEN RAISE EXCEPTION 'F1 falhou: não esperou'; END IF;
  PERFORM pg_temp.vestir('coord.upj9');
  PERFORM public.prioridades_marcar_em_analise(a1);
  IF (pg_temp.a(b1)).status <> 'gestor-retida' THEN RAISE EXCEPTION 'F2 falhou: Em Análise não encerra a espera'; END IF;
  UPDATE prioridades_anotacoes SET retida_ate = now() - interval '1 minute' WHERE id = b1;
  PERFORM set_config('request.jwt.claims', '', true); -- como o cron
  PERFORM public.prioridades_processar_prazos_vencidos();
  x := pg_temp.a(b1);
  IF x.status <> 'upj-pendente' OR NOT x.reiterada OR NOT (pg_temp.a(a1)).reiterada OR x.data_remessa_upj IS NULL
     OR x.retencao_resultado <> format('Aprovada automaticamente: a anotação n.º %s continuou Em Análise durante os 5 dias úteis de retenção.', a1) THEN
    RAISE EXCEPTION 'F3 falhou: %', to_jsonb(x); END IF;
  PERFORM pg_temp.vestir('coord.upj9');
  IF NOT public.prioridades_pode_ver(b1) OR (public.prioridades_v2_consultar(b1)->'anotacao') ? 'retencao_resultado' THEN RAISE EXCEPTION 'F4 falhou'; END IF;
  v_ok := array_append(v_ok, 'F1-F4 Prazo encerrado com a anterior em andamento: vai para a UPJ e as duas ficam Reiteradas; a UPJ não vê o texto interno');

  -- ── Anterior Resolvida ──
  a2 := pg_temp.na_upj(p2);
  IF NOT (pg_temp.reter(b2, '3')->>'sucesso')::boolean THEN RAISE EXCEPTION 'preparo b2'; END IF;
  PERFORM pg_temp.vestir('coord.upj9');
  r := public.prioridades_analisar(a2, 'resolver', 'Mandado expedido.');
  x := pg_temp.a(b2);
  IF NOT (r->>'sucesso')::boolean OR x.status <> 'gestor-rejeitada' OR x.retencao_desfecho <> 'reprovada'
     OR x.justificativa_rejeicao_gestor NOT LIKE '%Resposta da UPJ na n.º ' || a2 || ': "Mandado expedido."' THEN RAISE EXCEPTION 'G1 falhou: % %', r, to_jsonb(x); END IF;
  v_ok := array_append(v_ok, 'G1 Anterior Resolvida: Reprovada na hora, com a resposta da UPJ');

  -- ── Anterior Retornada, Rejeitada ou excluída ──
  FOREACH v_quem IN ARRAY ARRAY['devolver', 'rejeitar', 'excluir'] LOOP
    a2 := pg_temp.na_upj(p2);
    b2 := pg_temp.em_conferencia(p2);
    r := pg_temp.reter(b2, '1');
    IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'preparo %: %', v_quem, r; END IF;
    IF v_quem = 'excluir' THEN r := public.prioridades_v2_excluir_nova(a2);
    ELSE PERFORM pg_temp.vestir('coord.upj9'); r := public.prioridades_analisar(a2, v_quem, NULL, 'Falta endereço.'); END IF;
    x := pg_temp.a(b2);
    IF NOT (r->>'sucesso')::boolean OR x.status <> 'gestor-conferencia' OR x.retencao_desfecho <> 'conferencia' THEN
      RAISE EXCEPTION 'H1 falhou em %: % %', v_quem, r, to_jsonb(x); END IF;
    UPDATE prioridades_anotacoes SET status = 'gestor-rejeitada' WHERE id = b2;
  END LOOP;
  v_ok := array_append(v_ok, 'H1 Anterior Retornada, Rejeitada ou excluída: volta para Ag. Conferência');

  -- ── Mais de uma anterior ──
  DELETE FROM prioridades_anotacoes WHERE processo = '40005255120268260373';
  a1 := pg_temp.na_upj(p2); a2 := pg_temp.na_upj(p2);
  b1 := pg_temp.em_conferencia(p2); b2 := pg_temp.em_conferencia(p2);
  PERFORM pg_temp.reter(b1, '5'); PERFORM pg_temp.reter(b2, '5');
  PERFORM pg_temp.vestir('coord.upj9');
  PERFORM public.prioridades_analisar(a1, 'resolver', NULL);
  IF (pg_temp.a(b1)).status <> 'gestor-retida' THEN RAISE EXCEPTION 'I1 falhou: não esperou todas'; END IF;
  UPDATE prioridades_anotacoes SET retida_aguarda = ARRAY[a1] WHERE id = b2; -- só a já Resolvida
  PERFORM public.prioridades_analisar(a2, 'devolver', NULL, 'x');
  IF (pg_temp.a(b1)).status <> 'gestor-conferencia' OR (pg_temp.a(b2)).status <> 'gestor-rejeitada' THEN
    RAISE EXCEPTION 'I2 falhou: % %', (pg_temp.a(b1)).status, (pg_temp.a(b2)).status; END IF;
  v_ok := array_append(v_ok, 'I1-I2 Várias anteriores: espera todas; uma Resolvida e outra Retornada volta à conferência; todas Resolvidas reprova');

  -- ── Encerrar a retenção ──
  a2 := pg_temp.na_upj(p2);
  IF NOT (pg_temp.reter(b1, '2')->>'sucesso')::boolean THEN RAISE EXCEPTION 'preparo: reter de novo'; END IF;
  PERFORM pg_temp.vestir('atendente');
  IF (public.prioridades_v2_encerrar_retencao(b1)->>'sucesso')::boolean THEN RAISE EXCEPTION 'J1 falhou'; END IF;
  PERFORM pg_temp.vestir('gestor');
  r := public.prioridades_v2_encerrar_retencao(b1);
  IF NOT (r->>'sucesso')::boolean OR (pg_temp.a(b1)).status <> 'gestor-conferencia' THEN RAISE EXCEPTION 'J2 falhou: %', r; END IF;
  v_ok := array_append(v_ok, 'J1-J2 Encerrar a retenção: só Gestor ou Conferente; volta para Ag. Conferência');

  -- ── Mudar Categoria ──
  UPDATE prioridades_anotacoes SET data_remessa_upj = now() - interval '2 days' WHERE id = a2;
  UPDATE prioridades_anotacoes_historico SET criado_em = now() - interval '2 days' WHERE anotacao_id = a2;
  v_data := (pg_temp.a(a2)).data_remessa_upj;
  PERFORM pg_temp.vestir('gestor');
  IF (public.prioridades_v2_mudar_categoria(a2, 'movimentacao')->>'sucesso')::boolean THEN RAISE EXCEPTION 'C1 falhou: Gestor mudou'; END IF;
  PERFORM pg_temp.vestir('analista.upj9');
  PERFORM public.prioridades_marcar_em_analise(a2);
  IF (public.prioridades_v2_mudar_categoria(a2, 'expedicao')->>'sucesso')::boolean
     OR (public.prioridades_v2_mudar_categoria(a2, 'xyz')->>'sucesso')::boolean THEN RAISE EXCEPTION 'C2 falhou'; END IF;
  IF NOT ('fisicos' = ANY (public.prioridades_v2_categorias_sem_analista(a2))) OR 'expedicao' = ANY (public.prioridades_v2_categorias_sem_analista(a2)) THEN
    RAISE EXCEPTION 'C3 falhou: %', public.prioridades_v2_categorias_sem_analista(a2); END IF;
  r := public.prioridades_v2_mudar_categoria(a2, 'movimentacao');
  x := pg_temp.a(a2);
  IF NOT (r->>'sucesso')::boolean OR x.status <> 'upj-pendente' OR x.categoria <> 'movimentacao' OR x.categoria_anterior <> 'expedicao'
     OR x.data_remessa_upj <> v_data OR x.analisado_por_id IS NOT NULL THEN RAISE EXCEPTION 'C4 falhou: % %', r, to_jsonb(x); END IF;
  IF public.prioridades_pode_ver(a2) THEN RAISE EXCEPTION 'C5 falhou: Analista sem a categoria ainda vê'; END IF;
  IF (public.prioridades_v2_mudar_categoria(a2, 'mle')->>'sucesso')::boolean THEN RAISE EXCEPTION 'C6 falhou'; END IF;
  v_ok := array_append(v_ok, 'C1-C6 Mudar Categoria: só a UPJ; volta a ser Nova, na equipe certa, com a data de chegada original');

  PERFORM pg_temp.vestir('gestor');
  r := public.prioridades_v2_excluir_nova(a2);
  IF (r->>'sucesso')::boolean OR r->>'erro' NOT LIKE 'A UPJ já abriu%' THEN RAISE EXCEPTION 'C7 falhou: %', r; END IF;
  v_ok := array_append(v_ok, 'C7 Depois de mudar a categoria, o Gestor não exclui');

  -- ── Estatísticas ──
  SELECT count(*) INTO v_n FROM public.prioridades_v2_estat_eventos(now() - interval '1 hour', now() + interval '1 hour') e
    WHERE e.anotacao_id = a2 AND e.tipo = 'encaminhada';
  IF v_n <> 0 THEN RAISE EXCEPTION 'E1 falhou: a mudança contou como nova chegada'; END IF;
  PERFORM pg_temp.vestir('coord.upj9');
  PERFORM public.prioridades_analisar(a2, 'resolver', NULL);
  IF NOT EXISTS (SELECT 1 FROM public.prioridades_v2_estat_eventos(now() - interval '1 hour', now() + interval '1 hour') e
    WHERE e.anotacao_id = a2 AND e.tipo = 'resposta_upj' AND e.horas = public.prioridades_v2_horas_uteis(v_data, now())) THEN
    RAISE EXCEPTION 'E2 falhou: o tempo de resposta não conta desde a chegada'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.prioridades_v2_estat_eventos(now() - interval '1 hour', now() + interval '1 hour') e
    WHERE e.anotacao_id = b1 AND e.tipo = 'conferencia' AND e.detalhe = 'retida') THEN RAISE EXCEPTION 'E3 falhou'; END IF;
  v_ok := array_append(v_ok, 'E1-E3 Estatísticas: o tempo da UPJ conta desde a chegada; a conferência termina na retenção');

  -- ── Listas iguais à regra de acesso ──
  FOREACH v_quem IN ARRAY ARRAY['atendente', 'atendente2', 'gestor', 'conferente', 'coord.upj9', 'analista.upj9'] LOOP
    PERFORM pg_temp.vestir(v_quem);
    SELECT count(*) INTO v_n FROM prioridades_anotacoes a
    WHERE public.prioridades_pode_ver(a.id) IS DISTINCT FROM EXISTS (SELECT 1 FROM public.prioridades_v2_visiveis() v WHERE v.id = a.id)
      AND a.id IN (SELECT id FROM prioridades_anotacoes ORDER BY id DESC LIMIT 60);
    IF v_n > 0 THEN RAISE EXCEPTION 'S1 falhou para %: % diferenças', v_quem, v_n; END IF;
  END LOOP;
  v_ok := array_append(v_ok, 'S1 Listas e regra de acesso iguais para os 6 perfis');

  RAISE EXCEPTION E'RESULTADO: TODOS OS % GRUPOS PASSARAM (nada foi gravado)\n- %', array_length(v_ok, 1), array_to_string(v_ok, E'\n- ');
END $$;
