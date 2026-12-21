// Cupons das últimas vendas fechadas neste aparelho, para o caixa recuperar, visualizar e
// reimprimir a segunda via ("Recuperar cupom", função 34 e Alt+R).
//
// Ficam no localStorage do aparelho (como a fila pp.vendasSemNota.v1): é o mesmo caixa que
// vende e que precisa da segunda via logo depois. Guardamos os dados da venda concluída (os
// mesmos que alimentam a tela "Pagamento concluído"), e o cupom é redesenhado na hora de
// visualizar/imprimir — nada de HTML pronto guardado. Módulo puro e testável.

const CHAVE = "pp.cuponsRecentes.v1";
const VALIDADE_MS = 3 * 24 * 60 * 60 * 1000; // 3 dias
const LIMITE = 40;

function armazenamento(storage) {
  try { return storage ?? globalThis.localStorage ?? null; } catch { return null; }
}

function ler(storage) {
  const s = armazenamento(storage);
  if (!s) return [];
  try {
    const lista = JSON.parse(s.getItem(CHAVE) || "[]");
    return Array.isArray(lista) ? lista : [];
  } catch { return []; }
}

function gravar(lista, storage) {
  const s = armazenamento(storage);
  if (!s) return false;
  try { s.setItem(CHAVE, JSON.stringify(lista.slice(-LIMITE))); return true; } catch { return false; }
}

/** Guarda a venda concluída. Repetir o mesmo código troca o registro antigo. Devolve se gravou. */
export function guardarCupomRecente(lojaId, dados, { storage, agora = Date.now() } = {}) {
  if (lojaId == null || !dados?.codigo) return false;
  const lista = ler(storage).filter((v) => !(v.lojaId === lojaId && v.codigo === dados.codigo));
  lista.push({ lojaId, codigo: dados.codigo, quando: agora, dados });
  return gravar(lista, storage);
}

/** Vendas guardadas da loja (dentro da validade), da mais nova para a mais antiga. */
export function listarCuponsRecentes(lojaId, { storage, agora = Date.now() } = {}) {
  if (lojaId == null) return [];
  return ler(storage)
    .filter((v) => v.lojaId === lojaId && v.dados && agora - Number(v.quando || 0) < VALIDADE_MS)
    .sort((a, b) => b.quando - a.quando);
}

/** Filtra pelo que o operador digitou: código, mesa/comanda, cliente ou valor. */
export function filtrarCuponsRecentes(lista = [], termo = "") {
  const busca = String(termo ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (!busca) return lista;
  return lista.filter((v) => {
    const d = v.dados || {};
    const texto = [v.codigo, d.mesa, (d.comandas || []).join(" "), d.cliente, d.telefone, Number(d.total || 0).toFixed(2).replace(".", ",")]
      .join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    return texto.includes(busca);
  });
}
