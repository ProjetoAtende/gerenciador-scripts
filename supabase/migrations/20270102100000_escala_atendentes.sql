-- ════════════════════════════════════════════════════════════════════════════
-- Escala de Atendentes (v3, Pacote 9)
-- ════════════════════════════════════════════════════════════════════════════
-- Aplicativo novo, com tabelas próprias (`escala_at_*`). As tabelas do módulo Escala
-- antigo continuam no banco, sem uso por este aplicativo.
--   Gestor   = perfil Gestor do Prioridades e Urgências (vê e altera tudo)
--   Consulta = designação própria (vê os números; a ausência chega sem o motivo).
--              Vence o perfil de Gestor, se a pessoa tiver os dois.
--   Ninguém mais tem acesso, nem o administrador do sistema.
--
-- Ninguém lê nem grava direto nas tabelas: tudo passa pelas funções abaixo.
-- Não há campo para motivo ou diagnóstico, de propósito.
-- Horas em minutos desde a meia-noite (9h = 540).

BEGIN;

-- ── Tabelas ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.escala_at_config (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  equipe_id uuid REFERENCES public.equipes(id) ON DELETE SET NULL,
  minimo smallint CHECK (minimo BETWEEN 1 AND 500),
  -- Primeiro dia de uso: quem já estava na equipe conta também nos dias anteriores.
  iniciada_em date
);
INSERT INTO public.escala_at_config (id, equipe_id)
VALUES (1, (SELECT e.id FROM public.equipes e WHERE e.nome ILIKE 'f_rum jo_o mendes%' ORDER BY e.nome LIMIT 1))
ON CONFLICT (id) DO NOTHING;

-- fora: dias em que a pessoa não entra na conta (não atende, ainda não tinha chegado ou já saiu).
CREATE TABLE IF NOT EXISTS public.escala_at_pessoas (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id uuid UNIQUE REFERENCES public.users(id) ON DELETE SET NULL,
  nome text NOT NULL,
  na_equipe boolean NOT NULL DEFAULT true,
  fora datemultirange NOT NULL DEFAULT '{}'
);

-- fim nulo só nos horários: vale até a próxima mudança.
CREATE TABLE IF NOT EXISTS public.escala_at_eventos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pessoa_id bigint NOT NULL REFERENCES public.escala_at_pessoas(id),
  tipo text NOT NULL CHECK (tipo IN ('ferias', 'licenca', 'consulta', 'atraso', 'falta', 'expediente', 'almoco')),
  inicio date NOT NULL,
  fim date,
  h1 smallint,
  h2 smallint,
  excluido boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now(),
  criado_por uuid REFERENCES public.users(id) ON DELETE SET NULL,
  CONSTRAINT escala_at_eventos_periodo_chk CHECK (fim >= inicio AND (fim IS NOT NULL OR tipo IN ('expediente', 'almoco'))),
  CONSTRAINT escala_at_eventos_horas_chk CHECK (h1 BETWEEN 0 AND 1440 AND h2 BETWEEN 0 AND 1440 AND (h1 IS NULL OR h2 > h1))
);
CREATE INDEX IF NOT EXISTS escala_at_eventos_pessoa_idx ON public.escala_at_eventos (pessoa_id, inicio) WHERE NOT excluido;

