---
name: tarefas-minuciosas-precisas
description: Executar QUALQUER tarefa no projeto restaurante-pedidos (Pedido Prime) de forma minuciosa e precisa — especialmente pedidos longos/múltiplos (vários pedidos numa única mensagem), para não perder nem misturar nenhum item. Use SEMPRE antes de começar uma tarefa com mais de 1 pedido, uma tarefa grande/ambígua, ou quando o usuário disser "analise profundamente", "com precisão", "minuciosamente", "não pode perder nada", "analise tudo". Trabalha junto de responsabilidade-qualidade, testes-apos-execucao, padrao-pedido-prime e demonstrar-alteracoes-no-browser.
---

# Tarefas minuciosas e precisas

Pedidos neste projeto costumam vir como **várias solicitações numa única
mensagem** (às vezes 10+ itens diferentes, misturando bug fix, UI, schema,
módulo novo). Executar rápido demais faz perder item, implementar pela
metade, ou misturar partes que deveriam ser fases separadas. Esta skill é o
processo padrão para esses casos.

## 1. Decompor antes de agir

Antes de escrever qualquer código:
- Releia a mensagem e **liste cada pedido separadamente**, numerado, com as
  palavras do próprio usuário resumidas (não generalize/resuma demais a
  ponto de perder um detalhe específico, como "CPF opcional" ou "se tiver
  custo, não implementar").
- Para cada item, classifique: já existe (ajuste pequeno) / existe parcial
  (completar) / não existe (criar do zero) / depende de outro item da lista.
- Se os itens forem heterogêneos (bug fix + redesenho + módulo novo +
  varredura transversal), **não implemente tudo de uma vez**: agrupe em
  fases pequenas e independentes, cada uma terminando em teste + commit.

## 2. Investigar antes de criar

- Nunca proponha uma função/tabela/componente novo sem antes procurar se já
  existe algo equivalente (grep pelo nome provável, pela tabela, pelo
  componente). Duplicar lógica (ex. 3 formatadores de telefone diferentes)
  é o tipo de problema que esta skill existe pra evitar.
- Leia a(s) migration(s) relevante(s) e o mapper correspondente em
  `src/lib/supabase.js` antes de mexer em schema — este projeto tem convenção
  de migrations aditivas e idempotentes (`if not exists`), e **nunca** usa
  `begin;`/`commit;` explícito (o executor de PROD roda via `EXECUTE`).

## 3. Não misturar suposição com fato

- Se um pedido depende de algo que pode não existir (ex. "SMS grátis"),
  verifique antes de prometer — e se a resposta for "não existe opção
  grátis confiável", diga isso claramente ao usuário em vez de implementar
  uma versão paga sem avisar, ou simplesmente ignorar o item.
- Se um pedido for ambíguo o bastante para dar dois resultados bem
  diferentes, pergunte (ou proponha a interpretação mais provável e deixe
  claro qual foi a escolha) — não adivinhe silenciosamente em pontos que
  mudam escopo (schema novo, tela nova vs. ajuste em tela existente).

## 4. Testar antes de dar por concluído

- Sempre validar com o que já é padrão do projeto: lint + build + testes
  tocados (`testes-apos-execucao`), e **demonstração no Browser pane em
  HML** (`demonstrar-alteracoes-no-browser`) antes de considerar qualquer
  item da lista "pronto" — principalmente quando há vários itens visuais,
  pra não aprovar um e esquecer de verificar outro.
- Ao final, repasse a lista numerada do passo 1 e confirme item a item o
  que foi feito, o que ficou para uma fase seguinte, e o que não será feito
  (com o motivo) — nunca deixe um item desaparecer silenciosamente.

## 5. Seguir o padrão do projeto, não inventar um novo

- Cores, tipografia, botões: skills `identidade-visual`, `tipografia-clean`,
  `escala-de-fontes`, `admin-acao-petroleo`, `botao-acao-padrao`.
- Qualidade/compatibilidade: `responsabilidade-qualidade`,
  `compatibilidade-dispositivos`.
- Fluxo geral de telas/RPC/migration: `padrao-pedido-prime`.
- Fechamento de tarefa: `finalizar-tarefa-local` (commit local sempre;
  push/deploy só com autorização explícita).
