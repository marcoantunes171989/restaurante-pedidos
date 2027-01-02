import { useState } from "react";
import { confirmar } from "../../../../lib/confirmar.js";
import { formatarNumeroWhats } from "../../../../lib/whatsappAutomatico";
import { Botao } from "../../../../components/painel/Pagina.jsx";
import { Campo, Titulo } from "./Pecas.jsx";

const PASSOS = "No celular, abra o WhatsApp, toque em Dispositivos conectados e em Conectar dispositivo.";
const AVISO = "Use o número comercial da loja e só para quem chamou ou fez pedido. Mensagens em massa podem bloquear o número.";

export default function Conexao({ cfg, qr, ocupado, executar, api, lojaId }) {
  const [numeroTeste, setNumeroTeste] = useState("");
  const conectar = (nome) => executar(nome, () => api.conectar(lojaId));
  async function desconectar() {
    if ((await confirmar({ titulo: "Desconectar WhatsApp", mensagem: "Desconectar o WhatsApp da loja? O robô e os avisos param até conectar de novo.", confirmar: "Desconectar" })) !== null) executar("desconectar", () => api.desconectar(lojaId), "WhatsApp desconectado.");
  }

  if (!cfg || cfg.status === "desconectado") {
    return (
      <>
        <Titulo apoio={AVISO}>Conexão</Titulo>
        <ol className="wz-passos"><li>Tenha em mãos o celular com o WhatsApp da loja.</li><li>Clique em Conectar WhatsApp para gerar o QR Code.</li><li>{PASSOS}</li></ol>
        <div className="wz-botoes"><Botao disabled={!!ocupado} onClick={() => conectar("conectar")}>{ocupado === "conectar" ? "Gerando o QR Code" : "Conectar WhatsApp"}</Botao></div>
      </>
    );
  }
  if (cfg.status === "aguardando_qr") {
    return (
      <>
        <Titulo apoio={`${PASSOS} Use a câmera de dentro do WhatsApp: a câmera comum só mostra um texto. O QR Code se renova sozinho.`}>Leia o QR Code</Titulo>
        {qr ? <img src={qr} alt="QR Code para conectar o WhatsApp" className="wz-qr" /> : <p className="dp-apoio">Gerando o QR Code</p>}
        <div className="wz-botoes">
          <Botao variante="ghost" disabled={!!ocupado} onClick={() => conectar("qr")}>Novo QR Code</Botao>
          <Botao variante="ghost" disabled={!!ocupado} onClick={() => executar("reiniciar", async () => { const r = await api.reiniciar(lojaId); return r?.config ? r : api.status(lojaId); }, "Conexão reiniciada. Se aparecer um QR Code novo, leia de novo.")}>Já li, mas não conectou</Botao>
          <Botao variante="danger" disabled={!!ocupado} onClick={() => executar("desconectar", () => api.desconectar(lojaId))}>Cancelar</Botao>
        </div>
      </>
    );
  }
  return (
    <>
      <Titulo apoio={AVISO}>Conexão</Titulo>
      <div className="wz-linhas">
        <div className="dp-linha">
          <div><b>{formatarNumeroWhats(cfg.numero_conectado) || "Número da loja"}</b><p className="dp-detalhe">{cfg.conectado_em ? `Conectado desde ${new Date(cfg.conectado_em).toLocaleDateString("pt-BR")}` : "Conectado"}. Não remova o aparelho Pedido Prime no celular.</p></div>
          <Botao variante="danger" disabled={!!ocupado} onClick={desconectar}>Desconectar</Botao>
        </div>
        <div>
          <Campo id="wa-teste" nome="Enviar uma mensagem de teste" type="tel" inputMode="numeric" value={numeroTeste} mudar={(v) => setNumeroTeste(v.replace(/\D/g, "").slice(0, 13))} placeholder="DDD + número" />
          <div className="wz-botoes wz-abaixo"><Botao variante="ghost" disabled={numeroTeste.length < 10 || !!ocupado} onClick={() => executar("teste", () => api.teste(lojaId, numeroTeste), "Mensagem de teste enviada.")}>{ocupado === "teste" ? "Enviando" : "Enviar teste"}</Botao></div>
        </div>
      </div>
    </>
  );
}
