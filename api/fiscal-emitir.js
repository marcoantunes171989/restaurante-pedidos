// ════════════════════════════════════════════════════════════
//  Vercel Serverless Function: /api/fiscal-emitir
//   { acao: "status", lojaId, modelo, ambiente }  → teste de conexão com a SEFAZ
//   { acao: "sefaz_monitor" | "sefaz_monitor_config" } → Monitor SEFAZ de todas as UFs (server/fiscal/monitor/servico.js)
//   { acao: "fiscal_publicacoes_ler" }            → lê as fontes oficiais da central de atualizações (server/fiscal/publicacoes/servico.js)
//   { acao: "emitir", documentoId }               → envia a nota reservada
//   { acao: "cancelar", documentoId, xJust }      → cancelamento (110111)
//   { acao: "substituir", documentoId, chNFeRef, xJust } → canc. substituição NFC-e
//   { acao: "cce", documentoId, xCorrecao }       → carta de correção NF-e
//   { acao: "contingencia", documentoId, xJust }  → NFC-e off-line (tpEmis 9) da venda que falhou
//   { acao: "transmitir_contingencia", documentoId } → envia a nota off-line
//   { acao: "pendentes_contingencia", lojaId }    → fila de notas off-line
//   { acao: "xml", documentoId }                  → devolve o XML guardado (consulta/download)
//   { acao: "conferir", documentoId }             → confronta a nota com a base nacional da SEFAZ (só leitura; fica no histórico)
//   { acao: "inutilizar", documentoId, motivo }   → descarta um número que nunca foi autorizado (antes consulta a SEFAZ; há protocolo onde o serviço existe)
//   { acao: "manutencao_abrir"|"manutencao_salvar", documentoId, motivo, alteracoes, transmitir }
//                                                 → manutenção fiscal (administrador da loja)
//   { acao: "enviar_email_xml", ids:[documentoId...], destinatario } → envia XML(s) guardado(s) por e-mail, em anexo
//
//  Permissões conferidas no banco com o TOKEN DO USUÁRIO:
//   status, cancelar, substituir, cce → app_fiscal_pode_configurar (admin da loja / super)
//   cancelar NFC-e normal também pelo CAIXA com { pinSupervisor } → app_caixa_conferir_supervisor (migration 304)
//   emitir, contingencia, transmitir_contingencia, pendentes_contingencia →
//     app_pode_receber_pagamento (caixa da loja / super)
//   enviar_email_xml → app_fiscal_xml_lote (mesma permissão da tela XMLs fiscais)
//  Certificado (cofre 176) e gravação do resultado (177): service role,
//  só aqui no servidor. Nada sensível volta na resposta.
//
//  { acao: "certificado"|"csc"|"revogar", lojaId, ... } → cadastro das
//    credenciais fiscais (certificado A1, CSC), antes em /api/fiscal-credencial
//    (ver server/fiscal/credencialService.js para o corpo de cada ação).
//  { acao: "boleto_status" } → { configurado: boolean } — se o provedor de
//    boleto (Cora) está configurado neste ambiente; a tela usa isso para só
//    oferecer "+ boleto" quando faz sentido (sem credencial, emite só a NF-e).
//  { acao: "boleto_convenio", fechamentoId, empresaDocumento, empresaNome,
//    empresaEmail?, empresaEndereco?, valor, vencimento } → emite o boleto
//    (Cora) do fechamento de Convênio e grava o retorno (259_convenio_boleto_bloqueio.sql).
//  POST .../fiscal-emitir?boletoWebhook=1 (sem token de usuário, com o header
//    x-cora-webhook-secret) → confirmação de pagamento do boleto pelo Cora.
//
//  Vercel Hobby: limite de 12 Serverless Functions por deployment — por isso o
//  envio de e-mail do XML, o cadastro de credenciais (antes em
//  /api/fiscal-credencial) e o boleto do Convênio (antes em /api/boleto-emitir
//  e /api/boleto-webhook-cora) entram NESTE arquivo em vez de endpoints
//  próprios; nunca criar outro arquivo em api/ sem antes conferir
//  `ls api/*.js | wc -l` (ver docs/dev/RELEASE_CHECKLIST.md).
// ════════════════════════════════════════════════════════════

