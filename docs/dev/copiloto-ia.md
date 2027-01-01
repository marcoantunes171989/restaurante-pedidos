# Copiloto IA (layout aprovado em 01/01/2027)

Perguntas sobre a loja em foco, respondidas com os pedidos, produtos e pesquisas já carregados. **Nenhuma resposta chama IA nem tem
custo** (decisão do dono em 01/01/2027: começar só com as respostas prontas). Sem dado, a resposta avisa; nada é estimado.

| Parte | Arquivo |
|---|---|
| Tela, conversas e período | `src/pages/admin/CopilotoIA.jsx` |
| Início (pergunta, perguntas prontas, ideias) | `copiloto/Inicio.jsx` |
| Resposta e mensagem para clientes | `copiloto/Resposta.jsx`, `copiloto/useResposta.js` |
| Entender a pergunta e responder (puro, com testes) | `copiloto/motor.js` |
| Datas da pergunta e recorte dos dados | `copiloto/contexto.js` |
| Ideias para vender mais | `copiloto/ideias.js` |
| Histórico | `copiloto/historico.js`, migration 420 |
| Visual (sobre a base do Dashboard) | `copiloto/copiloto.css` |

## Regras
- Pergunta nova: entra em `PERGUNTAS`, `INTENCOES` e `RESPOSTAS` (`motor.js`). As oito do início estão em `TEMAS`.
- O período escrito na pergunta ("ontem", "no sábado", "últimos 7 dias") vence o escolhido na tela.
- Comparação: a mesma base da Análise Gerencial (`baseDeComparacao`), para as telas darem o mesmo número.
- "Seus produtos deixaram": venda menos o custo dos produtos. Não é o "Sobrou" do Dashboard, que também desconta despesas.
- Ideias olham sempre os últimos 30 dias: dia da semana 25% ou mais abaixo dos outros, clientes há mais de 30 dias sem comprar e
  produto entre os 10 mais vendidos com margem abaixo de 25%. Sem dado suficiente, a ideia não aparece.
- Mensagem para clientes: a pessoa escolhe, revisa e abre cada conversa no WhatsApp. O sistema não envia nada sozinho.
- Botão que leva a outra tela só aparece para quem tem acesso a ela.

## Histórico (migration 420)
- Guarda a pergunta e as datas, por usuário e empresa; ninguém vê a conversa de outro usuário. A resposta é calculada de novo ao
  abrir, sobre as mesmas datas ("ontem" continua sendo aquele dia). Estoque, mesas e contas em aberto mostram a situação de agora.
- Limites: 50 perguntas por conversa (depois começa outra) e as 100 conversas mais recentes.
- Banco sem a 420: a tela funciona e as conversas duram até fechar a página.

## IA paga
A função `api/copiloto-ia.js` continua no servidor, sem uso pela tela. Ligar de novo depende de decisão do dono.
