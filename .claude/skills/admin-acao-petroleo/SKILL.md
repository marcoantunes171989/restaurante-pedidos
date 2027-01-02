---
name: admin-acao-petroleo
description: Cor de AÇÃO do Pedido Prime = azul-petróleo (#012E46) com texto e ícone brancos, em todo o sistema; laranja só para destaque. Use ao criar ou alterar botão, filtro, aba, ícone ou CTA, ou quando pedirem "botão azul", "azul petróleo", "trocar laranja por petróleo", "padronizar os botões". Padrão completo em docs/design-system/.
---

# Cor de ação = petróleo

Padrão em `docs/design-system/COLOR_PALETTE.md` e `COMPONENTS.md`. Aqui, só o que é próprio do código.

- Ação, filtro marcado, aba e seleção: fundo `#012E46` com texto e ícone brancos, em **todo** o sistema.
- Laranja `#F38525`: destaque e atenção, em borda, fundo, ponto ou ícone. Nunca texto sobre fundo claro.
- Usar `PrimeButton`, `FilterChip` ou a classe `btn-petroleo`. Não criar CSS de botão por tela.
- **Não há mais troca de cor por CSS:** o laranja escrito no código aparece laranja.
- No painel e no caixa `--pp-primary` é petróleo; no `:root` ainda é laranja. Tela que ainda tem botão laranja muda na
  etapa dela, sempre fundo **e** texto juntos. Trocar só o token do `:root` faria o texto petróleo sumir.
