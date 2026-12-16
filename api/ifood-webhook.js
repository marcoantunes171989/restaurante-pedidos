// ════════════════════════════════════════════════════════════
//  /api/ifood-webhook — porta única da integração iFood (POST).
//
//  Três chamadores, um só arquivo (a lista de funções da Vercel é fechada):
//   1. iFood (webhook): cabeçalho X-IFood-Signature (HMAC do corpo com o client secret);
//   2. agendador do banco: cabeçalho x-ifood-sync-secret = IFOOD_SYNC_SECRET;
//   3. tela iFood do painel: Authorization: Bearer <token do usuário> + { acao, lojaId }.
//
//  Variáveis: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY,
//  IFOOD_CLIENT_ID, IFOOD_CLIENT_SECRET, IFOOD_SYNC_SECRET e, só em homologação,
//  IFOOD_PERMITE_TESTE=1 (libera o "pedido de teste").
// ════════════════════════════════════════════════════════════
import { timingSafeEqual } from "node:crypto";
import { configBanco, criarBanco } from "../server/ifood/banco.js";
import { credenciaisIfood, criarClienteIfood, ErroIfood } from "../server/ifood/cliente.js";
import { assinaturaValida } from "../server/ifood/mapa.js";
import { aceitarPedido, concluirEntrega, simularPedido, sincronizar, tratarEventos, validarConexao, ErroDeUso } from "../server/ifood/servico.js";

const LIMITE_CORPO = 1024 * 1024;
const INTERVALO_TELA_MS = 25000;

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

/** Corpo cru (a assinatura do iFood é sobre os bytes recebidos). */
async function corpoCru(req) {
  if (typeof req[Symbol.asyncIterator] === "function" && !req.readableEnded) {
    const partes = [];
    let tamanho = 0;
    for await (const parte of req) {
      tamanho += parte.length;
      if (tamanho > LIMITE_CORPO) throw new ErroDeUso("Corpo grande demais.", 413);
      partes.push(Buffer.from(parte));
    }
    if (partes.length) return Buffer.concat(partes).toString("utf8");
  }
  if (req.body == null) return "";
  return typeof req.body === "string" ? req.body : Buffer.isBuffer(req.body) ? req.body.toString("utf8") : JSON.stringify(req.body);
}

const iguais = (a, b) => {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
};

const configParaTela = (i) => ({
  merchantId: i?.merchant_id || "", ativo: i?.ativo === true, aceitarAutomatico: i?.aceitar_automatico === true,
  nfceAutomatica: i?.nfce_automatica === true, formaOnlineId: i?.forma_online_id ?? null, formaDinheiroId: i?.forma_dinheiro_id ?? null,
  formaCartaoId: i?.forma_cartao_id ?? null, confirmado: i?.merchant_confirmado === true, ultimaSincronizacao: i?.ultima_sincronizacao || null, ultimoErro: i?.ultimo_erro || null,
});

