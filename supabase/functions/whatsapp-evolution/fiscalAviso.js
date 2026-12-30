// ════════════════════════════════════════════════════════════
//  Aviso de mudança fiscal (central de atualizações, migrations 386 e 388).
//  Só manda publicação APROVADA pelo administrador geral e que AFETA a loja, para os números e e-mails que o
//  gestor cadastrou no aviso de SEFAZ (349). Roda junto com aquela rotina e vem desligado por padrão.
//  Banco, WhatsApp e e-mail são injetados: nada de rede aqui.
// ════════════════════════════════════════════════════════════

export const REGRAS_FISCAL = { validadeDias: 3, maxPorDia: 5, maxTentativas: 3, maxEmails: 5 };
const DIA = 24 * 3600 * 1000;
const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;

/**
 * A publicação aprovada afeta esta loja? Sem o regime (ou sem o estado, quando a regra é de alguns estados) não dá para dizer.
 * @returns {"afeta"|"nao_afeta"|"sem_cadastro"}
 */
export function afetaLoja(pub, loja) {
  const crt = String(loja?.crt || "");
  const ufs = pub?.ufs || [];
  if (!crt || (ufs.length > 0 && !loja?.uf)) return "sem_cadastro";
  const documento = (pub?.modelos || []).some((m) => loja?.[m] === true);
  return documento && (pub?.regimes || []).includes(crt) && (ufs.length === 0 || ufs.includes(loja.uf)) ? "afeta" : "nao_afeta";
}

/** Valida só os campos deste aviso. @returns {{erro:string}|{campos:object}} */
export function validarAvisoFiscal(entrada = {}) {
  const emails = [...new Set((Array.isArray(entrada.emails) ? entrada.emails : []).map((e) => String(e ?? "").trim().toLowerCase()).filter(Boolean))];
  const ruim = emails.find((e) => e.length > 120 || !EMAIL_RE.test(e));
  if (ruim) return { erro: `"${ruim.slice(0, 40)}" não é um e-mail válido.` };
  if (emails.length > REGRAS_FISCAL.maxEmails) return { erro: `No máximo ${REGRAS_FISCAL.maxEmails} e-mails.` };
  return { campos: { avisar_atualizacoes: entrada.avisar_atualizacoes === true, emails } };
}

const dataBr = (iso) => String(iso).slice(0, 10).split("-").reverse().join("/");

export function textoAvisoFiscal(pub) {
  return `📋 *Mudança fiscal que afeta a sua loja*\n*${pub.titulo}*\n\n${pub.resumo}${pub.vigencia ? `\n\nPassa a valer em ${dataBr(pub.vigencia)}.` : ""}\n\nTexto oficial: ${pub.link}\n\nNada muda sozinho no sistema. Veja em Fiscal › Atualizações fiscais.\n_Pedido Prime_`;
}

const ok = (r) => { if (r?.error) throw new Error(r.error.message || String(r.error.code)); return r; };

/**
 * @param {{ db, emitenteDaLoja:(lojaId)=>Promise<object|null>, enviarWhatsapp:(lojaId, telefones, texto)=>Promise<boolean>,
 *           enviarEmail:null|((para:string[], assunto:string, texto:string)=>Promise<boolean>), agora?:()=>Date }} deps
 *   enviarEmail nulo = e-mail não configurado no servidor: o canal é ignorado, sem registrar envio.
 */
export function criarFiscalAvisos({ db, emitenteDaLoja, enviarWhatsapp, enviarEmail = null, agora: relogio = () => new Date() }) {
  async function enviarUm(pub, lojaId, canal, mandar) {
    const { error } = await db.from("tab_fiscal_aviso_envio").insert({ publicacao_id: pub.id, loja_id: lojaId, canal });
    if (error && error.code !== "23505") throw new Error(error.message);
    const linha = ok(await db.from("tab_fiscal_aviso_envio").select("*").eq("publicacao_id", pub.id).eq("loja_id", lojaId).eq("canal", canal).maybeSingle()).data;
    if (!linha || linha.status !== "pendente") return false;
    const foi = await Promise.resolve().then(mandar).catch(() => false);
    const tentativas = (linha.tentativas || 0) + 1;
    ok(await db.from("tab_fiscal_aviso_envio").update({
      tentativas, status: foi ? "enviado" : tentativas >= REGRAS_FISCAL.maxTentativas ? "falhou" : "pendente", ...(foi ? { enviado_em: relogio().toISOString() } : {}),
    }).eq("id", linha.id));
    return foi;
  }

  async function processarLoja(config, pubs) {
    const lojaId = config.loja_id;
    const loja = await emitenteDaLoja(lojaId);
    const alvo = pubs.filter((p) => afetaLoja(p, loja) === "afeta");
    if (!alvo.length) return 0;
    const desde = new Date(relogio().getTime() - DIA).toISOString();
    let hoje = ok(await db.from("tab_fiscal_aviso_envio").select("id", { count: "exact", head: true }).eq("loja_id", lojaId).eq("status", "enviado").gte("enviado_em", desde)).count || 0;
    let enviados = 0;
    for (const pub of alvo) {
      const canais = [
        ["whatsapp", config.telefones || [], () => enviarWhatsapp(lojaId, config.telefones, textoAvisoFiscal(pub))],
        ...(enviarEmail ? [["email", config.emails || [], () => enviarEmail(config.emails, `Mudança fiscal: ${pub.titulo}`, textoAvisoFiscal(pub).replace(/[*_]/g, ""))]] : []),
      ];
      for (const [canal, destinos, mandar] of canais) {
        if (!destinos.length || hoje >= REGRAS_FISCAL.maxPorDia) continue;
        if (await enviarUm(pub, lojaId, canal, mandar)) { hoje += 1; enviados += 1; }
      }
    }
    return enviados;
  }

  /** Chamada na mesma rotina do aviso de SEFAZ. Sem a migration 388, não faz nada. */
  async function rotina() {
    const { data: configs, error } = await db.from("tab_sefaz_aviso_config").select("*").eq("ativo", true).eq("avisar_atualizacoes", true);
    if (error) return { enviados: 0, semMigration: true };
    if (!configs?.length) return { enviados: 0 };
    // Só o que foi aprovado há pouco: ligar o aviso não despeja o histórico no celular de ninguém.
    const desde = new Date(relogio().getTime() - REGRAS_FISCAL.validadeDias * DIA).toISOString();
    const pubs = ok(await db.from("tab_fiscal_publicacao").select("*").eq("status", "aprovada").gte("revisado_em", desde).order("id")).data || [];
    let enviados = 0;
    for (const config of pubs.length ? configs : []) {
      try { enviados += await processarLoja(config, pubs); } catch (e) { console.error("aviso fiscal falhou:", config.loja_id, e?.message); }
    }
    return { enviados };
  }

  return { rotina };
}
