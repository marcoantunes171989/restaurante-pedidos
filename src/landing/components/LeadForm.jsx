import { useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { criarLead } from "../../lib/leads";
import { LEAD_FORM } from "../content";

// 11987654321 → (11) 98765-4321 (progressiva, até 11 dígitos) — mesmo
// padrão já usado em CardapioPublico.jsx, reescrito aqui localmente para
// não acoplar a landing a um arquivo de página do sistema logado.
function mascararWhatsapp(valor) {
  const n = String(valor || "").replace(/\D/g, "").slice(0, 11);
  if (n.length <= 2) return n;
  if (n.length <= 6) return `(${n.slice(0, 2)}) ${n.slice(2)}`;
  if (n.length <= 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
}

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validar(campos) {
  const erros = {};
  if (!campos.nome.trim()) erros.nome = LEAD_FORM.erros.nome;
  if (!campos.estabelecimento.trim()) erros.estabelecimento = LEAD_FORM.erros.estabelecimento;
  if (campos.whatsapp.replace(/\D/g, "").length < 10) erros.whatsapp = LEAD_FORM.erros.whatsapp;
  if (campos.email.trim() && !EMAIL_OK.test(campos.email.trim())) erros.email = LEAD_FORM.erros.email;
  return erros;
}

const VAZIO = { nome: "", estabelecimento: "", whatsapp: "", email: "", mesas: "", aceite: false };
const CONFERIDOS = { nome: true, estabelecimento: true, whatsapp: true, email: true };

// Campo com rótulo e erro, que só aparece depois que a pessoa passou por ele.
function Campo({ nome, erro, ...entrada }) {
  const { label, placeholder } = LEAD_FORM.campos[nome];
  const id = `lead-${nome}`;
  return (
    <div className="lp-campo">
      <label htmlFor={id}>{label}</label>
      <input id={id} placeholder={placeholder} aria-invalid={Boolean(erro)} aria-describedby={erro ? `${id}-erro` : undefined} {...entrada} />
      {erro && <p id={`${id}-erro`} role="alert" className="lp-erro"><AlertCircle aria-hidden="true" size={14} />{erro}</p>}
    </div>
  );
}

// Formulário de contato, aberto na própria página. Grava pela função pública do
// banco (src/lib/leads.js e supabase/migrations/072_leads.sql).
export function LeadForm() {
  const [campos, setCampos] = useState(VAZIO);
  const [tocados, setTocados] = useState({});
  const [estado, setEstado] = useState("parado"); // parado | enviando | sucesso | erro

  const erros = validar(campos);
  const enviando = estado === "enviando";
  const mudar = (campo, valor) => setCampos((c) => ({ ...c, [campo]: valor }));
  const campo = (nome) => ({
    nome,
    value: campos[nome],
    erro: tocados[nome] && erros[nome],
    onChange: (e) => mudar(nome, e.target.value),
    onBlur: () => setTocados((t) => ({ ...t, [nome]: true })),
  });

  async function enviar(evento) {
    evento.preventDefault();
    if (enviando) return;
    setTocados(CONFERIDOS);
    const primeiroErro = Object.keys(erros)[0];
    if (primeiroErro) {
      document.getElementById(`lead-${primeiroErro}`)?.focus();
      return;
    }
    setEstado("enviando");
    try {
      await criarLead(campos);
      setEstado("sucesso");
    } catch {
      setEstado("erro");
    }
  }

  if (estado === "sucesso") {
    return (
      <div id="agendar" role="status" className="lp-formulario lp-enviado">
        <CheckCircle2 aria-hidden="true" size={44} />
        <h3>{LEAD_FORM.sucessoTitulo}</h3>
        <p>{LEAD_FORM.sucessoDesc}</p>
      </div>
    );
  }

  return (
    <form id="agendar" className="lp-formulario" onSubmit={enviar} noValidate aria-labelledby="lead-titulo">
      <div>
        <h3 id="lead-titulo">{LEAD_FORM.titulo}</h3>
        <p>{LEAD_FORM.desc}</p>
      </div>
      <Campo {...campo("nome")} type="text" autoComplete="name" required />
      <Campo {...campo("estabelecimento")} type="text" autoComplete="organization" required />
      <Campo {...campo("whatsapp")} value={mascararWhatsapp(campos.whatsapp)} type="tel" inputMode="numeric" autoComplete="tel" required />
      <div className="lp-dupla">
        <Campo {...campo("email")} type="email" autoComplete="email" />
        <Campo {...campo("mesas")} type="number" inputMode="numeric" min="0" />
      </div>
      {/* Opcional e desmarcada: só com ela o número entra no agente de vendas (migration 335). */}
      <label htmlFor="lead-aceite" className="lp-aceite">
        <input id="lead-aceite" type="checkbox" checked={campos.aceite} onChange={(e) => mudar("aceite", e.target.checked)} />
        <span>{LEAD_FORM.aceite}</span>
      </label>
      {estado === "erro" && <p role="alert" className="lp-erro"><AlertCircle aria-hidden="true" size={14} />{LEAD_FORM.erroGenerico}</p>}
      <button type="submit" className="lp-bt lp-petroleo" disabled={enviando}>
        {enviando && <Loader2 aria-hidden="true" size={18} className="lp-girando" />}
        {enviando ? LEAD_FORM.enviando : LEAD_FORM.cta}
      </button>
    </form>
  );
}
