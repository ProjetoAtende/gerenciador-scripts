-- Estatísticas da v2 (pedido do Celso e da Dra. Paula, 06/12/2026).
--
-- Tudo é calculado a partir do histórico (prioridades_anotacoes_historico), que
-- registra cada passo de cada anotação com data e hora. Regra combinada com o
-- Celso: um número entra no período pelo que ACONTECEU no período (ex.: a
-- aprovação feita em 02/12 entra no relatório de dezembro, mesmo que a
-- anotação tenha sido criada em novembro). Tempos contam só dias com
-- expediente (sem sábados, domingos e prioridades_dias_sem_expediente).
--
-- Só o Gestor (perfil ou designação em vigor) consulta. Somente acréscimos.

-- ── Quem pode ver as estatísticas ──
CREATE OR REPLACE FUNCTION public.prioridades_v2_eh_gestor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.prioridades_usuarios_perfil p
      WHERE p.usuario_id = auth.uid() AND p.ativo AND p.perfil = 'gestor'
    )
    OR public.prioridades_designacao_ativa(ARRAY['gestor']::public.prioridades_perfil_tipo[])
  );
$$;

-- ── Horas entre dois momentos, contando só dias com expediente ──
-- Mesma ideia do prazo de 24 h (prioridades_prazo_24h): o relógio corre 24 h
-- por dia útil; sábados, domingos e dias sem expediente não contam. Fuso de São Paulo.
CREATE OR REPLACE FUNCTION public.prioridades_v2_horas_uteis(p_inicio timestamptz, p_fim timestamptz)
RETURNS numeric
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT round(coalesce(sum(extract(epoch FROM
           least(p_fim, ((g.dia + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo'))
           - greatest(p_inicio, (g.dia::timestamp AT TIME ZONE 'America/Sao_Paulo'))
         )), 0) / 3600.0, 2)
  FROM (
    SELECT d::date AS dia
    FROM generate_series((p_inicio AT TIME ZONE 'America/Sao_Paulo')::date,
                         (p_fim AT TIME ZONE 'America/Sao_Paulo')::date,
                         interval '1 day') d
  ) g
  WHERE p_inicio IS NOT NULL AND p_fim IS NOT NULL AND p_fim > p_inicio
    AND extract(dow FROM g.dia) NOT IN (0, 6)
    AND NOT EXISTS (SELECT 1 FROM public.prioridades_dias_sem_expediente s WHERE s.data = g.dia);
$$;

-- ── Fatos de um intervalo, lidos do histórico ──
-- tipo:
--   criada       criação (detalhe 'direta' quando foi criada por Gestor e já foi à UPJ)
--   devolvida    devolução pelo Gestor/Conferente
--   aprovada     aprovação na conferência
--   reprovada    reprovação na conferência, aceite da reprovação ou reprovação automática por prazo
--   encaminhada  entrada na UPJ como Nova (aprovada, direta do Gestor ou reenviada após correção)
--   resolvida / retornada / rejeitada   saída da UPJ (rejeitada inclui o aceite do retorno e a automática)
--   conferencia  primeira decisão da conferência; horas = da criação até ela
--   resposta_upj decisão da própria UPJ (detalhe resolvida/retornada/rejeitada);
--                horas = da entrada como Nova até a decisão; horas_leitura = até a primeira leitura
-- As contagens são feitas por anotação (uma anotação devolvida duas vezes conta uma).
CREATE OR REPLACE FUNCTION public.prioridades_v2_estat_eventos(p_inicio timestamptz, p_fim timestamptz)
RETURNS TABLE (anotacao_id bigint, tipo text, detalhe text, quando timestamptz, horas numeric, horas_leitura numeric)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
  WITH h AS (
    SELECT h.id, h.anotacao_id, h.status_anterior, h.status_novo, h.evento, h.criado_em
    FROM public.prioridades_anotacoes_historico h
    WHERE h.criado_em >= p_inicio AND h.criado_em < p_fim
  ),
  simples AS (
    SELECT h.anotacao_id,
           CASE
             WHEN h.status_anterior IS NULL AND h.evento = 'criacao' THEN 'criada'
             WHEN h.evento = 'devolucao_gestor' THEN 'devolvida'
             WHEN h.evento = 'aprovacao' THEN 'aprovada'
             WHEN h.status_novo = 'gestor-rejeitada' THEN 'reprovada'
             WHEN h.status_novo = 'upj-resolvida' THEN 'resolvida'
             WHEN h.status_novo = 'upj-devolvida' THEN 'retornada'
             WHEN h.status_novo = 'upj-rejeitada' THEN 'rejeitada'
           END AS tipo,
           CASE WHEN h.status_anterior IS NULL AND h.evento = 'criacao' AND h.status_novo = 'upj-pendente' THEN 'direta' END AS detalhe,
           h.criado_em
    FROM h
    UNION ALL
    SELECT h.anotacao_id, 'encaminhada', NULL, h.criado_em
    FROM h
    WHERE h.status_novo = 'upj-pendente' AND h.status_anterior IS DISTINCT FROM 'upj-pendente'
  ),
  conferencias AS (
    -- Primeira decisão da conferência de cada anotação, se ela caiu no intervalo.
    SELECT d.anotacao_id, d.evento, d.criado_em, c.criado_em AS criada_em
    FROM (
      SELECT DISTINCT ON (x.anotacao_id) x.anotacao_id, x.evento, x.criado_em
      FROM public.prioridades_anotacoes_historico x
      WHERE x.evento IN ('aprovacao', 'devolucao_gestor', 'rejeicao_gestor')
        AND x.anotacao_id IN (SELECT anotacao_id FROM h WHERE evento IN ('aprovacao', 'devolucao_gestor', 'rejeicao_gestor'))
      ORDER BY x.anotacao_id, x.criado_em, x.id
    ) d
    JOIN LATERAL (
      SELECT c.criado_em FROM public.prioridades_anotacoes_historico c
      WHERE c.anotacao_id = d.anotacao_id AND c.status_anterior IS NULL AND c.evento = 'criacao'
      ORDER BY c.criado_em LIMIT 1
    ) c ON true
    WHERE d.criado_em >= p_inicio AND d.criado_em < p_fim
  ),
  respostas AS (
    -- Decisões tomadas pela própria UPJ (a partir de Nova ou Em Análise).
    SELECT h.anotacao_id, h.criado_em,
           CASE h.status_novo WHEN 'upj-resolvida' THEN 'resolvida' WHEN 'upj-devolvida' THEN 'retornada' ELSE 'rejeitada' END AS detalhe,
           e.criado_em AS entrada_em,
           (SELECT min(l.criado_em) FROM public.prioridades_anotacoes_historico l
             WHERE l.anotacao_id = h.anotacao_id AND l.evento = 'leitura_upj'
               AND l.criado_em >= e.criado_em AND l.criado_em <= h.criado_em) AS leitura_em
    FROM h
    JOIN LATERAL (
      SELECT x.criado_em FROM public.prioridades_anotacoes_historico x
      WHERE x.anotacao_id = h.anotacao_id AND x.status_novo = 'upj-pendente'
        AND x.status_anterior IS DISTINCT FROM 'upj-pendente' AND x.criado_em <= h.criado_em
      ORDER BY x.criado_em DESC, x.id DESC LIMIT 1
    ) e ON true
    WHERE h.status_anterior IN ('upj-pendente', 'upj-analisada')
      AND h.status_novo IN ('upj-resolvida', 'upj-devolvida', 'upj-rejeitada')
  )
  SELECT s.anotacao_id, s.tipo, s.detalhe, s.criado_em, NULL::numeric, NULL::numeric
  FROM simples s WHERE s.tipo IS NOT NULL
  UNION ALL
  SELECT c.anotacao_id, 'conferencia',
         CASE c.evento WHEN 'aprovacao' THEN 'aprovada' WHEN 'devolucao_gestor' THEN 'devolvida' ELSE 'reprovada' END,
         c.criado_em, public.prioridades_v2_horas_uteis(c.criada_em, c.criado_em), NULL
  FROM conferencias c
  UNION ALL
  SELECT r.anotacao_id, 'resposta_upj', r.detalhe, r.criado_em,
         public.prioridades_v2_horas_uteis(r.entrada_em, r.criado_em),
         CASE WHEN r.leitura_em IS NOT NULL THEN public.prioridades_v2_horas_uteis(r.entrada_em, r.leitura_em) END
  FROM respostas r;
$$;

-- ── Atendimentos resolvidos do Balcão Virtual, por mês encerrado ──
CREATE TABLE IF NOT EXISTS public.prioridades_atendimentos_mensais (
  mes date PRIMARY KEY CHECK (mes = date_trunc('month', mes)::date),
  quantidade integer NOT NULL CHECK (quantidade >= 0),
  atualizado_por uuid REFERENCES public.users(id),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.prioridades_atendimentos_mensais ENABLE ROW LEVEL SECURITY;
-- Sem políticas: leitura e gravação só pelas funções abaixo (que conferem o Gestor).
REVOKE ALL ON TABLE public.prioridades_atendimentos_mensais FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.prioridades_atendimentos_mensais TO service_role;

CREATE OR REPLACE FUNCTION public.prioridades_v2_atendimentos_salvar(p_mes date, p_quantidade integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_mes date := date_trunc('month', p_mes)::date;
BEGIN
  IF NOT public.prioridades_v2_eh_gestor() THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Só o Gestor pode informar os atendimentos.');
  END IF;
  IF v_mes IS NULL OR v_mes >= date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo'))::date THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Só é possível gravar meses já encerrados.');
  END IF;
  IF p_quantidade IS NULL THEN
    DELETE FROM public.prioridades_atendimentos_mensais WHERE mes = v_mes;
  ELSIF p_quantidade < 0 THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'A quantidade não pode ser negativa.');
  ELSE
    INSERT INTO public.prioridades_atendimentos_mensais (mes, quantidade, atualizado_por, atualizado_em)
    VALUES (v_mes, p_quantidade, auth.uid(), now())
    ON CONFLICT (mes) DO UPDATE SET quantidade = excluded.quantidade, atualizado_por = excluded.atualizado_por, atualizado_em = now();
  END IF;
  RETURN jsonb_build_object('sucesso', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.prioridades_v2_atendimentos_listar()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
BEGIN
  IF NOT public.prioridades_v2_eh_gestor() THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Só o Gestor pode ver os atendimentos.');
  END IF;
  RETURN jsonb_build_object('sucesso', true, 'atendimentos', coalesce((
    SELECT jsonb_agg(jsonb_build_object('mes', m.mes, 'quantidade', m.quantidade) ORDER BY m.mes DESC)
    FROM public.prioridades_atendimentos_mensais m), '[]'::jsonb));
END;
$$;

-- ── Levantamento de um período (datas inclusivas, no fuso de São Paulo) ──
-- Devolve os fatos e os dados das anotações envolvidas; a tela soma, ranqueia e lista.
CREATE OR REPLACE FUNCTION public.prioridades_v2_estatisticas_periodo(p_inicio date, p_fim date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_ini timestamptz := (p_inicio::timestamp AT TIME ZONE 'America/Sao_Paulo');
  v_fim timestamptz := ((p_fim + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo');
  v_res jsonb;
BEGIN
  IF NOT public.prioridades_v2_eh_gestor() THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'As estatísticas são exclusivas do Gestor.');
  END IF;
  IF p_inicio IS NULL OR p_fim IS NULL OR p_fim < p_inicio THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Período inválido.');
  END IF;
  IF p_fim - p_inicio > 1100 THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Escolha um período de até 3 anos.');
  END IF;

  WITH ev AS (
    SELECT * FROM public.prioridades_v2_estat_eventos(v_ini, v_fim)
  ),
  -- Contagens: uma vez por anotação e por tipo (vale o primeiro fato do período).
  contagem AS (
    SELECT DISTINCT ON (e.anotacao_id, e.tipo) e.*
    FROM ev e
    WHERE e.tipo NOT IN ('conferencia', 'resposta_upj')
    ORDER BY e.anotacao_id, e.tipo, e.quando
  ),
  fatos AS (
    SELECT * FROM contagem
    UNION ALL
    SELECT * FROM ev WHERE tipo IN ('conferencia', 'resposta_upj')
  )
  SELECT jsonb_build_object(
    'sucesso', true,
    'eventos', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'anotacao_id', f.anotacao_id, 'tipo', f.tipo, 'detalhe', f.detalhe, 'quando', f.quando,
        'horas', f.horas, 'horas_leitura', f.horas_leitura) ORDER BY f.quando) FROM fatos f), '[]'::jsonb),
    'anotacoes', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', a.id, 'processo', a.processo, 'data_anotacao', a.data_anotacao,
        'criador_id', a.criador_id, 'criador_nome', coalesce(nullif(trim(u.nome), ''), a.criador_nome),
        'criador_perfil', a.criador_perfil, 'upj_id', a.upj_id, 'vara', a.vara,
        'tipo_prioridade', a.tipo_prioridade, 'categoria', a.categoria, 'status', a.status,
        'urgentissima', (a.urgentissimo OR a.urgentissimo_auto), 'reiterada', a.reiterada) ORDER BY a.id)
      FROM public.prioridades_anotacoes a
      LEFT JOIN public.users u ON u.id = a.criador_id
      WHERE a.id IN (SELECT DISTINCT anotacao_id FROM fatos)), '[]'::jsonb),
    'atendimentos', coalesce((SELECT jsonb_agg(jsonb_build_object('mes', m.mes, 'quantidade', m.quantidade) ORDER BY m.mes)
      FROM public.prioridades_atendimentos_mensais m
      WHERE m.mes >= date_trunc('month', p_inicio)::date AND m.mes <= p_fim), '[]'::jsonb)
  ) INTO v_res;

  RETURN v_res;
