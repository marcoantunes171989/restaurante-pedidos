// Valores arbitrários do Tailwind não podem ter espaço: `text-[rgba(1, 2, 3,0.5)]` vira várias
// classes quebradas e a cor/sombra simplesmente não é aplicada. Trava os arquivos já corrigidos.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ARQUIVOS = [
  "src/App.jsx",
  "src/lib/estilosAdmin.js",
  "src/pages/admin/ImpressoesCozinhaAdmin.jsx",
  "src/pages/admin/SetoresCozinhaAdmin.jsx",
  "src/pages/admin/CategoriaAdmin.jsx",
  "src/pages/admin/CuponsAdmin.jsx",
  "src/pages/OperacaoMobileView.jsx",
  "src/pages/pdv/CashierPdv.jsx",
  "src/pages/pdv/PdvAjuda.jsx",
  "src/pages/pdv/PdvIdentificarCliente.jsx",
  "src/pages/pdv/PdvMesaDetail.jsx",
  "src/pages/pdv/PdvMobileNav.jsx",
  "src/pages/pdv/PdvModais.jsx",
  "src/pages/pdv/PdvReceberPagamento.jsx",
  "src/pages/pdv/PdvStatsBar.jsx",
  "src/pages/pdv/PdvVendaCentro.jsx",
  "src/pages/pdv/PdvVendaConcluida.jsx",
];
const RGBA_COM_ESPACO = /\[[^\]"'`]*?rgba\(\d+, [^)]*\)[^\]"'`]*\]/g;

describe("classes Tailwind com rgba()", () => {
  it.each(ARQUIVOS)("%s não tem rgba com espaço dentro de [...]", (arquivo) => {
    const achados = readFileSync(arquivo, "utf8").match(RGBA_COM_ESPACO) || [];
    expect(achados).toEqual([]);
  });
});