const inteiro = (v) => (Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

async function acaoDaTela(corpo, { banco, ifood, env, contexto }) {
  const lojaId = contexto.lojaId;
  const deps = { banco, ifood };
  const integracao = await banco.integracaoDaLoja(lojaId);
  const carregar = async () => {
    const p = await banco.pedido(inteiro(corpo.id), lojaId);
    if (!p) throw new ErroDeUso("Pedido do iFood não encontrado nesta loja.", 404);
    return p;
  };
  const exigirConfiguracao = () => { if (!contexto.podeConfigurar) throw new ErroDeUso("Só o administrador da loja altera a integração.", 403); };
  const exigirCredenciais = () => { if (!ifood) throw new ErroDeUso("As chaves do iFood ainda não foram configuradas no servidor.", 503); };
  const permiteTeste = String(env.IFOOD_PERMITE_TESTE || "") === "1";

  switch (corpo.acao) {
    case "painel": {
      let atual = integracao;
      const ultima = atual?.ultima_sincronizacao ? Date.parse(atual.ultima_sincronizacao) : 0;
      if (atual?.ativo && atual.merchant_confirmado === true && (corpo.forcar === true || Date.now() - ultima >= INTERVALO_TELA_MS)) {
        await sincronizar(deps, [atual]);
        atual = await banco.integracaoDaLoja(lojaId);
      }
      return {
        config: configParaTela(atual), pedidos: await banco.painel(lojaId), credenciaisNoServidor: !!ifood, permiteTeste,
        podeConfigurar: contexto.podeConfigurar === true, podeReceber: contexto.podeReceber === true,
        superAdmin: contexto.superAdmin === true,
        agora: new Date().toISOString(), // o prazo de aceite não pode depender do relógio do aparelho
      };
    }
    case "config_salvar": {
      exigirConfiguracao();
      const c = corpo.config || {};
      const merchantId = String(c.merchantId || "").trim();
      if (!/^[A-Za-z0-9-]{8,64}$/.test(merchantId)) throw new ErroDeUso("Informe o ID da loja no iFood (merchantId).");
      try {
        await banco.salvarIntegracao({
          loja_id: lojaId, merchant_id: merchantId, ativo: c.ativo === true, aceitar_automatico: c.aceitarAutomatico === true,
          nfce_automatica: c.nfceAutomatica === true, forma_online_id: inteiro(c.formaOnlineId), forma_dinheiro_id: inteiro(c.formaDinheiroId),
          forma_cartao_id: inteiro(c.formaCartaoId), atualizado_em: new Date().toISOString(),
        });
      } catch (e) {
        if (e.codigo === "23505") throw new ErroDeUso("Este ID do iFood já está ligado a outra loja.", 409);
        throw e;
      }
      return { config: configParaTela(await banco.integracaoDaLoja(lojaId)) };
    }
    case "testar_conexao":
      exigirConfiguracao();
      exigirCredenciais();
      await ifood.token(true);
      return { conectado: true };
    case "validar": {
      exigirConfiguracao();
      const merchantId = String(corpo.merchantId || "").trim();
      if (!/^[A-Za-z0-9-]{8,64}$/.test(merchantId)) throw new ErroDeUso("Informe o ID da loja no iFood (merchantId).");
      const confirmado = integracao?.merchant_id === merchantId && integracao?.merchant_confirmado === true;
      return { itens: await validarConexao(deps, lojaId, merchantId, { confirmado }) };
    }
    case "confirmar_loja": {
      if (contexto.superAdmin !== true) throw new ErroDeUso("Só o suporte do Pedido Prime confirma a ligação.", 403);
      const merchantId = String(corpo.merchantId || "").trim();
      if (!merchantId || !(await banco.confirmarMerchant(lojaId, merchantId))) throw new ErroDeUso("O ID desta loja mudou. Atualize a tela e confira de novo.", 409);
      return {};
    }
    case "simular":
      exigirConfiguracao();
      if (!permiteTeste) throw new ErroDeUso("Pedido de teste não está liberado neste ambiente.", 403);
      await simularPedido(deps, integracao, lojaId, { entrega: corpo.entrega !== false });
      return {};
    case "aceitar":
      await aceitarPedido(deps, await carregar());
      return {};
    case "motivos": {
      const p = await carregar();
      if (p.teste) return { motivos: [{ codigo: "TESTE", descricao: "Cancelar pedido de teste" }] };
      exigirCredenciais();
      return { motivos: await ifood.motivosCancelamento(p.ifood_id) };
    }
    case "cancelar": {
      const p = await carregar();
      const motivo = String(corpo.descricao || "Cancelado pela loja").slice(0, 300);
      if (!String(corpo.codigo || "").trim()) throw new ErroDeUso("Escolha o motivo do cancelamento.");
      if (p.teste) { await banco.cancelar(p.id, motivo); return {}; }
      exigirCredenciais();
      // O cancelamento só vale quando o iFood devolver o evento CANCELLED.
      await ifood.cancelar(p.ifood_id, corpo.codigo, motivo);
      await banco.atualizarPedido(p.id, { aviso: "Cancelamento enviado. Aguardando o iFood confirmar." });
      return {};
    }
    case "despachar": {
      const p = await carregar();
      if (!p.pedido_id) throw new ErroDeUso("Aceite o pedido antes de despachar.", 409);
      await concluirEntrega(deps, p);
      return {};
    }
    case "vincular": {
      const p = await carregar();
      const produtoId = inteiro(corpo.produtoId);
      const indice = Number(corpo.indice);
      if (!produtoId || !Number.isInteger(indice) || indice < 0) throw new ErroDeUso("Escolha o produto.");
      await banco.vincular(p.id, indice, produtoId);
      return {};
    }
    case "estorno_resolvido": {
      if (!contexto.podeReceber) throw new ErroDeUso("Sem permissão de caixa.", 403);
      const p = await carregar();
      await banco.atualizarPedido(p.id, { estorno_pendente: false });
      return {};
    }
    default:
      throw new ErroDeUso("Ação desconhecida.");
  }
}

export function criarHandler({ env = process.env, fetchFn = (...a) => globalThis.fetch(...a) } = {}) {
  return async function handler(req, res) {
    if (req.method !== "POST") return json(res, 405, { error: "method_not_allowed" });
    try {
      const cfg = configBanco(env);
      if (!cfg) return json(res, 503, { ok: false, erro: "Servidor sem acesso ao banco (SUPABASE_SERVICE_ROLE_KEY)." });
      const banco = criarBanco(cfg, fetchFn);
      const credenciais = credenciaisIfood(env);
      const ifood = criarClienteIfood({ credenciais, tokenStore: banco.tokenStore, fetchFn });
      const cru = await corpoCru(req);
      let corpo;
      try { corpo = cru ? JSON.parse(cru) : {}; } catch { return json(res, 400, { ok: false, erro: "JSON inválido." }); }
      const cab = req.headers || {};

      // 1) Webhook do iFood.
      if (cab["x-ifood-signature"] !== undefined) {
        if (!assinaturaValida(cru, cab["x-ifood-signature"], credenciais?.clientSecret)) return json(res, 401, { ok: false, erro: "Assinatura inválida." });
        const r = await tratarEventos({ banco, ifood }, Array.isArray(corpo) ? corpo : [corpo]);
        // Falhou algum: devolve erro para o iFood reenviar (eventos já tratados não se repetem).
        return json(res, r.erros.length ? 500 : 202, { ok: !r.erros.length, tratados: r.confirmar.length });
      }

      // 2) Agendador.
      if (cab["x-ifood-sync-secret"] !== undefined) {
        if (!iguais(cab["x-ifood-sync-secret"], env.IFOOD_SYNC_SECRET)) return json(res, 401, { ok: false, erro: "Não autorizado." });
        const r = await sincronizar({ banco, ifood }, await banco.integracoesAtivas());
        return json(res, 200, { ok: true, eventos: r.eventos, erros: r.erros.length });
      }

      // 3) Tela do painel.
      const token = String(cab.authorization || "").replace(/^Bearer\s+/i, "");
      const lojaId = inteiro(corpo?.lojaId);
      if (!token || !lojaId) return json(res, 401, { ok: false, erro: "Faça login novamente." });
      let contexto;
      try { contexto = await banco.contexto(token, lojaId); }
      catch (e) {
        if (e.status === 404) return json(res, 503, { ok: false, erro: "A integração iFood ainda não foi instalada neste banco (migration 345)." });
        return json(res, 401, { ok: false, erro: "Faça login novamente." });
      }
      if (!contexto?.ok) return json(res, 403, { ok: false, erro: "Sem permissão para o iFood desta loja." });
      return json(res, 200, { ok: true, ...(await acaoDaTela(corpo, { banco, ifood, env, contexto })) });
    } catch (e) {
      if (e instanceof ErroDeUso) return json(res, e.status, { ok: false, erro: e.message });
      console.error("ifood:", e?.message);
      if (e instanceof ErroIfood) return json(res, 502, { ok: false, erro: `iFood: ${e.message}` });
      return json(res, 500, { ok: false, erro: "Não foi possível concluir. Tente de novo." });
    }
  };
}

export default criarHandler();
