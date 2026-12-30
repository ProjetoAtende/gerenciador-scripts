-- Teste do Pacote 1 da v3 (migration 20261229220000) — SÓ no projeto de TESTES.
--
--   npx supabase db query --linked -f scripts/prioridades-v2/teste-v3-pacote-1.sql
--
-- Termina com um erro proposital ("RESULTADO: ..."), que DESFAZ tudo.
-- Usa os usuários de seed-testes.mjs.

CREATE FUNCTION pg_temp.u(p_email text) RETURNS uuid LANGUAGE sql AS
$$ SELECT id FROM public.users WHERE email = p_email || '.teste@example.com' $$;
CREATE FUNCTION pg_temp.vestir(p_email text) RETURNS void LANGUAGE sql AS
$$ SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p_email), 'role', 'authenticated')::text, true) $$;

DO $$
DECLARE
  r jsonb;
  v_ok text[] := ARRAY[]::text[];
  v_id bigint;
  v_id2 bigint;
  v_n integer;
  v_m integer;
  v_antes integer;
  v_txt text;
  v_row public.prioridades_anotacoes%ROWTYPE;
  v_quem text;
  v_upj9 uuid := (SELECT id FROM public.prioridades_upjs WHERE codigo = 'FCC-11-15');
  base jsonb := jsonb_build_object('processo', '99001013920268260100', 'upj_id', v_upj9, 'vara', 13,
    'tipo_solicitante', 'autor-exequente', 'categoria', 'mle', 'tipo_prioridade', 'prazo-excedido',
    'evento_folha', '12', 'descricao_prioridade', 'Teste automático do Pacote 1.');
