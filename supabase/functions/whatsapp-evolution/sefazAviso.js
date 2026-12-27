// ════════════════════════════════════════════════════════════
//  Aviso por WhatsApp quando a SEFAZ da loja cai (migration 349).
//  Lê o que o Monitor SEFAZ já guarda (tab_sefaz_status, 339) e avisa os
//  números cadastrados pelo gestor, pelo WhatsApp da própria loja.
//
//  Decide por ESTADO, não por evento: a cada minuto compara a situação atual
//  da SEFAZ da UF da loja com o último aviso. Assim não depende de pegar o
//  instante da queda, não repete aviso e só avisa a volta se avisou a queda.
//  Recebe o banco e o envio da Edge Function (index.ts): nada de rede aqui.
// ════════════════════════════════════════════════════════════

import { chaveCampanha } from "./campanha.js";
import { validarAvisoFiscal } from "./fiscalAviso.js";
import { UFS_SEFAZ, DOCUMENTOS, autorizadorDe, contingenciaDe } from "./sefazMapa.js";

export const REGRAS = {
  confirmarQuedaMin: 2,      // fora do ar há pelo menos isto: não avisa por um tropeço de 1 leitura
  confirmarVoltaMin: 3,      // estável há pelo menos isto para avisar a volta
  pausaAposVoltaMin: 15,     // depois de avisar a volta, não avisa nova queda nesse tempo (oscilação)
  validadeDadoMin: 10,       // leitura mais velha que isto não vale para avisar
  tentarEnvioMin: 30,        // WhatsApp fora: tenta enviar por até isto, depois desiste
  maxPorDia: 12,             // avisos por loja e por dia (protege o número)
  maxTelefones: 5,
  maxTestesPorHora: 3,
  minutosInstavel: { padrao: 15, min: 5, max: 120 },
};

export const DOCUMENTOS_AVISO = DOCUMENTOS.map((d) => d.id);
const NOME_DOC = Object.fromEntries(DOCUMENTOS.map((d) => [d.id, d.nome]));
const MIN = 60 * 1000;
const FUSO = "America/Sao_Paulo";

