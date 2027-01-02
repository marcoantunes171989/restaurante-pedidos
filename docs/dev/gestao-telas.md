# Gestão: as telas (layout aprovado em 01/01/2027)

Permissões não mudaram e não há migration nova. Tudo em `src/pages/admin/gestao/`.

| Menu | Id | Arquivo |
|---|---|---|
| Produtos | `products` | `Produtos.jsx`, vendas e estoque em `vendas.js`. O cadastro completo segue no `ProdutoAdminModal` (`App.jsx`) |
| Categorias | `categorias` | `Categorias.jsx` |
| Promoções | `promocoes` | `Promocoes.jsx`, situação e validação em `promocoes.js` |
| Cupons | `cupons` | `Cupons.jsx` |
| Clientes (era Clientes / CRM) | `crm` | `Clientes.jsx`, contas em `clientes.js`, mensagens em `Campanha.jsx` |
| Fidelidade | `fidelidade` | `Fidelidade.jsx`, histórico em `../fidelidade/` |
| Cardápio QR | `cardapioqr` | `CardapioQr.jsx` |
| Cardápio Externo | `cardapioext` | `CardapioExterno.jsx`, QR e impressão em `qrDasMesas.js` |
| Entregadores | `entregadores` | `Entregadores.jsx`, mapa, alertas e trajeto em `../entregadores/` |
| iFood | `ifood` | `Ifood.jsx`. O caixa continua com o `CartaoIfood` |

Peças comuns: `PecasDeCadastro.jsx` e `estilos/cadastro.css`, em `src/components/painel/`, por cima das de Operação (`docs/dev/operacao-telas.md`).

## Regras
- **Ids não mudaram**: só o nome no menu.
- **Ajuste rápido do produto** (`ajustarProduto`) grava só o campo mudado. O estoque nunca vai junto sem ter sido alterado, para não apagar a baixa de uma venda feita no mesmo instante.
- **Estoque acabando**: no mínimo cadastrado, ou com menos de 7 dias pela venda dos últimos 30. **Margem baixa**: abaixo de 50%.
- **Impressora**: produto, depois setor, depois categoria. A da categoria é obrigatória.
- **Clientes**: fiel com 5 pedidos ou R$ 200,00 no período; sumiu depois de 30 dias; demorando quando passa de 1,5 vez o costume. Os três primeiros números a empresa muda em "Mudar as regras" (`config_crm`).
- **Cardápio externo**: horário e modo de uso continuam no Cadastro da Empresa, em Operação.
- **Campanha** não envia nada sozinha: a pessoa liga a automática ou abre uma conversa por vez.

Dados de exemplo para abrir as telas sem banco: `e2e/gestao-exemplo.mjs`. Testes: `gestao.test.jsx`.
