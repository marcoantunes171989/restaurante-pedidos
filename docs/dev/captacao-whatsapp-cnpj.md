# Captação de clientes pelo WhatsApp (base pública de CNPJ)

Estado: **proposta + código local em modo SIMULAÇÃO** (12/2026). Nada enviado, nada ligado, migration **319 não aplicada**.
Branch: `feat/captacao-whatsapp-cnpj` (a partir de `origin/homologacao`).

> Regra de ouro: este material **não** liga disparo a terceiros. Ligar exige autorização explícita e separada do dono do projeto, depois de ele revisar a seção 4 e responder a seção 7.

---

## 1. Auditoria do que já existe (somente leitura)

### Como funciona hoje (migrations 310–315 + função `whatsapp-evolution`)

| Etapa | Hoje |
|---|---|
| **Entrada do lead** | Só entra quem **escreve primeiro** para o número (link `wa.me`, QR Code, anúncio, bio). Não existe lista fria: o texto da 311 diz "nada de lista fria". |
| **Abordagem** | Com `captacao_ativa` ligada, a 1ª mensagem recebida dispara a apresentação (`captacao.js`, texto editável). O robô de cardápio fica pausado nesse número. |
| **Respostas** | `classificarRespostaLead`: sim/preço → *Interessado* (equipe chamada, robô cala 2 h); "depois" → *Aguardando retorno* (+3 dias); "não quero/já tenho sistema" → *Sem interesse* + `nao_contatar`; dúvida → equipe. |
| **Opt-out** | `detectarOptOut` (crm.js): mensagem **inteira** e curta (≤ 60 caracteres) como "parar", "sair", "não quero receber". Grava `nao_contatar` em `tab_whatsapp_crm_contato` e confirma por texto. "VOLTAR" reverte. O envio manual da equipe é barrado para quem está `nao_contatar`. O opt-out é checado **antes** do funil de captação. |
| **Limites / horário** | Não há limite diário nem intervalo para captação (hoje só responde ao que chega, 1 resposta por mensagem). O horário de atendimento (313) vale para o atendimento da loja, não para campanha. |
| **Métricas** | O CRM mostra etapas do funil. Não há contagem de enviadas/dia, taxa de opt-out nem de conversão por segmento. |
| **Landing** | `tab_leads` (072) recebe cadastro do formulário; leitura já restrita (211). Não se conecta ao funil do WhatsApp. |

### Buracos encontrados

1. **Sem lista fria** (de propósito) → a captação depende de o lead chegar sozinho; não escala.
2. **Texto de opt-out errado para lead frio**: `textoOptOut` diz "os avisos dos seus **pedidos** continuam" — quem nunca pediu estranha. Falta texto próprio do funil de captação (já preparado aqui: `TEXTO_CONFIRMA_SAIDA`; a troca em `index.ts` fica para quando o envio for autorizado, para não conflitar com a outra sessão do CRM).
3. **Detector de saída estreito**: só frase inteira exata. "Não tenho interesse, pode parar" cai como *sem interesse* (ok, também bloqueia), mas "isso é spam", "me remove", "cancelar", "quem é você?" não são tratados. Em contato frio isso é risco jurídico e de banimento. Preparado: `classificarRespostaFria` (optout / denúncia / origem / interesse / depois / dúvida; na dúvida, **sair vence**).
4. **Bloqueio por loja, sem lista global**: quem pediu para parar numa linha pode ser abordado por outra. Aqui a lista é por loja (`tab_captacao_bloqueio`); recomendo uma lista global da plataforma quando houver mais de uma linha de captação.
5. **Apresentação sem transparência de origem**: não diz como o número foi obtido (LGPD art. 9º). Os modelos novos dizem "dados públicos de empresas (CNPJ)".
6. **Sem limite, intervalo, aquecimento nem disjuntor** para envio ativo. Criados em `src/lib/captacaoFria.js` (testados).
7. **Sem registro de base legal / retenção / pedido do titular** (acesso, eliminação). Ver seção 4.
8. **Envio manual da equipe sem teto** (`enviar` na função): alguém pode disparar dezenas de mensagens seguidas pela tela. Sugestão futura: aplicar o mesmo teto/intervalo.
9. **Evolution API é não oficial** (WhatsApp Web emulado): qualquer volume de contato frio coloca o número em risco (seção 5).

---

## 2. Fonte de dados: base pública de CNPJ por segmento

