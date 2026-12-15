# Monitor SEFAZ (menu Fiscal › Monitor SEFAZ)

Branch `feat/monitor-sefaz` (worktree `pp-monitor-sefaz`).
15/12/2026: código `300b83fa` na `homologacao` (deploy Ready) e migration 339 aplicada no banco de HML. PROD não mexida.

## O que faz
NFC-e, NF-e e CT-e nas 27 UFs: operando / instável / indisponível / sem dados, contingência, orientação por UF,
destaque da UF da loja, histórico de 24 h. Atualiza sozinho a cada 1 min com a tela aberta.

## Fontes
| Fonte | Cobre | Certificado |
|---|---|---|
| Portal nacional da NF-e | todos os autorizadores, SVC-AN, SVC-RS | não |
| Portal do CT-e | todos os autorizadores | não |
| Portal DF-e da SVRS | NFC-e de RS e das UFs atendidas pela SVRS | não |
| Página inicial do portal da NF-e | contingência SVC-AN ativada/agendada | não |
| `NFeStatusServico4` | NFC-e de SP, MG, PR, MS, MT, AM, GO; SVC-RS por UF | A1 escolhido pelo super admin |

Consulta direta no máximo a cada 5 min (3 min no botão). Dado com mais de 15 min aparece como "sem dados".

## Arquivos
- `server/fiscal/monitor/` (páginas, coleta, acesso) — dentro de `api/fiscal-emitir.js` (limite de funções da Vercel)
- `src/lib/fiscal/sefazMapa.js`, `src/lib/fiscal/monitorSefaz.js`, `src/components/admin/fiscal/MonitorSefaz.jsx`
- `supabase/migrations/339_monitor_sefaz.sql`

## Gráfico de 24 horas (15/12, em HML: f80c625e + migration 347 aplicada)
Abre no estado da loja; linha minuto a minuto (ou barras por hora) para NFC-e, NF-e e CT-e, indicador "Ao vivo"
com o último minuto lido. Precisa da migration 347 (era 340; renumerada em 15/12 porque 340–346 já estavam em uso por outras sessões) (`tab_sefaz_hora`, 60 caracteres por hora);
ela também passa a coleta agendada para 1 min (só chama se os segredos existirem). Leitura vale até 6 min;
buraco maior fica em branco. Os segundos na tela são do relógio: as SEFAZ não são consultadas por segundo.

## Aviso por WhatsApp quando a SEFAZ cair (15/12, em HML: 26d0492e + migration 349)
Cartão no Monitor SEFAZ (gestor da loja): até 5 celulares, NFC-e/NF-e/CT-e, avisar volta, avisar instabilidade. A cada minuto a função
`whatsapp-evolution` (evento `avisos_sefaz`, `sefazAviso.js`) compara `tab_sefaz_status` da UF da loja com o último aviso (por estado, não por evento):
cai há 2 min → avisa; volta estável há 3 min → avisa a volta; pausa de 15 min após a volta; no máximo 12 avisos/dia; dado com mais de 10 min não vale.
Sai pelo WhatsApp DA LOJA (precisa estar conectado). Desligado por padrão. Migration 349 (tabelas fechadas + cron de 1 min só se houver loja ligada).
**Estado em HML (15/12):** 349 aplicada, função publicada pelo usuário a partir de `pp-monitor-sefaz`
(publicar de outra pasta não pega: o cartão mostra "Ação inválida"), teste real enviado e recebido, aviso LIGADO para a loja 9
(Burger Station; NFC-e + NF-e; só o número autorizado). A rotina de 1 min responde `{ok:true,enviados:0}` com a SEFAZ normal. A cópia `sefazMapa.js` da função deve ser idêntica à de `src/lib/fiscal` (o teste confere).

## Pendências
1. Tela conferida logada em HML (15/12, 02:11): CT-e e SVRS lidos pela Vercel; só as 2 páginas do portal da NF-e falham (certificado).
2. Portal da NF-e: resolvido em 15/12 com a intermediária "Root YR" assinada pela ISRG X1
   (`server/fiscal/sefaz/letsencrypt/`, só para as páginas do monitor). Se o portal trocar de cadeia, atualizar ali.
3. Certificado A1 da consulta direta: em HML, Burger Station (loja 9) escolhida em 15/12; 27 UFs operando na NFC-e, 0 sem dados.
   Em PROD escolher à parte, com autorização do dono.
4. Histórico com a tela fechada: migration 348 faz a coleta agendada usar `release_executor_secret` (Vault) =
   `RELEASE_EXECUTOR_SECRET` (Vercel), que já existem em HML; basta `sefaz_monitor_url`. Segredo próprio é opcional
   (`sefaz_monitor_secret` + `SEFAZ_MONITOR_SECRET`). Em PROD: conferir se o Vault/Vercel têm um dos dois.
5. PROD: pela tela "Atualizar Produção" (349 + função juntas; o usuário publica a função de `pp-monitor-sefaz`; depois ligar o aviso e escolher o A1 de lá).
7. Não é do monitor: `pp-ifood-sync` (cron de 30 s) dá 401 em HML por causa do segredo `IFOOD_SYNC_SECRET` — a sessão do iFood cuida.
6. `server/fiscal/contratoBanco.test.js` estoura os 5 s nesta máquina (passa com `--testTimeout=60000`).

## Sugestões
- Aviso por WhatsApp/push quando a UF da loja cair ou voltar.
- Selo de status no topo do caixa/PDV.
- Sinal próprio: taxa de falha das emissões reais das lojas por UF.
