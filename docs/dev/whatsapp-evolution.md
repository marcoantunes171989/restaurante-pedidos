# WhatsApp automático (Evolution API) — como funciona e como ativar

## O que o cliente vive

1. Manda "oi" para o WhatsApp da loja.
2. **Sem IA**: o robô responde na hora com o link do cardápio e um menu
   (1 cardápio · 2 status do pedido · 3 atendente).
   **Com IA**: um atendente virtual (Claude) conversa, tira dúvidas do cardápio,
   monta o pedido, mostra o resumo e, depois do "sim", registra o pedido.
3. O pedido entra pelo **mesmo caminho do cardápio digital**
   (`pub_criar_pedido_v2` / `pub_criar_pedido_entrega`): preço, disponibilidade,
   horário, opções obrigatórias e pagamento são validados no banco. A IA nunca
   define preço.
4. O cliente recebe sozinho os avisos: recebido → em preparo → pronto / saiu para
   entrega → entregue (ou cancelado com o motivo). Vale também para pedidos feitos
   pelo link do cardápio com telefone.
5. "atendente" (ou a IA percebendo reclamação/problema) pausa o robô por 2 h
   naquela conversa. Se alguém da equipe responde pelo celular da loja, o robô
   também se cala por 2 h.

## Peças

| Peça | Onde |
|---|---|
| Tabelas + trigger de status | `supabase/migrations/239_whatsapp_evolution.sql` |
| Servidor (webhook, IA, avisos, painel) | `supabase/functions/whatsapp-evolution/` (`index.ts` + `robo.js`, `ia.js`, `evolution.js` puros e testados) |
| Tela | Admin → Cardápio Digital Externo → aba **WhatsApp** → "WhatsApp automático" (`src/components/admin/WhatsAppAutomaticoPainel.jsx`) |
| Testes | `tests/whatsapp/*`, `src/components/admin/WhatsAppAutomaticoPainel.test.jsx` |

Cada loja tem a sua instância na Evolution: `<WHATSAPP_PREFIXO>-loja-<id>`
(ex.: `hml-loja-7`). A instância de aprovações do Instagram
(`pedidoprime-aprovacao`) não é tocada.

## Segurança

- Chave da Evolution e da IA só nos *secrets* da Edge Function.
- Webhook da Evolution assinado por loja: `t = HMAC-SHA256(WHATSAPP_WEBHOOK_SECRET, instância)`.
- Trigger → função com `x-webhook-secret` (Vault `whatsapp_webhook_secret`).
- Painel e leitura das mensagens: só quem passa em `app_pp_gestor_da_loja(loja)` (gestor/gerente ativo da loja ou super admin).
- Navegador só lê as tabelas novas da própria loja (RLS); toda escrita é do servidor.
- Erro no aviso de WhatsApp nunca impede o pedido (trigger engole o erro).

## Ativar em um ambiente (HML primeiro)

1. **Evolution acessível por HTTPS** — FEITO em 29/11/2026 com Tailscale Funnel:
   `EVOLUTION_URL=https://servidor-pedido-prime.tail88c79f.ts.net:10000`
   - Só 3 caminhos publicados: `/instance`, `/message`, `/webhook` → `127.0.0.1:8080`.
     Raiz e `/manager` dão 404 pela internet; tudo exige a `apikey`.
   - Tailscale é serviço automático (LocalSystem) em modo unattended: volta sozinho
     após reinício, sem login. Nenhuma porta aberta no roteador.
   - As portas 443/8443 do Tailscale (serviço interno na 5291) não foram tocadas.
   - Conferir: `tailscale funnel status`. Desligar: `tailscale funnel --https=10000 off`.
2. Rodar a migration 239 no banco do ambiente.
3. Vault do ambiente (SQL Editor):
   ```sql
   select vault.create_secret('<segredo-forte>', 'whatsapp_webhook_secret');
   select vault.create_secret('https://<projeto>.supabase.co/functions/v1/whatsapp-evolution', 'whatsapp_function_url');
   ```
4. Secrets e deploy da função:
   ```
   supabase functions deploy whatsapp-evolution --no-verify-jwt --project-ref <ref>
   supabase secrets set --project-ref <ref> EVOLUTION_URL=https://<endereço-https> \
     EVOLUTION_API_KEY=<AUTHENTICATION_API_KEY do .env da Evolution> \
     WHATSAPP_WEBHOOK_SECRET=<mesmo segredo do Vault> WHATSAPP_PREFIXO=hml \
     APP_ORIGEM=https://<site do ambiente>
   ```
   `ANTHROPIC_API_KEY` já é usada pelo `copiloto-ia`; sem ela a chave "Atendente
   com IA" fica travada e o robô simples funciona normalmente.
