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
