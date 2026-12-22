# Ajustes de banco da produção — 21/12/2026

**Só produção** (`rwnzggjxhxnfrhstbxkm`). Ainda não executados. Cada um precisa de autorização própria.

Como rodar: Supabase de produção → SQL Editor → New query → colar um arquivo → Run. São independentes entre si.

| Arquivo | O que faz | Conferência esperada | Desfazer |
|---|---|---|---|
| `1_whatsapp_leitura_so_gestor.sql` | Só o gestor lê configuração, conversas e mensagens (regra da 239) | 3 linhas com `app_pp_gestor_da_loja(loja_id)` | `1_desfazer.sql` |
| `2_cupom_detalhes_275.sql` | `cupom_validar` devolve validade, usos, horário e mínimo (275) | `true`, `true` | `2_desfazer.sql` |
| `3_entrega_trajeto_308.sql` | Corrige o erro ao abrir o trajeto de pedido ainda não entregue (308 atual) | `true`, `false` | `3_desfazer.sql` |

Os scripts 2 e 3 param sem alterar nada se a função em produção tiver mudado desde 21/12. O 1 para se as regras de leitura não forem as esperadas.

Testado em PostgreSQL 18 local com tabelas mínimas de exemplo (não é cópia da produção): antes, aplicar duas vezes, desfazer e a trava de segurança. O erro do trajeto foi reproduzido antes do ajuste e sumiu depois.

Depois de rodar, conferir na tela: Atendimento (como gestor), cupom no PDV (F7) e trajeto de um pedido em rota.
