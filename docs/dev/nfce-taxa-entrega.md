# NFC-e: taxa de entrega na nota

Atualizado em 23/12/2026.

## Problema
Venda de entrega com taxa ficava em "Venda sem nota fiscal":
`Taxa de entrega sem regra fiscal definida`. Não era rejeição da SEFAZ: a trava era do próprio
sistema (antes de reservar número), porque o campo "Taxa de entrega na nota" da loja estava vazio.

## Como ficou
| Escolha da loja | O que sai na nota |
|---|---|
| Nenhuma (padrão) | Outras despesas (`vOutro`), rateada nos itens |
| Outras despesas | Igual ao padrão |
| Fora da nota | Nota só com os itens; a taxa sai do pagamento fiscal |

Campo: Parâmetros › Emissão › Pagamentos e nota › Entrega a domicílio na NFC-e.

## Base do padrão
LC 87/1996, art. 13, § 1º, II, "b": integra a base do ICMS o frete feito pelo próprio remetente, ou por
sua conta e ordem, cobrado em separado
(https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp87.htm).

## Confirmar com o contador
- Entrega cobrada e feita por marketplace (ex.: iFood entregando): pode caber "Fora da nota".
- A taxa de serviço (gorjeta) **não** mudou: continua exigindo a escolha da loja.

## Onde está no código
- `src/lib/fiscal/vendaFiscal.js` (montagem da nota)
- `src/lib/fiscal/entregaNfce.js` (`normalizarEntregaNfce`)
- `src/components/admin/fiscal/EntregaNfceConfig.jsx` (tela)
- Testes: `src/lib/taxaEntrega.test.js`, `server/fiscal/entregaNfce.test.js`

Sem migration e sem mudança no banco. A venda que já está em "Venda sem nota fiscal" é emitida pelo
botão **Emitir agora**, depois de recarregar o site com a versão nova.
