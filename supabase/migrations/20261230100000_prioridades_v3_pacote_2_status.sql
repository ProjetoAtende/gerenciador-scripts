-- Prioridades e Urgências v3.0 — Pacote 2: status "Retida".
-- Fica num arquivo próprio porque o PostgreSQL não deixa usar um valor novo de ENUM na
-- mesma transação em que ele é criado. O restante está em 20261230100100.
ALTER TYPE public.prioridades_status ADD VALUE IF NOT EXISTS 'gestor-retida' AFTER 'gestor-devolvida';
