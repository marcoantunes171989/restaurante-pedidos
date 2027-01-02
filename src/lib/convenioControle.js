// Regras de controle do Convênio: situação de cada empresa, valores do ciclo e
// motivos que impedem uma venda. As mesmas recusas de venda existem no banco
// (migration 368); aqui servem para avisar antes e para montar as telas.
import { normalizarDocumentoFiscal, validarDocumentoFiscal } from "./emitenteFiscalService";
import { gorjetaNoLimite } from "./fiscal/gorjeta";

export const CONDICOES_VENCIMENTO_CONVENIO = [
  { id: "dia_fixo", label: "Dia fixo do mês" },
  { id: "prazo_dias", label: "Prazo em dias corridos (a partir da venda)" },
];
export const FORMAS_COBRANCA_CONVENIO = [
  { id: "boleto", label: "Boleto" },
  { id: "pix", label: "Pix" },
  { id: "manual", label: "Manual (combinado fora do sistema)" },
];
export const IDENTIFICACAO_PDV_CONVENIO = [
  { id: "telefone", label: "Telefone do cliente" },
  { id: "cpf_pin", label: "CPF + PIN do cliente" },
];
export const VAZIO_EMPRESA_CONVENIO = {
  razaoSocial: "",
  nomeFantasia: "",
  documentoTipo: "cnpj",
  cnpj: "",
  cpf: "",
  ie: "",
  contatoNome: "",
  contatoTelefone: "",
  condicaoVencimento: "dia_fixo", diaFechamento: 10, prazoDias: 30, limiteCredito: "", ativo: true,
  endereco: null, // { CEP, xLgr, nro, xCpl, xBairro, xMun, UF, cMun, fone } — mesmo formato do destinatário da NF-e
  emailNfe: "", naturezaCfopPadrao: "", limiteClientePadrao: "", formaCobranca: "boleto",
  descontoPercentual: 0, bloquearAposDiasVencido: 0, identificacaoPdv: "telefone",
  imprimirComprovante: true, enviarExtratoMensal: false, aceitarTaxaServico: false,
};

/** A partir desta fração do limite a empresa (ou o cliente) aparece como "perto do limite". */
export const FRACAO_PERTO_DO_LIMITE = 0.9;

const somar = (lista, campo) => lista.reduce((total, item) => total + (Number(item[campo]) || 0), 0);
const doisDigitos = (n) => String(n).padStart(2, "0");
const isoDe = (ano, mesBaseZero, dia) => {
  const d = new Date(ano, mesBaseZero, dia);
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
};

export function addDiasIso(iso, dias) {
  const [ano, mes, dia] = String(iso).split("-").map(Number);
  return isoDe(ano, mes - 1, dia + (Number(dias) || 0));
}

/** Título ainda não incluído em nenhum fechamento (é o que consome o limite). */
export const tituloEmAberto = (t) => t.status === "pendente" && !t.fechamentoConvenioId;

/** Situação da venda no relatório impresso: null quando ainda está a faturar. */
export const marcaNoRelatorio = (t) => (tituloEmAberto(t) ? null : t.status === "pago" ? "paga" : "já faturada");

/** Totais do relatório: o que ainda falta faturar não se mistura com o que já entrou em lote (`pago` é parte do faturado). */
export function totaisDoRelatorio(titulos) {
  const total = (lista) => lista.reduce((s, t) => s + emCentavos(t.valor), 0) / 100;
  return {
    vendas: total(titulos),
    faturado: total(titulos.filter((t) => !tituloEmAberto(t))),
    pago: total(titulos.filter((t) => t.status === "pago")),
    aFaturar: total(titulos.filter(tituloEmAberto)),
  };
}

