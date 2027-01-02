# Página inicial (landing)

Layout aprovado pelo Marco em 01/01/2027 (o topo é o de 31/12/2026). Fica em `src/landing/` e abre em `/` quando não há sessão.

- **Textos:** `conteudo/pagina.js`. Cada afirmação precisa existir no sistema; sem preço e sem número comercial.
- **Novidades:** o selo de cada item é "Novo" ou "Em breve". Mude no mesmo arquivo quando o recurso for liberado em produção.
- **Visual:** `landing.css`. Celular até 699px, tablet até 1099px, computador a partir de 1100px. A escala é própria, fora do `tipografia.css`.
- **Canais:** `sections/Canais.jsx` liga as entradas e saídas do pedido com linhas; no celular e no tablet as linhas somem e vira uma grade.
- **Celular:** recursos, novidades, negócios e planos deslizam para o lado; barra fixa no pé com "Agendar apresentação" e "WhatsApp".
- **Formulário:** `components/LeadForm.jsx`, aberto na seção de contato. "Agendar apresentação" do topo e da barra rola até ele (`#agendar`). Nos planos, o botão abre o WhatsApp com o nome do plano, que o formulário não grava.
- **Exemplos:** o pedido da Mesa 07 e a conversa do WhatsApp são fictícios e aparecem marcados como exemplo.
- **Planos:** nomes e destaque vêm de `src/config/pricing.js`.
- **Google:** o `index.html` repete quatro perguntas das dúvidas; um teste confere se são iguais.
- **Telas:** `public/img/landing/telas/`, capturas reais com dados fictícios.
