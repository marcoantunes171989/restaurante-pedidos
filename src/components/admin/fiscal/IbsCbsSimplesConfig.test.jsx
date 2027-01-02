// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import IbsCbsSimplesConfig, { IbsCbsOutroRegime } from "./IbsCbsSimplesConfig";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// Códigos e alíquotas de TESTE (formato), não regra fiscal.
const CFG = { ativo: true, inicio: "2027-03-01", cst: "000", cClassTrib: "000001", cAtivSN: "01", pIBSSN: "0.1", pCBSSN: "0.9" };
let raiz;
async function mostrar(el) { const c = document.createElement("div"); document.body.append(c); raiz = createRoot(c); await act(async () => raiz.render(el)); }
afterEach(async () => { await act(async () => raiz.unmount()); document.body.innerHTML = ""; });
const salvar = () => act(async () => { document.querySelector("button[type=submit]").click(); });

describe("IBS/CBS do Simples na tela Emissão", () => {
  it("avisa que a alíquota não é do mês e grava o mês informado", async () => {
    const rpc = vi.fn(async () => ({ data: { ok: true }, error: null }));
    await mostrar(<IbsCbsSimplesConfig supabase={{ rpc }} lojaId={37} config={CFG} />);
    expect(document.querySelector("[role=alert]").textContent).toMatch(/não são deste mês/);
    await act(async () => {
      const mes = document.getElementById("ibscbs-mes");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(mes, "2099-01");
      mes.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(document.querySelector("[role=alert]")).toBeNull();
    await salvar();
    expect(rpc).toHaveBeenCalledWith("app_fiscal_salvar_ibscbs_sn", { p_loja_id: 37, p_config: expect.objectContaining({ mesAliquota: "2099-01", cClassTrib: "000001" }) });
  });
  it("não deixa ligar com CST e cClassTrib que não combinam", async () => {
    const rpc = vi.fn();
    await mostrar(<IbsCbsSimplesConfig supabase={{ rpc }} lojaId={37} config={{ ...CFG, cst: "200" }} />);
    await salvar();
    expect(document.querySelector("[role=status]").textContent).toMatch(/comece com os 3 números do CST/);
    expect(rpc).not.toHaveBeenCalled();
  });
  it.each([["2", "excesso de sublimite", ["ibscbs-inicio", "ibscbs-ativ", "ibscbs-pcbs"], ["ibscbs-pibs"]], ["3", "regime normal", [], ["ibscbs-inicio", "ibscbs-ativ", "ibscbs-pibs", "ibscbs-pcbs", "ibscbs-mes"]]])(
    "CRT %s (%s): só os campos do regime, com as alíquotas oficiais à vista", async (crt, titulo, tem, naoTem) => {
      const rpc = vi.fn(async () => ({ data: { ok: true }, error: null }));
      await mostrar(<IbsCbsSimplesConfig crt={crt} supabase={{ rpc }} lojaId={37} config={{ ativo: true, cst: "200", cClassTrib: "200047", ...(crt === "2" ? { cAtivSN: "01", pCBSSN: "0.9" } : {}) }} />);
      expect(document.querySelector("h2").textContent).toContain(titulo);
      for (const id of tem) expect(document.getElementById(id), id).not.toBeNull();
      for (const id of naoTem) expect(document.getElementById(id), id).toBeNull();
      expect(document.querySelector("[data-testid=ibscbs-oficiais]").textContent).toContain("IBS estadual 0,05%");
      await salvar();
      expect(rpc).toHaveBeenCalledWith("app_fiscal_salvar_ibscbs_sn", expect.objectContaining({ p_config: expect.objectContaining({ cClassTrib: "200047", ativo: true }) }));
    });
  it("MEI vê que não há nada a preencher; regime normal não vê a explicação", async () => {
    await mostrar(<><IbsCbsOutroRegime crt="4" /><IbsCbsOutroRegime crt="3" /></>);
    expect(document.querySelectorAll("section")).toHaveLength(1);
    expect(document.body.textContent).toMatch(/MEI não informa IBS e CBS/);
  });
});
