import { describe, it, expect } from "vitest";
import * as N from "./pdvCupomValidacao.js";
const motivos = ["", null, "Cupom não encontrado", "inativo", "ainda não vigora", "fora do horário", "Válido apenas para interno", "expirado", "quantidade esgotada", "consumo mínimo de 50", "inválido", "xyz", "Cupom inválido — código não encontrado."];
const cupomBase = { id: 1, codigo: "ABC", descricao: "d", tipo: "valor", valor: 10, ativo: true, canal: "ambos", minimoCompra: 0 };
const agora = new Date(2026, 11, 16, 13, 30);
const cupons = [
  cupomBase, { ...cupomBase, codigo: "OFF", ativo: false }, { ...cupomBase, codigo: "INT", canal: "interno" }, { ...cupomBase, codigo: "EXT", canal: "EXTERNO" },
  { ...cupomBase, codigo: "FUT", inicioEm: "2027-01-01" }, { ...cupomBase, codigo: "VEL", fimEm: "2020-01-01" }, { ...cupomBase, codigo: "RUIM", inicioEm: "lixo" },
  { ...cupomBase, codigo: "HOR", horaInicio: "18:00", horaFim: "23:00" }, { ...cupomBase, codigo: "MAD", horaInicio: "22:00:00", horaFim: "02:00" }, { ...cupomBase, codigo: "SO", horaInicio: "10:00" },
  { ...cupomBase, codigo: "FIM", horaFim: "11:00" }, { ...cupomBase, codigo: "QTD", quantidadeTotal: 5, quantidadeUsada: 5 }, { ...cupomBase, codigo: "QT2", quantidadeTotal: 5, quantidadeUsada: 2 },
  { ...cupomBase, codigo: "MIN", minimoCompra: 100 }, { ...cupomBase, codigo: "PCT", tipo: "percentual", valor: 15 }, { ...cupomBase, codigo: "NEG", valor: -5 }, { ...cupomBase, codigo: "GDE", valor: 5000 },
];
describe("caracterização cupom", () => {
  it("motivos e legendas", () => {
    for (const m of motivos) expect(N.classificarMotivoCupom(m)).toMatchSnapshot();
    expect(N.classificarMotivoCupom()).toMatchSnapshot();
    for (const s of [...Object.keys(N.CUPOM_LEGENDA), "xx", undefined]) for (const ex of [undefined, {}, { desconto: 5, restantes: 3 }, { desconto: 0 }, { desconto: 5 }, { minimoCompra: 20 }, { minimoCompra: 0 }, { motivo: "m" }, { motivo: "" }, { restantes: 1 }]) expect(N.legendaCupom(s, ex)).toMatchSnapshot();
    expect(N.CUPOM_LEGENDA).toMatchSnapshot();
  });
  it("horário", () => {
    for (const h of ["10:00", "7:5", "24:00", "23:59", "10:60", null, undefined, "", " 09:30:45 ", "abc", "1000"]) expect(N.minutosDoHorario(h)).toMatchSnapshot();
    for (const i of [undefined, "10:00", "22:00", "x"]) for (const f of [undefined, "11:00", "02:00", "x"]) for (const hh of [0, 1, 3, 10, 13, 21, 23]) { const ag = new Date(2026, 0, 1, hh, 30); expect(N.dentroDoHorarioCupom({ horaInicio: i, horaFim: f, agora: ag })).toMatchSnapshot(); }
    expect(N.dentroDoHorarioCupom()).toMatchSnapshot();
  });
  it("validar local", () => {
    for (const c of [...cupons.map((x) => x.codigo), "abc", " abc ", "", null, "NAO"]) for (const v of [0, 50, 99.9, 200, "80", undefined]) for (const canal of ["interno", "externo", undefined]) {
      expect(N.validarCupomLocal({ cupons, codigo: c, valorConta: v, agora, canalConta: canal })).toMatchSnapshot();
    }
    expect(N.validarCupomLocal()).toMatchSnapshot();
  });
  it("detalhes e resposta", () => {
    for (const r of [undefined, {}, { desconto: "7", valor: "3", minimoCompra: null, codigo: "A" }, { restantes: 0, tipo: "valor", inicioEm: "x" }]) expect(N.detalhesCupomUi(r)).toMatchSnapshot();
    for (const r of [null, undefined, { ok: true, desconto: "4" }, { ok: false, motivo: "expirado" }, { ok: false, status: "x" }, { motivo: "esgotado" }]) expect(N.normalizarRespostaCupom(r)).toMatchSnapshot();
  });
});
