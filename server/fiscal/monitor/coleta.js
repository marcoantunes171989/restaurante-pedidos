// ════════════════════════════════════════════════════════════
//  Coleta do Monitor SEFAZ (só servidor). Dependências injetadas.
//
//  Fontes:
//   1) páginas públicas oficiais (sem certificado): NF-e, CT-e, SVRS
//      (NFC-e/NF-e) e contingência SVC-AN;
//   2) opcional, com o certificado A1 de UMA loja escolhida pelo
//      administrador geral: consulta NFeStatusServico4 nas SEFAZ com NFC-e
//      própria (que não têm página pública) e a situação da SVC-RS por UF.
//
//  Cuidados:
//   - o MOC manda não consultar o status em intervalo menor que 3 minutos
//     (consumo indevido): a consulta direta respeita 5 min (3 no botão);
//   - a coleta é "sob demanda + agendada" e reservada no banco, para várias
//     telas abertas não repetirem a mesma consulta;
//   - fonte que falha NÃO apaga o último dado: ele envelhece e a tela avisa.
// ════════════════════════════════════════════════════════════

import { lerPortal, lerSvrs, lerContingencia } from "./paginas.js";
import { autorizadoresDe, ufsDoAutorizador, autorizadorDe, DOCUMENTOS } from "../../../src/lib/fiscal/sefazMapa.js";

export const URLS = Object.freeze({
  nfe: "https://www.nfe.fazenda.gov.br/portal/disponibilidade.aspx",
  nfeInicio: "https://www.nfe.fazenda.gov.br/portal/principal.aspx",
  cte: "https://www.cte.fazenda.gov.br/portal/disponibilidade.aspx",
  svrsNfce: "https://dfe-portal.svrs.rs.gov.br/Nfce/Disponibilidade",
  svrsNfe: "https://dfe-portal.svrs.rs.gov.br/Nfe/Disponibilidade",
});

const MIN = 60 * 1000;
export const INTERVALO = Object.freeze({ publica: 50 * 1000, publicaManual: 50 * 1000, direta: 5 * MIN, diretaManual: 3 * MIN });
const DIAS_HISTORICO = 30;
const LENTO_MS = 6000;
const SEM_RESPOSTA = /^(TEMPO_ESGOTADO|CONEXAO|RESPOSTA_INVALIDA|HTTP_5\d\d)$/;

const obs = (modelo, autorizador, o, extra) => ({ modelo, autorizador, status: o.status, motivo: o.motivo ?? null, ...extra });

async function coletarPublicas(deps) {
  const fontes = {};
  const baixar = async (nome) => {
    try {
      const html = await deps.baixar(URLS[nome]);
      fontes[nome] = { ok: true };
      return html;
    } catch (e) {
      fontes[nome] = { ok: false, erro: String(e?.code || e?.message || "falha").slice(0, 120) };
      return "";
    }
  };
  const [nfe, inicio, cte, svrsNfce, svrsNfe] = await Promise.all(["nfe", "nfeInicio", "cte", "svrsNfce", "svrsNfe"].map(baixar));

  const observacoes = [];
  const conferir = (nome, quantos) => { if (fontes[nome].ok && !quantos) fontes[nome] = { ok: false, erro: "Página em formato não reconhecido." }; };

  const pNfe = lerPortal(nfe);
  conferir("nfe", Object.keys(pNfe.autorizadores).length);
  for (const [aut, o] of Object.entries(pNfe.autorizadores)) observacoes.push(obs("nfe", aut, o, { fonte: "portal", verificado_em: pNfe.verificadoEm }));

  const pCte = lerPortal(cte);
  conferir("cte", Object.keys(pCte.autorizadores).length);
  for (const [aut, o] of Object.entries(pCte.autorizadores)) observacoes.push(obs("cte", aut, o, { fonte: "portal", verificado_em: pCte.verificadoEm }));

  const sNfce = lerSvrs(svrsNfce);
  conferir("svrsNfce", Object.keys(sNfce.autorizadores).length);
  for (const [aut, o] of Object.entries(sNfce.autorizadores)) observacoes.push(obs("nfce", aut, o, { fonte: "svrs", verificado_em: null }));

  // A página de NF-e da SVRS só entra como reserva, se o portal nacional falhar.
  const sNfe = lerSvrs(svrsNfe);
  conferir("svrsNfe", Object.keys(sNfe.autorizadores).length);
  for (const [aut, o] of Object.entries(sNfe.autorizadores)) {
    if (!pNfe.autorizadores[aut]) observacoes.push(obs("nfe", aut, o, { fonte: "svrs", verificado_em: null }));
  }

  const contingencia = lerContingencia(inicio);
  conferir("nfeInicio", contingencia ? 1 : 0);
  return { observacoes, fontes, contingencia, manutencao: sNfce.manutencao, portalNfeOk: Object.keys(pNfe.autorizadores).length > 0 };
}

