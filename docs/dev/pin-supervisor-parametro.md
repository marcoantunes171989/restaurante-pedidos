# Caixa: usuário simplificado e parâmetro "Exigir PIN de supervisor" — 20/12/2026

**PUBLICADO EM PRODUÇÃO em 20/12/2026** (`main` = `3086d60a`, migration 357 aplicada, 8 lojas sem PIN). Tudo foi feito em worktrees temporários a partir de
`origin/homologacao` (a branch local antiga `feat/cardapio-externo-premium` está 340+ commits atrás: não empurrar dela;
o commit `d8bef7de` dela é uma versão antiga do mesmo trabalho e não deve ser usado).

## O que entrou (e foi conferido logado em HML)

- **Usuário Caixa:** não vê "Caixas fechados" nem "Operadores de caixa"; abre e fecha com "Eu mesmo (nome)"
  (`operador_id` vazio). A gestão (administrador) continua vendo tudo. Arquivos: `CaixaSessaoAdmin.jsx`,
  `acoesCadastrosBasicos.js` (só a gestão cria, altera ou exclui operador), `App.jsx`.
- **"Sair" da conta da mesa:** volta ao mapa de mesas sem reabrir a conta mais antiga (`SEM_CONTA_EM_FOCO` em
  `pdvContas.js`, porque `escolherConta` reabre sozinha a conta mais antiga).
- **Fechamento (F12):** só o Dinheiro é obrigatório; as outras finalizadoras são opcionais e saem como "não inf."
  na fita, fora do total e da quebra (`PdvFechamentoCaixa.jsx`, `relatorioFechamentoCaixa.js`, `pdvCuponsTermicos.js`).
- **Todo campo de dinheiro é preenchido dos centavos para os reais** (1 → R$ 0,01; 157 → R$ 1,57; 15700 → R$ 157,00): `EntradaReais` (só o campo) ou `CampoMoeda`
  (com rótulo, em `Prime.jsx`). Pedido do Marco em 01/01/2027; substitui a digitação em reais de 30/12/2026. Percentual continua digitado como número.
- **Parâmetro "Exigir PIN de supervisor"** (migration `357_pin_supervisor_parametro.sql`):
  - Configurações › **Geral** (cartão "PIN de supervisor", acima da taxa de serviço); **padrão DESMARCADO**. Só o administrador altera; marcar exige supervisor com PIN.
  - Desmarcado: encerrar caixa, sangria, desconto/acréscimo acima do limite, cancelar conta/item, estorno parcial e
    cancelar NFC-e pelo caixa **não pedem PIN**; quem está logado fica registrado ("autorizado por").
  - Marcado: tudo isso pede PIN, como antes.
  - Banco sem a 357 (ou consulta falhando): o PDV continua exigindo PIN (`useExigirPinSupervisor` devolve `true`).
  - Servidor: `app_caixa_conferir_supervisor` dispensa o PIN só quando o parâmetro está desmarcado (cancelar conta e
    estorno parcial). `server/fiscal/eventoService.js` deixa o PIN vazio seguir para essa conferência (NFC-e).
  - Textos de "senha do supervisor" (Desconto, Acréscimo, Sangria, dica de teclas, botão do cancelar conta, função 41
    da paleta, ajuda) só aparecem quando a loja exige. Fita: "Fechado por" no lugar de "Supervisor" quando não há.

## Defeitos achados e corrigidos no caminho (para não voltarem)

- `fecharCaixa` gravava o **id do usuário/supervisor** em `operador_fechamento_id`, que é chave estrangeira de
  `tab_operadores_caixa` → o banco recusava (409, `tab_caixas_operador_fechamento_id_fkey`). Agora grava o operador do
  caixa (`operadorCaixaAtual?.id ?? null`).
- `cancelarContaCaixa` sem PIN caía no caminho antigo (exige permissão de cozinha/admin → `forbidden` para o Caixa).
  Agora sem PIN também passa por `app_caixa_cancelar_conta` (opção `semPin`).
- Hash-guard `pdvCuponsTermicos.saida.test.js`: a saída dos cupons antigos tem de ficar byte a byte igual; novos
  trechos entram por spread condicional.

## PRODUÇÃO (só pela tela "Atualizar Produção")

**Situação final (20/12):** publicado pela tela; execução do GitHub `50694691535` com sucesso. Antes houve 3 tentativas:
uma sem a 357 (escopo `hml` por engano) e uma revertida pela trava de SHA (a `homologacao` mudou no meio). A 357 corrigida
(escopo `prod` + bloco `-- Rollback:`) entrou na 4ª. Conferido no PROD: coluna e 3 funções criadas, 8 de 8 lojas com
`exigir_pin_supervisor=false`, sem manutenção. **Conferido em 20/12:** cartão "PIN de supervisor" visível e desmarcado, logado no PROD; fita do caixa 34 (HML)
impressa na térmica de 80 mm real, largura OK (48 colunas), "Fechado por" e "não inf." corretos. Nada mais pendente.
Lição: publicar com a `homologacao` parada durante toda a janela (a execução pode levar até ~35 min para iniciar).

