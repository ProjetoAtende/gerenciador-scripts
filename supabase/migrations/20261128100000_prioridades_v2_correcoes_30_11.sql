-- ════════════════════════════════════════════════════════════════════════════
-- Prioridades e Urgências v2 — correções antes do uso oficial (30/11/2026)
-- ════════════════════════════════════════════════════════════════════════════
-- Pedidos do Celso em 28/11/2026, depois dos testes com os usuários:
--
--   1  O lado do TJSP Atende (Atendente, Gestor, Conferente) vê TODAS as anotações
--      do processo nos últimos 120 dias e pode abri-las para consulta. O Histórico
--      Geral do Atendente continua só com as dele (prioridades_pode_ver não muda).
--                                        → prioridades_v2_lado_atende
--                                        → prioridades_v2_anteriores (refeita)
--                                        → prioridades_v2_consultar (nova)
--   2  Sem rodízio na UPJ: Analistas e Coordenadores já veem tudo da sua UPJ
--      (filtrado pelas categorias); ninguém mais é "vinculado" automaticamente.
--                                        → prioridades_proximo_da_fila (escopo 'upj')
--   3  No quadro dos 120 dias aparece o motivo REAL da devolução/retorno, e não
--      o texto do aceite.                → prioridades_v2_anteriores (devolve
--                                          justificativa_devolucao_gestor)
--                                        → prioridades_v2_aceitar_* (novas)
--   6  Prazo de 24 h da devolução do Gestor volta a pular sábados, domingos e os
--      "Dias sem expediente" (vale para a v1 também, autorizado pelo Celso).
--                                        → prioridades_conferir e prioridades_v2_conferir
--
-- Itens 4 e 5 são só de tela. As funções da v1 tocadas aqui (prioridades_conferir
-- e prioridades_proximo_da_fila) recebem uma troca pontual de texto, aplicada sobre
-- a definição que está no banco, para não reescrever o resto delas.
-- Idempotente: pode rodar de novo sem efeito.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────
-- 6. Prazo de 24 h em dias com expediente (v1 e v2)
-- ─────────────────────────────────────────────────────────────────────────
-- A função certa (prioridades_prazo_24h) existe desde 15/10/2026. A migration de
-- 19/10 voltou a usar "agora + 24 horas" na devolução do Gestor, e a v2 copiou.

DO $$
DECLARE
  v_fn text;
  v_def text;
  v_novo text;
BEGIN
  FOREACH v_fn IN ARRAY ARRAY[
    'public.prioridades_conferir(bigint,text,text,boolean,boolean,text,jsonb)',
    'public.prioridades_v2_conferir(bigint,text,text,boolean,boolean,text,jsonb)'
  ] LOOP
    v_def := pg_get_functiondef(v_fn::regprocedure);
    v_novo := replace(v_def, 'now() + interval ''24 hours''', 'public.prioridades_prazo_24h(now())');
    IF v_novo <> v_def THEN
      EXECUTE v_novo;
      RAISE NOTICE 'Prazo corrigido em %', v_fn;
    ELSIF position('public.prioridades_prazo_24h(now())' IN v_def) = 0 THEN
      RAISE EXCEPTION 'Trecho do prazo não encontrado em %', v_fn;
    END IF;
  END LOOP;
END $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 2. Sem rodízio na UPJ
-- ─────────────────────────────────────────────────────────────────────────
-- Todas as chamadas (criação, conferência e prazos vencidos, na v1 e na v2) já
-- tratam "ninguém na fila": a anotação fica sem analista_vinculado. O rodízio
-- do TJSP Atende (Conferentes) continua igual.

DO $$
DECLARE
  v_fn text := 'public.prioridades_proximo_da_fila(text,uuid,text)';
  v_def text;
  v_novo text;
BEGIN
  v_def := pg_get_functiondef(v_fn::regprocedure);
  IF position('Rodízio da UPJ desligado' IN v_def) > 0 THEN
    RETURN;
  END IF;
  v_novo := regexp_replace(
    v_def,
    'ELSIF p_escopo = ''upj'' THEN(\s+)v_perfis := ',
    'ELSIF p_escopo = ''upj'' THEN\1-- Rodízio da UPJ desligado em 28/11/2026 (pedido do Celso):\1-- Analistas e Coordenadores veem tudo da UPJ; ninguém é vinculado.\1RETURN;\1v_perfis := '
  );
  IF v_novo = v_def THEN
    RAISE EXCEPTION 'Trecho do escopo upj não encontrado em %', v_fn;
  END IF;
  EXECUTE v_novo;
