// Cliente HTTP da Merchant API do iFood. Sem estado próprio: o token é guardado por quem chama (tokenStore).
// Os caminhos seguem os módulos Authentication, Events e Order da Merchant API — conferir na homologação do iFood.

const BASE = "https://merchant-api.ifood.com.br";

export class ErroIfood extends Error {
  constructor(mensagem, status = 0, corpo = null) {
    super(mensagem);
    this.name = "ErroIfood";
    this.status = status;
    this.corpo = corpo;
  }
}

export function credenciaisIfood(env = process.env) {
  const clientId = String(env.IFOOD_CLIENT_ID || "").trim();
  const clientSecret = String(env.IFOOD_CLIENT_SECRET || "").trim();
  return clientId && clientSecret ? { clientId, clientSecret, base: String(env.IFOOD_API_URL || BASE).replace(/\/+$/, "") } : null;
}

export function criarClienteIfood({ credenciais, tokenStore, fetchFn = (...a) => globalThis.fetch(...a), agora = () => Date.now() }) {
  if (!credenciais) return null;
  const { base, clientId, clientSecret } = credenciais;

  async function ler(resp) {
    const texto = await resp.text().catch(() => "");
    if (!texto) return null;
    try { return JSON.parse(texto); } catch { return texto; }
  }

  async function novoToken() {
    const resp = await fetchFn(`${base}/authentication/v1.0/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grantType: "client_credentials", clientId, clientSecret }).toString(),
    });
    const corpo = await ler(resp);
    const token = corpo?.accessToken;
    if (!resp.ok || !token) throw new ErroIfood(`Não foi possível autenticar no iFood (HTTP ${resp.status}).`, resp.status, corpo);
    // Renova 2 minutos antes de vencer.
    await tokenStore?.gravar?.(token, new Date(agora() + Math.max(60, Number(corpo.expiresIn || 3600) - 120) * 1000).toISOString());
    return token;
  }

  async function token(forcar = false) {
    if (!forcar) {
      const salvo = await tokenStore?.ler?.();
      if (salvo?.token && new Date(salvo.expiraEm).getTime() > agora()) return salvo.token;
    }
    return novoToken();
  }

  async function chamar(caminho, { method = "GET", body, headers = {} } = {}, jaRenovou = false) {
    const resp = await fetchFn(`${base}${caminho}`, {
      method,
      headers: { authorization: `Bearer ${await token(jaRenovou)}`, ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (resp.status === 401 && !jaRenovou) return chamar(caminho, { method, body, headers }, true);
    if (resp.status === 204) return null;
    const corpo = await ler(resp);
    if (!resp.ok) throw new ErroIfood(corpo?.error?.message || corpo?.message || `iFood respondeu HTTP ${resp.status}.`, resp.status, corpo);
    return corpo;
  }

  const pedido = (id, sufixo = "") => `/order/v1.0/orders/${encodeURIComponent(id)}${sufixo}`;
  const acao = (id, nome, body) => chamar(pedido(id, `/${nome}`), { method: "POST", ...(body ? { body } : {}) });

  return {
    token,
    /** Lojas que autorizaram o aplicativo (todas as contas: nunca devolver esta lista à tela). */
    async lojas() {
      const todas = [];
      for (let page = 1; page <= 20; page += 1) {
        const lista = await chamar(`/merchant/v1.0/merchants?page=${page}&size=100`);
        if (!Array.isArray(lista)) break;
        todas.push(...lista);
        if (lista.length < 100) break;
      }
      return todas;
    },
    async eventos(merchantIds = []) {
      const lista = await chamar("/events/v1.0/events:polling", { headers: { "x-polling-merchants": merchantIds.join(",") } });
      return Array.isArray(lista) ? lista : [];
    },
    confirmarEventos: (ids = []) => (ids.length ? chamar("/events/v1.0/events/acknowledgment", { method: "POST", body: ids.map((id) => ({ id })) }) : null),
    detalhes: (id) => chamar(pedido(id)),
    confirmar: (id) => acao(id, "confirm"),
    iniciarPreparo: (id) => acao(id, "startPreparation"),
    prontoParaRetirada: (id) => acao(id, "readyToPickup"),
    despachar: (id) => acao(id, "dispatch"),
    async motivosCancelamento(id) {
      const lista = await chamar(pedido(id, "/cancellationReasons"));
      return (Array.isArray(lista) ? lista : []).map((m) => ({ codigo: String(m.cancelCodeId ?? m.code ?? ""), descricao: String(m.description ?? m.reason ?? "") })).filter((m) => m.codigo);
    },
    cancelar: (id, codigo, descricao) => acao(id, "requestCancellation", { reason: descricao || "Cancelado pela loja", cancellationCode: String(codigo) }),
  };
}
