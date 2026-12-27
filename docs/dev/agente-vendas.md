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
apresentação → estabelecimento → cidade → segmento → mesas → pedidos por link (externo/interno) → como controla hoje → 3 horários → marcado →
lembrete na véspera e 1 h antes. Pula o que já se sabe (inclusive o que o cliente conta sem ser perguntado).
Entende remarcar, cancelar, outro horário, pedir pessoa e PARAR. Retoma quem parou de responder (até 2 vezes, seg–sex 9h–19h, fora de feriado nacional).
Sem resposta para uma pergunta, ou sem horário que sirva, passa para a equipe e fica calado naquela conversa.

## Tela (simplificada em 24/12/2026)
Abas: **Início** (passo a passo do que falta, conversas que precisam de uma pessoa, agenda), **Clientes**, **Testar** e
**Ajustes** (dias, horários, link e texto do produto; o resto, inclusive a lista fria, em "Opções avançadas").
Ligar pede confirmação de que o número é só de vendas, porque o robô de cardápio para de atender nele.

## Funil de vendas simplificado (24/12/2026, etapa 1) — migration 372
Na empresa de vendas (PPV) o menu tem só o WhatsApp: **Atendimento, Funil de vendas e Configurações**. Os restaurantes mantêm
o menu completo, com CRM. Captação ativa e Agente de vendas saíram do menu de todos; as telas continuam no código e abrem só pelo endereço, até o funil novo ser validado.
O 1º contato é sempre manual: `FunilVendasAdmin.jsx` prepara o texto e abre o WhatsApp; "Já enviei" move o cartão.
Cartão novo nasce sem `proxima_acao_em`, então a rotina do agente não envia nada para ele.
**Funil no mesmo número do atendimento de pedidos (centralizado na Burger Station).** O número é conectado uma vez só.
A cada mensagem, `donoDaConversa` decide: pessoa do funil já iniciada → agente de vendas; todos os outros → robô da loja.
- Dois botões independentes na tela do funil: **Atendimento da loja** (`tab_whatsapp_config.robo_ativo`) e **Robô do funil**
  (`tab_agente_config.ativo`). A tela sempre grava `numero_loja_id` = a própria empresa, então o agente nunca toma os pedidos.
- **Liberar demonstração** (migration 373): até `perfil.demo_ate`, o robô de pedidos atende aquele cliente mesmo com o
  atendimento desligado ou pausado. Depois ele volta ao funil na etapa em que estava.
- A 1ª mensagem do Marco pelo celular marca `contatado` (`aoIniciar`), sem pausar o robô, e guarda o `jid` para
  reconhecer a pessoa quando o WhatsApp esconde o telefone. O 1º contato nunca sai sozinho nesse modo.
- Cliente do funil não recebe o lembrete de inatividade da loja.
Exige publicar a função `whatsapp-evolution`.

## Decisão de desenho
Fluxo por regras (não um agente de IA solto): o agente nunca inventa preço, função ou horário e funciona sem chave de IA.
A IA (`ANTHROPIC_API_KEY`) só responde dúvidas, e só com o texto "Sobre o produto" escrito no painel.

## Peças
| Peça | Arquivo |
|---|---|
| Janela "Sincronizar captação" | `src/components/admin/SincronizarCaptacao.jsx` |
| Captação → agente (RPCs, colunas, cron) | `supabase/migrations/340_agente_captacao.sql` (**hml**) |
| Regras puras (as mesmas do simulador da tela) | `supabase/functions/whatsapp-evolution/agenteVendas.js` |
| Banco + envio | `supabase/functions/whatsapp-evolution/agente.js` |
| Entrada (webhook) e rotina (`evento: agente_vendas`) | `supabase/functions/whatsapp-evolution/index.ts` |
| Tabelas, funil automático, RPCs de super admin, cron | `supabase/migrations/334_agente_vendas.sql` (**hml**) |
| Aceite no formulário do site | `supabase/migrations/335_agente_lead_site.sql` (**hml**), `src/landing/components/LeadForm.jsx`, `src/lib/leads.js` |
| Tela WhatsApp → Agente de vendas | `src/pages/admin/AgenteVendasAdmin.jsx` |
| Prévia sem banco | `e2e/agente-app/index.html` |

Entram no agente: quem escreve primeiro, quem envia o formulário público com aceite (333) e quem a equipe cadastra
declarando a autorização, e (migration 340) os contatos sincronizados da captação.

## Captação (lista fria) — migration 340, branch `feat/captacao-agente-envio`

Em 15/12/2026 o dono do projeto pediu o 1º contato para os contatos da captação pelo número oficial
(18 99607-5887), o que muda a decisão de 11/12 ("sem contato frio pela Evolution").

**Riscos que continuam valendo:** a Evolution não é a API oficial (denúncias podem bloquear o número, o mesmo usado
em outras rotinas) e o contato é sem autorização prévia (LGPD: legítimo interesse; validar com advogado).

- **Sincronizar** (Funil de vendas ou Agente de vendas → Ajustes → Opções avançadas): coloca na fila e cria o cartão. Não envia.
  "Tirar da fila" desfaz quem ainda não recebeu nada.
