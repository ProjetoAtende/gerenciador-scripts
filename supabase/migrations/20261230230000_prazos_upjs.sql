-- ════════════════════════════════════════════════════════════════════════════
-- Prazos das UPJs (v3, Pacote 4): informar, consultar, histórico e designações
-- ════════════════════════════════════════════════════════════════════════════
-- Aplicativo novo, com tabelas próprias. Aproveita os perfis de Prioridades e
-- Urgências, sem alterá-los:
--   Gestor = Gestor · Conferente = Curador · Atendente = Atendente
--   Coordenador = Coordenador · Informante = designação própria (prazos_informantes)
--
-- Ninguém lê nem grava direto nas tabelas: tudo passa pelas funções abaixo, que
-- conferem o perfil. O TJSP Atende vê todas as UPJs; cada UPJ vê só os próprios prazos.
--
-- Prazo (jsonb), sempre normalizado por prazos_normalizar:
--   {"f":"emdia"} · {"f":"data","data":"AAAA-MM-DD"} · {"f":"mes","mes":"AAAA-MM"}
--   {"f":"quinzena","n":1..2,"mes":...} · {"f":"semana","n":1..5,"mes":...}
--   {"f":"outros","txt":"..."}
--
-- Aditiva e idempotente. O card da Home NÃO é liberado para ninguém aqui; quem é
-- designado Informante recebe a liberação na hora.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── Tabelas ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.prazos_informes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  upj_id uuid NOT NULL REFERENCES public.prioridades_upjs(id),
  item text NOT NULL,
  categoria text NOT NULL,
  prazo jsonb NOT NULL,
  -- Desdobramentos: [{"plat":"SAJ","tipo":"Mandados","prazo":{...}}]; o prazo acima é o mais antigo deles.
  linhas jsonb,
  -- Data usada nas contas; nula em "Outros".
  data_ref date,
  informado_em timestamptz NOT NULL DEFAULT now(),
  informado_por uuid REFERENCES public.users(id) ON DELETE SET NULL,
  informado_por_nome text NOT NULL
);
CREATE INDEX IF NOT EXISTS prazos_informes_ultimo_idx ON public.prazos_informes (upj_id, item, informado_em DESC, id DESC);

-- Correção de prazo antigo: o valor anterior nunca se perde.
CREATE TABLE IF NOT EXISTS public.prazos_correcoes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  informe_id bigint NOT NULL REFERENCES public.prazos_informes(id),
  antes jsonb NOT NULL,
  antes_linhas jsonb,
  depois jsonb NOT NULL,
  motivo text NOT NULL,
  corrigido_em timestamptz NOT NULL DEFAULT now(),
  corrigido_por uuid REFERENCES public.users(id) ON DELETE SET NULL,
  corrigido_por_nome text NOT NULL
);
CREATE INDEX IF NOT EXISTS prazos_correcoes_informe_idx ON public.prazos_correcoes (informe_id, id);

-- Observação por categoria e Observações Gerais ('obs'). Vale a última; texto vazio remove.
CREATE TABLE IF NOT EXISTS public.prazos_observacoes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  upj_id uuid NOT NULL REFERENCES public.prioridades_upjs(id),
  categoria text NOT NULL,
  texto text NOT NULL,
  informado_em timestamptz NOT NULL DEFAULT now(),
  informado_por uuid REFERENCES public.users(id) ON DELETE SET NULL,
  informado_por_nome text NOT NULL
);
CREATE INDEX IF NOT EXISTS prazos_observacoes_ultima_idx ON public.prazos_observacoes (upj_id, categoria, id DESC);

CREATE TABLE IF NOT EXISTS public.prazos_informantes (
  usuario_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  upj_id uuid NOT NULL REFERENCES public.prioridades_upjs(id),
  categorias text[] NOT NULL,
  ativa boolean NOT NULL DEFAULT true,
  designado_por uuid REFERENCES public.users(id) ON DELETE SET NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT prazos_informantes_categorias_chk CHECK (cardinality(categorias) > 0)
);

