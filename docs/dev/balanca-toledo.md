# Balança Toledo Prix — comida por quilo no caixa (como funciona e onde parou)

Registro para continuidade (07/12/2026). Cliente: churrascaria por quilo, Toledo **Prix só com
visor ligada no PC do caixa**, comanda em cartão com QR/código, prato pesado **no caixa** na hora
de pagar.

## O que o operador vive

1. Lê a comanda do cliente (conta abre no PDV) — ou **Ctrl+K → Nova comanda** e lê o cartão.
2. **Ctrl+B** (ou botão laranja "Pesar prato"). Com mais de um produto por peso, escolhe pela
   tecla **1, 2, 3…**; com um só, pula.
3. O cliente põe o prato. A janela pergunta o peso ~3×/s: *esperando → balançando → conferindo →
   lança sozinho* (duas leituras paradas e iguais, até 2 g de diferença). Sem Enter.
4. Grava na comanda: `quantity` = kg líquidos (3 casas), `price` = preço/kg, `unidade: "kg"`,
   `pesagem: { brutoKg, taraKg, lidoEm }`. Total = kg × preço/kg arredondado no centavo.
5. Cupom/pré-conta mostram "0,642 KG x R$ 79,90/KG". Nota sai em KG (`qCom` com 4 casas).

## Proteções

- **Peso nunca digitado**; item pesado não muda de quantidade à mão (remove e pesa de novo).
- **Cobrança em dobro**: depois de um prato lançado, a balança precisa **esvaziar** antes de lançar
  sozinho o próximo (senão aviso + Enter). Primeiro prato do dia lança mesmo já estando na balança.
- Instável / negativo / sobrecarga: aviso e nada é lançado.
- Produto por peso clicado em **Nova venda (F4)**, **Adicionar item** ou **+ Comanda** abre a pesagem
  (antes lançava 1 un pelo preço do kg).
- **Servidor (migration 302)**: o banco recusa item NOVO de produto "Vendido por peso" sem
  `unidade: "kg"`, sem `pesagem` ou com quantidade fora de 0,001–50 kg / mais de 3 casas
  (`item_peso_sem_balanca`). Vale para telas logadas e cardápio sem login; itens já gravados não mudam.
- Cozinha: prato pesado não imprime nem aparece no KDS (já saiu do buffet).

## Mudanças de caixa que vieram junto (achadas testando em HML)

- **Uma conta por comanda de balcão** (`chaveConta` em `pdvHelpers.js`): antes todas as vendas
  "Balcão" caíam numa conta só — pagar uma cobrava todos. Mesa continua somando por mesa.
- **Cancelar conta** no caixa: motivo → PIN de supervisor (mesmo do cancelar item) → cancela os
  pedidos pela `app_pedido_atualizar_status`. **Limite**: o servidor só deixa quem tem acesso
  cozinha/tablet ou administrador; usuário só "caixa" recebe aviso. Liberar exige escritor novo no
  inventário WFC-2 (PDB congelado) — decisão do dono do projeto. A versão com RPC própria (303) foi
  descartada por isso.
- Separar/transferir itens mantém `unidade` e `pesagem` (`copiarItemPedido`).

## Peças

| Peça | Onde |
|---|---|
| Protocolo Toledo (ENQ → STX + 5 dígitos em gramas + ETX; IIIII/NNNNN/SSSSS) e cálculo | `src/lib/balanca/protocoloToledo.js` |
| Conexão (QZ Tray serial / Web Serial Chrome-Edge / simulada) e config por computador (localStorage) | `src/lib/balanca/conexaoBalanca.js` |
| Regra do lançamento automático | `src/lib/balanca/pesagemAutomatica.js` |
| Emulador da Prix (bytes) | `src/lib/balanca/emuladorPrix.js` + `scripts/emulador-balanca-prix.mjs` (porta COM real, com0com) |
| Janela de pesagem | `src/pages/pdv/PdvPesarPrato.jsx` |
| Cancelar conta | `src/pages/pdv/PdvCancelarConta.jsx` + `cancelarContaCaixa` em `src/App.jsx` |
| Cadastro "Vendido por peso" | `src/App.jsx` (form do produto, aba Preço) → `operacao.vendaPorPeso` (sem migration) |
| Trava no banco | `supabase/migrations/302_item_por_peso_so_com_balanca.sql` |
| Testes | `src/lib/balanca/*.test.js`, `src/pages/pdv/{PdvPesarPrato,produtoPorPesoSemPesar,itemPorPeso,contaPorComanda,PdvCancelarConta}.test.*`, `src/lib/supabase.migration302.test.js` |

### Porta pelo navegador (Chrome/Edge — Web Serial)

"Escolher porta da balança" nunca mostra o erro cru do navegador (ex.: *Failed to execute
'requestPort' on 'Serial': No port selected by the user.*). `traduzirErroSerial` +
`MENSAGENS_PORTA` em `conexaoBalanca.js`:

| Situação | O que o operador vê |
|---|---|
| Fechou a janelinha sem escolher / nenhuma porta na lista (`NotFoundError`) | aviso amarelo "Nenhuma porta escolhida. Ligue a balança no cabo COM/USB…" |
| Porta já autorizada antes (`navigator.serial.getPorts`) | reaproveitada sem janelinha; mostra "Porta autorizada: cabo USB-serial (VID:PID)" + "Trocar porta" (esquece a antiga) |
| Porta presa por outro programa (`NetworkError` no `open`) | "…sendo usada por outro programa… Feche esse programa" |
| Cabo solto durante a pesagem | "A balança foi desligada ou o cabo saiu…" |
| Navegador sem Web Serial (Safari, iPhone, Firefox) | explica: Chrome/Edge no computador ou QZ Tray |
| Bloqueado por permissão (`SecurityError`) | "O navegador bloqueou o acesso…" |

Ao escolher, a porta é aberta e fechada para conferir que está livre. Teste e2e no navegador
real: `npm run test:e2e:balanca` (Chromium com `navigator.serial` real → erro real do Chrome; porta
COM virtual simulada; WebKit). Prints opcionais: `E2E_PRINTS=pasta`. Janela isolada no navegador:
`npx vite --config e2e/balanca-app/vite.config.mjs`. Cores dessa janela: azul petróleo `#012E46`
com branco (ícone, checkboxes, foco, botões do rodapé); o valor do prato segue em laranja (destaque).

"Balança simulada (teste)" = o emulador da Prix no navegador; só aparece fora de
`pedidoprime.com.br`/`www`. Testado em Chromium, Chrome, Edge e WebKit (computador e celular);
Firefox não testado.

## Estado (07/12/2026)

- Branch `feat/balanca-toledo` (worktree `C:\PedidoPrime\Codigo\pp-balanca-toledo`), HML em
  `9efb2649` (deploy ok). **Migration 302 aplicada no HML** (corpo conferido por md5 = arquivo;
  teste 5/5 com rollback). **PROD: nada** — vai pelo "Atualizar Produção" (a 302 tem `-- Rollback:`).
- Simulação real em HML: HAM-990001 (PIX R$ 64,13), HAM-990002 (débito R$ 77,34), HAM-990003
  (crédito R$ 17,58) — contas separadas, trava do prato anterior funcionou, pagamentos 334–336 certos.
- Produto de teste "Refeição por kg (teste balança)" (id 132, loja 9) ativo, escondido do cardápio,
  **sem configuração fiscal** (vendas fechadas como "Venda Balcão").

- **Migration 303** (07/12): "Pesar prato" sumia para o usuário caixa (não-admin) porque
  `app_listar_produtos` devolvia `operacao = {}` nesse perfil. A 303 devolve só
  `operacao.vendaPorPeso` ao caixa (troca cirúrgica de uma linha, idempotente, com rollback).

### Venda balcão (F4) com comanda do cliente

Na Nova venda, canal **Balcão**, o campo "Comanda do cliente" (opcional, **Ctrl M**) aceita a comanda
**antes ou depois** de pesar: leitor que manda só o número ganha o prefixo da loja ("990001" →
"HAM-990001"); formato PREFIXO-NÚMERO (mesmo do "+Comanda"). Prato pesado sem comanda mostra o aviso
"Prato sem comanda" com "Informar comanda"; cada prato mostra a comanda vinculada. A venda é criada com
`command` = comanda → entra na mesma conta de outra venda balcão aberta com ela (`chaveConta`); sem
comanda, código automático como antes. Testes: `PdvNovaVenda.comanda.test.jsx` e
`npm run test:e2e:novavenda` (Chromium, balança simulada, 375/768/1366 px).

### Pesagem por comanda (tela própria do balcão de comida por quilo)

`src/pages/pdv/PdvPesagemComanda.jsx`. Abre pelo botão "Pesagem por comanda" (lista do caixa e cabeçalho
da Nova venda) ou Ctrl+K → 09. Um cliente por vez:

- **Comanda primeiro:** lê o cartão (Enter) → "aguardando o prato" → peso parado entra na lista → lança
  sozinho na comanda depois de 4 s (barra de contagem; Enter lança na hora) → tela limpa para o próximo.
- **Prato primeiro:** peso parado entra na lista → foco vai para a comanda → lê o cartão → mesma contagem.
- **Bebida junto:** tocar num produto de unidade (ou digitar o código, `3*código`) PAUSA a contagem;
  Enter lança prato + bebida na mesma comanda. "Esperar — o cliente quer mais alguma coisa" também pausa.
- **Só bebida / sem comanda:** "Receber agora" (F9) vai para o pagamento (código automático).
- Esc: pausa → limpa o cliente → sai. Alt+1…9 troca o produto por quilo. "Lançar sozinho" liga/desliga
  (guardado por computador). Engrenagem abre a configuração da balança.