CREATE TABLE IF NOT EXISTS public.escala_at_atendimentos (
  dia date PRIMARY KEY,
  virtual integer NOT NULL CHECK (virtual BETWEEN 0 AND 9999),
  presencial integer NOT NULL CHECK (presencial BETWEEN 0 AND 9999),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_por uuid REFERENCES public.users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.escala_at_historico (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  texto text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  criado_por uuid REFERENCES public.users(id) ON DELETE SET NULL,
  criado_por_nome text NOT NULL
);

CREATE TABLE IF NOT EXISTS public.escala_at_consultas (
  usuario_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  ativa boolean NOT NULL DEFAULT true,
  designado_em timestamptz NOT NULL DEFAULT now(),
  designado_por uuid REFERENCES public.users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.escala_at_log_acessos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  papel text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS escala_at_log_acessos_criado_idx ON public.escala_at_log_acessos (criado_em DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['escala_at_config', 'escala_at_pessoas', 'escala_at_eventos', 'escala_at_atendimentos', 'escala_at_historico', 'escala_at_consultas', 'escala_at_log_acessos'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- ── Apoio ───────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.escala_at_hoje() RETURNS date
LANGUAGE sql STABLE SET search_path = public
AS $$ SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date $$;

CREATE OR REPLACE FUNCTION public.escala_at_papel() RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_uid AND u.ativo IS DISTINCT FROM false) THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM public.escala_at_consultas c WHERE c.usuario_id = v_uid AND c.ativa) THEN RETURN 'consulta'; END IF;
  IF public.prioridades_sou_gestor_base() THEN RETURN 'gestor'; END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.escala_at_sou_gestor() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT COALESCE(public.escala_at_papel() = 'gestor', false) $$;

CREATE OR REPLACE FUNCTION public.escala_at_anotar(p_texto text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public SET row_security = off
AS $$
  INSERT INTO public.escala_at_historico (texto, criado_por, criado_por_nome)
  VALUES (p_texto, auth.uid(), COALESCE((SELECT COALESCE(NULLIF(btrim(u.nome), ''), split_part(u.email, '@', 1)) FROM public.users u WHERE u.id = auth.uid()), 'Sistema'))
$$;

CREATE OR REPLACE FUNCTION public.escala_at_sem_expediente(p_dia date) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public SET row_security = off
AS $$ SELECT extract(isodow FROM p_dia) > 5 OR EXISTS (SELECT 1 FROM public.prioridades_dias_sem_expediente s WHERE s.data = p_dia) $$;

CREATE OR REPLACE FUNCTION public.escala_at_nome_tipo(p text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public
AS $$
  SELECT CASE p WHEN 'ferias' THEN 'Férias' WHEN 'licenca' THEN 'Licença Médica' WHEN 'consulta' THEN 'Consulta Médica' WHEN 'atraso' THEN 'Atraso'
                WHEN 'falta' THEN 'Falta' WHEN 'expediente' THEN 'Horário de Expediente' WHEN 'almoco' THEN 'Horário de Almoço' END
$$;

CREATE OR REPLACE FUNCTION public.escala_at_hora(p int) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public
AS $$ SELECT (p / 60) || 'h' || CASE WHEN p % 60 > 0 THEN lpad((p % 60)::text, 2, '0') ELSE '' END $$;

-- "Férias, de 01/02/2027 a 10/02/2027"
CREATE OR REPLACE FUNCTION public.escala_at_dizer(p_tipo text, p_ini date, p_fim date, p_h1 int, p_h2 int) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public
AS $$
  SELECT public.escala_at_nome_tipo(p_tipo)
    || CASE WHEN p_fim IS NULL THEN ', a partir de ' || to_char(p_ini, 'DD/MM/YYYY') WHEN p_fim = p_ini THEN ', em ' || to_char(p_ini, 'DD/MM/YYYY')
            ELSE ', de ' || to_char(p_ini, 'DD/MM/YYYY') || ' a ' || to_char(p_fim, 'DD/MM/YYYY') END
    || CASE WHEN p_tipo = 'atraso' THEN ', chegada às ' || public.escala_at_hora(p_h2)
            WHEN p_h1 IS NOT NULL THEN ', das ' || public.escala_at_hora(p_h1) || ' às ' || public.escala_at_hora(p_h2) ELSE '' END
$$;

-- Acompanha o cadastro da equipe (Boss Only): quem entra passa a contar, quem sai deixa de contar, sempre
-- a partir do dia em que isso é percebido. Coordenadores e Analistas das UPJs não entram.
CREATE OR REPLACE FUNCTION public.escala_at_sincronizar() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  v_hoje date := public.escala_at_hoje();
  c public.escala_at_config%ROWTYPE;
  v_inicial boolean;
BEGIN
  SELECT * INTO c FROM public.escala_at_config WHERE id = 1 FOR UPDATE;
  IF c.equipe_id IS NULL THEN RETURN; END IF;
  v_inicial := COALESCE(c.iniciada_em = v_hoje, true);
  IF c.iniciada_em IS NULL THEN UPDATE public.escala_at_config SET iniciada_em = v_hoje WHERE id = 1; END IF;

  CREATE TEMP TABLE IF NOT EXISTS escala_at_tmp (uid uuid, nome text) ON COMMIT DELETE ROWS;
  DELETE FROM pg_temp.escala_at_tmp WHERE true;
  INSERT INTO pg_temp.escala_at_tmp
  SELECT u.id, COALESCE(NULLIF(btrim(u.nome), ''), split_part(u.email, '@', 1)) FROM public.users u
  WHERE u.equipe_id = c.equipe_id AND u.ativo IS DISTINCT FROM false AND NOT public.contatos_eh_de_upj(u.id);

  UPDATE public.escala_at_pessoas p SET na_equipe = false, fora = p.fora + datemultirange(daterange(v_hoje, NULL))
  WHERE p.na_equipe AND NOT EXISTS (SELECT 1 FROM pg_temp.escala_at_tmp t WHERE t.uid = p.usuario_id);
  UPDATE public.escala_at_pessoas p SET na_equipe = true, fora = p.fora - datemultirange(daterange(v_hoje, NULL))
  FROM pg_temp.escala_at_tmp t WHERE t.uid = p.usuario_id AND NOT p.na_equipe;
  UPDATE public.escala_at_pessoas p SET nome = t.nome FROM pg_temp.escala_at_tmp t WHERE t.uid = p.usuario_id AND p.nome <> t.nome;
  INSERT INTO public.escala_at_pessoas (usuario_id, nome, fora)
  SELECT t.uid, t.nome, CASE WHEN v_inicial THEN '{}'::datemultirange ELSE datemultirange(daterange(NULL, v_hoje)) END
  FROM pg_temp.escala_at_tmp t WHERE NOT EXISTS (SELECT 1 FROM public.escala_at_pessoas p WHERE p.usuario_id = t.uid);
END;
$$;

-- ── Consulta ────────────────────────────────────────────────────────────────
-- Vai tudo de uma vez, desde janeiro do ano anterior: a disponibilidade é calculada na tela.
-- Para o perfil Consulta, os cinco tipos de ausência saem do servidor como 'ausente'.

CREATE OR REPLACE FUNCTION public.escala_at_dados() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  v_papel text := public.escala_at_papel();
  v_gestor boolean := COALESCE(v_papel = 'gestor', false);
  v_hoje date := public.escala_at_hoje();
  v_desde date := (date_trunc('year', v_hoje) - interval '1 year')::date;
BEGIN
  IF v_papel IS NULL THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Este aplicativo é de uso dos Gestores do TJSP Atende.'); END IF;
  PERFORM public.escala_at_sincronizar();
  RETURN jsonb_build_object(
    'sucesso', true, 'papel', v_papel, 'hoje', v_hoje, 'desde', v_desde,
    'minimo', (SELECT c.minimo FROM public.escala_at_config c),
    'equipe', (SELECT c.equipe_id FROM public.escala_at_config c),
    'equipes', CASE WHEN v_gestor THEN COALESCE((SELECT jsonb_agg(jsonb_build_object('id', e.id, 'nome', e.nome) ORDER BY e.nome) FROM public.equipes e), '[]'::jsonb) ELSE '[]'::jsonb END,
    'pessoas', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'naEquipe', p.na_equipe,
        'fora', COALESCE((SELECT jsonb_agg(jsonb_build_array(lower(r), upper(r)) ORDER BY r) FROM unnest(p.fora) r), '[]'::jsonb)) ORDER BY p.nome, p.id)
      FROM public.escala_at_pessoas p), '[]'::jsonb),
    'eventos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', e.id, 'pessoa', e.pessoa_id, 'ini', e.inicio, 'fim', e.fim, 'h2', e.h2,
        'tipo', CASE WHEN v_gestor OR e.tipo IN ('expediente', 'almoco') THEN e.tipo ELSE 'ausente' END,
        -- Sem isto, a hora de início vazia entregaria que é um atraso.
        'h1', CASE WHEN NOT v_gestor AND e.tipo = 'atraso' THEN COALESCE((SELECT least(x.h1, e.h2 - 1) FROM public.escala_at_eventos x
                 WHERE x.pessoa_id = e.pessoa_id AND x.tipo = 'expediente' AND NOT x.excluido AND x.inicio <= e.inicio AND (x.fim IS NULL OR x.fim >= e.inicio)
                 ORDER BY x.inicio DESC, x.fim NULLS LAST, x.id DESC LIMIT 1), 0) ELSE e.h1 END) ORDER BY e.inicio, e.id)
      FROM public.escala_at_eventos e WHERE NOT e.excluido AND (e.fim IS NULL OR e.fim >= v_desde)), '[]'::jsonb),
    'semExpediente', COALESCE((SELECT jsonb_object_agg(s.data, s.descricao) FROM public.prioridades_dias_sem_expediente s WHERE s.data >= v_desde), '{}'::jsonb),
    'atendimentos', COALESCE((SELECT jsonb_object_agg(a.dia, jsonb_build_array(a.virtual, a.presencial)) FROM public.escala_at_atendimentos a WHERE a.dia >= v_desde), '{}'::jsonb));
