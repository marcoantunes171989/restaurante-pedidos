// ════════════════════════════════════════════════════════════
//  Assistente "Ativar nota fiscal" (Etapa E9, parte 1).
//
//  Passos em ordem, cada um dizendo se está pronto e o que falta. O último
//  passo liga a emissão em HOMOLOGAÇÃO (ambiente de testes da SEFAZ, sem
//  valor fiscal). Produção continua bloqueada até a E10 (piloto).
// ════════════════════════════════════════════════════════════

import { pendenciasEmitenteNfce } from "../emitenteFiscalService.js";
import { resolverFiscalProduto, pendenciasFiscais } from "../fiscalService.js";
import { situacaoCertificado, conferirMapaMeios, textoProblemasMeios } from "./emissaoConfig.js";
import {
  problemasDaEmpresa,
  problemasDoCertificado,
} from "./validacaoPreEmissao.js";

const AMBIENTE_HOMOLOGACAO = "homologacao";
const MODELO_NFE = 55;
const MODELO_NFCE = 65;
const LIMITE_PRODUTOS_NA_LISTA = 10;
const TRATAMENTOS_DE_TAXA_VALIDOS = ["outras_despesas", "fora_da_nota"];

// ─── Produtos ────────────────────────────────────────────────

/** Produto cadastrado e não desativado (o cadastro usa `active` ou `ativo`). */
const produtoEstaAtivo = (produto) => Boolean(produto) && produto.active !== false && produto.ativo !== false;

/** Produtos ativos da loja que ainda não têm o que a nota exige (NCM, CFOP, CSOSN/CST…). */
export function produtosSemFiscal(produtos = [], regrasLoja = [], ctxFiscal = {}) {
  // O contexto completo (NCM, CFOP, ICMS, PIS… cadastrados) é o MESMO que o caixa usa ao emitir: assim o que foi
  // vinculado pela "Atualização em lote" do módulo fiscal conta aqui também.
  const contexto = { ...ctxFiscal, lojaFiscalRegras: regrasLoja };
  return produtos
    .filter(produtoEstaAtivo)
    .map((produto) => ({ produto, pendencias: pendenciasFiscais(resolverFiscalProduto(produto, contexto)) }))
    .filter((item) => item.pendencias.length > 0)
    .map((item) => ({ id: item.produto.id, nome: item.produto.name ?? item.produto.nome ?? "", pendencias: item.pendencias }));
}

// ─── Pagamentos ──────────────────────────────────────────────

/** Código fiscal da forma de pagamento no mapa da loja (por id ou, na falta, pelo tipo). */
const codigoDaForma = (forma, mapaMeios) => mapaMeios?.[`id:${forma.id}`] ?? mapaMeios?.[forma.tipo];

/** Forma sem código (ou com código fora do padrão de 2 dígitos). "Pontos" pode ficar sem código: não conta como pendência. */
function formaTemCodigoPendente(forma, mapaMeios) {
  const codigo = codigoDaForma(forma, mapaMeios);
  const semCodigo = codigo == null || codigo === "";
  if (semCodigo && /pontos/i.test(String(forma.nome ?? ""))) return false;
  return semCodigo || !/^[0-9]{2}$/.test(String(codigo));
}

/** Primeira forma de pagamento sem código (ou com código inválido): é nela que o cursor cai. */
function primeiraFormaPendente(formas, mapaMeios) {
  return formas
    .filter((forma) => forma && forma.active !== false && (forma.nome || "").trim())
    .find((forma) => formaTemCodigoPendente(forma, mapaMeios)) || null;
}

// ─── Passos ──────────────────────────────────────────────────

function passoEmpresa({ habilitada, pendencias, errosEmpresa }) {
  let detalhe = "Completo e conferido.";
  if (!habilitada) detalhe = "Marque NFC-e (e NF-e, se usar) como habilitada no cadastro fiscal da empresa.";
  else if (pendencias.length) detalhe = `Falta: ${pendencias.join(", ")}.`;
  else if (errosEmpresa.length) detalhe = errosEmpresa.map((erro) => erro.msg).join(" ");
  return {
    id: "empresa", titulo: "Dados fiscais da empresa", alvo: "empresa", acao: "Completar dados", destino: "Configurações › Dados da Empresa",
    ok: habilitada && pendencias.length === 0 && errosEmpresa.length === 0,
    detalhe,
  };
}

