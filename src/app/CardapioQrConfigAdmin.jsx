import { useState } from "react";
import { BarraDaLista, CampoBusca, CLASSE_LINHA, CLASSE_LISTA, FiltroContado, SemResultado } from "../components/Lista.jsx";
import { CAMPO_SELECT_CLS, PageHeader, PrimeButton } from "../components/Prime";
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

function LinhaProduto({ produto: p, setoresAtivos, aoSalvar }) {
  const noQr = apareceNoQr(p);
  const personalizacao = [
    (p.ingredients || []).length > 0 && "remove ingredientes",
    (p.adicionais || []).length > 0 && "adicionais",
    ehBebida(p) && "sugestão de bebida",
  ].filter(Boolean).join(", ");

  return (
    <li className={CLASSE_LINHA}>
      <img src={p.imageUrl || fallbackImage} alt="" className={`h-10 w-10 shrink-0 rounded-lg object-cover ${noQr ? "" : "opacity-50 grayscale"}`} />
      <div className="min-w-0 flex-[1_1_10rem]">
        <p className="pp-cabe text-sm font-medium text-[var(--pp-text)]">{p.name}</p>
        <p className="pp-cabe text-[13px] text-[var(--pp-text-muted)]">{p.category || "Sem categoria"} · {formatCurrency(p.price)}{personalizacao && ` · ${personalizacao}`}</p>
      </div>
      <div className="w-40 shrink-0">
        <select aria-label={`Setor de ${p.name}`} title="Setor responsável" value={p.setorId ?? ""} onChange={(e) => aoSalvar({ setorId: e.target.value ? Number(e.target.value) : null })} className={CAMPO_SELECT_CLS}>
          <option value="">Sem setor</option>
          {setoresAtivos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
        </select>
      </div>
      <button type="button" role="switch" aria-checked={noQr} aria-label={`Mostrar ${p.name} no QR Code`} onClick={() => aoSalvar({ visivelQr: !noQr })}
        className="pp-controle-livre inline-flex min-h-11 w-32 shrink-0 items-center gap-2 rounded-lg text-[13px] text-[var(--pp-text)] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#012E46]">
        <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${noQr ? "bg-[#1F7A3D]" : "bg-[#8A94A3]"}`} aria-hidden="true">
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${noQr ? "left-[22px]" : "left-0.5"}`} />
        </span>
        {noQr ? "No QR" : "Fora do QR"}
      </button>
    </li>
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
        titulo="Cardápio QR"
        descricao="Defina o que aparece no QR Code da mesa e o setor de cada produto. Remover ingredientes, adicionais e sugestão de bebida vêm do cadastro em Produtos."
        acao={<PrimeButton variante="ghost" onClick={irParaProdutos}>Editar produtos</PrimeButton>}
      />

      <BarraDaLista>
        <CampoBusca rotulo="Buscar produto" placeholder="Buscar produto" valor={busca} onMudar={setBusca} />
        <FiltroContado rotulo="Filtro" valor={filtro} onMudar={setFiltro}
          opcoes={FILTROS.map(([id, nome]) => [id, nome, products.filter((p) => passaNoFiltro(p, id)).length])} />
      </BarraDaLista>
      <ul className={CLASSE_LISTA} aria-label="Produtos do QR Code">
        {visiveis.length === 0 && <li><SemResultado>Nenhum produto encontrado.</SemResultado></li>}
        {visiveis.map((p) => (
          <LinhaProduto key={p.id} produto={p} setoresAtivos={setoresAtivos} aoSalvar={(campos) => salvarProdutoQr(p.id, campos)} />
        ))}
      </ul>
    </main>
  );
}
