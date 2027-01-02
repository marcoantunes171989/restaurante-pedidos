# Acessibilidade

Referência: WCAG 2.1, nível AA.

| Item | Regra |
|---|---|
| Contraste | 4,5:1 em texto; 3:1 em letra a partir de 24 px, ícone e borda de campo. Tabela em `COLOR_PALETTE.md` |
| Cor | Nunca é o único sinal: junto vai texto ou ícone |
| Teclado | Tudo que se clica funciona com Tab, Enter e Espaço, na ordem da leitura |
| Foco | Contorno visível de 2 px. Não remover `outline` sem colocar outro |
| Rótulo | Todo campo tem `label` ligado. O texto de exemplo não substitui o rótulo |
| Botão só com ícone | `aria-label` com a ação: "Editar mesa 4" |
| Títulos | Um `h1` por tela e níveis sem pular |
| Filtro e aba | `aria-pressed` ou `role="tab"` com `aria-selected` |
| Chave | `role="switch"` com `aria-checked` |
| Janela | `role="dialog"`, foco preso, Esc fecha, foco volta a quem abriu. `ModalCentral` já faz |
| Retorno de ação | Erro com `role="alert"`; sucesso com `role="status"` |
| Gráfico | Valor também em texto ou lista |
| Toque | Área mínima de 44 por 44 px |
| Movimento | Respeitar `prefers-reduced-motion` |

Os componentes de `COMPONENTS.md` já cumprem foco, rótulo e janela. Botão e campo feitos à mão precisam ser conferidos.
