# Integração com o Pipedrive (CRM de vendas do Pedido Prime)

Estado: a função está publicada em **HML** (com a regra de super admin, 14/12) e a migration 330 aplicada lá. **Nunca falou com um Pipedrive real** (não conferi se há token configurado). Branch com a correção: `fix/captacao-super-admin`, ainda sem push.

## O que faz
- **Pedido Prime → Pipedrive:** leads que **já responderam** (`respondeu`/`interessado`) viram **organização + pessoa + negócio + nota de origem** (de onde veio o contato e quando). **Nunca** a lista fria inteira (minimização de dados e custo). Quem está na lista de bloqueio ou pediu para sair não vai.
- **Sem duplicar:** procura a pessoa pelo telefone (busca exata) e reaproveita; quem já tem negócio não é reenviado.
- **Pipedrive → Pedido Prime:** webhook de negócio atualizado. **Ganho** → lead `convertido`; **perdido** → `sem_interesse` (e a fila simulada do lead é cancelada). **Nunca reverte** `opt_out` nem desfaz `convertido`.
- **Painel:** CRM/Captação ativa → seção "Pipedrive": enviados, aguardando, botão "Enviar interessados ao Pipedrive". Lead enviado ganha a etiqueta "no Pipedrive".
- Em caso de limite da API (429) o lote para e continua na próxima vez; falha em um lead não derruba os outros.

## Quem pode usar
Só o **super admin**: o token é o da conta da plataforma. A função confere `app_is_super`, e as RPCs da captação também (migration `330_captacao_somente_super_admin.sql`). Em HML: aplicar a 330 e publicar a função.

## Peças
| Peça | Onde |
|---|---|
| Regras e cliente HTTP (fetch injetado) | `supabase/functions/pipedrive-sync/pipedrive.js` |
| Edge Function (painel + webhook) | `supabase/functions/pipedrive-sync/index.ts` |
| Colunas `pipedrive_person_id/deal_id/sync_em` | migration `321_captacao_pipedrive.sql` (depois da 319) |
| API/tela | `src/lib/captacaoFriaApi.js`, `src/pages/admin/CaptacaoFriaAdmin.jsx` |
| Testes | `tests/pipedrive/pipedrive.test.js`, `src/pages/admin/CaptacaoFriaAdmin.test.jsx` |

## O que você precisa fazer (eu não digito senha nem token)
1. Criar a conta no Pipedrive e um **funil de vendas** (ex.: Novo lead → Demonstração → Proposta → Ganho).
2. Em Pipedrive → Configurações pessoais → API, copiar o **token**.
3. Aplicar a migration 321 em HML e publicar a função e o front:
   ```
   supabase functions deploy pipedrive-sync --no-verify-jwt --project-ref zzixvyspwszewhxzusot
   supabase secrets set --project-ref zzixvyspwszewhxzusot PIPEDRIVE_API_TOKEN=<token> PIPEDRIVE_WEBHOOK_SECRET=<senha forte inventada por você>
   ```
   Opcional: `PIPEDRIVE_PIPELINE_ID` e `PIPEDRIVE_STAGE_ID` (sem eles usa o primeiro funil e a primeira etapa).
4. Registrar o webhook (uma vez): ação `registrar_webhook` da função, ou no Pipedrive → Ferramentas → Webhooks (evento *updated · deal*, URL `https://zzixvyspwszewhxzusot.supabase.co/functions/v1/pipedrive-sync?acao=webhook`, usuário `pedidoprime`, senha = `PIPEDRIVE_WEBHOOK_SECRET`).

## Cuidados
- O token vive só nos segredos da função (header `x-api-token`, nunca na URL nem no banco/navegador).
- **Não validado contra o Pipedrive real:** nomes de campos e endpoints seguem a documentação da API v1 (persons, organizations, deals, notes, webhooks) e o formato de webhook v1/v2; no primeiro teste com token, rodar com 1 lead fictício e conferir o negócio criado.
- LGPD: só envia quem já interagiu; a nota registra a origem do contato; "Bloquear" no painel continua valendo. Não enviar e-mail da base (o importador já o ignora).
