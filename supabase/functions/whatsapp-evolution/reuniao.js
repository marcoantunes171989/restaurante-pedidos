// Reunião no Google Meet pela agenda de quem apresenta (script em scripts/google-reuniao/Codigo.gs).
// Sem endereço ou chave configurados, devolve null e o funil segue avisando que falta mandar o link.
const LINK = /^https:\/\/meet\.google\.com\/[a-z0-9-]+$/i;

export function criarReunioes({ url, chave, buscar = fetch }) {
  const ligado = /^https:\/\/script\.google\.com\/.+\/exec$/.test(url || "") && Boolean(chave);
  const pedir = async (corpo) => {
    const r = await buscar(url, {
      method: "POST", headers: { "Content-Type": "application/json" }, redirect: "follow",
      body: JSON.stringify({ chave, ...corpo }), signal: AbortSignal.timeout(20_000),
    });
    const j = await r.json();
    if (!j?.ok) throw new Error(`Agenda do Google: ${j?.erro || r.status}`);
    return j;
  };
  return {
    ligado,
    /** { link, evento, inicio } ou null. */
    async criar({ inicio, minutos, titulo, descricao }) {
      if (!ligado) return null;
      const j = await pedir({ acao: "criar", inicio, minutos, titulo, descricao });
      if (!LINK.test(j.link || "")) throw new Error("Agenda do Google: link inválido");
      return { link: j.link, evento: String(j.evento || ""), inicio };
    },
    async cancelar(evento) {
      if (ligado && evento) await pedir({ acao: "cancelar", evento });
    },
  };
}