END;
$$;

CREATE OR REPLACE FUNCTION public.escala_at_historico_listar(p_pular int DEFAULT 0, p_limite int DEFAULT 50) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
BEGIN
  IF NOT public.escala_at_sou_gestor() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'O Histórico é só do Gestor.'); END IF;
  RETURN jsonb_build_object('sucesso', true, 'total', (SELECT count(*) FROM public.escala_at_historico),
    'registros', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'texto', x.texto, 'por', x.criado_por_nome, 'em', x.criado_em) ORDER BY x.id DESC)
      FROM (SELECT * FROM public.escala_at_historico h ORDER BY h.id DESC OFFSET GREATEST(COALESCE(p_pular, 0), 0) LIMIT LEAST(GREATEST(COALESCE(p_limite, 50), 1), 200)) x), '[]'::jsonb));
END;
$$;

-- ── Eventos ─────────────────────────────────────────────────────────────────
-- p_id nulo = novo, para uma ou mais pessoas (ou entra para todas, ou para nenhuma).

CREATE OR REPLACE FUNCTION public.escala_at_lancar(p_id bigint, p_pessoas bigint[], p_tipo text, p_inicio date, p_fim date, p_h1 int, p_h2 int) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  v_hoje date := public.escala_at_hoje();
  v_horario boolean := COALESCE(p_tipo IN ('expediente', 'almoco'), false);
  v_dia_todo boolean := COALESCE(p_tipo IN ('ferias', 'licenca', 'falta'), false);
  v_fim date; v_h1 int; v_h2 int;
  v public.escala_at_eventos%ROWTYPE; c public.escala_at_eventos%ROWTYPE;
  v_pessoa bigint; v_nome text; v_nomes text[] := '{}';