1. A migration 357 vai junto com o código (idempotente; depende da 272, 276 e 304).
2. **Depois dela, TODAS as lojas ficam sem PIN por padrão.** Avisar quem conta com o PIN. Quem quiser, marca em
   Configurações › Geral (cartão "PIN de supervisor").
3. A homologação está 20 commits à frente da `main`; incluem limpeza de CSS e comentários do WhatsApp de outras frentes.

## Pendências

1. ~~Testar na tela, como Caixa e com o parâmetro marcado, cancelar conta, cancelar NFC-e e estornar pagamento parcial~~
   **FEITO em 20/12** (HML `577cb620`): PIN falso recusado ("PIN incorreto." / "PIN do supervisor incorreto.") e nada
   executado; PIN certo executou nos três ("autorizado por Gestor Burger Station", NFC-e nº 84 cancelada na SEFAZ,
   parcial de R$ 3,85 com `estornado_por`). Sangria e encerrar caixa com PIN também já foram vistos na tela.
2. ~~Ver a ajuda do PDV~~ **FEITO em 20/12** (HML `514789b9`, conferida pelo F1; caminho do parâmetro corrigido para
   Configurações › Geral e Ctrl+E só pede senha se a empresa exigir).
   **Simulação da térmica (20/12):** o cupom foi passado pelo caminho real (`htmlParaAcbrTexto`, 48 colunas, tags do
   ACBrMonitor) e interpretado num papel simulado. Em 4 casos (sem supervisor com nome curto, de 35 letras e de 62
   letras; e com supervisor) nenhuma linha passou de 48 colunas, não sobrou tag sem tratar e o nome saiu inteiro (nome
   muito longo quebra por palavra, no cabeçalho e na assinatura). Virou teste automático:
   `src/pages/pdv/pdvCuponsTermicos.fitaTermica48col.test.js`. A simulação **não prova a largura real da impressora**:
   o código assume 48 colunas em fonte condensada (`LARGURA_PADRAO` em `acbrEscPos.js`); se a térmica sair com 42,
   as linhas cheias quebram no papel (vale para todos os cupons) e a largura configurada precisa ser ajustada. O
   ACBrMonitor também nunca foi testado em máquina real (aviso no próprio `acbrEscPos.js`).
   **Resta:** imprimir a **fita em papel 80 mm real** (térmica + QZ Tray, no computador com a impressora) e conferir a
   linha "Fechado por: nome" e a largura (48 ou 42 colunas). Já foi conferida a **prévia em PDF de 80 mm** (20/12, gerada com Edge a partir de
   `montarHtmlRelatorioFechamento`): "Fechado por: nome" no cabeçalho e na assinatura, sem linha "Supervisor", nome longo
   ("Maria Aparecida dos Santos Oliveira") cabe numa linha; com supervisor sai "Supervisor: nome". A prévia **não prova** a
   quebra de texto da térmica real (fonte e largura em caracteres dependem do modelo e do QZ Tray). Se o nome vier cortado
   no papel, ajustar a linha na fita.
3. Depois do PROD, conferir logado.

## Como testar em HML (armadilhas já vividas)

- **Credenciais e PIN são do usuário:** o assistente não digita senha nem PIN. Exceção: um PIN deliberadamente falso
  (ex.: `0000`) para ver a recusa.
- **Login no Browser pane:** o login do Caixa voltava sempre como Administrador porque a aba guarda um **login
  lembrado** ("Lembrar usuário e senha") em `localStorage['pedido-prime:lembrar-login']`, que reentra sozinho
  depois do "Sair". Antes de o usuário trocar de usuário, remover **só essa chave** (nunca ler a senha). Conferir depois
  `sessionStorage.pp_sessao_email`.
- **Token vencido na aba** derruba o login ("Sistema offline", 401): remover `sb-pp-auth-*` do `sessionStorage` e
  recarregar o login.
- **Depois de um deploy:** usar o botão "Atualizar agora" do aviso de versão (mantém o login). Se a tela de fechamento
  estiver aberta, ela cobre o botão: fechar o fechamento antes.
- **Administrador "todas as empresas"** não enxerga os produtos da Burger Station no PDV; para vender, usar o Caixa.
- Para ligar o parâmetro: entrar como Administrador (Configurações › Geral). Antes de fechar um caixa de
  teste, **desligar o parâmetro** (ou ter o PIN à mão).
- NFC-e: dentro de 30 minutos da autorização o caixa cancela pela função 41; o administrador cancela pela tela dele.

## Estado do HML ao fim (20/12)

Parâmetro **desmarcado**, nenhum caixa aberto e nenhum pedido de teste em aberto. Dados de teste mantidos de propósito:
caixas 22 a 30, NFC-e nº 83 e nº 84 (canceladas), as vendas de balcão e de mesas, e o pedido nº 6 (cancelado pela
Cozinha em 20/12 com o motivo "Pedido de teste"; o parcial de R$ 3,85 dele já tinha sido estornado).

## Brief para a próxima conversa

> Continuar o parâmetro "Exigir PIN de supervisor" (`docs/dev/pin-supervisor-parametro.md`). Não resta
> nada: fita real (48 colunas OK) e cartão no PROD conferidos em 20/12. Tudo em PRODUÇÃO (`main` = `3086d60a`).
> Todas as lojas do PROD estão sem PIN por padrão (migration 357 aplicada).
