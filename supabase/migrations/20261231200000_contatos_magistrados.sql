-- ════════════════════════════════════════════════════════════════════════════
-- Contatos de Magistrados (v3, Pacote 7)
-- ════════════════════════════════════════════════════════════════════════════
-- Aplicativo novo, de uso só do TJSP Atende, com tabelas próprias. Papéis:
--   Gestor = Gestor de Prioridades e Urgências · Curador = designação própria (contatos_curadores)
--   Atendente = demais pessoas do TJSP Atende (consulta, reporta e imprime)
--   Pessoas das UPJs não têm acesso.
--
-- Ninguém lê nem grava direto nas tabelas: tudo passa pelas funções abaixo.
-- Os contatos não estão neste arquivo: a carga é feita à parte, direto no banco.
--
-- Titular (jsonb): {"trat","nome","responde","email","sala","dias":["SEG",...],"obs","campos":[{"r","v"}]}
-- Cada alteração guarda só os campos que mudaram e o dia em que passam a valer. O contato de um
-- dia é a soma das alterações até ele: a agendada não desfaz correções feitas nesse meio-tempo.

BEGIN;

-- ── Tabelas ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.contatos_alteracoes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vara smallint NOT NULL CHECK (vara BETWEEN 1 AND 45),
  vaga text NOT NULL CHECK (vaga IN ('I', 'II')),
  inicio date NOT NULL,
  dados jsonb NOT NULL,
  cancelada boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now(),
  criado_por uuid REFERENCES public.users(id) ON DELETE SET NULL,
  criado_por_nome text NOT NULL
);
CREATE INDEX IF NOT EXISTS contatos_alteracoes_vaga_idx ON public.contatos_alteracoes (vara, vaga, inicio, id);

-- fim nulo = sem data de término. O substituto nunca altera os dados do titular.
CREATE TABLE IF NOT EXISTS public.contatos_substituicoes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vara smallint NOT NULL CHECK (vara BETWEEN 1 AND 45),
  vaga text NOT NULL CHECK (vaga IN ('I', 'II')),
  inicio date NOT NULL,
  fim date,
  lista jsonb NOT NULL,
  cancelada boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now(),
  criado_por uuid REFERENCES public.users(id) ON DELETE SET NULL,
  criado_por_nome text NOT NULL,
  CONSTRAINT contatos_substituicoes_periodo_chk CHECK (fim IS NULL OR fim >= inicio)
);
CREATE INDEX IF NOT EXISTS contatos_substituicoes_vaga_idx ON public.contatos_substituicoes (vara, vaga, inicio);

CREATE TABLE IF NOT EXISTS public.contatos_reportes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vara smallint NOT NULL CHECK (vara BETWEEN 1 AND 45),
  vaga text CHECK (vaga IN ('I', 'II')), -- nula = Vara toda
  oque text[] NOT NULL,
  texto text NOT NULL,
  situacao text NOT NULL DEFAULT 'aberto' CHECK (situacao IN ('aberto', 'corrigido', 'dispensado')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  criado_por uuid REFERENCES public.users(id) ON DELETE SET NULL,
  criado_por_nome text NOT NULL,
  resposta text,
  analisado_em timestamptz,
  analisado_por uuid REFERENCES public.users(id) ON DELETE SET NULL,
  analisado_por_nome text
);
CREATE INDEX IF NOT EXISTS contatos_reportes_situacao_idx ON public.contatos_reportes (situacao, id DESC);

CREATE TABLE IF NOT EXISTS public.contatos_historico (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vara smallint NOT NULL,
  vaga text NOT NULL,
  tipo text NOT NULL,
  antes text,
  agora text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  criado_por uuid REFERENCES public.users(id) ON DELETE SET NULL,
  criado_por_nome text NOT NULL
);
CREATE INDEX IF NOT EXISTS contatos_historico_vara_idx ON public.contatos_historico (vara, id DESC);

-- E-mail e local: 'V1' a 'V45' (Varas) e o código da UPJ (ex.: 'FCC-01-05').
CREATE TABLE IF NOT EXISTS public.contatos_unidades (
  codigo text PRIMARY KEY,
  email text NOT NULL DEFAULT '',
  local text NOT NULL DEFAULT ''
);