### Onde obter (sem raspar nada)
- **Receita Federal — Dados Abertos do CNPJ** (portal dados.gov.br → "Cadastro Nacional da Pessoa Jurídica – CNPJ"; arquivos mensais `Estabelecimentos0..9.zip`, `Empresas0..9.zip`, `Municipios.zip`, `Cnaes.zip`). Download **manual** feito por você; confira o link e os termos de uso vigentes na página oficial no dia do download (a URL já mudou de endereço antes). Ordem de grandeza: alguns GB compactados; roda local, sem internet.
- **Não usar** raspagem de Google Maps, Instagram, iFood, Facebook ou WhatsApp "verificadores": violam termos de uso. Consultas pontuais por CNPJ em APIs públicas só para **conferir** um lead (respeitando limites), nunca para montar a base.

### Filtros (script local `scripts/captacao/importar-cnpj.mjs`)
- **Situação cadastral** = `02` (ativa).
- **CNAE principal** (7 dígitos): restaurantes `5611201`, lanchonetes/sucos `5611203`, bares `5611202/204/205`, padarias `1091102`/`4721102`, marmitaria/delivery `5620104`, bufê `5620102`, ambulantes `5612100`. Pizzaria, hamburgueria, açaí, churrascaria, japonesa e pastelaria **não têm CNAE próprio**: são identificadas pelo nome fantasia dentro de restaurante/lanchonete. *Conferir a lista contra a tabela CNAE vigente do IBGE antes de carga grande.*
- **UF / município** (`--uf SP`, `--municipio-nome "Presidente Prudente"` usando `Municipios.csv`).
- **Telefone**: só celular válido (DDD real + 9 + 8 dígitos); fixo é descartado (sem WhatsApp confiável). **E-mail da base é ignorado** (minimização).
- **Empresário individual (natureza 2135)** excluído por padrão (com `--empresas`): o telefone costuma ser pessoal do dono = dado de pessoa física. Incluir é decisão sua (`--incluir-mei`).
- **Telefone repetido em vários CNPJs** (> 2) é descartado: quase sempre é o contador.
- **Dedup**: por telefone e por CNPJ (no script e no banco, `unique (loja_id, telefone)` e `(loja_id, cnpj)`), e contra a lista de bloqueio e o `nao_contatar` do CRM.

### Do arquivo ao lead
`Estabelecimentos*.csv` → script → `leads-cnpj-AAAA-MM-DD.json` (+ `.csv` para conferir) → painel **Captação ativa → Importar arquivo de leads** (lotes de 500) → `tab_captacao_lead`.

Campos do lead: CNPJ, nome fantasia (ou razão social), CNAE, **segmento**, UF, município, telefone (chave DDD+número, igual à do CRM), **origem** (`cnpj_rfb`), **data da fonte**, data de importação, **status** (novo → na_fila → enviado → respondeu → interessado → convertido | sem_interesse | opt_out | invalido | descartado).

Exemplo de uso:
```
node scripts/captacao/importar-cnpj.mjs --estabelecimentos "D:\cnpj\Estabelecimentos*.csv" ^
  --municipios "D:\cnpj\Municipios.csv" --municipio-nome "Presidente Prudente" --uf SP ^
  --empresas "D:\cnpj\Empresas*.csv" --saida D:\cnpj\saida
```

---

## 3. Processo proposto (resumo)

1. **Importar e filtrar** por segmento/cidade (painel, só leitura de números).
2. **Fila simulada**: o planejador (`planejarFila`) mostra quem sairia em cada dia útil, em que horário, com qual modelo — respeitando limite, aquecimento, janela e bloqueio. *Nada é enviado.*
3. **Primeiro contato = pedido de permissão**, não propaganda: "posso te mandar uma apresentação?" + quem somos + de onde veio o contato + como sair. **Sem link.** Uma única mensagem; **sem follow-up automático**.
4. **Resposta**: `SIM` → entra como Interessado e a **equipe humana** assume; `PARAR`/"não quero"/"spam" → bloqueio imediato (trigger no banco liga o CRM à lista de bloqueio) e uma confirmação curta; "quem é você / onde conseguiu meu número" → equipe responde com `TEXTO_ORIGEM`; "depois" → uma única retomada manual.
5. **Acompanhamento** no painel: enviadas, respostas, interessados, convertidos, saídas, por segmento; disjuntor mostra quando o processo se pausaria.

