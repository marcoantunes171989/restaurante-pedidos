// ════════════════════════════════════════════════════════════════════════
//  QZ Tray — impressão de verdade "sem diálogo", escolhendo a impressora
//  pelo NOME exato do sistema operacional (o mesmo texto que vai no campo
//  "Destino do driver" de Setor Impressoras).
//
//  Por que isso existe: nenhum site/app web consegue mandar o navegador
//  escolher uma impressora específica e imprimir sem abrir o diálogo do
//  sistema — é um bloqueio de segurança do próprio navegador, não uma
//  limitação deste projeto. O QZ Tray é um programinha gratuito que roda
//  na máquina do caixa (ws://localhost:8181) e fala com o Windows/CUPS
//  diretamente — só com ele instalado e aberto é que a impressão sai
//  sozinha na impressora certa, sem perguntar nada.
//
//  Sem o QZ Tray rodando nesta máquina, toda função aqui falha "limpo"
//  (ok:false, motivo "QZ_INDISPONIVEL") — quem chama decide o que fazer
//  (normalmente: cair para o jeito antigo de abrir a janela/imprimir, e
//  avisar o operador com uma mensagem amigável, nunca travar a venda).
// ════════════════════════════════════════════════════════════════════════
import qz from "qz-tray";

let conexaoEmAndamento = null;

function conectadoAgora() {
  try { return qz.websocket.isActive(); } catch { return false; }
}

/** Garante a conexão com o QZ Tray local, sem abrir mais de uma tentativa ao mesmo tempo. */
async function garantirConexao() {
  if (conectadoAgora()) return true;
  if (!conexaoEmAndamento) {
    conexaoEmAndamento = qz.websocket.connect({ retries: 0 })
      .catch(() => false)
      .finally(() => { conexaoEmAndamento = null; });
  }
  try { await conexaoEmAndamento; } catch { /* segue para o check abaixo */ }
  return conectadoAgora();
}

/** true se o QZ Tray está instalado, aberto e alcançável nesta máquina agora. */
export async function qzDisponivel() {
  if (typeof window === "undefined") return false;
  return garantirConexao();
}

/** Nomes reais das impressoras que o Windows/CUPS desta máquina enxerga (via QZ Tray). */
export async function listarImpressorasDoSistema() {
  const ok = await garantirConexao();
  if (!ok) return [];
  try { return await qz.printers.find(); } catch { return []; }
}

/**
 * Imprime um HTML (cupom térmico ou DANFE) direto na impressora `nomeImpressora`
 * (nome exatamente igual ao que o Windows/CUPS usa — o campo "Destino do driver").
 * Sem diálogo nenhum: se o QZ Tray estiver rodando e a impressora existir, sai sozinha.
 * @param {string} nomeImpressora
 * @param {string} html
 * @param {{ larguraMm?: number }} [opcoes] larguraMm: só pra térmicas (ex.: 80) — A4/NF-e usa o padrão da impressora.
 * @returns {Promise<{ok: boolean, erro?: string}>}
 */
export async function imprimirViaQz(nomeImpressora, html, opcoes = {}) {
  const nome = String(nomeImpressora || "").trim();
  if (!nome) return { ok: false, erro: "QZ_SEM_IMPRESSORA" };
  const ok = await garantirConexao();
  if (!ok) return { ok: false, erro: "QZ_INDISPONIVEL" };
  try {
    const config = qz.configs.create(nome, opcoes.larguraMm
      ? { units: "mm", size: { width: opcoes.larguraMm } }
      : undefined);
    await qz.print(config, [{ type: "pixel", format: "html", flavor: "plain", data: html }]);
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: e?.message || "Não foi possível enviar para a impressora pelo QZ Tray." };
  }
}