CREATE TABLE IF NOT EXISTS public.prazos_log_acessos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  papel text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS prazos_log_acessos_criado_idx ON public.prazos_log_acessos (criado_em DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['prazos_informes', 'prazos_correcoes', 'prazos_observacoes', 'prazos_informantes', 'prazos_log_acessos'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- ── Apoio ───────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.prazos_hoje() RETURNS date
LANGUAGE sql STABLE SET search_path = public
AS $$ SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date $$;

CREATE OR REPLACE FUNCTION public.prazos_categoria_do_item(p_item text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public
AS $$
  SELECT CASE p_item
    WHEN 'cumprimento' THEN 'cumprimento'
    WHEN 'decurso' THEN 'decurso'
    WHEN 'mle-exp' THEN 'mle'
    WHEN 'mle-conf' THEN 'mle'
    WHEN 'sis-det' THEN 'sisbajud'
    WHEN 'sis-an' THEN 'sisbajud'
    WHEN 'pesquisas' THEN 'pesquisas'
  END
$$;

CREATE OR REPLACE FUNCTION public.prazos_categorias() RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = public
AS $$ SELECT ARRAY['cumprimento', 'decurso', 'mle', 'sisbajud', 'pesquisas', 'obs'] $$;

-- Data usada nas contas: quinzenas nos dias 1 e 16; semanas nos dias 1, 8, 15, 22 e 29; mês no dia 1.
CREATE OR REPLACE FUNCTION public.prazos_data_ref(p jsonb, p_informado date) RETURNS date
LANGUAGE sql IMMUTABLE SET search_path = public
AS $$
  SELECT CASE p->>'f'
    WHEN 'emdia' THEN p_informado
    WHEN 'data' THEN (p->>'data')::date
    WHEN 'mes' THEN (p->>'mes' || '-01')::date
    WHEN 'quinzena' THEN (p->>'mes' || '-01')::date + CASE WHEN (p->>'n')::int = 2 THEN 15 ELSE 0 END
    WHEN 'semana' THEN (p->>'mes' || '-01')::date + ((p->>'n')::int - 1) * 7
  END
$$;

-- Confere e devolve só as chaves do formato. Erro com código P0001 e texto para a tela.
CREATE OR REPLACE FUNCTION public.prazos_normalizar(p jsonb, p_informado date) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = public
AS $$
DECLARE
  v_f text := p->>'f';
  v_mes text := p->>'mes';
  v_n text := p->>'n';
  v_txt text;
  r jsonb;
  d date;
BEGIN
  IF v_f = 'emdia' THEN
    RETURN jsonb_build_object('f', 'emdia');
  ELSIF v_f = 'outros' THEN
    v_txt := btrim(regexp_replace(COALESCE(p->>'txt', ''), '[[:space:][:cntrl:]]+', ' ', 'g'));
    IF char_length(v_txt) NOT BETWEEN 1 AND 40 THEN
      RAISE EXCEPTION 'Em "Outros", escreva um texto de até 40 letras.';
    END IF;
    RETURN jsonb_build_object('f', 'outros', 'txt', v_txt);
  ELSIF v_f = 'data' THEN
    IF COALESCE(p->>'data', '') !~ '^20\d\d-\d\d-\d\d$' THEN RAISE EXCEPTION 'Data inválida.'; END IF;
    r := jsonb_build_object('f', 'data', 'data', p->>'data');
  ELSIF v_f IN ('mes', 'quinzena', 'semana') THEN
    IF COALESCE(v_mes, '') !~ '^20\d\d-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION 'Mês inválido.'; END IF;
    IF v_f = 'mes' THEN
      r := jsonb_build_object('f', 'mes', 'mes', v_mes);
    ELSE
      IF COALESCE(v_n, '') !~ (CASE v_f WHEN 'semana' THEN '^[1-5]$' ELSE '^[12]$' END) THEN
        RAISE EXCEPTION 'Informe qual é a %.', v_f;
      END IF;
      r := jsonb_build_object('f', v_f, 'n', v_n::int, 'mes', v_mes);
    END IF;
  ELSE
    RAISE EXCEPTION 'Formato de prazo inválido.';
  END IF;

  BEGIN
    d := public.prazos_data_ref(r, p_informado);
  EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN
    RAISE EXCEPTION 'Data inválida.';
  END;
  IF v_f = 'semana' AND to_char(d, 'YYYY-MM') <> v_mes THEN
    RAISE EXCEPTION 'Este mês não tem 5.ª semana.';
  END IF;
  IF d > p_informado THEN
    RAISE EXCEPTION 'O prazo não pode ser posterior ao dia em que foi informado.';
  END IF;
  RETURN r;
END;
$$;

-- ── Quem é a pessoa neste aplicativo ────────────────────────────────────────
-- O vínculo com a UPJ vem antes de "Curador": quem é da UPJ nunca vê os prazos das outras.

CREATE OR REPLACE FUNCTION public.prazos_quem(OUT papel text, OUT upj_id uuid, OUT categorias text[])
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil text;
  v_upj uuid;
  v_inf public.prazos_informantes%ROWTYPE;
BEGIN
  categorias := '{}';
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_uid AND u.ativo IS DISTINCT FROM false) THEN
    RETURN;
  END IF;
  SELECT p.perfil::text, p.upj_id INTO v_perfil, v_upj
  FROM public.prioridades_usuarios_perfil p WHERE p.usuario_id = v_uid AND p.ativo;

  IF public.prioridades_sou_gestor() THEN
    papel := 'gestor'; categorias := public.prazos_categorias(); RETURN;
  END IF;
  IF v_upj IS NOT NULL AND public.prioridades_usuario_eh_coordenador(v_uid) THEN
    papel := 'coordenador'; upj_id := v_upj; categorias := public.prazos_categorias(); RETURN;
  END IF;

  SELECT * INTO v_inf FROM public.prazos_informantes i WHERE i.usuario_id = v_uid AND i.ativa;
  -- A designação cai sozinha se a pessoa passou para outra UPJ ou para o TJSP Atende.
  IF FOUND AND (v_perfil IS NULL OR v_upj = v_inf.upj_id) THEN
    papel := 'informante'; upj_id := v_inf.upj_id; categorias := v_inf.categorias; RETURN;
  END IF;

  IF v_perfil IN ('coordenador', 'analista') THEN
    -- Da UPJ, sem designação: só consulta os prazos da própria UPJ.
    IF v_upj IS NOT NULL THEN papel := 'upj'; upj_id := v_upj; END IF;
    RETURN;
  END IF;
  IF public.prioridades_sou_conferente() THEN papel := 'curador'; RETURN; END IF;
  IF v_perfil = 'atendente' OR public.is_admin(v_uid) THEN papel := 'atendente'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.prazos_meu_acesso() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT jsonb_build_object('papel', q.papel, 'upj_id', q.upj_id, 'categorias', q.categorias) FROM public.prazos_quem() q $$;

CREATE OR REPLACE FUNCTION public.prazos_meu_nome() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public SET row_security = off
AS $$ SELECT COALESCE(NULLIF(btrim(u.nome), ''), split_part(u.email, '@', 1)) FROM public.users u WHERE u.id = auth.uid() $$;

-- ── Consulta: último prazo de cada item e última observação de cada categoria ──

CREATE OR REPLACE FUNCTION public.prazos_quadro() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE q record;
BEGIN
  SELECT * INTO q FROM public.prazos_quem();
  IF q.papel IS NULL THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Seu usuário ainda não tem perfil neste aplicativo.');
  END IF;
  RETURN jsonb_build_object(
    'sucesso', true,
    'hoje', public.prazos_hoje(),
    'prazos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', x.id, 'upj_id', x.upj_id, 'item', x.item, 'prazo', x.prazo, 'linhas', x.linhas,
                                          'data_ref', x.data_ref, 'dia', (x.informado_em AT TIME ZONE 'America/Sao_Paulo')::date))
      FROM (SELECT DISTINCT ON (i.upj_id, i.item) i.* FROM public.prazos_informes i
            WHERE q.upj_id IS NULL OR i.upj_id = q.upj_id
            ORDER BY i.upj_id, i.item, i.informado_em DESC, i.id DESC) x), '[]'::jsonb),
    'observacoes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('upj_id', x.upj_id, 'categoria', x.categoria, 'texto', x.texto,
                                          'dia', (x.informado_em AT TIME ZONE 'America/Sao_Paulo')::date))
      FROM (SELECT DISTINCT ON (o.upj_id, o.categoria) o.* FROM public.prazos_observacoes o
            WHERE q.upj_id IS NULL OR o.upj_id = q.upj_id
            ORDER BY o.upj_id, o.categoria, o.id DESC) x
      WHERE x.texto <> ''), '[]'::jsonb));
