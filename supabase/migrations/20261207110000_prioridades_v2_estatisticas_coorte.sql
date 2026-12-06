-- Estatísticas, ajuste pedido pela Dra. Paula (06/12/2026): o levantamento do período
-- passa a trazer também o destino, até hoje, das anotações criadas no período
-- ("coorte"), base do botão "Por atendente (%)" do TJSP Atende. Só muda
-- prioridades_v2_estatisticas_periodo (mesma assinatura e permissões).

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
      WHERE m.mes >= date_trunc('month', p_inicio)::date AND m.mes <= p_fim), '[]'::jsonb),
    -- Destino, até hoje, das anotações criadas no período que passaram pela conferência
    -- (as diretas do Gestor ficam fora). Base do "Por atendente (%)".
    'coorte', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'anotacao_id', c.anotacao_id,
        'aprovada', EXISTS (SELECT 1 FROM public.prioridades_anotacoes_historico x
                            WHERE x.anotacao_id = c.anotacao_id AND (x.evento = 'aprovacao' OR x.status_novo = 'upj-pendente')),
        'devolvida', EXISTS (SELECT 1 FROM public.prioridades_anotacoes_historico x
                             WHERE x.anotacao_id = c.anotacao_id AND x.evento = 'devolucao_gestor'),
        'reprovada', EXISTS (SELECT 1 FROM public.prioridades_anotacoes_historico x
                             WHERE x.anotacao_id = c.anotacao_id AND x.status_novo = 'gestor-rejeitada')) ORDER BY c.anotacao_id)
      FROM contagem c WHERE c.tipo = 'criada' AND c.detalhe IS DISTINCT FROM 'direta'), '[]'::jsonb)
  ) INTO v_res;

  RETURN v_res;
END;
$$;
