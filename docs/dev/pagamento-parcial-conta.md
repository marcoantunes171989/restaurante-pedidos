# Pagamento parcial da conta (mesa continua aberta)

Branch `feat/pagamento-parcial-comandas`. Estado em 13/12/2026: código pronto no repositório local,
**migration 324 aplicada em HML e código em `homologacao` (354662fc); PROD sem nada**.

## Como funciona
- PDV: botão **Pagar parte** (resumo da venda). Marca itens (inteiro, ½, ⅓, tudo) ou digita um valor.
- O recebimento é gravado em `tab_conta_parciais` e lançado no caixa na hora.
- A **pré-conta** mostra total, JÁ PAGO (por produto), EM ABERTO (por produto) e valor em aberto.
- Impressora na lista de contas e botão **Pré-conta** no resumo.
- Estorno de parcial: PIN do supervisor, conferido no servidor.
- Fechamento: `app_conta_fechar_com_parciais` chama `app_fechar_conta` e compensa o caixa.
- Trigger em `tab_pedidos` impede outra tela de quitar/cancelar por cima de um parcial aberto.
- Sem a migration 324 o botão "Pagar parte" não aparece.

## Regras e limites
- Convênio e pontos só no fechamento.
- A NFC-e sai uma só, no fechamento, com todas as formas de pagamento.
- Desconto, acréscimo, cupom e "sem taxa de serviço" valem na tela em que foram aplicados (como antes).

## Migrations
- `324_conta_pagamento_parcial.sql` — HML e PROD (requer 218, 291, 304).
- `325_write_fence_pagamento_parcial_excludedwriters.sql` — só HML.

## Falta
1. Testar o caso da família logado em HML (ainda não foi testado com login). A 325 NÃO aplica hoje em HML: o corpo do probe de lá
   (md5 68f7ef0f…) não é nenhuma das pré-imagens aceitas (mesmo problema da 307); é só diagnóstico.
2. PROD pela tela, só depois do teste.

Ensaio da 324 (13/12/2026): 18 cenários OK num Postgres descartável (PGlite), com tabelas
simplificadas e `app_fechar_conta` substituída por um dublê. A função real só é exercitada em HML.