BEGIN
  IF NOT public.escala_at_sou_gestor() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Só o Gestor lança eventos.'); END IF;
  IF public.escala_at_nome_tipo(p_tipo) IS NULL THEN RAISE EXCEPTION 'Escolha o evento.'; END IF;
  SELECT array_agg(DISTINCT x) INTO p_pessoas FROM unnest(p_pessoas) x WHERE x IS NOT NULL;
  IF p_pessoas IS NULL THEN RAISE EXCEPTION 'Escolha pelo menos uma pessoa.'; END IF;
  IF p_inicio IS NULL OR p_inicio NOT BETWEEN '2020-01-01' AND v_hoje + 731 THEN RAISE EXCEPTION 'Confira a data de início.'; END IF;

  v_fim := CASE WHEN v_horario OR p_tipo IN ('ferias', 'licenca') THEN p_fim ELSE p_inicio END;
  IF v_fim IS NULL AND NOT v_horario THEN RAISE EXCEPTION 'Informe o término.'; END IF;
  IF v_fim < p_inicio THEN RAISE EXCEPTION 'O término não pode ser antes do início.'; END IF;
  IF v_fim > p_inicio + 731 THEN RAISE EXCEPTION 'O período pode ter até dois anos.'; END IF;
  IF p_tipo IN ('consulta', 'atraso', 'falta') AND public.escala_at_sem_expediente(p_inicio) THEN RAISE EXCEPTION 'Não há expediente em %.', to_char(p_inicio, 'DD/MM/YYYY'); END IF;

  IF p_tipo = 'atraso' THEN
    v_h2 := p_h2;
    IF v_h2 IS NULL THEN RAISE EXCEPTION 'Informe a hora em que a pessoa chegou.'; END IF;
  ELSIF NOT v_dia_todo THEN
    v_h1 := p_h1; v_h2 := p_h2;
    IF v_h1 IS NULL OR v_h2 IS NULL OR v_h2 <= v_h1 THEN RAISE EXCEPTION 'Informe os horários de início e término.'; END IF;
  END IF;
  IF v_h1 < 360 OR v_h2 > 1320 OR v_h2 < 360 THEN RAISE EXCEPTION 'Confira os horários: eles devem ficar entre 6h e 22h.'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('escala_at_eventos'));
  IF p_id IS NOT NULL THEN
    SELECT * INTO v FROM public.escala_at_eventos x WHERE x.id = p_id AND NOT x.excluido;
    IF NOT FOUND THEN RAISE EXCEPTION 'Este evento já foi excluído. Atualize a página.'; END IF;
    IF p_pessoas <> ARRAY[v.pessoa_id] THEN RAISE EXCEPTION 'Para trocar a pessoa, exclua este evento e lance outro.'; END IF;
    IF (v.tipo, v.inicio, v.fim, v.h1, v.h2) IS NOT DISTINCT FROM (p_tipo, p_inicio, v_fim, v_h1::smallint, v_h2::smallint) THEN RAISE EXCEPTION 'Nada mudou neste evento.'; END IF;
  END IF;

  FOR v_pessoa, v_nome IN SELECT x.id, p.nome FROM unnest(p_pessoas) x(id) LEFT JOIN public.escala_at_pessoas p ON p.id = x.id ORDER BY p.nome LOOP
    IF v_nome IS NULL THEN RAISE EXCEPTION 'Pessoa não encontrada. Atualize a página.'; END IF;
    IF v_horario THEN
      SELECT * INTO c FROM public.escala_at_eventos x
      WHERE x.pessoa_id = v_pessoa AND NOT x.excluido AND x.id IS DISTINCT FROM p_id AND x.tipo = p_tipo AND x.inicio = p_inicio AND (x.fim IS NULL) = (v_fim IS NULL) LIMIT 1;
    ELSE
      SELECT * INTO c FROM public.escala_at_eventos x
      WHERE x.pessoa_id = v_pessoa AND NOT x.excluido AND x.id IS DISTINCT FROM p_id AND x.tipo NOT IN ('expediente', 'almoco')
        AND x.inicio <= v_fim AND x.fim >= p_inicio
        AND (v_dia_todo OR x.tipo IN ('ferias', 'licenca', 'falta') OR (x.tipo = 'atraso' AND p_tipo = 'atraso')) ORDER BY x.inicio LIMIT 1;
    END IF;
    IF FOUND THEN RAISE EXCEPTION '% já tem %. Altere esse evento em Eventos lançados.', v_nome, public.escala_at_dizer(c.tipo, c.inicio, c.fim, c.h1, c.h2); END IF;
    IF p_id IS NULL THEN
      INSERT INTO public.escala_at_eventos (pessoa_id, tipo, inicio, fim, h1, h2, criado_por) VALUES (v_pessoa, p_tipo, p_inicio, v_fim, v_h1, v_h2, auth.uid());
    ELSE
      UPDATE public.escala_at_eventos SET tipo = p_tipo, inicio = p_inicio, fim = v_fim, h1 = v_h1, h2 = v_h2 WHERE id = p_id;
    END IF;
    v_nomes := v_nomes || v_nome;
  END LOOP;

  PERFORM public.escala_at_anotar(CASE WHEN p_id IS NULL THEN 'Lançado para ' || array_to_string(v_nomes, ', ') || ': '
    ELSE 'Alterado para ' || v_nomes[1] || ': era ' || public.escala_at_dizer(v.tipo, v.inicio, v.fim, v.h1, v.h2) || '; agora ' END
    || public.escala_at_dizer(p_tipo, p_inicio, v_fim, v_h1, v_h2) || '.');
  RETURN jsonb_build_object('sucesso', true);
