import { CheckCircle2, Info, LoaderCircle, XCircle } from "lucide-react";
import React, { useState } from "react";
import { PP_INP, PP_LBL } from "../../../../lib/classesCampoAdmin.js";
import { mascaraNcm, mascaraCest, validarNcmNacional } from "../../../../lib/fiscal/ncm.js";
import { soDigitos } from "../../../../lib/soDigitosTexto.js";

const VERDE = "#15803D";
const LARANJA = "#8A5200";
const COR_DO_ESTADO = { valido: VERDE, formato: VERDE, invalido: "#DC2626", incompleto: LARANJA, validando: "#012E46", erro: LARANJA };
const ICONE_DO_ESTADO = { valido: CheckCircle2, formato: CheckCircle2, invalido: XCircle, validando: LoaderCircle, erro: Info };

// Campo de NCM/CEST com máscara automática e validação na base nacional.
// A validação roda no evento (não em efeito) para não disparar regras de
// pureza do compilador; um token de sequência descarta respostas obsoletas.
export default function CampoFiscalValidado({ tipo, valor, onChange, label, obrigatorio = false }) {
  const [status, setStatus] = useState(null); // { estado, msg }
  const seqRef = React.useRef(0);
  const mascara = tipo === "ncm" ? mascaraNcm : mascaraCest;
  const tam = tipo === "ncm" ? 8 : 7;
  const ph = tipo === "ncm" ? "0000.00.00" : "00.000.00";

  async function handle(v) {
    const m = mascara(v);
    onChange(m);
    const dig = soDigitos(m);
    if (dig.length === 0) { setStatus(null); return; }
    if (dig.length < tam) { setStatus({ estado: "incompleto", msg: `Faltam ${tam - dig.length} dígito(s).` }); return; }
    if (tipo === "cest") { setStatus({ estado: "formato", msg: "Formato de CEST válido (7 dígitos)." }); return; }
    const meu = ++seqRef.current;
    setStatus({ estado: "validando", msg: "Consultando base nacional…" });
    const r = await validarNcmNacional(dig);
    if (meu === seqRef.current) setStatus(r);
  }

  const cor = COR_DO_ESTADO[status?.estado] || "";
  const Icone = ICONE_DO_ESTADO[status?.estado];
  const borda = status?.estado === "invalido" ? "border-[var(--pp-danger)]" : status?.estado === "valido" || status?.estado === "formato" ? "border-[var(--pp-success)]" : "border-[var(--pp-border)]";

  return (
    <div>
      <label className={PP_LBL}>{label}{obrigatorio ? " *" : ""}</label>
      <input aria-label={label} aria-required={obrigatorio} aria-invalid={status?.estado === "invalido"} value={valor || ""} onChange={(e) => handle(e.target.value)} placeholder={ph} inputMode="numeric"
        className={`${PP_INP.replace("border-[var(--pp-border)]", borda)}`} />
      {status && <p className="mt-1 flex items-center gap-1 text-xs font-semibold" style={{ color: cor }}>{Icone && <Icone size={14} className="shrink-0" aria-hidden="true" />} {status.msg}</p>}
    </div>
  );
}