function classificar(r, latencia, anterior) {
  if (r.cStat === 107) {
    return latencia > LENTO_MS
      ? { status: "instavel", motivo: `Respondeu, mas demorou ${Math.round(latencia / 1000)} s`, falhas: 0 }
      : { status: "operando", motivo: null, falhas: 0 };
  }
  if (r.cStat === 108) return { status: "instavel", motivo: `SEFAZ: ${r.xMotivo || "paralisado momentaneamente"} (108)`, falhas: 0 };
  if (r.cStat === 109) return { status: "indisponivel", motivo: `SEFAZ: ${r.xMotivo || "paralisado sem previsão"} (109)`, falhas: 0 };
  if (!r.cStat && SEM_RESPOSTA.test(String(r.code))) {
    // Igual ao portal nacional: 1ª falha = atenção; falhas seguidas = indisponível.
    const falhas = Number(anterior?.falhas || 0) + 1;
    return { status: falhas >= 2 ? "indisponivel" : "instavel", motivo: `Sem resposta da SEFAZ (${falhas}ª tentativa seguida)`, falhas };
  }
  return { status: "sem_dados", motivo: r.cStat ? `SEFAZ respondeu ${r.cStat}: ${r.xMotivo || ""}`.trim() : "Consulta direta recusada.", falhas: 0 };
}

async function coletarDiretas(deps, credencial, { portalNfeOk, anteriores }) {
  const consultar = async (params) => {
    const inicio = Date.now();
    let r;
    try {
      r = await deps.consultar({ ambiente: "producao", pfx: credencial.pfx, senha: credencial.senha, ...params });
    } catch (e) {
      r = { code: "ERRO", erro: String(e?.message || "").slice(0, 120) };
    }
    return { r, latencia: Date.now() - inicio };
  };

  // RS vem da página pública da SVRS; as demais com NFC-e própria só respondem à consulta direta.
  const alvos = autorizadoresDe("nfce").filter((a) => a !== "SVRS" && a !== "RS").map((uf) => ({ modelo: "nfce", autorizador: uf, params: { uf, modelo: 65 } }));
  // NF-e direta só como reserva, quando o portal nacional não respondeu.
  if (!portalNfeOk) {
    for (const a of autorizadoresDe("nfe")) {
      const uf = a === "SVRS" || a === "SVAN" ? ufsDoAutorizador("nfe", a)[0] : a;
      alvos.push({ modelo: "nfe", autorizador: a, params: { uf, modelo: 55 } });
    }
  }
  const resultados = await Promise.all(alvos.map(async (t) => ({ t, ...(await consultar(t.params)) })));
  // Se NADA respondeu, o problema é nosso (certificado, rede) — não marca o Brasil como fora do ar.
  const nadaRespondeu = resultados.length >= 3 && resultados.every(({ r }) => !r.cStat);

  const observacoes = resultados.map(({ t, r, latencia }) => {
    const anterior = anteriores.get(`${t.modelo}:${t.autorizador}`);
    const c = nadaRespondeu
      ? { status: "sem_dados", motivo: "Nenhuma consulta direta respondeu: confira o certificado escolhido.", falhas: 0 }
      : classificar(r, latencia, anterior);
    return { modelo: t.modelo, autorizador: t.autorizador, ...c, fonte: "consulta", latencia_ms: latencia, verificado_em: null };
  });

  // SVC-RS: 107/113 = contingência habilitada para a UF; 114 = desligada.
  const svcRs = await Promise.all(["AM", "BA", "GO", "MA", "MS", "MT", "PE", "PR"].map(async (uf) => {
    const { r } = await consultar({ uf, autorizador: "SVC-RS", modelo: 55 });
    return { uf, ativa: r.cStat === 107 || r.cStat === 113, respondeu: !!r.cStat };
  }));
  const ufsAtivas = svcRs.filter((x) => x.ativa).map((x) => x.uf);
  return {
    observacoes,
    respondeu: !nadaRespondeu,
    svcRs: {
      consultada: svcRs.some((x) => x.respondeu),
      ativa: ufsAtivas.length ? [{ svc: "SVC-RS", ufs: ufsAtivas, texto: `SVC-RS habilitada para ${ufsAtivas.join(", ")}` }] : [],
    },
  };
}

