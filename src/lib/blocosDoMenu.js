// Assuntos dentro de cada módulo do menu lateral: as telas do mesmo assunto ficam juntas e um
// espaço separa um assunto do outro. Só apresentação: quem aparece e os ids continuam em app/menuDoAdmin.jsx.
const BLOCOS = {
  WhatsApp: [["whatsapp", "whatsapp-crm", "whatsapp-desempenho", "whatsapp-oportunidades", "whatsapp-funil"], ["whatsapp-config"]],
  "Operação": [["mesas", "comandas-gestao", "comandas", "chamados"], ["kitchen", "setores", "setor-impressoras", "impressoes"]],
  "Telas do sistema": [["tela-pdv", "tela-tablet", "tela-celular"], ["tela-painel", "tela-cardapio"]],
  "Gestão": [["products", "categorias", "promocoes", "cupons"], ["crm", "fidelidade"], ["cardapioqr", "cardapioext", "entregadores", "ifood"]],
  Fiscal: [["painel-fiscal", "monitor-sefaz", "atualizacoes-fiscais"], ["notas-fiscais", "vendas-sem-nota", "cancelamento-nfce", "cancelamento-nfe", "xmls-fiscais"], ["como-funciona-fiscal"]],
  Financeiro: [["financeiro", "lancamentos", "contas-receber", "contas-pagar", "fornecedores"], ["caixa", "caixa-historico", "caixa-tesouraria", "fiscal-caixa", "auditoria-recebimentos"], ["convenio-empresas", "convenio"], ["caixa-pdvs", "caixa-operadores"]],
  Acessos: [["users", "cargos"], ["access", "link", "controle-acessos"], ["audiencia-landing", "auditoria"]],
  Plataforma: [["lojas", "licencas", "central-fiscal"], ["versoes", "atualizar-producao", "monitoramento-banco", "integracoes"]],
};

/** Itens do módulo na ordem dos assuntos; `separa` marca o primeiro de cada assunto novo. Tela sem assunto definido vai para o fim. */
export function itensEmBlocos(grupo, itens = []) {
  const blocos = BLOCOS[grupo];
  if (!blocos) return itens;
  const posicao = new Map(blocos.flatMap((ids, bloco) => ids.map((id, i) => [id, [bloco, i]])));
  const lugar = (item) => posicao.get(item.id) || [blocos.length, 0];
  const ordenados = [...itens].sort((a, b) => lugar(a)[0] - lugar(b)[0] || lugar(a)[1] - lugar(b)[1]);
  return ordenados.map((item, i) => ({ ...item, separa: i > 0 && lugar(item)[0] !== lugar(ordenados[i - 1])[0] }));
}

/** Aviso por extenso no lugar do balão: "5 novas", "3 em espera"; quando mistura os dois tipos, "8 avisos". */
export function textoDoAviso(itens = []) {
  const comAviso = itens.filter((i) => i.badge > 0);
  const total = comAviso.reduce((soma, i) => soma + i.badge, 0);
  if (!total) return "";
  const numero = total > 99 ? "99+" : total;
  const emEspera = comAviso.filter((i) => i.badgeTipo === "espera").length;
  if (emEspera === comAviso.length) return `${numero} em espera`;
  if (emEspera > 0) return `${numero} avisos`;
  return `${numero} ${total === 1 ? "nova" : "novas"}`;
}
