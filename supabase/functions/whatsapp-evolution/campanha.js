// Campanha do CRM pelo WhatsApp da loja (migration 336): regras e fila.
// Recebe o banco e o envio da Edge Function (index.ts), então não importa nada de rede.
// A tela importa as regras daqui (rodapé, limites), para mostrar o mesmo que o servidor faz.
//
// Proteção do número (a Evolution não é oficial): poucos envios por dia com aquecimento,
// um por vez com pausa variável, só em horário comercial e pausa sozinha nos sinais ruins.

import { chaveTelefone } from "./crm.js";
import { variantesTelefone } from "./agenteVendas.js";

export const LIMITES = {
  degraus: [10, 20, 30],        // por dia: 1ª semana, 2ª semana, depois
  intervaloMinSeg: 60,          // a rotina roda a cada minuto: na prática 1 a 3 min
  intervaloMaxSeg: 150,
  horaInicio: 9,                // horário de Brasília
  horaFim: 20,
  repetirClienteDias: 7,
  comprouMeses: 12,             // conferido no banco (app_campanha_elegiveis)
  maxFalhasSeguidas: 3,
  minEnviadasParaSaida: 15,
  maxTaxaSaida: 0.08,
  maxMensagem: 900,
  maxDestinatarios: 3000,
};
export const RODAPE = "Para não receber mais, responda SAIR.";

export const MOTIVOS_PAUSA = {
  manual: "Pausada por você.",
  desconectado: "O WhatsApp da loja desconectou. Reconecte e toque em Retomar.",
  falhas: "Várias mensagens seguidas falharam. Confira a conexão antes de retomar.",
  saidas: "Muita gente pediu para sair. Cancele e revise a mensagem antes de criar outra.",
};

const DIA_MS = 86400000;
const FUSO_MS = -3 * 3600_000; // America/Sao_Paulo (sem horário de verão)

/** Celular no formato único DDD + 9 + 8 dígitos (com ou sem o 9 e o 55). Fixo ou inválido → null. */
export function chaveCampanha(valor) {
  const d = chaveTelefone(valor);
  if (!d) return null;
  if (d.length === 11) return d[2] === "9" ? d : null;
  return "6789".includes(d[2]) ? `${d.slice(0, 2)}9${d.slice(2)}` : null;
}

export function primeiroNome(nome) {
  const n = String(nome || "").trim().split(/\s+/)[0] || "";
  return n ? n.charAt(0).toLocaleUpperCase("pt-BR") + n.slice(1).toLocaleLowerCase("pt-BR") : "cliente";
}

/** Mensagem como o cliente recebe: nome no lugar de {nome} e a saída no final. */
export function textoFinal(mensagem, nome) {
  return `${String(mensagem || "").trim().replace(/\{nome\}/g, () => primeiroNome(nome))}\n\n${RODAPE}`;
}

export function validarMensagem(mensagem) {
  const t = String(mensagem || "").trim();
  if (t.length < 10) return "Escreva a mensagem (pelo menos 10 letras).";
  if (t.length > LIMITES.maxMensagem) return `Mensagem muito longa (máximo ${LIMITES.maxMensagem} letras).`;
  return "";
}

export function dentroDoHorario(agora) {
  const h = new Date(agora.getTime() + FUSO_MS).getUTCHours();
  return h >= LIMITES.horaInicio && h < LIMITES.horaFim;
}

const inicioDoDia = (agora) => {
  const l = new Date(agora.getTime() + FUSO_MS);
  return new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()) - FUSO_MS);
};

/** Teto do dia, pela semana em que a loja está desde o primeiro envio. */
export function limiteDoDia(primeiroEnvioEm, agora) {
  if (!primeiroEnvioEm) return LIMITES.degraus[0];
  const dias = Math.floor((inicioDoDia(agora) - inicioDoDia(new Date(primeiroEnvioEm))) / DIA_MS);
  return LIMITES.degraus[Math.min(LIMITES.degraus.length - 1, Math.max(0, Math.floor(dias / 7)))];
}

/** Em quantos dias (contando hoje) a fila termina, aproximadamente. */
export function diasParaTerminar(total, restaHoje, limite) {
  if (total <= 0) return 0;
  if (total <= restaHoje) return 1;
  return 1 + Math.ceil((total - restaHoje) / Math.max(1, limite));
}

const semWhatsApp = (e) => e?.status === 400 && /"?exists"?\s*:\s*false|not.*(exist|registered)/i.test(`${e?.message} ${JSON.stringify(e?.corpo || "")}`);
const FALTA_BANCO = "Falta a atualização 336 do banco neste ambiente.";