-- Textos da Versão para Impressão. Sem linha, vale o texto original do aplicativo.
CREATE TABLE IF NOT EXISTS public.contatos_textos (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  aviso text NOT NULL,
  fontes text NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_por uuid REFERENCES public.users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.contatos_curadores (
  usuario_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  ativa boolean NOT NULL DEFAULT true,
  designado_em timestamptz NOT NULL DEFAULT now(),
  designado_por uuid REFERENCES public.users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.contatos_log_acessos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  papel text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS contatos_log_acessos_criado_idx ON public.contatos_log_acessos (criado_em DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['contatos_alteracoes', 'contatos_substituicoes', 'contatos_reportes', 'contatos_historico', 'contatos_unidades',
                           'contatos_textos', 'contatos_curadores', 'contatos_log_acessos'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- ── Apoio ───────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.contatos_hoje() RETURNS date
LANGUAGE sql STABLE SET search_path = public
AS $$ SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date $$;

CREATE OR REPLACE FUNCTION public.contatos_linha(p text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public
AS $$ SELECT btrim(regexp_replace(COALESCE(p, ''), '[[:space:][:cntrl:]]+', ' ', 'g')) $$;

CREATE OR REPLACE FUNCTION public.contatos_periodo(p_ini date, p_fim date) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public
AS $$
  SELECT CASE WHEN p_fim IS NULL THEN 'a partir de ' || to_char(p_ini, 'DD/MM/YYYY') || ', sem data de término'
              ELSE 'de ' || to_char(p_ini, 'DD/MM/YYYY') || ' a ' || to_char(p_fim, 'DD/MM/YYYY') END
$$;

CREATE OR REPLACE FUNCTION public.contatos_data(p text) RETURNS date
LANGUAGE plpgsql IMMUTABLE SET search_path = public
AS $$
BEGIN
  IF COALESCE(p, '') = '' THEN RETURN NULL; END IF;
  IF p !~ '^20\d\d-\d\d-\d\d$' THEN RAISE EXCEPTION 'Data inválida.'; END IF;
  RETURN p::date;
EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN
  RAISE EXCEPTION 'Data inválida.';
END;
$$;

-- Confere e limpa os campos presentes em p; os ausentes continuam ausentes.
CREATE OR REPLACE FUNCTION public.contatos_normalizar(p jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = public
AS $$
DECLARE
  r jsonb := '{}'::jsonb;
  k text; v text; c jsonb; l jsonb;
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Envio em formato inesperado. Atualize a página.'; END IF;
  FOR k IN SELECT jsonb_object_keys(p) LOOP
    v := public.contatos_linha(p->>k);
    CASE k
      WHEN 'trat' THEN
        IF v NOT IN ('', 'Dr.', 'Dra.') THEN RAISE EXCEPTION 'Tratamento inválido.'; END IF;
        r := r || jsonb_build_object(k, v);
      WHEN 'nome' THEN
        IF char_length(v) NOT BETWEEN 3 AND 120 THEN RAISE EXCEPTION 'Informe o nome do(a) Magistrado(a).'; END IF;
        r := r || jsonb_build_object(k, v);
      WHEN 'email' THEN
        IF v !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' OR char_length(v) > 120 THEN RAISE EXCEPTION 'Confira o e-mail.'; END IF;
        r := r || jsonb_build_object(k, lower(v));
      WHEN 'sala' THEN
        IF char_length(v) > 40 THEN RAISE EXCEPTION 'A sala pode ter até 40 letras.'; END IF;
        r := r || jsonb_build_object(k, v);
      WHEN 'obs' THEN
        IF char_length(v) > 300 THEN RAISE EXCEPTION 'As observações podem ter até 300 letras.'; END IF;
        r := r || jsonb_build_object(k, v);
      WHEN 'responde' THEN
        IF jsonb_typeof(p->k) <> 'boolean' THEN RAISE EXCEPTION 'Envio em formato inesperado. Atualize a página.'; END IF;
        r := r || jsonb_build_object(k, p->k);
      WHEN 'dias' THEN
        IF jsonb_typeof(p->k) <> 'array' OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(p->k) d WHERE d NOT IN ('SEG', 'TER', 'QUA', 'QUI', 'SEX')) THEN
          RAISE EXCEPTION 'Dias de atendimento inválidos.';
        END IF;
        r := r || jsonb_build_object(k, COALESCE((SELECT jsonb_agg(d.d ORDER BY d.o) FROM unnest(ARRAY['SEG', 'TER', 'QUA', 'QUI', 'SEX']) WITH ORDINALITY d(d, o) WHERE (p->k) ? d.d), '[]'::jsonb));
      WHEN 'campos' THEN
        IF jsonb_typeof(p->k) <> 'array' OR jsonb_array_length(p->k) > 10 THEN RAISE EXCEPTION 'Inclua até 10 campos personalizados.'; END IF;
        l := '[]'::jsonb;
        FOR c IN SELECT * FROM jsonb_array_elements(p->k) LOOP
          IF char_length(public.contatos_linha(c->>'r')) NOT BETWEEN 1 AND 40 OR char_length(public.contatos_linha(c->>'v')) NOT BETWEEN 1 AND 160 THEN
            RAISE EXCEPTION 'Confira os campos personalizados: nome até 40 letras e conteúdo até 160.';
          END IF;
          l := l || jsonb_build_object('r', public.contatos_linha(c->>'r'), 'v', public.contatos_linha(c->>'v'));
        END LOOP;
        r := r || jsonb_build_object(k, l);
      ELSE
        RAISE EXCEPTION 'Envio em formato inesperado. Atualize a página.';
    END CASE;
  END LOOP;
  RETURN r;
END;
$$;

-- Titular da vaga em um dia: soma das alterações até ele. Nulo se ainda não havia cadastro.
CREATE OR REPLACE FUNCTION public.contatos_titular(p_vara int, p_vaga text, p_dia date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE r jsonb; d jsonb;
BEGIN
  FOR d IN SELECT a.dados FROM public.contatos_alteracoes a
           WHERE a.vara = p_vara AND a.vaga = p_vaga AND a.inicio <= p_dia AND NOT a.cancelada ORDER BY a.inicio, a.id LOOP
    r := COALESCE(r, '{}'::jsonb) || d;
  END LOOP;
  RETURN r;
END;
$$;

-- Um campo como texto, para o histórico.
CREATE OR REPLACE FUNCTION public.contatos_dizer(p jsonb, p_campo text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public
AS $$
  SELECT COALESCE(NULLIF(CASE p_campo
    WHEN 'nome' THEN btrim(COALESCE(p->>'trat', '') || ' ' || COALESCE(p->>'nome', ''))
    WHEN 'responde' THEN CASE WHEN (p->>'responde')::boolean THEN 'Responde pela Vara' ELSE 'Titular' END
    WHEN 'dias' THEN (SELECT string_agg(d, ', ') FROM jsonb_array_elements_text(COALESCE(p->'dias', '[]'::jsonb)) d)
    WHEN 'campos' THEN (SELECT string_agg((c->>'r') || ': ' || (c->>'v'), '; ') FROM jsonb_array_elements(COALESCE(p->'campos', '[]'::jsonb)) c)
    ELSE p->>p_campo END, ''), '(vazio)')
$$;

CREATE OR REPLACE FUNCTION public.contatos_dizer_substituicao(p_lista jsonb, p_ini date, p_fim date) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public
AS $$
  SELECT string_agg(btrim((s->>'trat') || ' ' || (s->>'nome'))
      || ' (' || array_to_string(ARRAY[
           NULLIF(s->>'crit', ''),
           'e-mail ' || CASE WHEN (s->>'emailTit')::boolean THEN 'do titular' ELSE s->>'email' END,
           'sala ' || CASE WHEN (s->>'salaTit')::boolean THEN 'do titular' ELSE COALESCE(NULLIF(s->>'sala', ''), 'não informada') END,
           'presencial ' || COALESCE((SELECT string_agg(d, ', ') FROM jsonb_array_elements_text(s->'dias') d), 'não informado'),
           CASE WHEN s->>'ini' <> '' THEN 'desde ' || to_char((s->>'ini')::date, 'DD/MM/YYYY') END,
           CASE WHEN s->>'fim' <> '' THEN 'até ' || to_char((s->>'fim')::date, 'DD/MM/YYYY') END,
           NULLIF(s->>'obs', ''),
           (SELECT string_agg((c->>'r') || ': ' || (c->>'v'), '; ') FROM jsonb_array_elements(s->'campos') c)], '; ') || ')', ' e ' ORDER BY o)
    || ', ' || public.contatos_periodo(p_ini, p_fim)
  FROM jsonb_array_elements(p_lista) WITH ORDINALITY x(s, o)
$$;

CREATE OR REPLACE FUNCTION public.contatos_meu_nome() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public SET row_security = off
AS $$ SELECT COALESCE(NULLIF(btrim(u.nome), ''), split_part(u.email, '@', 1)) FROM public.users u WHERE u.id = auth.uid() $$;

-- ── Quem é a pessoa neste aplicativo ────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.contatos_eh_de_upj(p_usuario_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public SET row_security = off
AS $$
  SELECT EXISTS (SELECT 1 FROM public.prioridades_usuarios_perfil p
                 WHERE p.usuario_id = p_usuario_id AND p.ativo AND (p.perfil::text IN ('coordenador', 'analista') OR p.upj_id IS NOT NULL))
      OR (EXISTS (SELECT 1 FROM public.prazos_informantes i WHERE i.usuario_id = p_usuario_id AND i.ativa)
          AND NOT EXISTS (SELECT 1 FROM public.prioridades_usuarios_perfil p WHERE p.usuario_id = p_usuario_id AND p.ativo))
$$;

CREATE OR REPLACE FUNCTION public.contatos_papel() RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_uid AND u.ativo IS DISTINCT FROM false) THEN RETURN NULL; END IF;
  IF public.prioridades_sou_gestor() THEN RETURN 'gestor'; END IF;
  -- Antes da designação: quem passou para uma UPJ perde o acesso na hora.
  IF public.contatos_eh_de_upj(v_uid) THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM public.contatos_curadores c WHERE c.usuario_id = v_uid AND c.ativa) THEN RETURN 'curador'; END IF;
  -- Sem perfil no Prioridades, basta o cartão liberado no Boss Only.
  IF EXISTS (SELECT 1 FROM public.prioridades_usuarios_perfil p WHERE p.usuario_id = v_uid AND p.ativo)
     OR public.is_admin(v_uid) OR public.tem_permissao('home.card.contatos_magistrados') THEN RETURN 'atendente'; END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.contatos_edito() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT COALESCE(public.contatos_papel() IN ('gestor', 'curador'), false) $$;

-- ── Consulta ────────────────────────────────────────────────────────────────
-- Vai tudo de uma vez (são 90 vagas): a troca do dia, a impressão e "quem atendia" são calculadas na tela.

CREATE OR REPLACE FUNCTION public.contatos_dados() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  v_papel text := public.contatos_papel();
  v_edita boolean := COALESCE(v_papel IN ('gestor', 'curador'), false);
BEGIN
  IF v_papel IS NULL THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Este aplicativo é de uso do TJSP Atende.');
  END IF;
  RETURN jsonb_build_object(
    'sucesso', true, 'papel', v_papel, 'hoje', public.contatos_hoje(),
    'alteracoes', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'vara', a.vara, 'vaga', a.vaga, 'inicio', a.inicio, 'dados', a.dados) ORDER BY a.inicio, a.id)
                            FROM public.contatos_alteracoes a WHERE NOT a.cancelada), '[]'::jsonb),
    'substituicoes', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'vara', s.vara, 'vaga', s.vaga, 'inicio', s.inicio, 'fim', COALESCE(s.fim::text, ''),
                                        'lista', s.lista, 'por', CASE WHEN v_edita THEN s.criado_por_nome END) ORDER BY s.vara, s.vaga, s.inicio)
                               FROM public.contatos_substituicoes s WHERE NOT s.cancelada), '[]'::jsonb),
    -- O Atendente vê só que já existe reporte aberto, sem o nome de quem reportou.
    'reportes', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'vara', r.vara, 'vaga', r.vaga, 'oque', r.oque, 'situacao', r.situacao,
                                  'dia', (r.criado_em AT TIME ZONE 'America/Sao_Paulo')::date)
                                || CASE WHEN v_edita THEN jsonb_build_object('texto', r.texto, 'por', r.criado_por_nome, 'resposta', r.resposta, 'quem', r.analisado_por_nome) ELSE '{}'::jsonb END
                                ORDER BY r.id DESC)
                          FROM (SELECT * FROM public.contatos_reportes x WHERE x.situacao = 'aberto'
                                UNION ALL (SELECT * FROM public.contatos_reportes x WHERE v_edita AND x.situacao <> 'aberto' ORDER BY x.analisado_em DESC LIMIT 200)) r), '[]'::jsonb),
    'unidades', COALESCE((SELECT jsonb_object_agg(u.codigo, jsonb_build_object('email', u.email, 'local', u.local)) FROM public.contatos_unidades u), '{}'::jsonb),
    'textos', (SELECT jsonb_build_object('aviso', t.aviso, 'fontes', t.fontes) FROM public.contatos_textos t));
