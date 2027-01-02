---
name: botao-laranja-degrade
description: Padrão OFICIAL dos botões laranja do projeto restaurante-pedidos — laranja sólido #F38525 com texto/ícone #012E46 e hover por opacidade. A ação principal é petróleo; o botão laranja é só para destaque (variante `destaque`) e para telas ainda não migradas. Usa a utility `.btn-laranja` (definida em src/index.css). Use SEMPRE que criar/alterar um botão laranja, um chip/segmented ativo, ou quando pedirem "botão laranja", "degradê", "cor do botão", "laranja claro/gourmet", "botão premium", "hover do botão", "ao selecionar". Trabalha com identidade-visual, padronizar-cores-pedido-prime e responsabilidade-qualidade.
---

# Botão laranja oficial (`.btn-laranja`)

> **Design System oficial (26/12/2026), vale acima de qualquer trecho antigo desta skill:**
> ação principal = petróleo `#012E46` com texto e ícone brancos, em **todo** o sistema;
> laranja `#F38525` = destaque e atenção, em ícone, borda e fundo, **nunca texto sobre fundo claro**
> (2,56:1; use petróleo). Padrão completo em `docs/design-system/`.
> **Transição:** tablet, cozinha e telas do cliente que ainda têm botão laranja mudam na etapa da
> própria tela, sempre fundo **e** texto juntos. Não trocar só o token `--client-primary` ou
> `--pp-primary` do `:root`: o texto petróleo sumiria sobre fundo petróleo.

Paleta vigente (`padronizar-cores-pedido-prime`):

- Fundo: `#F38525`
- Texto/ícone: `#012E46` (nunca branco sobre laranja)
- Hover/foco: opacidade da cor oficial (sem matiz nova / sem degradê colorido)

```css
.btn-laranja {
  background-image: none;
  background-color: #F38525;
  color: #012E46;
}
```

Em **todo o sistema**, a ação principal é petróleo `#012E46` com
texto branco — ver skill `admin-acao-petroleo`.
