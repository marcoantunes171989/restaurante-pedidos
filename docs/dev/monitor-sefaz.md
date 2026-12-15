# Monitor SEFAZ (menu Fiscal › Monitor SEFAZ)

Branch `feat/monitor-sefaz` (worktree `pp-monitor-sefaz`), criada de `origin/homologacao` (b69d5808) em 15/12/2026.
Nada commitado, enviado ou aplicado em banco.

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

## Pendências
1. `tests/server/migrations-rollback.test.js`: o bloco Rollback da 339 precisa terminar em `;`
   (a linha entre parênteses sobre `app_catalogo_telas` quebra a regra).
2. `src/lib/fiscal/comoFunciona.test.js`: falta o passo do Monitor SEFAZ em `comoFunciona.js`.
3. Lint: `react-hooks/set-state-in-effect` na primeira carga de `MonitorSefaz.jsx`.
4. Depois de 1–3: rodar testes e build, commitar, mostrar a tela no navegador.
5. Portal da NF-e: o Node não completa a cadeia do certificado (Let's Encrypt "Root YR" não vem do servidor).
   Sem a raiz/intermediária em `server/fiscal/sefaz/`, essa fonte e a contingência SVC-AN ficam sem leitura.
   A página de NF-e da SVRS e a consulta direta servem de reserva parcial. Nunca desligar a verificação TLS.
6. Migration 339 (HML primeiro, com autorização). Opcional para histórico com a tela fechada:
   `SEFAZ_MONITOR_SECRET` na Vercel e, no Vault, `sefaz_monitor_url` e `sefaz_monitor_secret`.
7. Conferir no site de HML se os portais respondem a partir da Vercel (só foram testados desta máquina).
8. Autorização do dono do certificado A1 antes de usá-lo na consulta direta.

## Sugestões
- Aviso por WhatsApp/push quando a UF da loja cair ou voltar.
- Selo de status no topo do caixa/PDV.
- Sinal próprio: taxa de falha das emissões reais das lojas por UF.
