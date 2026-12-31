-- ════════════════════════════════════════════════════════════════════════════
-- Prioridades e Urgências v3.0 — Pacote 8 (integração com os Prazos das UPJs)
-- ════════════════════════════════════════════════════════════════════════════
-- Pedido 1.3.1 do Celso, com o mockup e as oito regras aprovados em 31/12/2026:
-- no tipo "Prazo previsto para cumprimento excedido", o Atendente informa a providência e
-- o dia em que o processo entrou na fila ou no localizador. O servidor compara com o último
-- prazo informado pela UPJ. A tela só mostra o resultado; o envio confere tudo de novo.
--
-- Resultados (chave "e"):
--   passou      entrou na fila antes da data informada                         → segue
--   dentro      entrou no próprio dia ou depois                                → para
--   velho       estaria dentro, mas o informe tem mais de 14 dias              → avisa e segue
--   gabinete    a UPJ informou "Feito pelo Gabinete"                           → para
--   texto       "Suspenso" e outros textos, sem data                           → avisa e segue
--   sem, outra  prazo não informado / providência que as UPJs não informam     → avisa e segue
--   falta, falta_tipo  ainda falta escolher algo
-- Onde "para", só o Gestor segue, com justificativa.
--
-- Os contatos da Vara (1.3.2) usam a função contatos_dados(), que já existe.
-- Só acrescenta: a tela anterior continua enviando enquanto a nova não é publicada.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE FUNCTION pg_temp.trocar(p_funcao regprocedure, p_de text, p_para text, p_vezes integer)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_def text := replace(pg_get_functiondef(p_funcao), E'\r', '');
  v_de text := replace(p_de, E'\r', '');
  v_para text := replace(p_para, E'\r', '');
  v_n integer;
BEGIN
  IF position(v_para IN v_def) > 0 THEN
    RETURN; -- já aplicada
  END IF;
  v_n := (length(v_def) - length(replace(v_def, v_de, ''))) / length(v_de);
  IF v_n <> p_vezes THEN
    RAISE EXCEPTION 'Trecho esperado % vez(es) em %, encontrado %: %', p_vezes, p_funcao, v_n, v_de;
  END IF;
  EXECUTE replace(v_def, v_de, v_para);
END;
$$;

ALTER TABLE public.prioridades_anotacoes
  ADD COLUMN IF NOT EXISTS prazo_upj jsonb,
  ADD COLUMN IF NOT EXISTS prazo_excecao text;

COMMENT ON COLUMN public.prioridades_anotacoes.prazo_upj IS
  'v3 (1.3.1): conferência do prazo no envio (providência, entrada na fila, prazo informado e resultado).';
COMMENT ON COLUMN public.prioridades_anotacoes.prazo_excecao IS
  'v3 (1.3.1): justificativa do Gestor para enviar com a UPJ dentro do prazo. Uso interno do TJSP Atende.';

