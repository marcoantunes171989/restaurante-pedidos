# Cores

Fonte única no código: o `:root` de `src/index.css`. Não criar outra lista de cores, nem no `tailwind.config.js`.

## Identidade

| Cor | Código | Token | Uso |
|---|---|---|---|
| Azul-petróleo | `#012E46` | `--pp-petroleo` | Ação principal, menu, seleção, título, dado |
| Laranja | `#F38525` | `--pp-laranja`, `--pp-destaque` | Destaque e atenção: ícone, ponto, borda, fundo |
| Preto | `#111111` | `--pp-text` | Texto |
| Branco | `#FFFFFF` | `--pp-surface`, `--pp-fundo` | Quadros, campos, janelas |
| Cinza de apoio | `#6B7280` | `--pp-text-muted` (`#5B6577`) | Texto secundário |
| Borda | `#D1D5DB` | `--pp-border` | Borda e divisória |
| Superfície | `#F8FAFC` | sem token ainda | Área secundária |
| Cinza claro | `#F3F4F6` | sem token ainda | Agrupamento |

O token do cinza de apoio é mais escuro que `#6B7280` de propósito: sobre `#F3F4F6` o oficial dá 4,39:1, abaixo do mínimo.

O visual de referência usa ainda `#F6F8F9` (página), `#D3E0E7` (barra não escolhida) e `#F0F4F6` (bloco interno). Não
criar outros tons.

## Situação

| Situação | Cor | Token | Letra sobre o fundo suave |
|---|---|---|---|
| Sucesso | `#15803D` | `--pp-success` | `--pp-success-text` `#166534` |
| Erro | `#DC2626` | `--pp-danger` | `--pp-danger-text` `#B91C1C` |
| Informação | `#2563EB` | `--pp-info` | `--pp-info-text` `#1D4ED8` |
| Atenção | Laranja da marca `#F38525` | `--pp-warning` | `--pp-warning-text` petróleo |

Decisão do dono em 01/01/2027. O laranja da marca é o único laranja do sistema: `#D97706` não é usado.

- Sobre branco, a letra usa a cor cheia. Sobre o fundo suave (`--pp-*-soft`), usa o token `-text`, porque ali a cor cheia
  fica abaixo de 4,5:1. Borda: `--pp-danger-border` e `--pp-success-border`.
- Informação é só aviso informativo. Pedido recebido e conta em aberto são andamento: petróleo (`--pp-petroleo-soft`).
- Sempre pelo token. O código da cor só entra em desenho que não lê token (mapa, `canvas`, série de gráfico) e em classe
  com opacidade (`bg-[#DC2626]/10`).
- O cardápio e o tablet do cliente usam os mesmos valores em `--client-success` e `--client-error`.
- Ficaram de fora: impressão, site, cores das etapas do funil e a cor de cada módulo no celular do garçom.

Cor de situação nunca é decoração e vem sempre com texto ou ícone.

## Contraste

Mínimo de 4,5:1 em texto e 3:1 em letra a partir de 24 px, ícone e borda de campo.

| Combinação | Contraste | Pode |
|---|---:|---|
| Branco sobre petróleo | 14,18 | Sim |
| Petróleo sobre laranja | 5,53 | Sim |
| Sucesso `#15803D` sobre branco | 5,02 | Sim |
| Erro `#DC2626` sobre branco | 4,83 | Sim |
| Laranja sobre branco | 2,56 | Nunca em texto |

- Sobre petróleo, letra branca. Sobre laranja, letra petróleo.
- A marca "PRIME" em laranja usa a classe `pp-marca` e é a única exceção.

## Não fazer

- Cor própria por módulo.
- Outro tom de laranja ou de azul para resolver contraste.
- Degradê ou sombra pesada.
- `var()` com opacidade do Tailwind (`bg-[var(--pp-x)]/20`): a classe é descartada sem erro. Use `bg-[#F38525]/20` ou o
  token `-soft`.
- Trocar só o `--pp-primary` do `:root`: ele ainda é laranja fora do painel e do caixa. A troca é por tela, fundo e texto juntos.
