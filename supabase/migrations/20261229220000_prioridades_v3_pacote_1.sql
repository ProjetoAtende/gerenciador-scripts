-- ════════════════════════════════════════════════════════════════════════════
-- Prioridades e Urgências v3.0 — Pacote 1 (correções e regras rápidas)
-- ════════════════════════════════════════════════════════════════════════════
-- Pedidos do Celso em 29/12/2026 (numeração do pedido dele):
--
--   1.1.1  Vara obrigatória ao criar e ao aprovar            → prioridades_v2_criar_anotacao
--                                                            → prioridades_v2_conferir
--   1.1.2  Categorias "E-mail" e "Físicos"; Analistas já cadastrados começam sem elas
--   1.1.5  Ninguém confere a própria anotação                → prioridades_proximo_da_fila
--                                                            → prioridades_v2_conferir
--   1.1.6  Regra especial para "Todos os tipos"              → prioridades_v2_regra_salvar
--   1.1.7  Gestor exclui anotação ainda "Nova"               → prioridades_v2_excluir_nova
--          (some para a UPJ e não conta como reprovação do Atendente nas estatísticas)
--          A UPJ deixa de ver as em conferência, devolvidas e reprovadas
--   1.1.9  Nome novo do tipo "erro-material" e tipo novo "Tutela de Urgência"
--
-- O que a v1 também enxerga: categorias, tipos e o rodízio da conferência (a função é a
-- mesma). A v1 continua aceitando anotação sem Vara.
--
-- As funções grandes recebem trocas pontuais sobre a definição que está no banco
-- (mesmo método de 20261128100000). Se um trecho não for encontrado, a migration para
-- e nada é gravado. Idempotente: pode rodar de novo sem efeito.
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

-- ─────────────────────────────────────────────────────────────────────────
-- 1.1.2 — Categorias "E-mail" e "Físicos"
-- ─────────────────────────────────────────────────────────────────────────
-- Antes de ampliar a lista: quem estava com "todas" (nulo) passa a ter as oito de hoje
-- gravadas. Sem isso, veria as duas novas sem ninguém ter habilitado.
-- Inclui quem é Analista por designação, com outro perfil de base.

UPDATE public.prioridades_usuarios_perfil p
SET categorias_habilitadas = ARRAY['mle', 'sisbajud', 'pesquisas', 'cadastro',
                                   'expedicao', 'movimentacao', 'publicacao', 'audiencias']::text[],
    atualizado_em = now()
WHERE p.categorias_habilitadas IS NULL
  AND NOT ('email' = ANY (public.prioridades_categorias_validas()))
  AND (p.perfil = 'analista'
       OR EXISTS (SELECT 1 FROM public.prioridades_designacoes d
                  WHERE d.usuario_id = p.usuario_id AND d.perfil = 'analista'));

ALTER TABLE public.prioridades_anotacoes DROP CONSTRAINT IF EXISTS prioridades_anotacoes_categoria_chk;
ALTER TABLE public.prioridades_anotacoes ADD CONSTRAINT prioridades_anotacoes_categoria_chk
  CHECK (categoria IS NULL OR categoria IN (
    'mle', 'sisbajud', 'pesquisas', 'expedicao', 'movimentacao',
    'publicacao', 'cadastro', 'email', 'fisicos', 'audiencias'));

CREATE OR REPLACE FUNCTION public.prioridades_categorias_validas()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT ARRAY[
    'mle', 'sisbajud', 'pesquisas', 'expedicao', 'movimentacao',
    'publicacao', 'cadastro', 'email', 'fisicos', 'audiencias'
  ]::text[];
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- 1.1.9.1 e 1.1.9.2 — Tipos
-- ─────────────────────────────────────────────────────────────────────────

ALTER TABLE public.prioridades_anotacoes DROP CONSTRAINT IF EXISTS prioridades_anotacoes_tipo_prioridade_check;
ALTER TABLE public.prioridades_anotacoes ADD CONSTRAINT prioridades_anotacoes_tipo_prioridade_check
  CHECK (tipo_prioridade IN ('urgencia-determinada', 'prazo-excedido', 'fora-localizador',
                             'erro-material', 'tutela-urgencia', 'medico-saude', 'prioridade-doenca',
                             'prioridade-pcd', 'prioridade-idoso', 'prioridade-perito', 'outros'));

UPDATE public.prioridades_tipos_prioridade
SET label = 'Possível Erro Material ou Falha Sistêmica/Operacional',
    aviso = 'Apenas para peças expedidas ou providências adotadas pelo Cartório. Para alegados erros materiais ou falhas sistêmicas/operacionais em decisões/sentenças, orientar o(a) Advogado(a) a peticionar e agendar com o(a) Magistrado(a).',
    atualizado_em = now()
