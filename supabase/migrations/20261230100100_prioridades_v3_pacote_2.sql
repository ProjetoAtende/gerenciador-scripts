-- ════════════════════════════════════════════════════════════════════════════
-- Prioridades e Urgências v3.0 — Pacote 2 (Mudar Categoria e Retida)
-- ════════════════════════════════════════════════════════════════════════════
-- Pedidos do Celso em 29/12/2026, com o mockup aprovado em 30/12/2026:
--
--   1.1.3  A UPJ muda a categoria; a anotação volta a ser Nova  → prioridades_v2_mudar_categoria
--   1.1.4  Gestor/Conferente retém a anotação por 1 a 5 dias úteis → prioridades_v2_conferir ('reter')
--          Desfecho automático                                  → prioridades_v2_avaliar_retidas
--            anterior Resolvida             → Reprovada
--            anterior Retornada/Rejeitada   → volta para Ag. Conferência
--            prazo encerrado, ainda aberta  → enviada à UPJ (as duas ficam Reiteradas)
--          Quando roda: na hora em que a anterior muda (gatilho) e a cada 10 min (cron).
--
--   Reiterada e Urgentíssima automática: para a UPJ, passam a contar só o que já foi
--   enviado a ela. Antes, uma anotação ainda em conferência já marcava a anterior.
--
-- Rodar depois de 20261230100000 (cria o status). Trocas pontuais nas funções grandes,
-- como nas migrations anteriores: se um trecho não for encontrado, nada é gravado.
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
  ADD COLUMN IF NOT EXISTS categoria_anterior text,
  ADD COLUMN IF NOT EXISTS categoria_alterada_em timestamptz,
  ADD COLUMN IF NOT EXISTS categoria_alterada_por_nome text,
  ADD COLUMN IF NOT EXISTS retida_em timestamptz,
  ADD COLUMN IF NOT EXISTS retida_ate timestamptz,
  ADD COLUMN IF NOT EXISTS retida_dias smallint,
  ADD COLUMN IF NOT EXISTS retida_por_nome text,
  ADD COLUMN IF NOT EXISTS retida_aguarda bigint[],
  ADD COLUMN IF NOT EXISTS retencao_desfecho text,
  ADD COLUMN IF NOT EXISTS retencao_resultado text;

COMMENT ON COLUMN public.prioridades_anotacoes.categoria_anterior IS
  'v3 (1.1.3): categoria antes da última mudança feita pela UPJ.';
COMMENT ON COLUMN public.prioridades_anotacoes.retida_aguarda IS
  'v3 (1.1.4): anotações do mesmo processo que estavam Novas ou Em Análise quando esta foi retida.';
COMMENT ON COLUMN public.prioridades_anotacoes.retencao_desfecho IS
  'v3 (1.1.4): enviada, reprovada, conferencia ou encerrada. Nulo = nunca retida ou ainda retida.';

ALTER TABLE public.prioridades_anotacoes DROP CONSTRAINT IF EXISTS prioridades_anotacoes_retencao_chk;
ALTER TABLE public.prioridades_anotacoes ADD CONSTRAINT prioridades_anotacoes_retencao_chk CHECK (
  (retida_dias IS NULL OR retida_dias BETWEEN 1 AND 5)
  AND (retencao_desfecho IS NULL OR retencao_desfecho IN ('enviada', 'reprovada', 'conferencia', 'encerrada'))
  AND (status <> 'gestor-retida' OR (retida_ate IS NOT NULL AND retida_aguarda IS NOT NULL)));

CREATE INDEX IF NOT EXISTS prioridades_anotacoes_retidas_idx
  ON public.prioridades_anotacoes (processo) WHERE status = 'gestor-retida';