END;
$$;

CREATE OR REPLACE FUNCTION public.contatos_historico_listar(p_vara int DEFAULT NULL, p_pular int DEFAULT 0, p_limite int DEFAULT 50) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
BEGIN
  IF NOT public.contatos_edito() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'O Histórico é do Gestor e dos Curadores.'); END IF;
  RETURN jsonb_build_object('sucesso', true,
    'total', (SELECT count(*) FROM public.contatos_historico h WHERE p_vara IS NULL OR h.vara = p_vara),
    'registros', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', x.id, 'vara', x.vara, 'vaga', x.vaga, 'tipo', x.tipo, 'antes', x.antes, 'agora', x.agora, 'por', x.criado_por_nome,
                                          'dia', (x.criado_em AT TIME ZONE 'America/Sao_Paulo')::date) ORDER BY x.id DESC)
      FROM (SELECT * FROM public.contatos_historico h WHERE p_vara IS NULL OR h.vara = p_vara
            ORDER BY h.id DESC OFFSET GREATEST(COALESCE(p_pular, 0), 0) LIMIT LEAST(GREATEST(COALESCE(p_limite, 50), 1), 200)) x), '[]'::jsonb));
END;
$$;

-- ── Atualizar contato ───────────────────────────────────────────────────────
-- p_mudancas: {"I": {só os campos que mudaram}, "II": {...}}