-- ── Textos (para o histórico) ───────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.prazos_texto(p jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public
AS $$
  SELECT CASE p->>'f'
    WHEN 'emdia' THEN 'Em Dia'
    WHEN 'data' THEN to_char((p->>'data')::date, 'DD/MM/YYYY')
    WHEN 'outros' THEN p->>'txt'
    ELSE CASE p->>'f' WHEN 'semana' THEN (p->>'n') || '.ª semana de ' WHEN 'quinzena' THEN (p->>'n') || '.ª quinzena de ' ELSE '' END
         || (ARRAY['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'])[substr(p->>'mes', 6, 2)::int]
         || '/' || substr(p->>'mes', 1, 4)
  END
$$;

CREATE OR REPLACE FUNCTION public.prazos_item_nome(p_item text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public
AS $$
  SELECT CASE p_item
    WHEN 'cumprimento' THEN 'Cumprimento Geral'
    WHEN 'decurso' THEN 'Decurso de Prazo'
    WHEN 'mle-exp' THEN 'MLE: expedição'
    WHEN 'mle-conf' THEN 'MLE: conferência'
    WHEN 'sis-det' THEN 'Sisbajud: determinação de bloqueio'
    WHEN 'sis-an' THEN 'Sisbajud: análise de bloqueio'
    WHEN 'pesquisas' THEN 'Pesquisas Patrimoniais'
    WHEN 'outra' THEN 'Outra, sem prazo informado pelas UPJs'
  END
$$;

-- ── A conta ─────────────────────────────────────────────────────────────────
-- p: {"item":"cumprimento","tipo":"Mandados","entrada":"2026-11-10"}
-- "tipo" só é pedido quando a UPJ detalhou o prazo por tipo: '' = demais; '*' = nenhum da lista.

CREATE OR REPLACE FUNCTION public.prioridades_v2_avaliar_prazo(p_upj_id uuid, p_plataforma text, p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  v_hoje date := public.prazos_hoje();
  v_item text := p->>'item';
  v_tipo text := p->>'tipo';
  v_plat text := CASE p_plataforma WHEN 'saj' THEN 'SAJ' WHEN 'eproc' THEN 'Eproc' END;
  v_inf public.prazos_informes%ROWTYPE;
  v_dia date;
  v_linhas jsonb;
  v_tipos jsonb;
  v_escolhida jsonb;
  v_ref date;
  v_entrada date;
  r jsonb;
BEGIN
  r := jsonb_build_object('item', v_item, 'upj_id', p_upj_id);
  IF p_upj_id IS NULL OR public.prazos_item_nome(v_item) IS NULL THEN RETURN r || '{"e":"falta"}'; END IF;
  IF v_item = 'outra' THEN RETURN r || '{"e":"outra"}'; END IF;

  SELECT * INTO v_inf FROM public.prazos_informes i
  WHERE i.upj_id = p_upj_id AND i.item = v_item ORDER BY i.informado_em DESC, i.id DESC LIMIT 1;
  IF NOT FOUND THEN RETURN r || '{"e":"sem"}'; END IF;
  v_dia := (v_inf.informado_em AT TIME ZONE 'America/Sao_Paulo')::date;
  v_linhas := COALESCE(v_inf.linhas, jsonb_build_array(jsonb_build_object('plat', 'Geral', 'tipo', '', 'prazo', v_inf.prazo)));

  -- Do sistema do processo e as gerais. Sistema desconhecido: todas.
  SELECT jsonb_agg(l) INTO v_linhas FROM jsonb_array_elements(v_linhas) l
  WHERE v_plat IS NULL OR l->>'plat' IN (v_plat, 'Geral');
  IF v_linhas IS NULL THEN RETURN r || '{"e":"sem"}'; END IF;

  -- Detalhado por tipo: sem saber qual é, o mais antigo de outro tipo impediria o envio por engano.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_linhas) l WHERE l->>'tipo' <> '') THEN
    SELECT jsonb_agg(t ORDER BY t = '', t) INTO v_tipos FROM (SELECT DISTINCT l->>'tipo' AS t FROM jsonb_array_elements(v_linhas) l) x;
    r := r || jsonb_build_object('tipos', v_tipos);
    IF v_tipo = '*' THEN RETURN r || '{"e":"sem","tipo":"*"}'; END IF;
    IF v_tipo IS NULL OR NOT v_tipos @> to_jsonb(v_tipo) THEN RETURN r || '{"e":"falta_tipo"}'; END IF;
    SELECT jsonb_agg(l) INTO v_linhas FROM jsonb_array_elements(v_linhas) l WHERE l->>'tipo' = v_tipo;
    r := r || jsonb_build_object('tipo', v_tipo);
  END IF;

  -- A do próprio sistema vale mais que a geral; entre iguais, a data mais antiga.
  SELECT l INTO v_escolhida FROM jsonb_array_elements(v_linhas) WITH ORDINALITY x(l, n)
  ORDER BY (v_plat IS NOT NULL AND l->>'plat' <> v_plat), public.prazos_data_ref(l->'prazo', v_dia) NULLS LAST, n LIMIT 1;
  v_ref := public.prazos_data_ref(v_escolhida->'prazo', v_dia);
  r := r || jsonb_build_object('prazo', v_escolhida->'prazo', 'plat', v_escolhida->>'plat', 'dia', v_dia);

  IF v_ref IS NULL THEN
    RETURN r || jsonb_build_object('e', CASE WHEN v_escolhida->'prazo'->>'txt' ILIKE '%gabinete%' THEN 'gabinete' ELSE 'texto' END);
  END IF;

  IF COALESCE(p->>'entrada', '') !~ '^20\d\d-\d\d-\d\d$' THEN RETURN r || '{"e":"falta"}'; END IF;
  BEGIN
    v_entrada := (p->>'entrada')::date;
  EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN
    RETURN r || '{"e":"falta"}';
  END;
  IF v_entrada > v_hoje THEN RETURN r || '{"e":"falta"}'; END IF;

  RETURN r || jsonb_build_object(
    'entrada', v_entrada,
    'dias', v_ref - v_entrada,
    'dias_informe', v_hoje - v_dia,
    'e', CASE WHEN v_entrada < v_ref THEN 'passou' WHEN v_hoje - v_dia > 14 THEN 'velho' ELSE 'dentro' END);
END;
$$;

-- Para a tela: só o TJSP Atende (a UPJ não consulta por aqui os prazos das outras).
CREATE OR REPLACE FUNCTION public.prioridades_v2_conferir_prazo(p_upj_id uuid, p_plataforma text, p_dados jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
BEGIN
  IF NOT COALESCE((SELECT q.papel IN ('gestor', 'curador', 'atendente') FROM public.prazos_quem() q), false) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'A conferência do prazo é de uso do TJSP Atende.');
  END IF;
  RETURN jsonb_build_object('sucesso', true, 'conta', public.prioridades_v2_avaliar_prazo(p_upj_id, p_plataforma, COALESCE(p_dados, '{}'::jsonb)));
END;
$$;

REVOKE ALL ON FUNCTION public.prazos_texto(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prazos_item_nome(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prioridades_v2_avaliar_prazo(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prioridades_v2_conferir_prazo(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_conferir_prazo(uuid, text, jsonb) TO authenticated;

-- ── Envio ───────────────────────────────────────────────────────────────────

SELECT pg_temp.trocar('public.prioridades_v2_criar_anotacao(jsonb)',
$de$  v_vara_fonte text;
BEGIN$de$,
$para$  v_vara_fonte text;
  v_prazo jsonb;
  v_prazo_excecao text;
BEGIN$para$, 1);

SELECT pg_temp.trocar('public.prioridades_v2_criar_anotacao(jsonb)',
$de$      'campos_pendentes', to_jsonb(ARRAY['Vara']));
  END IF;
$de$,
$para$      'campos_pendentes', to_jsonb(ARRAY['Vara']));
  END IF;

  -- 1.3.1: prazo informado pela UPJ. Sem a chave, o envio veio de uma tela anterior ao Pacote 8.
  IF p_dados->>'tipo_prioridade' = 'prazo-excedido' AND p_dados ? 'prazo_upj' THEN
    v_prazo := public.prioridades_v2_avaliar_prazo(v_upj, NULLIF(p_dados->>'plataforma', ''), p_dados->'prazo_upj');
    IF v_prazo->>'e' IN ('falta', 'falta_tipo') THEN
      RETURN jsonb_build_object('sucesso', false,
        'erro', 'Complete a conferência do prazo da UPJ.',
        'campos_pendentes', to_jsonb(ARRAY['Conferência do prazo da UPJ']));
    ELSIF v_prazo->>'e' IN ('dentro', 'gabinete') THEN
      v_prazo_excecao := NULLIF(btrim(COALESCE(p_dados->'prazo_upj'->>'excecao', '')), '');
      IF v_perfil <> 'gestor' THEN
        RETURN jsonb_build_object('sucesso', false,
          'erro', CASE v_prazo->>'e' WHEN 'dentro' THEN 'A UPJ ainda está dentro do prazo informado: a anotação não segue com este tipo.'
                                     ELSE 'A UPJ informou que esta providência é feita pelo Gabinete: a anotação não segue com este tipo.' END,
          'campos_pendentes', to_jsonb(ARRAY['Conferência do prazo da UPJ']));
      ELSIF v_prazo_excecao IS NULL THEN
        RETURN jsonb_build_object('sucesso', false,
          'erro', 'Escreva por que enviar mesmo assim.',
          'campos_pendentes', to_jsonb(ARRAY['Justificativa para enviar com a UPJ dentro do prazo']));
      END IF;
    END IF;
  END IF;
$para$, 1);

SELECT pg_temp.trocar('public.prioridades_v2_criar_anotacao(jsonb)',
$de$  PERFORM public.prioridades_recalcular_especiais(v_processo);

  RETURN jsonb_build_object('sucesso', true, 'anotacao_id', v_id, 'status', v_status);$de$,
$para$  IF v_prazo IS NOT NULL THEN
    UPDATE public.prioridades_anotacoes
    SET prazo_upj = v_prazo - 'tipos' - 'dias_informe', prazo_excecao = v_prazo_excecao
    WHERE id = v_id;
    PERFORM public.prioridades_registrar_historico(v_id, v_status, v_status, 'conferencia_prazo',
      'Prazo da UPJ: ' || public.prazos_item_nome(v_prazo->>'item')
      || COALESCE(' (' || NULLIF(NULLIF(v_prazo->>'tipo', ''), '*') || ')', '')
      || COALESCE('. Entrada na fila ou localizador: ' || to_char((v_prazo->>'entrada')::date, 'DD/MM/YYYY'), '')
      || COALESCE('. Informado pela UPJ: ' || public.prazos_texto(v_prazo->'prazo') || ', em ' || to_char((v_prazo->>'dia')::date, 'DD/MM/YYYY'), '. Sem prazo informado para comparar')
      || '.' || COALESCE(' Enviada pelo Gestor mesmo assim. Justificativa: ' || v_prazo_excecao, ''));
  END IF;

  PERFORM public.prioridades_recalcular_especiais(v_processo);

  RETURN jsonb_build_object('sucesso', true, 'anotacao_id', v_id, 'status', v_status);$para$, 1);

-- "Ver anotação": a justificativa interna não vai para a UPJ.
SELECT pg_temp.trocar('public.prioridades_v2_consultar(bigint)',
$de$'resposta_atendente', 'competencia_excecao',$de$,
$para$'resposta_atendente', 'competencia_excecao', 'prazo_excecao',$para$, 1);

-- ── Mudou a UPJ ou o tipo na conferência: a comparação deixa de valer ───────
-- Uma UPJ nunca vê o prazo de outra. O registro continua no histórico, que é do TJSP Atende.

CREATE OR REPLACE FUNCTION public.prioridades_v2_gatilho_prazo() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  NEW.prazo_upj := NULL;
  NEW.prazo_excecao := NULL;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.prioridades_v2_gatilho_prazo() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS prioridades_v2_prazo ON public.prioridades_anotacoes;
CREATE TRIGGER prioridades_v2_prazo
  BEFORE UPDATE OF upj_id, tipo_prioridade ON public.prioridades_anotacoes
  FOR EACH ROW
  WHEN (OLD.prazo_upj IS NOT NULL AND (NEW.upj_id IS DISTINCT FROM OLD.upj_id OR NEW.tipo_prioridade IS DISTINCT FROM OLD.tipo_prioridade))
  EXECUTE FUNCTION public.prioridades_v2_gatilho_prazo();

COMMIT;