### Parâmetros iniciais sugeridos
| Item | Valor |
|---|---|
| Limite diário | **10** (decidido; teto duro do sistema: 50) |
| Aquecimento | semana 1: 5/dia · semana 2: 10 · semana 3: 15 · semana 4+: 10 (limite) |
| Intervalo entre mensagens | aleatório de 90 a 240 s |
| Horário | seg–sex, 09:00–17:00 (Brasília) |
| Disjuntor | pausa se ≥ 15 enviadas e saídas > 8 %, ou falhas > 15 %, ou 3 falhas seguidas, ou denúncias > 2 % |
| Follow-up | nenhum automático |

---

## 4. Plano de conformidade (LGPD e regras do WhatsApp)

> Não substitui parecer jurídico. Recomendo validar com advogado antes de ligar.

- **Base legal**: legítimo interesse (LGPD art. 7º, IX) para prospecção **B2B**, com **teste de balanceamento** documentado (finalidade legítima, necessidade, expectativa do titular, salvaguardas). A publicidade do dado **não dispensa** finalidade e transparência (art. 7º §3º). Documentar em um registro curto (LIA) e no RIPD se houver volume.
- **Finalidade**: única — oferecer o Pedido Prime a estabelecimentos de alimentação. Sem revenda/compartilhamento da lista.
- **Transparência** (art. 9º): a 1ª mensagem diz quem somos, que o contato veio dos dados públicos de CNPJ e como sair; ter uma página/política de privacidade com canal do encarregado (DPO) — a mensagem fica sem link, então o endereço da política vai na resposta a "quem é você?".
- **Opt-out imediato e permanente**: `PARAR`/`SAIR` e variações; entra na `tab_captacao_bloqueio` (trigger a partir do CRM); nunca mais é importado nem enfileirado (checado na importação, na geração da fila e, no futuro, no envio).
- **Minimização**: sem e-mail, sem sócios, sem endereço pessoal; só o necessário. Empresário individual excluído por padrão.
- **Retenção**: apagar leads sem interação em **12 meses** (a decidir); manter só o telefone na lista de bloqueio (para respeitar a saída).
- **Direitos do titular**: canal para acesso/eliminação (e-mail do encarregado); a ação "Bloquear" do painel atende a eliminação do envio.
- **Limites de envio e horário**: ver tabela da seção 3; texto sem link, sem caixa alta, sem "grátis!!".
- **Registro/auditoria**: cada item da fila guarda texto, horário e status; mudança de status tem data.
- **Segurança no banco**: tabelas novas com RLS ligada e **sem** acesso direto de `authenticated`/`anon`; só RPCs, que exigem **super admin** (migration 330; a 319 aceitava qualquer gestor da loja); envio real **barrado por CHECK** no banco (`modo in ('simulacao','teste')`) e por trava no código.

---

## 5. Risco de banimento (Evolution API) e alternativa oficial

**Evolution API = WhatsApp Web não oficial.** Contato frio a terceiros viola os Termos do WhatsApp (uso comercial/automatizado sem opt-in) e é o padrão que o WhatsApp mais bane. Mesmo com limites, o risco **não** chega a zero: denúncias de poucos destinatários podem banir o chip — e é o **mesmo número** que atende as lojas? **Nunca use o número principal/atendimento para captação.**

Mitigações (reduzem, não eliminam): chip dedicado e antigo, perfil comercial completo, aquecimento gradual, 20/dia, janela comercial, intervalos aleatórios, texto variado e sem link, opt-out visível, parar ao primeiro sinal (disjuntor).

**Alternativa oficial — WhatsApp Business Platform (Cloud API)**: números verificados, templates aprovados pela Meta, qualidade medida, sem risco de banimento por emulação. **Mas atenção:** a política da Meta também exige **opt-in** do destinatário para mensagens de marketing — a API oficial **não libera contato frio**. Ou seja, para a lista de CNPJ o caminho conforme é:
1. **Primeiro contato por canal que não exige opt-in prévio** (ligação do comercial, e-mail B2B corporativo com opt-out, formulário, anúncio, visita), pedindo permissão para continuar no WhatsApp;
2. depois, com opt-in, usar a API oficial com templates (utility/marketing) para a apresentação e o acompanhamento.

Se mesmo assim a decisão for o contato frio direto, tratar como **risco aceito pelo dono**, com chip descartável e sem ligar à operação das lojas.