export function criarCampanhas({ db, enviar, conversaDe, roboPausado, rng = Math.random, liberada = async () => true }) {
  const ok = (r) => {
    if (!r.error) return r;
    if (/tab_whatsapp_campanha|app_campanha|42P01|42883|PGRST20/.test(`${r.error.code} ${r.error.message}`)) throw new Error(FALTA_BANCO);
    throw new Error(r.error.message);
  };
  const atualizar = async (tabela, id, campos) => ok(await db.from(tabela).update(campos).eq("id", id));

  /** Celulares da lista separados por motivo. Quem decide se comprou na loja é o banco. */
  async function separar(lojaId, telefones) {
    const lista = Array.isArray(telefones) ? telefones.slice(0, LIMITES.maxDestinatarios) : [];
    const chaves = [...new Set(lista.map(chaveCampanha).filter(Boolean))];
    const semCelular = lista.filter((t) => !chaveCampanha(t)).length;
    const linhas = chaves.length
      ? ok(await db.rpc("app_campanha_elegiveis", { p_loja_id: lojaId, p_telefones: chaves })).data || []
      : [];
    const de = (motivo) => linhas.filter((l) => (l.motivo || null) === motivo);
    const elegiveis = de(null);
    return {
      elegiveis,
      contagem: {
        elegiveis: elegiveis.length, sem_celular: semCelular, sem_compra: de("sem_compra").length,
        nao_contatar: de("nao_contatar").length, recente: de("recente").length,
      },
    };
  }

  async function cota(lojaId, agora) {
    const primeiro = ok(await db.from("tab_whatsapp_campanha_envio").select("tentado_em").eq("loja_id", lojaId)
      .not("tentado_em", "is", null).order("tentado_em").limit(1)).data?.[0]?.tentado_em || null;
    const hoje = ok(await db.from("tab_whatsapp_campanha_envio").select("id", { count: "exact", head: true })
      .eq("loja_id", lojaId).gte("tentado_em", inicioDoDia(agora).toISOString())).count || 0;
    const limite = limiteDoDia(primeiro, agora);
    return { limite, hoje, resta: Math.max(0, limite - hoje) };
  }

  async function previa(lojaId, telefones, agora = new Date()) {
    const [{ contagem }, c] = await Promise.all([separar(lojaId, telefones), cota(lojaId, agora)]);
    return { ...contagem, limite_dia: c.limite, enviados_hoje: c.hoje, dias: diasParaTerminar(contagem.elegiveis, c.resta, c.limite) };
  }

  const abertaDe = async (lojaId) => ok(await db.from("tab_whatsapp_campanha").select("id, status")
    .eq("loja_id", lojaId).in("status", ["ativa", "pausada"]).limit(1)).data?.[0] || null;

  async function criar(lojaId, { mensagem, telefones, segmento, autor }, agora = new Date()) {
    const erro = validarMensagem(mensagem);
    if (erro) return { erro };
    if (!(await liberada(lojaId))) return { erro: "Campanhas pelo WhatsApp não estão liberadas para esta empresa. Fale com o administrador." };
    if (await abertaDe(lojaId)) return { erro: "Já existe uma campanha em andamento. Termine ou cancele antes de criar outra." };
    const { elegiveis } = await separar(lojaId, telefones);
    if (!elegiveis.length) return { erro: "Nenhum cliente desta lista pode receber agora." };
    const r = await db.from("tab_whatsapp_campanha").insert({
      loja_id: lojaId, mensagem: String(mensagem).trim(), segmento: String(segmento || "").slice(0, 60) || null,
      criada_por: String(autor || "").slice(0, 120) || null, status: "ativa", proximo_envio_em: agora.toISOString(),
    }).select("id").single();
    if (r.error?.code === "23505") return { erro: "Já existe uma campanha em andamento." };
    const id = ok(r).data.id;
    const fila = await db.from("tab_whatsapp_campanha_envio").insert(elegiveis.map((e) => ({
      campanha_id: id, loja_id: lojaId, telefone: e.telefone, nome: e.nome || null, status: "pendente",
    })));
    if (fila.error) {
      await db.from("tab_whatsapp_campanha").delete().eq("id", id); // sem fila, não sobra campanha travando a loja
      ok(fila);
    }
    return { id, total: elegiveis.length };
  }

  const contar = async (campanhaId, status) => ok(await db.from("tab_whatsapp_campanha_envio")
    .select("id", { count: "exact", head: true }).eq("campanha_id", campanhaId).eq("status", status)).count || 0;

  /** A campanha mais recente da loja, com os números (ou null). */
  async function situacao(lojaId, agora = new Date()) {
    const c = ok(await db.from("tab_whatsapp_campanha").select("id, mensagem, segmento, status, motivo_pausa, criado_em, encerrada_em")
      .eq("loja_id", lojaId).order("id", { ascending: false }).limit(1)).data?.[0];
    if (!c) return { campanha: null };
    const [pendentes, enviando, enviados, falhas, ignorados, q] = await Promise.all([
      contar(c.id, "pendente"), contar(c.id, "enviando"), contar(c.id, "enviado"), contar(c.id, "falhou"), contar(c.id, "ignorado"), cota(lojaId, agora),
    ]);
    return {
      campanha: {
        ...c, motivo: c.status === "pausada" ? MOTIVOS_PAUSA[c.motivo_pausa] || "" : "",
        pendentes: pendentes + enviando, enviados, falhas, ignorados, limite_dia: q.limite, enviados_hoje: q.hoje,
      },
    };
  }

  async function acao(lojaId, campanhaId, operacao, agora = new Date()) {
    const c = ok(await db.from("tab_whatsapp_campanha").select("id, status, motivo_pausa")
      .eq("id", Number(campanhaId) || 0).eq("loja_id", lojaId).maybeSingle()).data;
    if (!c) return { erro: "Campanha não encontrada." };
    const campos = { atualizado_em: agora.toISOString() };
    if (operacao === "pausar" && c.status === "ativa") Object.assign(campos, { status: "pausada", motivo_pausa: "manual" });
    else if (operacao === "retomar" && c.status === "pausada") {
      if (c.motivo_pausa === "saidas") return { erro: MOTIVOS_PAUSA.saidas };
      Object.assign(campos, { status: "ativa", motivo_pausa: null, falhas_seguidas: 0, proximo_envio_em: agora.toISOString() });
    } else if (operacao === "cancelar" && (c.status === "ativa" || c.status === "pausada")) {
      Object.assign(campos, { status: "cancelada", encerrada_em: agora.toISOString() });
    } else return { erro: "Isso não se aplica a esta campanha agora." };
    await atualizar("tab_whatsapp_campanha", c.id, campos);
    return { ok: true };
  }

  const pausar = (id, motivo, agora) => atualizar("tab_whatsapp_campanha", id, { status: "pausada", motivo_pausa: motivo, atualizado_em: agora.toISOString() });

  // Consulta pelo lado pequeno (quem saiu), para não montar listas enormes na URL.
  async function muitasSaidas(campanha) {
    const enviados = await contar(campanha.id, "enviado");
    if (enviados < LIMITES.minEnviadasParaSaida) return false;
    const saiu = ok(await db.from("tab_whatsapp_crm_contato").select("telefone").eq("loja_id", campanha.loja_id)
      .eq("nao_contatar", true).gte("atualizado_em", campanha.criado_em).limit(500)).data || [];
    const chaves = [...new Set(saiu.map((c) => chaveCampanha(c.telefone)).filter(Boolean))];
    if (!chaves.length) return false;
    const daqui = ok(await db.from("tab_whatsapp_campanha_envio").select("id", { count: "exact", head: true })
      .eq("campanha_id", campanha.id).eq("status", "enviado").in("telefone", chaves)).count || 0;
    return daqui / enviados > LIMITES.maxTaxaSaida;
  }

  /** Por que este número não deve receber AGORA (ou null). */
  async function impedimento(lojaId, telefone, agora) {
    const bloqueio = ok(await db.from("tab_whatsapp_crm_contato").select("telefone").eq("loja_id", lojaId)
      .in("telefone", variantesTelefone(telefone)).eq("nao_contatar", true).limit(1)).data;
    if (bloqueio?.length) return "pediu para não receber";
    const recente = ok(await db.from("tab_whatsapp_campanha_envio").select("id").eq("loja_id", lojaId).eq("telefone", telefone)
      .in("status", ["enviado", "enviando"]).gte("tentado_em", new Date(agora.getTime() - LIMITES.repetirClienteDias * DIA_MS).toISOString()).limit(1)).data;
    return recente?.length ? "recebeu campanha há pouco" : null;
  }

  async function conversaDoCliente(lojaId, telefone, nome) {
    const existente = ok(await db.from("tab_whatsapp_conversa").select("*").eq("loja_id", lojaId)
      .in("telefone", variantesTelefone(telefone).map((v) => `55${v}`)).order("ultima_msg_em", { ascending: false }).limit(1)).data?.[0];
    return existente || conversaDe(lojaId, `55${telefone}@s.whatsapp.net`, `55${telefone}`, nome || "");
  }

  const concluirSeAcabou = async (campanhaId, agora) => {
    if ((await contar(campanhaId, "pendente")) > 0) return;
    await atualizar("tab_whatsapp_campanha", campanhaId, { status: "concluida", encerrada_em: agora.toISOString(), atualizado_em: agora.toISOString() });
  };

  /** No máximo UMA mensagem desta campanha. Retorna 1 se enviou. */
  async function passo(campanha, agora) {
    // Bloqueada pelo administrador ou limite do mês atingido: a fila fica parada, sem perder ninguém.
    if (!(await liberada(campanha.loja_id))) return 0;
    const { data: cfg } = ok(await db.from("tab_whatsapp_config").select("*").eq("loja_id", campanha.loja_id).maybeSingle());
    if (!cfg || cfg.status !== "conectado") { await pausar(campanha.id, "desconectado", agora); return 0; }
    if ((await cota(campanha.loja_id, agora)).resta <= 0) return 0;

    // Trava: duas execuções da rotina nunca mandam duas mensagens da mesma campanha.
    const proximo = new Date(agora.getTime() + (LIMITES.intervaloMinSeg + rng() * (LIMITES.intervaloMaxSeg - LIMITES.intervaloMinSeg)) * 1000);
    const travou = ok(await db.from("tab_whatsapp_campanha").update({ proximo_envio_em: proximo.toISOString() })
      .eq("id", campanha.id).eq("status", "ativa").eq("proximo_envio_em", campanha.proximo_envio_em).select("id").maybeSingle()).data;
    if (!travou) return 0;
    if (await muitasSaidas(campanha)) { await pausar(campanha.id, "saidas", agora); return 0; }

    const fila = ok(await db.from("tab_whatsapp_campanha_envio").select("*")
      .eq("campanha_id", campanha.id).eq("status", "pendente").order("id").limit(20)).data || [];
    for (const item of fila) {
      const marcar = (campos) => atualizar("tab_whatsapp_campanha_envio", item.id, campos);
      const motivo = await impedimento(campanha.loja_id, item.telefone, agora);
      if (motivo) { await marcar({ status: "ignorado", motivo }); continue; }
      const conversa = await conversaDoCliente(campanha.loja_id, item.telefone, item.nome);
      if (roboPausado(conversa, agora)) { await marcar({ status: "ignorado", motivo: "em atendimento com a equipe" }); continue; }
      const meu = ok(await db.from("tab_whatsapp_campanha_envio").update({ status: "enviando", tentado_em: agora.toISOString() })
        .eq("id", item.id).eq("status", "pendente").select("id").maybeSingle()).data;
      if (!meu) continue;
      try {
        // semReenvio: a recuperação (253) não pode reenviar por fora dos limites e do descadastro.
        await enviar(cfg, conversa, textoFinal(campanha.mensagem, item.nome), "atendente", null, { semReenvio: true });
      } catch (e) {
        const numeroRuim = semWhatsApp(e);
        await marcar({ status: "falhou", motivo: numeroRuim ? "número sem WhatsApp" : "falha no envio" });
        if (!numeroRuim) {
          const falhas = (Number(campanha.falhas_seguidas) || 0) + 1;
          await atualizar("tab_whatsapp_campanha", campanha.id, { falhas_seguidas: falhas });
          if (falhas >= LIMITES.maxFalhasSeguidas) await pausar(campanha.id, "falhas", agora);
        }
        await concluirSeAcabou(campanha.id, agora);
        return 0;
      }
      await marcar({ status: "enviado" });
      await atualizar("tab_whatsapp_campanha", campanha.id, { falhas_seguidas: 0, atualizado_em: agora.toISOString() });
      await concluirSeAcabou(campanha.id, agora);
      return 1;
    }
    await concluirSeAcabou(campanha.id, agora);
    return 0;
  }

  /** Chamada a cada minuto pelo banco (whatsapp_disparar_campanhas). */
  async function rotina(agora = new Date()) {
    if (!dentroDoHorario(agora)) return { enviados: 0 };
    const vencidas = ok(await db.from("tab_whatsapp_campanha").select("*").eq("status", "ativa")
      .lte("proximo_envio_em", agora.toISOString()).order("proximo_envio_em").limit(20)).data || [];
    let enviados = 0;
    for (const campanha of vencidas) {
      try { enviados += await passo(campanha, agora); }
      catch (e) { console.error("campanha falhou:", campanha.id, e?.message); }
    }
    return { enviados };
  }

  return { previa, criar, situacao, acao, rotina };
}
