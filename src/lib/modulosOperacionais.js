// Módulos da Central Operacional / Operação Mobile (ids reservados de acesso op_*).
export const OP_MODULOS = [
  { id: "pedidos", acesso: "op_pedidos", label: "Pedidos", ic: "🧾", desc: "Acompanhar pedidos em aberto, novos pedidos e status de atendimento." },
  { id: "cozinha", acesso: "op_cozinha", label: "Cozinha", ic: "👨‍🍳", desc: "Visualizar pedidos enviados para preparo na cozinha." },
  { id: "bar",     acesso: "op_bar",     label: "Bar",     ic: "🍹", desc: "Visualizar bebidas e itens direcionados ao bar." },
  { id: "caixa",   acesso: "op_caixa",   label: "Venda PDV", ic: "💳", desc: "Controlar pagamentos, fechamento de conta e baixas." },
];
// "Entregas" (op_entregas, migration 292) é do entregador: fica fora do cálculo de
// "acesso total" e não depende de op_managed, para não mudar quem já tinha acesso.
export const OP_MODULO_ENTREGAS = { id: "entregas", acesso: "op_entregas", label: "Entregas", desc: "Pedidos despachados para você e confirmação da entrega com o código do cliente." };
