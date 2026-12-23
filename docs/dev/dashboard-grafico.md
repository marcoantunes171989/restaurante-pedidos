# Dashboard gráfico (23/12/2026)

Tela `src/pages/admin/DashboardGerencial.jsx` reescrita conforme o mockup: 20 gráficos (Visão geral, Gerencial, Financeiro, Fiscal).

- Desenho: `dashboard/DashboardGraficoVisual.jsx` + `modeloVisual.js` (copiados do guia; só ganharam o encaixe `abaixoDoTopo`).
- Cálculo: `dashboard/dadosDoDashboard.js` (puro, com testes).
- `dashboard/dadosDeExemplo.js` é só para teste.

## Cartões sem fonte de dados
- Tributos aproximados: a lista de notas não devolve o vTotTrib dividido por esfera.
- Coluna "Taxas" da cascata: falta taxa por forma de pagamento.
- Tempo de preparo: só a linha "Todos os setores", sem meta (não há horário por setor).

## Decisões pendentes
- Lucro novo (faturamento − custo − impostos − despesas sem Insumos) × antigo (margem − todas as despesas pagas).
- Notas são lidas em páginas de 200 (teto de 10.000); uma função agregada no banco evitaria isso (precisa de migration autorizada).

## Meta do período (migration 367)
- Cadastro em Parâmetros › Metas: um valor por mês, por loja (`MetaFaturamento.jsx`, `lib/metaFaturamento.js`).
- Período: meta do mês ÷ dias do mês, somada nos dias do período até hoje. Mês sem meta no período ou filtro "Tudo": sem meta.
- Grava administrador/gestor; lê usuário ativo da loja. A 367 ainda não foi aplicada em nenhum banco; sem ela a seção não aparece.

## Fontes e tamanhos de tela
Segue a fonte global (`src/styles/tipografia.css`); números em destaque com o tamanho de indicador (24px). Três colunas até 1200px de conteúdo viram duas; até 700px, uma. No celular a marca some e seções/períodos deslizam na horizontal.
