-- Massa fictícia para testar as Estatísticas — SÓ no projeto de TESTES.
--
--   node_modules/supabase/bin/supabase db query --linked -f scripts/prioridades-v2/massa-estatisticas.sql
--
-- Cria ~1.300 anotações de jul/2026 até hoje, com o histórico completo de cada uma
-- (criação, conferência, devolução, remessa, leitura e decisão da UPJ), em volume
-- crescente mês a mês. A descrição começa com "[MASSA ESTATISTICAS]".
-- Rodar de novo apaga a massa anterior e recria (resultado igual: semente fixa).
-- Para só apagar:
--   DELETE FROM public.prioridades_anotacoes WHERE descricao_prioridade LIKE '[MASSA ESTATISTICAS]%';

DO $$
DECLARE
  v_criadores uuid[];
  v_nomes text[];
  v_perfis text[];
  v_upjs uuid[];
  v_cods text[];
  v_tipos text[];
  v_cats text[] := ARRAY['mle', 'sisbajud', 'pesquisas', 'cadastro', 'expedicao', 'movimentacao', 'publicacao', 'audiencias'];
  v_gestor uuid := (SELECT id FROM public.users WHERE email = 'gestor.teste@example.com');
  v_analista uuid := (SELECT id FROM public.users WHERE email = 'analista.upj9.teste@example.com');
  v_mes date;
  v_qtd integer;
  i integer;
  k integer;
  v_t timestamptz;
  v_id bigint;
  v_status public.prioridades_status;
  v_ev jsonb;
  v_e jsonb;
  v_upj_i integer;
  v_vara integer;
  r double precision;
  v_dia date;
