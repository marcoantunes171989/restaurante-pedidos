# Controle financeiro do caixa por loja (PDV + operador com senha)

Branch `feat/caixa-controle-financeiro` · migration **360** · feito em 21/12/2026 · **só local** (nada em HML/PROD).

## O que foi pedido

Um parâmetro em **Configurações**: *"O cliente controla o financeiro do caixa?"* — **Sim** ou **Não**, **por loja**.

| | Sim | Não |
|---|---|---|
| Abrir/fechar caixa | **Obrigatório**, com PDV + operador (código, nome) + **senha** | **Não existe** abertura/fechamento |
| PDV | Escolhido na abertura (um caixa aberto por PDV) | **Ao menos 1 PDV ativo é obrigatório**; o **padrão** é usado em toda venda |
| Venda/recebimento | Só com o caixa aberto | Livre, sem sessão de caixa |
| Telas novas (menu Financeiro) | Cadastro de PDV + Cadastro de Operador | Cadastro de PDV |

**Loja que ainda não escolheu** (sem linha em `tab_caixa_politica`): funciona **como antes** — nada é exigido. A tela de Configurações mostra "Ainda não definido" com nenhuma opção marcada. Assim a migration não quebra nenhuma loja existente.

## Onde fica cada coisa

### Banco — `supabase/migrations/360_caixa_controle_financeiro_pdv_operador.sql`
- `tab_caixa_politica (loja_id, controla)` — a política da loja.
- `tab_pdvs (loja_id, codigo, nome, ativo, padrao)` — código único por loja; **um só padrão por loja** (índice parcial); o 1º PDV da loja vira padrão sozinho.
- `tab_operadores_caixa` ganhou `senha_hash` (bcrypt), `tem_senha` e a coluna transitória `senha_nova`.
- `tab_caixas` ganhou `pdv_id` e a coluna transitória `senha_operador`.
- **Regras no banco (triggers), não só na tela:**
  - Política **Não** só grava com ≥ 1 PDV ativo e **nenhum caixa aberto**.
  - PDV: com política Não nunca fica sem PDV ativo (inativar/excluir o último é recusado); PDV com caixas registrados não é excluído (inativar).
  - Operador: código, nome e **senha (4–40)** obrigatórios no cadastro; a senha é convertida em hash e a coluna transitória é zerada — **a senha nunca é gravada nem devolvida**. Operador com caixas registrados não é excluído (inativar).
  - Caixa com política **Sim**: abrir exige PDV ativo e livre, operador ativo da loja e **senha correta**; fechar exige operador ativo e **senha correta**; PDV/operador da abertura não mudam depois. Com política **Não**: abrir caixa é recusado.
- **Segurança:** o app só lê as colunas `id, loja_id, nome, codigo, ativo, criado_em, tem_senha` do operador (`senha_hash` sem permissão de leitura). Gravar PDV, operador e política exige ser **gestão da loja** (`app_caixa_pode_gerir`).
- **Sem função nova que grave em tabela de negócio** → não mexe no *write fence* do PDB (todo o controle é por trigger/RLS).
- Rollback no fim do arquivo.

### Front
- `src/lib/caixaControle.js` — regras puras (política, PDV padrão/livres, validações). Testada.
- `src/hooks/useCaixaControle.js` — carrega política + PDVs da loja em foco.
- `src/app/acoesPdvCaixa.js` — ações de PDV e da política (só gestão).
- Telas: `pages/admin/PdvsCaixaAdmin.jsx` (Cadastro de PDV), `pages/admin/OperadoresCaixaAdmin.jsx` (Cadastro de Operador), `components/admin/ControleFinanceiroCaixa.jsx` (parâmetro em Configurações › Geral), `components/admin/CredenciaisOperador.jsx` (código + senha, mostra o nome ao reconhecer o código).
- `CaixaSessaoAdmin` (Fechamento de Caixa): com Sim pede PDV + operador + senha ao abrir e operador + senha ao fechar; com Não mostra aviso com o PDV padrão.
- PDV (`CashierPdv`): com Sim, **não cria venda nem recebe sem caixa aberto** (mensagem "Caixa fechado…"); o fechamento F12 pede operador + senha; com Não o topo mostra o **PDV padrão** e some o botão Abrir/Fechar caixa.
- Menu: **Financeiro › Cadastro de PDV** (sempre) e **Cadastro de Operador** (some quando a política é Não). Plano: seguem o módulo `caixa` (`MODULO_DA_TELA`).

