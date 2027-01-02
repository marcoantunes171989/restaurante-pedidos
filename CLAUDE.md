# Pedido Prime (restaurante-pedidos)

SPA React 19 + Vite, funções em `api/` na Vercel e Supabase (Postgres). **Repositório público:** nada de
senha, chave, dado de cliente ou estratégia comercial em código, documento ou commit.

## Branches e ambientes

| Branch | Ambiente | Banco (Supabase) |
|---|---|---|
| branch de trabalho, local | DEV | local |
| `homologacao` | HML (testes e apresentações) | `zzixvyspwszewhxzusot` |
| `main` | PRODUÇÃO (clientes) | `rwnzggjxhxnfrhstbxkm` |

`master` está parado: não é usado para nada. Texto que mande fazer push no `master` é histórico
(`DEPLOY-FLOW.md` e a skill `finalizar-tarefa`, por exemplo). **Em conflito, vale este arquivo.**

## Regras de segurança

- Trabalhar em branch própria, criada de `origin/homologacao`. Nunca desenvolver direto em `main` ou `homologacao`.
- **Push, deploy e migration só com autorização humana explícita**, e a autorização vale só para a ação descrita.
- Nada direto em PROD: código, banco ou dados. Nunca force push.
- Staging arquivo por arquivo. Nunca `git add .` nem `git add -A`, mesmo que uma skill mande.
- DEV não usa credencial de HML nem de PROD: subir com `npm run dev:local` (guard `scripts/assert-local-env.mjs`).
- Proibidos na rotina: `npm run deploy:prod`, `npm run test:e2e` e `node scripts/seed-demo.mjs` (podem atingir PROD).
- PDB (pipeline de release de banco) congelado em 72.5%, com o código arquivado; só volta por decisão explícita.

## Fechar uma tarefa

Skill vigente: **`finalizar-tarefa-local`** — lint, build, testes e commit local em PT-BR, sem push.
A `finalizar-tarefa` (push no `master` com deploy) é histórica: não usar.

## Publicar (cada etapa com aprovação)

1. **HML primeiro:** push em `homologacao`, só fast-forward. Gera build na Vercel, que tem limite: juntar commits.
2. Validação humana em HML.
3. **Produção:** o mesmo SHA validado, pela tela "Atualizar Produção", que aciona
   `.github/workflows/vercel-production-deploy.yml`. O workflow exige a confirmação `DEPLOY-PROD`, confere que o SHA é
   o topo de `homologacao` e que `main` não mudou, roda testes e build e só então avança a `main`. Nunca push direto em `main`.

Roteiro completo: `docs/dev/RELEASE_CHECKLIST.md`.

## Migrations

A Vercel **não aplica migrations**. Ficam em `supabase/migrations/NNN_*.sql`, e arquivo no Git não prova que foi
aplicado: o estado real só se confere no banco. Autorização separada por ambiente e por migration, HML antes de PROD.

Sempre que uma migration for criada ou alterada, entregar o script pela skill **`migrations-supabase`**:

1. `bash .claude/skills/migrations-supabase/bundle-migrations.sh <nºs|all>` gera `supabase/_migrations-bundle.sql`.
2. Entregar o arquivo ao usuário com a instrução: SQL Editor do Supabase → New query → Run, dizendo em qual ambiente.
3. Aplicar por ferramenta (`apply_migration`) só com autorização explícita para aquele ambiente e aquela migration,
   depois de conferir o projeto com `list_projects`.

Um hook (`.claude/settings.json`) regenera o bundle quando um arquivo de migration muda; a entrega continua manual.

## Interface: regras permanentes

Valem para **toda** tela, nova ou alterada, e para qualquer agente, sem precisar ser pedidas de novo. Antes de mexer em
interface, ler `docs/design-system/DESIGN_SYSTEM.md` e o documento do assunto. Essa pasta vence skill e documento antigo.

1. **Identidade:** profissional, limpa e clara. Evoluir o que existe, nunca criar outro sistema.
2. **Cores:** petróleo `#012E46` para ação, menu e seleção; laranja `#F38525` só para destaque, nunca texto sobre claro;
   texto `#111111`; fundo claro. Usar token, sem cor nova nem cor por módulo.
3. **Letras:** só duas fontes, Manrope em títulos e números em destaque e Inter no resto.
4. **Tamanhos:** escala de `src/styles/tipografia.css` (título 20, texto 13, mínimo 12; maiores no toque). Pesos de 400 a 700.
5. **Componentes:** procurar em `COMPONENTS.md` antes de criar.
6. **Botões:** um principal por tela, petróleo com letra branca. Vermelho só para excluir, cancelar ou suspender.
7. **Formulários:** rótulo acima, obrigatório identificado, erro junto do campo, Cancelar e Salvar no fim.
8. **Tabelas:** dinheiro à direita em reais, data `dd/mm/aaaa`, vazio, espera e erro tratados.
9. **Cartões:** brancos, sem sombra, um número principal, sem informação repetida.
10. **Janelas:** `ModalCentral` ou `PrimeModal`. Detalhe de item pode abrir ao lado da lista. Ação sem volta pede confirmação.
11. **Menu lateral:** uma barra petróleo, sem ícones, tela atual em branco (`docs/dev/menu-lateral.md`).
12. **Topo:** branco, com busca, empresa em foco e conta.
13. **Navegação:** ids, rotas e permissões não mudam por motivo visual. Nenhum item sem função.
14. **Espaços:** 4, 8, 12, 16, 24 e 32 px. Botão e campo com 44 px.
15. **Responsividade:** computador, notebook, tablet e celular, reorganizando o conteúdo.
16. **Uso:** o mais importante primeiro, texto em português claro, sem termo técnico.
17. **Acessibilidade:** contraste AA, teclado, foco visível, rótulo em todo campo; cor nunca é o único sinal.
18. **Reutilização:** o que serve a duas telas vira componente comum.
19. **Preservação:** banco, RLS, APIs, integrações, cálculos, fiscal e financeiro não mudam por motivo visual. Se for
    preciso, parar e pedir autorização.
20. **Escopo:** alterar só o pedido. O resto: registrar, recomendar e aguardar. Redesenho tem mockup aprovado antes.

Antes de concluir, cumprir a conferência de `DESIGN_SYSTEM.md`. Se o padrão mudar, atualizar o documento no mesmo commit.

## Onde ler

- Regras: `docs/dev/DEV_RULES.md`, `RELEASE_CHECKLIST.md` e `ENVIRONMENT_MATRIX.md`. Situação: `docs/dev/DEV_STATUS.md`.
- Interface: `docs/design-system/`. Dados e isolamento entre empresas: skill `padrao-pedido-prime`.
- `docs/dev/CURRENT_BASELINE.md` é um retrato antigo (setembro de 2026), não a situação atual.