EXCEPTION WHEN raise_exception THEN
  RETURN jsonb_build_object('sucesso', false, 'erro', SQLERRM);
END;
$$;

CREATE OR REPLACE FUNCTION public.escala_at_excluir(p_id bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE v public.escala_at_eventos%ROWTYPE;
BEGIN
  IF NOT public.escala_at_sou_gestor() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Só o Gestor exclui eventos.'); END IF;
  UPDATE public.escala_at_eventos SET excluido = true WHERE id = p_id AND NOT excluido RETURNING * INTO v;
  IF NOT FOUND THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Este evento já foi excluído.'); END IF;
  PERFORM public.escala_at_anotar('Excluído de ' || (SELECT p.nome FROM public.escala_at_pessoas p WHERE p.id = v.pessoa_id) || ': ' || public.escala_at_dizer(v.tipo, v.inicio, v.fim, v.h1, v.h2) || '.');
  RETURN jsonb_build_object('sucesso', true);
END;
$$;

-- ── Equipe, mínimo e atendimentos ───────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.escala_at_configurar(p_equipe uuid, p_minimo int) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE c public.escala_at_config%ROWTYPE; v_equipe text;
BEGIN
  IF NOT public.escala_at_sou_gestor() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Só o Gestor muda a equipe e o mínimo.'); END IF;
  SELECT e.nome INTO v_equipe FROM public.equipes e WHERE e.id = p_equipe;
  IF v_equipe IS NULL THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Escolha a equipe.'); END IF;
  IF p_minimo NOT BETWEEN 1 AND 500 THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'O mínimo vai de 1 a 500. Deixe vazio para não usar.'); END IF;
  SELECT * INTO c FROM public.escala_at_config WHERE id = 1 FOR UPDATE;
  UPDATE public.escala_at_config SET equipe_id = p_equipe, minimo = p_minimo WHERE id = 1;
  IF c.equipe_id IS DISTINCT FROM p_equipe THEN PERFORM public.escala_at_anotar('Equipe da escala: ' || v_equipe || '.'); END IF;
  IF c.minimo IS DISTINCT FROM p_minimo THEN PERFORM public.escala_at_anotar('Mínimo de Atendentes: ' || COALESCE(p_minimo::text, 'não usar') || '.'); END IF;
  RETURN jsonb_build_object('sucesso', true);