-- ─────────────────────────────────────────────────────────────────────────
-- Apoio
-- ─────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.prioridades_v2_categoria_rotulo(p_categoria text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE p_categoria
    WHEN 'mle' THEN 'MLE' WHEN 'sisbajud' THEN 'Sisbajud' WHEN 'pesquisas' THEN 'Pesquisas'
    WHEN 'expedicao' THEN 'Expedição' WHEN 'movimentacao' THEN 'Movimentação'
    WHEN 'publicacao' THEN 'Publicação' WHEN 'cadastro' THEN 'Cadastro' WHEN 'email' THEN 'E-mail'
    WHEN 'fisicos' THEN 'Físicos' WHEN 'audiencias' THEN 'Audiências'
    ELSE coalesce(p_categoria, '—') END;
$$;

-- Mesmo horário, N dias úteis depois. Não conta sábado, domingo nem dia sem expediente.
CREATE OR REPLACE FUNCTION public.prioridades_v2_prazo_dias_uteis(p_inicio timestamptz, p_dias integer)
RETURNS timestamptz
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET row_security = off
AS $$
DECLARE
  v_local timestamp := p_inicio AT TIME ZONE 'America/Sao_Paulo';
  v_data date := v_local::date;
  v_faltam integer := p_dias;
  v_voltas integer := 0;
BEGIN
  WHILE v_faltam > 0 LOOP
    v_voltas := v_voltas + 1;
    IF v_voltas > 400 THEN
      RAISE EXCEPTION 'prioridades_v2_prazo_dias_uteis: não foi possível achar dia com expediente';
    END IF;
    v_data := v_data + 1;
    IF extract(dow FROM v_data) NOT IN (0, 6)
       AND NOT EXISTS (SELECT 1 FROM public.prioridades_dias_sem_expediente d WHERE d.data = v_data) THEN
      v_faltam := v_faltam - 1;
    END IF;
  END LOOP;
  RETURN (v_data + v_local::time) AT TIME ZONE 'America/Sao_Paulo';
END;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Reiterada / Urgentíssima automática
-- ─────────────────────────────────────────────────────────────────────────
-- Na UPJ (Nova, Em Análise, Retornada): conta só o que já foi enviado à UPJ.
-- No TJSP Atende (Ag. Conferência, Devolvida): conta tudo, para alertar quem confere.
-- A Retida não conta nem recebe marca enquanto espera.

CREATE OR REPLACE FUNCTION public.prioridades_recalcular_especiais(p_processo text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public SET row_security = off
AS $$
DECLARE
  v_todas integer;
  v_upj integer;
BEGIN
  IF COALESCE(p_processo, '') = '' THEN
    RETURN;
  END IF;

  SELECT count(*) FILTER (WHERE status IN ('gestor-conferencia', 'gestor-devolvida', 'upj-devolvida', 'upj-pendente', 'upj-analisada')),
         count(*) FILTER (WHERE status IN ('upj-devolvida', 'upj-pendente', 'upj-analisada'))
    INTO v_todas, v_upj
  FROM public.prioridades_anotacoes
  WHERE processo = p_processo;

  UPDATE public.prioridades_anotacoes a
  SET reiterada = (x.n >= 2),
      urgentissimo_auto = (x.n >= 3),
      atualizado_em = now()
  FROM (
    SELECT id, CASE
                 WHEN status IN ('upj-devolvida', 'upj-pendente', 'upj-analisada') THEN v_upj
                 WHEN status IN ('gestor-conferencia', 'gestor-devolvida') THEN v_todas
                 ELSE 0 -- Retida e finais: sem marca
               END AS n
    FROM public.prioridades_anotacoes
    WHERE processo = p_processo
  ) x
  WHERE a.id = x.id
    AND (a.reiterada IS DISTINCT FROM (x.n >= 2) OR a.urgentissimo_auto IS DISTINCT FROM (x.n >= 3));
END;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- 1.1.4 — Desfecho da Retida
-- ─────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.prioridades_v2_avaliar_retidas(p_processo text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public SET row_security = off
AS $$
DECLARE
  v_row public.prioridades_anotacoes%ROWTYPE;
  v_total integer;
  v_abertas integer;
  v_resolvidas integer;
  v_lista text;
  v_uma text;
  v_respostas text;
  v_texto text;
  v_desfecho text;
  v_novo public.prioridades_status;
  v_n integer := 0;
  v_hoje text := to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY');
BEGIN
  -- SKIP LOCKED: se alguém estiver mexendo na retida agora, o cron a pega em até 10 min.
  FOR v_row IN
    SELECT * FROM public.prioridades_anotacoes
    WHERE status = 'gestor-retida' AND (p_processo IS NULL OR processo = p_processo)
    ORDER BY id
    FOR UPDATE SKIP LOCKED
  LOOP
    SELECT count(*),
           count(*) FILTER (WHERE s.status IN ('upj-pendente', 'upj-analisada')),
           count(*) FILTER (WHERE s.status = 'upj-resolvida'),
           string_agg(format('n.º %s (%s)', s.id, s.rotulo), ', ' ORDER BY s.id),
           max(s.rotulo),
           string_agg(format('Resposta da UPJ na n.º %s: "%s"', s.id, btrim(s.observacao_adicional_upj)), E'\n' ORDER BY s.id)
             FILTER (WHERE s.status = 'upj-resolvida' AND btrim(coalesce(s.observacao_adicional_upj, '')) <> '')
      INTO v_total, v_abertas, v_resolvidas, v_lista, v_uma, v_respostas
    FROM (
      SELECT a.id, a.status, a.observacao_adicional_upj,
             CASE WHEN a.excluida_em IS NOT NULL THEN 'excluída pelo Gestor'
                  ELSE CASE a.status
                    WHEN 'upj-pendente' THEN 'Nova' WHEN 'upj-analisada' THEN 'Em Análise'
                    WHEN 'upj-resolvida' THEN 'Resolvida' WHEN 'upj-devolvida' THEN 'Retornada pela UPJ'
                    WHEN 'upj-rejeitada' THEN 'Rejeitada pela UPJ' ELSE 'encerrada' END END AS rotulo
      FROM public.prioridades_anotacoes a
      WHERE a.id = ANY (v_row.retida_aguarda)
    ) s;

    IF v_abertas > 0 AND v_row.retida_ate > now() THEN
      CONTINUE; -- ainda esperando
    END IF;

    IF v_abertas > 0 THEN
      v_desfecho := 'enviada';
      v_novo := 'upj-pendente';
      v_texto := CASE WHEN v_total = 1
        THEN format('Aprovada automaticamente: a anotação n.º %s continuou %s durante %s de retenção.', v_row.retida_aguarda[1], v_uma,
                    CASE WHEN v_row.retida_dias = 1 THEN 'o dia útil' ELSE format('os %s dias úteis', v_row.retida_dias) END)
        ELSE format('Aprovada automaticamente ao fim da retenção de %s. Situação das anteriores: %s.',
                    CASE WHEN v_row.retida_dias = 1 THEN '1 dia útil' ELSE format('%s dias úteis', v_row.retida_dias) END, v_lista) END;
    ELSIF v_total > 0 AND v_resolvidas = v_total THEN
      v_desfecho := 'reprovada';
      v_novo := 'gestor-rejeitada';
      v_texto := CASE WHEN v_total = 1
        THEN format('Reprovada automaticamente: a anotação n.º %s foi Resolvida em %s, durante a retenção.', v_row.retida_aguarda[1], v_hoje)
        ELSE format('Reprovada automaticamente em %s: todas as anteriores foram Resolvidas durante a retenção: %s.', v_hoje, v_lista) END
        || coalesce(E'\n' || v_respostas, '');
    ELSE
      v_desfecho := 'conferencia';
      v_novo := 'gestor-conferencia';
      v_texto := CASE WHEN v_total = 1
        THEN format('Voltou para a conferência em %s: a anotação n.º %s foi %s.', v_hoje, v_row.retida_aguarda[1], v_uma)
        ELSE format('Voltou para a conferência em %s. Situação das anteriores: %s.', v_hoje, coalesce(v_lista, 'não localizadas')) END;
    END IF;

    UPDATE public.prioridades_anotacoes
    SET status = v_novo,
        retencao_desfecho = v_desfecho,
        retencao_resultado = v_texto,
        data_remessa_upj = CASE WHEN v_desfecho = 'enviada' THEN now() ELSE data_remessa_upj END,
        justificativa_rejeicao_gestor = CASE WHEN v_desfecho = 'reprovada' THEN v_texto ELSE justificativa_rejeicao_gestor END,
        atualizado_em = now()
    WHERE id = v_row.id;

    IF v_desfecho = 'enviada' THEN
      INSERT INTO public.prioridades_anotacoes_historico
        (anotacao_id, status_anterior, status_novo, evento, autor_nome, conteudo)
      VALUES (v_row.id, 'gestor-retida', 'gestor-aprovada', 'aprovacao_retencao', 'sistema', v_texto),
             (v_row.id, 'gestor-aprovada', 'upj-pendente', 'remessa_upj', 'sistema', NULL);
    ELSE
      INSERT INTO public.prioridades_anotacoes_historico
        (anotacao_id, status_anterior, status_novo, evento, autor_nome, conteudo)
      VALUES (v_row.id, 'gestor-retida', v_novo,
              CASE v_desfecho WHEN 'reprovada' THEN 'reprovacao_retencao' ELSE 'retencao_conferencia' END,
              'sistema', v_texto);
    END IF;

    PERFORM public.prioridades_recalcular_especiais(v_row.processo);
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;

-- Na hora em que a anterior sai de Nova/Em Análise (por qualquer caminho, v1 ou v2).
CREATE OR REPLACE FUNCTION public.prioridades_v2_gatilho_retidas()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public SET row_security = off
AS $$
BEGIN
  PERFORM public.prioridades_v2_avaliar_retidas(NEW.processo);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS prioridades_v2_retidas ON public.prioridades_anotacoes;
CREATE TRIGGER prioridades_v2_retidas
  AFTER UPDATE OF status ON public.prioridades_anotacoes
  FOR EACH ROW
  WHEN (OLD.status IN ('upj-pendente', 'upj-analisada') AND NEW.status NOT IN ('upj-pendente', 'upj-analisada'))
  EXECUTE FUNCTION public.prioridades_v2_gatilho_retidas();

-- Fim do prazo (e rede de segurança): no mesmo cron dos prazos de 24 h.
SELECT pg_temp.trocar('public.prioridades_processar_prazos_vencidos()',
$de$  RETURN jsonb_build_object('sucesso', true, 'rejeitadas', v_rejeitadas,$de$,
$para$  PERFORM public.prioridades_v2_avaliar_retidas(NULL); -- v3 (1.1.4)

  RETURN jsonb_build_object('sucesso', true, 'rejeitadas', v_rejeitadas,$para$, 1);

-- ─────────────────────────────────────────────────────────────────────────
-- 1.1.4 — Reter (uma decisão da conferência, com as correções do formulário)
-- ─────────────────────────────────────────────────────────────────────────

SELECT pg_temp.trocar(f, d, p, 1) FROM (SELECT
  'public.prioridades_v2_conferir(bigint,text,text,boolean,boolean,text,jsonb)'::regprocedure AS f, t.d, t.p
  FROM (VALUES
($de$  v_pode_decidir boolean;
BEGIN$de$,
$para$  v_pode_decidir boolean;
  v_aguarda bigint[];
  v_dias integer;
  v_ate timestamptz;
BEGIN$para$),
($de$p_decisao NOT IN ('aprovar', 'devolver', 'rejeitar')$de$,
 $para$p_decisao NOT IN ('aprovar', 'devolver', 'rejeitar', 'reter')$para$),
($de$  IF p_decisao = 'aprovar' THEN
    v_upj := COALESCE($de$,
$para$  IF p_decisao IN ('aprovar', 'reter') THEN
    v_upj := COALESCE($para$),
($de$  IF v_vara IS NULL AND (p_decisao = 'aprovar'$de$,
 $para$  IF v_vara IS NULL AND (p_decisao IN ('aprovar', 'reter')$para$),
($de$  -- ── Registro legível do que mudou (vai para o histórico) ──$de$,
$para$  -- 1.1.4: só retém se houver outra anotação do processo Nova ou Em Análise.
  IF p_decisao = 'reter' THEN
    v_dias := CASE WHEN v_alt->>'retencao_dias' ~ '^[1-5]$' THEN (v_alt->>'retencao_dias')::integer END;
    IF v_dias IS NULL THEN
      RETURN jsonb_build_object('sucesso', false, 'erro', 'Escolha de 1 a 5 dias úteis para reter.');
    END IF;
    SELECT array_agg(a.id ORDER BY a.id) INTO v_aguarda
    FROM public.prioridades_anotacoes a
    WHERE a.processo = v_row.processo AND a.id <> v_row.id AND a.status IN ('upj-pendente', 'upj-analisada');
    IF v_aguarda IS NULL THEN
      RETURN jsonb_build_object('sucesso', false,
        'erro', 'Não há mais outra anotação deste processo Nova ou Em Análise na UPJ. Atualize a tela e escolha outra decisão.');
    END IF;
  END IF;

  -- ── Registro legível do que mudou (vai para o histórico) ──$para$),
($de$  IF p_decisao = 'devolver' THEN
    UPDATE$de$,
$para$  IF p_decisao = 'reter' THEN
    v_ate := public.prioridades_v2_prazo_dias_uteis(now(), v_dias);
    UPDATE public.prioridades_anotacoes
    SET status = 'gestor-retida',
        upj_id = v_upj,
        retida_em = now(),
        retida_ate = v_ate,
        retida_dias = v_dias,
        retida_por_nome = (SELECT u.nome FROM public.users u WHERE u.id = auth.uid()),
        retida_aguarda = v_aguarda,
        retencao_desfecho = NULL,
        retencao_resultado = NULL,
        atualizado_em = now()
    WHERE id = p_anotacao_id;

    PERFORM public.prioridades_registrar_historico(
      p_anotacao_id, 'gestor-conferencia', 'gestor-retida', 'retencao',
      format('Retida até %s (%s), aguardando: n.º %s.',
             to_char(v_ate AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'),
             CASE WHEN v_dias = 1 THEN '1 dia útil' ELSE v_dias || ' dias úteis' END,
             array_to_string(v_aguarda, ', n.º ')));
    PERFORM public.prioridades_recalcular_especiais(v_row.processo);

    RETURN jsonb_build_object('sucesso', true, 'status', 'gestor-retida', 'retida_ate', v_ate);
  END IF;

  IF p_decisao = 'devolver' THEN
    UPDATE$para$),
($de$    p_anotacao_id, 'gestor-conferencia', 'gestor-rejeitada', 'rejeicao_gestor', p_justificativa);
$de$,
$para$    p_anotacao_id, 'gestor-conferencia', 'gestor-rejeitada', 'rejeicao_gestor', p_justificativa);
  PERFORM public.prioridades_recalcular_especiais(v_row.processo);
$para$)
  ) t(d, p)) z;

-- O que a tela mostra antes de reter: quem está em andamento e a data de cada prazo.
CREATE OR REPLACE FUNCTION public.prioridades_v2_retencao_opcoes(p_anotacao_id bigint)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET row_security = off
AS $$
DECLARE
  v_processo text;
BEGIN
  IF NOT coalesce(public.prioridades_v2_lado_atende(), false) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Sem permissão.');
  END IF;
  SELECT a.processo INTO v_processo FROM public.prioridades_anotacoes a WHERE a.id = p_anotacao_id;
  IF v_processo IS NULL THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Anotação não encontrada.');
  END IF;
  RETURN jsonb_build_object('sucesso', true,
    'aguarda', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'status', a.status) ORDER BY a.id)
      FROM public.prioridades_anotacoes a
      WHERE a.processo = v_processo AND a.id <> p_anotacao_id AND a.status IN ('upj-pendente', 'upj-analisada')), '[]'::jsonb),
    'prazos', (SELECT jsonb_agg(public.prioridades_v2_prazo_dias_uteis(now(), g) ORDER BY g) FROM generate_series(1, 5) g),
    'sem_expediente', coalesce((SELECT jsonb_agg(d.data ORDER BY d.data) FROM public.prioridades_dias_sem_expediente d
      WHERE extract(dow FROM d.data) NOT IN (0, 6)
        AND d.data > (now() AT TIME ZONE 'America/Sao_Paulo')::date
        AND d.data < (public.prioridades_v2_prazo_dias_uteis(now(), 5) AT TIME ZONE 'America/Sao_Paulo')::date), '[]'::jsonb));
END;
$$;

-- Parar de esperar: volta para Ag. Conferência (mesma permissão de quem confere).
CREATE OR REPLACE FUNCTION public.prioridades_v2_encerrar_retencao(p_anotacao_id bigint)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public SET row_security = off
AS $$
DECLARE
  v_row public.prioridades_anotacoes%ROWTYPE;
  v_gestor boolean := coalesce(public.prioridades_v2_eh_gestor(), false);
  v_conferente boolean;
  v_texto text;
BEGIN
  v_conferente := EXISTS (SELECT 1 FROM public.prioridades_usuarios_perfil p
                          WHERE p.usuario_id = auth.uid() AND p.ativo AND p.perfil = 'conferente')
    OR public.prioridades_designacao_ativa(ARRAY['conferente']::public.prioridades_perfil_tipo[]);
  IF NOT (v_gestor OR v_conferente) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Apenas Gestor ou Conferente Designado encerra a retenção.');
  END IF;

  SELECT * INTO v_row FROM public.prioridades_anotacoes WHERE id = p_anotacao_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Anotação não encontrada.');
  END IF;
  IF v_row.status <> 'gestor-retida' THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Esta anotação não está mais retida.');
  END IF;
  IF NOT v_gestor AND v_row.conferente_vinculado_id IS DISTINCT FROM auth.uid()
     AND v_row.conferido_por_id IS DISTINCT FROM auth.uid() THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Esta anotação está vinculada a outro Conferente.');
  END IF;

  v_texto := format('Retenção encerrada por %s em %s, antes do prazo.',
    (SELECT u.nome FROM public.users u WHERE u.id = auth.uid()),
    to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY'));
  UPDATE public.prioridades_anotacoes
  SET status = 'gestor-conferencia', retencao_desfecho = 'encerrada', retencao_resultado = v_texto, atualizado_em = now()
  WHERE id = p_anotacao_id;
  PERFORM public.prioridades_registrar_historico(
    p_anotacao_id, 'gestor-retida', 'gestor-conferencia', 'retencao_encerrada', v_texto);
  PERFORM public.prioridades_recalcular_especiais(v_row.processo);
  RETURN jsonb_build_object('sucesso', true, 'status', 'gestor-conferencia');
END;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- 1.1.3 — Mudar Categoria (UPJ)
-- ─────────────────────────────────────────────────────────────────────────
-- Volta a ser Nova, sem mexer na data de chegada à UPJ (data_remessa_upj): a mudança
-- não zera o tempo de resposta. O leitor é limpo, porque a nova equipe ainda não abriu.

CREATE OR REPLACE FUNCTION public.prioridades_v2_mudar_categoria(p_anotacao_id bigint, p_categoria text)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public SET row_security = off
AS $$
DECLARE
  v_row public.prioridades_anotacoes%ROWTYPE;
  v_upj uuid;
BEGIN
  IF NOT coalesce(public.prioridades_sou_upj(), false) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Apenas Coordenador ou Analista Designado muda a categoria.');
  END IF;
  SELECT p.upj_id INTO v_upj FROM public.prioridades_usuarios_perfil p WHERE p.usuario_id = auth.uid() AND p.ativo;
  IF v_upj IS NULL THEN
    SELECT d.upj_id INTO v_upj
    FROM public.prioridades_designacoes d
    WHERE d.usuario_id = auth.uid() AND d.ativa AND d.perfil IN ('coordenador', 'analista')
      AND d.inicio_em <= CURRENT_DATE AND (d.fim_em IS NULL OR d.fim_em >= CURRENT_DATE) AND d.upj_id IS NOT NULL
    ORDER BY d.inicio_em DESC LIMIT 1;
  END IF;

  SELECT * INTO v_row FROM public.prioridades_anotacoes WHERE id = p_anotacao_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Anotação não encontrada.');
  END IF;
  IF v_upj IS NULL OR v_row.upj_id IS DISTINCT FROM v_upj THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Anotação de outra UPJ.');
  END IF;
  IF NOT public.prioridades_pode_ver(p_anotacao_id) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Você não está habilitado para a categoria desta anotação.');
  END IF;
  IF v_row.status NOT IN ('upj-pendente', 'upj-analisada') THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'A anotação não está na fila da UPJ.');
  END IF;
  IF p_categoria IS NULL OR NOT (p_categoria = ANY (public.prioridades_categorias_validas())) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Categoria inválida.');
  END IF;
  IF p_categoria IS NOT DISTINCT FROM v_row.categoria THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'A anotação já está nessa categoria.');
  END IF;

  UPDATE public.prioridades_anotacoes
  SET categoria = p_categoria,
      categoria_anterior = v_row.categoria,
      categoria_alterada_em = now(),
      categoria_alterada_por_nome = (SELECT u.nome FROM public.users u WHERE u.id = auth.uid()),
      status = 'upj-pendente',
      analisado_por_id = NULL,
      analisado_por_nome = NULL,
      atualizado_em = now()
  WHERE id = p_anotacao_id;

  PERFORM public.prioridades_registrar_historico(
    p_anotacao_id, v_row.status, 'upj-pendente', 'mudanca_categoria',
    format('Categoria alterada pela UPJ: %s → %s', public.prioridades_v2_categoria_rotulo(v_row.categoria),
           public.prioridades_v2_categoria_rotulo(p_categoria)));

  RETURN jsonb_build_object('sucesso', true, 'status', 'upj-pendente');
END;
$$;

-- Categorias da UPJ de quem pergunta sem nenhum Analista habilitado (aviso na tela).
CREATE OR REPLACE FUNCTION public.prioridades_v2_categorias_sem_analista(p_anotacao_id bigint)
RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public SET row_security = off
AS $$
  SELECT coalesce(array_agg(c.codigo), ARRAY[]::text[])
  FROM public.prioridades_anotacoes a
  CROSS JOIN LATERAL unnest(public.prioridades_categorias_validas()) AS c(codigo)
  WHERE a.id = p_anotacao_id AND public.prioridades_pode_ver(a.id)
    AND NOT EXISTS (
      SELECT 1 FROM public.prioridades_usuarios_perfil p
      WHERE p.ativo AND public.prioridades_analista_ve_categoria(p.usuario_id, c.codigo)
        AND ((p.perfil = 'analista' AND p.upj_id = a.upj_id)
             OR EXISTS (SELECT 1 FROM public.prioridades_designacoes d
                        WHERE d.usuario_id = p.usuario_id AND d.ativa AND d.perfil = 'analista' AND d.upj_id = a.upj_id
                          AND d.inicio_em <= CURRENT_DATE AND (d.fim_em IS NULL OR d.fim_em >= CURRENT_DATE))));
$$;

-- A que voltou a ser Nova por mudança de categoria já foi aberta pela UPJ: não se exclui.
SELECT pg_temp.trocar('public.prioridades_v2_excluir_nova(bigint)',
$de$                   ELSE 'Só é possível excluir anotações com status Nova.' END);
  END IF;
$de$,
$para$                   ELSE 'Só é possível excluir anotações com status Nova.' END);
  END IF;
  IF v_row.categoria_alterada_em >= v_row.data_remessa_upj THEN
    RETURN jsonb_build_object('sucesso', false,
      'erro', 'A UPJ já abriu esta anotação e mudou a categoria: ela não pode mais ser excluída.');
  END IF;
$para$, 1);

-- ─────────────────────────────────────────────────────────────────────────
-- Listas, visibilidade e perfis
-- ─────────────────────────────────────────────────────────────────────────

SELECT pg_temp.trocar(p.oid::regprocedure, t.d, t.p, 1)
FROM pg_proc p
CROSS JOIN (VALUES
  ($de$p_chave IN ('ag-conferencia', 'retornadas')$de$, $para$p_chave IN ('ag-conferencia', 'retornadas', 'retidas')$para$),
  ($de$      WHEN 'devolvidas' THEN p_status = 'gestor-devolvida'$de$,
   $para$      WHEN 'retidas' THEN p_status = 'gestor-retida'
      WHEN 'devolvidas' THEN p_status = 'gestor-devolvida'$para$)) t(d, p)
WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'prioridades_v2_na_lista';

SELECT pg_temp.trocar('public.prioridades_v2_contadores(text,boolean)',
$de$    VALUES ('ag-conferencia'), ('devolvidas'), $de$,
$para$    VALUES ('ag-conferencia'), ('devolvidas'), ('retidas'), $para$, 1);

-- A UPJ também não vê as Retidas. As duas funções mudam juntas.
SELECT pg_temp.trocar('public.prioridades_pode_ver(bigint)',
$de$v_row.status IN ('gestor-conferencia', 'gestor-devolvida', 'gestor-rejeitada')$de$,
$para$v_row.status IN ('gestor-conferencia', 'gestor-devolvida', 'gestor-rejeitada', 'gestor-retida')$para$, 2);
SELECT pg_temp.trocar('public.prioridades_pode_ver(bigint)',
$de$    RETURN v_row.status = 'gestor-conferencia';$de$,
$para$    RETURN v_row.status IN ('gestor-conferencia', 'gestor-retida');$para$, 1);
SELECT pg_temp.trocar('public.prioridades_v2_visiveis()',
$de$a.status NOT IN ('gestor-conferencia', 'gestor-devolvida', 'gestor-rejeitada')$de$,
$para$a.status NOT IN ('gestor-conferencia', 'gestor-devolvida', 'gestor-rejeitada', 'gestor-retida')$para$, 2);
SELECT pg_temp.trocar('public.prioridades_v2_visiveis()',
$de$    WHEN v_desig_gestor THEN a.status = 'gestor-conferencia'$de$,
$para$    WHEN v_desig_gestor THEN a.status IN ('gestor-conferencia', 'gestor-retida')$para$, 1);

SELECT pg_temp.trocar('public.prioridades_v2_consultar(bigint)',
$de$'resposta_atendente', 'competencia_excecao'],$de$,
$para$'resposta_atendente', 'competencia_excecao',
                                        'retida_por_nome', 'retida_aguarda', 'retencao_resultado'],$para$, 1);

