-- Dados FICTÍCIOS da Escala de Atendentes. SÓ no projeto de TESTES (trava se não achar os usuários de teste).
-- Cria 18 pessoas sem senha (não entram no sistema), horários, ausências e atendimentos em volta de hoje.
-- Pode ser repetido: apaga o que há na Escala e recomeça. Para remover as pessoas:
--   DELETE FROM auth.users WHERE email LIKE 'escala%.ficticio@example.com';
BEGIN;
DO $$
DECLARE
  h date := public.escala_at_hoje();
  s date := date_trunc('week', public.escala_at_hoje())::date;
  v_eq uuid := (SELECT id FROM public.equipes WHERE nome = 'Atende');
  v_nomes text[] := string_to_array('Aline Modelo|André Exemplo|Beatriz Fictícia|Bruno Modelo|Camila Exemplo|Carlos Fictício|Daniela Modelo|Diego Exemplo|Eduarda Fictícia|Fábio Modelo|Fernanda Exemplo|Gustavo Fictício|Helena Modelo|Igor Exemplo|Juliana Fictícia|Leandro Modelo|Letícia Exemplo|Marcos Fictício', '|');
  p bigint[]; i int; d date; v_uid uuid; k int;
BEGIN
  IF v_eq IS NULL OR NOT EXISTS (SELECT 1 FROM public.users WHERE email = 'gestor.teste@example.com') THEN RAISE EXCEPTION 'Só no projeto de testes.'; END IF;
  FOR i IN 1..18 LOOP
    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = format('escala%s.ficticio@example.com', lpad(i::text, 2, '0'))) THEN
      INSERT INTO auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
      VALUES (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', format('escala%s.ficticio@example.com', lpad(i::text, 2, '0')),
              jsonb_build_object('nome', v_nomes[i]), '{}', now(), now());
    END IF;
    SELECT id INTO v_uid FROM auth.users WHERE email = format('escala%s.ficticio@example.com', lpad(i::text, 2, '0'));
    INSERT INTO public.users (id, email, nome) VALUES (v_uid, format('escala%s.ficticio@example.com', lpad(i::text, 2, '0')), v_nomes[i]) ON CONFLICT (id) DO NOTHING;
    UPDATE public.users SET nome = v_nomes[i], equipe_id = v_eq, ativo = true WHERE id = v_uid;
  END LOOP;

  DELETE FROM public.escala_at_eventos; DELETE FROM public.escala_at_pessoas; DELETE FROM public.escala_at_atendimentos; DELETE FROM public.escala_at_historico;
  UPDATE public.escala_at_config SET equipe_id = v_eq, minimo = 7, iniciada_em = NULL;
  PERFORM public.escala_at_sincronizar();
  SELECT array_agg(x.id ORDER BY u.email) INTO p FROM public.escala_at_pessoas x JOIN public.users u ON u.id = x.usuario_id WHERE u.email LIKE 'escala%.ficticio@example.com';

  -- Dados das pessoas (migration 20270102110000); as três últimas ficam sem.
  FOR i IN 1..15 LOOP
    UPDATE public.escala_at_pessoas SET matricula = 'M0000' || lpad(i::text, 2, '0'),
      home_office = CASE i % 4 WHEN 0 THEN '{1,2,3,4,5}'::smallint[] WHEN 1 THEN '{2,4}'::smallint[] ELSE '{}'::smallint[] END,
      origem = (ARRAY['UPJ VI (1.ª a 5.ª Varas Cíveis)', 'UPJ IX (11.ª a 15.ª Varas Cíveis)', 'TJSP Atende', '2.º Grau'])[1 + i % 4],
      aniversario = CASE WHEN i % 3 = 0 THEN to_char(h + i * 3, 'MM-DD') WHEN i % 3 = 1 THEN '1990-' || to_char(h + i * 20, 'MM-DD') END WHERE id = p[i];
  END LOOP;

  -- 16 pessoas com horário; as duas últimas, de propósito, sem.
  FOR i IN 1..16 LOOP
    k := CASE WHEN i > 14 THEN 780 WHEN i % 5 < 3 THEN 540 ELSE 660 END;
    INSERT INTO public.escala_at_eventos (pessoa_id, tipo, inicio, h1, h2) VALUES (p[i], 'expediente', '2026-01-05', k, CASE WHEN i > 14 THEN 1020 ELSE k + 480 END);
    IF i <= 14 THEN INSERT INTO public.escala_at_eventos (pessoa_id, tipo, inicio, h1, h2) VALUES (p[i], 'almoco', '2026-01-05', k + 180 + 60 * (i % 2), k + 240 + 60 * (i % 2)); END IF;
  END LOOP;
  INSERT INTO public.escala_at_eventos (pessoa_id, tipo, inicio, fim, h1, h2) VALUES
    (p[3], 'ferias', s - 7, s + 11, NULL, NULL), (p[8], 'ferias', h, h + 18, NULL, NULL), (p[13], 'licenca', h - 3, h + 5, NULL, NULL), (p[6], 'falta', h, h, NULL, NULL),
    (p[9], 'consulta', h, h, 660, 750), (p[2], 'atraso', h, h, NULL, 600), (p[1], 'ferias', s + 14, s + 32, NULL, NULL), (p[4], 'ferias', s + 14, s + 25, NULL, NULL),
    (p[5], 'ferias', s + 15, s + 25, NULL, NULL), (p[7], 'ferias', s + 16, s + 30, NULL, NULL), (p[10], 'ferias', s + 14, s + 20, NULL, NULL), (p[11], 'falta', s - 3, s - 3, NULL, NULL),
    (p[12], 'consulta', s - 4, s - 4, 840, 960), (p[14], 'atraso', s - 5, s - 5, NULL, 720);
  FOR d IN SELECT g::date FROM generate_series(h - 45, h - 1, interval '1 day') g WHERE NOT public.escala_at_sem_expediente(g::date) LOOP
    INSERT INTO public.escala_at_atendimentos (dia, virtual, presencial) VALUES (d, 150 + (extract(doy FROM d)::int * 37) % 70, 50 + (extract(doy FROM d)::int * 23) % 30);
  END LOOP;
  INSERT INTO public.prioridades_dias_sem_expediente (data, descricao) VALUES ('2027-01-01', 'Confraternização Universal'), ('2027-01-25', 'Aniversário de São Paulo') ON CONFLICT DO NOTHING;
END $$;
COMMIT;
