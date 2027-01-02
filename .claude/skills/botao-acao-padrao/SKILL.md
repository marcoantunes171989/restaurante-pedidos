---
name: botao-acao-padrao
description: Padrão OFICIAL do botão de AÇÃO principal (CTA de cabeçalho "Cadastrar/Novo…") do restaurante-pedidos (Pedido Prime). Petróleo com texto branco, SEM sombra/glow, fonte no padrão do sistema (13px, 14px no toque, semibold), cantos e padding padronizados. É o componente PrimeButton. Use SEMPRE que criar/alterar um botão de ação de cabeçalho ("Cadastrar X", "Novo Y", "+ …") ou padronizar botões entre telas. Gatilhos: "botão cadastrar", "botão novo", "CTA", "sombra do botão", "remover sombra/glow", "diminuir a fonte do botão", "padronizar botão", "botão do cabeçalho". Trabalha com identidade-visual, botao-laranja-degrade, tipografia-clean e escala-de-fontes.
---

# Botão de ação padrão (PrimeButton)

> **Design System oficial (26/12/2026), vale acima de qualquer trecho antigo desta skill:**
> ação principal = petróleo `#012E46` com texto e ícone brancos, em **todo** o sistema;
> laranja `#F38525` = destaque e atenção, em ícone, borda e fundo, **nunca texto sobre fundo claro**
> (2,56:1; use petróleo). Padrão completo em `docs/design-system/`.
> **Transição:** telas que ainda têm botão laranja mudam na etapa da própria tela, sempre fundo
> **e** texto juntos (cozinha e tablet da mesa já mudaram). Não trocar só o token
> `--pp-primary` do `:root`: o texto petróleo sumiria sobre fundo petróleo.

O CTA de cabeçalho ("Cadastrar mesa", "Cadastrar categoria", "Novo lançamento",
"Criar setor"…) é **um só padrão** em todo o admin, via o componente
`PrimeButton` (`src/components/Prime.jsx`). Clean, sem peso visual extra.

## Regras

- **Cor:** petróleo `#012E46`, texto e ícone **brancos**. Laranja com texto petróleo só na
  variante de destaque.
- **SEM sombra/glow:** nada de `shadow-lg shadow-[#F38525]/40`. A ênfase vem da
  COR, não de sombra. (Era o "sobre"/glow que pesava o botão.)
- **Fonte:** 13px (14px no toque), peso 600 (ver escala-de-fontes; aplicada por `src/styles/tipografia.css`).
  Nunca `text-sm font-bold`/`font-black`.
- **Forma:** `rounded-xl px-4 py-2.5`, `inline-flex items-center gap-2`,
  `active:scale-95`, `disabled:opacity-40`.
- **Variantes:** `blue` (padrão) = petróleo, ação principal; `destaque` = laranja com texto petróleo,
  só para ação que precisa chamar atenção; `ghost` = branco com borda e texto petróleo (secundário);
  `danger` = branco com borda e texto vermelhos.
- **Processando:** `carregando={salvando}` mostra o giro e bloqueia o clique. Não trocar por emoji.

## Uso (copie/cole)

```jsx
import { PrimeButton } from "../../components/Prime";
// no cabeçalho da tela (PageHeader acao), sempre no topo à direita:
<PageHeader … acao={<PrimeButton onClick={abrirModal}><span className="text-lg leading-none">+</span> Cadastrar X</PrimeButton>} />
```

Não monte botão de ação à mão: use sempre o `PrimeButton`.

## Padrão de tela (cadastro em modal)

O botão de cadastro fica **no topo direito** do cabeçalho e **abre um modal**
sobre a tela (não um formulário fixo numa coluna). Ver telas de **Mesas** e
**Setores de Produtos** como referência. Mantém a tela de listagem limpa e o
cadastro padronizado.

## Já aplicado

- `PrimeButton` (todos os CTAs de cabeçalho do admin) — sem sombra, 13px semibold.
- Telas Mesas e Setores de Produtos: botão no topo direito + cadastro em modal.

> Fonte das cores: identidade-visual. Peso/tamanho: tipografia-clean +
> escala-de-fontes. Esta skill define a FORMA/uso do botão de ação.