SELECT pg_temp.trocar('public.prioridades_remover_perfil(uuid)',
$de$    WHERE a.status = 'gestor-conferencia'$de$,
$para$    WHERE a.status IN ('gestor-conferencia', 'gestor-retida')$para$, 1);

-- ─────────────────────────────────────────────────────────────────────────
-- Estatísticas
-- ─────────────────────────────────────────────────────────────────────────
-- Mudar a categoria não é nova chegada à UPJ. Reter é a primeira decisão da conferência:
-- a espera não entra no tempo de conferência.

SELECT pg_temp.trocar('public.prioridades_v2_estat_eventos(timestamptz,timestamptz)', t.d, t.p, t.n)
FROM (VALUES
  ($de$WHEN h.evento = 'aprovacao' THEN 'aprovada'$de$, $para$WHEN h.evento IN ('aprovacao', 'aprovacao_retencao') THEN 'aprovada'$para$, 1),
  ($de$    WHERE h.status_novo = 'upj-pendente' AND h.status_anterior IS DISTINCT FROM 'upj-pendente'$de$,
   $para$    WHERE h.status_novo = 'upj-pendente' AND h.status_anterior IS DISTINCT FROM 'upj-pendente'
      AND h.evento IS DISTINCT FROM 'mudanca_categoria'$para$, 1),
  ($de$evento IN ('aprovacao', 'devolucao_gestor', 'rejeicao_gestor')$de$,
   $para$evento IN ('aprovacao', 'devolucao_gestor', 'rejeicao_gestor', 'retencao')$para$, 2),
  ($de$WHEN 'devolucao_gestor' THEN 'devolvida' ELSE 'reprovada' END$de$,
   $para$WHEN 'devolucao_gestor' THEN 'devolvida' WHEN 'retencao' THEN 'retida' ELSE 'reprovada' END$para$, 1),
  ($de$        AND x.status_anterior IS DISTINCT FROM 'upj-pendente' AND x.criado_em <= h.criado_em$de$,
   $para$        AND x.status_anterior IS DISTINCT FROM 'upj-pendente' AND x.criado_em <= h.criado_em
        AND x.evento IS DISTINCT FROM 'mudanca_categoria'$para$, 1)) t(d, p, n);

-- ─────────────────────────────────────────────────────────────────────────
-- Permissões e acerto das marcas atuais
-- ─────────────────────────────────────────────────────────────────────────

REVOKE ALL ON FUNCTION public.prioridades_v2_avaliar_retidas(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prioridades_v2_gatilho_retidas() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prioridades_v2_prazo_dias_uteis(timestamptz, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prioridades_v2_categoria_rotulo(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prioridades_v2_retencao_opcoes(bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prioridades_v2_encerrar_retencao(bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prioridades_v2_mudar_categoria(bigint, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prioridades_v2_categorias_sem_analista(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_categoria_rotulo(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_retencao_opcoes(bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_encerrar_retencao(bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_mudar_categoria(bigint, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_categorias_sem_analista(bigint) TO authenticated;

DO $$
DECLARE v_p text;
BEGIN
  FOR v_p IN SELECT DISTINCT processo FROM public.prioridades_anotacoes WHERE reiterada OR urgentissimo_auto LOOP
    PERFORM public.prioridades_recalcular_especiais(v_p);
  END LOOP;
END $$;

DROP FUNCTION pg_temp.trocar(regprocedure, text, text, integer);

COMMIT;
