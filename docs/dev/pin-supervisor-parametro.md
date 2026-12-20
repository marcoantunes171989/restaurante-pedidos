# Caixa: usuário simplificado e parâmetro "Exigir PIN de supervisor" — 20/12/2026

Homologação em `577cb620`. Nada foi para PRODUÇÃO. Tudo foi feito em worktrees temporários a partir de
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
- **Campo de moeda do caixa em reais** ("10" = R$ 10,00): `CampoMoeda modo="reais"` em `Prime.jsx`, usado só nos 4
  campos de `CaixaSessaoAdmin.jsx`. O resto do admin segue no padrão de centavos.
- **Parâmetro "Exigir PIN de supervisor"** (migration `357_pin_supervisor_parametro.sql`):
  - Configurações › Parâmetros do caixa; **padrão DESMARCADO**. Só o administrador altera; marcar exige supervisor com PIN.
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

1. A migration 357 vai junto com o código (idempotente; depende da 272, 276 e 304).
2. **Depois dela, TODAS as lojas ficam sem PIN por padrão.** Avisar quem conta com o PIN. Quem quiser, marca em
   Configurações › Parâmetros do caixa.
3. A homologação está 20 commits à frente da `main`; incluem limpeza de CSS e comentários do WhatsApp de outras frentes.

## Pendências

1. **Testar na tela, como usuário Caixa e com o parâmetro MARCADO:** cancelar conta com PIN, cancelar NFC-e com PIN
   (Ctrl+K → 41) e estornar pagamento parcial com PIN. Só há teste automático. (Sangria e encerrar caixa com PIN já
   foram vistos na tela.)
2. Ver a **ajuda do PDV** e imprimir a **fita em papel 80 mm real** (nome em "Fechado por").
3. Depois do PROD, conferir logado.

## Como testar em HML (armadilhas já vividas)

- **Credenciais e PIN são do usuário:** o assistente não digita senha nem PIN. Exceção: um PIN deliberadamente falso
  (ex.: `0000`) para ver a recusa.
- **Login no Browser pane:** em 20/12 o login do Caixa voltou sempre como Administrador (causa não achada). Conferir
  `sessionStorage.pp_sessao_email`; se persistir, o usuário testa na janela dele e o assistente confere no banco.
- **Token vencido na aba** derruba o login ("Sistema offline", 401): remover `sb-pp-auth-*` do `sessionStorage` e
  recarregar o login.
- **Depois de um deploy:** usar o botão "Atualizar agora" do aviso de versão (mantém o login). Se a tela de fechamento
  estiver aberta, ela cobre o botão: fechar o fechamento antes.
- **Administrador "todas as empresas"** não enxerga os produtos da Burger Station no PDV; para vender, usar o Caixa.
- Para ligar o parâmetro: entrar como Administrador (Configurações › Parâmetros do caixa). Antes de fechar um caixa de
  teste, **desligar o parâmetro** (ou ter o PIN à mão).
- NFC-e: dentro de 30 minutos da autorização o caixa cancela pela função 41; o administrador cancela pela tela dele.

## Estado do HML ao fim (20/12)

Parâmetro **desmarcado**, nenhum caixa aberto. Dados de teste mantidos de propósito: caixas 22 a 29, NFC-e nº 83
(cancelada) e as vendas de balcão e de mesas.

## Brief para a próxima conversa

> Continuar o parâmetro "Exigir PIN de supervisor" (`docs/dev/pin-supervisor-parametro.md`). Fazer as pendências 1 e 2
> em HML, como Caixa e com o parâmetro marcado (o usuário entra e digita o PIN; o assistente confere no banco), e
> depois desligar o parâmetro. Publicar em PROD só pela tela "Atualizar Produção", com autorização explícita.