WHERE codigo = 'erro-material';

-- Logo depois de "erro-material": abre espaço na ordem, só na primeira vez.
UPDATE public.prioridades_tipos_prioridade
SET ordem = ordem + 1, atualizado_em = now()
WHERE ordem > (SELECT ordem FROM public.prioridades_tipos_prioridade WHERE codigo = 'erro-material')
  AND NOT EXISTS (SELECT 1 FROM public.prioridades_tipos_prioridade WHERE codigo = 'tutela-urgencia');

INSERT INTO public.prioridades_tipos_prioridade (codigo, label, ordem, aviso)
SELECT 'tutela-urgencia', 'Tutela de Urgência', e.ordem + 1, NULL
FROM public.prioridades_tipos_prioridade e
WHERE e.codigo = 'erro-material'
ON CONFLICT (codigo) DO NOTHING;

-- ─────────────────────────────────────────────────────────────────────────
-- 1.1.1 — Vara obrigatória
-- ─────────────────────────────────────────────────────────────────────────
-- Na criação, depois da competência: quem está fora dela continua recebendo aquele aviso.

SELECT pg_temp.trocar('public.prioridades_v2_criar_anotacao(jsonb)',
$de$  SELECT u.nome INTO v_nome FROM public.users u WHERE u.id = auth.uid();$de$,
$para$  -- Vara obrigatória (v3, 29/12/2026).
  IF v_vara IS NULL THEN
    RETURN jsonb_build_object('sucesso', false,
      'erro', 'Informe a Vara do processo.',
      'campos_pendentes', to_jsonb(ARRAY['Vara']));
  END IF;

  SELECT u.nome INTO v_nome FROM public.users u WHERE u.id = auth.uid();$para$, 1);

-- Na conferência: para aprovar e também na devolução com correção automática, que
-- segue sozinha para a UPJ quando o prazo vence.
SELECT pg_temp.trocar('public.prioridades_v2_conferir(bigint,text,text,boolean,boolean,text,jsonb)',
$de$  IF p_decisao IN ('devolver', 'rejeitar') AND COALESCE(trim(p_justificativa), '') = '' THEN$de$,
$para$  -- Vara obrigatória (v3, 29/12/2026).
  IF v_vara IS NULL AND (p_decisao = 'aprovar'
                         OR (p_decisao = 'devolver' AND COALESCE(p_correcao_automatica, false))) THEN
    RETURN jsonb_build_object('sucesso', false,
      'erro', 'Informe a Vara do processo: sem ela, a anotação não pode seguir para a UPJ.');
  END IF;

  IF p_decisao IN ('devolver', 'rejeitar') AND COALESCE(trim(p_justificativa), '') = '' THEN$para$, 1);

-- ─────────────────────────────────────────────────────────────────────────
-- 1.1.5 — Ninguém confere a própria anotação
-- ─────────────────────────────────────────────────────────────────────────
-- Rodízio: quem chama é sempre quem está criando a anotação, então basta pular o usuário
-- da sessão. Ele continua contando para a posição da fila, e o rodízio não recomeça.

SELECT pg_temp.trocar('public.prioridades_proximo_da_fila(text,uuid,text)',
$de$  WHERE f.pos > u.pos
  ORDER BY f.pos$de$,
$para$  WHERE f.pos > u.pos
    AND f.uid IS DISTINCT FROM auth.uid() -- 1.1.5: não confere a própria anotação
  ORDER BY f.pos$para$, 1);

SELECT pg_temp.trocar('public.prioridades_proximo_da_fila(text,uuid,text)',
$de$    ) f
    ORDER BY f.pos$de$,
$para$    ) f
    WHERE f.uid IS DISTINCT FROM auth.uid() -- 1.1.5
    ORDER BY f.pos$para$, 1);

