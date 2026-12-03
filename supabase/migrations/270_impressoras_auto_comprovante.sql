-- ════════════════════════════════════════════════════════════
--  270 — Setor Impressoras: marcação para impressão automática do
--  COMPROVANTE de pagamento (mesa/comanda) — botão/teclas P e C na
--  tela "Pagamento concluído" do caixa.
--
--  Faltava esse documento na migration 241 (só cobria NFC-e, NF-e e
--  Venda Balcão) — por isso o comprovante de mesa/comanda nunca
--  tentava o QZ Tray, mesmo com ele instalado e configurado: sempre
--  caía direto no caminho antigo (janela + diálogo do sistema).
--
--  ADITIVO e idempotente: só acrescenta 1 coluna boolean (default
--  false) em tab_impressoras. Sem marcação nenhuma, nada muda.
-- Rollback:
-- alter table public.tab_impressoras drop column if exists imprime_comprovante;
-- ════════════════════════════════════════════════════════════

alter table public.tab_impressoras
  add column if not exists imprime_comprovante boolean not null default false;

comment on column public.tab_impressoras.imprime_comprovante is
  'Impressão automática do comprovante de pagamento (mesa/comanda) nesta impressora (migration 270). Mais de uma por loja — uma cópia por impressora marcada.';
