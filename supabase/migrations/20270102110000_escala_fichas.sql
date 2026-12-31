-- ════════════════════════════════════════════════════════════════════════════
-- Escala de Atendentes (v3, Pacote 9): dados da pessoa
-- ════════════════════════════════════════════════════════════════════════════
-- Matrícula, home office, unidade de origem e aniversário, na tela "Equipe e horários".
-- Só o Gestor lê e grava. Ficam fora de `escala_at_dados` de propósito: o perfil Consulta
-- não recebe nada daqui. O Histórico diz quais campos mudaram, sem os valores.

BEGIN;

ALTER TABLE public.escala_at_pessoas
  ADD COLUMN IF NOT EXISTS matricula text CHECK (matricula ~ '^[A-Z0-9.-]{1,20}$'),
  -- 1 = segunda … 5 = sexta. Nulo = não informado; vazio = não faz home office.
  ADD COLUMN IF NOT EXISTS home_office smallint[] CHECK (home_office <@ ARRAY[1, 2, 3, 4, 5]::smallint[]),
  ADD COLUMN IF NOT EXISTS origem text CHECK (char_length(origem) BETWEEN 1 AND 80),
  -- 'MM-DD' ou, com o ano, 'AAAA-MM-DD'.
  ADD COLUMN IF NOT EXISTS aniversario text CHECK (aniversario ~ '^(\d{4}-)?\d{2}-\d{2}$');

CREATE OR REPLACE FUNCTION public.escala_at_fichas() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
BEGIN
  IF NOT public.escala_at_sou_gestor() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Só o Gestor vê os dados das pessoas.'); END IF;
  RETURN jsonb_build_object('sucesso', true, 'fichas', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('pessoa', p.id, 'matricula', p.matricula, 'home', p.home_office, 'origem', p.origem, 'aniversario', p.aniversario) ORDER BY p.id)
    FROM public.escala_at_pessoas p WHERE p.na_equipe), '[]'::jsonb));
END;
$$;

CREATE OR REPLACE FUNCTION public.escala_at_salvar_ficha(p_pessoa bigint, p_matricula text, p_home smallint[], p_origem text, p_aniversario text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public SET row_security = off
AS $$
DECLARE
  v public.escala_at_pessoas%ROWTYPE;
  v_mat text := NULLIF(upper(regexp_replace(COALESCE(p_matricula, ''), '\s', '', 'g')), '');
  v_ori text := NULLIF(btrim(regexp_replace(COALESCE(p_origem, ''), '\s+', ' ', 'g')), '');
  v_ani text := NULLIF(btrim(COALESCE(p_aniversario, '')), '');
  v_home smallint[];
  v_mudou text[] := '{}';
  v_dia date;
BEGIN
  IF NOT public.escala_at_sou_gestor() THEN RETURN jsonb_build_object('sucesso', false, 'erro', 'Só o Gestor altera os dados das pessoas.'); END IF;
  SELECT * INTO v FROM public.escala_at_pessoas p WHERE p.id = p_pessoa FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pessoa não encontrada. Atualize a página.'; END IF;
  IF v_mat !~ '^[A-Z0-9.-]{1,20}$' THEN RAISE EXCEPTION 'Confira a matrícula: use só letras e números, até 20.'; END IF;
  IF char_length(v_ori) > 80 THEN RAISE EXCEPTION 'A unidade de origem pode ter até 80 letras.'; END IF;
  IF p_home IS NOT NULL THEN
    SELECT COALESCE(array_agg(DISTINCT d ORDER BY d), '{}') INTO v_home FROM unnest(p_home) d;
    IF NOT v_home <@ ARRAY[1, 2, 3, 4, 5]::smallint[] OR array_position(v_home, NULL) IS NOT NULL THEN RAISE EXCEPTION 'Confira os dias de home office.'; END IF;
  END IF;
  IF v_ani IS NOT NULL THEN
    IF v_ani !~ '^(\d{4}-)?\d{2}-\d{2}$' THEN RAISE EXCEPTION 'Confira o aniversário.'; END IF;
    BEGIN
      -- Sem o ano, confere em um ano bissexto, para aceitar 29/02.
      v_dia := make_date(CASE WHEN v_ani ~ '^\d{4}-' THEN left(v_ani, 4)::int ELSE 2000 END, left(right(v_ani, 5), 2)::int, right(v_ani, 2)::int);
    EXCEPTION WHEN datetime_field_overflow THEN RAISE EXCEPTION 'Confira o aniversário: esta data não existe.';
    END;
    IF v_ani ~ '^\d{4}-' AND v_dia NOT BETWEEN '1920-01-01' AND public.escala_at_hoje() THEN RAISE EXCEPTION 'Confira o ano do aniversário.'; END IF;
  END IF;

  IF v.matricula IS DISTINCT FROM v_mat THEN v_mudou := v_mudou || 'matrícula'::text; END IF;
  IF v.home_office IS DISTINCT FROM v_home THEN v_mudou := v_mudou || 'home office'::text; END IF;
  IF v.origem IS DISTINCT FROM v_ori THEN v_mudou := v_mudou || 'unidade de origem'::text; END IF;
  IF v.aniversario IS DISTINCT FROM v_ani THEN v_mudou := v_mudou || 'aniversário'::text; END IF;
  IF cardinality(v_mudou) = 0 THEN RAISE EXCEPTION 'Nada mudou nos dados desta pessoa.'; END IF;
  UPDATE public.escala_at_pessoas SET matricula = v_mat, home_office = v_home, origem = v_ori, aniversario = v_ani WHERE id = p_pessoa;
  PERFORM public.escala_at_anotar('Dados de ' || v.nome || ' alterados: ' || array_to_string(v_mudou, ', ') || '.');
  RETURN jsonb_build_object('sucesso', true);
EXCEPTION WHEN raise_exception THEN
  RETURN jsonb_build_object('sucesso', false, 'erro', SQLERRM);
END;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.escala_at_fichas()', 'public.escala_at_salvar_ficha(bigint, text, smallint[], text, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END $$;

COMMIT;
