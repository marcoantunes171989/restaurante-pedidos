# PDV Premium V3 — comparativo, decisões e progresso

Especificação original: `PDV-Premium-V3-especificacao.md` (não está no repositório — foi
lida na sessão que fez este comparativo). Este documento registra o que foi comparado
contra o código real, as decisões tomadas com o usuário e o que foi implementado nesta
primeira etapa, para orientar as próximas sessões/PRs.

## Escopo real

A especificação pede uma reescrita completa da tela de Caixa/PDV: layout fixo de 3
colunas, barra de status com 5 indicadores, busca universal multi-chave (F2), central de
atendimento com 5 abas, 8 modos de rateio, fechamento com múltiplos pagamentos, F1–F12
fixas, tempo real de mesas/comandas, configurações por estabelecimento. É ~7.960 linhas de
componentes do PDV + ~9.380 linhas de lógica fiscal (`src/lib/fiscal/`) já em produção.
**Não cabe numa sessão só.** Esta sessão implementou a Etapa 1 (base da tela, seção 12 do
documento) e deixa as etapas 2–7 para sessões seguintes.

## Decisões tomadas com o usuário (03/12/2026)

1. **Atalhos**: migrar totalmente para F-keys fixas (seção 6 da V3), substituindo a
   paleta de funções como forma de abrir as funções mais comuns. A paleta (`Ctrl+K`)
   continua existindo para o restante do catálogo (~15 funções que não cabem em 12 teclas).
2. **Tipografia**: manter o padrão atual do projeto (Inter + escala das skills
   `tipografia-clean`/`escala-de-fontes`). Não foram importadas as fontes Anton/JetBrains
   Mono que o documento original sugeria.
3. **Comanda**: criar um modelo de estado próprio para a comanda. Na prática, a tabela
   `tab_comandas` **já existia** (migration 019/020) como registro de comandas válidas por
   loja — o comparativo inicial não encontrou isso por ter olhado só os arquivos do PDV,
   não todas as migrations. A decisão foi cumprida como um *ajuste* da tabela existente
   (`status`, `pedido_atual_ref`), não a criação de uma tabela nova do zero.

## Comparativo por seção (resumo — novo / ajuste / já pronto)

| Seção da V3 | Classificação | Nota |
|---|---|---|
| 2. Identidade visual | **Já pronto** | `#012E46`/`#F38525` já oficiais (`src/index.css`); tabular-nums já em uso. Anton/JetBrains Mono descartados (decisão 2). |
| 3.1 Barra de status (5 indicadores) | **Novo** (parcial) | Hoje só há aviso fiscal (`AvisoFiscalPdv`) e turno (`PdvFaixaTurno`). TEF e gaveta **não existem como integração real** no projeto (grep não encontrou hardware de pinpad/gaveta) — construir indicadores "verdes" para eles seria enganoso; ficou fora desta etapa. |
| 3.2 Busca universal (F2) | **Ajuste** | Índice de busca (`normalizarBusca`/`combinaBusca`/`textoBuscaConta`, `pdvHelpers.js`) é reaproveitável. Falta a UI dedicada (painel de resultados, `Alt+0..9` por chave, detecção automática de formato) — não entrou nesta etapa. |
| 3.3 Central de atendimento (abas) | **Já pronto** (base) | `CANAIS_PDV` já tem mesa/delivery/comanda/cliente/pedido. Estados "chamando garçom"/"reservada", filtro por ambiente e aba "Em aberto" agregada ainda são novos. |
| 3.4 Venda selecionada / grade | **Já pronto** (base) | `PdvMesaDetail`/`PdvPaymentPanel` já cobrem a grade e o resumo de valores. `QTD*CÓDIGO` não confirmado. |
| 3.5 Linha de mensagens | **Implementado nesta etapa** | `PdvLinhaMensagens.jsx` — faixa laranja com alertas fiscais/vendas sem nota. |
| 3.6 Rodapé de atalhos fixo | **Implementado nesta etapa** | `PdvRodapeAtalhos.jsx` — F1–F12 + Esc sempre visíveis e clicáveis. |
| 4.1 Rateio (F9) | **Ajuste grande** | `PdvDividirConta.jsx` cobre 3 dos 8 modos (pessoas, percentual, produto). Os outros 5 (valor informado, grupos, por comanda/assento, conta do cliente, pagante nominal com NFC-e própria) ficam para uma etapa futura — é o item de maior risco/esforço do documento. |
| 4.2 Fechamento (F12) | **Já pronto** (base) | `PdvPaymentPanel.jsx` já lança múltiplos pagamentos parciais + troco. TEF com mensagem de pinpad não existe (não há integração TEF real no projeto). |
| 4.3 Desconto/Acréscimo (F6/F7) | **Já pronto** (base) | `PdvModalAjuste.jsx`. Falta desconto por item individual (hoje só por venda inteira) e bloqueio efetivo por senha acima do limite (hoje é só alerta visual). |
| 4.4 Cupom (F8) | **Já pronto** (base) | `pdvCupomValidacao.js` cobre vigência/horário; regras de uso único/por cliente/por origem dependem de RPC no backend (não conferido). |
| 4.5 Pré-conta (F10) | **Já pronto** | `pdvCuponsTermicos.js` (`htmlPreConta`). |
| 6. Mapa de atalhos | **Implementado nesta etapa** | `pdvAtalhos.js` — F1–F12 fixas (seção 6), `atalhoBloqueiaPadraoDoNavegador`, portão de modal (só Esc/Enter passam com modal aberto). |
| 7. Permissões/auditoria | **Ajuste** | `auditar()` já existe; cancelar item com senha bloqueante e reabrir venda concluída não foram confirmados/implementados. |
| 8. Modelo de dados — Comanda | **Implementado nesta etapa** | Migration `271_comandas_status_e_pedido_atual.sql` (ajuste da tabela existente, ver decisão 3). Pagante/fração de item (rateio) ainda não existem. |
| 9. Tempo real | **Ajuste** | `src/lib/tempoReal.js`/`pedidosRealtimeGuard.js` já existem para pedidos; lock de "venda em fechamento no outro PDV" é novo. |
| 10. Configurações por estabelecimento | **Ajuste** | Taxa de serviço e limite de desconto já são por loja; aba inicial configurável e "modo balcão" (V2) ainda não. |

