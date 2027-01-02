---
name: manutencao-de-telas
description: Manutenção sistemática de TODAS as telas do projeto restaurante-pedidos (Pedido Prime) — faz uma VARREDURA tela a tela e APLICA o padrão visual oficial (docs/design-system: ação em petróleo #012E46 com texto branco, laranja #F38525 só como destaque), corrige divergências e valida sem quebrar. Use quando pedirem "manutenção nas telas", "varredura", "padronize todas as telas", "revise o sistema inteiro", "aplique o padrão em tudo", "passe em todas as telas", ou ao finalizar um rebrand/consolidação de paleta. Orquestra as skills identidade-visual, botao-colorido-texto-branco, botao-laranja-degrade, botao-verde-degrade, responsabilidade-qualidade, compatibilidade-dispositivos, preview-navegavel, testes-apos-execucao e finalizar-tarefa-local.
---

# Manutenção de telas — varredura + padronização do sistema inteiro

Esta skill é o **procedimento oficial** para passar por **todas as telas** do projeto,
identificar o que está fora do padrão e **aplicar a correção com segurança**, sem quebrar
responsividade nem comportamento. É a "faxina visual" sistemática do Pedido Prime.

Ela **não substitui** as skills de detalhe — ela as **orquestra**. A fonte de verdade das
cores é sempre `docs/design-system/COLOR_PALETTE.md`. Redesenho só com mockup aprovado pelo dono.

## Padrão-alvo (resumo — detalhe em `identidade-visual`)
- 🔵 **Azul petróleo `#012E46`** = AÇÃO principal (texto branco), seleção e institucional. Botão `.btn-petroleo`.
- 🟧 **Laranja `#F38525`** = destaque, atenção e OFERTA: fundo, borda ou ícone, nunca texto sobre claro. Tokens `--pp-destaque` e `--client-offer`.
- 🟩 **Verde** = só sucesso/confirmação. Botão `.btn-verde`.
- ⬜ Fundo claro; quadros brancos; ▫️ bordas `#D1D5DB`; ⬛ texto `#111111`.
- **Contraste:** sobre petróleo, texto branco; sobre laranja, texto petróleo (skill `botao-colorido-texto-branco`).
- **Botões:** ação usa `.btn-petroleo`; verde de sucesso usa `.btn-verde` (liso + texto branco).

## Inventário de telas (percorra TODAS)
Trabalhe por grupos, uma tela por vez. Sugestão de ordem:

1. **Entrada / hub:** `src/login/` (LoginPage e painéis), tela de **seleção de módulos** (hub em `App.jsx`), `blocked`/aviso de pagamento.
2. **Painel administrativo (menu):** Dashboard, Mesas, Comandas, Produtos, e demais seções do `AdminView` (em `App.jsx`). Filtros usam `FilterChip` (fonte única) — confira que o selecionado é petróleo.
3. **Módulo cliente / tablet:** `CardapioPublico.jsx` e `src/components/tablet/*` (cardápio, carrinho, checkout, acompanhamento).
4. **Operacional (celular):** `src/pages/CentralDe*/Da*/Do*.jsx` + `src/components/Operational*` e `src/components/orders/*` (Pedidos, Cozinha, Bar, Caixa/PDV e checkout).
5. **Marketing:** `src/landing/*` — **surface à parte, tema escuro premium proposital**. Só ajuste sob pedido explícito (ver Exceções).

> `App.jsx` é um monólito grande: navegue por âncoras (`activeTab`, `adminSection`, rótulos das abas) em vez de ler tudo.

## Como varrer cada tela (checklist)
Para **cada** tela:
1. **Localize as cores** com busca de hex/classes fora da paleta:
   - Laranjas/dourados fora do padrão: `#C9501F`, `#E8622C`, `#F38525`, `#012E46`, `#F38525`, `#f38525`, `#f38525`, classes `gold-*`, `amber-*` usadas como **ação** (não como status).
   - Azuis genéricos como institucional: `blue-500/600/700`, `#0d1b2a` usados onde deveria ser petróleo `#012E46`.
2. **Classifique cada ocorrência** antes de trocar (isto é o passo que evita estragos):
   - É **ação/seleção**? → petróleo `#012E46`, texto branco.
   - É **navegação/institucional**? → petróleo `#012E46`, texto branco.
   - É **sucesso**? → verde. É **oferta**? → laranja (`--client-offer`).
   - É **status/semântico** (aviso, preparando, erro) ou **exceção intencional**? → **NÃO troque** (ver Exceções).
3. **Aplique** preferindo tokens (`var(--pp-primary)`, `var(--pp-*)`) e utilities (`.btn-petroleo`, `.btn-verde`); só use hex literal quando precisar de opacidade (`bg-[#F38525]/10`).
4. **Garanta contraste:** petróleo → texto branco; laranja → texto petróleo.
5. **Confira responsividade** (celular → tablet → desktop) — nada pode quebrar. Use `compatibilidade-dispositivos`.
6. **Preview** quando a mudança for visível (`preview-navegavel`): renderize e confira antes de seguir.

## Exceções — NÃO padronizar (senão você destrói decisões deliberadas)
- **Módulo Cozinha:** tint **dourado** (`#F38525`/`#F4D27A`/`#FFF7E0`) é a **identidade de cor operacional** da Cozinha, para distingui-la do laranja de Pedidos. Mantém-se.
- **Âmbar de aviso / status "Preparando":** `#F38525`/`--pp-warning` é **semântico** (alerta/em produção), não é ação. Mantém-se.
- **Verde/vermelho semânticos:** sucesso/erro seguem o padrão de status — mas não vire "ação".
- **Landing de marketing (`src/landing/*`):** tema escuro com acentos dourados "premium" **proposital**. Só mexa sob pedido explícito do usuário.
- **Acento "Prime" premium:** o dourado assinatura da marca (quando usado como identidade, não como status/ação) é preservado — confirme com `identidade-visual`.

Na dúvida entre "é exceção?" ou "é divergência?": **não troque e registre no chat** para o usuário decidir.

## Validação (obrigatória antes de publicar)
1. `npm run build` (verde) e `npm run lint` (0 `no-unused-vars` novos).
2. Testes: `npm test` (suíte passando).
3. Confirme no CSS/preview que os hex fora do padrão sumiram das telas alteradas
   (ex.: buscar `#C9501F`/`#E8622C`/`#F38525` e não achar no que você tocou).
4. Rode `responsabilidade-qualidade` + `testes-apos-execucao`.

## Fechamento
- Um **commit por grupo de telas** (ou por tela grande), mensagem descritiva em PT-BR.
- Ao concluir, use `finalizar-tarefa-local` (lint, build, testes e commit local). Publicar só com autorização.
- **Registre no chat** o que mudou por tela e o que foi **preservado por ser exceção**, para o usuário ter rastro da varredura.

## Princípio
Padronizar é **classificar antes de trocar**. Melhor deixar uma cor no lugar e perguntar do
que pintar de laranja um status semântico. A meta é: **um único laranja de destaque, um único
azul petróleo de ação e um único verde de sucesso** — sem apagar as cores que
carregam significado (status) ou identidade de módulo (Cozinha) e sem quebrar nenhuma tela.
