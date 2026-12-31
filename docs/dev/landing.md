# Página inicial (landing)

Layout aprovado pelo Marco em 31/12/2026. Fica em `src/landing/` e abre em `/` quando não há sessão.

- **Textos:** `conteudo/pagina.js`. Cada afirmação precisa existir no sistema; sem preço e sem número comercial.
- **Novidades:** o selo de cada item é "Novo" ou "Em breve". Mude no mesmo arquivo quando o recurso for liberado em produção.
- **Visual:** `landing.css`. Celular até 699px, tablet até 1099px, computador a partir de 1100px. A escala é própria, fora do `tipografia.css`.
- **Celular:** recursos abrem ao toque; novidades, negócios e planos deslizam para o lado; barra fixa no pé com "Agendar apresentação" e "WhatsApp".
- **Formulário:** `components/LeadForm.jsx`, aberto por "Agendar apresentação". Nos planos, o botão abre o WhatsApp com o nome do plano.
- **Planos:** nomes e destaque vêm de `src/config/pricing.js`.
- **Google:** o `index.html` repete quatro perguntas das dúvidas; um teste confere se são iguais.
- **Janela "Em breve"** (`components/PopupNovidades.jsx`): não abre mais, a seção Novidades ficou no lugar. O código continua no projeto até o Marco confirmar a exclusão.
- **Telas:** `public/img/landing/telas/`, capturas reais com dados fictícios.
