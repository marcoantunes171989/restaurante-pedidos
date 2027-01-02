import { useState } from "react";
import CampanhaAutomatica from "../../../components/admin/CampanhaAutomatica.jsx";
import ModalCentral from "../../../components/ModalCentral.jsx";
import { CAMPO_INPUT_CLS, EmptyState, FilterChip, PrimeButton } from "../../../components/Prime.jsx";
import { baixarExcel } from "../../../components/painel/exportar.js";
import { formatarTelefone, linkWhats } from "./clientes.js";

const MODELOS = [
  ["Retorno", "Olá {nome}! Sentimos sua falta por aqui. Volte a pedir e aproveite um mimo especial no seu próximo pedido. Estamos te esperando!"],
  ["Cliente fiel", "Oi {nome}! Você é um cliente muito especial pra gente. Preparamos uma oferta exclusiva. Faça seu pedido pelo nosso cardápio digital!"],
  ["Novidade", "Olá {nome}! Chegaram novidades no nosso cardápio. Dá uma olhada e peça já o seu favorito!"],
  ["Promoção", "{nome}, promoção especial só hoje! Aproveite e faça seu pedido com desconto. Corre que é por tempo limitado!"],
];

/** Mensagem para os clientes do grupo escolhido: automática ou uma conversa por vez. Nada sai sem a pessoa tocar. */
export default function Campanha({ lojaId, api, clientes = [], segmento, fechar }) {
  const [msg, setMsg] = useState(MODELOS[0][1]);
  const [enviados, setEnviados] = useState(() => new Set());
  const [copiado, setCopiado] = useState(false);
  const comTel = clientes.filter((c) => String(c.telefone || "").replace(/\D/g, "").length >= 10);
  const personalizar = (nome) => msg.replace(/\{nome\}/g, String(nome || "").trim().split(/\s+/)[0] || "cliente");
  const abrir = (c) => { window.open(`${linkWhats(c.telefone)}?text=${encodeURIComponent(personalizar(c.nome))}`, "_blank", "noopener"); setEnviados((s) => new Set(s).add(c.telefone)); };
  const copiar = () => Promise.resolve(navigator.clipboard?.writeText(msg)).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1500); }).catch(() => {});
  const exportar = () => baixarExcel("Campanha", [{ nome: "Campanha", linhas: comTel, colunas: [{ id: "nome", titulo: "Nome" }, { id: "tel", titulo: "Telefone", de: (c) => formatarTelefone(c.telefone) }, { id: "msg", titulo: "Mensagem", de: (c) => personalizar(c.nome) }] }], [["Grupo", segmento]]);
  return (
    <ModalCentral ariaLabel="Criar campanha" titulo="Criar campanha" subtitulo={`${segmento}: ${comTel.length} com WhatsApp`} onFechar={fechar}>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section>
          <h3 className="text-sm font-semibold text-[#012E46]">Mensagem</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">{MODELOS.map(([nome, m]) => <FilterChip key={nome} size="sm" selected={msg === m} label={nome} onClick={() => setMsg(m)} />)}</div>
          <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={5} aria-label="Mensagem da campanha" className={`${CAMPO_INPUT_CLS} mt-2 resize-none !rounded-xl`} />
          <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Escreva {"{nome}"} onde entra o primeiro nome do cliente.</p>
          <div className="mt-2 rounded-xl bg-[#F0F4F6] p-3 text-[13px] leading-5 text-[var(--pp-text-body)]">{personalizar(comTel[0]?.nome || "Maria Silva")}</div>
          <PrimeButton variante="ghost" onClick={copiar} className="mt-2">{copiado ? "Copiada" : "Copiar mensagem"}</PrimeButton>
        </section>
        <div className="min-w-0 space-y-4">
          <CampanhaAutomatica lojaId={lojaId} api={api} mensagem={msg} segmento={segmento} nomeExemplo={comTel[0]?.nome} telefones={comTel.map((c) => c.telefone)} />
          <section>
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-[#012E46]">Ou um por um ({enviados.size} de {comTel.length})</h3><PrimeButton variante="ghost" onClick={exportar} disabled={!comTel.length}>Excel</PrimeButton></div>
            <p className="mt-1 text-xs text-[var(--pp-text-muted)]">O WhatsApp abre uma conversa por vez e você toca em enviar.</p>
            <ul className="mt-2 space-y-1.5">
              {!comTel.length && <li><EmptyState titulo="Nenhum cliente com telefone." dica="Escolha outro grupo antes de criar a campanha." /></li>}
              {comTel.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl bg-[#F0F4F6] px-3 py-2">
                  <div className="min-w-0"><p className="pp-cabe text-sm font-semibold text-[var(--pp-text)]">{c.nome}</p><p className="text-xs text-[var(--pp-text-muted)]">Final {String(c.telefone).replace(/\D/g, "").slice(-4)}</p></div>
                  <PrimeButton compacto variante={enviados.has(c.telefone) ? "ghost" : "blue"} onClick={() => abrir(c)} className="shrink-0">{enviados.has(c.telefone) ? "Aberta" : "Abrir"}</PrimeButton>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </ModalCentral>
  );
}
