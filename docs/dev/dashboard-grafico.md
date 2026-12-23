# Dashboard gráfico (23/12/2026)

Tela `src/pages/admin/DashboardGerencial.jsx` reescrita conforme o mockup: 20 gráficos (Visão geral, Gerencial, Financeiro, Fiscal).

- Desenho: `dashboard/DashboardGraficoVisual.jsx` + `modeloVisual.js` (copiados do guia; só ganharam o encaixe `abaixoDoTopo`).
- Cálculo: `dashboard/dadosDoDashboard.js` (puro, com testes).
- `dashboard/dadosDeExemplo.js` é só para teste.

## Cartões sem fonte de dados
- Meta do período: falta cadastro de meta por loja.
- Tributos aproximados: a lista de notas não devolve o vTotTrib dividido por esfera.
- Coluna "Taxas" da cascata: falta taxa por forma de pagamento.
- Tempo de preparo: só a linha "Todos os setores", sem meta (não há horário por setor).

## Decisões pendentes
- Lucro novo (faturamento − custo − impostos − despesas sem Insumos) × antigo (margem − todas as despesas pagas).
- Notas são lidas em páginas de 200 (teto de 10.000); uma função agregada no banco evitaria isso (precisa de migration autorizada).
