# Convênio — controle (23/12/2026)

Branch `feat/convenio-controle`. **Em HML** (código f31a29fa e migration 368, conferidos em 23/12). Recusa por limite do cliente testada no caixa em 23/12. Falta testar as demais recusas e PROD.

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
1. Testar em HML as outras recusas (bloqueado, vencido, empresa inativa, limite da empresa); o limite do cliente já passou.
2. Publicar em PROD (migration antes ou junto do código).
