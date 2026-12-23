// ════════════════════════════════════════════════════════════
//  Controle financeiro do caixa por loja (migration 360) — regras puras, sem tela e sem banco.
//
//   politica = null            → a loja ainda não definiu: comportamento de antes (nada é exigido).
//   politica.controla === true → SIM: abrir/fechar caixa exige PDV + operador (código, nome) + senha.
//   politica.controla === false→ NÃO: sem abertura/fechamento; precisa de ≥ 1 PDV ativo, que vira o padrão da venda.
//
//  O banco repete estas regras por trigger; aqui ficam para a tela avisar antes de gravar.
// ════════════════════════════════════════════════════════════

export const controlaFinanceiroCaixa = (politica) => politica?.controla === true;
export const semControleDeCaixa = (politica) => politica?.controla === false;
export const politicaDefinida = (politica) => politica != null && typeof politica.controla === "boolean";

/** Venda e recebimento só com caixa aberto quando a loja controla o financeiro. */
export function vendaExigeCaixaAberto(politica, caixaAberto) {
  return controlaFinanceiroCaixa(politica) && !caixaAberto;
}

export const MENSAGEM_CAIXA_FECHADO = "Caixa fechado: abra o caixa (PDV, operador e senha) para vender e receber.";

/** PDVs ativos da loja (ordem de código). */
export function pdvsAtivos(pdvs = [], lojaId = null) {
  return (pdvs || [])
    .filter((p) => p && p.ativo !== false && (lojaId == null || p.lojaId == null || String(p.lojaId) === String(lojaId)))
    .sort((a, b) => String(a.codigo).localeCompare(String(b.codigo), "pt-BR", { numeric: true }));
}

/** PDV padrão da venda: o marcado como padrão; sem marca, o primeiro ativo; sem nenhum, null. */
export function pdvPadraoDaLoja(pdvs = [], lojaId = null) {
  const ativos = pdvsAtivos(pdvs, lojaId);
  return ativos.find((p) => p.padrao) || ativos[0] || null;
}

/** PDVs que ainda não têm caixa aberto (um PDV abre um caixa por vez). */
export function pdvsLivres(pdvs = [], caixas = [], lojaId = null) {
  const ocupados = new Set((caixas || []).filter((c) => c.status === "aberto" && c.pdvId != null).map((c) => String(c.pdvId)));
  return pdvsAtivos(pdvs, lojaId).filter((p) => !ocupados.has(String(p.id)));
}

const norm = (v) => String(v ?? "").trim();
const normCodigo = (v) => norm(v).toUpperCase();

/** Operador ativo pelo código digitado (sem diferenciar maiúscula/minúscula). */
export function operadorPorCodigo(operadores = [], codigo) {
  const c = normCodigo(codigo);
  if (!c) return null;
  return (operadores || []).find((o) => o && o.ativo !== false && normCodigo(o.codigo) === c) || null;
}

export const SENHA_MIN = 4;
export const SENHA_MAX = 40;

/** Cadastro de operador: código, nome e senha obrigatórios (senha só é opcional ao EDITAR, para manter a atual). */
export function validarOperador({ codigo, nome, senha }, { novo = true } = {}) {
  const erros = {};
  if (!norm(codigo)) erros.codigo = "Informe o código.";
  if (!norm(nome)) erros.nome = "Informe o nome.";
  const s = String(senha ?? "");
  if (novo || s !== "") {
    if (!s) erros.senha = "Informe a senha.";
    else if (s.length < SENHA_MIN || s.length > SENHA_MAX) erros.senha = `A senha deve ter de ${SENHA_MIN} a ${SENHA_MAX} caracteres.`;
  }
  return { ok: Object.keys(erros).length === 0, erros };
}

export const NUMERO_PDV_MAX = 9999;

/** Próximo número livre da empresa (depois do maior já usado). */
export function proximoNumeroPdv(pdvs = [], lojaId = null) {
  const daLoja = (pdvs || []).filter((p) => p && (lojaId == null || p.lojaId == null || String(p.lojaId) === String(lojaId)));
  return daLoja.reduce((maior, p) => Math.max(maior, Number(p.numero) || 0), 0) + 1;
}

/** Cadastro de PDV: número (1 a 9999, sem repetir na empresa), código e nome. */
export function validarPdv({ numero, codigo, nome }, { pdvs = [], id = null } = {}) {
  const erros = {};
  const n = Number(norm(numero));
  if (!norm(numero)) erros.numero = "Informe o número.";
  else if (!Number.isInteger(n) || n < 1 || n > NUMERO_PDV_MAX) erros.numero = `Use um número de 1 a ${NUMERO_PDV_MAX}.`;
  else if ((pdvs || []).some((p) => String(p.id) !== String(id) && Number(p.numero) === n)) erros.numero = "Já existe um PDV com este número.";
  if (!norm(codigo)) erros.codigo = "Informe o código.";
  if (!norm(nome)) erros.nome = "Informe o nome.";
  return { ok: Object.keys(erros).length === 0, erros };
}

/** Abertura (controle SIM): PDV livre + operador identificado pelo código + senha. */
export function validarAberturaCaixa({ pdvId, operador, senha }) {
  if (pdvId == null || pdvId === "") return { ok: false, motivo: "Escolha o PDV." };
  if (!operador) return { ok: false, motivo: "Código do operador não encontrado." };
  if (!String(senha ?? "")) return { ok: false, motivo: "Informe a senha do operador." };
  return { ok: true };
}

/** Fechamento (controle SIM): operador identificado pelo código + senha. */
export function validarFechamentoCaixa({ operador, senha }) {
  if (!operador) return { ok: false, motivo: "Código do operador não encontrado." };
  if (!String(senha ?? "")) return { ok: false, motivo: "Informe a senha do operador." };
  return { ok: true };
}

/** Trocar a política: "Não" exige PDV ativo e nenhum caixa aberto; "Sim" não tem pré-requisito. */
export function podeAplicarPolitica(controla, { pdvs = [], caixaAberto = null, lojaId = null } = {}) {
  if (controla) return { ok: true };
  if (!pdvsAtivos(pdvs, lojaId).length) return { ok: false, motivo: "Cadastre ao menos 1 PDV (menu Financeiro › Cadastro de PDV) antes de desligar o controle do caixa." };
  if (caixaAberto) return { ok: false, motivo: "Feche o caixa aberto antes de desligar o controle do caixa." };
  return { ok: true };
}

/** Sem controle, o PDV não pode ficar sem nenhum ativo. */
export function podeInativarOuExcluirPdv(pdv, { pdvs = [], politica = null } = {}) {
  if (!semControleDeCaixa(politica) || !pdv?.ativo) return { ok: true };
  const outros = pdvsAtivos(pdvs, pdv.lojaId).filter((p) => String(p.id) !== String(pdv.id));
  return outros.length ? { ok: true } : { ok: false, motivo: "Sem controle financeiro do caixa, a loja precisa de ao menos 1 PDV ativo." };
}

/** Texto curto do estado, para cartões e avisos. */
export function descricaoDaPolitica(politica) {
  if (!politicaDefinida(politica)) return "Ainda não definido: o caixa funciona como antes (sem exigir PDV, operador e senha).";
  return politica.controla
    ? "Sim: abertura e fechamento de caixa com PDV, operador (código e nome) e senha."
    : "Não: sem abertura e fechamento de caixa; toda venda usa o PDV padrão.";
}