import process from "node:process";
import { Buffer } from "node:buffer";
import { processarEmissao } from "../server/fiscal/emissaoService.js";
import { processarCredencial } from "../server/fiscal/credencialService.js";
import { cadeiaConfiavelSefaz } from "../server/fiscal/sefaz/cadeiaIcp.js";
import { criarLeitorIbptDaLoja, criarLeitorTabelaIbpt } from "../server/fiscal/ibptTabela.js";
import { consultarNcm, processarIbpt } from "../server/fiscal/ibptApi.js";
import { consultarTabelaDoEstado } from "../server/fiscal/ibptAutomatico.js";
import { dbParaEmitente } from "../src/lib/emitenteFiscalService.js";
import { nomeArquivoXml } from "../src/lib/fiscal/xmlNota.js";
import { emitirBoletoCora, coraConfigurado } from "../server/boleto/coraClient.js";
import { processarMonitor, criarDepsMonitor, segredoDoAgendador } from "../server/fiscal/monitor/servico.js";
import { processarPublicacoes } from "../server/fiscal/publicacoes/servico.js";

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}
const supabaseUrl = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const anonKey = () => process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
const resendKey = () => process.env.RESEND_API_KEY || "";
const remetenteEmail = () => process.env.FISCAL_EMAIL_REMETENTE || "Pedido Prime <fiscal@pedidoprime.com.br>";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIMITE_NOTAS_EMAIL = 20;

// Busca o lote de XML com o TOKEN DO USUÁRIO (não service role): a própria função do
// banco confere se ele pode ver os XMLs daquela loja — igual à tela (xmlExportacao.js).
async function xmlDoUsuario(ids, token) {
  const r = await fetch(`${supabaseUrl()}/rest/v1/rpc/app_fiscal_xml_lote`, {
    method: "POST",
    headers: { apikey: anonKey(), authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ p_ids: ids }),
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`RPC app_fiscal_xml_lote HTTP ${r.status}`);
  return txt ? JSON.parse(txt) : null;
}

async function enviarEmailXml(body, token, res) {
  if (!resendKey()) return json(res, 503, { ok: false, code: "SEM_EMAIL", erro: "Envio por e-mail ainda não está configurado neste ambiente." });
  if (!supabaseUrl() || !anonKey()) return json(res, 503, { ok: false, erro: "Configuração do servidor ausente." });
  const ids = Array.from(new Set(Array.isArray(body?.ids) ? body.ids.filter(Boolean).map(String) : []));
  const destinatario = String(body?.destinatario || "").trim();
  if (!ids.length) return json(res, 400, { ok: false, code: "SEM_NOTAS", erro: "Nenhuma nota selecionada." });
  if (ids.length > LIMITE_NOTAS_EMAIL) return json(res, 400, { ok: false, code: "LOTE_GRANDE", erro: `No máximo ${LIMITE_NOTAS_EMAIL} notas por envio.` });
  if (!EMAIL_RE.test(destinatario)) return json(res, 400, { ok: false, code: "EMAIL_INVALIDO", erro: "Informe um e-mail válido para enviar." });

  const r = await xmlDoUsuario(ids, token);
  if (!r?.ok) {
    const code = r?.code || "RPC_ERROR";
    const erro = code === "FORBIDDEN" ? "Você não tem permissão para enviar os XMLs desta loja." : "Não foi possível obter os XMLs para enviar.";
    return json(res, code === "FORBIDDEN" ? 403 : 400, { ok: false, code, erro });
  }
  const xmls = r.xmls || [];
  if (!xmls.length) return json(res, 400, { ok: false, code: "SEM_NOTAS", erro: "Nenhum XML encontrado para as notas selecionadas." });

  const anexos = xmls.map((n) => ({ filename: nomeArquivoXml(n), content: Buffer.from(String(n.xml || ""), "utf8").toString("base64") }));
  const plural = xmls.length > 1 ? "s" : "";
  const linhas = xmls.map((n) => `${Number(n.modelo) === 55 ? "NF-e" : "NFC-e"} ${n.numero}/${n.serie} — ${n.chave}`).join("\n");

  const resp = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${resendKey()}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: remetenteEmail(),
      to: [destinatario],
      subject: `XML${plural} fiscal${plural} — ${xmls.length} nota(s)`,
      text: `Em anexo o(s) XML(s) fiscal(is):\n\n${linhas}\n`,
      attachments: anexos,
    }),
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => "");
    console.error("[fiscal-emitir] enviar_email_xml: Resend HTTP", resp.status, String(txt).slice(0, 300));
    await registrarEmail(xmls, false);
    return json(res, 502, { ok: false, code: "ENVIO_FALHOU", erro: "Não foi possível enviar o e-mail agora. Tente novamente." });
  }
  await registrarEmail(xmls, true);
  return json(res, 200, { ok: true, enviados: xmls.length });
}

