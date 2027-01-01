# Cupons 80mm no padrão da pré-conta — 14/12/2026

Branch `ui/cupons-80mm` (worktree `../pp-cupons-80mm`), a partir de `ui/preconta-80mm` (297889b1).
Ela já contém a pré-conta: publicar esta branch leva as duas coisas.

- Todos os cupons de `pdvCuponsTermicos.js` (cliente, pagamento, cozinha, conferência, pré-conta,
  entrega/retirada, convênio, sangria e fita de fechamento) usam o mesmo cabeçalho, título,
  seções com linha fina, total em moldura e rodapé (escopo `.pc`).
- Um CSS só (`CSS_TERMICO`); o `CSS_RELATORIO_FECHAMENTO` (barras pretas) saiu.
- Saiu o quadrado "QR" do cupom do cliente: era um desenho, não um QR Code de verdade.
- `acbrEscPos.js`: tabela em colunas alinhadas, `.big` em linha simples, recuo (`data-ind`),
  espaço para assinatura (`.esp`) e quebra de texto comprido por palavra.

Em homologação desde 14/12 (77f7a1e1, com a correção de nome comprido); pré-conta conferida logado. Falta: imprimir em impressora real e PROD pela tela.
Já existia antes: a fita mostra "Atenção tesouraria:" sem nada embaixo quando há quebra sem aviso.

## Pagamento dividido com produto na pré-conta (14/12)

"Dividir a conta" gravava só o valor. Agora os modos por item / item compartilhado gravam o produto
(ou a fração), e partes iguais / percentual gravam a legenda da parte ("Parte 1 de 4", "30% da conta").
Vale para pagamentos lançados a partir de agora; os já gravados continuam "por valor". Sem migration.

Na tela "Dividir a conta", o produto já pago aparece riscado com "✓ Pago" e travado; o pago em parte
mostra "Já pago ⅓ · falta ⅔" e cobra só o que falta. Pagamento sem produto (valor, partes iguais) não marca item.

Comprovante completo e de retirada/entrega também detalham os pagamentos (hora, forma, quem/que parte,
produtos) quando há conta dividida ou pagamento parcial. Venda simples sai como antes.

A tela de dividir ganhou o campo "Nome de quem paga (opcional)". Corrigido junto: montarCtxConta descartava
`parcial`, então a pré-conta aberta por botão/F10 não mostrava o "JÁ PAGO" (só a prévia logo após "Pagar parte").

A tela "Pagamento concluído" lista quem pagou (nome/parte, forma e valor) quando há conta dividida ou parcial.

Histórico (Resultados › Pedidos e cupons › Pagamentos › detalhe): quadro "Quem pagou". Exige a migration 328 (só consulta); o nome e os
produtos das vendas fechadas direto só são gravados a partir desta versão. Parciais antigos já aparecem com a 328.

Teste de ponta a ponta em HML (14/12, venda 97, R$ 98,70 em 4 partes): pagamentos, caixa e histórico conferidos.
Achado e corrigido no teste: item pago em parte entrava inteiro e a sobra saía do mesmo produto de outro pedido.

Excel dos pagamentos: coluna "Quem pagou" (depois de "Formas"). Exige a migration 329 (só consulta).
