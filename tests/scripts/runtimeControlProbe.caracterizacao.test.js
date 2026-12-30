// @vitest-environment jsdom
// Caracterização de scripts/runtime_control_probe.js: a sonda roda sobre um DOM de exemplo (canvas
// e medidas simulados) e o resultado completo é comparado com o registro tirado do código original.
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";

const REGISTRO = "fda1285c1299dc3ea75620dce8747d812e2307d5";
const CAMINHO = "../../scripts/runtime_control_probe.js";

const NOMES = { white: "#ffffff", black: "#000000", red: "#ff0000", gray: "#808080", orange: "#ffa500" };

// Canvas simulado: normaliza a cor como o navegador (opaca → #rrggbb, translúcida → rgba(...)).
function contextoFalso() {
  let atual = "#000000";
  return {
    get fillStyle() { return atual; },
    set fillStyle(v) {
      const t = String(v).trim().toLowerCase();
      let m;
      if (NOMES[t]) atual = NOMES[t];
      else if ((m = t.match(/^#([0-9a-f]{3})$/))) atual = `#${[...m[1]].map((c) => c + c).join("")}`;
      else if (/^#[0-9a-f]{6}$/.test(t)) atual = t;
      else if ((m = t.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/))) {
        const [r, g, b] = [m[1], m[2], m[3]].map(Number);
        const a = m[4] == null ? 1 : Number(m[4]);
        atual = a === 1 ? `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}` : `rgba(${r}, ${g}, ${b}, ${a})`;
      }
    },
  };
}

let sonda;

beforeAll(async () => {
  HTMLCanvasElement.prototype.getContext = () => contextoFalso();
  Element.prototype.getBoundingClientRect = function medida() {
    return { width: Number(this.dataset?.w ?? 100), height: Number(this.dataset?.h ?? 40) };
  };
  const modulo = await import(/* @vite-ignore */ CAMINHO);
  // Dependendo do carregador a sonda vem como módulo CommonJS ou como global do navegador.
  sonda = globalThis.PedidoPrimeControlProbe ?? modulo.default ?? modulo;
});

function montarDom() {
  document.body.innerHTML = "";
  const caixa = document.createElement("div");
  caixa.id = "caixa";
  const html = [
    ['<button style="color:#fff;background:#F38525">Salvar</button>'],
    ['<button style="color:#012E46;background:#012E46">Invisível</button>'],
    ['<button style="color:rgb(243,133,37);background:rgb(243,133,37)">Laranja</button>'],
    ['<button style="color:#012E46;background:#F38525"><svg></svg></button>'],
    ['<button aria-label="Fechar" style="color:#000;background:#fff"><svg></svg></button>'],
    ['<button title="Dica" style="color:#000;background:#fff"><img alt=""></button>'],
    ['<button aria-labelledby="x" style="color:#000;background:#fff"></button>'],
    ['<button style="color:#000;background:#fff">.</button>'],
    ['<button style="color:#000;background:#fff"></button>'],
    ['<button style="color:#000;background:#fff"><span class="icon-x"></span></button>'],
    ['<button style="display:none;color:#000;background:#fff">Oculto</button>'],
    ['<button style="visibility:hidden;color:#000;background:#fff">Oculto2</button>'],
    ['<button style="opacity:0;color:#000;background:#fff">Opaco</button>'],
    ['<button data-w="1" data-h="30" style="color:#000;background:#fff">Fino</button>'],
    ['<button data-w="50" data-h="1" style="color:#000;background:#fff">Baixo</button>'],
    ['<button style="color:#ccc;background:#ddd">Pouco contraste</button>'],
    ['<button style="color:#777;background:#fff">Médio</button>'],
    ['<button style="color:#000;background:transparent">Sem fundo</button>'],
    ['<button style="color:#fff;background:rgba(0,0,0,0.1)">Quase transparente</button>'],
    ['<button style="color:#fff;background:rgba(1,46,70,0.5)">Translúcido</button>'],
    ['<button style="color:#fff;background:#F38525"><span style="color:#fff">filho branco</span><b style="color:#000;background:#000">igual</b></button>'],
    ['<button style="color:#000;background:#fff"><i>.</i><u>ab</u><s>abc</s></button>'],
    ['<button style="color:#000;background:#fff"><span style="color:#fff;background:#F38525">x</span></button>'],
    ['<button style="color:white;background:orange">Nome</button>'],
    ['<button style="color:black;background:gray">  Muito\n   espaço  </button>'],
    ['<div role="tab" aria-selected="true" aria-pressed="false" class="filter-chip ativo" id="aba1" style="color:#fff;background:#012E46">Aba</div>'],
    ['<div role="button" style="color:#012E46;background:#012E46"></div>'],
    ['<a class="btn-laranja" style="color:#fff;background:#F38525">Link</a>'],
    ['<a class="btn-petroleo" style="color:#012E46;background:#012E46">Link2</a>'],
    [`<button style="color:#000;background:#fff">${"<span>a</span>".repeat(45)}</button>`],
    [`<button class="${"c".repeat(300)}" style="color:#000;background:#fff">${"T".repeat(200)}</button>`],
  ];
  caixa.innerHTML = html.join("");
  document.body.append(caixa);
  const fora = document.createElement("button");
  fora.id = "fora";
  fora.style.cssText = "color:#fff;background:#F38525";
  fora.textContent = "Fora da caixa";
  document.body.append(fora);
  return caixa;
}

const cores = [
  "#fff", "#FFF", "#012E46", "#012e46", "white", "black", "red", "rgb(1, 46, 70)", "rgba(1, 46, 70, 0.5)", "rgba(0, 0, 0, 0)",
  "transparent", "", null, undefined, "nao-e-cor", "rgb(255,255,255)", "rgba(10,20,30,.25)", "#abcdef",
];

function executar() {
  const caixa = montarDom();
  const r = {};
  r.padrao = sonda.probeControls();
  r.todos = sonda.probeControls({ onlyIssues: false });
  r.seletor = sonda.probeControls({ selector: "button" });
  r.limite = sonda.probeControls({ onlyIssues: false, limit: 3 });
  r.limite0 = sonda.probeControls({ limit: 0 });
  r.raiz = sonda.probeControls({ root: caixa, onlyIssues: false });
  r.seletorVazio = sonda.probeControls({ selector: ".nao-existe" });
  r.um = sonda.probeOne(document.querySelector("#fora"));
  r.umNulo = sonda.probeOne(null);
  r.umIndef = sonda.probeOne();
  r.aba = sonda.probeOne(document.querySelector("#aba1"));
  r.cores = cores.map((c) => sonda.parseColor(c));
  r.contrastes = cores.flatMap((a) => [null, "#fff", "#000", "#F38525"].map((b) => sonda.contrastRatio(sonda.parseColor(a), sonda.parseColor(b))));
  r.exportadas = Object.keys(sonda).sort();
  return r;
}

// O contraste varia na 16ª casa decimal entre versões do Node (22 e 24): compara com 10 casas.
const semRuidoDecimal = (_, v) => (typeof v === "number" ? Number(v.toFixed(10)) : v);
const sha = (v) => createHash("sha1").update(JSON.stringify(v, semRuidoDecimal)).digest("hex");

describe("runtime_control_probe — caracterização", () => {
  it("a sonda devolve o mesmo resultado do código original no DOM de exemplo", () => {
    const r = executar();
    expect(r.padrao.scanned).toBeGreaterThan(20);
    expect(r.padrao.conflicts).toBeGreaterThan(5);
    expect(sha(r)).toBe(REGISTRO);
  });
});
