-- ════════════════════════════════════════════════════════════════════════════
-- Prazos das UPJs (v3, Pacote 5): semanas para a tela Gráficos
-- ════════════════════════════════════════════════════════════════════════════
-- Só leitura, sem tabela nova. Gestor recebe todas as UPJs; Coordenador, só a própria;
-- os demais perfis são recusados aqui, e não apenas na tela.
--
-- A semana termina na sexta-feira, e nela vale o último prazo informado. Os dias de espera
-- vão da data do prazo até o DIA DO INFORME. "Outros" não vira número (dias nulo).
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.prazos_sexta(p date) RETURNS date
LANGUAGE sql IMMUTABLE SET search_path = public
AS $$ SELECT p + (12 - EXTRACT(isodow FROM p)::int) % 7 $$;

-- p_semanas: quantas semanas para trás, contando a atual (no máximo 156, três anos).
CREATE OR REPLACE FUNCTION public.prazos_semanas(p_semanas int DEFAULT 104) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  q record;
  v_hoje date := public.prazos_hoje();
  v_desde date := public.prazos_sexta(v_hoje) - 7 * LEAST(GREATEST(COALESCE(p_semanas, 104), 1), 156) + 1;
BEGIN
  SELECT * INTO q FROM public.prazos_quem();
  IF q.papel IS NULL OR q.papel NOT IN ('gestor', 'coordenador') THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Seu perfil não consulta os gráficos.');
  END IF;
  RETURN jsonb_build_object('sucesso', true, 'hoje', v_hoje, 'pontos', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('upj_id', x.upj_id, 'item', x.item, 'semana', x.semana, 'dia', x.dia, 'prazo', x.prazo,
                                        -- GREATEST ignora nulo: sem o CASE, "Outros" viraria 0.
                                        'dias', CASE WHEN x.data_ref IS NOT NULL THEN GREATEST(x.dia - x.data_ref, 0) END) ORDER BY x.semana)
    FROM (
      SELECT DISTINCT ON (b.upj_id, b.item, b.semana) b.*
      FROM (SELECT i.id, i.upj_id, i.item, i.prazo, i.data_ref, i.informado_em, d.dia, public.prazos_sexta(d.dia) AS semana
            FROM public.prazos_informes i
            CROSS JOIN LATERAL (SELECT (i.informado_em AT TIME ZONE 'America/Sao_Paulo')::date AS dia) d
            WHERE (q.upj_id IS NULL OR i.upj_id = q.upj_id)
              AND i.informado_em >= (v_desde::timestamp AT TIME ZONE 'America/Sao_Paulo')) b
      ORDER BY b.upj_id, b.item, b.semana, b.informado_em DESC, b.id DESC
    ) x), '[]'::jsonb));
END;
$$;

REVOKE ALL ON FUNCTION public.prazos_sexta(date), public.prazos_semanas(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prazos_sexta(date), public.prazos_semanas(int) TO service_role;
GRANT EXECUTE ON FUNCTION public.prazos_semanas(int) TO authenticated;

COMMIT;
