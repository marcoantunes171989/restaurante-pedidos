# Painel de Integrações (administrador geral)

Menu **Plataforma › Integrações** (`/admin/integracoes`). Branch `feat/painel-integracoes`
(a partir de `origin/homologacao`).

## Estado em 15/12/2026

- Commit local `2066887f` (feito pelo usuário; o sandbox estrito bloqueia os comandos do
  assistente).
- Reteste (`src/lib`, `tests/whatsapp`, `tests/api`, cerca de escrita): 4398 passaram, 0
  falhas. Build concluído.
- Suíte completa anterior à correção: as 9 falhas alheias (tempo esgotado e falta do
  `openssl`) não foram rodadas de novo.
- **Conferência na tela ainda não feita.**
- Migration `342_integracoes_controle_consumo.sql` (renumerada: outras sessões já usam a
  339): **aplicada em HML em 15/12/2026** (tabelas, 5 funções, permissões e as 3 travas
  de manutenção conferidas no banco). **PROD: não aplicada.**
  As consultas sobre tabelas já existentes foram conferidas em HML (somente leitura);
  as tabelas e funções novas ainda não rodaram em banco nenhum.
- Enviado para `homologacao` em 15/12/2026 (`42e0c479`) e conferido logado no site de
  HML: números reais (Burger Station: 479 envios de WhatsApp, 165 respostas de IA, 51
  notas), alertas, detalhe da empresa e gravação de limite (testado e desfeito).
- Função `whatsapp-evolution` publicada em HML em 15/12/2026 (`npx supabase functions
  deploy ... --project-ref zzixvyspwszewhxzusot`, após manutenção do Supabase). Conferido:
  mensagem de teste gerou custo de IA (US$ 0,0118) na Burger Station.
- **Cotação automática** (commit local, falta HML): ao abrir a tela, se o dólar falta ou tem mais
  de 12 h, o painel busca o PTAX do Banco Central (reserva: AwesomeAPI) e grava em `usd_brl`
  pela própria RPC de preços. Código em `src/lib/cotacao.js`. Preços dos modelos conferidos com
  a tabela oficial (Opus 5.5, Opus 4.8, Sonnet 5.5, Haiku 5.5); modelo sem preço já aparece no aviso.
- Áudio sem medição em HML: falta `STT_API_KEY`/`OPENAI_API_KEY` (decisão: deixar assim).
- **PROD (15/12/2026):** a 342 original não rodava lá (faltam iFood 242, notificações, push e a
  coluna do e-mail do formulário; o histórico do banco de PROD vai só até a 281). A 342 foi
  adaptada (relatório só usa fontes existentes) e aplicada em PROD pelo conector, com autorização.
  Conferido: 4 tabelas com RLS, 5 funções com os grants certos. Não testada em HML.
- **Falta:** PROD pela tela
  (migration 342 + função). Nada publicado em PROD.

## Ordem para colocar em HML

1. Ligar as dependências na worktree e rodar testes, lint e build.
2. Commit.
3. Rodar a 342 no SQL Editor de **homologação**.
4. Sincronizar com `homologacao` (site e `/api`).
5. Publicar a função `whatsapp-evolution` (mede IA, áudio e campanhas e aplica os bloqueios).
6. Conferir a tela em HML.

Antes do passo 3 a tela só mostra o aviso de que falta a migration; o servidor
continua funcionando (sem resposta do banco, tudo segue liberado).

## De onde vêm os números

| Integração | Fonte | Bloqueável |
|---|---|---|
| WhatsApp | `tab_whatsapp_mensagem` (histórico) | não |
| IA no WhatsApp | respostas: mensagens `origem='ia'`; tokens: `tab_integracao_consumo` | sim |
| Áudio para texto | `tab_integracao_consumo` | sim |
| Copiloto IA | `tab_integracao_consumo` | sim |
| Campanhas | `tab_whatsapp_campanha_envio` | sim |
| Notas fiscais | `loja_fiscal_documento` | não |
| Pix | `tab_whatsapp_cobranca` | não |
| Notificações | `tab_notificacoes` (geradas, não entregas de push) | não |
| iFood | `tab_pedido_canal_externo` | não |
| E-mail | `tab_leads` (site) e `tab_integracao_consumo` (XML fiscal) | não |

Tokens, custo, áudios e Copiloto só existem a partir da publicação do servidor.
Custo é **estimativa** pelos preços de `tab_integracao_preco` (editáveis na tela),
não a fatura do fornecedor.

## Fora do escopo / a decidir

- As tabelas de controle e preço têm a trava de manutenção no próprio script
  (como a 331 a 334); o manifesto da cerca de escrita não muda.
- Não medidos: consultas de CEP/CNPJ e mapas (feitas direto do navegador),
  dúvida do agente de vendas aparece como "Plataforma".
- O Edge Function `copiloto-ia` não é usado pela tela (ela usa `/api/copiloto-ia`).