BEGIN
  -- ── 1.1.1 Vara obrigatória ──
  PERFORM pg_temp.vestir('atendente');
  r := public.prioridades_v2_criar_anotacao(base - 'vara');
  IF (r->>'sucesso')::boolean OR NOT (r->'campos_pendentes' ? 'Vara') THEN RAISE EXCEPTION 'V1 falhou: %', r; END IF;
  r := public.prioridades_v2_criar_anotacao(base);
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'V2 falhou: %', r; END IF;
  v_id := (r->>'anotacao_id')::bigint;
  v_ok := array_append(v_ok, 'V1-V2 Criar sem Vara é recusado; com Vara é aceito');

  UPDATE prioridades_anotacoes SET vara = NULL WHERE id = v_id; -- como as antigas
  PERFORM pg_temp.vestir('gestor');
  r := public.prioridades_v2_conferir(v_id, 'aprovar');
  IF (r->>'sucesso')::boolean OR r->>'erro' NOT LIKE '%Vara%' THEN RAISE EXCEPTION 'V3 falhou: %', r; END IF;
  r := public.prioridades_v2_conferir(v_id, 'devolver', 'x', false, true, 'texto');
  IF (r->>'sucesso')::boolean OR r->>'erro' NOT LIKE '%Vara%' THEN RAISE EXCEPTION 'V4 falhou: %', r; END IF;
  r := public.prioridades_v2_conferir(v_id, 'aprovar', NULL, false, false, NULL, jsonb_build_object('vara', '12'));
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'V5 falhou: %', r; END IF;
  v_ok := array_append(v_ok, 'V3-V5 Conferência: sem Vara não aprova nem devolve com correção automática; com Vara, aprova');

  PERFORM pg_temp.vestir('atendente');
  r := public.prioridades_v2_criar_anotacao(base);
  v_id2 := (r->>'anotacao_id')::bigint;
  UPDATE prioridades_anotacoes SET vara = NULL WHERE id = v_id2;
  PERFORM pg_temp.vestir('gestor');
  r := public.prioridades_v2_conferir(v_id2, 'rejeitar', 'Motivo de teste');
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'V6 falhou: %', r; END IF;
  v_ok := array_append(v_ok, 'V6 Reprovar anotação antiga sem Vara continua possível');

  -- ── 1.1.2 Categorias ──
  -- O banco de testes pode já ter Analistas habilitados à mão: parte do estado inicial.
  UPDATE prioridades_usuarios_perfil SET categorias_habilitadas = array_remove(array_remove(categorias_habilitadas, 'email'), 'fisicos')
  WHERE perfil = 'analista' AND categorias_habilitadas IS NOT NULL;
  PERFORM pg_temp.vestir('atendente');
  r := public.prioridades_v2_criar_anotacao(base || '{"categoria":"email"}');
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'K1 falhou: %', r; END IF;
  v_id2 := (r->>'anotacao_id')::bigint;
  r := public.prioridades_v2_criar_anotacao(base || '{"categoria":"fisicos","tipo_prioridade":"tutela-urgencia"}');
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'K2 falhou: %', r; END IF;
  r := public.prioridades_v2_criar_anotacao(base || '{"categoria":"inexistente"}');
  IF (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'K3 falhou'; END IF;
  SELECT count(*) INTO v_n FROM prioridades_usuarios_perfil p
  WHERE p.perfil = 'analista' AND (p.categorias_habilitadas IS NULL OR p.categorias_habilitadas && ARRAY['email', 'fisicos']);
  IF v_n > 0 THEN RAISE EXCEPTION 'K4 falhou: % Analista(s) já com as categorias novas', v_n; END IF;
  PERFORM pg_temp.vestir('gestor');
  r := public.prioridades_v2_conferir(v_id2, 'aprovar');
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'K5 falhou: %', r; END IF;
  PERFORM pg_temp.vestir('analista.upj9');
  IF public.prioridades_pode_ver(v_id2) THEN RAISE EXCEPTION 'K6 falhou: Analista vê E-mail sem habilitação'; END IF;
  PERFORM pg_temp.vestir('coord.upj9');
  IF NOT public.prioridades_pode_ver(v_id2) THEN RAISE EXCEPTION 'K7 falhou: Coordenador não vê E-mail'; END IF;
  r := public.prioridades_atualizar_categorias_habilitadas(pg_temp.u('analista.upj9'), ARRAY['mle', 'email']);
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'K8 falhou: %', r; END IF;
  PERFORM pg_temp.vestir('analista.upj9');
  IF NOT public.prioridades_pode_ver(v_id2) THEN RAISE EXCEPTION 'K9 falhou: Analista habilitado não vê'; END IF;
  v_ok := array_append(v_ok, 'K1-K9 E-mail e Físicos: aceitas; Analista só vê depois de habilitado pelo Coordenador');

  -- ── 1.1.9 Tipos ──
  SELECT string_agg(codigo, ',' ORDER BY ordem) INTO v_txt FROM prioridades_tipos_prioridade;
  IF v_txt <> 'urgencia-determinada,prazo-excedido,fora-localizador,erro-material,tutela-urgencia,medico-saude,prioridade-doenca,prioridade-pcd,prioridade-idoso,prioridade-perito,outros' THEN
    RAISE EXCEPTION 'T1 falhou: %', v_txt; END IF;
  IF (SELECT count(*) <> count(DISTINCT ordem) FROM prioridades_tipos_prioridade) THEN RAISE EXCEPTION 'T2 falhou: ordem repetida'; END IF;
  v_ok := array_append(v_ok, 'T1-T2 Tipos na ordem pedida, com Tutela de Urgência depois de Erro Material');

  -- ── 1.1.5 Conferente não confere a própria ──
  UPDATE prioridades_usuarios_perfil SET vinculacao_automatica = (usuario_id IN (pg_temp.u('conferente'), pg_temp.u('gestor')));
  PERFORM pg_temp.vestir('conferente');
  FOR v_n IN 1..6 LOOP
    r := public.prioridades_v2_criar_anotacao(base);
    v_id := (r->>'anotacao_id')::bigint;
    SELECT * INTO v_row FROM prioridades_anotacoes WHERE id = v_id;
    IF v_row.conferente_vinculado_id IS DISTINCT FROM pg_temp.u('gestor') THEN
      RAISE EXCEPTION 'P1 falhou na volta %: vinculada a %', v_n, v_row.conferente_vinculado_nome; END IF;
  END LOOP;
  r := public.prioridades_v2_conferir(v_id, 'aprovar');
  IF (r->>'sucesso')::boolean OR r->>'erro' NOT LIKE 'Você criou%' THEN RAISE EXCEPTION 'P2 falhou: %', r; END IF;
  PERFORM pg_temp.vestir('atendente');
  v_m := 0;
  FOR v_n IN 1..6 LOOP
    r := public.prioridades_v2_criar_anotacao(base);
    IF (SELECT conferente_vinculado_id FROM prioridades_anotacoes WHERE id = (r->>'anotacao_id')::bigint) = pg_temp.u('conferente') THEN
      v_m := v_m + 1; v_id2 := (r->>'anotacao_id')::bigint; END IF;
  END LOOP;
  IF v_m <> 3 THEN RAISE EXCEPTION 'P3 falhou: o rodízio normal deu % de 6 ao Conferente', v_m; END IF;
  PERFORM pg_temp.vestir('conferente');
  r := public.prioridades_v2_conferir(v_id2, 'aprovar');
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'P4 falhou: %', r; END IF;
  UPDATE prioridades_usuarios_perfil SET vinculacao_automatica = (usuario_id = pg_temp.u('conferente'));
  r := public.prioridades_v2_criar_anotacao(base);
  IF (SELECT conferente_vinculado_id FROM prioridades_anotacoes WHERE id = (r->>'anotacao_id')::bigint) IS NOT NULL THEN
    RAISE EXCEPTION 'P5 falhou: sozinho na fila, deveria ficar sem vínculo'; END IF;
  v_ok := array_append(v_ok, 'P1-P5 A própria anotação nunca vai para quem a criou, nem pode ser conferida por ele; o rodízio dos demais segue meio a meio');

  -- ── 1.1.6 Regras para todos os tipos ──
  PERFORM pg_temp.vestir('gestor');
  DELETE FROM prioridades_regras_especiais_v2 WHERE upj_id = v_upj9;
  r := public.prioridades_v2_regra_salvar(v_upj9, NULL, NULL, 'Geral');
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'R1 falhou: %', r; END IF;
  PERFORM public.prioridades_v2_regra_salvar(v_upj9, '', '', 'Geral, texto novo');
  PERFORM public.prioridades_v2_regra_salvar(v_upj9, NULL, 'email', 'E-mail, todos os tipos');
  PERFORM public.prioridades_v2_regra_salvar(v_upj9, 'outros', NULL, 'Outros');
  SELECT count(*), count(*) FILTER (WHERE tipo_prioridade IS NULL AND categoria IS NULL AND texto = 'Geral, texto novo')
    INTO v_n, v_m FROM public.prioridades_v2_regras_listar() WHERE upj_id = v_upj9;
  IF v_n <> 3 OR v_m <> 1 THEN RAISE EXCEPTION 'R2 falhou: % regras, % gerais', v_n, v_m; END IF;
  PERFORM public.prioridades_v2_regra_salvar(v_upj9, NULL, NULL, '');
  IF (SELECT count(*) FROM public.prioridades_v2_regras_listar() WHERE upj_id = v_upj9) <> 2 THEN RAISE EXCEPTION 'R3 falhou'; END IF;
  v_ok := array_append(v_ok, 'R1-R3 Regra para Todos os tipos: salva, atualiza sem duplicar e remove só ela');

  -- ── 1.1.7 Exclusão ──
  PERFORM pg_temp.vestir('atendente');
  r := public.prioridades_v2_criar_anotacao(base || '{"processo":"40005255120268260373","nome_orgao_djen":"UPJ da 11ª a 15ª Varas Cíveis - Foro Central Cível"}');
  v_id := (r->>'anotacao_id')::bigint;
  PERFORM pg_temp.vestir('gestor');
  r := public.prioridades_v2_excluir_nova(v_id);
  IF (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'E1 falhou: excluiu em Ag. Conferência'; END IF;
  PERFORM public.prioridades_v2_conferir(v_id, 'aprovar');
  FOREACH v_quem IN ARRAY ARRAY['atendente', 'conferente', 'coord.upj9', 'analista.upj9'] LOOP
    PERFORM pg_temp.vestir(v_quem);
    r := public.prioridades_v2_excluir_nova(v_id);
    IF (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'E2 falhou: % excluiu', v_quem; END IF;
  END LOOP;
  PERFORM pg_temp.vestir('coord.upj9');
  IF NOT public.prioridades_pode_ver(v_id) THEN RAISE EXCEPTION 'E3 falhou: a UPJ deveria ver antes'; END IF;

  SELECT count(*) INTO v_antes FROM public.prioridades_v2_estat_eventos(now() - interval '1 day', now() + interval '1 day') e WHERE e.anotacao_id = v_id;
  PERFORM pg_temp.vestir('gestor');
  r := public.prioridades_v2_excluir_nova(v_id);
  IF NOT (r->>'sucesso')::boolean THEN RAISE EXCEPTION 'E4 falhou: %', r; END IF;
  SELECT * INTO v_row FROM prioridades_anotacoes WHERE id = v_id;
  IF v_row.status <> 'gestor-rejeitada' OR v_row.justificativa_rejeicao_gestor NOT LIKE 'Reprovada por exclusão%' OR v_row.excluida_em IS NULL THEN
    RAISE EXCEPTION 'E5 falhou: %', to_jsonb(v_row); END IF;
  IF EXISTS (SELECT 1 FROM public.prioridades_v2_estat_eventos(now() - interval '1 day', now() + interval '1 day') e
             WHERE e.anotacao_id = v_id AND e.tipo = 'reprovada') THEN RAISE EXCEPTION 'E6 falhou: contou como reprovada'; END IF;
  r := public.prioridades_v2_estatisticas_periodo(CURRENT_DATE - 1, CURRENT_DATE + 1);
  IF (SELECT (c->>'reprovada')::boolean FROM jsonb_array_elements(r->'coorte') c WHERE (c->>'anotacao_id')::bigint = v_id) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'E7 falhou: entrou na taxa do Atendente'; END IF;
  FOREACH v_quem IN ARRAY ARRAY['coord.upj9', 'analista.upj9'] LOOP
    PERFORM pg_temp.vestir(v_quem);
    IF public.prioridades_pode_ver(v_id) OR EXISTS (SELECT 1 FROM public.prioridades_v2_visiveis() a WHERE a.id = v_id) THEN
      RAISE EXCEPTION 'E8 falhou: % ainda vê a excluída', v_quem; END IF;
  END LOOP;
  v_ok := array_append(v_ok, 'E1-E8 Exclusão: só o Gestor, só Nova; vira Reprovada, some para a UPJ e fica fora da taxa de reprovação');

  PERFORM pg_temp.vestir('atendente');
  r := public.prioridades_v2_criar_anotacao(base);
  v_id := (r->>'anotacao_id')::bigint;
  PERFORM pg_temp.vestir('gestor');
  PERFORM public.prioridades_v2_conferir(v_id, 'aprovar');
  PERFORM pg_temp.vestir('coord.upj9');
  PERFORM public.prioridades_marcar_em_analise(v_id);
  PERFORM pg_temp.vestir('gestor');
  r := public.prioridades_v2_excluir_nova(v_id);
  IF (r->>'sucesso')::boolean OR r->>'erro' NOT LIKE 'A UPJ já abriu%' THEN RAISE EXCEPTION 'E9 falhou: %', r; END IF;
  v_ok := array_append(v_ok, 'E9 Depois que a UPJ abre, a exclusão é recusada');

  -- ── A UPJ só vê o que foi enviado a ela ──
  FOREACH v_txt IN ARRAY ARRAY['gestor-conferencia', 'gestor-devolvida', 'gestor-rejeitada', 'upj-pendente', 'upj-analisada', 'upj-resolvida', 'upj-devolvida', 'upj-rejeitada'] LOOP
    -- v_id: comum; v_id2: já vinculada ao Analista (o outro caminho da regra)
    UPDATE prioridades_anotacoes SET status = v_txt::public.prioridades_status, categoria = 'mle', excluida_em = NULL,
      analista_vinculado_id = CASE WHEN id = v_id2 THEN pg_temp.u('analista.upj9') END, analisado_por_id = NULL
    WHERE id IN (v_id, v_id2);
    FOREACH v_quem IN ARRAY ARRAY['coord.upj9', 'analista.upj9', 'gestor'] LOOP
      PERFORM pg_temp.vestir(v_quem);
      SELECT count(*) FILTER (WHERE public.prioridades_pode_ver(a.id)),
             count(*) FILTER (WHERE a.id IN (SELECT id FROM public.prioridades_v2_visiveis()))
        INTO v_n, v_m FROM prioridades_anotacoes a WHERE a.id IN (v_id, v_id2);
      v_antes := CASE WHEN v_quem = 'gestor' OR v_txt LIKE 'upj-%' THEN 2 ELSE 0 END;
      IF v_n <> v_antes OR v_m <> v_antes THEN
        RAISE EXCEPTION 'O1 falhou: % em %: regra % e lista %, esperado %', v_quem, v_txt, v_n, v_m, v_antes; END IF;
    END LOOP;
  END LOOP;
  v_ok := array_append(v_ok, 'O1 UPJ não vê em conferência, devolvida nem reprovada; vê todos os status da UPJ; o Gestor vê tudo');

  UPDATE prioridades_anotacoes SET status = 'gestor-conferencia' WHERE id IN (v_id, v_id2);
  INSERT INTO prioridades_designacoes (usuario_id, perfil, upj_id, inicio_em, fim_em, ativa)
  VALUES (pg_temp.u('coord.upj9'), 'conferente', NULL, CURRENT_DATE, CURRENT_DATE, true);
  PERFORM pg_temp.vestir('coord.upj9');
  IF NOT public.prioridades_pode_ver(v_id) OR NOT EXISTS (SELECT 1 FROM public.prioridades_v2_visiveis() a WHERE a.id = v_id) THEN
    RAISE EXCEPTION 'O2 falhou: Coordenador designado Conferente não vê a conferência'; END IF;
  v_ok := array_append(v_ok, 'O2 Coordenador com designação de Conferente continua vendo as em conferência');

  -- ── Visibilidade: a função das listas igual à regra de acesso, para cada perfil ──
  UPDATE prioridades_anotacoes SET analisado_por_id = pg_temp.u('analista.upj9')
  WHERE id IN (SELECT id FROM prioridades_anotacoes WHERE upj_id = v_upj9 ORDER BY id DESC LIMIT 5);
  FOREACH v_quem IN ARRAY ARRAY['atendente', 'atendente2', 'gestor', 'conferente', 'coord.upj9', 'analista.upj9'] LOOP
    PERFORM pg_temp.vestir(v_quem);
    SELECT count(*) INTO v_n FROM (
      (SELECT id FROM public.prioridades_v2_visiveis() EXCEPT SELECT a.id FROM prioridades_anotacoes a WHERE public.prioridades_pode_ver(a.id))
      UNION ALL
      (SELECT a.id FROM prioridades_anotacoes a WHERE public.prioridades_pode_ver(a.id) EXCEPT SELECT id FROM public.prioridades_v2_visiveis())) x;
    IF v_n > 0 THEN RAISE EXCEPTION 'S1 falhou para %: % diferenças', v_quem, v_n; END IF;
  END LOOP;
  v_ok := array_append(v_ok, 'S1 Listas e regra de acesso iguais para os 6 perfis');

  RAISE EXCEPTION E'RESULTADO: TODOS OS % GRUPOS PASSARAM (nada foi gravado)\n- %', array_length(v_ok, 1), array_to_string(v_ok, E'\n- ');
END $$;
