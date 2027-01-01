import "../dashboard/dashboardPainel.css";
import "../resultados/resultados.css";
import "./whatsapp.css";

const TIPOS = { ghost: "", principal: " rs-principal", danger: " wz-perigo" };

/** Botão das telas do WhatsApp: escuro é a ação principal; `ghost` é a secundária. */
export function Botao({ variante = "principal", className = "", ...props }) {
  return <button type="button" className={`rs-bt${TIPOS[variante]} ${className}`.trim()} {...props} />;
}

/** Retorno de uma ação: { tipo: "ok" | "erro", texto }. */
export function Aviso({ aviso }) {
  if (!aviso) return null;
  const erro = aviso.tipo === "erro";
  return <p role={erro ? "alert" : "status"} className={`wz-aviso${erro ? " dp-ruim" : " dp-bom"}`}>{aviso.texto}</p>;
}

/**
 * Moldura das telas do WhatsApp: título, troca de tela (sem o menu lateral à vista) e ações.
 * `telas`: [[id, nome]] do menu. `aberto`: em tablet e celular, só o detalhe aparece. `cheia`: ocupa a altura da janela, com rolagem só dentro dos quadros.
 */
export default function Pagina({ titulo, apoio, tela, telas = [], irPara, acoes, cheia = false, aberto = false, className = "", testid, children }) {
  return (
    <div className={`-m-4 sm:-m-5 lg:-m-6 wz ${cheia ? "wz-cheia" : ""} ${className}`.trim()} data-testid={testid}>
      <div className="dp rs">
        <div className={`dp-pagina${aberto ? " rs-aberto" : ""}`}>
          <header className="dp-cabeca">
            <div><h1>{titulo}</h1><p className="dp-apoio">{apoio}</p></div>
            <div className="rs-controles">
              {telas.length > 1 && (
                <select className="rs-filtro rs-trocar pp-controle-livre" aria-label="Trocar de tela" value={tela} onChange={(e) => irPara(e.target.value)}>
                  {telas.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
                </select>
              )}
              {acoes}
            </div>
          </header>
          {children}
        </div>
      </div>
    </div>
  );
}
