import { describe, expect, it, vi } from "vitest";
import { enviarConfirmacao } from "../../supabase/functions/email-lead/enviar.js";
import { montarEmail } from "../../supabase/functions/email-lead/mensagem.js";

const lead = { id: 7, nome: "Ana Souza", email: "ana@exemplo.com" };
const banco = (data = [lead]) => ({ rpc: vi.fn().mockResolvedValue({ data, error: null }) });
const base = { whatsapp: "(18) 99999-0001", chave: "chave-de-teste", remetente: "Pedido Prime <a@b.com>" };

describe("e-mail de confirmação do formulário", () => {
  it("envia para o e-mail gravado no banco", async () => {
    const db = banco();
    const buscar = vi.fn().mockResolvedValue({ ok: true });
    expect(await enviarConfirmacao({ ...base, db, buscar })).toBe("enviado");
    expect(db.rpc).toHaveBeenCalledWith("email_lead_reservar", { p_whatsapp: "18999990001" });
    expect(JSON.parse(buscar.mock.calls[0][1].body)).toMatchObject({ to: ["ana@exemplo.com"], from: base.remetente });
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });
  it("sem configuração ou sem contato a enviar, não chama o serviço", async () => {
    const buscar = vi.fn();
    expect(await enviarConfirmacao({ ...base, chave: "", db: banco(), buscar })).toBe("nao_configurado");
    expect(await enviarConfirmacao({ ...base, db: banco([]), buscar })).toBe("nada_a_enviar");
    expect(await enviarConfirmacao({ ...base, whatsapp: "123", db: banco(), buscar })).toBe("numero_invalido");
    expect(buscar).not.toHaveBeenCalled();
  });
  it("falha no envio desfaz a reserva", async () => {
    for (const buscar of [vi.fn().mockResolvedValue({ ok: false }), vi.fn().mockRejectedValue(new Error("rede"))]) {
      const db = banco();
      expect(await enviarConfirmacao({ ...base, db, buscar })).toBe("falha_envio");
      expect(db.rpc).toHaveBeenLastCalledWith("email_lead_devolver", { p_id: 7 });
    }
  });
  it("nome com link ou código não entra no e-mail", () => {
    const m = montarEmail("<a href=http://golpe.com>clique</a>");
    expect(m.text + m.html).not.toMatch(/golpe|<a href=http:/);
  });
});