SELECT pg_temp.trocar('public.prioridades_v2_conferir(bigint,text,text,boolean,boolean,text,jsonb)',
$de$  IF v_perfil IS DISTINCT FROM 'gestor'
     AND NOT public.prioridades_designacao_ativa(ARRAY['gestor']$de$,
$para$  -- 1.1.5: quem criou não confere (o Gestor de perfil nem passa por aqui ao criar).
  IF v_perfil IS DISTINCT FROM 'gestor' AND v_row.criador_id = auth.uid() THEN
    RETURN jsonb_build_object('sucesso', false,
      'erro', 'Você criou esta anotação: a conferência cabe a outra pessoa.');
  END IF;

  IF v_perfil IS DISTINCT FROM 'gestor'
     AND NOT public.prioridades_designacao_ativa(ARRAY['gestor']$para$, 1);

-- As que hoje aguardam conferência vinculadas a quem as criou passam para o próximo da
-- fila. O rodízio olha o usuário da sessão, por isso ela é "vestida" só durante o laço.
DO $$
DECLARE
  v_a record;
  v_prox record;
  v_claims text := current_setting('request.jwt.claims', true);
BEGIN
  FOR v_a IN
    SELECT a.id, a.criador_id
    FROM public.prioridades_anotacoes a
    JOIN public.prioridades_usuarios_perfil p ON p.usuario_id = a.criador_id
    WHERE a.status IN ('gestor-conferencia', 'gestor-devolvida')
      AND a.conferente_vinculado_id = a.criador_id
      AND p.perfil <> 'gestor'
    ORDER BY a.id
  LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_a.criador_id)::text, true);
    SELECT * INTO v_prox FROM public.prioridades_proximo_da_fila('atende', NULL);
    -- Sem mais ninguém na fila, fica sem vínculo: os Gestores a veem em Ag. Conferência.
    UPDATE public.prioridades_anotacoes
    SET conferente_vinculado_id = v_prox.usuario_id,
        conferente_vinculado_nome = v_prox.usuario_nome
    WHERE id = v_a.id;
  END LOOP;
  PERFORM set_config('request.jwt.claims', COALESCE(v_claims, ''), true);
END $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 1.1.6 — Regra especial para "Todos os tipos" (tipo nulo = todos)
-- ─────────────────────────────────────────────────────────────────────────

ALTER TABLE public.prioridades_regras_especiais_v2 ALTER COLUMN tipo_prioridade DROP NOT NULL;

DROP INDEX IF EXISTS public.prioridades_regras_especiais_v2_unica;
CREATE UNIQUE INDEX prioridades_regras_especiais_v2_unica
  ON public.prioridades_regras_especiais_v2 (upj_id, COALESCE(tipo_prioridade, '*'), COALESCE(categoria, '*'));

COMMENT ON TABLE public.prioridades_regras_especiais_v2 IS
  'v2: regra especial por UPJ, tipo de prioridade (nulo = todos) e categoria (nula = todas). Exibida ao Atendente na Nova Anotação.';

CREATE OR REPLACE FUNCTION public.prioridades_v2_regra_salvar(
  p_upj_id uuid,
  p_tipo text,
  p_categoria text,
  p_texto text
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  -- Nulo ou vazio = "Todos os tipos" / "Todas as categorias".
  v_tipo text := NULLIF(btrim(COALESCE(p_tipo, '')), '');
  v_categoria text := NULLIF(btrim(COALESCE(p_categoria, '')), '');
BEGIN
  IF NOT public.prioridades_sou_gestor_base() THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Apenas o Gestor cadastra regras especiais.');
  END IF;
  IF p_upj_id IS NULL THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Informe a UPJ.');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.prioridades_upjs WHERE id = p_upj_id AND ativa) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'UPJ inexistente ou inativa.');
  END IF;
  IF v_tipo IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.prioridades_tipos_prioridade WHERE codigo = v_tipo) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Tipo de prioridade inexistente.');
  END IF;
  IF v_categoria IS NOT NULL AND NOT (v_categoria = ANY (public.prioridades_categorias_validas())) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Categoria inválida.');
  END IF;

  IF COALESCE(trim(p_texto), '') = '' THEN
    DELETE FROM public.prioridades_regras_especiais_v2
    WHERE upj_id = p_upj_id
      AND tipo_prioridade IS NOT DISTINCT FROM v_tipo
      AND categoria IS NOT DISTINCT FROM v_categoria;
    RETURN jsonb_build_object('sucesso', true, 'removida', true);
  END IF;

  UPDATE public.prioridades_regras_especiais_v2
  SET texto = trim(p_texto), atualizado_por = auth.uid(), atualizado_em = now()
  WHERE upj_id = p_upj_id
    AND tipo_prioridade IS NOT DISTINCT FROM v_tipo
    AND categoria IS NOT DISTINCT FROM v_categoria;

  IF NOT FOUND THEN
    INSERT INTO public.prioridades_regras_especiais_v2 (upj_id, tipo_prioridade, categoria, texto, atualizado_por)
    VALUES (p_upj_id, v_tipo, v_categoria, trim(p_texto), auth.uid());
  END IF;

  RETURN jsonb_build_object('sucesso', true);
END;
$$;