async function gravar(deps, observacoes, anteriores, agora) {
  if (!observacoes.length) return;
  const historico = [];
  const linhas = observacoes.map((o) => {
    const antes = anteriores.get(`${o.modelo}:${o.autorizador}`);
    const mudou = antes?.status !== o.status;
    if (mudou && o.status !== "sem_dados" && (antes || o.status !== "operando")) {
      historico.push({ modelo: o.modelo, autorizador: o.autorizador, status: o.status, status_anterior: antes?.status ?? null, motivo: o.motivo, em: agora.toISOString() });
    }
    return {
      modelo: o.modelo, autorizador: o.autorizador, status: o.status, motivo: o.motivo, fonte: o.fonte,
      verificado_em: o.verificado_em ?? null, coletado_em: agora.toISOString(),
      desde: mudou ? agora.toISOString() : antes.desde, falhas: o.falhas || 0, latencia_ms: o.latencia_ms ?? null,
    };
  });
  await deps.db.gravarStatus(linhas);
  if (historico.length) await deps.db.gravarHistorico(historico);
  await marcarMinuto(deps, observacoes, agora);
}

export const HORAS_GRAFICO = 24;
const DIAS_HORAS = 3;
const LETRA = { operando: "o", instavel: "i", indisponivel: "x", sem_dados: "s" };

/** Início (UTC) da hora cheia. */
export const horaCheia = (d) => new Date(Math.floor(d.getTime() / (60 * MIN)) * 60 * MIN);

// Marca a situação no minuto atual (gráfico). Falha aqui (ex.: migration 347
// ainda não aplicada) não pode derrubar o monitor.
async function marcarMinuto(deps, observacoes, agora) {
  try {
    const hora = horaCheia(agora).toISOString();
    const minuto = agora.getUTCMinutes();
    const atuais = new Map((await deps.db.lerHora(hora)).map((r) => [`${r.modelo}:${r.autorizador}`, r.minutos]));
    await deps.db.gravarHoras(observacoes.map((o) => {
      const antes = String(atuais.get(`${o.modelo}:${o.autorizador}`) || "").padEnd(60, ".");
      return { modelo: o.modelo, autorizador: o.autorizador, hora, minutos: antes.slice(0, minuto) + LETRA[o.status] + antes.slice(minuto + 1, 60) };
    }));
  } catch (e) {
    console.error("[sefaz-monitor] leitura por minuto não gravada", String(e?.code || e?.message || "").slice(0, 120));
  }
}

/** Leituras (minuto a minuto) dos autorizadores que atendem a UF, nas últimas 24 horas. */
export async function horasDaUf(deps, uf, agora = deps.agora ? deps.agora() : new Date()) {
  const chaves = DOCUMENTOS.map((d) => ({ modelo: d.id, autorizador: autorizadorDe(d.id, uf) }));
  const desde = new Date(horaCheia(agora).getTime() - HORAS_GRAFICO * 60 * MIN);
  return { ok: true, uf, agora: agora.toISOString(), horas: await deps.db.lerHoras(chaves, desde) };
}

