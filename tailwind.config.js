/** @type {import('tailwindcss').Config} */
// Cores do Pedido Prime: a fonte única são as variáveis --pp-* de src/index.css
// (tabela em docs/design-tokens.md). Em tela nova use bg-[var(--pp-...)] ou os
// componentes de src/components/Prime.jsx. As escalas blue, gold e dash abaixo
// existem só para telas antigas: não usar em código novo.
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      // text-xs e text-sm seguem a escala de src/styles/tipografia.css (12 e 13 px no computador) e
      // crescem no tablet e no celular (src/styles/conforto.css). A entrelinha acompanha: 16 e 20 px.
      fontSize: {
        xs: ['var(--pp-fs-secundario, 12px)', { lineHeight: 'calc(var(--pp-fs-secundario, 12px) * 4 / 3)' }],
        sm: ['var(--pp-fs-texto, 13px)', { lineHeight: 'calc(var(--pp-fs-texto, 13px) * 10 / 7)' }],
        base: ['var(--pp-fs-item, 14px)', { lineHeight: '1.5' }],
        lg: ['var(--pp-fs-subtitulo, 16px)', { lineHeight: 'calc(14 / 9)' }],
      },
      fontFamily: {
        // Duas fontes: Manrope (display: títulos e números grandes) e Inter (o resto).
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'],
        display: ['var(--pp-fonte-titulo)', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'],
        data: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        // Códigos/comandas/atalhos (font-mono) também em Inter — legibilidade de
        // código via tracking-widest + tabular-nums.
        mono: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'],
      },
      colors: {
        // Família AZUL PETRÓLEO oficial (#012E46) — institucional/navegação/info.
        // Migrada do azul-marinho legado para a paleta oficial; a rampa preserva
        // a relação claro→escuro (fundos suaves, textos e blocos institucionais).
        blue: {
          50:  "#E8EDF0",  // petróleo suave (fundos) — = --pp-info-soft
          100: "#E8EDF0",
          200: "#012E46",
          300: "#012E46",
          400: "#012E46",
          500: "#012E46",  // azul petróleo oficial (info/dados) — = --pp-info
          600: "#012E46",  // petróleo profundo
          700: "#012E46",
          800: "#012E46",
          900: "#012E46",  // petróleo mais escuro (blocos institucionais)
          950: "#012E46",
        },
        // Escala `gold` = AÇÃO/DESTAQUE. Nome mantido por compatibilidade, mas
        // agora representa o LARANJA PADRÃO oficial da marca (#F38525) — o dourado
        // legado foi migrado para a paleta oficial (laranja=ação · petróleo=
        // institucional). A rampa mantém a relação claro→escuro, então fundos
        // suaves, bordas e textos preservam o contraste, só mudam de matiz.
        gold: {
          50:  "#FCEFE1",  // laranja suave (fundos) — = --client-primary-soft
          100: "#FCEFE1",
          200: "#F5C48A",  // borda de pill ativo — = --client-primary-border
          300: "#F38525",  // hover claro
          400: "#F38525",  // LARANJA PADRÃO principal (ações) — = --pp-primary
          500: "#F38525",  // hover/pressionado — = --pp-primary-hover
          600: "#F38525",  // laranja escuro (texto sobre claro)
          700: "#F38525",
          800: "#7C3F0E",
          900: "#5A2E0A",
        },
        // Texto principal do Dashboard = --pp-text.
        dash: {
          navy: "#111111",
        },
      },
    },
  },
  plugins: [],
}
