// ------------------------------------------------------------
//  Manutenção fiscal de nota que a SEFAZ ainda não autorizou (NFC-e/NF-e):
//  abre os dados, grava as correções e retransmite.
//
//  • Quem pode: quem administra a loja (app_fiscal_pode_configurar; inclui o super admin).
//  • O navegador só manda { caminho, valor }: o servidor reaplica cada
//    alteração sobre os dados guardados, só aceita os campos permitidos
//    (manutencaoCampos.js), revalida o XML e o XSD ANTES de gravar e registra
//    no log: usuário, data, motivo e cada campo (de → para).
//  • Nota autorizada/cancelada NÃO é editável (o XML autorizado não muda):
//    para isso existem cancelamento e carta de correção.
//
//  Dependências injetadas (como no emissaoService): documento, podeConfigurar,
//  usuarioAtual, salvarManutencao, ufDaLoja, segredoCertificado…
// ------------------------------------------------------------

import { aplicarAlteracoes, celulasDaNota, podeManutencao } from "../../src/lib/fiscal/manutencaoCampos.js";
import { montarXmlNFe } from "../../src/lib/fiscal/nfeXml.js";
import { credencialDoCofre } from "./credencialCofre.js";
import {
  dadosDaNota,
} from "./dadosDaVenda.js";
import { montarEnviNFeSincrono } from "./sefaz/mensagens.js";
import {
  validarMensagemXsd,
} from "./validarXsd.js";
import { montarAssinadaNormal } from "./nfeAssinada.js";

const TAMANHO_MAXIMO_DETALHE = 220;
const TAMANHO_MINIMO_MOTIVO = 5;

const MENSAGENS = {
  XML_INVALIDO:
    "Com essas alterações a nota fica fora do padrão oficial. Nada foi gravado.",
  STATUS_NAO_PERMITE:
    "Esta nota não pode receber manutenção: só notas reservadas, rejeitadas ou com erro (a SEFAZ ainda não autorizou). Nota enviada: consulte a SEFAZ antes.",
  SEM_USUARIO:
    "Não foi possível identificar o usuário logado para registrar no log. Faça login de novo.",
  SEM_ALTERACAO:
    "Nenhum campo foi alterado.",
  NAO_ENCONTRADO:
    "Nota não encontrada.",
  MOTIVO_OBRIGATORIO:
    "Informe o motivo da manutenção (mínimo de 5 letras): ele fica registrado no log.",
  FORBIDDEN:
    "Você não tem permissão para a manutenção fiscal desta loja (só administrador da loja ou super admin).",
  EM_CONTINGENCIA:
    "Esta venda já saiu em contingência: a nota de contingência é a que vale.",
  DADOS_DIVERGENTES:
    "Os dados alterados não batem com a nota reservada (chave, número, série, CNPJ). Nada foi gravado.",
  ALTERACAO_INVALIDA:
    "Há campo com valor inválido. Corrija os destacados e tente de novo.",
};

/** Resposta de recusa: { ok:false, code, erro, ...extras }. */
function falha(code, extras = {}) {
  return { ok: false, code, erro: MENSAGENS[code] || "Não foi possível concluir.", ...extras };
}

/** Mensagem de exceção numa linha só e curta, para devolver ao navegador. */
function detalheCurto(mensagem) {
  return String(mensagem || "").replace(/\s+/g, " ").slice(0, TAMANHO_MAXIMO_DETALHE);
}

// ─── Carregar a nota ─────────────────────────────────────────

/** Busca a nota e confere permissão, contingência e situação. Devolve { doc, dados } ou { erro }. */
async function carregarNota(body, deps) {
  const documentoFiscal = await deps.documento(String(body.documentoId || ""));
  const recusar = (code, extras) => ({ erro: falha(code, extras) });
  if (!documentoFiscal) return recusar("NAO_ENCONTRADO");
  const autorizado = await deps.podeConfigurar(documentoFiscal.loja_id);
  if (!autorizado) return recusar("FORBIDDEN");
  if (documentoFiscal.contingencia_documento_id) return recusar("EM_CONTINGENCIA");
  const editavel = podeManutencao({ status: documentoFiscal.status, tpEmis: documentoFiscal.tp_emis });
  if (!editavel) return recusar("STATUS_NAO_PERMITE", { status: documentoFiscal.status });

  // permissivo: nota ainda sem dados montados e barrada por pendência de cadastro (ex.: CSOSN vazio) precisa abrir para ser corrigida aqui.
  const agora = deps.agora ? deps.agora() : new Date();
  const preparo = await dadosDaNota(documentoFiscal, deps, agora, { permissivo: true });
  if (preparo.code) return { erro: falha(preparo.code, preparo.detalhe ? { detalhe: preparo.detalhe } : {}) };
  return { doc: documentoFiscal, dados: preparo.dados };
}

// ─── Abrir ───────────────────────────────────────────────────