CREATE OR REPLACE FUNCTION public.contatos_atualizar(p_vara int, p_inicio date, p_mudancas jsonb, p_reporte_id bigint DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  v_hoje date := public.contatos_hoje();
  v_nome text := public.contatos_meu_nome();
  v_vaga text; v_novo jsonb; v_antes jsonb; v_mudou jsonb; v_todo jsonb; k text; n int := 0;
  v_rotulos jsonb := '{"nome":"Magistrado(a)","responde":"Situação","email":"E-mail","sala":"Sala","dias":"Dias presenciais","obs":"Observações","campos":"Campos personalizados"}';
BEGIN
  IF NOT public.contatos_edito() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Seu perfil não atualiza contatos.'); END IF;
  IF p_vara IS NULL OR p_vara NOT BETWEEN 1 AND 45 THEN RAISE EXCEPTION 'Escolha a Vara.'; END IF;
  IF p_inicio IS NULL OR p_inicio < v_hoje THEN RAISE EXCEPTION 'A alteração vale a partir de hoje ou de um dia futuro.'; END IF;
  IF p_inicio > v_hoje + 366 THEN RAISE EXCEPTION 'Agende para no máximo um ano à frente.'; END IF;
  IF jsonb_typeof(p_mudancas) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Envio em formato inesperado. Atualize a página.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('contatos'), p_vara);

  FOR v_vaga, v_novo IN SELECT * FROM jsonb_each(p_mudancas) LOOP
    IF v_vaga NOT IN ('I', 'II') THEN RAISE EXCEPTION 'Vaga inválida.'; END IF;
    v_novo := public.contatos_normalizar(v_novo);
    v_antes := public.contatos_titular(p_vara, v_vaga, p_inicio);
    SELECT jsonb_object_agg(e.key, e.value) INTO v_mudou FROM jsonb_each(v_novo) e WHERE v_antes->e.key IS DISTINCT FROM e.value;
    IF v_mudou IS NULL THEN CONTINUE; END IF;
    v_todo := COALESCE(v_antes, '{"trat":"","responde":false,"sala":"","dias":[],"obs":"","campos":[]}'::jsonb) || v_mudou;
    IF v_todo->>'nome' IS NULL OR v_todo->>'email' IS NULL THEN RAISE EXCEPTION 'Informe o nome e o e-mail.'; END IF;
    INSERT INTO public.contatos_alteracoes (vara, vaga, inicio, dados, criado_por, criado_por_nome)
    VALUES (p_vara, v_vaga, p_inicio, CASE WHEN v_antes IS NULL THEN v_todo ELSE v_mudou END, auth.uid(), v_nome);
    FOR k IN SELECT unnest(ARRAY['nome', 'responde', 'email', 'sala', 'dias', 'obs', 'campos']) LOOP
      CONTINUE WHEN NOT (v_mudou ? k OR (k = 'nome' AND v_mudou ? 'trat'));
      INSERT INTO public.contatos_historico (vara, vaga, tipo, antes, agora, criado_por, criado_por_nome)
      VALUES (p_vara, v_vaga, (v_rotulos->>k) || CASE WHEN p_inicio > v_hoje THEN ', a partir de ' || to_char(p_inicio, 'DD/MM/YYYY') ELSE '' END,
              CASE WHEN v_antes IS NOT NULL THEN public.contatos_dizer(v_antes, k) END, public.contatos_dizer(v_todo, k), auth.uid(), v_nome);
      n := n + 1;
    END LOOP;
  END LOOP;
  IF n = 0 THEN RAISE EXCEPTION 'Nada mudou em relação ao que já está cadastrado.'; END IF;

  IF p_reporte_id IS NOT NULL THEN
    UPDATE public.contatos_reportes SET situacao = 'corrigido', resposta = 'Contato atualizado.', analisado_em = now(), analisado_por = auth.uid(), analisado_por_nome = v_nome
    WHERE id = p_reporte_id AND vara = p_vara AND situacao = 'aberto';
  END IF;
  RETURN jsonb_build_object('sucesso', true);
