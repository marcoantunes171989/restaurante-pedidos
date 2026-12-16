# Integração iFood (pedidos pela API)

Branch `feat/ifood-integracao` (a partir de `homologacao` em 15/12/2026). Nada foi publicado, empurrado nem aplicado em banco.

## Como funciona

1. O iFood envia o pedido por **polling** (a cada 30 s, `pg_cron` → `/api/ifood-webhook`) ou por **webhook** assinado (`X-IFood-Signature`).
2. O pedido entra em `tab_ifood_pedido` como **novo** e **não vai para a cozinha**: a loja tem 8 min para aceitar (tela iFood, som e aviso nas outras telas). Com "aceitar automaticamente", a confirmação é imediata.
3. Ao aceitar: `confirm` no iFood + `app_ifood_criar_pedido` cria o pedido em `tab_pedidos` (`origem='ifood'`, mesa `Externo · Entrega/Retirada`, comanda `IFOOD-<nº>`). Daí em diante é a Cozinha/KDS normal, com setor por produto, impressão e selo "iFood". Pedido agendado só entra na cozinha na hora de preparar.
4. Cozinha → iFood (a cada busca): "preparando" → `startPreparation`; "pronto" → `readyToPickup`.
5. Botão da tela (Despachar / Entregue ao motoboy / Entregue ao cliente): `app_ifood_baixar` fecha a venda **no servidor** com os valores do iFood (estoque, histórico, caixa), registra em Venda Balcão, emite a NFC-e se "emitir ao despachar" estiver ligado e avisa o iFood (`dispatch` quando a entrega é da loja).
6. Cancelamento: do iFood (evento `CAN`) cancela o pedido; venda já fechada fica marcada **estorno pendente**. Cancelamento pela loja usa os motivos do iFood e só vale quando o iFood devolve o evento.

## iFood nas telas do dia a dia

- **Caixa** (PDV e `/operacional` Caixa): bloco "iFood · Em andamento" com Novo, Na cozinha, Em preparo e Pronto; aceitar, recusar, marcar pronto (só com acesso à cozinha) e despachar. No PDV aparece nos filtros Todos e Delivery.
- **Central de Pedidos**: bloco "iFood · Aguardando aceite". Aceito, o pedido segue nas colunas normais.
- Selo iFood no cartão da Cozinha e na Central de Pedidos.
- Os pedidos do iFood continuam **fora das contas** do caixa (não se cobra de novo nem entra taxa de serviço).
- Regra única em `src/components/ifood/useIfoodPedidos.jsx` (tela iFood, Caixa e Central de Pedidos). Loja sem a integração ligada é consultada a cada 5 min.

## Conexão da loja e finalizadora iFood

- Configurar (tela iFood) em 4 passos: ID da loja, autorização no Portal do Parceiro, **Testar conexão** (ação `validar`: chaves, token, loja autorizada em `/merchant/v1.0/merchants`, busca de eventos) e opções.
- As chaves são uma só, do Pedido Prime, no servidor. A lista de lojas autorizadas nunca vai para a tela.
- **A confirmar com o acesso de desenvolvedor:** modelo centralizado, caminho `/merchant/v1.0/merchants`, onde o ID aparece no portal e o passo de autorização (o portal bloqueia leitura automática).
- Finalizadora `iFood` (tipo `ifood`) criada pela tela ao salvar; recebe o que foi pago no iFood, não aparece como opção de recebimento e entra no fechamento. Código na nota: 99 até o contador indicar outro.
- ID novo ou trocado só vale depois que o administrador geral confirma na tela iFood (migration **356**, coluna `merchant_confirmado`; sem a coluna o servidor não busca nada).
- Limite: um ID ainda não confirmado ocupa o registro; se outra loja tentar o mesmo ID, o suporte precisa soltar no banco.

## Dinheiro e nota

- Valor da venda = itens − desconto patrocinado pela loja + taxa de entrega **só se a entrega é da loja** (taxa do entregador iFood e taxa de serviço do iFood não entram). Desconto patrocinado pelo iFood não reduz a venda.
- Preço é o cobrado no iFood (nota e caixa batem com o que o cliente pagou), não o do catálogo.
- Formas de pagamento: Configurar → "Pago no iFood", "Dinheiro", "Cartão na entrega" (formas cadastradas em Formas de Pagamento; a forma precisa ter código fiscal mapeado para a NFC-e).
- NFC-e/NF-e: formulário de Venda Balcão (`PainelNota`) pré-preenchido com CPF/CNPJ e endereço do iFood. CNPJ de 14 dígitos abre em NF-e. Intermediador (iFood) vem do cadastro de marketplaces da NFC-e de entrega.
- Item sem produto na loja (`semVinculo`) **entra na cozinha mesmo assim**; a tela oferece "Vincular a um produto" (grava o vínculo para os próximos pedidos). Sem vínculo não há estoque nem nota.
- Pedido do iFood aberto **não entra nas contas do Caixa** (evita cobrar duas vezes); fecha pelo botão do bloco iFood ou pela tela iFood.

## Para ligar em HML (nada disso foi feito)

1. Migrations **345** e **346** (346 só em HML: atualiza o probe do write fence; gerada por `scripts/dev/gerar-346-write-fence.mjs`). Requer 242 e 207. Renumerar se outra branch tomar 345/346 antes (hoje há 339–344 em outras worktrees).
2. Variáveis no servidor (Vercel): `IFOOD_CLIENT_ID`, `IFOOD_CLIENT_SECRET`, `IFOOD_SYNC_SECRET`; `SUPABASE_SERVICE_ROLE_KEY` e `SUPABASE_ANON_KEY` já existem. Só em HML: `IFOOD_PERMITE_TESTE=1` (botão "Criar pedido de teste").
3. Vault do banco: `ifood_sync_url` (URL de `/api/ifood-webhook`) e `ifood_sync_secret` (= `IFOOD_SYNC_SECRET`). Sem isso a busca só roda com a tela iFood aberta.
4. Tela iFood → Configurar: `merchantId` da loja, formas de pagamento, ligar.
5. Cadastrar no Portal do Parceiro do iFood a URL do webhook (opcional; o polling basta) e iniciar a homologação do módulo Order.

## Pendências e riscos conhecidos

- **Contratos da API conferidos só em fontes secundárias** (o portal do iFood bloqueia leitura automática): caminhos `/events/v1.0/...`, `/order/v1.0/orders/{id}/...`, campos do pedido. Validar com o primeiro pedido real/sandbox e com a homologação do iFood.
- Autenticação **centralizada** (`client_credentials`): uma credencial do Pedido Prime para todas as lojas. Se o iFood exigir app distribuído (`userCode` por loja), é preciso trocar `server/ifood/cliente.js`.
- Migration 345 **não foi executada em nenhum banco** (nem em transação de teste). Rodar primeiro em HML e conferir.
- Não tratado: disputa/negociação de cancelamento pelo cliente (só avisa na tela), pausa de item e abertura/fechamento da loja no iFood, complementos/combos além do que vem em `options`, pedido com pagamento misto.
- NFC-e de entrega (indPres=4) exige CPF e endereço com código IBGE; sem isso o formulário de nota abre para conferência em vez de emitir sozinho.
- Rodar `tests/ifood` + `tests/server/db-release-i2d1-write-fence.test.js` depois de qualquer ajuste de migration.