END;
$$;

-- p_sempre: vale para todos os dias, inclusive os passados. Senão, só de hoje em diante.
CREATE OR REPLACE FUNCTION public.escala_at_contar(p_pessoa bigint, p_conta boolean, p_sempre boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  v_quando datemultirange := datemultirange(CASE WHEN p_sempre THEN daterange(NULL, NULL) ELSE daterange(public.escala_at_hoje(), NULL) END);
  v_nome text;
BEGIN
  IF NOT public.escala_at_sou_gestor() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Só o Gestor muda quem conta.'); END IF;
  IF p_conta IS NULL OR p_sempre IS NULL THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Envio em formato inesperado. Atualize a página.'); END IF;
  UPDATE public.escala_at_pessoas p SET fora = CASE WHEN p_conta THEN p.fora - v_quando ELSE p.fora + v_quando END
  WHERE p.id = p_pessoa AND p.na_equipe RETURNING p.nome INTO v_nome;
  IF v_nome IS NULL THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Esta pessoa não está mais na equipe.'); END IF;
  PERFORM public.escala_at_anotar(v_nome || CASE WHEN p_conta THEN ' voltou a contar' ELSE ' deixou de contar' END || ' na escala, ' || CASE WHEN p_sempre THEN 'inclusive nos dias passados.' ELSE 'a partir de hoje.' END);
  RETURN jsonb_build_object('sucesso', true);
END;
$$;

-- p_itens: [{"dia":"2027-01-15","v":180,"p":60}]; v e p nulos apagam o dia.
CREATE OR REPLACE FUNCTION public.escala_at_salvar_atendimentos(p_itens jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE i jsonb; v_dia date; v int; p int; a public.escala_at_atendimentos%ROWTYPE; v_txt text[] := '{}';
BEGIN
  IF NOT public.escala_at_sou_gestor() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Só o Gestor informa os atendimentos.'); END IF;
  IF jsonb_typeof(p_itens) IS DISTINCT FROM 'array' OR jsonb_array_length(p_itens) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Envio em formato inesperado. Atualize a página.'; END IF;
  FOR i IN SELECT * FROM jsonb_array_elements(p_itens) LOOP
    v_dia := (i->>'dia')::date; v := (i->>'v')::int; p := (i->>'p')::int;
    IF v_dia IS NULL OR v_dia > public.escala_at_hoje() OR v_dia < '2020-01-01' THEN RAISE EXCEPTION 'Só é possível informar até o dia de hoje.'; END IF;
    IF public.escala_at_sem_expediente(v_dia) AND v IS NOT NULL THEN RAISE EXCEPTION 'Não há expediente em %.', to_char(v_dia, 'DD/MM/YYYY'); END IF;
    IF (v IS NULL) <> (p IS NULL) THEN RAISE EXCEPTION 'Preencha os dois balcões em %. Se não houve atendimento, digite 0.', to_char(v_dia, 'DD/MM/YYYY'); END IF;
    IF v NOT BETWEEN 0 AND 9999 OR p NOT BETWEEN 0 AND 9999 THEN RAISE EXCEPTION 'Confira os números de %.', to_char(v_dia, 'DD/MM/YYYY'); END IF;
    SELECT * INTO a FROM public.escala_at_atendimentos x WHERE x.dia = v_dia FOR UPDATE;
    CONTINUE WHEN a.virtual IS NOT DISTINCT FROM v AND a.presencial IS NOT DISTINCT FROM p;
    IF v IS NULL THEN
      DELETE FROM public.escala_at_atendimentos WHERE dia = v_dia;
    ELSE
      INSERT INTO public.escala_at_atendimentos (dia, virtual, presencial, atualizado_por) VALUES (v_dia, v, p, auth.uid())
      ON CONFLICT (dia) DO UPDATE SET virtual = EXCLUDED.virtual, presencial = EXCLUDED.presencial, atualizado_em = now(), atualizado_por = EXCLUDED.atualizado_por;
    END IF;
    v_txt := v_txt || (to_char(v_dia, 'DD/MM/YYYY') || ': ' || COALESCE('Virtual ' || v || ', Presencial ' || p, 'apagado')
      || CASE WHEN a.dia IS NOT NULL THEN ' (antes: Virtual ' || a.virtual || ', Presencial ' || a.presencial || ')' ELSE '' END);
  END LOOP;
  IF cardinality(v_txt) = 0 THEN RAISE EXCEPTION 'Nada mudou nos atendimentos.'; END IF;
  PERFORM public.escala_at_anotar('Atendimentos de ' || array_to_string(v_txt, '; ') || '.');
  RETURN jsonb_build_object('sucesso', true);
EXCEPTION
  WHEN raise_exception THEN RETURN jsonb_build_object('sucesso', false, 'erro', SQLERRM);
  WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow OR numeric_value_out_of_range THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Confira os números digitados.');
END;
$$;

-- ── Quem pode consultar ─────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.escala_at_consultas_listar() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
BEGIN
  IF NOT public.escala_at_sou_gestor() THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('usuario_id', u.id, 'nome', u.nome, 'email', u.email, 'desde', (c.designado_em AT TIME ZONE 'America/Sao_Paulo')::date) ORDER BY u.nome)
    FROM public.escala_at_consultas c JOIN public.users u ON u.id = c.usuario_id WHERE c.ativa AND u.ativo IS DISTINCT FROM false), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.escala_at_buscar_pessoas(p_termo text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE v_termo text := replace(replace(replace(btrim(COALESCE(p_termo, '')), '\', '\\'), '%', '\%'), '_', '\_');
BEGIN
  IF NOT public.escala_at_sou_gestor() OR char_length(v_termo) < 3 THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('usuario_id', x.id, 'nome', x.nome, 'email', x.email) ORDER BY x.nome)
    FROM (SELECT u.id, u.nome, u.email FROM public.users u
          WHERE u.ativo IS DISTINCT FROM false AND u.id <> auth.uid() AND NOT public.contatos_eh_de_upj(u.id)
            AND NOT EXISTS (SELECT 1 FROM public.escala_at_consultas c WHERE c.usuario_id = u.id AND c.ativa)
            AND (u.nome ILIKE '%' || v_termo || '%' OR u.email ILIKE '%' || v_termo || '%') ORDER BY u.nome LIMIT 25) x), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.escala_at_liberar(p_usuario_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE v_nome text;
BEGIN
  IF NOT public.escala_at_sou_gestor() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Só o Gestor libera a consulta.'); END IF;
  -- Consulta vence o perfil de Gestor: ninguém rebaixa a si mesmo por engano.
  IF p_usuario_id = auth.uid() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Você já vê tudo como Gestor.'); END IF;
  SELECT u.nome INTO v_nome FROM public.users u WHERE u.id = p_usuario_id AND u.ativo IS DISTINCT FROM false AND NOT public.contatos_eh_de_upj(u.id);
  IF NOT FOUND THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Esta pessoa não pode consultar a escala.'); END IF;
  INSERT INTO public.escala_at_consultas (usuario_id, designado_por) VALUES (p_usuario_id, auth.uid())
  ON CONFLICT (usuario_id) DO UPDATE SET ativa = true, designado_por = EXCLUDED.designado_por,
    designado_em = CASE WHEN public.escala_at_consultas.ativa THEN public.escala_at_consultas.designado_em ELSE now() END;
  INSERT INTO public.permissoes_grants (objeto_codigo, target_type, target_id) VALUES ('home.card.escala_atendentes', 'usuario', p_usuario_id::text)
  ON CONFLICT (objeto_codigo, target_type, target_id) DO NOTHING;
  PERFORM public.escala_at_anotar('Consulta liberada para ' || COALESCE(v_nome, 'usuário sem nome') || '.');
  RETURN jsonb_build_object('sucesso', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.escala_at_encerrar_consulta(p_usuario_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
BEGIN
  IF public.escala_at_sou_gestor() THEN
    UPDATE public.escala_at_consultas SET ativa = false WHERE usuario_id = p_usuario_id AND ativa;
    IF FOUND THEN
      PERFORM public.escala_at_anotar('Consulta encerrada para ' || COALESCE((SELECT u.nome FROM public.users u WHERE u.id = p_usuario_id), 'usuário sem nome') || '.');
      RETURN jsonb_build_object('sucesso', true);
    END IF;
  END IF;
  RETURN jsonb_build_object('sucesso', false, 'erro', 'Liberação não encontrada.');
END;
$$;

-- ── Log de Acessos (só o Gestor consulta) ───────────────────────────────────
-- No máximo um registro por pessoa a cada 30 minutos. Guarda 12 meses.

CREATE OR REPLACE FUNCTION public.escala_at_registrar_acesso() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE v_papel text := public.escala_at_papel();
BEGIN
  IF v_papel IS NULL OR EXISTS (SELECT 1 FROM public.escala_at_log_acessos l WHERE l.usuario_id = auth.uid() AND l.criado_em > now() - interval '30 minutes') THEN RETURN; END IF;
  INSERT INTO public.escala_at_log_acessos (usuario_id, papel) VALUES (auth.uid(), v_papel);
  DELETE FROM public.escala_at_log_acessos WHERE criado_em < now() - interval '12 months';
END;
$$;

CREATE OR REPLACE FUNCTION public.escala_at_log_acessos_listar() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
BEGIN
  IF NOT public.escala_at_sou_gestor() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'O Log de Acessos é só do Gestor.'); END IF;
  RETURN jsonb_build_object('sucesso', true, 'acessos', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'email', x.email, 'papel', x.papel, 'criado_em', x.criado_em) ORDER BY x.criado_em DESC)
    FROM (SELECT l.id, u.nome, u.email, l.papel, l.criado_em FROM public.escala_at_log_acessos l JOIN public.users u ON u.id = l.usuario_id ORDER BY l.criado_em DESC LIMIT 200) x), '[]'::jsonb));