EXCEPTION WHEN raise_exception THEN
  RETURN jsonb_build_object('sucesso', false, 'erro', SQLERRM);
END;
$$;

CREATE OR REPLACE FUNCTION public.contatos_cancelar_alteracao(p_id bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE v public.contatos_alteracoes%ROWTYPE;
BEGIN
  IF NOT public.contatos_edito() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Seu perfil não atualiza contatos.'); END IF;
  UPDATE public.contatos_alteracoes a SET cancelada = true WHERE a.id = p_id AND NOT a.cancelada AND a.inicio > public.contatos_hoje() RETURNING * INTO v;
  IF NOT FOUND THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Esta alteração já entrou em vigor ou já foi cancelada.'); END IF;
  INSERT INTO public.contatos_historico (vara, vaga, tipo, agora, criado_por, criado_por_nome)
  VALUES (v.vara, v.vaga, 'Alteração programada cancelada', 'Valeria a partir de ' || to_char(v.inicio, 'DD/MM/YYYY'), auth.uid(), public.contatos_meu_nome());
  RETURN jsonb_build_object('sucesso', true);
END;
$$;

-- ── Substituições ───────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.contatos_substituir(p_id bigint, p_vara int, p_vaga text, p_inicio date, p_fim date, p_lista jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  v_hoje date := public.contatos_hoje();
  v_nome text := public.contatos_meu_nome();
  v public.contatos_substituicoes%ROWTYPE;
  c public.contatos_substituicoes%ROWTYPE;
  v_lista jsonb := '[]'::jsonb;
  s jsonb; b jsonb; v_et boolean; v_st boolean; v_i date; v_f date;
BEGIN
  IF NOT public.contatos_edito() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Seu perfil não programa substituições.'); END IF;
  IF p_vara IS NULL OR p_vara NOT BETWEEN 1 AND 45 OR p_vaga IS NULL OR p_vaga NOT IN ('I', 'II') THEN RAISE EXCEPTION 'Escolha a Vara e a vaga.'; END IF;
  IF p_inicio IS NULL OR p_inicio NOT BETWEEN '2020-01-01' AND v_hoje + 731 THEN RAISE EXCEPTION 'Confira a data de início.'; END IF;
  IF p_fim < p_inicio THEN RAISE EXCEPTION 'O término vem antes do início.'; END IF;
  IF jsonb_typeof(p_lista) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lista) NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'Informe de 1 a 10 substitutos.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('contatos'), p_vara);

  IF p_id IS NOT NULL THEN
    SELECT * INTO v FROM public.contatos_substituicoes x WHERE x.id = p_id AND NOT x.cancelada AND x.vara = p_vara AND x.vaga = p_vaga;
    IF NOT FOUND OR v.fim < v_hoje THEN RAISE EXCEPTION 'Esta substituição já foi encerrada ou cancelada.'; END IF;
  END IF;
  SELECT * INTO c FROM public.contatos_substituicoes x
  WHERE x.vara = p_vara AND x.vaga = p_vaga AND NOT x.cancelada AND x.id IS DISTINCT FROM p_id
    AND daterange(x.inicio, x.fim, '[]') && daterange(p_inicio, p_fim, '[]') LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Já existe uma substituição desta vaga %.', public.contatos_periodo(c.inicio, c.fim); END IF;

  FOR s IN SELECT * FROM jsonb_array_elements(p_lista) LOOP
    v_et := COALESCE((s->>'emailTit')::boolean, true); v_st := COALESCE((s->>'salaTit')::boolean, true);
    b := public.contatos_normalizar(jsonb_build_object('trat', s->'trat', 'nome', s->'nome', 'dias', COALESCE(s->'dias', '[]'::jsonb), 'obs', s->'obs', 'campos', COALESCE(s->'campos', '[]'::jsonb))
         || CASE WHEN v_et THEN '{}'::jsonb ELSE jsonb_build_object('email', s->'email') END
         || CASE WHEN v_st THEN '{}'::jsonb ELSE jsonb_build_object('sala', s->'sala') END);
    v_i := public.contatos_data(s->>'ini'); v_f := public.contatos_data(s->>'fim');
    IF v_i < p_inicio OR v_i > p_fim OR v_f > p_fim OR v_f < COALESCE(v_i, p_inicio) THEN RAISE EXCEPTION 'O período de cada substituto deve caber no da ausência.'; END IF;
    IF char_length(public.contatos_linha(s->>'crit')) > 80 THEN RAISE EXCEPTION 'A divisão do trabalho pode ter até 80 letras.'; END IF;
    v_lista := v_lista || (jsonb_build_object('email', '', 'sala', '') || b
      || jsonb_build_object('emailTit', v_et, 'salaTit', v_st, 'crit', public.contatos_linha(s->>'crit'), 'ini', COALESCE(v_i::text, ''), 'fim', COALESCE(v_f::text, '')));
  END LOOP;

  IF p_id IS NULL THEN
    INSERT INTO public.contatos_substituicoes (vara, vaga, inicio, fim, lista, criado_por, criado_por_nome)
    VALUES (p_vara, p_vaga, p_inicio, p_fim, v_lista, auth.uid(), v_nome);
  ELSE
    IF v.inicio = p_inicio AND v.fim IS NOT DISTINCT FROM p_fim AND v.lista = v_lista THEN RAISE EXCEPTION 'Nada mudou nesta substituição.'; END IF;
    UPDATE public.contatos_substituicoes SET inicio = p_inicio, fim = p_fim, lista = v_lista WHERE id = p_id;
  END IF;
  INSERT INTO public.contatos_historico (vara, vaga, tipo, antes, agora, criado_por, criado_por_nome)
  VALUES (p_vara, p_vaga,
          CASE WHEN p_id IS NOT NULL THEN 'Substituição alterada' WHEN jsonb_array_length(v_lista) > 1 THEN 'Substituição múltipla programada' ELSE 'Substituição programada' END,
          CASE WHEN p_id IS NOT NULL THEN public.contatos_dizer_substituicao(v.lista, v.inicio, v.fim) END,
          public.contatos_dizer_substituicao(v_lista, p_inicio, p_fim), auth.uid(), v_nome);
  RETURN jsonb_build_object('sucesso', true);
EXCEPTION
  WHEN raise_exception THEN RETURN jsonb_build_object('sucesso', false, 'erro', SQLERRM);
  WHEN invalid_text_representation THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Envio em formato inesperado. Atualize a página.');
END;
$$;

-- Em vigor: termina ontem e o titular volta agora. Ainda não começou (ou começou hoje): é cancelada.
CREATE OR REPLACE FUNCTION public.contatos_encerrar_substituicao(p_id bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  v_hoje date := public.contatos_hoje();
  v public.contatos_substituicoes%ROWTYPE;
BEGIN
  IF NOT public.contatos_edito() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Seu perfil não programa substituições.'); END IF;
  SELECT * INTO v FROM public.contatos_substituicoes x WHERE x.id = p_id AND NOT x.cancelada AND (x.fim IS NULL OR x.fim >= v_hoje) FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Esta substituição já foi encerrada ou cancelada.'); END IF;
  IF v.inicio < v_hoje THEN
    -- Os substitutos que começariam depois saem; os períodos próprios param em ontem.
    UPDATE public.contatos_substituicoes SET fim = v_hoje - 1,
      lista = COALESCE((SELECT jsonb_agg(CASE WHEN s->>'fim' >= v_hoje::text THEN s || '{"fim":""}'::jsonb ELSE s END ORDER BY o)
                        FROM jsonb_array_elements(v.lista) WITH ORDINALITY x(s, o) WHERE s->>'ini' < v_hoje::text), v.lista)
    WHERE id = p_id;
  ELSE
    UPDATE public.contatos_substituicoes SET cancelada = true WHERE id = p_id;
  END IF;
  INSERT INTO public.contatos_historico (vara, vaga, tipo, antes, agora, criado_por, criado_por_nome)
  VALUES (v.vara, v.vaga, CASE WHEN v.inicio < v_hoje THEN 'Substituição encerrada' ELSE 'Substituição cancelada' END,
          public.contatos_dizer_substituicao(v.lista, v.inicio, v.fim),
          CASE WHEN v.inicio < v_hoje THEN 'O titular voltou em ' || to_char(v_hoje, 'DD/MM/YYYY') ELSE 'Não entrou em vigor' END, auth.uid(), public.contatos_meu_nome());
  RETURN jsonb_build_object('sucesso', true);
END;
$$;

-- ── Erros reportados ────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.contatos_reportar(p_vara int, p_vaga text, p_oque text[], p_texto text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  v_oque text[];
  v_texto text := public.contatos_linha(p_texto);
BEGIN
  IF public.contatos_papel() IS NULL THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Este aplicativo é de uso do TJSP Atende.'); END IF;
  IF p_vara IS NULL OR p_vara NOT BETWEEN 1 AND 45 OR p_vaga NOT IN ('I', 'II') THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Escolha a Vara e a vaga.'); END IF;
  SELECT array_agg(x.t ORDER BY x.o) INTO v_oque
  FROM unnest(ARRAY['E-mail', 'Sala', 'Dias presenciais', 'Magistrado(a)', 'Outro']) WITH ORDINALITY x(t, o) WHERE x.t = ANY (p_oque);
  IF v_oque IS NULL THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Marque o que está incorreto.'); END IF;
  IF char_length(v_texto) NOT BETWEEN 5 AND 400 THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Explique em 5 a 400 letras.'); END IF;
  INSERT INTO public.contatos_reportes (vara, vaga, oque, texto, criado_por, criado_por_nome)
  VALUES (p_vara, p_vaga, v_oque, v_texto, auth.uid(), public.contatos_meu_nome());
  RETURN jsonb_build_object('sucesso', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.contatos_fechar_reporte(p_id bigint, p_situacao text, p_resposta text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE v_resposta text := public.contatos_linha(p_resposta);
BEGIN
  IF NOT public.contatos_edito() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Seu perfil não analisa reportes.'); END IF;
  IF p_situacao IS NULL OR p_situacao NOT IN ('corrigido', 'dispensado') OR char_length(v_resposta) NOT BETWEEN 3 AND 200 THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Escreva a explicação (até 200 letras).');
  END IF;
  UPDATE public.contatos_reportes SET situacao = p_situacao, resposta = v_resposta, analisado_em = now(), analisado_por = auth.uid(), analisado_por_nome = public.contatos_meu_nome()
  WHERE id = p_id AND situacao = 'aberto';
  IF NOT FOUND THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Este reporte já foi analisado.'); END IF;
  RETURN jsonb_build_object('sucesso', true);
END;
$$;

-- ── Configurações e Designações (só o Gestor) ───────────────────────────────

-- p_aviso e p_fontes nulos: volta ao texto original do aplicativo.
CREATE OR REPLACE FUNCTION public.contatos_salvar_textos(p_aviso text, p_fontes text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
BEGIN
  IF public.contatos_papel() IS DISTINCT FROM 'gestor' THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'As Configurações são só do Gestor.'); END IF;
  IF p_aviso IS NULL AND p_fontes IS NULL THEN DELETE FROM public.contatos_textos WHERE id = 1; RETURN jsonb_build_object('sucesso', true); END IF;
  IF char_length(COALESCE(p_aviso, '')) > 1000 OR char_length(COALESCE(p_fontes, '')) > 1000 THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Cada texto pode ter até 1.000 letras.'); END IF;
  INSERT INTO public.contatos_textos (id, aviso, fontes, atualizado_por) VALUES (1, public.contatos_linha(p_aviso), public.contatos_linha(p_fontes), auth.uid())
  ON CONFLICT (id) DO UPDATE SET aviso = EXCLUDED.aviso, fontes = EXCLUDED.fontes, atualizado_em = now(), atualizado_por = EXCLUDED.atualizado_por;
  RETURN jsonb_build_object('sucesso', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.contatos_pode_ser_curador(p_usuario_id uuid, p_sem_perfil boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users u LEFT JOIN public.prioridades_usuarios_perfil p ON p.usuario_id = u.id AND p.ativo
    WHERE u.id = p_usuario_id AND u.ativo IS DISTINCT FROM false AND NOT public.contatos_eh_de_upj(u.id)
      AND p.perfil::text IS DISTINCT FROM 'gestor' AND (p_sem_perfil OR p.perfil IS NOT NULL))
$$;

CREATE OR REPLACE FUNCTION public.contatos_buscar_pessoas(p_termo text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE v_termo text := replace(replace(replace(btrim(COALESCE(p_termo, '')), '\', '\\'), '%', '\%'), '_', '\_');
BEGIN
  IF public.contatos_papel() IS DISTINCT FROM 'gestor' THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('usuario_id', x.id, 'nome', x.nome, 'email', x.email) ORDER BY x.nome)
    FROM (SELECT u.id, u.nome, u.email FROM public.users u
          WHERE public.contatos_pode_ser_curador(u.id, char_length(v_termo) >= 3)
            AND NOT EXISTS (SELECT 1 FROM public.contatos_curadores c WHERE c.usuario_id = u.id AND c.ativa)
            AND (v_termo = '' OR u.nome ILIKE '%' || v_termo || '%' OR u.email ILIKE '%' || v_termo || '%')
          ORDER BY u.nome LIMIT 25) x), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.contatos_curadores_listar() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
BEGIN
  IF public.contatos_papel() IS DISTINCT FROM 'gestor' THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('usuario_id', u.id, 'nome', u.nome, 'email', u.email, 'desde', (c.designado_em AT TIME ZONE 'America/Sao_Paulo')::date) ORDER BY u.nome)
    FROM public.contatos_curadores c JOIN public.users u ON u.id = c.usuario_id
    WHERE c.ativa AND public.contatos_pode_ser_curador(u.id, true)), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.contatos_designar(p_usuario_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
BEGIN
  IF public.contatos_papel() IS DISTINCT FROM 'gestor' THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Só o Gestor designa Curadores.'); END IF;
  IF NOT public.contatos_pode_ser_curador(p_usuario_id, true) THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Esta pessoa não pode ser Curadora.'); END IF;
  INSERT INTO public.contatos_curadores (usuario_id, designado_por) VALUES (p_usuario_id, auth.uid())
  ON CONFLICT (usuario_id) DO UPDATE SET ativa = true, designado_por = EXCLUDED.designado_por,
    designado_em = CASE WHEN public.contatos_curadores.ativa THEN public.contatos_curadores.designado_em ELSE now() END;
  INSERT INTO public.permissoes_grants (objeto_codigo, target_type, target_id) VALUES ('home.card.contatos_magistrados', 'usuario', p_usuario_id::text)
  ON CONFLICT (objeto_codigo, target_type, target_id) DO NOTHING;
  RETURN jsonb_build_object('sucesso', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.contatos_encerrar_designacao(p_usuario_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
BEGIN
  IF public.contatos_papel() = 'gestor' THEN
    UPDATE public.contatos_curadores SET ativa = false WHERE usuario_id = p_usuario_id AND ativa;
    IF FOUND THEN RETURN jsonb_build_object('sucesso', true); END IF;
  END IF;
  RETURN jsonb_build_object('sucesso', false, 'erro', 'Designação não encontrada.');
END;
$$;

-- ── Log de Acessos (só o Gestor consulta) ───────────────────────────────────

-- No máximo um registro por pessoa a cada 30 minutos. Guarda 12 meses.
CREATE OR REPLACE FUNCTION public.contatos_registrar_acesso() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE v_papel text := public.contatos_papel();
BEGIN
  IF v_papel IS NULL OR EXISTS (SELECT 1 FROM public.contatos_log_acessos l
     WHERE l.usuario_id = auth.uid() AND l.criado_em > now() - interval '30 minutes') THEN RETURN; END IF;
  INSERT INTO public.contatos_log_acessos (usuario_id, papel) VALUES (auth.uid(), v_papel);
  DELETE FROM public.contatos_log_acessos WHERE criado_em < now() - interval '12 months';
END;
$$;

CREATE OR REPLACE FUNCTION public.contatos_log_acessos_listar() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
BEGIN
  IF public.contatos_papel() IS DISTINCT FROM 'gestor' THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'O Log de Acessos é só do Gestor.'); END IF;
  RETURN jsonb_build_object('sucesso', true, 'acessos', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'email', x.email, 'papel', x.papel, 'criado_em', x.criado_em) ORDER BY x.criado_em DESC)
    FROM (SELECT l.id, u.nome, u.email, l.papel, l.criado_em FROM public.contatos_log_acessos l JOIN public.users u ON u.id = l.usuario_id
          ORDER BY l.criado_em DESC LIMIT 200) x), '[]'::jsonb));
END;
$$;

-- ── Permissões ──────────────────────────────────────────────────────────────

DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'contatos\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
  -- Só estas são chamadas pelo aplicativo; as demais são de apoio.
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN (
      'contatos_dados', 'contatos_historico_listar', 'contatos_atualizar', 'contatos_cancelar_alteracao', 'contatos_substituir', 'contatos_encerrar_substituicao',
      'contatos_reportar', 'contatos_fechar_reporte', 'contatos_salvar_textos', 'contatos_buscar_pessoas', 'contatos_curadores_listar', 'contatos_designar',
      'contatos_encerrar_designacao', 'contatos_registrar_acesso', 'contatos_log_acessos_listar') LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $$;

INSERT INTO public.permissoes_objetos (codigo, nome, descricao, categoria, origem)
VALUES ('home.card.contatos_magistrados', 'Home — Contatos de Magistrados', 'Card do aplicativo Contatos de Magistrados na Home.', 'home', 'src/pages/Home.tsx')
ON CONFLICT (codigo) DO NOTHING;

COMMIT;
