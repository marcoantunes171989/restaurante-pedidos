---
name: botao-verde-degrade
description: Botão VERDE de confirmação do Pedido Prime (classe .btn-verde): liso, texto branco, só para ação que conclui com sucesso (marcar pronto, retirada, entregue, dar baixa). Use ao criar ou alterar botão verde, ou quando pedirem "botão verde", "confirmar", "marcar pronto", "retirada", "entregue", "botão de sucesso". Padrão completo em docs/design-system/.
---

# Botão verde de confirmação (`.btn-verde`)

O nome da skill é histórico: o botão é **liso, sem degradê e sem sombra**. A cor sai da classe `.btn-verde`
(`src/index.css`), com texto branco; o tom oficial está em `docs/design-system/COLOR_PALETTE.md`.

- **Usar** em ação que conclui com sucesso: marcar pronto, retirada, entregue, dar baixa.
- **Não usar** na ação principal da tela, que é petróleo (`PrimeButton` ou `.btn-petroleo`), nem em selo, ponto, barra ou texto.
- Manter `text-white` no botão. Não somar `hover:brightness-*`: a classe já trata passar o mouse e pressionar.
- Desligado fica cinza com o texto legível.
- Faixa de situação que não é clicável: `aria-disabled="true"`, para não reagir ao mouse.
