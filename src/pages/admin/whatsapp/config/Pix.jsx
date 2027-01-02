import { useEffect, useState } from "react";
import { TIPOS_CHAVE_PIX, gerarPixCopiaECola, textoPix } from "../../../../../supabase/functions/whatsapp-evolution/pix.js";
import { reais } from "../../../../components/painel/valores.js";
import { Botao } from "../../../../components/painel/Pagina.jsx";
import { Campo, ComoRecebe, Titulo } from "./Pecas.jsx";
import { asaasLigado, pixValido } from "./validacao.js";

const TIPO = { cpf: "CPF", cnpj: "CNPJ", telefone: "Telefone", email: "E-mail", aleatoria: "Chave aleatória" };
const COBRANCA = { pendente: "Aguardando", pago: "Pago", expirado: "Expirado", cancelado: "Cancelado", divergente: "Valor diferente" };
const VALOR_DE_EXEMPLO = 64.8;

export default function Pix({ r, set, cfg, mesclar, loja, ocupado, executar, api, lojaId }) {
  const ativo = asaasLigado(cfg);
  const [ambienteEscolhido, setAmbiente] = useState("");
  const [chave, setChave] = useState("");
  const [cobrancas, setCobrancas] = useState([]);
  const ambiente = ambienteEscolhido || cfg?.asaas_ambiente || "sandbox";
  useEffect(() => {
    let vivo = true;
    Promise.resolve(api.cobrancas?.(lojaId)).then((x) => { if (vivo && Array.isArray(x?.cobrancas)) setCobrancas(x.cobrancas); }).catch(() => {});
    return () => { vivo = false; };
  }, [api, lojaId]);
  const ativar = () => executar("asaas", async () => {
    const x = await api.pixAsaasAtivar(lojaId, { ambiente, apiKey: chave.trim() });
    setChave("");
    if (x?.config) mesclar(x.config);
    return x;
  }, "Pix integrado ativado.");
  const temChave = String(r.pix_chave || "").trim();

  return (
    <>
      <Titulo apoio="O cliente recebe o código para copiar e colar, com o valor certo do pedido.">Pix</Titulo>
      <div className="wz-linhas">
        <section aria-label="Chave da loja" className="wz-campos">
          <div><b>Chave da loja</b><p className="dp-detalhe">{ativo ? "Reserva, para quando a confirmação automática falhar." : "O cliente manda o comprovante na conversa e a equipe confere."}</p></div>
          <div className="wz-dois">
            <Campo id="wa-pix-tipo" nome="Tipo da chave" value={r.pix_tipo || ""} mudar={(v) => set("pix_tipo", v)} opcoes={[["", "Selecione"], ...TIPOS_CHAVE_PIX.map((t) => [t, TIPO[t]])]} />
            <Campo id="wa-pix-chave" nome="Chave Pix" value={r.pix_chave || ""} maxLength={77} mudar={(v) => set("pix_chave", v)} placeholder="Vazio não envia Pix" erro={temChave && !pixValido(r) ? "A chave não confere com o tipo escolhido." : ""} />
            <Campo id="wa-pix-nome" nome="Nome de quem recebe" value={r.pix_nome || ""} maxLength={60} mudar={(v) => set("pix_nome", v)} placeholder={loja || "Como está no banco"} />
            <Campo id="wa-pix-cidade" nome="Cidade" value={r.pix_cidade || ""} maxLength={40} mudar={(v) => set("pix_cidade", v)} placeholder="Ex.: Presidente Prudente" />
          </div>
          {temChave && pixValido(r) && <ComoRecebe texto={`${textoPix({ nome: "Maria", valor: VALOR_DE_EXEMPLO, pedido: "PED-1048" })}\n\n${gerarPixCopiaECola({ chave: r.pix_chave, tipo: r.pix_tipo, nome: r.pix_nome || loja, cidade: r.pix_cidade, valor: VALOR_DE_EXEMPLO, txid: "PPPED1048" })}`} />}
        </section>
        <section aria-label="Confirmação automática" className="wz-campos">
          <div><b>Confirmação automática</b><p className="dp-detalhe">{ativo ? `Ligada pelo Asaas, ${cfg.asaas_ambiente === "producao" ? "em produção" : "em teste"}. Recebe na chave ${cfg.asaas_chave_pix}` : "Com uma conta Asaas da loja, cada pedido tem um QR Code próprio e o pagamento é confirmado sozinho, com comprovante."}</p></div>
          <div className="wz-dois">
            <Campo id="wa-asaas-ambiente" nome="Ambiente" value={ambiente} mudar={setAmbiente} opcoes={[["sandbox", "Teste"], ["producao", "Produção"]]} />
            <Campo id="wa-asaas-chave" nome="Chave de API do Asaas" type="password" autoComplete="off" value={chave} mudar={setChave} placeholder={ativo ? "Vazio mantém a atual" : "Asaas, Integrações, Chave de API"} apoio="Fica no cofre do servidor e nunca volta para a tela." />
          </div>
          <div className="wz-botoes">
            <Botao variante="ghost" disabled={!!ocupado || (!ativo && !chave.trim())} onClick={ativar}>{ocupado === "asaas" ? "Conferindo" : ativo ? "Atualizar" : "Ativar Pix integrado"}</Botao>
            {ativo && <Botao variante="danger" disabled={!!ocupado} onClick={() => executar("asaas-off", () => api.pixAsaasDesativar(lojaId), "Pix integrado desligado.")}>Desligar</Botao>}
          </div>
        </section>
        {cobrancas.length > 0 && (
          <section aria-label="Últimas cobranças">
            <b>Últimas cobranças</b>
            <ul className="wz-pares">{cobrancas.slice(0, 8).map((c) => (
              <li key={c.id} className="wz-cobranca">
                <span>{c.pedido_id}<span className={`dp-detalhe${c.status === "divergente" ? " dp-ruim" : ""}`}>{COBRANCA[c.status] || c.status}{c.comprovante_url && <>{". "}<a href={c.comprovante_url} target="_blank" rel="noreferrer">Comprovante</a></>}</span></span><b>{reais(Number(c.valor))}</b>
              </li>
            ))}</ul>
          </section>
        )}
      </div>
    </>
  );
}