5. Publicar o front (a aba WhatsApp ganha o painel).
6. No painel: **Conectar WhatsApp** → ler o QR com o celular da loja → ligar as
   chaves → **Enviar teste**.

## Modelo de IA

`claude-opus-5-5`, esforço `low` (conversa curta), cardápio no *system prompt*
com cache, contexto do turno (horário, telefone) como mensagem de sistema no fim,
`fallbacks: "default"` para recusas. Histórico guardado só em texto (últimas 20
mensagens, expira após 6 h sem conversa; zera depois de um pedido).

## Cuidados

API não oficial: usar o número comercial da loja, só responder quem chamou ou
pediu, nunca disparo em massa. Se a Evolution ou o SRV-PRIME cair, os avisos
daquele intervalo não são reenviados (o pedido segue normal no sistema).

## Atendimento WhatsApp (gerenciador) — migration 243

Tela **Operação → Atendimento WhatsApp** (`src/pages/admin/AtendimentoWhatsAppAdmin.jsx`):

- Caixa de entrada com as conversas do número da loja: não lidas, prévia, quem está
  atendendo (🤖 robô / 👤 atendente). O chat "Você" do próprio número fica de fora.
- Responder pelo Pedido Prime: sai pelo WhatsApp da loja e o robô fica em silêncio
  naquela conversa (2 h; "Assumir conversa" = 8 h; "Devolver ao robô" libera).
- Respostas rápidas (configuradas no painel do Cardápio Externo → WhatsApp).
- Pedidos do cliente (pelo telefone) com **Enviar status atual**.
- Nova conversa com um número (uso pontual — nada de envio em massa).

Mensagens automáticas de status editáveis por loja (`tab_whatsapp_config.modelos`),
com marcadores `{cliente} {pedido} {loja} {total} {itens} {motivo}`; vazio = padrão.

**QR estável:** o painel não chama mais `/instance/connect` a cada consulta (isso
recriava a sessão no meio da leitura do QR — "li o QR e não conectou"). O QR novo
chega pelo webhook `QRCODE_UPDATED` e fica em `qr_base64`. "Já li, mas não conectou"
tenta `restart` e, se a Evolution recusar, abre uma sessão nova com outro QR.

Plano: módulo `whatsapp` liberado em todos os planos (migration 244 + fallback em `src/lib/plans.js`).

## Servidor sempre online (SRV-PRIME, 01/12/2026)

Regra: depois de reiniciar ou desligar o servidor, ou quando a internet volta,
tudo sobe sozinho. A cada 5 minutos a Vigia confere os serviços e conserta o que
caiu. Ela não reinicia à toa o que está funcionando, e os reinícios pesados
acontecem no máximo 1 vez a cada 30 min.

| Serviço | Como sobe sozinho | O que a Vigia (5 min) faz |
|---|---|---|
| WSL Ubuntu | tarefa "PedidoPrime - Manter WSL ligado" (S4U, no boot) | religa a tarefa se ela parou |
| Docker | systemd no WSL (`enabled`) | — |
| evolution_api / _postgres / _redis | `restart=always` | `docker start` se algum estiver parado; conexão travada → reinicia a instância e depois o container |
| whisper_stt (áudio → texto) | `restart=always`, 127.0.0.1:8090 | `docker start`; sem resposta → `docker restart` |
| Tailscale + Funnel :10000 (`/instance` `/message` `/webhook` `/stt`) | serviço do Windows automático; os caminhos ficam salvos | se o endereço público não responder, reaplica os caminhos e, se não resolver, reinicia o serviço Tailscale |
| Internet fora | o WhatsApp (Baileys) e o Tailscale reconectam sozinhos | só registra e espera a internet voltar |

- Script: `C:\PedidoPrime\EvolutionAPI\scripts\vigiar_conexoes.ps1`. Precisa de BOM UTF-8.
- Logs: `logs\vigia.log` e `logs\vigia_status.txt`. A última linha mostra `servicos: wsl=… · containers=… · whisper=… · publico=…`.
- Testes de vida, sem chave: Whisper local e `/stt` público devem responder 403; `/instance` público deve responder 401.
- No HML: lembrete de inatividade pelo pg_cron (migration 252); áudio por `STT_URL`, `STT_API_KEY` e `STT_MODELO` (segredos da função).
- Loja conectada antes de ligar o envio do áudio junto da mensagem nova (webhook base64): reinicie a conexão uma vez (`/instance/restart`) para a Evolution ler a configuração.