const chave = (rows) => new Map(rows.map((r) => [`${r.modelo}:${r.autorizador}`, r]));

/**
 * Coleta o que estiver vencido e devolve o retrato atual.
 * @param {{ db, baixar, consultar, credencial:(lojaId)=>Promise, agora?:()=>Date }} deps
 */
export async function monitorSefaz(deps, { manual = false } = {}) {
  const agora = deps.agora ? deps.agora() : new Date();
  const coleta = await deps.db.lerColeta();
  const limite = (ms) => new Date(agora.getTime() - ms);
  const anteriores = chave(await deps.db.lerStatus());
  let portalNfeOk = coleta.fontes?.nfe?.ok !== false;

  if (await deps.db.reservar("publica_em", limite(manual ? INTERVALO.publicaManual : INTERVALO.publica), agora)) {
    const p = await coletarPublicas(deps);
    portalNfeOk = p.portalNfeOk;
    await gravar(deps, p.observacoes, anteriores, agora);
    await deps.db.atualizarColeta({
      fontes: p.fontes,
      manutencao: p.manutencao,
      // Página inicial fora do ar: mantém o último aviso de contingência conhecido.
      ...(p.contingencia ? { contingencia_an: p.contingencia, contingencia_an_em: agora.toISOString() } : {}),
    });
    await deps.db.limparHistorico(new Date(agora.getTime() - DIAS_HISTORICO * 24 * 60 * MIN));
    await deps.db.limparHoras(new Date(agora.getTime() - DIAS_HORAS * 24 * 60 * MIN)).catch(() => {});
  }

  if (coleta.loja_certificado_id && await deps.db.reservar("direta_em", limite(manual ? INTERVALO.diretaManual : INTERVALO.direta), agora)) {
    const credencial = await deps.credencial(coleta.loja_certificado_id).catch(() => null);
    if (!credencial || credencial.erro) {
      await deps.db.atualizarColeta({ direta_erro: "Não foi possível ler o certificado A1 da loja escolhida." });
    } else {
      // Relê o que acabou de ser gravado para contar falhas seguidas corretamente.
      const atuais = chave(await deps.db.lerStatus());
      const d = await coletarDiretas(deps, credencial, { portalNfeOk, anteriores: atuais });
      await gravar(deps, d.observacoes, atuais, agora);
      await deps.db.atualizarColeta({
        direta_erro: d.respondeu ? null : "Nenhuma consulta direta respondeu: confira o certificado escolhido.",
        ...(d.svcRs.consultada ? { contingencia_rs: d.svcRs.ativa, contingencia_rs_em: agora.toISOString() } : {}),
      });
    }
  }

  return retrato(deps, agora);
}

export async function retrato(deps, agora = new Date()) {
  const [itens, coleta, historico] = await Promise.all([
    deps.db.lerStatus(),
    deps.db.lerColeta(),
    deps.db.lerHistorico(new Date(agora.getTime() - 24 * 60 * MIN)),
  ]);
  return {
    ok: true,
    agora: agora.toISOString(),
    itens,
    historico,
    coleta: {
      publicaEm: coleta.publica_em,
      diretaEm: coleta.direta_em,
      diretaErro: coleta.direta_erro || null,
      lojaCertificadoId: coleta.loja_certificado_id ?? null,
      fontes: coleta.fontes || {},
      manutencao: coleta.manutencao || null,
    },
    contingencia: {
      ativa: [...(coleta.contingencia_an?.ativa || []), ...(coleta.loja_certificado_id ? coleta.contingencia_rs || [] : [])],
      agendada: coleta.contingencia_an?.agendada || [],
      svcAnEm: coleta.contingencia_an_em || null,
      svcRsEm: coleta.loja_certificado_id ? coleta.contingencia_rs_em || null : null,
    },
  };
}
