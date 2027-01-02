---
name: superficies-brancas-admin
description: Fundos, quadros e cartões do painel do Pedido Prime — página clara, quadro branco, sem sombra; diferença entre o visual de referência e o anterior. Use quando uma caixa destoar do fundo ou pedirem "fundo branco", "tirar a cor de fundo", "cartão", "elegante", "igual ao Dashboard". Padrão completo em docs/design-system/.
---

# Fundos e quadros do painel

Padrão em `docs/design-system/DESIGN_SYSTEM.md`. Há dois visuais enquanto as telas são redesenhadas:

| | Visual de referência | Visual anterior |
|---|---|---|
| Módulos | Visão Geral, WhatsApp, Operação, Gestão | Os demais, até a etapa de cada um |
| Página | `#F6F8F9` | Branca |
| Quadro | Branco, sem borda, canto de 18px | Branco, borda `--pp-border`, canto de 12px |
| Bloco interno | `#F0F4F6` | Branco com borda |

- **Sem sombra** em quadro, cartão e chip, nos dois. Sombra só em menu, aviso e janela.
- Não misturar os dois na mesma tela. Ajuste pontual segue o visual que a tela já tem.
- Não pintar de branco o esqueleto de carregamento nem o trilho de barra: eles somem.
- `src/index.css` já pinta de branco o `bg-[var(--pp-bg)]` e o branco translúcido antigo dentro do painel.
