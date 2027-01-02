# Paleta oficial — Pedido Prime

> **Design System oficial (26/12/2026), vale acima de qualquer trecho antigo desta skill:**
> ação principal = petróleo `#012E46` com texto e ícone brancos, em **todo** o sistema;
> laranja `#F38525` = destaque e atenção, em ícone, borda e fundo, **nunca texto sobre fundo claro**
> (2,56:1; use petróleo). Padrão completo em `docs/design-system/`.
> **Transição:** telas que ainda têm botão laranja mudam na etapa da própria tela, sempre fundo
> **e** texto juntos (cozinha e tablet da mesa já mudaram). Não trocar só o token
> `--pp-primary` do `:root`: o texto petróleo sumiria sobre fundo petróleo.

Resumo de `docs/design-system/COLOR_PALETTE.md`, que vence em caso de divergência. Usado pela skill `padronizar-cores-pedido-prime`. Hexes abaixo são
**obrigatórios**; qualquer azul ou laranja fora destes valores é divergente.

## Cores de marca

| Papel | Hex | Uso |
|---|---|---|
| Azul-petróleo | `#012E46` | Ação principal, institucional, navegação, texto sobre laranja, cabeçalhos, dados |
| Laranja | `#F38525` | Destaque e atenção |
| Texto principal | `#111111` | Títulos, dados, conteúdo (`--pp-text`) |
| Texto auxiliar | `#6B7280` | Descrições (`--pp-text-muted`) |
| Borda | `#D1D5DB` | Bordas e divisórias (`--pp-border`) |
| Fundo de tela | `#FFFFFF` | Fundo geral das telas (branco) |
| Texto sobre petróleo | `#FFFFFF` | Único caso permitido de texto branco (sobre `#012E46`) |
| Texto sobre laranja | `#012E46` | Texto/ícone em botões e chips laranja |

## Regras de contraste

1. Texto branco **somente** sobre `#012E46`.
2. Sobre `#F38525`, texto e ícones usam `#012E46` (não branco).
3. Quadros brancos; página em branco ou `#F6F8F9` no visual de referência.
4. Laranja marca destaque e atenção; seleção é petróleo.
5. Gráficos: `#012E46`, `#D3E0E7` e, para atenção, `#F38525`; diferenciação extra
   via rótulos, padrões ou marcadores — não com novas matizes.

## Estados (hover, foco, sucesso, alerta, erro)

Sucesso, erro, atenção e informação usam os tokens de situação de
`docs/design-system/COLOR_PALETTE.md`. Nos demais estados, não introduzir matiz nova. Preferir, nesta ordem:

- borda ou sublinhado na cor oficial;
- opacidade da cor oficial (hover/foco), desde que o fundo resultante **não**
  vire uma cor persistente diferente da paleta;
- cinzas neutros funcionais (bordas, desabilitado, texto secundário).

Estados normativos externos (ex.: semáforo de pagamento exigido por
regulamentação) são exceção documentada — não viram tokens de marca.

## O que substituir

| Divergente | Substituir por |
|---|---|
| Qualquer azul de marca/UI (ex.: `#0F4C5C`, `#17667A`, `#2E5FA8`, `rgb(15,76,92)`) | `#012E46` |
| Qualquer laranja de marca/UI (ex.: `#E67E22`, `#D06E1A`, `#EC8B3E`, `#F2994A`) | `#F38525` |
| Fundos “off-white” de tela que substituam o branco | `#FFFFFF` |

Não fazer substituição cega de cinzas (`#E5E7EB`, `#6B7280`, etc.): normalizar
pelo papel semântico (borda, muted, disabled).

## Exceções permitidas (documentar)

- Conteúdo do usuário (fotos de pratos, logos de loja).
- Mídia e logos de terceiros (`src/assets/react.svg`, `vite.svg`, ícone WhatsApp `#10B981`).
- Situação de pedido e pagamento: pelos tokens de situação. Códigos antigos de verde e vermelho saem na etapa dos componentes.

## Tokens sugeridos (CSS)

```css
--pp-petroleo: #012E46;
--pp-laranja: #F38525;
--pp-fundo: #FFFFFF;
--pp-on-petroleo: #FFFFFF;
--pp-text: #111111;
--pp-border: #D1D5DB;
```

Aliases semânticos (`--pp-primary`, `--pp-info`, etc.)
devem apontar para estes valores — não para hex legados.