function respostaDeAbertura(documentoFiscal, dados) {
  const { id, serie, numero, ambiente, status } = documentoFiscal;
  const documento = {
    id,
    modelo: Number(documentoFiscal.modelo),
    serie,
    numero,
    ambiente,
    status,
    chave: dados.chave,
    cStat: documentoFiscal.cstat ?? null,
    xMotivo: documentoFiscal.xmotivo ?? null,
  };
  return { ok: true, dados, celulas: celulasDaNota(dados), documento };
}

// ─── Salvar ──────────────────────────────────────────────────

// O XML com as alterações tem de nascer válido: monta, assina (se houver certificado) e confere no XSD oficial ANTES de gravar.
// @returns {object|null} resposta de falha, ou null se está tudo certo
async function conferirXmlAntesDeGravar(documentoFiscal, novosDados, deps) {
  try {
    montarXmlNFe(novosDados);
  } catch (erro) {
    return falha("XML_INVALIDO", { detalhe: detalheCurto(erro?.message) });
  }
  return conferirNoXsd(documentoFiscal, novosDados, deps);
}

// Segunda etapa: com certificado no cofre, assina o lote e valida no XSD oficial (sem certificado, só a montagem acima vale).
function conferirNoXsd(documentoFiscal, novosDados, deps) {
  return assinarEValidarLote(documentoFiscal, novosDados, deps).catch((erro) =>
    falha("XML_INVALIDO", { detalhe: detalheCurto(erro?.message) }));
}

async function assinarEValidarLote(documentoFiscal, novosDados, deps) {
  const uf = await deps.ufDaLoja(documentoFiscal.loja_id);
  const credencial = await credencialDoCofre(deps, documentoFiscal.loja_id);
  if (credencial.erro) return null;
  const nfeAssinada = montarAssinadaNormal({ dados: novosDados, modelo: documentoFiscal.modelo, ambiente: documentoFiscal.ambiente, uf, cred: credencial });
  const resultado = await validarMensagemXsd(montarEnviNFeSincrono({ idLote: "1", nfeAssinada }), "enviNFe");
  if (resultado.valido) return null;
  return falha("XML_INVALIDO", { detalhe: detalheCurto(`Fora do leiaute oficial: ${resultado.erros?.[0]}`) });
}

async function salvarCorrecoes({ body, doc: documentoFiscal, dados, deps, emitir }) {
  const motivoCorrecao = String(body.motivo || "").trim();
  if (motivoCorrecao.length < TAMANHO_MINIMO_MOTIVO) return falha("MOTIVO_OBRIGATORIO");

  const { dados: novosDados, aplicadas, erros } = aplicarAlteracoes(dados, body.alteracoes);
  if (erros.length > 0) return falha("ALTERACAO_INVALIDA", { erros });
  if (aplicadas.length === 0) return falha("SEM_ALTERACAO");

  const falhaDoXml = await conferirXmlAntesDeGravar(documentoFiscal, novosDados, deps);
  if (falhaDoXml) return falhaDoXml;

  const usuarioLogado = await deps.usuarioAtual().catch(() => null);
  const semIdentidade = !usuarioLogado || (!usuarioLogado.id && !usuarioLogado.email);
  if (semIdentidade) return falha("SEM_USUARIO");

  const registroDasAlteracoes = aplicadas.map(({ rotulo, caminho, de, para }) => ({ campo: rotulo, caminho, de, para }));
  const gravacao = await deps.salvarManutencao({
    documentoId: documentoFiscal.id,
    dados: novosDados,
    usuario: usuarioLogado,
    motivo: motivoCorrecao,
    alteracoes: registroDasAlteracoes,
  });
  if (!gravacao?.ok) return falha(MENSAGENS[gravacao?.code] ? gravacao.code : "DADOS_DIVERGENTES", gravacao?.status ? { status: gravacao.status } : {});

  const resposta = {
    ok: true,
    salva: true,
    aplicadas,
    usuario: { nome: usuarioLogado.nome || usuarioLogado.email, email: usuarioLogado.email || null },
    em: gravacao.em || null,
  };
  const retransmitir = body.transmitir === true && typeof emitir === "function";
  if (retransmitir) resposta.emissao = await emitir({ acao: "emitir", documentoId: documentoFiscal.id });
  return resposta;
}

/**
 * Entrada pública: "manutencao_abrir" devolve os dados para o formulário de edição; qualquer outra ação grava as correções.
 * @param {object} corpo  { acao: "manutencao_abrir"|"manutencao_salvar", documentoId, motivo?, alteracoes?, transmitir? }
 * @param {Function} emitir  (corpo) => resultado do emissaoService (só é chamado para retransmitir após gravar) */
export async function processarManutencao(corpo = {}, deps, emitir) {
  const acao = `${corpo.acao || ""}`;
  const { erro, doc: documentoFiscal, dados } = await carregarNota(corpo, deps);
  if (erro) return erro;

  return acao === "manutencao_abrir"
    ? respostaDeAbertura(documentoFiscal, dados)
    : salvarCorrecoes({ body: corpo, doc: documentoFiscal, dados, deps, emitir });
}