function passoCertificado({ situacao, certificadoDeOutroCnpj }) {
  return {
    id: "certificado", titulo: "Certificado digital A1", alvo: "emissao-cert", acao: "Enviar certificado", destino: "Configurações › Emissão › Certificado", foco: "emissao-pfx",
    ok: (situacao.estado === "ok" || situacao.estado === "vencendo") && !certificadoDeOutroCnpj,
    detalhe: certificadoDeOutroCnpj ? certificadoDeOutroCnpj.msg : situacao.texto,
  };
}

function passoCsc({ temNfce, temCscHomologacao }) {
  let detalhe = "Cadastre o ID e o código CSC que a SEFAZ forneceu (usado na contingência da NFC-e).";
  if (!temNfce) detalhe = "Não se aplica (loja sem NFC-e).";
  else if (temCscHomologacao) detalhe = "Guardado no cofre.";
  return {
    id: "csc", titulo: "CSC da NFC-e (homologação)", alvo: "emissao-csc", acao: "Cadastrar CSC", destino: "Configurações › Emissão › CSC da NFC-e", foco: "emissao-csc-id",
    ok: !temNfce || temCscHomologacao,
    detalhe,
  };
}

function passoSeries({ temNfce, temNfe, temSerie }) {
  const faltaNfce = temNfce && !temSerie(MODELO_NFCE);
  const faltaNfe = temNfe && !temSerie(MODELO_NFE);
  const modeloSugerido = faltaNfce ? MODELO_NFCE : faltaNfe ? MODELO_NFE : null;
  const faltando = [faltaNfce ? "falta a série da NFC-e" : "", faltaNfe ? "falta a série da NF-e" : ""].filter(Boolean).join(" e ");
  return {
    id: "series", titulo: "Séries e numeração (homologação)", alvo: "emissao-series", acao: "Cadastrar série", destino: "Configurações › Emissão › Séries", foco: "emissao-serie-num", modeloSugerido,
    ok: !faltaNfce && !faltaNfe,
    detalhe: faltando || "Cadastradas.",
  };
}

function passoPagamentos({ mapa, taxaOk, formaPendente }) {
  const avisos = [
    !mapa.ok ? `Código fiscal a corrigir em: ${textoProblemasMeios(mapa)}` : "",
    !taxaOk ? "defina com o contador se a taxa de serviço entra na nota" : "",
  ].filter(Boolean).join("; ");
  return {
    id: "pagamentos", titulo: "Pagamentos e taxa de serviço", alvo: "emissao-pag", acao: "Mapear pagamentos", destino: "Configurações › Emissão › Pagamentos",
    foco: formaPendente ? `emissao-tpag-${formaPendente.id}` : "emissao-taxa",
    ok: mapa.ok && taxaOk,
    detalhe: avisos || "Configurado.",
  };
}

/** Só falta o crédito do Simples (CSOSN 101)? Ele se informa em lote na mesma tela da Tributação. */
const faltaApenasCreditoDoSimples = (semFiscal) => semFiscal.length > 0 && semFiscal.every((item) => item.pendencias.every((texto) => /Crédito do Simples/.test(texto)));

function passoProdutos({ semFiscal, ativos }) {
  let detalhe = `Todos os ${ativos} produtos prontos.`;
  if (ativos === 0) detalhe = "Nenhum produto ativo.";
  else if (semFiscal.length) detalhe = `${semFiscal.length} de ${ativos} produto(s) sem regra fiscal completa.`;
  return {
    id: "produtos", titulo: "Produtos com regra fiscal", alvo: "produtos",
    acao: faltaApenasCreditoDoSimples(semFiscal) ? "Informar crédito do Simples" : "Corrigir produtos",
    destino: "Configurações › Tributação › Produtos (só os que faltam; o crédito do Simples se informa em lote ali)",
    ok: ativos > 0 && semFiscal.length === 0,
    detalhe,
    lista: semFiscal.slice(0, LIMITE_PRODUTOS_NA_LISTA),
  };
}

function passoTesteDeConexao({ certificado, teste }) {
  let detalhe = "Clique em \"Testar conexão\" depois de cadastrar o certificado.";
  if (teste?.ok) detalhe = "SEFAZ respondeu: em operação.";
  else if (teste) detalhe = teste.texto || "O último teste falhou.";
  return {
    id: "teste", titulo: "Teste de conexão com a SEFAZ", alvo: "emissao-cert", acao: certificado ? "Testar conexão" : "Enviar certificado",
    destino: "Configurações › Emissão › Certificado", foco: certificado ? "emissao-testar-65" : "emissao-pfx",
    ok: !!teste?.ok,
    detalhe,
  };
}

