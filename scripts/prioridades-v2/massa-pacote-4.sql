-- Dados fictícios para testar o app Prazos das UPJs no localhost — SÓ no projeto de TESTES.
-- Libera o card para os usuários *.teste e cria cinco semanas de prazos em sete das nove UPJs:
-- a última informada fica há 2, 10 ou 20 dias (indicador verde, amarelo ou vermelho).
-- Para apagar depois:
--   DELETE FROM public.prazos_correcoes WHERE informe_id IN
--     (SELECT id FROM public.prazos_informes WHERE informado_por_nome = 'Dados fictícios');
--   DELETE FROM public.prazos_informes WHERE informado_por_nome = 'Dados fictícios';
--   DELETE FROM public.prazos_observacoes WHERE informado_por_nome = 'Dados fictícios';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE email = 'gestor.teste@example.com') THEN
    RAISE EXCEPTION 'Este script é só para o projeto de TESTES.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.prazos_informes WHERE informado_por_nome = 'Dados fictícios') THEN
    RAISE EXCEPTION 'Os dados fictícios já existem. Apague-os antes (comandos no início do arquivo).';
  END IF;

  INSERT INTO public.permissoes_grants (objeto_codigo, target_type, target_id)
  SELECT 'home.card.prazos_upjs', 'usuario', id::text FROM public.users WHERE email LIKE '%.teste@example.com'
  ON CONFLICT (objeto_codigo, target_type, target_id) DO NOTHING;

  WITH upjs AS (
    SELECT id, row_number() OVER (ORDER BY codigo) AS n FROM public.prioridades_upjs WHERE ativa AND codigo LIKE 'FCC-%'
  ), itens AS (
    SELECT * FROM unnest(ARRAY['cumprimento', 'decurso', 'mle-exp', 'mle-conf', 'sis-det', 'sis-an', 'pesquisas']) WITH ORDINALITY AS t(item, k)
  ), base AS (
    SELECT u.id AS upj_id, i.item,
           now() - make_interval(days => (ARRAY[2, 10, 20])[1 + (u.n % 3)::int] + 7 * s) AS em,
           (4 + (u.n * 13 + i.k * 17) % 50 + s)::int AS atraso, u.n, i.k
    FROM upjs u CROSS JOIN itens i CROSS JOIN generate_series(0, 4) s
    WHERE u.n <= 7
  ), prontos AS (
    SELECT *, CASE
      WHEN k = 4 AND n % 2 = 0 THEN jsonb_build_object('f', 'emdia')
      WHEN k = 6 AND n % 3 = 0 THEN jsonb_build_object('f', 'outros', 'txt', 'Feito pelo Gabinete')
      WHEN k = 1 AND n % 3 = 1 THEN jsonb_build_object('f', 'mes', 'mes', to_char(em - make_interval(days => atraso + 30), 'YYYY-MM'))
      ELSE jsonb_build_object('f', 'data', 'data', to_char(em - make_interval(days => atraso), 'YYYY-MM-DD'))
    END AS prazo
    FROM base
  )
  INSERT INTO public.prazos_informes (upj_id, item, categoria, prazo, data_ref, informado_em, informado_por_nome)
  SELECT upj_id, item, public.prazos_categoria_do_item(item), prazo,
         public.prazos_data_ref(prazo, (em AT TIME ZONE 'America/Sao_Paulo')::date), em, 'Dados fictícios'
  FROM prontos ORDER BY em;

  INSERT INTO public.prazos_observacoes (upj_id, categoria, texto, informado_por_nome)
  SELECT id, 'mle', 'Texto fictício: a conferência é feita no mesmo dia da expedição.', 'Dados fictícios'
  FROM public.prioridades_upjs WHERE codigo IN ('FCC-01-05', 'FCC-11-15');
END $$;
