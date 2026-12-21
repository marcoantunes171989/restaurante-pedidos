// Verificações rápidas (console.assert) executadas ao carregar o app no
// navegador: se alguma regra básica quebrar, aparece no console.
import { isValidCommand } from "./comanda";
import { PEDIDOS_EXEMPLO, PRODUTOS_EXEMPLO, USUARIOS_INICIAIS } from "./dadosIniciais";
import { canAccess, createCartItem, itemDetails, orderTotal } from "./pedidoUtil";

export function executarAutoTestes() {
  const [admin, tablet, cozinha] = [USUARIOS_INICIAIS[0], USUARIOS_INICIAIS[1], USUARIOS_INICIAIS[2]];
  const item = createCartItem(PRODUTOS_EXEMPLO[0]);
  console.assert(item.quantity === 1, "Novo item deve iniciar com quantidade 1");
  console.assert(
    item.selectedIngredients.length === PRODUTOS_EXEMPLO[0].ingredients.length,
    "Ingredientes devem ser copiados",
  );
  const comandaValida = isValidCommand("CMD-000245");
  const comandaInvalida = isValidCommand("245");
  console.assert(comandaValida, "Comanda válida deve passar");
  console.assert(!comandaInvalida, "Comanda inválida deve falhar");
  console.assert(
    Math.abs(orderTotal(PEDIDOS_EXEMPLO[0]) - 72.3) < 0.001,
    "Total do pedido inicial deve considerar quantidade e preço",
  );
  console.assert(
    itemDetails({ removedIngredients: ["Cebola"], extraIngredients: ["Bacon"], observation: "Ao ponto" }).includes("Sem: Cebola"),
    "Detalhes devem incluir ingrediente removido",
  );
  console.assert(canAccess(admin, "admin"), "Administrador deve acessar administrativo");
  console.assert(!canAccess(cozinha, "cashier"), "Cozinha não deve acessar caixa");
  console.assert(canAccess(tablet, "tablet"), "Usuário do tablet deve acessar tablet");
}