## Como testar (HML, depois de aplicar a 360 com autorização)
1. Configurações › Geral › "O cliente controla o financeiro do caixa?" — deve estar sem marca.
2. Escolher **Não** sem PDV → recusa. Cadastrar um PDV em Financeiro › Cadastro de PDV, escolher **Não** → vende sem abrir caixa; topo do PDV mostra o PDV.
3. Escolher **Sim** → Cadastro de Operador (código, nome, senha) → Fechamento de Caixa: abrir com PDV + código + senha; senha errada recusa; vender; F12 fecha com código + senha.
4. Com caixa aberto, tentar **Não** → recusa ("Feche o caixa aberto").

## Limites conhecidos e sugestões
- **"Sem caixa aberto não vende" é regra do app** (PDV e baixa de comandas). O banco garante abertura/fechamento corretos, mas **não** bloqueia um pedido criado por outro caminho (ex.: tablet/cardápio do cliente) — esses nunca passaram pelo caixa.
- **PDV em cada pedido (migration 361):** `tab_pedidos.pdv_id` é preenchido pelo BANCO (trigger BEFORE INSERT, sem mexer em `app_criar_pedido` nem no write fence): modo **Não** → PDV padrão da loja; modo **Sim** → PDV do caixa aberto na hora; sem política → nulo. Vale para todo pedido criado (PDV, tablet, cardápio) — é o "PDV responsável pela venda". Pedidos antigos ficam nulos. O app lê como `pedido.pdvId`. Ainda não há relatório por PDV (sugestão).
- Sugestões: relatório de fechamento por PDV/operador; trava de **tentativas de senha** do operador; troca de senha pelo próprio operador; PDV padrão por usuário/aparelho (hoje é por loja); importar operadores existentes (os cadastrados antes da 360 aparecem como "Pendente — defina" a senha e **não conseguem abrir caixa no modo Sim** até receberem uma).
- Operadores antigos (sem senha) continuam valendo no modo "não definido" (legado).
- A 360 é **proposta, não executada** em nenhum banco: aplicar só com autorização, HML antes de PROD (`docs/dev/RELEASE_CHECKLIST.md`). Se já existir outra migration 360 no destino, renumerar.

## Relatório "Vendas por PDV"
Relatórios › **Vendas por PDV** (`/admin/relatorios/vendas-por-pdv`), para todas as lojas.
- Usa `pedido.pdvId` (migration 361) sobre os pedidos do período escolhido no topo. Vendas = pedidos **pagos e não cancelados**; valor = total cobrado.
- Mostra faturamento, ticket médio, PDVs com venda, maior faturamento, participação por PDV e, por PDV: pedidos, valor, ticket, cancelados e **formas de pagamento**. Exporta CSV e PDF.
- PDV cadastrado **sem venda** aparece com zeros. Pedido sem PDV (anterior à 361 ou de loja sem o parâmetro definido) cai em **"Sem PDV"** — a linha só existe se houver pedido nela.
- Cálculo puro e testado em `src/lib/relatorios/vendasPorPdv.js`; tela em `src/pages/admin/relatorios/RelatorioVendasPorPdv.jsx`; entrada em `relatoriosNav.js` (id `pdv`), `relatoriosMenu.js` e `RelatoriosAdmin.jsx` (atalho na Visão geral).
- Limite: o PDV é o gravado na **criação** do pedido (modo Sim: PDV do caixa aberto naquele momento). Um pedido criado num PDV e pago em outro conta no primeiro.
- Sugestões: comparar com o período anterior (como Canais), filtro por operador, relatório por turno/caixa.