/** Último e próximo dia de fechamento de uma empresa com "dia fixo"; null nas demais. */
export function datasDeFechamento(empresa, hoje) {
  if (empresa.condicaoVencimento === "prazo_dias" || !empresa.diaFechamento) return null;
  const [ano, mes, dia] = hoje.split("-").map(Number);
  const jaPassou = dia > empresa.diaFechamento;
  return {
    ultimo: isoDe(ano, mes - (jaPassou ? 1 : 2), empresa.diaFechamento),
    proximo: isoDe(ano, mes - (jaPassou ? 0 : 1), empresa.diaFechamento),
  };
}

/**
 * Vencido no convênio pela mesma regra de Contas a receber: tudo que passou do vencimento sem pagamento, já fechado
 * em lote ou não. `semFechamento` é a parte que ainda falta fechar. O bloqueio de venda continua olhando só os lotes.
 */
export function vencidoDoConvenio(titulos, hoje) {
  const vencidos = titulos.filter((t) => t.empresaConvenioId != null && t.status === "pendente" && !t.documentoFiscalId && t.vencimento && t.vencimento < hoje);
  return { total: somar(vencidos, "valor"), semFechamento: somar(vencidos.filter(tituloEmAberto), "valor") };
}

/** Valores de controle de uma empresa conveniada na data `hoje` (AAAA-MM-DD). */
export function resumoDaEmpresa(empresa, titulos, fechamentos, hoje) {
  const abertos = titulos.filter((t) => t.empresaConvenioId === empresa.id && tituloEmAberto(t));
  const faturados = fechamentos.filter((f) => f.empresaConvenioId === empresa.id && f.status === "faturado");
  const usadoCiclo = somar(abertos, "valor");
  const limite = empresa.limiteCredito != null && empresa.limiteCredito !== "" ? Number(empresa.limiteCredito) : null;
  const datas = datasDeFechamento(empresa, hoje);
  // Vendas que já deveriam ter entrado num fechamento: ciclo encerrado ou prazo vencido.
  const atrasados = abertos.filter((t) => (datas ? t.data <= datas.ultimo : Boolean(t.vencimento) && t.vencimento < hoje));
  // Mesma conta de app_convenio_empresa_bloqueada (371): todo lote faturado e vencido, com ou sem boleto.
  const bloqueada = faturados.some((f) => f.vencimento
    && addDiasIso(f.vencimento, empresa.bloquearAposDiasVencido || 0) < hoje);
  return {
    usadoCiclo,
    limite,
    disponivel: limite != null ? Math.max(0, limite - usadoCiclo) : null,
    percentualUsado: limite ? Math.round((usadoCiclo / limite) * 100) : null,
    aReceber: somar(faturados, "valorTotal"),
    vencido: somar(faturados.filter((f) => f.vencimento && f.vencimento < hoje), "valorTotal"),
    vencidoTotal: vencidoDoConvenio(titulos.filter((t) => t.empresaConvenioId === empresa.id), hoje).total,
    aFaturarAtrasado: somar(atrasados, "valor"),
    proximoFechamento: datas?.proximo ?? null,
    bloqueada,
  };
}

const emCentavos = (v) => Math.round((Number(v) || 0) * 100);

/**
 * Venda paga parte no convênio e parte em outra forma, ainda sem nota própria: fica fora do lote
 * até o contador definir como ela entra na NF-e consolidada.
 */
export function separarVendasDivididas(titulos, pagamentos) {
  const total = new Map(pagamentos.map((p) => [p.id, emCentavos(p.total)]));
  const dividida = (t) => !t.notaIndividualId && total.has(t.pagamentoId) && total.get(t.pagamentoId) !== emCentavos(t.valor);
  return { inteiras: titulos.filter((t) => !dividida(t)), divididas: titulos.filter(dividida) };
}

const PARTES_DA_COMPOSICAO = ["subtotal", "taxaServico", "taxaEntrega", "acrescimo", "descontoManual", "descontoCupom"];

/** Motivo do acréscimo, no caixa, que é na verdade a taxa de entrega. */
export const MOTIVO_TAXA_DE_ENTREGA = "Taxa de entrega";

