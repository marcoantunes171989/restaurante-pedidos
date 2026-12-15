# Agente de vendas pelo WhatsApp

Branch `feat/crm-agente-captacao`. Estado em 15/12/2026: **em HML** (334, 335, 337 e 338 rodadas; funções
`whatsapp-evolution` e `email-lead` publicadas; testado pelo WhatsApp até marcar e cancelar). PROD não recebeu.

## Pendências
| O quê | Quem |
|---|---|
| Conta no Resend, domínio verificado e segredos `RESEND_API_KEY` / `EMAIL_REMETENTE` | usuário |
| Preencher "Sobre o produto" (planos, preços, implantação) | usuário |
| Chip próprio de vendas para a empresa Pedido Prime Vendas (PPV) | usuário |
| Testar o 1º contato de quem veio pelo site, o lembrete e a resposta da IA | em HML |
| Publicar em PROD (tela Atualizar Produção; lá não há WhatsApp nem pg_cron configurados) | usuário |

## O que faz
apresentação → nome do restaurante → cidade → como controla hoje → 3 horários → marcado → lembrete na véspera e 1 h antes.
Entende remarcar, cancelar, outro horário, pedir pessoa e PARAR. Retoma quem parou de responder (até 2 vezes, seg–sáb 9h–19h).
Sem resposta para uma pergunta, ou sem horário que sirva, passa para a equipe e fica calado naquela conversa.

## Decisão de desenho
Fluxo por regras (não um agente de IA solto): o agente nunca inventa preço, função ou horário e funciona sem chave de IA.
A IA (`ANTHROPIC_API_KEY`) só responde dúvidas, e só com o texto "Sobre o produto" escrito no painel.

## Peças
| Peça | Arquivo |
|---|---|
| Regras puras (as mesmas do simulador da tela) | `supabase/functions/whatsapp-evolution/agenteVendas.js` |
| Banco + envio | `supabase/functions/whatsapp-evolution/agente.js` |
| Entrada (webhook) e rotina (`evento: agente_vendas`) | `supabase/functions/whatsapp-evolution/index.ts` |
| Tabelas, funil automático, RPCs de super admin, cron | `supabase/migrations/334_agente_vendas.sql` (**hml**) |
| Aceite no formulário do site | `supabase/migrations/335_agente_lead_site.sql` (**hml**), `src/landing/components/LeadForm.jsx`, `src/lib/leads.js` |
| Tela WhatsApp → Agente de vendas | `src/pages/admin/AgenteVendasAdmin.jsx` |
| Prévia sem banco | `e2e/agente-app/index.html` |

Entram no agente: quem escreve primeiro, quem envia o formulário público com aceite (333) e quem a equipe cadastra
declarando a autorização. **Sem lista fria** (decisão de 11/12 em `captacao-whatsapp-cnpj.md`).

## Formulário da landing (335)
A caixa "Quero receber mensagens…" vem desmarcada e é opcional. Só com ela marcada o site chama
`pub_criar_lead_com_aceite`, que grava o lead como antes, guarda `tab_leads.aceite_contato_em` e cria o contato no
agente (origem `site`, já com o nome do restaurante, então o agente não o pergunta). Fica de fora quem está em
`nao_contatar` ou no bloqueio da captação, e quem já está com o agente. Com o agente ligado em mais de uma empresa,
vale a de menor id. Sem a 335 (PROD), o formulário envia como antes e **o aceite marcado não é guardado**.
Quem aceitou com o agente desligado fica só em `tab_leads`: não entra depois sozinho.
O formulário não confirma que o número é de quem preencheu; valem os limites da 216 e o teto diário do agente.

## Para ligar em HML (cada passo precisa de autorização)
1. Juntar a branch em `homologacao` (outra sessão pode ter mexido na função: conferir antes).
2. Rodar `334` e depois `335` no SQL Editor de HML (`zzixvyspwszewhxzusot`). Precisa de 310, 311, 331–333.
3. Publicar a função `whatsapp-evolution` a partir da `homologacao`.
4. Usar uma empresa e um chip **só de vendas**: com o agente ligado, o número não faz mais pedidos pelo robô.
5. Conectar o WhatsApp dessa empresa, ligar o robô, preencher a Configuração e ligar o agente.
6. Testar com o telefone autorizado, do 1º "oi" até o lembrete.

## Limites conhecidos
- Lembretes e retomadas dependem de `pg_cron`; a PROD não tem, e lá o WhatsApp também não está configurado.
- O link da sala não é gerado: cole um fixo em "Onde será a apresentação" ou a equipe envia.
- A agenda é própria; não sincroniza com Google Agenda.
- A Evolution API não é oficial: volume alto de 1º contato pode banir o número (teto padrão: 20 por dia).

## Verificação feita
Suíte completa, build e lint; 334, 337 e 338 ensaiadas num PostgreSQL 18 descartável; em HML, conversa real pelo
WhatsApp (apresentação, perguntas, horário, confirmação, cancelamento, funil e tarefa) e entrada pelo formulário do site.

## E-mail de confirmação do formulário (migration 338)

- Função `email-lead` (Resend). Segredos: `RESEND_API_KEY` e `EMAIL_REMETENTE` (domínio verificado no Resend).
- Publicar: rodar a 338, `supabase functions deploy email-lead --no-verify-jwt`, enviar o front.
- Sem os segredos nada é enviado e o formulário continua igual.
