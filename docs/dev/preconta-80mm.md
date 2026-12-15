# Pré-conta 80mm (layout limpo) — 14/12/2026

Branch `ui/preconta-80mm` (worktree `../pp-preconta-80mm`), a partir da `homologacao` em f294443d.

- `src/pages/pdv/pdvCuponsTermicos.js`: `htmlPreConta` e `htmlPreContaPorParte` usam o escopo `.pc`
  (sem faixa preta; títulos com linha fina; total em moldura; pago × em aberto no fim).
- `src/lib/fiscal/acbrEscPos.js`: o conversor da impressora agora mantém negrito/altura dupla nas
  linhas de duas colunas, quebra nome comprido, respeita `data-ind`, `.destaque` e `.grupo`.
  Vale para todos os cupons de 80mm.
- Corrigido: "a última parte paga" na divisão por pessoa somava a diferença em vez de subtrair.

Falta: conferir no papel (impressora real com ACBrMonitor/QZ Tray — nunca testado contra uma),
publicar em homologação e, depois, PROD pela tela.

## 15/12/2026 — prévia em tamanho real e botão Imprimir padrão

Branch `ui/preconta-modal-80mm` (worktree `../pp-preconta-modal`), a partir da `homologacao` em 11f3a9d0.

- A prévia do modal é a folha de 80mm (mesmo documento da impressão): sem rolagem dentro da folha,
  mesma margem na tela e no papel (4mm de cada lado, 72mm úteis). Vale para todos os cupons.
- "Pedido Nº" não quebra mais em duas linhas; o e-mail do responsável não sai mais como telefone da loja;
  o título "PEDIDO <cliente>" some quando só repetiria o "CLIENTE:" do fim.
- Padrão novo `.btn-imprimir` (`src/index.css`): azul-petróleo com ícone e texto brancos, em todos os
  botões principais de imprimir (inclusive PDV). Botões secundários de barra/contorno ficaram como estavam.

Falta: publicar em homologação, conferir no papel e PROD pela tela. Na impressora via ACBrMonitor o cupom
sai em texto (48 colunas), então não fica pixel a pixel igual à prévia; pela impressão do navegador, fica.
