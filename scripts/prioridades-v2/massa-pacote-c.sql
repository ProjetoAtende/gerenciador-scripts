-- Massa para o Celso testar o Pacote C no localhost — SÓ no projeto de TESTES.
-- Cria 300 anotações fictícias (descrição começa com "[MASSA PACOTE C]").
-- Para apagar depois:
--   DELETE FROM public.prioridades_anotacoes WHERE descricao_prioridade LIKE '[MASSA PACOTE C]%';
DO $$
DECLARE
  v_status public.prioridades_status[] := ARRAY['upj-resolvida', 'upj-resolvida', 'upj-resolvida', 'gestor-rejeitada',
    'upj-pendente', 'upj-analisada', 'gestor-conferencia', 'upj-rejeitada']::public.prioridades_status[];
  v_cats text[] := ARRAY['mle', 'sisbajud', 'pesquisas', 'cadastro', 'expedicao', 'movimentacao', 'publicacao', 'audiencias'];
BEGIN
  IF (SELECT count(*) FROM public.users WHERE email = 'gestor.teste@example.com') = 0 THEN
    RAISE EXCEPTION 'Este script é só para o projeto de TESTES.';
  END IF;
  INSERT INTO public.prioridades_anotacoes (
    status, criador_id, criador_nome, criador_perfil, data_anotacao, processo, vara, upj_id,
    tipo_solicitante, tipo_prioridade, evento_folha, descricao_prioridade, reiterada, urgentissimo,
    categoria, conferente_vinculado_id)
  SELECT
    v_status[1 + (g % 8)],
    u.id, u.nome, 'atendente', now() - (g || ' hours')::interval,
    lpad((4100000 + g)::text, 7, '0') || '1120268260100',
    11 + (g % 5),
    (SELECT id FROM public.prioridades_upjs WHERE codigo = 'FCC-11-15'),
    'autor-exequente', 'outros', '1',
    '[MASSA PACOTE C] Anotação fictícia n. ' || g || ' para testar listas longas.',
    g % 9 = 0, g % 23 = 0,
    v_cats[1 + ((g / 8) % 8)],
    CASE WHEN g % 2 = 0 THEN (SELECT id FROM public.users WHERE email = 'conferente.teste@example.com') END
  FROM generate_series(1, 300) g
  CROSS JOIN LATERAL (
    SELECT id, coalesce(nome, email) AS nome FROM public.users
    WHERE email = CASE WHEN g % 2 = 0 THEN 'atendente.teste@example.com' ELSE 'gestor.teste@example.com' END
  ) u;
END $$;
SELECT status::text, count(*) FROM public.prioridades_anotacoes WHERE descricao_prioridade LIKE '[MASSA PACOTE C]%' GROUP BY 1 ORDER BY 1;