## CRM do WhatsApp — migration 310

Tela **WhatsApp → Clientes** (telas atuais em `whatsapp-telas.md`; regras em `src/lib/crmWhatsapp.js`):

- Uma linha por telefone, juntando conversas do WhatsApp + clientes dos pedidos (24 meses) + anotações da equipe (`app_crm_whatsapp_contatos`, só leitura, só gestor da loja).
- **Etapa automática**: Novo contato → Interessado (abriu o cardápio / respondeu ao link) → Esfriou (15 dias parado) → Primeira compra → Recorrente (2+) → VIP (5+ pedidos ou R$ 500) → Inativo (30 dias sem pedir). **Perdido** só manual. A equipe pode forçar a etapa.
- **Para abordar**: retorno agendado vencido, interessado que não pediu, primeira compra parada há 7+ dias, inativo, lead frio — sem "não contatar", sem perdido e sem contato da loja nos últimos 3 dias.
- Por contato: etiquetas, observação, origem (Instagram, indicação…), próximo contato, "não contatar". Gravação pela Edge Function (`crm_salvar`, `tab_whatsapp_crm_contato`).
- Mensagem **sugerida por etapa, revisada e enviada uma a uma** (nada de disparo em massa — API não oficial). Contato "não contatar" não recebe conversa nova iniciada pela loja.
- Indicadores: contatos, leads, clientes + receita, conversão lead → cliente, fila de abordagem.
- **Opt-out automático:** o cliente que manda só "PARAR", "SAIR", "STOP", "não quero receber mensagens" etc. (mensagem inteira, curta) vira **não contatar** no CRM e recebe uma confirmação; "VOLTAR" desfaz. Funciona mesmo com atendente humano na conversa (a confirmação só sai se o robô estiver livre). Não cancela pedido nem os avisos de status. Regras em `detectarOptOut` (`supabase/functions/whatsapp-evolution/crm.js`); "cancelar"/"remover" soltos não contam (podem ser do pedido). Exige a função `whatsapp-evolution` publicada.
- Ativar: migration 310 (depois de 239/249) → deploy da função `whatsapp-evolution` → publicar o front. Testes: `src/lib/crmWhatsapp.test.js`, `tests/whatsapp/crm.test.js`, `src/pages/admin/whatsapp/clientesEDesempenho.test.jsx`.

### Funil de captação (divulgação do Pedido Prime) — migration 311

> Removido na migration 411: substituído pelo Funil de vendas (`agente-vendas.md`). Mantido como histórico.

Segundo funil na mesma tela (**CRM → Captação Pedido Prime**), para a linha de WhatsApp de divulgação:

- **Captura:** link `wa.me` + QR Code com mensagem pronta ("Quero conhecer o Pedido Prime"), para bio do Instagram, anúncios e site. **Só entra quem escreve primeiro** — não há lista fria nem disparo em massa.
- **Primeiro atendimento automático** (chave "Captação automática", `tab_whatsapp_config.captacao_ativa`): a primeira mensagem recebe a apresentação (texto editável; padrão em `captacao.js`) e o contato entra como **Apresentação**. Com a chave ligada o robô de cardápio fica pausado naquele número.
- **Etapas:** Apresentação → **Interessado** (disse sim/quer ver/preço: equipe é chamada e o robô se cala 2 h) · **Aguardando retorno** ("depois", ou sem resposta há 1 dia) · **Sem interesse** (recusou ou PARAR: vira não contatar). Dúvida que o robô não entende vai para a equipe. Regras em `classificarRespostaLead` (`supabase/functions/whatsapp-evolution/captacao.js`).
- **Fila "Para abordar":** interessado primeiro, depois quem não respondeu (uma mensagem por vez, pela equipe; intervalo de 3 dias).
- Ativar: migration 311 (depois da 310) → publicar a função `whatsapp-evolution` → publicar o front → Conectar o número → CRM → Captação → Ligar.

## CRM ativo × passivo — migration 312

Hoje são duas telas do menu, **Clientes** e **Desempenho** (`whatsapp-telas.md`). Nasceram como abas do CRM:

- **CRM Ativo** (a loja procura o cliente): funil de clientes da loja e funil de captação do Pedido Prime (migrations 310/311).
- **CRM Passivo** (o cliente procura a loja): controle do atendimento interno (métricas em `src/lib/crmPassivo.js`).

