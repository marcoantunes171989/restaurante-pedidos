# Convênio — controle (23/12/2026)

Branch `feat/convenio-controle`. **Em HML** (código 4b9822e0 e migration 368, conferidos em 23/12). As cinco recusas testadas no caixa em 23/12. Falta PROD.

## Telas
- **Financeiro › Empresas Convênio** (`convenio-empresas`): cadastro, busca, filtros por
  situação e valores por empresa. Segue a mesma liberação de plano de "Convênio".
- **Financeiro › Convênio**: a aba "Empresas" virou **Controle** (pendências e posição por
  empresa). Clientes vinculados, Títulos e Relatório não mudaram.
- Regras de cálculo em `src/lib/convenioControle.js`.

## Regras na venda (migration 368)
Gatilho em `tab_lancamentos` recusa a venda em convênio com: empresa inativa, cliente
bloqueado, vínculo vencido, limite do cliente (ou o padrão da empresa) e limite da empresa.
"Usado" = títulos pendentes ainda sem fechamento.

**Muda comportamento:** lojas que já preencheram limites passam a ter venda recusada ao
estourar. Sem a 368, o PDV avisa bloqueio, validade e inatividade, mas o banco não recusa e
os limites não valem.

## Ordem para publicar
1. Recusas testadas em HML (cliente bloqueado, vínculo vencido, empresa inativa, limite do cliente e limite da empresa). A lista de clientes passou a mostrar "Vencido" (em HML 4b9822e0, conferido na tela em 23/12).
2. Publicar em PROD (migration antes ou junto do código).

## Aviso de limite na escolha do Convênio (23/12)

No PDV, ao escolher Convênio, se o que falta pagar não cabe no limite (cliente ou empresa), aparece o disponível; lançar acima dele é recusado na tela. Em HML (2d865586), conferido na tela em 23/12; falta PROD. A Central do Caixa antiga não tem esse aviso (o banco continua recusando no fim).

## Título de convênio no Financeiro (23/12)

Em Lançamentos e Contas a Receber/Pagar o título de convênio pago não soma em "Receitas manuais" (a venda já está em "Vendas (pedidos)") e fica só para consulta ("pelo Convênio"). Migration 369 recusa update/delete direto no banco. Em HML (68df706e, 369 aplicada), telas e trava testadas em 23/12 (alterar e excluir recusados; faturar e baixa passam); migrations 368 e 369 aplicadas em PROD em 23/12 (também 366 e 367; 364 e 365 são só HML), falta o código.