END;
$$;

-- ── Informar ────────────────────────────────────────────────────────────────
-- p_itens: [{"item":"mle-exp","prazo":{...}} ou {"item":...,"linhas":[...]}]; p_observacoes: {"mle":"texto"}
-- Tudo ou nada: um prazo inválido cancela o envio inteiro.

CREATE OR REPLACE FUNCTION public.prazos_informar(p_upj_id uuid, p_itens jsonb, p_observacoes jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  q record;
  v_hoje date := public.prazos_hoje();
  v_nome text := public.prazos_meu_nome();
  v_item jsonb; v_id text; v_cat text; v_prazo jsonb; v_linhas jsonb; v_l jsonb; v_p jsonb; v_d date; v_menor date;
  v_vistos text[] := '{}';
  v_texto text; v_atual text;
  n int := 0; n_obs int := 0;
BEGIN
  SELECT * INTO q FROM public.prazos_quem();
  IF q.papel IS NULL OR q.papel NOT IN ('gestor', 'coordenador', 'informante') THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Seu perfil não informa prazos.');
  END IF;
  IF p_upj_id IS NULL OR (q.upj_id IS NOT NULL AND q.upj_id <> p_upj_id)
     OR NOT EXISTS (SELECT 1 FROM public.prioridades_upjs u WHERE u.id = p_upj_id AND u.ativa) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Você não pode informar prazos desta UPJ.');
  END IF;
  p_itens := COALESCE(p_itens, '[]'::jsonb);
  p_observacoes := COALESCE(p_observacoes, '{}'::jsonb);
  IF jsonb_typeof(p_itens) <> 'array' OR jsonb_typeof(p_observacoes) <> 'object' THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Envio em formato inesperado. Atualize a página.');
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens) LOOP
    v_id := v_item->>'item';
    v_cat := public.prazos_categoria_do_item(v_id);
    IF v_cat IS NULL OR v_id = ANY (v_vistos) THEN RAISE EXCEPTION 'Envio em formato inesperado. Atualize a página.'; END IF;
    IF NOT v_cat = ANY (q.categorias) THEN RAISE EXCEPTION 'Você não está designado(a) para informar este prazo.'; END IF;
    v_vistos := v_vistos || v_id;

    v_linhas := NULL; v_prazo := NULL; v_menor := NULL;
    IF jsonb_typeof(v_item->'linhas') = 'array' THEN
      IF jsonb_array_length(v_item->'linhas') NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Detalhe de 1 a 20 linhas por prazo.'; END IF;
      v_linhas := '[]'::jsonb;
      FOR v_l IN SELECT * FROM jsonb_array_elements(v_item->'linhas') LOOP
        IF COALESCE(v_l->>'plat', '') NOT IN ('Geral', 'SAJ', 'Eproc') THEN RAISE EXCEPTION 'Plataforma inválida.'; END IF;
        v_texto := btrim(regexp_replace(COALESCE(v_l->>'tipo', ''), '[[:space:][:cntrl:]]+', ' ', 'g'));
        IF char_length(v_texto) > 40 THEN RAISE EXCEPTION 'O tipo pode ter até 40 letras.'; END IF;
        v_p := public.prazos_normalizar(v_l->'prazo', v_hoje);
        v_linhas := v_linhas || jsonb_build_object('plat', v_l->>'plat', 'tipo', v_texto, 'prazo', v_p);
        -- Vale o mais antigo; se nenhuma linha tiver data, vale a primeira.
        v_d := public.prazos_data_ref(v_p, v_hoje);
        IF v_prazo IS NULL OR (v_d IS NOT NULL AND (v_menor IS NULL OR v_d < v_menor)) THEN
          v_prazo := v_p; v_menor := v_d;
        END IF;
      END LOOP;
    ELSE
      v_prazo := public.prazos_normalizar(v_item->'prazo', v_hoje);
    END IF;

    INSERT INTO public.prazos_informes (upj_id, item, categoria, prazo, linhas, data_ref, informado_por, informado_por_nome)
    VALUES (p_upj_id, v_id, v_cat, v_prazo, v_linhas, public.prazos_data_ref(v_prazo, v_hoje), auth.uid(), v_nome);
    n := n + 1;
  END LOOP;

  FOR v_cat, v_texto IN SELECT * FROM jsonb_each_text(p_observacoes) LOOP
    IF NOT v_cat = ANY (q.categorias) THEN RAISE EXCEPTION 'Você não está designado(a) para esta observação.'; END IF;
    v_texto := btrim(COALESCE(v_texto, ''));
    IF char_length(v_texto) > (CASE WHEN v_cat = 'obs' THEN 500 ELSE 200 END) THEN RAISE EXCEPTION 'A observação ficou longa demais.'; END IF;
    SELECT o.texto INTO v_atual FROM public.prazos_observacoes o
    WHERE o.upj_id = p_upj_id AND o.categoria = v_cat ORDER BY o.id DESC LIMIT 1;
    IF v_texto IS DISTINCT FROM COALESCE(v_atual, '') THEN
      INSERT INTO public.prazos_observacoes (upj_id, categoria, texto, informado_por, informado_por_nome)
      VALUES (p_upj_id, v_cat, v_texto, auth.uid(), v_nome);
      n_obs := n_obs + 1;
    END IF;
  END LOOP;

  IF n + n_obs = 0 THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Nada foi alterado.'); END IF;
  RETURN jsonb_build_object('sucesso', true, 'prazos', n, 'observacoes', n_obs);
