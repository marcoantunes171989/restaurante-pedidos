# Design System do Pedido Prime

Padrão visual único e permanente. Vale para toda tela, janela, componente ou relatório, novo ou alterado, sem precisar
ser pedido de novo. Decisões do dono em 01/01/2027.

| Assunto | Documento | No código |
|---|---|---|
| Cores | `COLOR_PALETTE.md` | `:root` de `src/index.css` |
| Letras | `TYPOGRAPHY.md` | `src/styles/tipografia.css`, `conforto.css` |
| Componentes | `COMPONENTS.md` | `src/components/` |
| Tamanhos de tela | `RESPONSIVE_GUIDELINES.md` | `src/styles/conforto.css` e o CSS de cada módulo |
| Uso e textos | `UI_UX_GUIDELINES.md` | |
| Acessibilidade | `ACCESSIBILITY.md` | `src/styles/contraste.css` |
| Situação de cada tela | `INVENTARIO_TELAS.md` | `src/app/menuDoAdmin.jsx` |

**Se houver conflito:** esta pasta vence skills e documentos antigos. Se esta pasta e o código divergirem, não escolha:
avise o dono.

## Princípios

1. **Evoluir, não recriar.** A mudança visual não altera regra de negócio, dado, permissão, rota nem texto fora do pedido.
2. **Petróleo age, laranja chama atenção.** O laranja nunca disputa com a ação principal.
3. **O mais importante primeiro.** Uma ação principal por tela; um número principal por quadro.
4. **Reutilizar.** Procurar em `COMPONENTS.md` antes de criar.
5. **Sem recurso fictício.** Nada de botão sem função nem de número de exemplo apresentado como real.

## Visual de referência

Aprovado entre 31/12/2026 e 01/01/2027. Referências: Dashboard, Resultados, Mesas e Produtos.

- Página em cinza muito claro (`#F6F8F9`) e quadros brancos, sem borda e sem sombra, com canto de 18 px.
- Números no topo que também filtram a lista.
- Busca, filtros, Excel e PDF no cabeçalho do quadro.
- Detalhe ao lado da lista no computador; em tela menor, no lugar dela.
- Gráfico com a barra escolhida em petróleo e as outras em `#D3E0E7`.

| Módulo | Situação em 01/01/2027 |
|---|---|
| Visão Geral, WhatsApp (menos Funil), Operação, Gestão | Visual de referência |
| Fiscal, Financeiro, Administração, Acessos, Plataforma, Funil de vendas | Visual anterior: fundo branco e cartão com borda |
| Cozinha, PDV, tablet, celular do garçom, painel de TV, cardápio | Visual próprio, a revisar por último |

Tela anterior só muda de visual na etapa dela, com mockup aprovado. Ajuste pontual nela segue o visual que ela já tem.

## Medidas

| Item | Medida |
|---|---|
| Espaços | 4, 8, 12, 16, 24 e 32 px |
| Botão e campo | 44 px de altura, canto de 12 px |
| Ação dentro de linha | 36 px (44 px no toque) |
| Cantos do visual anterior | 6, 8 e 12 px |
| Sombra | Só no que flutua: menu, aviso e janela |

## Menu lateral e topo

Regras em `docs/dev/menu-lateral.md`. Em resumo: uma barra petróleo de 256 px, sem ícones, módulo em peso 600, tela atual
em branco, aviso por extenso, some por inteiro ao recolher. No celular, barra inferior com cinco atalhos.
O topo é branco, com busca, empresa em foco e conta.

## Escopo e aprovação

- Alterar só o que foi pedido e o que for indispensável para isso.
- Problema encontrado fora do pedido: registrar, explicar, recomendar e aguardar.
- Mudança visual que exija banco, servidor, integração, permissão ou regra fiscal ou financeira: parar e pedir autorização.
- Redesenho de tela: mockup, aprovação, aplicação e conferência, uma etapa por vez.

## Conferência antes de concluir

- [ ] Cores e letras vêm dos tokens; nenhum código de cor novo
- [ ] Componentes existentes reutilizados
- [ ] Mesmo visual das outras telas do módulo
- [ ] Carregando, vazio, erro e sem permissão tratados
- [ ] 1440, 768 e 390 px sem rolagem lateral nem texto cortado
- [ ] Teclado, foco e rótulos funcionando
- [ ] Botões, validações, permissões e dados preservados
- [ ] Nada alterado fora do pedido
- [ ] Lint, build e testes executados
- [ ] Documento desta pasta atualizado, se o padrão mudou

Conferência automática, sem banco: `node e2e/conforto-dispositivos.mjs`. Aceita `E2E_TELAS=mesas,users`.

## Pendências de implementação

| Pendência | Situação |
|---|---|
| Cores de sucesso, erro e informação | Aprovadas; entram no código na etapa dos componentes |
| Peças do visual de referência presas ao CSS de cada módulo (`dp-`, `rs-`, `wz-`, `op-`, `ge-`) | Virar componentes comuns |
| Cor de atenção | Segue o laranja da marca; `#D97706` aguarda decisão do dono |
| `StatusBadge` (`Prime.jsx`) | Ainda tem cores de fundo escuro; não usar em tela nova |
