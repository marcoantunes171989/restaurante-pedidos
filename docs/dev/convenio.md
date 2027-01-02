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

## Revisão de 24/12/2026 (em PROD: 13f23bf6 + 370)

As decisões abaixo (commit ffa2c667 + 371) estão em PROD desde 24/12.

Corrigido:
- Estorno de venda em convênio cancela o título; título em lote ou pago recusa o estorno (370).
- Nota autorizada é ligada ao título por qualquer caminho de emissão; nota cancelada desliga; NF-e de lote sem pagamento e sem boleto cancela o lote e reabre as vendas (370).
- Data do título no fuso de São Paulo (370).
- Telas do Convênio leem todos os lançamentos em páginas e ignoram título cancelado.
- "Fechar lote e emitir NF-e" só anuncia sucesso quando a nota sai.
- Convênio de pessoa física envia o CPF na NF-e e no boleto.
- Relatório não afirma mais um desconto que a venda não aplica.

370 testada no HML em transação desfeita (6 cenários passaram).

Decidido em 24/12 (371 aplicada em HML e PROD):
- Todo lote faturado e vencido bloqueia o convênio, com ou sem boleto (371).
- O campo de desconto saiu do cadastro da empresa (a coluna continua no banco).
- NF-e do lote leva desconto, cupom e taxas; venda paga em mais de uma forma e sem nota própria fica fora do lote, com aviso, até o contador definir.

## Teste ponta a ponta em HML (24/12/2026)

- Empresa devendo: o banco recusa no fechamento (`convenio_bloqueado_inadimplencia`). O PDV só avisava no fim; corrigido em d15ee3ae (local).
- Venda de R$ 32,90 no convênio (sem nota no ato) e Lote 0008 de R$ 64,69 com NF-e 26 autorizada em homologação.
- Duas vendas pagas em cartão/PIX + convênio (R$ 42,39) ficaram fora do lote, com aviso.

## Cupom fiscal em "Ver vendas" (02/01/2027, em HML: cff256e6)

- Cada venda da lista mostra o cupom dela (`NFC-e 123`), "sem cupom fiscal" ou "na NF-e do lote". As notas são lidas só com uma lista aberta, desde a venda mais antiga dela, até 1.000.
- "Ver venda" abre número, série, situação, emissão, consumidor, protocolo, chave e o próprio cupom, lidos do XML guardado (`VendaDoConvenio.jsx`, ação `danfe`). Sem cupom próprio, mostra os itens e a NF-e do lote, se houver.
- `numero_cupom_fiscal` do título nunca é preenchido: o número vem da nota ligada (`nota_individual_id`).
- A 2ª via saía com a data do dia anterior e cupom "em emissão"; agora usa o momento da venda e o número da nota. Aberta pela venda, traz os itens.
- Sem migration.

## Cupom no relatório de fechamento (02/01/2027)

- Os dois impressos (Fechamento e Relatório) ganharam a coluna "Cupom fiscal"; as demais informações continuam iguais.
- `cuponsDoRelatorio` (`src/lib/convenioCupom.js`) lê as notas desde a venda mais antiga e confere pelos pedidos a venda sem nota ligada ao título. Venda faturada sem cupom próprio sai como "NF-e 26 (lote)".
- Se as notas não puderem ser lidas, o relatório sai com "com cupom fiscal" ou "não conferido", e a tela avisa.
- Na aba Relatório, o resumo separa "Já faturado" (e a parte já paga) de "TOTAL A FATURAR", e cada venda em lote sai marcada "já faturada" ou "paga". Sem venda faturada, o resumo é o de antes.
