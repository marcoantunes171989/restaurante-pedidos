# Tráfego (egress) do Supabase

Estado em 15/12/2026. Branch `fix/egress-releituras` (só local), base `homologacao` 2e6a071b.

## Problema
HML passou o limite de tráfego do plano grátis (6,62 GB de 5 GB). O banco em si estava folgado.

## Feito em HML
Apagados o histórico do agendador (`cron.job_run_details`) com mais de 7 dias e os aparelhos
sem atividade há mais de 30 dias.

## Feito no código
| Leitura | Antes | Depois |
|---|---|---|
| Pedidos (caixa, cozinha, painel) | 1,5 s | 10 s; 3 s sem Realtime; escondida 30 s (10 s sem Realtime) |
| Produtos | 6 s | 30 s, parada com a aba escondida |
| Aparelhos | 30 s | 60 s, parada com a aba escondida |
| NCM | tabela inteira em todo login | só os dos produtos; inteira em Produtos e Cadastros Fiscais |

Regras em `src/lib/releituras.js`.

## Falta
- Enviar para `homologacao` (com autorização) e testar logado: pedido novo na cozinha, emissão de nota, tela Produtos e Cadastros Fiscais.
- Medir o Egress diário no painel depois de alguns dias.
- PROD só pela tela de atualização.
- Ideia: limpeza diária automática do histórico do agendador (precisa de migration).

## 16/12/2026: pedidos só com o que mudou
- As releituras baixavam o histórico inteiro (HML: 508 pedidos, ~570 KB, a cada 10 s por tela).
- `src/lib/pedidosIncremental.js`: lista completa na primeira leitura, a cada 10 min e após apagar pedido; no intervalo, só `atualizado_em` recente. Sem migration.
- Releitura de reserva dos produtos: 30 s para 60 s.