EXCEPTION WHEN raise_exception THEN
  RETURN jsonb_build_object('sucesso', false, 'erro', SQLERRM);
END;
$$;

-- ── Histórico e correção ────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.prazos_historico(
  p_upj_id uuid DEFAULT NULL, p_categoria text DEFAULT NULL, p_pular int DEFAULT 0, p_limite int DEFAULT 50) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  q record;
  v_upj uuid;
  v_todas boolean;
BEGIN
  SELECT * INTO q FROM public.prazos_quem();
  IF q.papel IS NULL OR q.papel NOT IN ('gestor', 'curador', 'coordenador', 'informante') THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Seu perfil não consulta o histórico.');
  END IF;
  v_upj := COALESCE(q.upj_id, p_upj_id);
  v_todas := q.papel <> 'informante';
  RETURN (
    WITH base AS (
      SELECT i.* FROM public.prazos_informes i
      WHERE (v_upj IS NULL OR i.upj_id = v_upj)
        AND (p_categoria IS NULL OR i.categoria = p_categoria)
        AND (v_todas OR i.categoria = ANY (q.categorias))
    ), pagina AS (
      SELECT * FROM base ORDER BY informado_em DESC, id DESC
      OFFSET GREATEST(COALESCE(p_pular, 0), 0) LIMIT LEAST(GREATEST(COALESCE(p_limite, 50), 1), 100)
    )
    SELECT jsonb_build_object('sucesso', true, 'total', (SELECT count(*) FROM base), 'informes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'upj_id', p.upj_id, 'item', p.item, 'prazo', p.prazo, 'linhas', p.linhas, 'data_ref', p.data_ref,
        'dia', (p.informado_em AT TIME ZONE 'America/Sao_Paulo')::date, 'por', p.informado_por_nome,
        'correcoes', COALESCE((
          SELECT jsonb_agg(jsonb_build_object('antes', c.antes, 'antes_linhas', c.antes_linhas, 'motivo', c.motivo, 'por', c.corrigido_por_nome,
                                              'dia', (c.corrigido_em AT TIME ZONE 'America/Sao_Paulo')::date) ORDER BY c.id DESC)
          FROM public.prazos_correcoes c WHERE c.informe_id = p.id), '[]'::jsonb)
      ) ORDER BY p.informado_em DESC, p.id DESC) FROM pagina p), '[]'::jsonb)));
