# NF-e do convênio: frete, outras despesas e gorjeta

Atualizado em 02/01/2027.

## O que sai na nota
| Valor da venda | Na NF-e do fechamento do convênio |
|---|---|
| Taxa de entrega | `vFrete`, rateado nos produtos, com `modFrete` 3 (própria loja) ou 0 (terceiro), conforme a entrega da loja |
| Acréscimo com o motivo "Taxa de entrega" | igual à taxa de entrega |
| Acréscimo com outro motivo | `vOutro` |
| Taxa de serviço, opção "Outras despesas" | `vOutro` |
| Taxa de serviço, opção "Gorjeta em item próprio" | item `GORJETA (TAXA DE SERVICO)` até 10% de cada conta; o excedente vai em `vOutro` |

Os dados adicionais descrevem cada valor e onde ele está. Na NFC-e e na NF-e feita no caixa, a taxa de entrega continua em `vOutro`.
"Fora da nota" continua valendo para a taxa de serviço e para a de entrega.

## Item da gorjeta (Simples Nacional em SP)
CFOP 5949, NCM 99, cBenef SP019090, CSOSN 103 na NF-e e 900 na NFC-e; IBS/CBS com CST 410 e cClassTrib 410019.
Vale para toda nota da loja que marcar a opção. Regime normal, MEI e outros estados: a taxa vai em outras despesas.

Fontes: RICMS/SP art. 37, § 4º-A; RC 33566/2026, 32925/2025 e 29775/2024; NT 2023.003; tabela cBenef SP; LC 214/2025, art. 274.

## Confirmar com o contador e em homologação
- Se a loja cumpre os requisitos da exclusão (serviço opcional para o cliente, valor destinado aos funcionários).
- Grupo do Simples (`gTribSN`) zerado e `cAtivSN` 90 no item da gorjeta, com IBS/CBS ligado.

## Código
`src/lib/fiscal/gorjeta.js`, `vendaFiscal.js`, `nfeDaVenda.js`, `nfeXml.js`, `server/fiscal/dadosDaVenda.js`. Migration 423.