REVOKE ALL ON FUNCTION public.prioridades_v2_regra_salvar(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_regra_salvar(uuid, text, text, text) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- 1.1.7 — Gestor exclui anotação ainda "Nova"
-- ─────────────────────────────────────────────────────────────────────────
-- "Excluir" = passar a Reprovada, com justificativa automática; o registro permanece.
-- A coluna separa a exclusão das reprovações da conferência.

ALTER TABLE public.prioridades_anotacoes ADD COLUMN IF NOT EXISTS excluida_em timestamptz;
COMMENT ON COLUMN public.prioridades_anotacoes.excluida_em IS
  'v3 (1.1.7): quando o Gestor excluiu a anotação ainda Nova. Nulo = não foi excluída.';

CREATE OR REPLACE FUNCTION public.prioridades_v2_excluir_nova(p_anotacao_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_row public.prioridades_anotacoes%ROWTYPE;
  v_texto constant text := 'Reprovada por exclusão pelo Gestor do TJSP Atende, antes da análise pela UPJ.';
BEGIN
  IF NOT COALESCE(public.prioridades_v2_eh_gestor(), false) THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Apenas o Gestor do TJSP Atende exclui anotações.');
  END IF;

  -- A mesma trava de linha de prioridades_marcar_em_analise: se a UPJ abrir a anotação
  -- no mesmo instante, só uma das duas ações vale.
  SELECT * INTO v_row FROM public.prioridades_anotacoes WHERE id = p_anotacao_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Anotação não encontrada.');
  END IF;
  IF v_row.status <> 'upj-pendente' THEN
    RETURN jsonb_build_object('sucesso', false,
      'erro', CASE WHEN v_row.status = 'upj-analisada'
                   THEN 'A UPJ já abriu esta anotação: ela não pode mais ser excluída.'
                   ELSE 'Só é possível excluir anotações com status Nova.' END);
  END IF;

  UPDATE public.prioridades_anotacoes
  SET status = 'gestor-rejeitada',
      justificativa_rejeicao_gestor = v_texto,
      arquivamento_automatico = false,
      excluida_em = now(),
      atualizado_em = now()
  WHERE id = p_anotacao_id;

  PERFORM public.prioridades_registrar_historico(
    p_anotacao_id, 'upj-pendente', 'gestor-rejeitada', 'exclusao_gestor', v_texto);

  -- As outras anotações do processo podem deixar de ser Reiteradas.
  PERFORM public.prioridades_recalcular_especiais(v_row.processo);

  RETURN jsonb_build_object('sucesso', true, 'status', 'gestor-rejeitada');
END;
$$;

REVOKE ALL ON FUNCTION public.prioridades_v2_excluir_nova(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prioridades_v2_excluir_nova(bigint) TO authenticated;

-- Visibilidade da UPJ: as duas funções mudam juntas (ver o roteiro, Pacote C).
-- A UPJ só vê o que foi enviado a ela: ficam de fora as que estão em conferência, as
-- devolvidas ao Atendente e as reprovadas (inclusive as excluídas pelo Gestor). Depois
-- que chega à UPJ, a anotação não volta a esses status. Quem é da UPJ e tem designação
-- ativa de Gestor ou Conferente continua vendo.
SELECT pg_temp.trocar('public.prioridades_pode_ver(bigint)',
$de$    IF v_upj_usuario IS NULL OR v_row.upj_id IS DISTINCT FROM v_upj_usuario THEN$de$,
$para$    IF v_upj_usuario IS NULL OR v_row.upj_id IS DISTINCT FROM v_upj_usuario
       OR (v_row.status IN ('gestor-conferencia', 'gestor-devolvida', 'gestor-rejeitada') AND NOT v_tem_designacao_atende) THEN$para$, 2);

SELECT pg_temp.trocar('public.prioridades_v2_visiveis()',
$de$      v_upj_usuario IS NOT NULL AND a.upj_id = v_upj_usuario$de$,
$para$      v_upj_usuario IS NOT NULL AND a.upj_id = v_upj_usuario
      AND (v_tem_designacao_atende OR a.status NOT IN ('gestor-conferencia', 'gestor-devolvida', 'gestor-rejeitada'))$para$, 2);

-- Estatísticas: a exclusão não é reprovação do Atendente.
SELECT pg_temp.trocar('public.prioridades_v2_estat_eventos(timestamptz,timestamptz)',
$de$             WHEN h.status_novo = 'gestor-rejeitada' THEN 'reprovada'$de$,
$para$             WHEN h.status_novo = 'gestor-rejeitada' AND h.evento IS DISTINCT FROM 'exclusao_gestor' THEN 'reprovada'$para$, 1);

SELECT pg_temp.trocar('public.prioridades_v2_estatisticas_periodo(date,date)',
$de$x.status_novo = 'gestor-rejeitada')$de$,
$para$x.status_novo = 'gestor-rejeitada'
                               AND x.evento IS DISTINCT FROM 'exclusao_gestor')$para$, 1);

DROP FUNCTION pg_temp.trocar(regprocedure, text, text, integer);

COMMIT;
