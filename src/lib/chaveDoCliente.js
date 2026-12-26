import { normalizarTelefone } from "./captacaoFria.js";

const soDigitos = (valor) => String(valor ?? "").replace(/\D/g, "");

/** Uma forma só para o mesmo telefone: sem o 55 e, em celular, com o nono dígito. null se não for telefone válido. */
const telefoneUnico = (valor) => normalizarTelefone("", valor)?.telefone ?? null;

/** O mesmo telefone, com ou sem o 9 do celular (regra da migration 384). Fixo e DDD diferente nunca se misturam. */
export function mesmoTelefone(a, b) {
  const [da, db] = [soDigitos(a), soDigitos(b)];
  return da !== "" && (da === db || (telefoneUnico(da) !== null && telefoneUnico(da) === telefoneUnico(db)));
}

/**
 * Quem é o cliente do pedido, para somar as compras da mesma pessoa. Vale o telefone (sem o 55 e com o nono dígito);
 * sem telefone válido, o nome. Dois clientes com o mesmo nome e telefones diferentes são pessoas diferentes.
 */
export function chaveDoCliente(pedido) {
  const telefone = telefoneUnico(pedido?.clienteTelefone);
  if (telefone) return `tel:${telefone}`;
  const nome = String(pedido?.customer ?? "").trim();
  if (nome) return `nome:${nome}`;
  const digitos = soDigitos(pedido?.clienteTelefone);
  return digitos ? `tel:${digitos}` : null;
}

/** Nome para mostrar: o do pedido mais recente que tem nome de verdade; sem nenhum, o telefone. */
export function nomeDoCliente(pedidos) {
  const comNome = pedidos.filter((o) => String(o.customer ?? "").trim());
  const deVerdade = comNome.filter((o) => o.customer.trim() !== "Cliente");
  const maisNovo = (lista) => lista.reduce((m, o) => (!m || (o.createdAtISO || "") > (m.createdAtISO || "") ? o : m), null);
  return maisNovo(deVerdade)?.customer.trim() || pedidos.find((o) => o.clienteTelefone)?.clienteTelefone || maisNovo(comNome)?.customer.trim() || "";
}