END $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 1. Quem é do lado do TJSP Atende
-- ─────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.prioridades_v2_lado_atende()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.prioridades_usuarios_perfil p
            WHERE p.usuario_id = auth.uid() AND p.ativo
              AND p.perfil IN ('atendente', 'gestor', 'conferente'))
    OR EXISTS (SELECT 1 FROM public.prioridades_designacoes d
               WHERE d.usuario_id = auth.uid() AND d.ativa
                 AND d.inicio_em <= CURRENT_DATE
                 AND (d.fim_em IS NULL OR d.fim_em >= CURRENT_DATE)
                 AND d.perfil IN ('gestor', 'conferente'))
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role::text = 'admin')
  );
$$;

COMMENT ON FUNCTION public.prioridades_v2_lado_atende() IS
  'v2: verdadeiro para Atendente, Gestor, Conferente (perfil ou designação ativa) e admin.';

REVOKE ALL ON FUNCTION public.prioridades_v2_lado_atende() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_lado_atende() TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- 1 e 3. Anotações anteriores (120 dias)
-- ─────────────────────────────────────────────────────────────────────────
-- Muda o tipo de retorno (coluna nova), por isso DROP + CREATE.
-- Lado do Atende: todas as anotações do processo. UPJ: a regra de sempre.

DROP FUNCTION IF EXISTS public.prioridades_v2_anteriores(text, integer);

