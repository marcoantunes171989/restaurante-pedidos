# Conferência da Tesouraria (layout aprovado em 02/01/2027)

Menu Financeiro › Conferência da Tesouraria (`caixa-tesouraria`). Tudo em `src/pages/admin/tesouraria/`. Sem migration nova: usa as funções da 401 e da 416.

| Arquivo | O que faz |
|---|---|
| `Tesouraria.jsx` | Números que filtram, lista com busca, Excel e PDF, diferenças por operador |
| `Contagem.jsx` | Contagem às cegas: notas ou total, comprovantes por forma |
| `Resultado.jsx` | Comparação, o que explica a diferença, vendas, conclusão e comprovante |
| `contas.js` | Contas e textos, sem banco |

## Regras
- **Nada vale zero sem aviso**: cada forma recebe um valor ou "Não veio". Só então dá para gravar.
- **Às cegas**: a lista a conferir não traz valor. O do sistema só aparece depois de gravar a contagem.
- **Uma sobra explica uma falta só** (`explicarDiferencas`): pares de mesmo valor primeiro; o que resta aparece como "sem explicação".
- **Como o sistema chegou no valor** do dinheiro só aparece quando a soma fecha com o esperado do banco.
- **Conferidos, diferenças e correções** abrem nos últimos 30 dias; "Mostrar os anteriores" traz o resto.
- As notas contadas não ficam gravadas, só o total. "Não veio" grava zero.

## Falta (etapa 2, com migration)
- Confirmar cada sangria que chegou à tesouraria.
- Levar o fundo de troco para a próxima abertura.

Dados de exemplo para abrir a tela sem banco: `e2e/tesouraria-exemplo.mjs`. Testes: `tesouraria.test.jsx` e `src/lib/tesouraria.test.js`.
