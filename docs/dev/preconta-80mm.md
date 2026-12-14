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
