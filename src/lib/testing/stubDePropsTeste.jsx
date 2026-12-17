// Telas "burras" para teste: renderizam só a descrição (JSON) das props recebidas, executando as funções puras.
import { isValidElement } from "react";

export const AMOSTRAS = { orders: [], textos: ["Bar", "Cozinha", "Sobremesa", "Outro"] };

const PURAS = {
  origemDe: (f) => AMOSTRAS.orders.map((o) => f(o)),
  haTxt: (f) => AMOSTRAS.orders.map((o) => f(o)),
  telMascarado: (f) => ["(11) 98888-7777", "123", "", null].map((t) => f(t)),
  setoresPresentes: (f) => AMOSTRAS.orders.map((o) => f(o)),
  setoresPresentesSetor: (f) => AMOSTRAS.orders.map((o) => f(o)),
  itensDoSetor: (f) => AMOSTRAS.orders.map((o) => AMOSTRAS.textos.map((t) => f(o, t))),
  metaSetor: (f) => AMOSTRAS.textos.map((t) => f(t)),
  totalCom: (f) => AMOSTRAS.orders.map((o) => f(o)),
  taxaDe: (f) => AMOSTRAS.orders.map((o) => f(o)),
  subtotalDe: (f) => AMOSTRAS.orders.map((o) => f(o)),
  setorPronto: (f) => AMOSTRAS.orders.map((o) => AMOSTRAS.textos.map((t) => f(o, t))),
  bloqueadoPorPagamento: (f) => AMOSTRAS.orders.map((o) => f(o)),
  qtdSetorAtivos: (f) => AMOSTRAS.textos.map((t) => f(t)),
  acaoPrincipal: (f) => AMOSTRAS.orders.map((o) => { const a = f(o); return a && { ...a, fn: typeof a.fn }; }),
};

function descrever(v, chave, prof = 0) {
  if (chave === "supabase") return v ? "supabase" : v;
  if (prof > 8) return "fundo";
  if (typeof v === "function") return PURAS[chave] ? { puro: PURAS[chave](v) } : "fn";
  if (isValidElement(v)) return { elemento: typeof v.type === "string" ? v.type : (v.type.displayName || v.type.name || "comp"), props: descrever(v.props, undefined, prof + 1) };
  if (Array.isArray(v)) return v.map((x) => descrever(x, undefined, prof + 1));
  if (v && typeof v === "object") {
    if (v.$$typeof) return v.displayName || "componente";
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, descrever(x, k, prof + 1)]));
  }
  return v === undefined ? "__undefined" : v;
}
const descreverTudo = (props) => descrever(props);

export function criarStub(nome) {
  return function Stub(props) {
    return <div data-stub={nome} ref={(n) => { if (n) n.__props = props; }}>{JSON.stringify(descreverTudo(props))}</div>;
  };
}