## O que foi implementado nesta etapa (Etapa 1 — base da tela)

- **`src/pages/pdv/pdvAtalhos.js`** — mapa canônico de atalhos da seção 6 (F1–F12 fixas +
  combinações com modificador), com testes (`pdvAtalhos.test.js`).
- **`src/pages/pdv/PdvRodapeAtalhos.jsx`** — rodapé fixo com as 13 teclas (F1–F12 + Esc),
  clicável e com `data-testid` por tecla, com testes.
- **`src/pages/pdv/PdvLinhaMensagens.jsx`** — faixa de alertas (seção 3.5), com testes.
- **Remapeamento de teclas em `CashierPdv.jsx`** seguindo a seção 6 exatamente:
  - F1 Ajuda · F2 Localizar · F3 Incluir produto · F4 *(placeholder — ver abaixo)* ·
    F5 Aba Mesas · F6 Desconto · F7 Acréscimo · F8 Cupom · F9 Dividir conta ·
    F10 Pré-conta · F11 *(placeholder)* · F12 Finalizar/Fechar.
  - **F12 deixou de abrir a paleta de funções** (`pdvFuncoes.teclaAbrePaleta`) — agora é
    só a tecla de Finalizar, como pede a V3. A paleta continua em `Ctrl+K` e `*`.
  - As teclas foram remapeadas, não reimplementadas: cada F-key chama exatamente a mesma
    função que já existia (`acionarFechar`, `imprimirPreConta`, `trocarCanal`, etc.) — sem
    tocar na lógica fiscal.
- **F4 (Nova venda balcão) e F11 (Sangria/suprimento)**: a V3 pede essas duas funções, mas
  nenhuma das duas existe hoje como ação própria no PDV (venda balcão é um *tipo de nota*
  escolhido no fechamento, não uma ação de criar conta; sangria/suprimento não foi
  encontrado em nenhum arquivo do caixa). Em vez de simular uma funcionalidade que não
  existe, as duas teclas mostram um aviso claro ("ainda não disponível nesta etapa") — ficam
  como item de uma etapa futura, não como falso-positivo nos critérios de aceite.
- **Migration `271_comandas_status_e_pedido_atual.sql`** — `status`
  (`livre`/`aberta`) e `pedido_atual_ref` em `tab_comandas`. Entregue ao usuário via
  `_migrations-bundle.sql` para aplicar manualmente em HML — **não foi aplicada no banco**.

### O que NÃO foi tocado (confirmado sem regressão)

- `montarDestinatario`/IE ISENTO (`src/lib/fiscal/nfeDaVenda.js`), `buscarLojaFiscalRegrasFrescas`
  (`src/lib/fiscal/fiscalApi.js`), `emitirNotaDaVenda` (`src/lib/fiscal/emissaoPdv.js`) e o
  fluxo de múltiplos pagamentos de `PdvPaymentPanel.jsx` — nenhuma dessas funções foi
  alterada. O teste que fecha a venda pela tecla de atalho e confere o CPF na nota
  (`CashierPdv.nota.test.jsx`) foi atualizado só no *nome da tecla* (F5 → F12, já que F5
  agora é "Mesas") e continua passando.
- `npm run test` (suíte completa) e `npm run build` rodados após as mudanças.

## Pendente para as próximas etapas (seção 12 do documento)

2. **Central de atendimento com tempo real**: quadro de delivery em 4 colunas, estados de
   mesa "chamando garçom"/"reservada", aba "Em aberto" agregada, aba Clientes com histórico.
3. **Valores**: desconto por item individual, bloqueio efetivo por senha acima do limite.
4. **Fechamento**: TEF (não existe integração real — decidir com o usuário se vale simular
   ou se o projeto não usa TEF de fato), estorno `Ctrl+E` com senha.
5. **Rateio**: os 5 modos que faltam (valor informado, grupos, por comanda/assento, conta
   do cliente, pagante nominal com NFC-e própria) — é o maior item pendente.
6. **Delivery e Clientes**: quadro de etapas, conta do cliente/limite.
7. **Configurações por estabelecimento**: aba inicial configurável, modo balcão (V2),
   busca universal dedicada (F2 — painel de resultados, `Alt+0..9`, detecção de formato).
