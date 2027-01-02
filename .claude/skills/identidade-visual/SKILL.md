---
name: identidade-visual
description: Paleta de cores OFICIAL e regras de identidade visual do projeto restaurante-pedidos (Pedido Prime). Use SEMPRE que for criar, ajustar ou revisar qualquer coisa visual — telas, componentes, botões, fundos, ícones, textos, gráficos, e-mails, landing, PWA. Gatilhos: "cor", "cores", "paleta", "tema", "estilo", "identidade", "marca", "design", "UI", "layout", "botão", "fundo", "mude a cor", "deixe bonito", "redesenha", "visual". Esta é a fonte única de verdade das cores — aplique-a em todo o projeto daqui pra frente.
---

# Identidade visual — Paleta OFICIAL (Pedido Prime)

> Fonte única: `docs/design-system/COLOR_PALETTE.md`. Se algo aqui divergir, vale o documento.

> **Design System oficial (26/12/2026), vale acima de qualquer trecho antigo desta skill:**
> ação principal = petróleo `#012E46` com texto e ícone brancos, em **todo** o sistema;
> laranja `#F38525` = destaque e atenção, em ícone, borda e fundo, **nunca texto sobre fundo claro**
> (2,56:1; use petróleo). Padrão completo em `docs/design-system/`.
> **Transição:** telas que ainda têm botão laranja mudam na etapa da própria tela, sempre fundo
> **e** texto juntos (cozinha e tablet da mesa já mudaram). Não trocar só o token
> `--pp-primary` do `:root`: o texto petróleo sumiria sobre fundo petróleo.

Esta é a **paleta oficial vigente**. A partir de agora, **todo trabalho visual usa estas
cores**. Para auditoria e substituição em massa, use a skill
**`padronizar-cores-pedido-prime`** (`references/paleta.md` +
`scripts/audit_palette.py`).

## Posicionamento da marca
Paleta para transmitir **confiança, praticidade e eficiência**, unindo
**tecnologia** com o **universo da alimentação**:
- 🟧 **Destaque / atenção** → laranja `#F38525`
- 🔵 **Ação / institucional** → azul-petróleo `#012E46`

## Paleta

| Cor | Hex | Papel | Uso |
|---|---|---|---|
| 🟧 **Laranja** | `#F38525` | **Destaque** | Atenção, ícone, ponto, borda, fundo |
| 🔵 **Azul-petróleo** | `#012E46` | **Principal / ação** | Botão principal, navegação, cabeçalhos, dados, texto sobre laranja |
| ⬜ **Branco** | `#FFFFFF` | **Superfície** | Quadros, campos e janelas; página em branco ou `#F6F8F9` no visual de referência |
| ⬛ **Preto** | `#111111` | **Texto** | Títulos, dados, conteúdo |
| ▫️ **Cinza secundário** | `#6B7280` | **Apoio** | Descrições e textos auxiliares (sobre fundo tingido, `--pp-text-muted`) |
| ▫️ **Cinza borda** | `#D1D5DB` | **Bordas** | Bordas, divisórias, contorno de campo |

## Contraste (obrigatório)
- Texto **branco** somente sobre `#012E46`.
- Texto/ícone sobre `#F38525` → `#012E46` (não branco).
- Gráficos → petróleo e `#D3E0E7`; laranja só para atenção (skill `destaque-laranja-claro`).

## Laranja ÚNICO (decisão do dono — 07/12/2026, revista em 26/12/2026)
Existe **um só laranja** no sistema: `#F38525`. Vale para ícone, ponto, borda e fundo.
Como **texto sobre fundo claro** ele não é usado: a letra vai em petróleo `#012E46`.
Exceção: a marca "PRIME" (classe `pp-marca`).
- **Proibido** criar tons escurecidos/cobre/âmbar-laranja para "dar
  contraste" (ex.: `#8A4A10`, `#B45309`, `#B8590C`, `#9A4B0C`, `#C1670B`,
  `#B5561A`, `#A9480A`, `#F7A866`, `#FFC98A`) — todos foram trocados por
  `#F38525`. Precisa de leitura? Texto em petróleo sobre fundo suave
  (`#F38525` com 8–15% de opacidade), nunca outro tom de laranja.
- Os tokens de texto do cardápio (`--client-copper-text`, `--client-promo-price`,
  `--client-preparing-text`) ainda usam `#A84A05`: mudam na etapa do cardápio.

## Estados e situações
- Passar o mouse, foco e desligado: opacidade das cores oficiais ou cinza neutro, sem cor nova.
- Sucesso, erro, atenção e informação têm cores próprias, só para situação e sempre com texto ou ícone. Usar os tokens
  `--pp-success`, `--pp-danger`, `--pp-warning` e `--pp-info`; valores na tabela do documento.

## Tokens CSS sugeridos
```css
--pp-petroleo: #012E46;
--pp-laranja: #F38525;
--pp-fundo: #FFFFFF;
--pp-on-petroleo: #FFFFFF;
--pp-text: #111111;
--pp-border: #D1D5DB;
```
Aliases (`--pp-primary`, `--pp-info`, `--client-primary`, etc.) devem apontar
para estes valores (`--client-*` na etapa do cardápio e do tablet).

## Ao trabalhar
1. Consulte esta paleta (e `padronizar-cores-pedido-prime/references/paleta.md`).
2. Priorize tokens centrais em `src/index.css` / `tailwind.config.js`.
3. Rode `python3 .claude/skills/padronizar-cores-pedido-prime/scripts/audit_palette.py .`
4. Combine com **designer-grafico-senior** para layout/tipografia.
