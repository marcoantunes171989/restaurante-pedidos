import { Check, Lightbulb } from "lucide-react";
import { useState } from "react";
import { IconBusca, IconQr } from "../components/PrimeIcons";
import { CAMPO_INPUT_CLS, CAMPO_SELECT_CLS, FilterChip, PageHeader, PrimeButton } from "../components/Prime";
import { fallbackImage } from "../lib/fallbackImage.js";
import { formatCurrency } from "../lib/formatCurrency.js";

// ════════════════════════════════════════════════════════════
//  Cardápio QR — configuração por produto (seção 18 do briefing)
//  Reaproveita campos existentes do produto (visivel_qr, setor_id,
//  featured_order, ingredients, adicionais, categoria) — sem schema novo.
// ════════════════════════════════════════════════════════════

const FILTROS = [["todos", "Todos"], ["qr", "No QR"], ["foraqr", "Fora do QR"], ["semsetor", "Sem setor"]];

const ehBebida = (produto) => /bebida|drink|suco/i.test(produto.category || "");
const apareceNoQr = (produto) => produto.visivelQr !== false;

function passaNoFiltro(produto, filtro) {
  switch (filtro) {
    case "qr": return apareceNoQr(produto);
    case "foraqr": return produto.visivelQr === false;
    case "semsetor": return !produto.setorId;
    default: return true;
  }
}

function Etiqueta({ cor, children }) {
  return <span className={`rounded-full border ${cor.borda} ${cor.fundo} px-2 py-0.5 text-xs font-semibold ${cor.texto}`}>{children}</span>;
}

const COR_INGREDIENTES = { borda: "border-[rgba(1,46,70,0.25)]", fundo: "bg-[rgba(1,46,70,0.08)]", texto: "text-[#012E46]" };
const COR_ADICIONAIS = { borda: "border-[rgba(94,140,49,0.25)]", fundo: "bg-[rgba(94,140,49,0.1)]", texto: "text-[#3F6420]" };
const COR_BEBIDA = { borda: "border-[rgba(243,133,37,0.3)]", fundo: "bg-[var(--pp-destaque-soft)]", texto: "text-[#012E46]" };

function LinhaProduto({ produto: p, setoresAtivos, aoSalvar }) {
  const noQr = apareceNoQr(p);
  const removeIngredientes = (p.ingredients || []).length > 0;
  const temAdicionais = (p.adicionais || []).length > 0;

  return (
    <div className={`rounded-xl border border-[var(--pp-border)] bg-white p-3 transition ${noQr ? "" : "opacity-60"}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <img src={p.imageUrl || fallbackImage} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
          <div className="min-w-0">
            <p className="pp-cabe font-semibold text-[var(--pp-text)]">{p.name}</p>
            <p className="pp-cabe text-xs text-[var(--pp-text-muted)]">{p.category || "Sem categoria"} · <b className="text-[#012E46]">{formatCurrency(p.price)}</b></p>
            <div className="mt-1 flex flex-wrap gap-1">
              {removeIngredientes && <Etiqueta cor={COR_INGREDIENTES}>remove ingredientes</Etiqueta>}
              {temAdicionais && <Etiqueta cor={COR_ADICIONAIS}>adicionais</Etiqueta>}
              {ehBebida(p) && <Etiqueta cor={COR_BEBIDA}>sugestão bebida</Etiqueta>}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
          <select aria-label="Setor responsável" value={p.setorId ?? ""} onChange={(e) => aoSalvar({ setorId: e.target.value ? Number(e.target.value) : null })} className={CAMPO_SELECT_CLS} title="Setor responsável">
            <option value="">Sem setor</option>
            {setoresAtivos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </select>
          <button
            onClick={() => aoSalvar({ visivelQr: !noQr })}
            aria-pressed={!!noQr}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition ${noQr ? "bg-[rgba(94,140,49,0.12)] text-[#3F6420] hover:bg-[rgba(94,140,49,0.2)]" : "bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)] hover:bg-[rgba(1,46,70,0.1)]"}`}
          >
            {noQr && <Check className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />}{noQr ? "No QR" : "Fora do QR"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function CardapioQrConfigAdmin({ products = [], setores = [], salvarProdutoQr = async () => {}, irParaProdutos = () => {} }) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos"); // todos | qr | foraqr | semsetor

  const setoresAtivos = setores.filter((s) => s.ativo !== false);
  const termo = busca.trim().toLowerCase();
  const visiveis = products
    .filter((p) => !termo || `${p.name} ${p.category}`.toLowerCase().includes(termo))
    .filter((p) => passaNoFiltro(p, filtro))
    .sort((a, b) => (a.featuredOrder ?? 0) - (b.featuredOrder ?? 0) || String(a.name).localeCompare(String(b.name), "pt-BR"));

  return (
    <main className="space-y-5">
      <PageHeader
        icone={<IconQr />}
        titulo="Cardápio QR — Configuração"
        descricao="Defina o que aparece no QR Code da mesa, o setor responsável e a personalização de cada produto. Ingredientes e adicionais são gerenciados em Produtos."
        indicadores={[
          { valor: products.filter(apareceNoQr).length, rotulo: "no QR", tom: "ok" },
          { valor: products.filter((p) => p.setorId).length, rotulo: "com setor", tom: "gold" },
          { valor: products.filter(ehBebida).length, rotulo: "bebidas (sugestão)" },
        ]}
        acao={<PrimeButton variante="ghost" onClick={irParaProdutos}>Editar produtos</PrimeButton>}
      />

      <div className="pp-page-header rounded-xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
            <input aria-label="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto..." className={`${CAMPO_INPUT_CLS} w-full pl-11`} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FILTROS.map(([chave, rotulo]) => (
              <FilterChip key={chave} size="sm" selected={filtro === chave} label={rotulo} onClick={() => setFiltro(chave)} />
            ))}
          </div>
        </div>

        <div className="mt-4 space-y-2">
          {visiveis.length === 0 && <p className="py-8 text-center text-sm text-[var(--pp-text-muted)]">Nenhum produto encontrado.</p>}
          {visiveis.map((p) => (
            <LinhaProduto key={p.id} produto={p} setoresAtivos={setoresAtivos} aoSalvar={(campos) => salvarProdutoQr(p.id, campos)} />
          ))}
        </div>
        <p className="mt-3 text-xs text-[var(--pp-text-muted)]"><Lightbulb className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />"Remove ingredientes", "adicionais" e "sugestão de bebida" são derivados do cadastro do produto (ingredientes, adicionais e categoria). Ajuste-os em <b className="text-[var(--pp-text-body)]">Produtos</b>.</p>
      </div>
    </main>
  );
}
