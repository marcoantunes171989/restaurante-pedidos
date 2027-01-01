// Respostas de exemplo do WhatsApp (conversas, clientes, oportunidades e configurações) para abrir as telas reais sem banco.
const agora = Date.now();
const min = (n) => new Date(agora - n * 6e4).toISOString();
const dias = (n) => min(n * 1440);
const dataEm = (n) => new Date(agora + n * 864e5 - 108e5).toISOString().slice(0, 10);

const PESSOAS = [
  // nome, última mensagem, min atrás, direção, extras
  ["Mariana Alves", "Oi, meu pedido já saiu para entrega?", 14, "entrada", { nao_lidas: 2, precisa_equipe: true, precisa_equipe_motivo: "Pediu para falar com uma pessoa" }],
  ["João Pereira", "Vocês aceitam vale-refeição?", 6, "entrada", { nao_lidas: 1 }],
  ["Ana Souza", "Seu pedido está em preparo.", 12, "saida", {}],
  ["Carlos Eduardo Mendes de Oliveira", "Combinado, obrigado!", 25, "entrada", { nao_lidas: 1, motivo: "reclamacao", responsavel_nome: "Carla Souza de Oliveira", humano_ate: new Date(agora + 36e5).toISOString() }],
  ["Juliana Prado", "Aqui está o nosso cardápio.", 48, "saida", { link_enviado_em: min(50), link_aberto_em: min(45) }],
  ["Rafael Nogueira", "Muito bom, recomendo!", 95, "entrada", { status_atendimento: "resolvida", motivo: "elogio", responsavel_nome: "Carla Souza de Oliveira" }],
  ["Beatriz Lopes", "Segue a chave Pix da loja.", 190, "saida", { motivo: "pagamento" }], ["Pedro Sá", "Pedido entregue. Bom apetite!", 1500, "saida", {}],
  ["Lúcia Ramos", "Até que horas vocês entregam hoje?", 1600, "saida", {}], ["Marcos Dias", "Obrigado pela preferência.", 2900, "saida", { status_atendimento: "resolvida" }],
];
const conversas = PESSOAS.map(([nome, ultima_previa, n, ultima_direcao, extras], i) => ({
  id: i + 1, jid: `551899999${1001 + i}@s.whatsapp.net`, telefone: `5518999990${String(i + 1).padStart(3, "0")}`, nome, nome_preferido: null, humano_ate: null, ultima_msg_em: min(n), nao_lidas: 0, ultima_previa, ultima_direcao,
  precisa_equipe: false, precisa_equipe_motivo: null, link_enviado_em: null, link_aberto_em: null, status_atendimento: "aberta", responsavel_nome: null, motivo: null, ...extras,
}));
const mensagens = [
  ["entrada", "cliente", "Boa noite! Quero um X-Burger e uma batata.", 42], ["saida", "robo", "Oi, Mariana! Aqui é da Hamburgueria Modelo. Peça pelo cardápio: pedidoprime.com.br/ham", 41], ["saida", "aviso", "Pedido Nº 104 recebido. Total de R$ 77,80.", 33],
  ["saida", "aviso", "Seu pedido está em preparo.", 28], ["entrada", "cliente", "Oi, meu pedido já saiu para entrega?", 15], ["entrada", "cliente", "Estou com visita em casa", 14],
].map(([direcao, origem, texto, n], i) => ({ id: i + 1, direcao, origem, texto, pedido_id: null, criado_em: min(n), evolution_id: null })).reverse();

const contatos = Array.from({ length: 46 }, (_, i) => {
  const compras = i % 3 === 0 ? 0 : 1 + (i * 5) % 8;
  const ha = (i * 7) % 60;
  return {
    telefone: `1899999${String(1 + i).padStart(4, "0")}`, nome: PESSOAS[i % 10][0].split(" ").slice(0, 1).concat(["Alves", "Lima", "Costa", "Prado", "Nunes"][i % 5]).join(" "), pedidos_qtd: compras, pedidos_total: compras * (38.5 + i), ultimo_pedido_em: compras ? dias(ha) : null,
    ultima_msg_em: dias(ha), contato_desde: dias(ha + 20 * (i % 3)), ultima_direcao: i % 2 ? "entrada" : "saida", link_enviado_em: i % 2 ? dias(ha + 1) : null, link_aberto_em: i % 4 === 3 ? dias(ha) : null,
    conversa_id: i < 10 ? i + 1 : null, tags: i % 6 === 0 ? ["Empresa"] : [], origem_aquisicao: ["instagram", "indicacao", "cardapio", "google", null][i % 5],
  };
});
const passivo = Array.from({ length: 64 }, (_, i) => {
  const entrou = 20 + i * 97; const espera = [0.4, 1, 2, 18, 0.5, 4][i % 6]; const humano = i % 3 === 1;
  return {
    conversa_id: (i % 10) + 1 + (i > 9 ? i * 10 : 0), telefone: `55189888${String(1000 + i)}`, nome: PESSOAS[i % 10][0], status_atendimento: "aberta", responsavel_nome: humano ? ["Carla Souza de Oliveira", "Rafael"][i % 2] : null, motivo: ["pedido", "status_pedido", null, "duvida", "pagamento"][i % 5],
    precisa_equipe: false, ultima_msg_em: min(entrou - 5), ultima_direcao: "saida", entradas: 3, saidas_robo: 2, saidas_atendente: humano ? 2 : 0, primeira_entrada_em: min(entrou), primeira_resposta_em: min(entrou - espera), primeira_resposta_humana_em: humano ? min(entrou - espera - 2) : null,
  };
});