CREATE FUNCTION public.prioridades_v2_anteriores(p_processo text, p_dias integer DEFAULT 120)
RETURNS TABLE (
  id bigint,
  status public.prioridades_status,
  data_anotacao timestamptz,
  descricao_prioridade text,
  descricao_resumida text,
  criador_nome text,
  tipo_prioridade text,
  upj_codigo text,
  observacao_adicional_upj text,
  justificativa_devolucao_upj text,
  justificativa_rejeicao_upj text,
  justificativa_devolucao_gestor text,
  justificativa_rejeicao_gestor text,
  data_resolucao_upj timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
  WITH quem AS (SELECT public.prioridades_v2_lado_atende() AS atende)
  SELECT a.id, a.status, a.data_anotacao, a.descricao_prioridade, a.descricao_resumida,
         a.criador_nome, a.tipo_prioridade, u.codigo,
         a.observacao_adicional_upj, a.justificativa_devolucao_upj, a.justificativa_rejeicao_upj,
         CASE WHEN q.atende THEN a.justificativa_devolucao_gestor END,
         CASE WHEN q.atende THEN a.justificativa_rejeicao_gestor END,
         (SELECT max(h.criado_em) FROM public.prioridades_anotacoes_historico h
          WHERE h.anotacao_id = a.id AND h.evento IN ('resolucao_upj', 'rejeicao_upj', 'retorno_upj'))
  FROM public.prioridades_anotacoes a
  CROSS JOIN quem q
  LEFT JOIN public.prioridades_upjs u ON u.id = a.upj_id
  WHERE a.processo = regexp_replace(p_processo, '\D', '', 'g')
    AND a.data_anotacao >= now() - make_interval(days => GREATEST(p_dias, 1))
    AND (q.atende OR public.prioridades_pode_ver(a.id))
  ORDER BY a.data_anotacao DESC
  LIMIT 20;
$$;

COMMENT ON FUNCTION public.prioridades_v2_anteriores(text, integer) IS
  'v2 (item E, revisto em 28/11/2026): anotações do processo nos últimos dias. O lado do TJSP Atende vê todas; a UPJ segue prioridades_pode_ver e não recebe os motivos do Gestor.';

REVOKE ALL ON FUNCTION public.prioridades_v2_anteriores(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_anteriores(text, integer) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- 1. Consulta de uma anotação (botão "Ver anotação" do quadro dos 120 dias)
-- ─────────────────────────────────────────────────────────────────────────
-- Só leitura. Lado do Atende: qualquer anotação, com histórico. Outros perfis:
-- só o que prioridades_pode_ver libera, sem histórico e sem os campos internos.

CREATE OR REPLACE FUNCTION public.prioridades_v2_consultar(p_anotacao_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_row public.prioridades_anotacoes%ROWTYPE;
  v_atende boolean := public.prioridades_v2_lado_atende();
  v_historico jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Sessão expirada.');
  END IF;

  SELECT * INTO v_row FROM public.prioridades_anotacoes WHERE id = p_anotacao_id;
  IF NOT FOUND OR NOT (v_atende OR public.prioridades_pode_ver(p_anotacao_id)) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Anotação não encontrada.');
  END IF;

  IF v_atende THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(h) ORDER BY h.criado_em DESC), '[]'::jsonb)
    INTO v_historico
    FROM public.prioridades_anotacoes_historico h
    WHERE h.anotacao_id = p_anotacao_id;

    RETURN jsonb_build_object('sucesso', true, 'anotacao', to_jsonb(v_row), 'historico', v_historico);
  END IF;

  RETURN jsonb_build_object(
    'sucesso', true,
    'anotacao', to_jsonb(v_row) - ARRAY['observacao_adicional_atende', 'observacao_adicional_gestor',
                                        'justificativa_devolucao_gestor', 'justificativa_rejeicao_gestor',
                                        'resposta_atendente', 'competencia_excecao'],
    'historico', '[]'::jsonb);
END;
$$;

COMMENT ON FUNCTION public.prioridades_v2_consultar(bigint) IS
  'v2 (28/11/2026): consulta só de leitura de uma anotação, usada no quadro dos 120 dias.';

REVOKE ALL ON FUNCTION public.prioridades_v2_consultar(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_consultar(bigint) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- 3 e 4. Aceites (v2): não gravam mais o texto do aceite como "motivo"
-- ─────────────────────────────────────────────────────────────────────────
-- Cópias das funções da v1 (20261019120000), com duas diferenças:
--   • o campo de justificativa fica como está (o motivo real é o da devolução
--     ou do retorno, que continua guardado);
--   • o histórico registra uma frase curta.

CREATE OR REPLACE FUNCTION public.prioridades_v2_aceitar_reprovacao(p_anotacao_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_row public.prioridades_anotacoes%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.prioridades_anotacoes WHERE id = p_anotacao_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Anotação não encontrada.');
  END IF;
  IF v_row.criador_id IS DISTINCT FROM auth.uid() THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Apenas o autor da anotação pode aceitar a reprovação.');
  END IF;
  IF v_row.status <> 'gestor-devolvida' THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'A anotação não está devolvida pelo Gestor.');
  END IF;
  IF v_row.prazo_resposta_em IS NOT NULL AND now() > v_row.prazo_resposta_em THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Prazo de resposta encerrado.');
  END IF;

  UPDATE public.prioridades_anotacoes
  SET status = 'gestor-rejeitada',
      prazo_resposta_em = NULL,
      atualizado_em = now()
  WHERE id = p_anotacao_id;

  PERFORM public.prioridades_registrar_historico(
    p_anotacao_id, v_row.status, 'gestor-rejeitada', 'aceite_reprovacao',
    'Reprovação aceita pelo(a) Atendente.');

  PERFORM public.prioridades_recalcular_especiais(v_row.processo);

  RETURN jsonb_build_object('sucesso', true, 'status', 'gestor-rejeitada');
END;
$$;

REVOKE ALL ON FUNCTION public.prioridades_v2_aceitar_reprovacao(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_aceitar_reprovacao(bigint) TO authenticated;

CREATE OR REPLACE FUNCTION public.prioridades_v2_aceitar_rejeicao_retorno(p_anotacao_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_row public.prioridades_anotacoes%ROWTYPE;
  v_perfil public.prioridades_perfil_tipo;
  v_eh_gestor boolean;
  v_eh_conferente boolean;
BEGIN
  SELECT p.perfil INTO v_perfil
  FROM public.prioridades_usuarios_perfil p
  WHERE p.usuario_id = auth.uid() AND p.ativo;

  v_eh_gestor := COALESCE(
    v_perfil = 'gestor'
    OR public.prioridades_designacao_ativa(ARRAY['gestor']::public.prioridades_perfil_tipo[]),
    false
  );
  v_eh_conferente := COALESCE(
    v_perfil = 'conferente'
    OR public.prioridades_designacao_ativa(ARRAY['conferente']::public.prioridades_perfil_tipo[]),
    false
  );

  IF NOT (v_eh_gestor OR v_eh_conferente) THEN
    RETURN jsonb_build_object('sucesso', false,
      'erro', 'Apenas Gestor ou Conferente Designado pode aceitar a rejeição do retorno.');
  END IF;

  SELECT * INTO v_row FROM public.prioridades_anotacoes WHERE id = p_anotacao_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Anotação não encontrada.');
  END IF;
  IF v_row.status <> 'upj-devolvida' THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'A anotação não está retornada pela UPJ.');
  END IF;

  IF NOT v_eh_gestor
     AND v_row.conferente_vinculado_id IS DISTINCT FROM auth.uid()
     AND v_row.conferido_por_id IS DISTINCT FROM auth.uid() THEN
    RETURN jsonb_build_object('sucesso', false,
      'erro', 'Esta anotação retornada está vinculada a outra pessoa.');
  END IF;

  UPDATE public.prioridades_anotacoes
  SET status = 'upj-rejeitada',
      prazo_resposta_em = NULL,
      rejeicao_automatica = false,
      atualizado_em = now()
  WHERE id = p_anotacao_id;

  PERFORM public.prioridades_registrar_historico(
    p_anotacao_id, v_row.status, 'upj-rejeitada', 'aceite_rejeicao_retorno',
    'Rejeição aceita pelo(a) Gestor(a)/Conferente.');

  PERFORM public.prioridades_recalcular_especiais(v_row.processo);

  RETURN jsonb_build_object('sucesso', true, 'status', 'upj-rejeitada');
END;
$$;

REVOKE ALL ON FUNCTION public.prioridades_v2_aceitar_rejeicao_retorno(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_aceitar_rejeicao_retorno(bigint) TO authenticated;

COMMIT;