// Consumo de e-mail por empresa (painel de Integrações, migration 342). Falha é ignorada.
async function registrarEmail(xmls, sucesso) {
  try {
    if (!serviceKey()) return;
    const doc = await fetch(`${supabaseUrl()}/rest/v1/loja_fiscal_documento?select=loja_id&chave=eq.${encodeURIComponent(xmls[0]?.chave || "")}&limit=1`, {
      headers: { apikey: serviceKey(), authorization: `Bearer ${serviceKey()}` },
    });
    const loja_id = doc.ok ? (await doc.json())?.[0]?.loja_id ?? null : null;
    await fetch(`${supabaseUrl()}/rest/v1/tab_integracao_consumo`, {
      method: "POST",
      headers: { apikey: serviceKey(), authorization: `Bearer ${serviceKey()}`, "content-type": "application/json" },
      body: JSON.stringify({ loja_id, servico: "email", operacao: "xml_fiscal", sucesso }),
    });
  } catch { /* medir é secundário */ }
}

async function rpc(nome, params, bearer) {
  const r = await fetch(`${supabaseUrl()}/rest/v1/rpc/${nome}`, {
    method: "POST",
    headers: { apikey: serviceKey(), authorization: `Bearer ${bearer}`, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(params),
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`RPC ${nome} HTTP ${r.status}`);
  return txt ? JSON.parse(txt) : null;
}
// Um leitor por instância da função (o cache curto vale entre as requisições).
const leitorIbpt = criarLeitorIbptDaLoja({
  daLoja: (lojaId) => rpc("app_fiscal_ibpt_da_loja", { p_loja_id: Number(lojaId) }, serviceKey()),
  automatica: (lojaId, ncms) => rpc("app_fiscal_ibpt_auto_da_loja", { p_loja_id: Number(lojaId), p_ncms: ncms }, serviceKey()),
  daUf: criarLeitorTabelaIbpt((uf) => rpc("app_fiscal_ibpt_da_uf", { p_uf: uf }, serviceKey())),
});
// Token e alíquotas do IBPT por estabelecimento (migration 405).
const criarDepsIbpt = (token) => ({
  podeConfigurar: criarDepsCredencial(token).podeConfigurar,
  loja: async (lojaId) => { const r = await rpc("app_fiscal_loja_servidor", { p_loja_id: lojaId }, serviceKey()); return { documento: r?.documento || "", uf: r?.emitente?.uf || "" }; },
  salvarToken: (lojaId, t) => rpc("app_fiscal_ibpt_token_salvar", { p_loja_id: lojaId, p_token: t }, serviceKey()),
  removerToken: (lojaId) => rpc("app_fiscal_ibpt_token_remover", { p_loja_id: lojaId }, serviceKey()),
  paraAtualizar: (lojaId, forcar) => rpc("app_fiscal_ibpt_para_atualizar", { p_loja_id: lojaId, p_forcar: forcar }, serviceKey()),
  gravar: (g) => rpc("app_fiscal_ibpt_api_gravar", { p_loja_id: g.lojaId, p_uf: g.uf, p_itens: g.itens, p_erro: g.erro, p_sem: g.sem }, serviceKey()),
  lojasPendentes: (limite) => rpc("app_fiscal_ibpt_lojas_pendentes", { p_limite: limite }, serviceKey()),
  consultar: consultarNcm,
  // Tabela do estado, sem token (migration 413).
  estadosPendentes: (limite) => rpc("app_fiscal_ibpt_auto_pendentes", { p_limite: limite }, serviceKey()),
  situacaoDoEstado: (lojaId) => rpc("app_fiscal_ibpt_auto_situacao", { p_loja_id: lojaId }, serviceKey()),
  gravarTabela: (g) => rpc("app_fiscal_ibpt_auto_gravar", { p_uf: g.uf, p_meta: g.meta, p_ncm: g.ncm, p_erro: g.erro }, serviceKey()),
  consultarTabela: consultarTabelaDoEstado,
});

async function restServico(path) {
  const r = await fetch(`${supabaseUrl()}/rest/v1${path}`, {
    headers: { apikey: serviceKey(), authorization: `Bearer ${serviceKey()}`, accept: "application/json" },
  });
  if (!r.ok) throw new Error(`REST HTTP ${r.status}`);
  return r.json();
}

// Dependências do cadastro de credenciais (certificado A1, CSC) — antes em
// api/fiscal-credencial.js, movido para cá (ver cabeçalho, limite de functions).
export function criarDepsCredencial(tokenUsuario) {
  return {
    podeConfigurar: async (lojaId) => {
      try { return (await rpc("app_fiscal_pode_configurar", { p_loja_id: lojaId }, tokenUsuario)) === true; } catch { return false; }
    },
    documentoDaLoja: async (lojaId) => {
      const r = await rpc("app_fiscal_loja_servidor", { p_loja_id: Number(lojaId) }, serviceKey());
      return r?.ok ? r.documento || "" : "";
    },
    registrar: async (p) => rpc("app_fiscal_credencial_registrar", {
      p_loja_id: p.lojaId, p_tipo: p.tipo, p_ambiente: p.ambiente ?? null, p_titular: p.titular ?? null,
      p_documento_titular: p.documentoTitular ?? null, p_id_csc: p.idCsc ?? null,
      p_validade_inicio: p.validadeInicio ?? null, p_validade_fim: p.validadeFim ?? null, p_segredo: p.segredo,
    }, serviceKey()),
    revogar: async (id, lojaId) => {
      const rows = await restServico(`/loja_fiscal_credencial?id=eq.${encodeURIComponent(id)}&loja_id=eq.${Number(lojaId)}&select=id`);
      if (!rows?.length) return { ok: false, code: "NAO_ENCONTRADO" };
      return rpc("app_fiscal_credencial_revogar", { p_id: id }, serviceKey());
    },
    agora: () => new Date(),
  };
}

export function criarDeps(token) {
  const doServidor = (nome, params) => rpc(nome, params, serviceKey());
  // 185: emitente/CNPJ por função do servidor (no HML o service_role não lê as tabelas direto).
  const lojas = new Map();
  const lojaServidor = (lojaId) => {
    const id = Number(lojaId);
    if (!lojas.has(id)) lojas.set(id, doServidor("app_fiscal_loja_servidor", { p_loja_id: id }).catch((e) => { lojas.delete(id); throw e; }));
    return lojas.get(id);
  };
  return {
    podeConfigurar: async (lojaId) => { try { return (await rpc("app_fiscal_pode_configurar", { p_loja_id: lojaId }, token)) === true; } catch { return false; } },
    podeEmitir: async (lojaId) => { try { return (await rpc("app_pode_receber_pagamento", { p_loja_id: lojaId }, token)) === true; } catch { return false; } },
    // Caixa cancelando NFC-e com PIN do supervisor (migration 304): conferido com o TOKEN DO USUÁRIO (precisa ser caixa da loja).
    conferirSupervisorCaixa: async (lojaId, pin) => {
      try { return (await rpc("app_caixa_conferir_supervisor", { p_loja_id: Number(lojaId), p_pin: String(pin) }, token)) || { ok: false }; } catch { return { ok: false, code: "FORBIDDEN" }; }
    },
    ufDaLoja: async (lojaId) => (await lojaServidor(lojaId))?.emitente?.uf || "",
    segredoCertificado: async (lojaId) => {
      const r = await doServidor("app_fiscal_credencial_segredo", { p_loja_id: lojaId, p_tipo: "certificado_a1", p_ambiente: null });
      if (!r?.ok) return null;
      try { return JSON.parse(r.segredo); } catch { return null; }
    },
    documento: async (id) => {
      const r = await doServidor("app_fiscal_documento_para_emissao", { p_documento_id: id });
      return r?.ok ? r.documento : null;
    },
    registrar: (p) => doServidor("app_fiscal_documento_registrar_resultado", {
      p_documento_id: p.documentoId, p_status: p.status, p_chave: p.chave ?? null, p_cstat: p.cStat ?? null,
      p_xmotivo: p.xMotivo ?? null, p_protocolo: p.protocolo ?? null, p_dh_autorizacao: p.dhAutorizacao ?? null,
      p_xml: p.xml ?? null, p_payload: p.payload ?? {},
    }),
    // Eventos (E6, migration 178)
    proximaSequencia: (docId, tp) => doServidor("app_fiscal_evento_proxima_sequencia", { p_documento_id: docId, p_tp_evento: tp }),
    registrarEvento: (p) => doServidor("app_fiscal_evento_registrar", {
      p_documento_id: p.documentoId, p_tp_evento: p.tpEvento, p_n_seq: p.nSeq, p_status: p.status, p_cstat: p.cStat ?? null,
      p_xmotivo: p.xMotivo ?? null, p_protocolo: p.protocolo ?? null, p_xml: p.xml ?? null, p_usuario_id: null, p_payload: {},
    }),
    // Contingência off-line da NFC-e (E7, migration 180)
    segredoCsc: async (lojaId, ambiente) => {
      const r = await doServidor("app_fiscal_credencial_segredo", { p_loja_id: lojaId, p_tipo: "csc", p_ambiente: ambiente });
      return r?.ok && r.segredo ? { idCsc: r.id_csc, csc: r.segredo } : null;
    },
    abrirContingencia: (p) => doServidor("app_fiscal_contingencia_abrir", {
      p_origem_documento_id: p.origemId, p_dh_cont: p.dhCont, p_x_just: p.xJust, p_prazo: p.prazo ?? null,
      p_tp_emis: p.tpEmis ?? 9, // 182: 9 off-line (NFC-e) | 6/7 SVC (NF-e)
    }),
    contingencia: async (id) => {
      const r = await doServidor("app_fiscal_contingencia_para_transmitir", { p_documento_id: id });
      return r?.ok ? r.documento : null;
    },
    salvarContingencia: (p) => doServidor("app_fiscal_contingencia_salvar_xml", {
      p_documento_id: p.documentoId, p_chave: p.chave, p_xml: p.xml, p_qr_code: p.qrCode,
    }),
    // EPEC da NF-e (E7 parte 5, migration 183)
    registrarEpec: (p) => doServidor("app_fiscal_contingencia_registrar_epec", {
      p_documento_id: p.documentoId, p_protocolo: p.protocolo, p_dh_registro: p.dhRegistro ?? null, p_xml: p.xml,
      p_cstat: p.cStat ?? null, p_xmotivo: p.xMotivo ?? null,
    }),
    // Nota em cada venda (E8 parte 1, migration 184): o servidor confere a
    // venda com os pedidos do banco e monta a nota com o emitente do banco.
    pedidosDaNota: async (documentoId) => {
      const r = await doServidor("app_fiscal_pedidos_do_documento", { p_documento_id: documentoId });
      return r?.ok ? r.pedidos : [];
    },
    emitente: async (lojaId) => {
      const r = await lojaServidor(lojaId);
      if (!r?.ok || !r.emitente) return null;
      return { dados: dbParaEmitente(r.emitente), cnpj: String(r.documento || "").replace(/[^0-9A-Za-z]/g, "").toUpperCase() };
    },
    // DANFE (E8 parte 2): XML guardado da nota (autorizada ou contingência).
    paraDanfe: async (id) => {
      const r = await doServidor("app_fiscal_documento_para_danfe", { p_documento_id: id });
      return r?.ok || r?.code === "SEM_XML" ? r : null;
    },
    // 205: parâmetros do IBS/CBS do Simples da loja. Função ausente (HTTP 404) → desligado; outra falha interrompe, para a nota não sair sem o grupo em silêncio.
    ibsCbsSn: async (lojaId) => { try { const r = await doServidor("app_fiscal_ibscbs_sn_servidor", { p_loja_id: lojaId }); return r?.ok ? r.ibscbs_sn : null; } catch (e) { if (/HTTP 404$/.test(String(e?.message))) return null; throw e; } },
    // 206: parâmetros da NFC-e de entrega da loja (falha → desligado, e a nota de entrega não é montada).
    entregaNfce: async (lojaId) => { try { const r = await doServidor("app_fiscal_entrega_nfce_servidor", { p_loja_id: lojaId }); return r?.ok ? r.entrega_nfce : null; } catch { return null; } },
    // 385: cadastro fiscal dos itens, do banco (falha ou função ausente → usa o que veio na venda, como antes).
    cadastroFiscal: async (documentoId) => { try { const r = await doServidor("app_fiscal_cadastro_do_documento", { p_documento_id: documentoId }); return r?.ok ? r : null; } catch { return null; } },
    salvarDados: (p) => doServidor("app_fiscal_documento_salvar_dados", { p_documento_id: p.documentoId, p_chave: p.chave, p_dados: p.dados }),
    // Manutenção fiscal (migration 193): quem está logado é lido do banco com o TOKEN
    // dele; a gravação (com registro no histórico) é feita só pelo servidor.
    usuarioAtual: async () => {
      try {
        return await rpc("app_fiscal_usuario_atual", {}, token);
      } catch {
        return null;
      }
    },
    salvarManutencao: ({ documentoId, dados, usuario, motivo, alteracoes }) => doServidor("app_fiscal_documento_manutencao_salvar", {
      p_documento_id: documentoId,
      p_dados: dados,
      p_usuario_id: usuario?.id ?? null,
      p_usuario_nome: usuario?.nome ?? null,
      p_usuario_email: usuario?.email ?? null,
      p_motivo: motivo,
      p_alteracoes: alteracoes,
    }),
    // 197: inutilização / número não usado (com o protocolo da SEFAZ onde o serviço existe).
    registrarInutilizacao: (p) => doServidor("app_fiscal_inutilizacao_registrar", {
      p_documento_id: p.documentoId, p_motivo: p.motivo, p_usuario_id: p.usuarioId ?? null, p_inutilizado: !!p.inutilizado, p_protocolo: p.protocolo ?? null,
      p_cstat: p.cStat ?? null, p_xmotivo: p.xMotivo ?? null, p_dh: p.dhRecbto ?? null, p_xml: p.xml ?? null,
    }),
    registrarConferencia: (p) => doServidor("app_fiscal_conferencia_registrar", {
      p_documento_id: p.documentoId, p_conforme: !!p.conforme, p_cstat: p.cStat ?? null, p_xmotivo: p.xMotivo ?? null, p_protocolo: p.protocolo ?? null,
      p_dh_recbto: p.dhRecbto ?? null, p_dig_val: p.digVal ?? null, p_situacao: p.situacaoSefaz ?? null, p_divergencias: p.divergencias ?? [],
    }),
    // 199: a loja ainda não tem NFC-e de produção autorizada? (proteção da 1ª nota real)
    // NFC-e: função da migration 199; NF-e: função da 204 (se ainda não existir no banco, a consulta falha e o servidor segue sem o limite).
    primeiraNotaProducao: (lojaId, modelo) => (Number(modelo) === 55
      ? doServidor("app_fiscal_producao_primeira_nota_modelo", { p_loja_id: lojaId, p_modelo: 55 })
      : doServidor("app_fiscal_producao_primeira_nota", { p_loja_id: lojaId })),
    limitePrimeiraNota: Number(process.env.FISCAL_PRIMEIRA_NOTA_LIMITE) > 0 ? Number(process.env.FISCAL_PRIMEIRA_NOTA_LIMITE) : 30,
    // Reenvio (migration 192): guarda a nova data-hora de emissão, para que a consulta
    // seguinte remonte exatamente o mesmo XML que foi transmitido.
    renovarDhEmissao: (p) => doServidor("app_fiscal_documento_renovar_dh_emissao", {
      p_documento_id: p.documentoId,
      p_dh_emi: p.dhEmi,
    }),
    pendentes: (lojaId) => doServidor("app_fiscal_contingencia_pendentes", { p_loja_id: lojaId, p_limite: 50 }),
    timeoutMs: 30000,
    // Cadeia ICP-Brasil das SEFAZ (ausente do armazenamento padrão do Node).
    ca: cadeiaConfiavelSefaz(),
    // Tributos aproximados (Lei 12.741): alíquotas da loja pela API (405); reserva: tabela do estado (190) e arquivo.
    tabelaIbpt: leitorIbpt,
  };
}

// Boleto do Convênio (Cora) — emissão autenticada com o token do caller (RPC confere
// capability/tenant igual a qualquer outra chamada do admin) + webhook de pagamento
// (sem token de usuário; valida CORA_WEBHOOK_SECRET). Ver 259_convenio_boleto_bloqueio.sql.
async function rpcComToken(nome, args, token) {
  const r = await fetch(`${supabaseUrl()}/rest/v1/rpc/${nome}`, {
    method: "POST",
    headers: { apikey: anonKey(), authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(args),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message || data?.error || `rpc ${nome} HTTP ${r.status}`);
  return data;
}
async function rpcServiceRole(nome, args) {
  const r = await fetch(`${supabaseUrl()}/rest/v1/rpc/${nome}`, {
    method: "POST",
    headers: { apikey: serviceKey(), authorization: `Bearer ${serviceKey()}`, "content-type": "application/json" },
    body: JSON.stringify(args),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message || data?.error || `rpc ${nome} HTTP ${r.status}`);
  return data;
}
// Mesma regra de app_convenio_registrar_boleto (migration 352).
async function podeBoletarFechamento(fechamentoId, token) {
  const r = await fetch(`${supabaseUrl()}/rest/v1/tab_fechamento_convenio?id=eq.${encodeURIComponent(fechamentoId)}&select=loja_id&limit=1`, {
    headers: { apikey: anonKey(), authorization: `Bearer ${token}` },
  });
  const fechamento = r.ok ? (await r.json().catch(() => []))?.[0] : null;
  if (!fechamento) return false;
  const args = { p_loja_id: fechamento.loja_id };
  return (await rpcComToken("app_pode_receber_pagamento", args, token)) === true
    || (await rpcComToken("app_pp_gestor_da_loja", args, token)) === true;
}
async function emitirBoletoConvenio(body, token, res) {
  if (!coraConfigurado()) return json(res, 503, { ok: false, code: "CORA_NAO_CONFIGURADO", erro: "Configure CORA_CLIENT_ID, CORA_MTLS_CERT_PEM, CORA_MTLS_KEY_PEM e CORA_API_BASE_URL." });
  const { fechamentoId, empresaDocumento, empresaNome, empresaEmail, empresaEndereco, valor, vencimento } = body || {};
  if (!fechamentoId || !empresaDocumento || !valor || !vencimento) return json(res, 400, { ok: false, erro: "Faltam dados para emitir o boleto." });
  try {
    // Antes de criar o boleto de verdade: o fechamento existe e quem chama pode receber por essa loja.
    if (!(await podeBoletarFechamento(fechamentoId, token))) return json(res, 403, { ok: false, erro: "Você não tem permissão para emitir este boleto." });
    const boleto = await emitirBoletoCora({
      codigo: `convenio-fechamento-${fechamentoId}`,
      destinatario: { documento: empresaDocumento, nome: empresaNome, email: empresaEmail, endereco: empresaEndereco },
      valor, vencimento, descricao: `Fechamento de convênio #${fechamentoId}`,
    });
    const fechamento = await rpcComToken("app_convenio_registrar_boleto", {
      p_fechamento_id: fechamentoId, p_boleto_id: boleto.id, p_boleto_url: boleto.url,
      p_linha_digitavel: boleto.linhaDigitavel, p_codigo_barras: boleto.codigoBarras, p_vencimento: vencimento,
    }, token);
    return json(res, 200, { ok: true, boleto, fechamento });
  } catch (e) {
    return json(res, 502, { ok: false, erro: e?.message || "Falha ao emitir o boleto." });
  }
}
const STATUS_BOLETO_PAGO = new Set(["PAID", "paid", "pago", "SETTLED"]);
async function confirmarBoletoWebhookCora(req, res) {
  const segredoEsperado = process.env.CORA_WEBHOOK_SECRET || "";
  const segredoRecebido = req.headers["x-cora-webhook-secret"] || "";
  if (!segredoEsperado || segredoRecebido !== segredoEsperado) return json(res, 401, { ok: false, erro: "assinatura_invalida" });
  try {
    let evento = req.body;
    if (typeof evento === "string") { try { evento = JSON.parse(evento); } catch { evento = {}; } }
    const codigo = evento?.invoice?.code || evento?.code || "";
    const status = evento?.invoice?.status || evento?.status || "";
    const m = /^convenio-fechamento-(\d+)$/.exec(String(codigo));
    if (!m) return json(res, 200, { ok: true, ignorado: "evento_nao_e_de_convenio" });
    if (!STATUS_BOLETO_PAGO.has(status)) return json(res, 200, { ok: true, ignorado: `status_${status}_nao_e_pagamento` });
    await rpcServiceRole("app_convenio_boleto_confirmar_pagamento", { p_fechamento_id: Number(m[1]) });
    return json(res, 200, { ok: true });
  } catch (e) {
    return json(res, 500, { ok: false, erro: e?.message || "Falha ao processar o webhook." });
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { ok: false, erro: "Método não permitido." });
  if (!serviceKey() || !supabaseUrl()) return json(res, 503, { ok: false, erro: "Configuração do servidor ausente." });
  if (req.query?.boletoWebhook === "1") return confirmarBoletoWebhookCora(req, res);
  const auth = req.headers.authorization || req.headers.Authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  // Monitor SEFAZ e central de atualizações: aceita também o agendador do banco (segredo próprio, sem usuário).
  const agendado = segredoDoAgendador(req);
  if (!token && !agendado) return json(res, 401, { ok: false, erro: "Faça login para continuar." });
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
  if (["sefaz_monitor", "sefaz_monitor_horas"].includes(body?.acao) || (body?.acao === "sefaz_monitor_config" && token)) {
    const deps = criarDepsMonitor({ token, segredoCertificado: criarDeps(token).segredoCertificado });
    const r = await processarMonitor(body, deps, { agendado });
    return json(res, r.status, r.corpo);
  }
  if (body?.acao === "fiscal_publicacoes_ler") {
    const { baixar, superAdmin } = criarDepsMonitor({ token, segredoCertificado: null });
    const r = await processarPublicacoes({ baixar, superAdmin, gravar: (p) => rpc("app_fiscal_publicacoes_gravar", p, serviceKey()), gravarNcm: (p) => rpc("app_fiscal_ncm_gravar", p, serviceKey()) }, { agendado });
    return json(res, r.status, r.corpo);
  }
  if (["fiscal_ibpt_rotina", "ibpt_conectar", "ibpt_atualizar", "ibpt_desconectar"].includes(body?.acao)) {
    const r = await processarIbpt(body, criarDepsIbpt(token), { agendado });
    return json(res, r.status, r.corpo);
  }
  // O segredo do agendador só vale para o monitor, a leitura das publicações oficiais e a rotina do IBPT.
  if (!token) return json(res, 401, { ok: false, erro: "Faça login para continuar." });
  if (body?.acao === "boleto_status") return json(res, 200, { ok: true, configurado: coraConfigurado() });
  if (body?.acao === "boleto_convenio") return emitirBoletoConvenio(body, token, res);
  if (body?.acao === "enviar_email_xml") {
    try { return await enviarEmailXml(body, token, res); }
    catch (e) {
      console.error("[fiscal-emitir] enviar_email_xml falha inesperada", e?.code || e?.name || "Erro", String(e?.message || "").slice(0, 300));
      return json(res, 500, { ok: false, erro: "Não foi possível concluir. Tente novamente.", codigo: String(e?.code || e?.name || "Erro").slice(0, 40) });
    }
  }
  if (["certificado", "csc", "revogar"].includes(body?.acao)) {
    try {
      const r = await processarCredencial(body || {}, criarDepsCredencial(token));
      const status = r.ok ? 200 : r.code === "FORBIDDEN" ? 403 : 400;
      return json(res, status, r);
    } catch {
      // Sem detalhes: o erro pode carregar dados sensíveis do pedido.
      return json(res, 500, { ok: false, erro: "Não foi possível concluir. Tente novamente." });
    }
  }
  try {
    const r = await processarEmissao(body || {}, criarDeps(token));
    // A situação da nota vai no corpo; 200 mesmo em rejeição (o caixa precisa do motivo).
    const status = r.code === "FORBIDDEN" ? 403 : r.code && !r.situacao ? 400 : 200;
    return json(res, status, r);
  } catch (e) {
    // Antes a falha sumia sem rastro (500 genérico, nada no log). Registra o tipo e o começo da mensagem (sem segredos: o
    // certificado e as senhas nunca passam por aqui) e devolve só um código curto para quem chamou.
    console.error("[fiscal-emitir] falha inesperada", String(body?.acao || ""), e?.code || e?.name || "Erro", String(e?.message || "").slice(0, 300));
    return json(res, 500, { ok: false, erro: "Não foi possível concluir. Tente novamente.", codigo: String(e?.code || e?.name || "Erro").slice(0, 40) });
  }
}