/** Acréscimo com o motivo "Taxa de entrega" conta como taxa de entrega: na NF-e do lote vai em frete. */
function comEntregaSeparada(composicao) {
  const c = composicao || {};
  const acrescimo = emCentavos(c.acrescimo);
  if (!acrescimo || String(c.motivoAjuste ?? "").trim() !== MOTIVO_TAXA_DE_ENTREGA) return c;
  return { ...c, acrescimo: 0, taxaEntrega: (emCentavos(c.taxaEntrega) + acrescimo) / 100 };
}

/** Soma a composição gravada de cada venda (desconto, cupom, taxas), para a nota bater com o que foi cobrado. */
export function composicaoDasVendas(titulos, pagamentos) {
  const porId = new Map(pagamentos.map((p) => [p.id, comEntregaSeparada(p.composicao)]));
  const somas = Object.fromEntries(PARTES_DA_COMPOSICAO.map((parte) =>
    [parte, titulos.reduce((s, t) => s + emCentavos(porId.get(t.pagamentoId)?.[parte]), 0) / 100]));
  // O limite de 10% da gorjeta vale para cada conta, não para a soma do lote.
  const noLimite = titulos.reduce((s, t) => {
    const c = porId.get(t.pagamentoId) || {};
    return s + gorjetaNoLimite(emCentavos(c.taxaServico), emCentavos(c.subtotal) - emCentavos(c.descontoManual) - emCentavos(c.descontoCupom));
  }, 0);
  return { ...somas, gorjetaNoLimite: noLimite / 100 };
}

export const SITUACOES_EMPRESA = {
  ativa: { rotulo: "Ativa", classe: "border-[#15803D]/30 bg-[#15803D]/10 text-[var(--pp-success-text)]" },
  perto_limite: { rotulo: "Perto do limite", classe: "border-[#F38525]/40 bg-[#F38525]/10 text-[#012E46]" },
  sem_limite: { rotulo: "Limite esgotado", classe: "border-[#DC2626]/30 bg-[#DC2626]/10 text-[var(--pp-danger-text)]" },
  bloqueada: { rotulo: "Bloqueada · título vencido", classe: "border-[#DC2626]/30 bg-[#DC2626]/10 text-[var(--pp-danger-text)]" },
  inativa: { rotulo: "Inativa", classe: "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]" },
};

export function situacaoDaEmpresa(empresa, resumo) {
  if (empresa.ativo === false) return "inativa";
  if (resumo.bloqueada) return "bloqueada";
  if (resumo.limite != null && resumo.usadoCiclo >= resumo.limite) return "sem_limite";
  if (resumo.limite && resumo.usadoCiclo / resumo.limite >= FRACAO_PERTO_DO_LIMITE) return "perto_limite";
  return "ativa";
}

/** Pendências que pedem uma ação do financeiro, da mais urgente para a menos. */
export function pendenciasDaEmpresa(empresa, resumo) {
  const situacao = situacaoDaEmpresa(empresa, resumo);
  const lista = [];
  if (resumo.vencido > 0) lista.push({ tipo: "vencido", valor: resumo.vencido });
  if (resumo.aFaturarAtrasado > 0) lista.push({ tipo: "a_faturar", valor: resumo.aFaturarAtrasado });
  if (situacao === "sem_limite" || situacao === "perto_limite") lista.push({ tipo: situacao, valor: resumo.usadoCiclo });
  return lista;
}

/** Vínculo com data de validade anterior a `hoje` (no próprio dia ainda vale). */
export const vinculoVencido = (cliente, hoje) => Boolean(cliente.validadeVinculoConvenio) && cliente.validadeVinculoConvenio < hoje;

/** Situação do cliente na lista de vinculados. `resumo` = { usadoCiclo, limite }. */
export function situacaoDoCliente(cliente, resumo, hoje) {
  if (cliente.bloqueadoConvenio) return "bloqueado";
  if (vinculoVencido(cliente, hoje)) return "vencido";
  if (resumo.limite && resumo.usadoCiclo / resumo.limite >= FRACAO_PERTO_DO_LIMITE) return "perto_limite";
  return "ativo";
}