const hora = (d) => new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: FUSO });
const duracao = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`);
const quemAtende = (documento, uf) => {
  const a = autorizadorDe(documento, uf);
  return a === uf ? `SEFAZ-${uf}` : `${a} (que atende ${uf})`;
};

/** Config padrão (loja que nunca salvou nada): desligado. */
export const CONFIG_PADRAO = Object.freeze({
  ativo: false, telefones: [], documentos: ["nfce", "nfe"], avisar_instavel: false, minutos_instavel: REGRAS.minutosInstavel.padrao, avisar_volta: true,
  avisar_atualizacoes: false, emails: [],
});

/** Valida o que o gestor mandou. @returns {{erro:string}|{campos:object}} */
export function validarConfig(entrada = {}) {
  const lista = Array.isArray(entrada.telefones) ? entrada.telefones : [];
  const telefones = [];
  for (const bruto of lista) {
    if (!String(bruto ?? "").trim()) continue;
    const chave = chaveCampanha(bruto);
    if (!chave) return { erro: `"${String(bruto).slice(0, 20)}" não é um celular com DDD válido.` };
    if (!telefones.includes(chave)) telefones.push(chave);
  }
  if (telefones.length > REGRAS.maxTelefones) return { erro: `No máximo ${REGRAS.maxTelefones} números.` };
  const documentos = [...new Set((Array.isArray(entrada.documentos) ? entrada.documentos : []).filter((d) => DOCUMENTOS_AVISO.includes(d)))];
  const ativo = entrada.ativo === true;
  if (ativo && !telefones.length) return { erro: "Informe pelo menos um número para ligar o aviso." };
  if (ativo && !documentos.length) return { erro: "Escolha pelo menos um documento (NFC-e, NF-e ou CT-e)." };
  const m = Math.round(Number(entrada.minutos_instavel ?? REGRAS.minutosInstavel.padrao));
  if (!Number.isFinite(m) || m < REGRAS.minutosInstavel.min || m > REGRAS.minutosInstavel.max) {
    return { erro: `Tempo de instabilidade entre ${REGRAS.minutosInstavel.min} e ${REGRAS.minutosInstavel.max} minutos.` };
  }
  // Aviso de mudança fiscal (388): só entra quando a tela manda, para não quebrar banco sem as colunas novas.
  let fiscal = {};
  if ("avisar_atualizacoes" in entrada) {
    const v = validarAvisoFiscal(entrada);
    if (v.erro) return v;
    fiscal = v.campos;
  }
  return { campos: { ...fiscal, ativo, telefones, documentos, avisar_instavel: entrada.avisar_instavel === true, minutos_instavel: m, avisar_volta: entrada.avisar_volta !== false } };
}

/**
 * O que avisar agora para UM documento da loja.
 * @param {{ config, item:{status,desde,coletado_em}|null, ultimo:{tipo,criado_em,desde}|null, agora:Date }} e
 *   ultimo = último aviso real (caiu, instavel ou voltou) deste documento; teste não conta.
 * @returns {{ tipo:'caiu'|'instavel'|'voltou', silencioso?:boolean }|null}
 */
export function decidirAviso({ config, item, ultimo, agora }) {
  if (!item || !item.coletado_em || !item.desde) return null;
  if (agora - new Date(item.coletado_em) > REGRAS.validadeDadoMin * MIN) return null; // dado velho não vale
  const faz = (agora - new Date(item.desde)) / MIN;
  const aberto = ultimo?.tipo === "caiu" || ultimo?.tipo === "instavel";
  const voltouHa = ultimo?.tipo === "voltou" ? (agora - new Date(ultimo.criado_em)) / MIN : Infinity;

  if (item.status === "indisponivel") {
    if (faz < REGRAS.confirmarQuedaMin || ultimo?.tipo === "caiu") return null;
    if (!aberto && voltouHa < REGRAS.pausaAposVoltaMin) return null;
    return { tipo: "caiu" };
  }
  if (item.status === "instavel") {
    if (!config.avisar_instavel || aberto || voltouHa < REGRAS.pausaAposVoltaMin) return null;
    return faz >= config.minutos_instavel ? { tipo: "instavel" } : null;
  }
  if (item.status === "operando" && aberto && faz >= REGRAS.confirmarVoltaMin) {
    // Sem "avisar a volta" o episódio só é encerrado (para um novo aviso poder sair depois).
    return config.avisar_volta ? { tipo: "voltou" } : { tipo: "voltou", silencioso: true };
  }
  return null;
}

/** Texto como sai no WhatsApp (1 asterisco = negrito). */
export function montarTexto({ tipo, documento, uf, desde, agora, ultimoDesde }) {
  const doc = NOME_DOC[documento] || documento;
  const quem = quemAtende(documento, uf);
  const rodape = "_Aviso do Monitor SEFAZ · Pedido Prime_";
  if (tipo === "teste") {
    return `✅ *Teste do aviso de SEFAZ*\nSe você recebeu esta mensagem, os avisos da SEFAZ de ${uf} chegarão neste número.\n\n${rodape}`;
  }
  if (tipo === "voltou") {
    const minutos = ultimoDesde ? Math.max(1, Math.round((agora - new Date(ultimoDesde)) / MIN)) : null;
    return `🟢 *SEFAZ normalizada · ${doc} (${uf})*\nA ${quem} voltou ao normal às ${hora(desde)}${minutos ? `, depois de cerca de ${duracao(minutos)}` : ""}.\n\n${documento === "nfce" ? "As NFC-e em contingência são transmitidas sozinhas." : "Se alguma nota ficou pendente, confira em Notas Emitidas."}\n\n${rodape}`;
  }
  const svc = contingenciaDe(documento, uf);
  const orientacao = documento === "nfce"
    ? "Pode continuar vendendo: a NFC-e é emitida em contingência off-line e transmitida sozinha quando a SEFAZ voltar."
    : documento === "nfe"
      ? `Se precisar emitir NF-e agora, use a contingência (${svc}) ou o EPEC.`
      : `A contingência do CT-e desta UF é a ${svc}, quando a SEFAZ a habilitar.`;
  if (tipo === "instavel") {
    return `🟡 *SEFAZ instável · ${doc} (${uf})*\nA ${quem} está instável desde ${hora(desde)}. Pode haver lentidão ou falhas.\n\n${documento === "nfce" ? "Se uma nota falhar, o caixa oferece a contingência." : orientacao}\n\n${rodape}`;
  }
  return `🔴 *SEFAZ fora do ar · ${doc} (${uf})*\nA ${quem} está indisponível desde ${hora(desde)}.\n\n${orientacao}\n\n${rodape}`;
}

const ok = (r) => { if (r?.error) throw new Error(r.error.message || String(r.error.code)); return r; };
const semTabela = (e) => /tab_sefaz_aviso|42P01|PGRST205/.test(`${e?.code} ${e?.message}`);

/**
 * @param {{ db, enviar, conversaDe, ufDaLoja:(lojaId)=>Promise<string>, agora?:()=>Date }} deps
 */
export function criarSefazAvisos({ db, enviar, conversaDe, ufDaLoja, agora: relogio = () => new Date() }) {
  const lerLinha = async (lojaId) => ok(await db.from("tab_sefaz_aviso_config").select("*").eq("loja_id", lojaId).maybeSingle()).data || null;
  const lerConfig = async (lojaId) => ({ ...CONFIG_PADRAO, ...(await lerLinha(lojaId)) });
  const lerWhatsapp = async (lojaId) => ok(await db.from("tab_whatsapp_config").select("*").eq("loja_id", lojaId).maybeSingle()).data || null;

  async function situacao(lojaId) {
    try {
      const [linha, whatsapp, avisos, uf, colunas] = await Promise.all([
        lerLinha(lojaId), lerWhatsapp(lojaId),
        db.from("tab_sefaz_aviso").select("id, tipo, documento, uf, status, enviados, falhas, criado_em").eq("loja_id", lojaId).order("criado_em", { ascending: false }).limit(10),
        ufDaLoja(lojaId).catch(() => ""),
        db.from("tab_sefaz_aviso_config").select("avisar_atualizacoes").limit(1),
      ]);
      const config = { ...CONFIG_PADRAO, ...linha };
      return {
        ok: true, uf: UFS_SEFAZ.includes(uf) ? uf : "",
        config: { ...config, telefones: [...(config.telefones || [])] },
        aviso_fiscal: !colunas.error, // a migration 388 já está neste banco?
        whatsapp_conectado: whatsapp?.status === "conectado",
        avisos: ok(avisos).data || [],
      };
    } catch (e) {
      if (semTabela(e)) return { erro: "Falta a atualização 349 do banco neste ambiente." };
      throw e;
    }
  }

  async function salvar(lojaId, entrada, autor) {
    const v = validarConfig(entrada);
    if (v.erro) return v;
    try {
      ok(await db.from("tab_sefaz_aviso_config").upsert({ loja_id: lojaId, ...v.campos, atualizado_em: relogio().toISOString(), atualizado_por: String(autor || "").slice(0, 120) || null }, { onConflict: "loja_id" }));
    } catch (e) {
      if (semTabela(e)) return { erro: "Falta a atualização 349 do banco neste ambiente." };
      throw e;
    }
    return { ok: true, config: v.campos };
  }

  /** Manda para os números cadastrados. Devolve { enviados, falhas, motivo? }. */
  async function entregar(lojaId, cfgWhatsapp, telefones, texto) {
    let enviados = 0, falhas = 0;
    for (const tel of telefones) {
      try {
        const conversa = await conversaDe(lojaId, `55${tel}@s.whatsapp.net`, `55${tel}`, "Aviso SEFAZ");
        // semReenvio: a recuperação (253) não reenvia por fora das regras deste aviso.
        await enviar(cfgWhatsapp, conversa, texto, "sistema", null, { cru: true, semReenvio: true });
        enviados += 1;
      } catch { falhas += 1; }
    }
    return { enviados, falhas };
  }

  async function teste(lojaId) {
    const config = await lerConfig(lojaId);
    if (!config.telefones?.length) return { erro: "Salve pelo menos um número antes de testar." };
    const cfg = await lerWhatsapp(lojaId);
    if (!cfg || cfg.status !== "conectado") return { erro: "O WhatsApp da loja não está conectado." };
    const agora = relogio();
    const recentes = ok(await db.from("tab_sefaz_aviso").select("id", { count: "exact", head: true }).eq("loja_id", lojaId).eq("tipo", "teste")
      .gte("criado_em", new Date(agora.getTime() - 60 * MIN).toISOString())).count || 0;
    if (recentes >= REGRAS.maxTestesPorHora) return { erro: `No máximo ${REGRAS.maxTestesPorHora} testes por hora.` };
    const uf = await ufDaLoja(lojaId).catch(() => "");
    const texto = montarTexto({ tipo: "teste", documento: "nfce", uf: UFS_SEFAZ.includes(uf) ? uf : "sua UF", agora });
    const r = await entregar(lojaId, cfg, config.telefones, texto);
    ok(await db.from("tab_sefaz_aviso").insert({ loja_id: lojaId, documento: "nfce", tipo: "teste", uf: uf || null, texto, status: r.enviados ? "enviado" : "falhou", enviados: r.enviados, falhas: r.falhas }));
    return r.enviados ? { ok: true, ...r } : { erro: "Não foi possível enviar. Confira a conexão do WhatsApp." };
  }

  const entregaveis = async (lojaId, agora) => ok(await db.from("tab_sefaz_aviso").select("*").eq("loja_id", lojaId).eq("status", "pendente")
    .gte("criado_em", new Date(agora.getTime() - REGRAS.tentarEnvioMin * MIN).toISOString()).order("id")).data || [];

  async function processarLoja(config, status, agora) {
    const lojaId = config.loja_id;
    const uf = await ufDaLoja(lojaId).catch(() => "");
    if (!UFS_SEFAZ.includes(uf)) return 0;

    // 1) decide e registra o que avisar (a trava única impede duplicar se duas rotinas se cruzarem)
    for (const documento of config.documentos || []) {
      const item = status.find((s) => s.modelo === documento && s.autorizador === autorizadorDe(documento, uf));
      const ultimo = ok(await db.from("tab_sefaz_aviso").select("tipo, criado_em, desde").eq("loja_id", lojaId).eq("documento", documento)
        .in("tipo", ["caiu", "instavel", "voltou"]).order("criado_em", { ascending: false }).limit(1)).data?.[0] || null;
      const decisao = decidirAviso({ config, item, ultimo, agora });
      if (!decisao) continue;
      const texto = montarTexto({ tipo: decisao.tipo, documento, uf, desde: item.desde, agora, ultimoDesde: ultimo?.desde });
      const { error } = await db.from("tab_sefaz_aviso").insert({
        loja_id: lojaId, documento, tipo: decisao.tipo, uf, autorizador: item.autorizador, desde: item.desde, texto,
        status: decisao.silencioso ? "silencioso" : "pendente",
      });
      if (error && error.code !== "23505") throw new Error(error.message);
    }

    // 2) entrega o que está pendente
    const pendentes = await entregaveis(lojaId, agora);
    if (!pendentes.length) return 0;
    const cfgWhatsapp = await lerWhatsapp(lojaId);
    if (!cfgWhatsapp || cfgWhatsapp.status !== "conectado") return 0; // espera o WhatsApp voltar (até tentarEnvioMin)
    const hoje = ok(await db.from("tab_sefaz_aviso").select("id", { count: "exact", head: true }).eq("loja_id", lojaId).eq("status", "enviado")
      .neq("tipo", "teste").gte("criado_em", new Date(agora.getTime() - 24 * 60 * MIN).toISOString())).count || 0;
    let restantes = Math.max(0, REGRAS.maxPorDia - hoje);
    let enviados = 0;
    for (const aviso of pendentes) {
      if (restantes <= 0) { ok(await db.from("tab_sefaz_aviso").update({ status: "limitado" }).eq("id", aviso.id)); continue; }
      const r = await entregar(lojaId, cfgWhatsapp, config.telefones || [], aviso.texto);
      ok(await db.from("tab_sefaz_aviso").update({ status: r.enviados ? "enviado" : "pendente", enviados: r.enviados, falhas: r.falhas, tentado_em: agora.toISOString() }).eq("id", aviso.id));
      if (r.enviados) { restantes -= 1; enviados += 1; }
    }
    return enviados;
  }

  /** Chamada a cada minuto pelo banco (sefaz_disparar_avisos). */
  async function rotina(agora = relogio()) {
    let configs;
    try {
      configs = ok(await db.from("tab_sefaz_aviso_config").select("*").eq("ativo", true)).data || [];
    } catch (e) {
      if (semTabela(e)) return { enviados: 0, semMigration: true };
      throw e;
    }
    if (!configs.length) return { enviados: 0 };
    const status = ok(await db.from("tab_sefaz_status").select("modelo, autorizador, status, desde, coletado_em")).data || [];
    let enviados = 0;
    for (const config of configs) {
      try { enviados += await processarLoja(config, status, agora); }
      catch (e) { console.error("aviso SEFAZ falhou:", config.loja_id, e?.message); }
    }
    return { enviados };
  }

  return { situacao, salvar, teste, rotina };
}