---

## 6. O que foi construído (local)

| Peça | Arquivo |
|---|---|
| Regras puras: segmentos, telefone, CNPJ, lead, dedup, config saneada, aquecimento, janela, planejador de fila, modelos, disjuntor, classificação de resposta fria, indicadores | `src/lib/captacaoFria.js` (+ `.test.js`, 44 testes) |
| Filtro local da base da Receita | `scripts/captacao/importar-cnpj.mjs` |
| Migration **319** (tabelas, trigger de opt-out, RPCs; sem envio) | `supabase/migrations/319_captacao_fria_leads.sql` |
| API do painel | `src/lib/captacaoFriaApi.js` |
| Painel **WhatsApp → Captação ativa** (só super admin): indicadores, leads por segmento, importar, simulação da fila, limites, modelos, lista de leads | `src/pages/admin/CaptacaoFriaAdmin.jsx` (+ teste) |

**Não construído de propósito:** o *worker* que de fato envia (Edge Function). Ele só deve existir depois das decisões da seção 7; o desenho está pronto: lê `tab_captacao_fila` do dia, confere bloqueio + janela + teto + disjuntor **no momento do envio**, envia 1 por vez com o intervalo sorteado, e começa só em modo `teste` (número 18 99699-2216, HML).

### Como ativar (ordem) — só com autorização
1. Rodar `319` no SQL Editor de **HML** (`zzixvyspwszewhxzusot`) → conferir `select app_db_release_write_coverage_probe()` (só leitura).
2. Publicar o front em HML → menu **WhatsApp → Captação ativa** (somente super admin).
3. Gerar o arquivo de leads localmente e importar; revisar a simulação.
4. (Futuro, autorizado) worker em modo `teste` só para o número autorizado; só depois discutir "real".

---

## 7. Decisões que dependem de você

1. **Canal**: manter Evolution (não oficial, com risco) **ou** migrar para API oficial com opt-in? E o primeiro contato será por outro canal (ligação/e-mail)?
2. **Chip**: número **dedicado** só para captação (recomendado)? Qual?
3. **Limites**: 20/dia, 90–240 s, 09–17 h seg–sex, aquecimento 5→20 — aprova ou quer outros?
4. **Textos**: aprovar os 2 modelos de 1º contato (e o `TEXTO_ORIGEM` / `TEXTO_CONFIRMA_SAIDA`); nome de quem assina.
5. **Empresário individual (MEI)**: continua excluído (recomendado) ou incluir?
6. **Segmentos e cidades** da 1ª carga (sugestão: pizzaria + hamburgueria + lanchonete em 1 cidade).
7. **Follow-up**: nenhum (recomendado) ou 1 retomada manual após 5 dias úteis?
8. **Retenção**: 12 meses sem interação?
9. **Jurídico**: validar LIA/legítimo interesse e política de privacidade com encarregado/advogado antes de ligar.
10. **Quando** autorizar o worker em modo teste (HML, só 18 99699-2216)?

---

## 8. Decisões já tomadas (11/12/2026)

- **Canal:** API oficial do WhatsApp, **só com opt-in** (sem contato frio pela Evolution). O primeiro consentimento vem de outro canal; o worker de envio da Evolution não será construído. Falta definir: provedor/número oficial e templates.
- **Limite:** 10 mensagens/dia (padrão do sistema ajustado para 10; mantém aquecimento e janela seg–sex 9–17 h).
- **MEI:** continua excluído.
- **1ª carga:** pizzaria + hamburgueria + lanchonete, 1 cidade **Presidente Prudente/SP** (informada em 11/12/2026).
- **Em aberto:** número/provedor oficial, textos finais, follow-up, retenção (12 meses?), validação jurídica.

### Comando da 1ª carga (Presidente Prudente/SP; MEI excluído por padrão)
```
node scripts/captacao/importar-cnpj.mjs --estabelecimentos "D:\cnpj\Estabelecimentos*.csv" ^
  --municipios "D:\cnpj\Municipios.csv" --municipio-nome "Presidente Prudente" --uf SP ^
  --empresas "D:\cnpj\Empresas*.csv" --cnae 5611201,5611203 --saida D:\cnpj\saida
```
(`5611201` restaurantes e `5611203` lanchonetes cobrem pizzaria e hamburgueria, separadas pelo nome fantasia no painel.)