function passoLigar({ ligada, prontos, ambienteLigado }) {
  let detalhe = "Conclua os passos acima antes.";
  if (ligada) detalhe = `Ligada (${ambienteLigado === "producao" ? "produção" : "homologação"}).`;
  else if (prontos) detalhe = "Tudo pronto: pode ligar.";
  return { id: "ligar", titulo: "Ligar a emissão em homologação", alvo: "ligar", acao: "Ligar", destino: "Configurações › Emissão", ok: ligada, detalhe };
}

/**
 * @param {object} p
 * @param {object} p.emitente      emitente (dbParaEmitente)
 * @param {string} p.documentoLoja CNPJ da loja (tab_lojas.documento)
 * @param {object[]} p.credenciais resumo das credenciais (sem segredo)
 * @param {object[]} p.series
 * @param {object[]} p.formas      formas de pagamento ativas
 * @param {object} p.config        { mapaMeios, taxaServicoTratamento }
 * @param {object[]} p.produtos
 * @param {object[]} p.regrasLoja  regras fiscais da loja (lojaFiscalRegras)
 * @param {object} [p.ctxFiscal]   cadastros fiscais (fiscalNcm, fiscalCfop, fiscalIcms…): o mesmo contexto do caixa
 * @param {object} [p.teste]       resultado do último teste de conexão { ok, modelo }
 */
export function passosAtivacao({ emitente = null, documentoLoja = "", credenciais = [], series = [], formas = [], config = {}, produtos = [], regrasLoja = [], ctxFiscal = {}, teste = null, agora = new Date() } = {}) {
  const empresa = emitente || {};
  const temNfce = empresa.nfceHabilitada === true;
  const temNfe = empresa.nfeHabilitada === true;
  const pendencias = pendenciasEmitenteNfce(empresa, documentoLoja);
  // Não basta o campo estar preenchido: o valor tem que ser válido (CNPJ, IE, IBGE x UF...),
  // pois são essas conferências que a SEFAZ faz em cada nota.
  const errosEmpresa = (temNfce || temNfe) && pendencias.length === 0 ? problemasDaEmpresa(empresa, documentoLoja) : [];

  const certificado = credenciais.find((c) => c.tipo === "certificado_a1") || null;
  const situacao = situacaoCertificado(certificado, agora);
  const certificadoDeOutroCnpj = problemasDoCertificado({ credenciais, documento: documentoLoja, modelo: MODELO_NFE, agora }).find((x) => x.codigo === "CERT_OUTRO_CNPJ") || null;
  const temCscHomologacao = credenciais.some((c) => c.tipo === "csc" && c.ambiente === AMBIENTE_HOMOLOGACAO && c.cadastrado !== false);
  const temSerie = (modelo) => series.some((s) => Number(s.modelo) === modelo && s.ambiente === AMBIENTE_HOMOLOGACAO && s.ativa);

  const mapa = conferirMapaMeios(formas, config?.mapaMeios || {});
  const taxaOk = TRATAMENTOS_DE_TAXA_VALIDOS.includes(config?.taxaServicoTratamento);
  const formaPendente = primeiraFormaPendente(formas, config?.mapaMeios);
  const semFiscal = produtosSemFiscal(produtos, regrasLoja, ctxFiscal);
  const ativos = produtos.filter(produtoEstaAtivo).length;

  const passos = [
    passoEmpresa({ habilitada: temNfce || temNfe, pendencias, errosEmpresa }),
    passoCertificado({ situacao, certificadoDeOutroCnpj }),
    passoCsc({ temNfce, temCscHomologacao }),
    passoSeries({ temNfce, temNfe, temSerie }),
    passoPagamentos({ mapa, taxaOk, formaPendente }),
    passoProdutos({ semFiscal, ativos }),
    passoTesteDeConexao({ certificado, teste }),
  ];
  const prontos = passos.every((passo) => passo.ok);
  const ligada = [AMBIENTE_HOMOLOGACAO, "producao"].includes(empresa.nfceAmbiente);
  passos.push(passoLigar({ ligada, prontos, ambienteLigado: empresa.nfceAmbiente }));
  return { passos, prontos, ligada, feitos: passos.filter((passo) => passo.ok).length, total: passos.length };
}