END;
$$;

CREATE OR REPLACE FUNCTION public.prazos_corrigir(p_informe_id bigint, p_prazo jsonb, p_motivo text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  q record;
  v public.prazos_informes%ROWTYPE;
  v_dia date;
  v_novo jsonb;
  v_motivo text := btrim(regexp_replace(COALESCE(p_motivo, ''), '[[:space:][:cntrl:]]+', ' ', 'g'));
BEGIN
  SELECT * INTO q FROM public.prazos_quem();
  IF q.papel IS NULL OR q.papel NOT IN ('gestor', 'coordenador') THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Só o Gestor e o Coordenador corrigem prazos antigos.');
  END IF;
  SELECT * INTO v FROM public.prazos_informes i WHERE i.id = p_informe_id FOR UPDATE;
  IF NOT FOUND OR (q.upj_id IS NOT NULL AND v.upj_id <> q.upj_id) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Prazo não encontrado.');
  END IF;
  IF char_length(v_motivo) NOT BETWEEN 3 AND 120 THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Escreva o motivo da correção (até 120 letras).');
  END IF;
  -- As contas seguem o dia em que o prazo foi informado, não o da correção.
  v_dia := (v.informado_em AT TIME ZONE 'America/Sao_Paulo')::date;
  v_novo := public.prazos_normalizar(p_prazo, v_dia);
  IF v_novo = v.prazo AND v.linhas IS NULL THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'O prazo já é este.');
  END IF;
  INSERT INTO public.prazos_correcoes (informe_id, antes, antes_linhas, depois, motivo, corrigido_por, corrigido_por_nome)
  VALUES (v.id, v.prazo, v.linhas, v_novo, v_motivo, auth.uid(), public.prazos_meu_nome());
  UPDATE public.prazos_informes SET prazo = v_novo, linhas = NULL, data_ref = public.prazos_data_ref(v_novo, v_dia) WHERE id = v.id;
  RETURN jsonb_build_object('sucesso', true);
