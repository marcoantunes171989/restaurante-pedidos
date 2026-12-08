# Atualização automática de versão (telas abertas há muito tempo)

- Toda tela do sistema confere a versão publicada (`/sw.js`) a cada 1 min e ao voltar para a frente.
- Caixa: atualiza sozinho só sem venda em andamento, com a tela parada 20 s e contagem de 15 s
  (`src/lib/atualizacaoAutomatica.js`, `src/pages/pdv/pdvVendaEmAndamento.js`).
- Demais telas: cartão "Versão nova do sistema" com Atualizar/Depois (`src/components/AvisoVersaoNova.jsx`).
- Proteção contra laço: no máximo 1 recarga automática por versão a cada 10 min.
- Teste em navegador real (Chromium + WebKit): `npm run test:e2e:versao`.

## Como testar em homologação
1. Abra o caixa no HML e deixe aberto.
2. Publique qualquer commit novo em `homologacao`.
3. Em até ~1 min aparece a faixa; com o caixa parado, contagem de 15 s e recarga sozinha.
4. Com venda em andamento (pagamento parcial, desconto, balança aberta…), a faixa avisa e espera a venda terminar.
