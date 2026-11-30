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

### Foto de fundo do cabeçalho (mantida a pedido)
- O cabeçalho manteve a foto de fundo original (`hero-mockup-operacao.webp`) com o mesmo degradê petróleo da produção. As telas reais (Venda PDV e cardápio) ficam por cima.
- Atenção: os aparelhos que aparecem **dentro da foto** mostram telas ilustrativas, não o sistema. Com o degradê escuro, elas ficam pouco visíveis, e a legenda "Telas reais" vale só para as molduras em primeiro plano.

### Limpeza
- 30 imagens antigas foram removidas (fotos ilustrativas e mockups com telas antigas); nada mais as referenciava. Elas estão no zip de backup.
- `public/img/landing`: de **5,1 MB** para **575 KB** (incluindo a foto de fundo do cabeçalho).

## 6. Validação

- Lint (`eslint src/landing`): OK.
- Testes (`vitest run`) e build (`vite build`): OK (detalhes na seção 8).
- Navegador (servidor local): computador 1440×900, tablet 820×1180 e celular 375/390. **Sem rolagem lateral** no celular e sem erros de página. Os únicos erros no console são 404 de `/api/landing-analytics`, que não existe no servidor local (esperado).

## 7. Pendências e decisões para você

1. **Módulo fiscal na landing:** ✅ decidido em 29/11: **manter** o anúncio de "emissão e cancelamento de NFC-e e NF-e", com a ressalva "conforme a configuração de cada loja" (a NF-e hoje funciona só em SP, e alguns recursos vêm desligados por padrão).
2. **Copiloto de gestão:** ✅ decidido em 29/11: vale **a partir do plano Profissional** (selo no card de recursos). Atenção: hoje o sistema **não bloqueia** o Copiloto por plano (ele não está no catálogo de módulos de `src/lib/plans.js`); se quiser o bloqueio, é uma tarefa à parte.
3. **Dados de demo em HML:** as lojas Burger Station e Forno & Lenha têm itens de teste ("teste123", "Marmitex" com selo "Admin"), e a Sushi House não abre ("Empresa não encontrada").
4. **Publicação:** seguir `docs/dev/RELEASE_CHECKLIST.md` (HML → PROD). Nada foi enviado.

## 8. Resultado dos testes e do build

- `vitest run`: **215 arquivos e 2895 testes passaram** (1 ignorado, como já era).
- `vite build`: **OK** (6,8 s).
  - O build mostra o aviso "Não foi possível carimbar o sw.js" em passadas intermediárias, mas o `dist/sw.js` final sai carimbado (sem `__BUILD_TIME__` nem `__APP_VERSION__` pendentes). Isso vem do plugin em `vite.config.js` e não tem relação com a landing.
