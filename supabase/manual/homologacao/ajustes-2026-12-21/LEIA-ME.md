# Ajustes de banco da homologação — 21/12/2026

**Só homologação** (`zzixvyspwszewhxzusot`). Os scripts se recusam a rodar em outro banco.

[SQL Editor da homologação](https://supabase.com/dashboard/project/zzixvyspwszewhxzusot/sql/new) → colar um arquivo → Run. São independentes.

| Arquivo | O que faz | Conferência esperada | Desfazer |
|---|---|---|---|
| `1_convenio_282.sql` | 10 campos da empresa de convênio e carência no bloqueio | `10`, `true` | `1_desfazer.sql` |
| `2_pedido_comanda.sql` | Pedido aceita comanda da própria loja com código repetido em outra | `true`, `true` | `2_desfazer.sql` |

Testados em PostgreSQL 18 local com tabelas mínimas de exemplo (não é cópia da homologação).

Depois de rodar, conferir na tela: salvar uma empresa em Financeiro › Convênios e lançar um pedido com comanda.
