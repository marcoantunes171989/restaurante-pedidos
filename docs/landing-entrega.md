# Landing v2 — relatório de entrega

- **Data:** 29/11/2026
- **Branch:** `feat/landing-v2` (worktree `C:\PedidoPrime\Codigo\pp-landing-v2`), criada a partir de `origin/main` (`de007ad`)
- **Situação:** commit **local**. Sem push e sem deploy.
- **Especificação:** o arquivo `C:\PedidoPrime\TAREFA_LANDING_PEDIDO_PRIME.md` **não existe** no computador. Com a aprovação do responsável, o trabalho seguiu só as regras da mensagem: não inventar funcionalidades, preços, números ou telas; usar capturas reais nos dispositivos; trabalhar na branch `feat/landing-v2` com backup; sem push e sem deploy.

## 1. Onde está e qual a stack

| Item | Valor |
|---|---|
| Repositório | `restaurante-pedidos` (cópias de trabalho em `C:\PedidoPrime\Codigo\`) |
| Landing | `src/landing/` — `LandingPage.jsx`, `sections/*`, `content.js` (textos), `ui.jsx` (componentes visuais) |
| Imagens | `public/img/landing/telas/` |
| Rota | `/` abre a landing quando não há sessão (`src/main.jsx`) |
| Stack | React 19 + Vite 8, Tailwind CSS, lucide-react, Supabase |

## 2. Backup

- Tag local: `backup/landing-pre-v2-20261129` → `origin/main` (`de007ad`).
- Zip: `C:\PedidoPrime\Backups\landing-pre-v2-20261129\landing-origin-main-de007ad.zip` (landing, imagens antigas, `index.css`, `tailwind.config.js` e `index.html`).
- Como voltar: `git checkout backup/landing-pre-v2-20261129 -- src/landing public/img/landing`.

## 3. Auditoria de tipografia e paleta (antes → depois)

| Ponto | Antes | Depois |
|---|---|---|
| Fontes | Anton (títulos) + Inter (texto) | Igual (está correto) |
| Tamanhos soltos | `text-[10px]`, `text-[12px]`, `text-[15px]` | Escala da landing: `text-[11px]` (rótulo), `text-xs`, `text-sm` |
| Azul quase preto `#071725` (fundo dos mockups) | 4 usos | Removido (petróleo `#012E46`) |
| Texto cinza `#496675` | 2 usos | `#012E46` a 70% |
| Cinza `#F4F6F7` | 1 uso | `#EEEEEE` (cinza oficial da landing) |
| Bege `#FFF7EF` | 1 uso | `#FCEFE1` (laranja suave do Tailwind) |
| Formulário de contato | Cores do sistema interno (`--pp-graphite`, marrom) | Petróleo `#012E46` |
| Mantidos de propósito | — | Verde do botão de WhatsApp (`#10B981`, cor da marca WhatsApp); preto do rodapé `#0F0C0A` (já é token `--pp-landing-preto`); tokens de status do formulário (erro e sucesso) |

## 4. Inventário de funcionalidades reais (código em `origin/main`)

Fonte: menu do painel administrativo (`src/App.jsx`), `src/pages/*` e histórico de commits.

- **Operação:** mesas, comandas, QR Code, chamados, cozinha, bar, setores de produção, impressão por setor, Operação Mobile, acessos por função.
- **Venda PDV:** conta da mesa, divisão de conta, transferência de mesa, Venda Balcão, delivery, sangria e suprimento, cupons, taxa de serviço, fechamento de caixa.
- **Cliente:** cardápio QR, cardápio externo, pedido no tablet da mesa, acompanhamento do pedido.
- **Gestão:** produtos, categorias, estoque (mínimo, cobertura, baixa na venda), promoções, cupons, CRM, fidelidade (pontos e validade), dashboard, relatórios, Copiloto IA.
- **Fiscal:** cadastros tributários, emissão e cancelamento de NFC-e e NF-e, XMLs. A NF-e funciona só em SP, e alguns recursos vêm desligados por padrão em cada loja.
- **Financeiro:** visão financeira, lançamentos, contas a pagar e contas a receber.
- **Notificações push** de pedido.

## 5. O que mudou na landing

### Capturas reais nos dispositivos
Todas as imagens ilustrativas foram trocadas por **capturas das telas atuais do sistema** em molduras de computador, tablet e celular (desenhadas em CSS). Cada bloco tem a legenda *"Telas reais do Pedido Prime · dados de demonstração"*.

| Arquivo (`public/img/landing/telas/`) | Origem |
|---|---|
| `cardapio-celular.webp`, `produto-celular.webp`, `cardapio-tablet.webp` | Cardápio público do **site de HML**, loja demo **Café com Prosa** (`/cardapio?e=CAF`). Só leitura; o carrinho ficou no navegador e **nenhum pedido foi enviado**. |
| `pdv-desktop.webp` (Venda PDV), `cozinha-tablet.webp` (Cozinha), `central-celular.webp` (Central Operacional), `dashboard-desktop.webp` (Dashboard) | **Componentes atuais do sistema** (`CashierPdv`, `OperacaoMobileView`, `DashboardGerencial`) renderizados localmente com **dados fictícios** ("Restaurante Demonstração"), sem banco (Supabase apontado para um endereço inválido). O preview temporário não foi commitado. |

Por que não usar só HML: as lojas demo de HML têm itens de teste ("teste123", selo "Admin"), e o banco local de DEV está na migration 171, sem produtos.

### Textos (só o que o código comprova)
- **Hero:** "Segurança total" e "Suporte humanizado" viraram "Acesso por função" e "Atendimento pelo WhatsApp". A frase "aumenta vendas" saiu.
- **Recursos:** entraram **Módulo fiscal** (emissão e cancelamento de NFC-e e NF-e, "conforme a configuração de cada loja"), **Financeiro e caixa** e **Copiloto de gestão**.
- **Benefícios:** promessas genéricas ("Aumento de vendas", "Redução de custos") viraram descrições de função (pedido no setor certo, estoque com aviso de mínimo, caixa, dashboard).
- **Segmentos:** os indicadores vagos ("Operações atendidas", "Alta disponibilidade", "todos os dias úteis") viraram itens comprovados. O horário de atendimento vem de `src/config/contato.js` (segunda a sexta, 9h às 18h).
- **Rodapé:** saíram os links que não levavam a lugar nenhum ("Integrações", "Status", "Vídeos e tutoriais").
- **Preços:** continuam **fora** da landing ("Solução personalizada"), como já estava.

### Pedidos do responsável em 29/11 (2ª rodada)
- **Ênfase na nota fiscal:**
  - Nova seção **"NFC-e e NF-e emitidas direto da venda"** (`sections/FiscalSection.jsx`), logo depois de "Soluções", com o fluxo Venda finalizada → Nota emitida automaticamente → DANFE e XML.
  - Novo item **"Nota fiscal"** no menu, indicador **"NFC-e e NF-e na venda"** no topo, pergunta no FAQ e link no rodapé.
  - Comprovado no código: a nota sai quando o pagamento é gravado no PDV, conforme a configuração da loja (`src/pages/pdv/CashierPdv.jsx`); com a SEFAZ fora, há contingência e reenvio automático (`src/lib/fiscal/emissaoPdv.js`).
  - Ressalva mantida em letra pequena: a NF-e está disponível para estabelecimentos de São Paulo.
- **Em breve — iFood e 99Food:** bloco com selo "Em breve" abaixo dos recursos e pergunta no FAQ. É um anúncio de recurso **futuro**, a pedido; ainda não existe no código, e o texto não promete detalhes de funcionamento.
- **Em breve — Atendente com IA no WhatsApp (30/11):** segundo bloco "Em breve", logo abaixo do iFood e 99Food, e uma pergunta no FAQ. O recurso está **em desenvolvimento** (worktree `pp-whatsapp-evolution`, migration 239) e ainda não está publicado. O texto descreve só o que está sendo construído: a IA monta o pedido a partir do cardápio, o sistema confere preço, horário e opções, o cliente recebe avisos do andamento, e cada loja usa o próprio número de WhatsApp.
- **Pop-up de novidades (30/11):** `components/PopupNovidades.jsx` abre **10 segundos** depois que a página carrega e mostra os dois "Em breve" (iFood/99Food e Atendente com IA no WhatsApp). Abre **uma vez por carregamento** (atualizar a página mostra de novo) e fecha no X, em "Agora não", no fundo escuro ou com a tecla Esc. "Quero saber mais" abre o WhatsApp do consultor. Se outro modal estiver aberto (ex.: formulário de contato), ele espera fechar. No celular abre como gaveta de baixo para cima. Acessível: foco no X, foco preso no pop-up e animação desligada para quem prefere menos movimento. Coberto por 6 testes em `PopupNovidades.test.jsx`.
- **Relatórios gerenciais:** o card de recursos e o de soluções agora dizem "relatórios de todos os processos". Lista real no código: visão geral, vendas e margem, cupom/mesa/comanda, estoque, clientes, permanência e satisfação (`src/lib/relatoriosNav.js`), além de histórico de vendas, movimentações de estoque, financeiro, fidelidade, notas emitidas e auditoria.
- **Cabeçalho:** com 7 itens, o menu completo aparece a partir de 1280 px; abaixo disso fica o menu de hambúrguer (antes era a partir de 1024 px).

### Foto de fundo do cabeçalho (mantida a pedido)
- O cabeçalho manteve a foto de fundo original (`hero-mockup-operacao.webp`) com o mesmo degradê petróleo da produção.
- Atenção: os aparelhos que aparecem **dentro da foto** mostram telas ilustrativas, não o sistema. Com o degradê escuro, elas ficam pouco visíveis.

### Pedidos do responsável em 29/11 (3ª rodada) — topo, encaixe das telas e UI/UX
- **Topo:** saíram o notebook (Venda PDV) e o celular (cardápio) que ficavam por cima da foto. O topo voltou a ter só a foto, o texto e os botões.
- **Onde essas telas foram parar:**
  - **Venda PDV:** não aparecia em nenhuma outra seção. Foi encaixada na seção **"Do pedido à gestão, tudo conversa"** (`ProductFlowSection.jsx`), num notebook abaixo das 4 etapas, com a frase "Venda PDV: mapa de mesas, conta aberta e pagamento na mesma tela".
  - **Cardápio no celular:** já aparecia em "Segmentos". Nada a mudar.
- **Ritmo visual:** antes havia 3 seções azuis seguidas (Como funciona → Fluxo → Benefícios) e seções brancas grudadas. Agora os fundos alternam branco, cinza `#EEEEEE` e azul petróleo de seção em seção.
- **Celular:**
  - "Dispositivos" virou um **carrossel deslizante**, com uma tela grande por vez em vez de três telas minúsculas lado a lado.
  - "Soluções" (planos) virou um **carrossel**, em vez de 4 cartões empilhados (~2.600 px de rolagem).
  - Os dois têm a dica "Deslize para ver →". De 640 px para cima, o layout continua em grade.
- **Áreas de toque (mínimo 44 px):** logo do cabeçalho, botão de selecionar plano e link "Prefiro falar pelo WhatsApp".
- **Revisão automática em 10 larguras** (320, 360, 375, 414, 768, 820, 1024, 1280, 1440 e 1920 px):
  - Sem rolagem lateral e sem elemento saindo da tela.
  - Nenhum texto abaixo de 11 px e todas as imagens com texto alternativo.
  - Sem áreas de toque pequenas no celular (fora do rodapé) e sem erros de página.

### Limpeza
- 30 imagens antigas foram removidas (fotos ilustrativas e mockups com telas antigas); nada mais as referenciava. Elas estão no zip de backup.
- `public/img/landing`: de **5,1 MB** para **575 KB** (incluindo a foto de fundo do cabeçalho).

## 6. Validação

- Lint (`eslint src/landing`): OK.
- Testes (`vitest run`) e build (`vite build`): OK (detalhes na seção 8).
- Navegador (servidor local): 10 larguras, de 320 a 1920 px (ver 3ª rodada). **Sem rolagem lateral** e sem erros de página. Os únicos erros no console são 404 de `/api/landing-analytics`, que não existe no servidor local (esperado).

## 7. Pendências e decisões para você

1. **Módulo fiscal na landing:** ✅ decidido em 29/11: **manter** o anúncio de "emissão e cancelamento de NFC-e e NF-e", com a ressalva "conforme a configuração de cada loja" (a NF-e hoje funciona só em SP, e alguns recursos vêm desligados por padrão).
2. **Copiloto de gestão:** ✅ decidido em 29/11: vale **a partir do plano Profissional** (selo no card de recursos). Atenção: hoje o sistema **não bloqueia** o Copiloto por plano (ele não está no catálogo de módulos de `src/lib/plans.js`); se quiser o bloqueio, é uma tarefa à parte.
3. **Dados de demo em HML:** as lojas Burger Station e Forno & Lenha têm itens de teste ("teste123", "Marmitex" com selo "Admin"), e a Sushi House não abre ("Empresa não encontrada").
4. **Publicação:** seguir `docs/dev/RELEASE_CHECKLIST.md` (HML → PROD). Nada foi enviado.

## 8. Resultado dos testes e do build

- `vitest run`: **215 arquivos e 2895 testes passaram** (1 ignorado, como já era).
- `vite build`: **OK** (6,8 s).
  - O build mostra o aviso "Não foi possível carimbar o sw.js" em passadas intermediárias, mas o `dist/sw.js` final sai carimbado (sem `__BUILD_TIME__` nem `__APP_VERSION__` pendentes). Isso vem do plugin em `vite.config.js` e não tem relação com a landing.