BEGIN
  IF v_gestor IS NULL THEN
    RAISE EXCEPTION 'Este script é só para o projeto de TESTES.';
  END IF;
  PERFORM setseed(0.42);

  DELETE FROM public.prioridades_anotacoes WHERE descricao_prioridade LIKE '[MASSA ESTATISTICAS]%';

  SELECT array_agg(u.id ORDER BY u.email), array_agg(coalesce(u.nome, u.email) ORDER BY u.email), array_agg(p.perfil::text ORDER BY u.email)
    INTO v_criadores, v_nomes, v_perfis
  FROM public.users u JOIN public.prioridades_usuarios_perfil p ON p.usuario_id = u.id AND p.ativo
  WHERE u.email IN ('atendente.teste@example.com', 'atendente2.teste@example.com', 'conferente.teste@example.com', 'gestor.teste@example.com');

  SELECT array_agg(id ORDER BY codigo), array_agg(codigo ORDER BY codigo) INTO v_upjs, v_cods
  FROM public.prioridades_upjs WHERE codigo ~ '^FCC-\d{2}-\d{2}$';

  SELECT array_agg(codigo ORDER BY ordem) INTO v_tipos FROM public.prioridades_tipos_prioridade WHERE ativo;

  FOR v_mes, v_qtd IN SELECT * FROM (VALUES
      ('2026-07-01'::date, 90), ('2026-08-01', 140), ('2026-09-01', 190),
      ('2026-10-01', 230), ('2026-11-01', 280), ('2026-12-01', 330)) t(m, q)
  LOOP
    FOR i IN 1..v_qtd LOOP
      -- Dia útil aleatório do mês, entre 9h e 18h (horário de São Paulo).
      v_dia := v_mes + floor(random() * 28)::int;
      WHILE extract(dow FROM v_dia) IN (0, 6) LOOP v_dia := v_dia + 1; END LOOP;
      v_t := (v_dia::timestamp + interval '9 hours' + random() * interval '9 hours') AT TIME ZONE 'America/Sao_Paulo';
      CONTINUE WHEN v_t > now() - interval '1 hour';

      k := 1 + floor(random() * array_length(v_criadores, 1))::int;
      v_upj_i := 1 + floor(random() * array_length(v_upjs, 1))::int;
      v_vara := CASE WHEN random() < 0.05 THEN NULL
                     ELSE split_part(v_cods[v_upj_i], '-', 2)::int + floor(random() * 5)::int END;
      v_ev := '[]'::jsonb;

      -- Criação: o Gestor manda direto para a UPJ; os demais vão para a conferência.
      IF v_perfis[k] = 'gestor' THEN
        v_ev := v_ev || jsonb_build_array(jsonb_build_object('a', NULL, 'n', 'upj-pendente', 'e', 'criacao', 't', v_t));
        v_status := 'upj-pendente';
      ELSE
        v_ev := v_ev || jsonb_build_array(jsonb_build_object('a', NULL, 'n', 'gestor-conferencia', 'e', 'criacao', 't', v_t));
        v_status := 'gestor-conferencia';
        v_t := v_t + (0.5 + random() * random() * 40) * interval '1 hour';
        IF v_t < now() THEN
          r := random();
          IF r < 0.70 THEN
            v_ev := v_ev || jsonb_build_array(
              jsonb_build_object('a', 'gestor-conferencia', 'n', 'gestor-aprovada', 'e', 'aprovacao', 't', v_t),
              jsonb_build_object('a', 'gestor-aprovada', 'n', 'upj-pendente', 'e', 'remessa_upj', 't', v_t + interval '1 second'));
            v_status := 'upj-pendente';
          ELSIF r < 0.82 THEN
            v_ev := v_ev || jsonb_build_array(jsonb_build_object('a', 'gestor-conferencia', 'n', 'gestor-devolvida', 'e', 'devolucao_gestor', 't', v_t));
            v_status := 'gestor-devolvida';
            v_t := v_t + (1 + random() * 20) * interval '1 hour';
            IF v_t < now() THEN
              r := random();
              IF r < 0.5 THEN
                v_ev := v_ev || jsonb_build_array(
                  jsonb_build_object('a', 'gestor-devolvida', 'n', 'gestor-conferencia', 'e', 'resposta_devolucao', 't', v_t),
                  jsonb_build_object('a', 'gestor-conferencia', 'n', 'gestor-aprovada', 'e', 'aprovacao', 't', v_t + interval '2 hours'),
                  jsonb_build_object('a', 'gestor-aprovada', 'n', 'upj-pendente', 'e', 'remessa_upj', 't', v_t + interval '2 hours 1 second'));
                v_t := v_t + interval '2 hours 1 second';
                v_status := 'upj-pendente';
              ELSIF r < 0.8 THEN
                v_ev := v_ev || jsonb_build_array(jsonb_build_object('a', 'gestor-devolvida', 'n', 'gestor-rejeitada', 'e', 'aceite_reprovacao', 't', v_t));
                v_status := 'gestor-rejeitada';
              ELSE
                v_ev := v_ev || jsonb_build_array(jsonb_build_object('a', 'gestor-devolvida', 'n', 'gestor-rejeitada', 'e', 'rejeicao_automatica_prazo', 't', v_t));
                v_status := 'gestor-rejeitada';
              END IF;
            END IF;
          ELSE
            v_ev := v_ev || jsonb_build_array(jsonb_build_object('a', 'gestor-conferencia', 'n', 'gestor-rejeitada', 'e', 'rejeicao_gestor', 't', v_t));
            v_status := 'gestor-rejeitada';
          END IF;
        END IF;
      END IF;

      -- Na UPJ: leitura e decisão (algumas UPJs mais lentas que outras).
      IF v_status = 'upj-pendente' THEN
        v_t := v_t + (0.5 + random() * random() * (12 + 6 * v_upj_i)) * interval '1 hour';
        IF v_t < now() THEN
          v_ev := v_ev || jsonb_build_array(jsonb_build_object('a', 'upj-pendente', 'n', 'upj-analisada', 'e', 'leitura_upj', 't', v_t));
          v_status := 'upj-analisada';
          v_t := v_t + (0.5 + random() * random() * (20 + 8 * v_upj_i)) * interval '1 hour';
          IF v_t < now() THEN
            r := random();
            IF r < 0.80 THEN
              v_ev := v_ev || jsonb_build_array(jsonb_build_object('a', 'upj-analisada', 'n', 'upj-resolvida', 'e', 'resolucao_upj', 't', v_t));
              v_status := 'upj-resolvida';
            ELSIF r < 0.88 THEN
              v_ev := v_ev || jsonb_build_array(jsonb_build_object('a', 'upj-analisada', 'n', 'upj-devolvida', 'e', 'retorno_upj', 't', v_t));
              v_status := 'upj-devolvida';
              v_t := v_t + (1 + random() * 20) * interval '1 hour';
              IF v_t < now() THEN
                IF random() < 0.5 THEN
                  v_ev := v_ev || jsonb_build_array(
                    jsonb_build_object('a', 'upj-devolvida', 'n', 'upj-pendente', 'e', 'correcao_retorno', 't', v_t),
                    jsonb_build_object('a', 'upj-pendente', 'n', 'upj-analisada', 'e', 'leitura_upj', 't', v_t + interval '3 hours'),
                    jsonb_build_object('a', 'upj-analisada', 'n', 'upj-resolvida', 'e', 'resolucao_upj', 't', v_t + interval '9 hours'));
                  v_status := 'upj-resolvida';
                ELSE
                  v_ev := v_ev || jsonb_build_array(jsonb_build_object('a', 'upj-devolvida', 'n', 'upj-rejeitada', 'e', 'aceite_rejeicao_retorno', 't', v_t));
                  v_status := 'upj-rejeitada';
                END IF;
              END IF;
            ELSE
              v_ev := v_ev || jsonb_build_array(jsonb_build_object('a', 'upj-analisada', 'n', 'upj-rejeitada', 'e', 'rejeicao_upj', 't', v_t));
              v_status := 'upj-rejeitada';
            END IF;
          END IF;
        END IF;
      END IF;

      -- O último passo pode ter caído no futuro: corta o que passou de agora.
      SELECT coalesce(jsonb_agg(e ORDER BY (e->>'t')::timestamptz), '[]'::jsonb) INTO v_ev
      FROM jsonb_array_elements(v_ev) e WHERE (e->>'t')::timestamptz <= now();
      v_status := (v_ev -> (jsonb_array_length(v_ev) - 1) ->> 'n')::public.prioridades_status;

      INSERT INTO public.prioridades_anotacoes (
        status, criador_id, criador_nome, criador_perfil, data_anotacao, processo, vara, upj_id,
        tipo_solicitante, tipo_prioridade, evento_folha, descricao_prioridade, reiterada, urgentissimo,
        categoria, data_remessa_upj, conferente_vinculado_id)
      VALUES (
        v_status, v_criadores[k], v_nomes[k], v_perfis[k]::public.prioridades_perfil_tipo,
        (v_ev -> 0 ->> 't')::timestamptz,
        lpad((5000000 + floor(random() * 4999999))::text, 7, '0') || '1120268260100',
        v_vara, v_upjs[v_upj_i], 'autor-exequente', v_tipos[1 + floor(random() * array_length(v_tipos, 1))::int], '1',
        '[MASSA ESTATISTICAS] Anotação fictícia para testar as estatísticas.',
        random() < 0.10, random() < 0.06,
        v_cats[1 + floor(random() * 8)::int],
        (SELECT min((e->>'t')::timestamptz) FROM jsonb_array_elements(v_ev) e WHERE e->>'n' = 'upj-pendente'),
        CASE WHEN v_perfis[k] <> 'gestor' THEN (SELECT id FROM public.users WHERE email = 'conferente.teste@example.com') END)
      RETURNING id INTO v_id;

      FOR v_e IN SELECT * FROM jsonb_array_elements(v_ev) LOOP
        INSERT INTO public.prioridades_anotacoes_historico (anotacao_id, status_anterior, status_novo, evento, autor_id, autor_nome, criado_em)
        VALUES (v_id, (v_e->>'a')::public.prioridades_status, (v_e->>'n')::public.prioridades_status, v_e->>'e',
                CASE WHEN v_e->>'e' IN ('leitura_upj', 'resolucao_upj', 'retorno_upj', 'rejeicao_upj') THEN v_analista
                     WHEN v_e->>'e' = 'criacao' THEN v_criadores[k] ELSE v_gestor END,
                'Massa de teste', (v_e->>'t')::timestamptz);
      END LOOP;
    END LOOP;
  END LOOP;
END $$;

SELECT to_char(date_trunc('month', data_anotacao AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM') AS mes, status::text, count(*)
FROM public.prioridades_anotacoes WHERE descricao_prioridade LIKE '[MASSA ESTATISTICAS]%'
GROUP BY 1, 2 ORDER BY 1, 2;