END;
$$;

-- ── Permissões ──────────────────────────────────────────────────────────────

DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'escala\_at\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
  -- Só estas são chamadas pelo aplicativo; as demais são de apoio.
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN (
      'escala_at_dados', 'escala_at_historico_listar', 'escala_at_lancar', 'escala_at_excluir', 'escala_at_configurar', 'escala_at_contar', 'escala_at_salvar_atendimentos',
      'escala_at_consultas_listar', 'escala_at_buscar_pessoas', 'escala_at_liberar', 'escala_at_encerrar_consulta', 'escala_at_registrar_acesso', 'escala_at_log_acessos_listar') LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $$;

INSERT INTO public.permissoes_objetos (codigo, nome, descricao, categoria, origem)
VALUES ('home.card.escala_atendentes', 'Home — Escala de Atendentes', 'Card do aplicativo Escala de Atendentes na Home.', 'home', 'src/pages/Home.tsx')
ON CONFLICT (codigo) DO NOTHING;
-- Os Gestores já recebem o cartão; para a Consulta, ele vem com a liberação.
INSERT INTO public.permissoes_grants (objeto_codigo, target_type, target_id)
SELECT 'home.card.escala_atendentes', 'usuario', p.usuario_id::text FROM public.prioridades_usuarios_perfil p WHERE p.ativo AND p.perfil = 'gestor'
ON CONFLICT (objeto_codigo, target_type, target_id) DO NOTHING;

COMMIT;
