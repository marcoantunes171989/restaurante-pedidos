import { useMemo, useState } from "react";
import DashboardGraficoVisual from "./DashboardGraficoVisual.jsx";
import { montarVisual } from "./modeloVisual.js";

const irPara = (e) => {
  e.preventDefault(); // não mexe na rota do app
  const reduzido = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  document.querySelector(e.currentTarget.getAttribute("href"))?.scrollIntoView({ behavior: reduzido ? "auto" : "smooth", block: "start" });
};

/** Liga os dados do período ao desenho e cuida do balão de detalhe. */
export default function DashboardGrafico({ dados, periodos, abaixoDoTopo }) {
  const [{ tip, hi }, setBalao] = useState({ tip: null, hi: -1 });
  const v = useMemo(() => montarVisual(dados, {
    tip, hi, periodos, irPara,
    sobre: (e, t, valor, i) => setBalao({ tip: { x: e.clientX, y: e.clientY, t, v: valor }, hi: i }),
    sair: () => setBalao({ tip: null, hi: -1 }),
  }), [dados, periodos, tip, hi]);
  return <DashboardGraficoVisual v={v} abaixoDoTopo={abaixoDoTopo} />;
}
