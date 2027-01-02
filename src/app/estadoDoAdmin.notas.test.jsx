// @vitest-environment jsdom
// Notas de um aviso só valem em Notas emitidas e na empresa em que o aviso foi lido.
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { useDestaquesDaSecao } from "./estadoDoAdmin";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, estado;
afterEach(() => { act(() => root.unmount()); });
function Sonda({ secao, ...resto }) {
  const atual = useDestaquesDaSecao(secao, resto);
  useEffect(() => { estado = atual; });
  return null;
}
const ver = (props) => act(() => root.render(<Sonda {...props} />));
const FOCO = { ids: ["n4"] };

it("vale em Notas emitidas e some ao sair, sem passar para a Emissão", () => {
  root = createRoot(document.createElement("div"));
  ver({ secao: "painel-fiscal", lojaId: 9 });
  act(() => estado.setFiscalFoco(FOCO)); ver({ secao: "notas-fiscais", lojaId: 9 });
  expect(estado.fiscalFoco).toEqual(FOCO);
  ver({ secao: "emissao-fiscal", lojaId: 9 });
  expect(estado.fiscalFoco).toBeNull();
  act(() => estado.setFiscalFoco("emissao-csc"));
  expect(estado.fiscalFoco).toBe("emissao-csc");
});
it("vindo do caixa: abre com as notas, avisa para limpar e some ao trocar de empresa", () => {
  root = createRoot(document.createElement("div"));
  const limpar = vi.fn();
  ver({ secao: "notas-fiscais", lojaId: 9, notasDoAviso: FOCO, limparNotasDoAviso: limpar });
  expect(estado.fiscalFoco).toEqual(FOCO);
  expect(limpar).toHaveBeenCalledTimes(1);
  ver({ secao: "notas-fiscais", lojaId: 37, notasDoAviso: null, limparNotasDoAviso: limpar });
  expect(estado.fiscalFoco).toBeNull();
});