END;
$$;

-- ── Levantamento mensal (do mês de p_inicio ao mês de p_fim) ──
-- Uma linha por mês, UPJ e tipo, já contada por anotação dentro de cada mês.
CREATE OR REPLACE FUNCTION public.prioridades_v2_estatisticas_mensal(p_inicio date, p_fim date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_mes_ini date := date_trunc('month', p_inicio)::date;
  v_mes_fim date := date_trunc('month', p_fim)::date;
  v_ini timestamptz;
  v_fim timestamptz;
  v_res jsonb;
BEGIN
  IF NOT public.prioridades_v2_eh_gestor() THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'As estatísticas são exclusivas do Gestor.');
  END IF;
  IF v_mes_ini IS NULL OR v_mes_fim IS NULL OR v_mes_fim < v_mes_ini THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Período inválido.');
  END IF;
  IF v_mes_fim > (v_mes_ini + interval '36 months')::date THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Escolha até 36 meses.');
  END IF;
  v_ini := (v_mes_ini::timestamp AT TIME ZONE 'America/Sao_Paulo');
  v_fim := ((v_mes_fim + interval '1 month')::timestamp AT TIME ZONE 'America/Sao_Paulo');

  WITH ev AS (
    SELECT e.*, date_trunc('month', e.quando AT TIME ZONE 'America/Sao_Paulo')::date AS mes
    FROM public.prioridades_v2_estat_eventos(v_ini, v_fim) e
  ),
  contagem AS (
    SELECT DISTINCT ON (e.mes, e.anotacao_id, e.tipo) e.*
    FROM ev e
    WHERE e.tipo NOT IN ('conferencia', 'resposta_upj')
    ORDER BY e.mes, e.anotacao_id, e.tipo, e.quando
  ),
  linhas AS (
    SELECT c.mes, a.upj_id, c.tipo, count(*)::int AS n, NULL::numeric AS soma_horas, 0 AS n_horas,
           NULL::numeric AS soma_leitura, 0 AS n_leitura
    FROM contagem c JOIN public.prioridades_anotacoes a ON a.id = c.anotacao_id
    GROUP BY c.mes, a.upj_id, c.tipo
    UNION ALL
    -- Urgentíssimas e Reiteradas entre as encaminhadas do mês.
    SELECT c.mes, a.upj_id, x.tipo, count(*)::int, NULL, 0, NULL, 0
    FROM contagem c
    JOIN public.prioridades_anotacoes a ON a.id = c.anotacao_id
    CROSS JOIN LATERAL (VALUES
      ('urgentissima', a.urgentissimo OR a.urgentissimo_auto),
      ('reiterada', a.reiterada)) x(tipo, marca)
    WHERE c.tipo = 'encaminhada' AND x.marca
    GROUP BY c.mes, a.upj_id, x.tipo
    UNION ALL
    SELECT e.mes, a.upj_id, e.tipo, count(*)::int, sum(e.horas), count(e.horas)::int,
           sum(e.horas_leitura), count(e.horas_leitura)::int
    FROM ev e JOIN public.prioridades_anotacoes a ON a.id = e.anotacao_id
    WHERE e.tipo IN ('conferencia', 'resposta_upj')
    GROUP BY e.mes, a.upj_id, e.tipo
  )
  SELECT jsonb_build_object(
    'sucesso', true,
    'linhas', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'mes', l.mes, 'upj_id', l.upj_id, 'tipo', l.tipo, 'n', l.n,
        'soma_horas', l.soma_horas, 'n_horas', l.n_horas,
        'soma_leitura', l.soma_leitura, 'n_leitura', l.n_leitura) ORDER BY l.mes, l.tipo) FROM linhas l), '[]'::jsonb),
    'atendimentos', coalesce((SELECT jsonb_agg(jsonb_build_object('mes', m.mes, 'quantidade', m.quantidade) ORDER BY m.mes)
      FROM public.prioridades_atendimentos_mensais m WHERE m.mes BETWEEN v_mes_ini AND v_mes_fim), '[]'::jsonb)
  ) INTO v_res;

  RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION public.prioridades_v2_eh_gestor() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prioridades_v2_horas_uteis(timestamptz, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prioridades_v2_estat_eventos(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prioridades_v2_atendimentos_salvar(date, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prioridades_v2_atendimentos_listar() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prioridades_v2_estatisticas_periodo(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prioridades_v2_estatisticas_mensal(date, date) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.prioridades_v2_eh_gestor() TO authenticated;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_horas_uteis(timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_atendimentos_salvar(date, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_atendimentos_listar() TO authenticated;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_estatisticas_periodo(date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_estatisticas_mensal(date, date) TO authenticated;