EXCEPTION WHEN raise_exception THEN
  RETURN jsonb_build_object('sucesso', false, 'erro', SQLERRM);
END;
$$;

-- ── Designações de Informantes ──────────────────────────────────────────────

-- Quem pode ser Informante da UPJ: pessoas dela que não sejam Coordenadores. O Gestor
-- também alcança quem ainda não tem perfil em nenhum aplicativo.
CREATE OR REPLACE FUNCTION public.prazos_pode_ser_informante(p_usuario_id uuid, p_upj_id uuid, p_sem_perfil boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users u
    LEFT JOIN public.prioridades_usuarios_perfil p ON p.usuario_id = u.id AND p.ativo
    WHERE u.id = p_usuario_id AND u.ativo IS DISTINCT FROM false
      AND NOT public.prioridades_usuario_eh_coordenador(u.id)
      AND ((p.perfil::text = 'analista' AND p.upj_id = p_upj_id) OR (p_sem_perfil AND p.perfil IS NULL)))
$$;

CREATE OR REPLACE FUNCTION public.prazos_buscar_pessoas(p_upj_id uuid, p_termo text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  q record;
  v_upj uuid;
  v_termo text := replace(replace(replace(btrim(COALESCE(p_termo, '')), '\', '\\'), '%', '\%'), '_', '\_');
BEGIN
  SELECT * INTO q FROM public.prazos_quem();
  IF q.papel IS NULL OR q.papel NOT IN ('gestor', 'coordenador') THEN RETURN '[]'::jsonb; END IF;
  v_upj := COALESCE(q.upj_id, p_upj_id);
  IF v_upj IS NULL THEN RETURN '[]'::jsonb; END IF;
  -- Sem perfil, a pessoa pode ser de qualquer lugar: o Gestor precisa digitar ao menos 3 letras.
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('usuario_id', x.id, 'nome', x.nome, 'email', x.email) ORDER BY x.nome)
    FROM (SELECT u.id, u.nome, u.email FROM public.users u
          WHERE public.prazos_pode_ser_informante(u.id, v_upj, q.papel = 'gestor' AND char_length(v_termo) >= 3)
            AND (v_termo = '' OR u.nome ILIKE '%' || v_termo || '%' OR u.email ILIKE '%' || v_termo || '%')
          ORDER BY u.nome LIMIT 25) x), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.prazos_informantes_listar() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE q record;
BEGIN
  SELECT * INTO q FROM public.prazos_quem();
  IF q.papel IS NULL OR q.papel NOT IN ('gestor', 'coordenador') THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('usuario_id', i.usuario_id, 'nome', u.nome, 'email', u.email, 'upj_id', i.upj_id, 'categorias', i.categorias)
                     ORDER BY u.nome)
    FROM public.prazos_informantes i JOIN public.users u ON u.id = i.usuario_id
    WHERE i.ativa AND (q.upj_id IS NULL OR i.upj_id = q.upj_id)
      AND public.prazos_pode_ser_informante(i.usuario_id, i.upj_id, true)), '[]'::jsonb);