CRM passivo:
- **Fila "Aguardando resposta"**: última mensagem é do cliente e a conversa não está resolvida, do que espera há mais tempo para o menos. Tempo em verde/laranja/vermelho conforme a **meta de resposta** (SLA da loja: 2, 5, 10, 15, 30 ou 60 min; `tab_whatsapp_config.sla_resposta_min`).
- **Indicadores do período** (hoje, 7 ou 30 dias): conversas, aguardando (e quantas fora da meta), 1ª resposta (mediana) e % dentro da meta, resposta da equipe (mediana), % que o robô/IA resolveu sozinho e % que a equipe atendeu.
- **Por conversa**: status (aberta → em atendimento → resolvida), responsável, motivo (dúvida, pedido, status do pedido, reclamação, elogio, pagamento, outro). "Assumir" no Atendimento e responder como atendente passam a conversa para "em atendimento"; cliente que volta a escrever numa conversa resolvida **reabre** sozinha.
- **Análise**: por motivo, por atendente (conversas, resolvidas, tempo de resposta) e horário dos contatos (pico).
- Leitura pela RPC `app_crm_passivo_conversas` (só gestor da loja, máx. 92 dias / 2000 conversas); escrita pela ação `passivo_salvar` da Edge Function. Sem backfill: conversas antigas ficam "aberta" e só contam como pendência se a última mensagem for do cliente.
- Ativar: migration 312 (depois da 239/243) → publicar a função `whatsapp-evolution` → publicar o front.

### Horário de atendimento — migration 313

WhatsApp → Configurações → **Horário e meta**:
- Por dia da semana (até 2 faixas; faixa que vira a madrugada, ex. 18:00–02:00, vale). Fuso America/Sao_Paulo. Dia sem faixa = fechado; semana sem nenhum dia = sempre aberto (nunca silencia a loja por engano).
- **Desligado por padrão** (`horario_ativo`). Ligado: mensagem fora do expediente chega → o cliente recebe **um aviso** (texto da loja ou padrão, marcadores `{nome}` `{abre}` `{horarios}`) e o robô/IA **não responde**; no máximo 1 aviso a cada 6 h por conversa (`fora_horario_avisado_em`). Não vale para a linha de captação (a apresentação continua automática) nem para mensagens recuperadas.
- O CRM passivo marca "🌙 Fora do horário" nas conversas cuja 1ª mensagem chegou fora do expediente e mostra a contagem no indicador de conversas.
- Regras puras: `supabase/functions/whatsapp-evolution/horario.js` (servidor) e `src/lib/horarioAtendimento.js` (espelho; `tests/whatsapp/horario.test.js` garante que são iguais). Gravação pela ação `passivo_salvar` (campo `horario`).
- Ativar: migration 313 (depois da 239) → publicar a função `whatsapp-evolution` → publicar o front.

### Pesquisa de satisfação — migration 314

WhatsApp → Configurações → **Pesquisa de satisfação** (ligar e escrever) e Resultados → **Pesquisa de satisfação** (notas).
- **Fluxo:** pedido entregue → o aviso "entregue" sai como hoje → a pesquisa fica **agendada** (15, 30, 60 ou 120 min) → o cron `pp-whatsapp-pesquisas` (a cada minuto, só chama a função se houver pesquisa vencida) envia **uma** mensagem pedindo nota de 1 a 5 → o cliente responde com o número ("5", "nota 4", "⭐⭐⭐", "cinco"…; só mensagem inteira e curta) → a nota é gravada em `tab_whatsapp_pesquisa`.
- **Nota 4–5:** agradece (na 5, envia o link de avaliação pública da loja, se informado — só `https://`). **Nota 1–3:** pede o motivo, marca "Precisa da equipe", pausa o robô e guarda o comentário seguinte; **1–2** já nasce como motivo "reclamação" no CRM passivo.
- **Cuidados:** desligada por padrão; uma pergunta por pedido; nunca para contato "não contatar" (cancela); fora do horário de atendimento (313) espera abrir; conversa com atendente ativo espera; sem resposta em 48 h = expirada. Depende dos **avisos de status** ligados (usa o aviso "entregue"; pedido de mesa não recebe).
- **Resultados:** nota média, % de satisfeitos (4–5), respostas ÷ enviadas, distribuição das notas e avaliações recentes (com comentário e botão "Atender" nas notas baixas), no período escolhido.
- Regras puras: `supabase/functions/whatsapp-evolution/pesquisa.js`; resultados: `src/lib/pesquisaSatisfacao.js`. Gravação pela ação `pesquisa_salvar`; envio/captura em `index.ts` (`pesquisasSatisfacao`, bloco "PESQUISA DE SATISFAÇÃO").
- Ativar: migration 314 (depois da 239/222; usa o Vault da 252) → publicar a função `whatsapp-evolution` → publicar o front → WhatsApp → Configurações (avisos ligados) → CRM → Passivo → ⭐ Pesquisa → ligar.