- Mesmas travas da pesagem: peso só da balança; o mesmo prato só é registrado de novo depois de a balança
  esvaziar. Nada é gravado antes de "Lançar"/"Receber". Grava com `criarPedidoCaixa` (Balcão + comanda;
  entra na conta aberta da comanda) e audita `pesagem_comanda`.
- Telas: celular/tablet = peso → cliente → outros produtos, ações presas embaixo; computador = 2 colunas.
- Testes: `PdvPesagemComanda.test.jsx` (emulador de verdade) e `npm run test:e2e:pesagem` (Chromium,
  375/768/1366).

### Comanda pela câmera e cadastro manual de comandas

- **Câmera:** botão ao lado do campo da comanda (Pesagem por comanda e Nova venda) abre
  `src/components/LeitorComandaCamera.jsx` — lê **QR Code e código de barras** (Code 128, Code 39, EAN, ITF…)
  com `@zxing/browser` (carregado só ao abrir a câmera), começa pela câmera de trás, "Trocar câmera",
  e aceita digitar no mesmo quadro se não houver câmera/permissão. Esc fecha só a câmera.
- **Código lido/digitado:** `extrairCodigoComanda` (`src/lib/comandaCadastro.js`) — link do QR → código;
  só o número ("1", "000042") → HAM-000001 / HAM-000042.
- **Conferência:** `situacaoComanda` — mesma regra do tablet: se a loja tem comandas cadastradas
  (tab_comandas), a comanda precisa estar cadastrada, ativa e ser da loja; loja sem cadastro aceita qualquer
  código no formato. Erro aparece abaixo do campo; "✓ Cadastrada" quando confere.
- **Cadastro manual:** Administrativo → Comandas → aba **Cadastrar manualmente**
  (`src/components/CadastroComandasManual.jsx`): uma a uma (digitar ou câmera em sequência), faixa de números
  (até 1000 por vez, 4–8 dígitos) ou colar lista; prévia com novas / já cadastradas / inválidas; grava só as
  novas pelo mesmo caminho do "Gerar comandas".
- Testes: `comandaCadastro.test.js`, `CadastroComandasManual.test.jsx`, testes da Pesagem/Nova venda e
  `npm run test:e2e:camera` (Chromium com câmera falsa: vídeo com QR e com Code 128).

## Pendências

1. Configurar nota fiscal do produto por quilo e testar NFC-e em HML.
2. Teste com a balança real (QZ Tray no caixa) — confirmar modelo/velocidade pela etiqueta.
3. PIN de supervisor da loja (tela Fiscal de Caixa) e teste do "Cancelar conta" até o fim.
4. Decidir se usuário só "caixa" pode cancelar conta (mexe no inventário WFC-2/PDB).
5. Um iPhone com versão antiga em cache lançou 1 un sem pesar antes da 302 — avaliar aviso de
   "nova versão" mais insistente no PWA.

## Relatório "Vendas por quilo" (16/12/2026)

Admin → Relatórios → Vendas por quilo (`/admin/relatorios/vendas-por-quilo`). Só aparece para loja
com produto "Vendido por peso" (menu, atalho da Visão geral e endereço direto).

Mostra no período: kg, pratos (cada item `unidade: "kg"` = 1), peso médio, faturamento dos pratos
(sem taxa e bebidas), preço médio por kg, kg por dia e por horário (pico em laranja) e por produto.
Só pedidos pagos, sem cancelados. Dia pela data do pedido; horário pela hora da pesagem.

Cálculo puro em `src/lib/relatorios/vendasPorQuilo.js`; tela em
`src/pages/admin/relatorios/RelatorioVendasPorQuilo.jsx`. Sem migration.

## Simulador, tipos de prato e suprimento no caixa (25/12/2026)

- **Simulador** (`PdvSimuladorBalanca.jsx` + `src/lib/balanca/simuladorBalanca.js`): um só para "Pesar prato" e
  "Pesagem por comanda", só com a conexão "Balança simulada" e fora de `pedidoprime.com.br`/`www`. Põe/tira o
  prato (por tipo) e a comida; o emulador oscila 0,9 s (responde `IIIII`) e assenta. O sistema lê pelo mesmo
  protocolo da balança real. Erros: instável, sobrecarga, negativo.
- **Tipos de prato** (`src/lib/balanca/recipientes.js`, `PdvRecipientes.jsx`): nome + gramas (1 a 5000), na
  configuração da balança (localStorage por computador e loja). Escolher um tipo copia o peso para `taraKg`;
  configuração antiga segue valendo. Na Pesagem por comanda, o tipo não muda com prato já na lista, e a leitura
  para enquanto a configuração está aberta.
- **Suprimento (F11):** a janela escolhe Sangria ou Suprimento. Mesmo PIN, comprovante em 2 vias e caixa aberto;
  só a sangria é limitada ao dinheiro da gaveta.
