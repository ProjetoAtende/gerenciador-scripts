-- Pacote C (pedido do Celso em 06/12/2026): listas e contadores da v2 calculados no servidor.
--
-- Antes, o painel contava todas as anotações no navegador (limite de 1.000 linhas
-- do PostgREST) e as listas mostravam só as 200 mais recentes. Por isso os
-- números do painel e das listas divergiam.
--
-- Agora uma regra só (prioridades_v2_na_lista) decide o que entra em cada lista,
-- e tanto os contadores quanto as listas usam essa regra. As funções são
-- SECURITY INVOKER e leem só prioridades_v2_visiveis(), que devolve exatamente o
-- que a RLS (prioridades_pode_ver) deixaria a pessoa ver.
--
-- Somente acréscimos: nada da v1 é alterado.

-- ── Regra das listas (espelho de anotacaoNaLista em prioridadesListas.ts) ──
CREATE OR REPLACE FUNCTION public.prioridades_v2_na_lista(
  p_chave text,
  p_perfil text,
  p_somente_vinculadas boolean,
  p_usuario uuid,
  p_status public.prioridades_status,
  p_reiterada boolean,
  p_urgente boolean,
  p_criador_id uuid,
  p_conferente_vinculado_id uuid,
  p_conferido_por_id uuid
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
-- Sem "SET search_path" de propósito: assim o Postgres embute a regra na consulta
-- (não usa tabelas nem funções do schema public, só comparações).
AS $$
  SELECT coalesce(
    -- Atendente: só as que ele mesmo criou.
    (p_perfil IS DISTINCT FROM 'atendente' OR p_usuario IS NULL OR p_criador_id IS NOT DISTINCT FROM p_usuario)
    -- Conferente (e Gestor com "somente vinculadas"): Ag. Conferência e Retornadas só as vinculadas a ele.
    AND (
      NOT (
        p_chave IN ('ag-conferencia', 'retornadas')
        AND (p_perfil IS NOT DISTINCT FROM 'conferente'
             OR (p_perfil IS NOT DISTINCT FROM 'gestor' AND coalesce(p_somente_vinculadas, false)))
      )
      OR (p_usuario IS NOT NULL AND (p_conferente_vinculado_id = p_usuario OR p_conferido_por_id = p_usuario))
    )
    AND CASE p_chave
      WHEN 'historico' THEN true
      WHEN 'ag-conferencia' THEN p_status = 'gestor-conferencia'
      WHEN 'devolvidas' THEN p_status = 'gestor-devolvida'
      WHEN 'aprovadas' THEN p_status IN ('upj-pendente', 'upj-analisada', 'upj-devolvida', 'upj-resolvida', 'upj-rejeitada')
      WHEN 'reprovadas' THEN p_status = 'gestor-rejeitada'
      WHEN 'retornadas' THEN p_status = 'upj-devolvida'
      WHEN 'novas' THEN p_status = 'upj-pendente'
      WHEN 'em-analise' THEN p_status = 'upj-analisada'
      WHEN 'resolvidas' THEN p_status = 'upj-resolvida'
      WHEN 'rejeitadas' THEN p_status = 'upj-rejeitada'
      WHEN 'reiteradas' THEN
        coalesce(p_reiterada, false)
        AND CASE WHEN p_perfil IN ('coordenador', 'analista')
                 THEN p_status IN ('upj-pendente', 'upj-analisada', 'upj-devolvida')
                 ELSE p_status IN ('gestor-conferencia', 'gestor-devolvida', 'upj-devolvida', 'upj-pendente', 'upj-analisada')
            END
      WHEN 'urgentissimas' THEN
        coalesce(p_urgente, false)
        AND CASE WHEN p_perfil IN ('coordenador', 'analista')
                 THEN p_status IN ('upj-pendente', 'upj-analisada', 'upj-devolvida')
                 ELSE p_status IN ('gestor-conferencia', 'gestor-devolvida', 'upj-devolvida', 'upj-pendente', 'upj-analisada')
            END
      ELSE false
    END,
    false);
$$;

-- ── Texto sem acento e em minúsculas, para a busca ──
CREATE OR REPLACE FUNCTION public.prioridades_v2_normalizar(p_texto text)
RETURNS text
LANGUAGE sql
IMMUTABLE
-- Sem "SET search_path", para ser embutida na consulta (só usa lower e translate).
AS $$
  SELECT lower(translate(
    coalesce(p_texto, ''),
    'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
    'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN'
  ));
$$;

-- ── Anotações que o usuário logado pode ver ──
-- Mesmo resultado de "SELECT * FROM prioridades_anotacoes" com a RLS
-- (prioridades_pode_ver), mas calculado de uma vez: a RLS consulta perfil,
-- designações e permissões de novo para CADA anotação (cerca de 0,5 ms cada),
-- o que deixaria o painel lento com milhares de anotações. Aqui o contexto do
-- usuário é lido uma vez só e o filtro roda sobre a tabela inteira.
--
-- ATENÇÃO: espelha prioridades_pode_ver passo a passo, na mesma ordem. Se a
-- regra de visibilidade mudar lá, mude aqui também. O teste
-- scripts/prioridades-v2/teste-pacote-c.sql compara as duas para cada perfil.
CREATE OR REPLACE FUNCTION public.prioridades_v2_visiveis()
RETURNS SETOF public.prioridades_anotacoes
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil public.prioridades_perfil_tipo;
  v_upj uuid;
  v_cats_perfil text[];
  v_tem_designacao_atende boolean;
  v_eh_upj boolean;
  v_eh_coord boolean;
  v_restricao_categoria boolean;
  v_upj_usuario uuid;
  v_cats text[];
  v_desig_todas boolean;
  v_desig_upjs uuid[];
  v_desig_gestor boolean;
  v_admin boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT p.perfil, p.upj_id, p.categorias_habilitadas INTO v_perfil, v_upj, v_cats_perfil
  FROM public.prioridades_usuarios_perfil p
  WHERE p.usuario_id = v_uid AND p.ativo;

  v_tem_designacao_atende := EXISTS (
    SELECT 1 FROM public.prioridades_designacoes d
    WHERE d.usuario_id = v_uid AND d.ativa
      AND d.inicio_em <= CURRENT_DATE AND (d.fim_em IS NULL OR d.fim_em >= CURRENT_DATE)
      AND d.perfil IN ('gestor', 'conferente')
  );

  -- Passo 1: Atendente sem designação vê só as que criou.
  IF v_perfil = 'atendente' AND NOT v_tem_designacao_atende THEN
    RETURN QUERY SELECT a.* FROM public.prioridades_anotacoes a WHERE a.criador_id = v_uid;
    RETURN;
  END IF;

  v_eh_upj := coalesce(v_perfil IN ('coordenador', 'analista'), false)
    OR public.prioridades_designacao_ativa(ARRAY['coordenador', 'analista']::public.prioridades_perfil_tipo[]);
  v_eh_coord := public.prioridades_usuario_eh_coordenador(v_uid);
  v_restricao_categoria := v_eh_upj AND NOT v_eh_coord
    AND (coalesce(v_perfil = 'analista', false)
         OR public.prioridades_designacao_ativa(ARRAY['analista']::public.prioridades_perfil_tipo[]));
  -- Mesmas categorias de prioridades_analista_ve_categoria.
  v_cats := coalesce(v_cats_perfil, public.prioridades_categorias_validas());

  v_upj_usuario := v_upj;
  IF v_eh_upj AND v_upj_usuario IS NULL THEN
    SELECT d.upj_id INTO v_upj_usuario
    FROM public.prioridades_designacoes d
    WHERE d.usuario_id = v_uid AND d.ativa
      AND d.perfil IN ('coordenador', 'analista')
      AND d.inicio_em <= CURRENT_DATE AND (d.fim_em IS NULL OR d.fim_em >= CURRENT_DATE)
      AND d.upj_id IS NOT NULL
    ORDER BY d.inicio_em DESC
    LIMIT 1;
  END IF;

  SELECT coalesce(bool_or(d.upj_id IS NULL), false), array_agg(d.upj_id) FILTER (WHERE d.upj_id IS NOT NULL)
    INTO v_desig_todas, v_desig_upjs
  FROM public.prioridades_designacoes d
  WHERE d.usuario_id = v_uid AND d.ativa
    AND d.inicio_em <= CURRENT_DATE AND (d.fim_em IS NULL OR d.fim_em >= CURRENT_DATE)
    AND d.perfil IN ('gestor', 'conferente');

  v_desig_gestor := public.prioridades_designacao_ativa(ARRAY['gestor']::public.prioridades_perfil_tipo[]);
  v_admin := EXISTS (SELECT 1 FROM public.users WHERE id = v_uid AND role::text = 'admin');

  RETURN QUERY
  SELECT a.*
  FROM public.prioridades_anotacoes a
  WHERE CASE
    -- Passo 2: criou, está vinculada ou conferiu.
    WHEN a.criador_id = v_uid OR a.conferente_vinculado_id = v_uid OR a.conferido_por_id = v_uid THEN true
    -- Passo 3: vinculada ao analista ou analisada por ele (decide aqui, mesmo que seja falso).
    WHEN a.analista_vinculado_id = v_uid OR a.analisado_por_id = v_uid THEN
      v_upj_usuario IS NOT NULL AND a.upj_id = v_upj_usuario
      AND (NOT v_restricao_categoria OR (coalesce(a.categoria, '') <> '' AND a.categoria = ANY (v_cats)))
    -- Passo 4: Gestor vê tudo.
    WHEN v_perfil = 'gestor' THEN true
    -- Passo 5: UPJ vê a própria unidade (com a restrição de categoria do Analista).
    WHEN v_eh_upj THEN
      v_upj_usuario IS NOT NULL AND a.upj_id = v_upj_usuario
      AND (NOT v_restricao_categoria OR (coalesce(a.categoria, '') <> '' AND a.categoria = ANY (v_cats)))
    -- Passo 6: designação de Gestor/Conferente (todas as UPJs ou a da anotação).
    WHEN v_desig_todas OR a.upj_id = ANY (v_desig_upjs) THEN true
    -- Passo 7: designação de Gestor de outra UPJ vê o que aguarda conferência.
    WHEN v_desig_gestor THEN a.status = 'gestor-conferencia'
    -- Passo 8: administrador.
    WHEN v_admin THEN true
    ELSE false
  END;
END;
$$;

-- ── Contadores do painel lateral ──
-- Uma linha por lista, sempre (lista vazia vem com zero).
CREATE OR REPLACE FUNCTION public.prioridades_v2_contadores(
  p_perfil text,
  p_somente_vinculadas boolean DEFAULT false
)
RETURNS TABLE (chave text, total integer, reiteradas integer, urgentissimas integer)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH visiveis AS MATERIALIZED (
    SELECT a.id, a.status, a.reiterada, (a.urgentissimo OR a.urgentissimo_auto) AS urgente,
           a.criador_id, a.conferente_vinculado_id, a.conferido_por_id
    FROM public.prioridades_v2_visiveis() a
  ),
  listas(chave) AS (
    VALUES ('ag-conferencia'), ('devolvidas'), ('aprovadas'), ('reprovadas'), ('urgentissimas'),
           ('reiteradas'), ('retornadas'), ('novas'), ('em-analise'), ('resolvidas'), ('rejeitadas')
  )
  SELECT l.chave,
         count(v.id)::integer,
         count(v.id) FILTER (WHERE v.reiterada)::integer,
         count(v.id) FILTER (WHERE v.urgente)::integer
  FROM listas l
  LEFT JOIN visiveis v
    ON public.prioridades_v2_na_lista(l.chave, p_perfil, p_somente_vinculadas, auth.uid(),
                                      v.status, v.reiterada, v.urgente,
                                      v.criador_id, v.conferente_vinculado_id, v.conferido_por_id)
  GROUP BY l.chave;
$$;

-- ── Uma página de uma lista (ou do Histórico Geral) ──
-- p_rotulos traz do navegador os textos exibidos nos cartões, para a busca
-- encontrar o que a pessoa vê na tela ("UPJ IX", "MLE", "Em Análise"...):
--   {"upj": {"<uuid>": "UPJ IX 11.ª a 15.ª Varas Cíveis"}, "tipo": {...}, "categoria": {...}, "status": {...}}
-- Retorna {"total": n, "itens": [anotações]}; "total" já considera busca e categoria.
CREATE OR REPLACE FUNCTION public.prioridades_v2_listar(
  p_chave text,
  p_perfil text,
  p_somente_vinculadas boolean DEFAULT false,
  p_busca text DEFAULT NULL,
  p_categoria text DEFAULT NULL,
  p_somente_minhas boolean DEFAULT false,
  p_rotulos jsonb DEFAULT '{}'::jsonb,
  p_limite integer DEFAULT 100,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH parametros AS (
    SELECT
      auth.uid() AS uid,
      nullif(trim(public.prioridades_v2_normalizar(p_busca)), '') AS termo,
      regexp_replace(coalesce(p_busca, ''), '\D', '', 'g') AS digitos,
      coalesce(p_rotulos, '{}'::jsonb) AS rot,
      greatest(1, least(coalesce(p_limite, 100), 1000)) AS limite,
      greatest(0, coalesce(p_offset, 0)) AS deslocamento
  ),
  base AS MATERIALIZED (
    SELECT a.*
    FROM public.prioridades_v2_visiveis() a, parametros p
    WHERE public.prioridades_v2_na_lista(p_chave, p_perfil, p_somente_vinculadas, p.uid,
                                         a.status, a.reiterada, (a.urgentissimo OR a.urgentissimo_auto),
                                         a.criador_id, a.conferente_vinculado_id, a.conferido_por_id)
      AND (coalesce(p_categoria, '') = '' OR a.categoria = p_categoria)
      AND (NOT coalesce(p_somente_minhas, false) OR a.criador_id = p.uid)
  ),
  filtrada AS (
    SELECT b.*
    FROM base b, parametros p
    WHERE p.termo IS NULL
       OR (length(p.digitos) >= 4 AND b.processo LIKE '%' || p.digitos || '%')
       OR NOT EXISTS (
         SELECT 1
         FROM unnest(regexp_split_to_array(p.termo, '\s+')) AS w(palavra)
         WHERE position(w.palavra IN public.prioridades_v2_normalizar(concat_ws(' ',
           b.processo,
           CASE WHEN b.processo ~ '^\d{20}$'
                THEN substr(b.processo, 1, 7) || '-' || substr(b.processo, 8, 2) || '.' || substr(b.processo, 10, 4)
                     || '.' || substr(b.processo, 14, 1) || '.' || substr(b.processo, 15, 2) || '.' || substr(b.processo, 17, 4)
           END,
           b.id::text,
           b.descricao_prioridade,
           b.descricao_resumida,
           coalesce(p.rot -> 'tipo' ->> b.tipo_prioridade, b.tipo_prioridade),
           b.descricao_tipo_outros,
           b.evento_folha,
           p.rot -> 'categoria' ->> b.categoria,
           p.rot -> 'upj' ->> b.upj_id::text,
           CASE WHEN b.vara IS NOT NULL THEN b.vara || 'ª vara ' || b.vara || '.ª vara ' || b.vara || ' vara' END,
           b.criador_nome,
           b.nome_solicitante,
           p.rot -> 'status' ->> b.status::text
         ))) = 0
       )
  ),
  pagina AS (
    SELECT f.*,
           CASE WHEN p_chave = 'historico' THEN 0
                WHEN f.urgentissimo OR f.urgentissimo_auto THEN 0
                WHEN f.reiterada THEN 1
                ELSE 2 END AS _peso
    FROM filtrada f
    ORDER BY _peso, f.data_anotacao DESC, f.id DESC
    LIMIT (SELECT limite FROM parametros)
    OFFSET (SELECT deslocamento FROM parametros)
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM filtrada),
    'itens', coalesce(
      (SELECT jsonb_agg(to_jsonb(pg) - '_peso' ORDER BY pg._peso, pg.data_anotacao DESC, pg.id DESC) FROM pagina pg),
      '[]'::jsonb
    )
  );
$$;

REVOKE ALL ON FUNCTION public.prioridades_v2_na_lista(text, text, boolean, uuid, public.prioridades_status, boolean, boolean, uuid, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prioridades_v2_normalizar(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prioridades_v2_visiveis() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prioridades_v2_contadores(text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prioridades_v2_listar(text, text, boolean, text, text, boolean, jsonb, integer, integer) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.prioridades_v2_na_lista(text, text, boolean, uuid, public.prioridades_status, boolean, boolean, uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_normalizar(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_visiveis() TO authenticated;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_contadores(text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_listar(text, text, boolean, text, text, boolean, jsonb, integer, integer) TO authenticated;