- **Envio**: só com "Enviar o 1º contato" ligado na Configuração (nasce desligado). Seg–sex 9h–17h, um por vez,
  10/dia (máx. 20), intervalo de 5 min, sem retomada de quem não responde.
- **Mensagem**: diz quem é, que o número veio dos dados públicos de CNPJ e como sair (PARAR).
- **Pausa sozinho**: 3 falhas de envio no dia, ou mais de 15% de recusa depois de 15 envios.
- Resposta automática do WhatsApp do estabelecimento é ignorada; reclamação ("spam", "não mande") encerra.

**Para ligar em HML, nesta ordem, com autorização:** juntar a branch em `homologacao` → rodar a 340 → publicar
`whatsapp-evolution` → publicar o front → sincronizar poucos contatos → conferir o texto → ligar o 1º contato.
Com o agente ligado, o número da empresa deixa de atender pedidos pelo robô.

Ensaiada num PostgreSQL 18 descartável (15/12). Envio real não foi feito.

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

## Conversas do funil (aba "Conversas")

- `ConversasFunil.jsx`: lista e chat só de quem está no funil. Atualiza a cada 5 s com a aba visível.
- 1ª mensagem: vem pronta e sai por clique, um cliente por vez (ação `funil_iniciar`, só super admin → `agente.iniciar`). Trava atômica contra envio duplo, respeita quem recusou contato, sem reenvio automático. Falhou: o cartão volta para "Para contatar".
- Depois da 1ª mensagem o robô continua. Qualquer outra resposta da pessoa pausa o robô só naquele cliente; "Robô" devolve.
- Atendimento e contador do menu escondem, para o super admin, quem já foi iniciado no funil (`idsDoFunil`, mesma regra de `donoDaConversa`). Em demonstração, o cliente volta a aparecer no Atendimento.
- Sem migration nova. Publicar o site e a Edge Function `whatsapp-evolution`.

## Conversa conduzida pela IA (funil)

- `promptConversa` + `lerConversaIA` (`agenteVendas.js`): a IA escreve a resposta, anota os dados (`perfil.cargo`, `dificuldade`, `pedidos_dia`...) e sugere uma ação. Só vale no funil (`numero_loja_id`) e com o texto do produto preenchido.
- Ficam no código: PARAR, recusa, pedido por uma pessoa, resposta automática, escolha e oferta de horários, preço (vai para o Marco) e "quer fechar" (vai para o Marco com os dados). Depois de 16 trocas, oferece horários.
- Resposta com preço, ou dizendo ser o Marco ou uma pessoa, é descartada. IA fora do ar: voltam as perguntas fixas.
- 1ª mensagem: `primeiraMensagem` combina abertura, pergunta do segmento, apresentação e convite por cliente; "Gerar outro texto" troca a combinação.

## Envio automático da 1ª mensagem (só quem autorizou)

- No chat do cartão a pessoa informa como o cliente autorizou; `app_funil_autorizar` (migration 374) registra e põe na fila (`proxima_acao_em`).
- `contatoAutorizado` (`agente.js`): exige `auto_ativo` e o robô do funil ligado, dia útil das 9h às 17h, até 15 por dia (contando os envios no clique) e no mínimo 10 minutos entre eles. Usa `iniciar`, com a mesma trava e o mesmo bloqueio de quem recusou.
- Falhou: sai da fila e avisa no cartão. Três falhas no dia pausam. Lista de CNPJ sem autorização nunca entra.
- Ordem: publicar a função, aplicar a 374, publicar o site.

- Um turno, uma mensagem. A 1ª mensagem avisa que o assistente virtual responde; por isso o robô não se apresenta depois. Se o texto foi editado sem esse aviso, ele se apresenta na primeira resposta. Se perguntarem se é robô, ele confirma.

## Reunião no Google Meet

- `scripts/google-reuniao/Codigo.gs` roda na conta Google de quem apresenta (App da Web) e cria o evento com link do Meet na agenda dele. A função chama com `GOOGLE_REUNIAO_URL` e `GOOGLE_REUNIAO_CHAVE` (segredos do Supabase, nunca no repositório).
- Cliente escolheu o horário: `reuniao.js` cria a reunião, o link vai na confirmação e nos lembretes e fica em `perfil.reuniao`. Cancelou ou remarcou pela conversa: o evento é apagado.
- Sem segredos ou com o Google fora do ar, a apresentação fica marcada e aparece "Falta enviar o link da reunião"; o botão "Criar reunião e enviar o link" resolve.
- Limite: mudar a etapa pela tela não apaga o evento do Google.

## Retorno a quem parou de responder (24/12/2026) — migration 375

