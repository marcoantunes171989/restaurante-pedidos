// Descrição que só repete o nome ("Marmitex" / "Marmitex.") não informa nada.
const essencia = (texto) => String(texto || "").trim().toLowerCase().replace(/[.\s]+$/, "");

/** Descrição a mostrar ao cliente, ou "" quando ela apenas repete o nome. */
export const descricaoDoProduto = (produto) =>
  essencia(produto?.description) === essencia(produto?.name) ? "" : produto?.description || "";

/** Só vale oferecer "retirar" quando sobra algo no produto (a lata de refrigerante tem um só "ingrediente"). */
export const ingredientesRetiraveis = (produto) => {
  const lista = produto?.ingredients || [];
  return lista.length > 1 ? lista : [];
};