/**
 * Por que este cliente não pode comprar no convênio agora (além de não ter vínculo).
 * Devolve a mensagem para o operador, ou null se nada impede.
 */
export function motivoRecusaConvenio({ cliente, empresa, hoje }) {
  if (!cliente?.empresaConvenioId) return null;
  if (empresa && empresa.ativo === false) return "Convênio desta empresa está inativo.";
  if (cliente.bloqueadoConvenio) {
    return `Cliente bloqueado no convênio${cliente.motivoBloqueioConvenio ? ` (${cliente.motivoBloqueioConvenio})` : ""}.`;
  }
  if (vinculoVencido(cliente, hoje)) return "Vínculo deste cliente com o convênio está vencido.";
  return null;
}

const centavos = (v) => Math.round((Number(v) || 0) * 100);
const temLimite = (v) => v != null && v !== "";

/**
 * Quanto ainda cabe no convênio para este cliente, pela mesma conta do banco (368):
 * o menor entre o que sobra do limite do cliente e do limite da empresa.
 * `titulos` = títulos em aberto da empresa; `jaNaConta` = convênio já lançado nesta venda.
 * Devolve { disponivel, quem } ou null quando não há limite (ou ainda não se sabe o usado).
 */
export function limiteDoConvenio({ cliente, empresa, titulos, jaNaConta = 0 }) {
  if (!cliente?.empresaConvenioId || !empresa || !titulos) return null;
  const sobra = (limite, lista) => centavos(limite) - lista.reduce((t, x) => t + centavos(x.valor), 0) - centavos(jaNaConta);
  const tetos = [];
  const doCliente = temLimite(cliente.limiteCicloConvenio) ? cliente.limiteCicloConvenio : empresa.limiteClientePadrao;
  if (temLimite(doCliente)) tetos.push({ quem: "cliente", sobra: sobra(doCliente, titulos.filter((t) => t.clienteId === cliente.id)) });
  if (temLimite(empresa.limiteCredito)) tetos.push({ quem: "empresa", sobra: sobra(empresa.limiteCredito, titulos) });
  if (!tetos.length) return null;
  const menor = tetos.reduce((a, b) => (b.sobra < a.sobra ? b : a));
  return { quem: menor.quem, disponivel: Math.max(0, menor.sobra) / 100 };
}

/** O valor não cabe no que sobra do limite? Sem limite conhecido, cabe. */
export const passaDoLimite = (limite, valor) => Boolean(limite) && centavos(valor) > centavos(limite.disponivel);

/**
 * Título de venda em convênio. A venda já conta em "Vendas (pedidos)", então não soma de
 * novo no financeiro; e só muda pela tela Convênio (o banco também recusa, migration 369).
 */
export const ehTituloDeConvenio = (l) => Boolean(l?.empresaConvenioId || l?.fechamentoConvenioId);

/** Erros do cadastro de empresa conveniada, por campo. Vazio = pode salvar. */
export function errosDoCadastro(empresa, outras = []) {
  const erros = {};
  const pessoaFisica = empresa.documentoTipo === "cpf";
  const campo = pessoaFisica ? "cpf" : "cnpj";
  const documento = normalizarDocumentoFiscal(empresa[campo]);
  if (!String(empresa.razaoSocial || "").trim()) erros.razaoSocial = pessoaFisica ? "Informe o nome." : "Informe a razão social.";
  if (documento.length !== (pessoaFisica ? 11 : 14) || !validarDocumentoFiscal(documento).valido) {
    erros[campo] = pessoaFisica ? "CPF inválido." : "CNPJ inválido.";
  } else {
    const repetida = outras.find((o) => o.id !== empresa.id && normalizarDocumentoFiscal(o.documentoTipo === "cpf" ? o.cpf : o.cnpj) === documento);
    if (repetida) erros[campo] = `Já cadastrado em "${repetida.razaoSocial}".`;
  }
  return erros;
}