### Notas internas e alerta ao vivo — migration 315

**Notas internas** (`tab_whatsapp_nota`, `src/components/admin/NotasInternas.jsx`): recados da equipe sobre uma conversa ("cliente alérgico a amendoim", "prometi 10% de desconto"), para o próximo atendente. Aparecem no **Atendimento** (painel do cliente) e no **CRM passivo** (painel da conversa), com autor e data; apagar pede confirmação. **Nunca são enviadas ao cliente.** Até 200 por conversa, 1000 caracteres cada. Leitura pela RLS (gestor da loja); escrita pelas ações `nota_salvar` / `nota_remover` da Edge Function. Sem a migration, o bloco se esconde sozinho.

**Alerta ao vivo de espera além da meta** (sem tabela nova; usa a meta de resposta da 312 e o horário da 313):
- **Menu lateral:** o item **CRM** ganha um selo **vermelho** com quantas conversas esperam resposta há mais que a meta (`useForaDaMetaWhatsapp`, a cada 30 s, só com a aba visível). Fora do horário de atendimento o selo some (ninguém está atrasado).
- **Atendimento:** banner "N conversa(s) esperando além da meta de X min · a mais antiga há Y" com o botão **Ver quem espera**, filtro **Fora da meta** e o tempo (⏱ 47 min, em vermelho) no lugar da hora nas conversas atrasadas. O tempo avança sozinho a cada 30 s.
- Conta só quem mandou a última mensagem e não está resolvido (status 312); ignora o número da própria loja. Regras puras em `src/lib/alertaEspera.js`.
- Ativar: migration 315 (notas; depois da 239/222) → publicar a função `whatsapp-evolution` → publicar o front. O alerta funciona com a 312 já aplicada.

## Atendimento com IA: roteamento de modelo e resumo para a equipe (12/2026)

- **Roteamento de modelo** (`roteamento.js`): dúvidas simples (horário, taxa, status do pedido, estacionamento…) podem usar um modelo menor e mais barato; montar pedido, pagamento, endereço e reclamação ficam **sempre** no modelo principal (`MODELO_IA`). Na dúvida, o principal. **Desligado por padrão**: só vale com o segredo `WHATSAPP_IA_MODELO_CONSULTA` na Edge Function (ex.: `claude-haiku-5-5`). Para voltar ao comportamento anterior, apague o segredo.
- **Resumo na entrega ao humano**: ao chamar a equipe (`chamar_atendente` / `encaminhar_para_equipe`), o motivo passa a incluir a última fala do cliente (até 300 caracteres), em vez de só o assunto.
- Testes: `tests/whatsapp/roteamento.test.js`.
- **Publicar**: a função `whatsapp-evolution` precisa ser publicada manualmente em cada ambiente (HML primeiro). Não foi publicada.

### Indicadores do atendente virtual (IA) e testes de conversa (12/2026)

- **Migration 320** (`app_whatsapp_ia_indicadores`, só leitura, só gestor): conversas atendidas pela IA, quantas **resolveu sem a equipe**, quantas a equipe teve de assumir, **pedidos fechados pela IA** (não cancelados) e mediana da **1ª resposta da IA**. Aparece como cartão "🤖 Atendente virtual (IA)" em **CRM → Passivo** (`IndicadoresIa.jsx`), com alerta se a IA resolve menos da metade sozinha ou demora mais de 1 min (só com ≥ 20 conversas). Sem a migration, o cartão fica escondido.
- Testado em HML (só leitura, 92 dias): 17 conversas, IA respondeu 15, 9 resolvidas sem a equipe, 9 pedidos pela IA, 1ª resposta mediana 10 s.
- **Testes de conversa** (`tests/whatsapp/conversas-golden.test.js`): roteiros simulados da IA cobrindo pedido confirmado, pedido recusado pelo banco, falha da ferramenta, chamada ao atendente, encaminhamento à equipe, recusa do modelo, ferramenta desconhecida, laço infinito e as regras do prompt que não podem sumir (não inventar, ser honesto sobre ser IA, preço só do banco).
- Ativar: migration 320 (depois da 239/222) → publicar o front.

**Exceção ao "nada em massa" (15/12/2026):** a campanha do CRM Clientes envia aos poucos, com limites — ver `docs/dev/crm-clientes.md`.