const etapas = [["Pedido de orçamento", 1], ["Orçamento enviado", 3], ["Negociação", 3], ["Sinal pago", 7]].map(([nome, dias_alerta], i) => ({ id: i + 1, nome, cor: "#012E46", probabilidade: 20 + i * 25, dias_alerta }));
const oportunidades = [["Aniversário de 40 pessoas", "Maria Souza", 1, 1800, 0], ["Marmitas da obra", "João Lima", 1, 950, 3], ["Coffee break mensal", "Ana Costa", 2, 620, 1], ["Confraternização de fim de ano da empresa", "Carlos Mendes", 2, 3200, 6], ["Casamento no sítio", "Fernanda Alves", 3, 17400, 1], ["Buffet da escola", "Rafael Dias", 4, 1500, 2]]
  .map(([titulo, contato_nome, etapa_id, valor, n], i) => ({ id: i + 1, funil_id: 1, titulo, contato_nome, etapa_id, valor, etapa_desde: dias(n), status: "aberta", telefone: `1899999000${i}` }))
  .concat([{ id: 7, funil_id: 1, titulo: "Jantar da diretoria", contato_nome: "Luiza Prado", etapa_id: 4, valor: 980, etapa_desde: dias(0), status: "ganha", fechado_em: dias(0) }]);
const atividades = [[2, "Enviar o cardápio de marmitas", -1], [4, "Ligar para fechar a data", 0], [5, "Degustação no sítio", 4]].map(([oportunidade_id, titulo, n], i) => ({ id: i + 1, oportunidade_id, tipo: "ligacao", titulo, para: dataEm(n), automatica: false, feita_em: null }));

const semana = Object.fromEntries([2, 3, 4, 5, 6].map((d) => [d, [["11:00", "23:00"]]]));
const config = {
  status: "conectado", numero_conectado: "5518996001234", conectado_em: dias(40), robo_ativo: true, ia_ativa: true, pedido_pelo_chat: true, avisos_ativos: true, mensagem_boas_vindas: "", ia_disponivel: true, lembrete_disponivel: true, lembrete_inatividade_min: 5, ritmo: "natural",
  modelos: {}, respostas_rapidas: [["Chave Pix", "Nossa chave Pix é o CNPJ da loja."], ["Endereço", "Rua das Flores, 120, Centro."], ["Horário", "De terça a sábado, das 11h às 23h."], ["Cardápio", "Peça por aqui: pedidoprime.com.br/ham"]].map(([titulo, texto]) => ({ titulo, texto })),
  pix_tipo: "cnpj", pix_chave: "11222333000181", pix_nome: "Hamburgueria Modelo", pix_cidade: "Guararapes",
};
const BANCO = {
  app_crm_whatsapp_contatos: contatos, app_crm_passivo_conversas: passivo, app_whatsapp_ia_indicadores: { conversas: 64, com_ia: 40, ia_sozinha: 29, encaminhadas: 12, pedidos_pela_ia: 9, mediana_resposta_ia_seg: 11 },
  app_crm_funil_quadro: { funil_id: 1, funis: [{ id: 1, nome: "Encomendas e eventos", etapas }], motivos: [{ id: 1, nome: "Preço", ativo: true }], oportunidades }, app_crm_rotina: { atividades, automacoes: [] },
  app_crm_relatorio: { criadas: 8, valor_criado: 16880, ganhas: 1, valor_ganho: 980, perdidas: 1, valor_perdido: 430, dias_para_ganhar: 6.5, por_motivo: [{ nome: "Preço", qtd: 1, valor: 430 }], por_origem: [{ origem: "instagram", criadas: 5, ganhas: 1, valor_ganho: 980 }],
    por_responsavel: [{ responsavel: "Carla", ganhas: 1, perdidas: 1, valor_ganho: 980 }], meta: { mes: dataEm(0), valor: 12000, quantidade: 6, feito_valor: 980, feito_quantidade: 1 } },
  app_crm_formulario_ler: { codigo: "0123456789abcdef", ativo: true, funil_id: 1, titulo: "Orce sua festa", texto: "Conte como é o seu evento." },
  tab_whatsapp_conversa: conversas, tab_whatsapp_mensagem: mensagens, tab_whatsapp_nota: [{ id: 1, autor: "Carla", texto: "Prefere sem cebola. Portão azul.", criado_em: dias(3) }],
  tab_whatsapp_config: [{ sla_resposta_min: 10, numero_conectado: config.numero_conectado, horario_ativo: true, horario_semana: semana, mensagem_fora_horario: "", pesquisa_ativa: true, pesquisa_atraso_min: 30, pesquisa_mensagem: "", pesquisa_link_avaliacao: "", exibir_origem_cliente: true }],
};

/** A resposta para uma chamada do navegador, ou undefined quando não é do WhatsApp. */
export function respostaDoWhatsapp(requisicao) {
  const url = requisicao.url();
  if (url.includes("/functions/v1/whatsapp-evolution")) return JSON.parse(requisicao.postData() || "{}").acao === "status" ? { config } : { ok: true, cobrancas: [{ id: 1, pedido_id: "PED-104", valor: 77.8, status: "pago" }] };
  return BANCO[new URL(url).pathname.split("/").pop()];
}
