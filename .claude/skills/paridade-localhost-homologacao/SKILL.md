---
name: paridade-localhost-homologacao
description: Garante que tudo testado/desenvolvido no localhost (preview navegável ou dev server) do projeto restaurante-pedidos fique de verdade IGUAL em homologação depois de sincronizado — nunca supor que "o push passou" = "está igual no ar". Use SEMPRE depois de sincronizar qualquer commit para homologação (skill finalizar-tarefa-local, Fase 2), comparando visual e funcionalmente localhost x homologação (cores computadas, layout, comportamento) antes de considerar a tarefa concluída. Gatilhos — "sincroniza e valida", "testa igual nos dois ambientes", "replica pro HML", "fica sincronizado", "compara localhost com homologação". Trabalha junto de finalizar-tarefa-local, demonstrar-alteracoes-no-browser, preview-navegavel e testes-apos-execucao.
---

# Paridade localhost × homologação — sincronizado de verdade, não só "no ar"

Depois de sincronizar qualquer commit para `homologacao` (skill
`finalizar-tarefa-local`, Fase 2), **o deploy ter dado `success` não é prova de
que a tela ficou igual ao que foi testado no localhost**. Esta skill fecha esse
loop: compara os dois ambientes de verdade antes de dar a tarefa por concluída.

## Quando aplicar

- Sempre que uma alteração de UI/layout/funcionalidade foi testada no preview
  navegável ou no dev server local (`localhost:51xx`) e depois sincronizada
  para homologação.
- Sempre que o usuário pedir explicitamente para "validar igual nos dois
  ambientes" ou "manter sincronizado".
- Não precisa reaplicar em cada correção pontual de uma mesma rodada — vale
  como verificação final de uma tarefa, não por commit.

## Passo a passo

1. **Confirme o deploy** (já é passo da `finalizar-tarefa-local`): SHA no ar
   (`git ls-remote origin homologacao`) bate com o SHA enviado, e o contexto
   "Vercel – pedido-prime-homologacao" está `success` pra esse SHA exato.
2. **Abra os dois ambientes no Browser pane**, em abas separadas:
   - Localhost: preview navegável com dados de exemplo (`preview.html`/
     `preview.jsx`, padrão da skill `preview-navegavel`) ou o dev server real.
   - Homologação: `https://homologacao.pedidoprime.com.br`, logado (login é
     sempre feito pelo usuário, nunca pelo assistente).
3. **Compare de verdade, não só visualmente** — rode o mesmo script de
   extração de cor computada (`getComputedStyle(...).backgroundColor`) nos
   elementos relevantes das duas abas via `javascript_tool`, e compare os
   conjuntos de cores encontrados. Visual sozinho engana (compressão de
   imagem, zoom, fonte não carregada); a cor computada do DOM não.
4. **Compare layout/responsividade** nos 3 tamanhos padrão do projeto (desktop
   1440px, tablet 768px, mobile 375px — `resize_window`), nos dois ambientes
   quando o dado real permitir (ex.: se homologação não tiver conta aberta
   pra testar um fluxo, valide esse fluxo só no preview isolado e registre a
   limitação, sem fingir que foi validado nos dois).
5. **Compare o comportamento**, não só a aparência: clique nos mesmos botões/
   atalhos nos dois ambientes quando o dado real permitir (ex.: F12 abrindo o
   fluxo certo, atalho remapeado funcionando) — layout igual com comportamento
   diferente ainda é uma divergência real.
6. **Se achar qualquer divergência** (cor fora do esperado, elemento cortado,
   atalho não remapeado, etc.), trate como bug real: investigue a causa raiz
   (ex.: cache do navegador vs. CDN, variável de ambiente diferente entre
   dev/HML, feature flag), corrija, re-sincronize e repita a comparação —
   nunca reporte "sincronizado" com uma divergência conhecida sem avisar.
7. **Reporte ao usuário** o resultado da comparação (não só "deploy passou"):
   o que foi comparado, o que bateu, e qualquer limitação (ex.: "não dava pra
   testar X porque o caixa está fechado em HML").

## Por que isso importa aqui

Localhost e homologação podem divergir por motivos que `npm run build` local
não pega: cache de CDN da Vercel, variável de ambiente/feature flag diferente,
dados reais vs. dados de exemplo, ou um deploy anterior que não terminou de
propagar. "Testes passaram + build OK + push com sucesso" garante que o
CÓDIGO está correto — não garante que o que o usuário vê no navegador em
homologação é exatamente o que foi validado no localhost. Essa diferença é a
causa mais comum de "funciona aqui mas não lá".

## Regras

- Login em homologação é sempre feito pelo usuário (ou já numa sessão
  existente do navegador) — nunca pelo assistente.
- Nunca altere dados reais de homologação só para testar um fluxo visual —
  use o preview isolado pra isso, e registre a limitação se não puder
  reproduzir com dado real.
- Esta skill não substitui `finalizar-tarefa-local` (que decide SE/QUANDO
  sincronizar) nem `demonstrar-alteracoes-no-browser` (que exige a
  demonstração antes da aprovação) — ela é o passo de fechamento depois que
  os dois já aconteceram.
