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

Plano: módulo `whatsapp` no fallback do plano Prime (`src/lib/plans.js`). Para
liberar em planos do banco, incluir o módulo em `tab_plano_modulos` (decisão comercial).
