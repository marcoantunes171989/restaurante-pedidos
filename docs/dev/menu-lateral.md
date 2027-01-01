# Menu lateral e topo do painel

Layout aprovado pelo dono em 31/12/2026 (etapa 1 da repaginação). Vale no painel administrativo.

| Aparelho | Menu |
|---|---|
| Computador e tablet deitado (1024 px ou mais) | Barra fixa de 256 px. Recolhida, some por inteiro e o botão **Menu** do topo a traz de volta |
| Tablet em pé (640 a 1023 px) | A mesma barra abre por cima da tela pelo botão **Menu** |
| Celular (até 639 px) | Barra inferior (Início, Mesas, WhatsApp, Financeiro, Menu); **Menu** abre a lista em tela inteira |

- Uma barra só, sem ícones. Módulo e tela na mesma letra (Inter, `--pp-fs-menu`: 13 px; 14 px no toque); o módulo se destaca só pelo peso 600.
- Entre um módulo e outro, 16 px de espaço e nenhuma linha. No celular, linha fina.
- Um módulo aberto por vez. O aberto vira um bloco `#113C53`; a tela atual fica em branco. Sem faixa laranja.
- Aviso por extenso ("5 novas", "3 em espera"), sem balão com número. Módulo fechado mostra o total.
- Assuntos dentro do módulo (só ordem e espaço): `src/lib/blocosDoMenu.js`. Tela nova entra lá também.
- Busca, empresa em foco e conta ficam no topo.
- A barra inferior mostra só o que o usuário tem no menu e no plano.
- Quem fica preso ao rodapé da janela usa `bottom-[var(--pp-barra-inferior,0px)]` para não cobrir a barra.

Código: `src/app/ShellAdmin.jsx`, `src/app/MenuLateralAdmin.jsx`, `src/styles/menuLateral.css`.