- Regras puras em `retornoFunil.js` (a tela usa as mesmas); banco e envio em `agente.js` (`retornos`). Chave `retorno_ativo`, nasce desligada.
- Sequência por dias de silêncio: 2, 5, 10, 20, 35, 50, 65 e 80. No dia 90, `encerrado` com o motivo "Sem retorno em 3 meses" (sem marcar `nao_contatar`). Se a pessoa escrever depois, a conversa do funil recomeça.
- Envio automático só para quem autorizou (`consentimento_em`) ou já respondeu. Para os outros, um lembrete no cartão com o texto pronto, que sai só no clique. **Não abrir essa regra:** insistir com quem não autorizou é spam e põe o número em risco.
- Dia útil, 9h às 17h, até 20 por dia, no intervalo do envio automático. Um envio por execução. Três falhas no dia pausam.
- Segura o envio: conversa assumida, mensagem do cliente sem resposta, qualquer mensagem nos últimos 2 dias, demonstração liberada.
- Substitui, no funil, as 2 retomadas automáticas antigas (24 h e 48 h): com a chave desligada, não sai retorno nenhum.
- A IA escreve o retorno de quem já conversou; com preço, ou se passando por pessoa, vale o texto fixo.
- Ordem: publicar a função, aplicar a 375, publicar o site, ligar a chave.
- Colunas: Novos contatos, Aguardando resposta, Em conversa, Interessados, Apresentação marcada, Sua vez, Em negociação e Sem interesse. Celular: blocos para escolher a etapa; tablet 2 colunas, notebook 4, a partir de 1800 px 8.

## Contatos do dia pela base de CNPJ (24/12/2026) — migration 376

- `app_funil_lote_diario()` roda no banco (`pp-funil-lote-diario`, 8h, seg–sex, fora de feriado). Até `captacao_por_dia` (15) por dia útil, na ordem de `captacao_cidades`; pausa com 60 da base em `para_contatar`. Repetir no mesmo dia não duplica. Chave `captacao_diaria`, nasce desligada.
- Cartão: `origem = captacao`, `estado = para_contatar`, `perfil.lote` e `perfil.cnpj`, sem `consentimento_em` nem `proxima_acao_em`. **Nada é enviado:** a 1ª mensagem sai no clique, e a tela monta o texto.
- Base: Funil → Captar clientes → Importar base (`app_captacao_importar`, agora com `contato` e CNPJ alfanumérico). A Receita publica uma por mês. O arquivo tem dados de pessoas: não vai para o Git.
- Não depende da função `whatsapp-evolution`. Ordem: aplicar a 376, publicar o site, importar, ligar.

## Link e QR Code de vendas (24/12/2026)

- Regras em `linkVendas.js`; tela em `LinkVendasFunil.jsx` (Captar clientes). Um link `wa.me` por canal de divulgação; a frase pronta leva o canal.
- `entradaPeloLink` (`agente.js`): quem escreve a frase e não está em conversa no funil entra autorizado (escreveu primeiro) e recebe uma resposta curta e fixa. Se já perguntou algo junto, responde a IA. Quem pediu para não receber não entra; com o robô do funil desligado, segue o atendimento da loja; telefone oculto vira aviso para a equipe.
- 1ª mensagem do funil encurtada: abertura, pergunta do segmento, quem é com convite, e saída com o aviso do assistente.
- Sem migration. Publicar a função `whatsapp-evolution` e o site.
- Quem já tem apresentação marcada e toca no link de novo recebe o lembrete do horário; se o horário passou, a equipe é avisada.

## Venda fechada, motivo da perda e resultado da apresentação (27/12/2026) — migration 402

- Etapa nova **Venda fechada** (`convertido`): pede o valor (opcional). O robô não responde a quem já comprou; PARAR bloqueia o contato sem desfazer a venda.
- **Sem interesse** pela tela exige o motivo (`MOTIVOS_PERDA`). Recusa na conversa grava "Sem interesse"; 3 meses de silêncio, "Não respondeu".
- Apresentação que já passou pede o resultado no cartão: realizada (Em negociação) ou não compareceu (Sua vez). A futura pode ser cancelada; o cliente não é avisado.
- O cartão do CRM (331) acompanha: ganha, perdida com motivo ou reaberta. `arquivado_em` tira do quadro sem apagar; mudou de etapa, volta.
- A captação antiga (311) não responde mais no número que o funil divide com os pedidos.
- Ordem: publicar a função `whatsapp-evolution`, aplicar a 402, publicar o site e, por fim, rodar `supabase/manual/homologacao/funil-etapa1-2026-12-27/1_ajustes_do_funil.sql`.

## Mesma pessoa, dois assuntos: funil ou loja (27/12/2026)

- Regras em `assunto.js`. A cada mensagem de quem está no funil: falou de pedido (cardápio, quero pedir, meu pedido, taxa de entrega) → atendimento da loja; falou do Pedido Prime, sistema, apresentação ou reunião → funil. Sem pista, continua com quem já estava.
- `perfil.loja_ate`: a conversa fica com a loja por 2 h, renovadas a cada mensagem, e aparece no Atendimento. Valem as regras da loja (robô ligado, sem atendente na conversa). Pedido mais recente que a conversa do funil também conta; pedido feito em demonstração, não.
- Cliente da loja que demonstra interesse claro no sistema entra no funil mesmo sem o link.
- Apresentação marcada: "oi" recebe o lembrete do horário; depois do horário, ou com outro recado, o robô responde e o cartão avisa. A mesma resposta não se repete em 3 h.
- Sem migration. Publicar a função `whatsapp-evolution` e o site.