END;
$$;

-- Inclui a designação ou muda as categorias de quem já é Informante.
CREATE OR REPLACE FUNCTION public.prazos_designar(p_usuario_id uuid, p_upj_id uuid, p_categorias text[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  q record;
  v_cats text[];
BEGIN
  SELECT * INTO q FROM public.prazos_quem();
  IF q.papel IS NULL OR q.papel NOT IN ('gestor', 'coordenador') OR (q.upj_id IS NOT NULL AND q.upj_id IS DISTINCT FROM p_upj_id) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Você não pode designar Informantes desta UPJ.');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.prioridades_upjs u WHERE u.id = p_upj_id AND u.ativa) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Escolha a UPJ.');
  END IF;
  SELECT array_agg(c ORDER BY array_position(public.prazos_categorias(), c)) INTO v_cats
  FROM (SELECT DISTINCT unnest(p_categorias) c) x WHERE c = ANY (public.prazos_categorias());
  IF v_cats IS NULL THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Marque ao menos uma categoria.'); END IF;
  IF NOT public.prazos_pode_ser_informante(p_usuario_id, p_upj_id, q.papel = 'gestor')
     AND NOT EXISTS (SELECT 1 FROM public.prazos_informantes i WHERE i.usuario_id = p_usuario_id AND i.ativa AND i.upj_id = p_upj_id
                     AND public.prazos_pode_ser_informante(p_usuario_id, p_upj_id, true)) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Esta pessoa não pode ser Informante desta UPJ.');
  END IF;
  -- Quem não tem perfil e já informa por outra UPJ não é transferido sem querer.
  IF EXISTS (SELECT 1 FROM public.prazos_informantes i WHERE i.usuario_id = p_usuario_id AND i.ativa AND i.upj_id <> p_upj_id
             AND public.prazos_pode_ser_informante(p_usuario_id, i.upj_id, true)) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Esta pessoa já é Informante de outra UPJ. Encerre aquela designação antes.');
  END IF;

  INSERT INTO public.prazos_informantes (usuario_id, upj_id, categorias, designado_por)
  VALUES (p_usuario_id, p_upj_id, v_cats, auth.uid())
  ON CONFLICT (usuario_id) DO UPDATE
    SET upj_id = EXCLUDED.upj_id, categorias = EXCLUDED.categorias, ativa = true, designado_por = EXCLUDED.designado_por, atualizado_em = now();
  INSERT INTO public.permissoes_grants (objeto_codigo, target_type, target_id)
  VALUES ('home.card.prazos_upjs', 'usuario', p_usuario_id::text)
  ON CONFLICT (objeto_codigo, target_type, target_id) DO NOTHING;
  RETURN jsonb_build_object('sucesso', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.prazos_encerrar_designacao(p_usuario_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE q record;
BEGIN
  SELECT * INTO q FROM public.prazos_quem();
  IF q.papel IN ('gestor', 'coordenador') THEN
    UPDATE public.prazos_informantes i SET ativa = false, atualizado_em = now()
    WHERE i.usuario_id = p_usuario_id AND i.ativa AND (q.upj_id IS NULL OR i.upj_id = q.upj_id);
    IF FOUND THEN RETURN jsonb_build_object('sucesso', true); END IF;
  END IF;
  RETURN jsonb_build_object('sucesso', false, 'erro', 'Designação não encontrada.');
END;
$$;

-- ── Log de Acessos (só o Gestor consulta) ───────────────────────────────────

-- Uma linha por abertura do aplicativo, no máximo uma por pessoa a cada 30 minutos. Guarda 12 meses.
CREATE OR REPLACE FUNCTION public.prazos_registrar_acesso() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE q record;
BEGIN
  SELECT * INTO q FROM public.prazos_quem();
  IF q.papel IS NULL OR EXISTS (SELECT 1 FROM public.prazos_log_acessos l
     WHERE l.usuario_id = auth.uid() AND l.criado_em > now() - interval '30 minutes') THEN RETURN; END IF;
  INSERT INTO public.prazos_log_acessos (usuario_id, papel) VALUES (auth.uid(), q.papel);
  DELETE FROM public.prazos_log_acessos WHERE criado_em < now() - interval '12 months';
END;
$$;

CREATE OR REPLACE FUNCTION public.prazos_log_acessos_listar() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
BEGIN
  IF (SELECT papel FROM public.prazos_quem()) IS DISTINCT FROM 'gestor' THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'O Log de Acessos é só do Gestor.');
  END IF;
  RETURN jsonb_build_object('sucesso', true, 'acessos', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'email', x.email, 'papel', x.papel, 'criado_em', x.criado_em) ORDER BY x.criado_em DESC)
    FROM (SELECT l.id, u.nome, u.email, l.papel, l.criado_em FROM public.prazos_log_acessos l JOIN public.users u ON u.id = l.usuario_id
          ORDER BY l.criado_em DESC LIMIT 200) x), '[]'::jsonb));
END;
$$;

-- ── Permissões ──────────────────────────────────────────────────────────────

DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'prazos\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
  -- Só estas são chamadas pelo aplicativo; as demais são de apoio.
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN (
      'prazos_meu_acesso', 'prazos_quadro', 'prazos_informar', 'prazos_historico', 'prazos_corrigir', 'prazos_buscar_pessoas',
      'prazos_informantes_listar', 'prazos_designar', 'prazos_encerrar_designacao', 'prazos_registrar_acesso', 'prazos_log_acessos_listar') LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $$;

INSERT INTO public.permissoes_objetos (codigo, nome, descricao, categoria, origem)
VALUES ('home.card.prazos_upjs', 'Home — Prazos das UPJs', 'Card do aplicativo Prazos das UPJs na Home.', 'home', 'src/pages/Home.tsx')
ON CONFLICT (codigo) DO NOTHING;

COMMIT;
