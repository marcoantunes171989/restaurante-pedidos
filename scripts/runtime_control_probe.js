// Sonda que examina cor e conteúdo dos controles do Pedido Prime. Executa dentro do navegador.
//
// Como usar (DevTools ou `page.evaluate` do Playwright):
//   const { probeControls } = await import('/scripts/runtime_control_probe.js');
//   // alternativa: colar o arquivo todo no console e usar window.PedidoPrimeControlProbe:
//   probeControls({ selector: 'button, [role="tab"], .filter-chip' })
//
// Precisa do DOM da página; por isso não roda com `node -e`.
//
// Só relata achados de alta confiança: rótulo ausente, cor igual ao fundo, branco
// sobre laranja, petróleo sobre petróleo e controle com apenas ponto ou ícone, sem nome.
(function (escopoGlobal, criarSonda) {
  const comoModuloCommonJs = typeof module === "object" && module.exports;
  if (comoModuloCommonJs) module.exports = criarSonda();
  else escopoGlobal.PedidoPrimeControlProbe = criarSonda();
})(typeof globalThis === "undefined" ? this : globalThis, function () {
  // Cores da marca usadas nas regras (RGB).
  const rgb = (r, g, b) => ({ r, g, b });
  const PETROLEO = rgb(1, 46, 70);
  const LARANJA = rgb(243, 133, 37);
  const BRANCO = rgb(255, 255, 255);

  const SELETOR_PADRAO = 'button, [role="button"], [role="tab"], .filter-chip, a.btn-laranja, a.btn-petroleo';
  const MAX_FILHOS = 40;
  const CONTRASTE_MINIMO = 3;
  const LIMITE_PADRAO_DE_CONTROLES = 200;

  // ── cores ──────────────────────────────────────────────────

  const TRANSPARENTES = ["transparent", "rgba(0, 0, 0, 0)"];

  // Texto de cor CSS → { r, g, b, a } (o canvas normaliza qualquer formato); null se transparente ou ilegível.
  // O canvas converte qualquer sintaxe CSS de cor para "#rrggbb" ou "rgba(...)".
  function normalizarComCanvas(texto) {
    const contexto = document.createElement("canvas").getContext("2d");
    contexto.fillStyle = "#000"; // base: uma cor inválida mantém o preto
    contexto.fillStyle = texto;
    return contexto.fillStyle;
  }

  function corDeHexadecimal(normalizada) {
    const hex = normalizada.slice(1);
    const cheio = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(cheio.slice(i, i + 2), 16));
    return { r, g, b, a: 1 };
  }

  function corDeRgba(normalizada) {
    const canais = normalizada.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!canais) return null;
    const [, r, g, b, alfa] = canais;
    return { r: Number(r), g: Number(g), b: Number(b), a: alfa == null ? 1 : Number(alfa) };
  }

  function parseColor(valorCss) {
    if (!valorCss || TRANSPARENTES.includes(valorCss)) return null;
    const normalizada = normalizarComCanvas(valorCss);
    return normalizada.startsWith("#") ? corDeHexadecimal(normalizada) : corDeRgba(normalizada);
  }

  // As duas cores existem e cada canal difere no máximo `tol`.
  const CANAIS_RGB = ["r", "g", "b"];

  function near(corA, corB, tolerancia = 18) {
    const existem = Boolean(corA && corB);
    return existem && CANAIS_RGB.every((canal) => Math.abs(corA[canal] - corB[canal]) <= tolerancia);
  }

  // Fórmula de luminância relativa do WCAG: cada canal é linearizado antes da soma ponderada.
  const linearizarCanal = (valor8bits) => {
    const proporcao = valor8bits / 255;
    return proporcao <= 0.03928 ? proporcao / 12.92 : ((proporcao + 0.055) / 1.055) ** 2.4;
  };

  function luminance(cor) {
    if (!cor) return 0;
    const [r, g, b] = CANAIS_RGB.map((canal) => linearizarCanal(cor[canal]));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  // Razão de contraste do WCAG (de 1 a 21); null se faltar alguma das cores.
  function contrastRatio(textoCor, fundoCor) {
    if (!textoCor || !fundoCor) return null;
    const [claro, escuro] = [luminance(textoCor), luminance(fundoCor)].sort((x, y) => y - x);
    return (claro + 0.05) / (escuro + 0.05);
  }

  // ── texto e nome acessível ─────────────────────────────────

  const compactar = (texto) => texto.replace(/\s+/g, " ").trim();

  const visibleText = (el) => compactar(el.innerText || el.textContent || "");

  // Primeiro atributo preenchido entre aria-label, title e aria-labelledby; senão o texto visível.
  const ATRIBUTOS_DE_NOME = ["aria-label", "title", "aria-labelledby"];

  function accessibleName(elemento) {
    const doAtributo = ATRIBUTOS_DE_NOME.map((atributo) => elemento.getAttribute(atributo)).find(Boolean);
    return (doAtributo || visibleText(elemento) || "").trim();
  }

  function pseudoStyle(el, qual) {
    let estilo = null;
    try {
      estilo = getComputedStyle(el, qual);
    } catch { /* pseudo-elemento sem estilo legível */ }
    if (!estilo) return null;
    const { content, color, backgroundColor, display, width, height } = estilo;
    return { content, color, backgroundColor, display, width, height };
  }

  // ── regras de achado ───────────────────────────────────────

  // Combinações de cor suspeitas do próprio controle: [achado, condição].
  const REGRAS_COR_CONTROLE = [
    ["fg-igual-bg", (fg, bg) => near(fg, bg, 12)],
    ["branco-sobre-laranja", (fg, bg) => near(bg, LARANJA) && near(fg, BRANCO, 30)],
    ["petroleo-sobre-petroleo", (fg, bg) => near(bg, PETROLEO) && near(fg, PETROLEO, 20)],
    ["laranja-sobre-laranja", (fg, bg) => near(bg, LARANJA) && near(fg, LARANJA, 20)],
  ];

  // Idem para os elementos internos; `bgPai` é o fundo do controle que os contém.
  const REGRAS_COR_FILHO = [
    ["fg-igual-bg", (fg, bg) => near(fg, bg, 12)],
    ["branco-sobre-laranja-herdado", (fg, bg, bgPai) => near(bgPai, LARANJA) && near(fg, BRANCO, 30)],
    ["branco-sobre-laranja", (fg, bg) => near(bg, LARANJA) && near(fg, BRANCO, 30)],
  ];

  const aplicarRegras = (regras, ...cores) => regras.filter(([, vale]) => vale(...cores)).map(([id]) => id);

  function achadosDeVisibilidade(cs, rect) {
    const minusculo = rect.width < 2 || rect.height < 2;
    const escondido = cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0;
    return [minusculo && "dimensoes-quase-zero", escondido && "oculto-por-estilo"].filter(Boolean);
  }

  function achadosDeRotulo(el, texto, nome) {
    if (texto && texto !== ".") return [];
    const temIcone = !!el.querySelector("svg, img, [class*='icon'], [aria-hidden='true']");
    const semNome = !nome ? [temIcone ? "so-icone-sem-nome-acessivel" : "sem-rotulo"] : [];
    return texto === "." ? [...semNome, "rotulo-ponto"] : semNome;
  }

  function descreverFilho(filho, bgControle) {
    const cs = getComputedStyle(filho);
    const textoBruto = filho.textContent || "";
    const issues = aplicarRegras(REGRAS_COR_FILHO, parseColor(cs.color), parseColor(cs.backgroundColor), bgControle);
    if (textoBruto.trim() === ".") issues.push("rotulo-ponto");
    const { color, backgroundColor, fontSize, opacity } = cs;
    return {
      tag: filho.tagName.toLowerCase(),
      className: String(filho.className || "").slice(0, 160),
      text: compactar(textoBruto).slice(0, 80),
      color,
      backgroundColor,
      fontSize,
      opacity,
      issues,
    };
  }

  // Filhos com algum achado, ou com texto curtíssimo (≤ 2 caracteres, típico de ícone/ponto).
  const filhoRelevante = (c) => c.issues.length || (c.text && c.text.length <= 2);

  function identificacaoDo(elemento, texto, nome) {
    return {
      tag: elemento.tagName.toLowerCase(),
      className: String(elemento.className || "").slice(0, 220),
      id: elemento.id || null,
      role: elemento.getAttribute("role"),
      ariaPressed: elemento.getAttribute("aria-pressed"),
      ariaSelected: elemento.getAttribute("aria-selected"),
      text: texto.slice(0, 120),
      accessibleName: nome.slice(0, 120),
    };
  }

  function aparenciaDe(cs) {
    const { color, backgroundColor, fill, opacity, visibility, display, fontSize } = cs;
    return { color, backgroundColor, fill, opacity, visibility, display, fontSize };
  }

  const tamanhoDe = (rect) => ({ width: Math.round(rect.width), height: Math.round(rect.height) });

  // Razão de contraste texto/fundo; fundo quase transparente (alfa ≤ 0,2) não conta.
  function contrasteDoControle(color, bg) {
    const fundoOpaco = bg && bg.a > 0.2 ? bg : null;
    return contrastRatio(color, fundoOpaco);
  }

  function filhosComSinais(el, bgControle) {
    return Array.from(el.querySelectorAll("*"))
      .slice(0, MAX_FILHOS)
      .map((filho) => descreverFilho(filho, bgControle))
      .filter(filhoRelevante);
  }

  function describe(controle) {
    const texto = visibleText(controle);
    const nome = accessibleName(controle);
    const estilo = getComputedStyle(controle);
    const caixa = controle.getBoundingClientRect();
    const [color, bg] = [estilo.color, estilo.backgroundColor].map(parseColor);

    const achados = [
      ...achadosDeVisibilidade(estilo, caixa),
      ...achadosDeRotulo(controle, texto, nome),
      ...aplicarRegras(REGRAS_COR_CONTROLE, color, bg),
    ];
    const razao = contrasteDoControle(color, bg);
    if (razao != null && razao < CONTRASTE_MINIMO) achados.push(`contraste-baixo:${razao.toFixed(2)}`);

    return {
      ...identificacaoDo(controle, texto, nome),
      ...aparenciaDe(estilo),
      ...tamanhoDe(caixa),
      contrastRatio: razao,
      before: pseudoStyle(controle, "::before"),
      after: pseudoStyle(controle, "::after"),
      issues: achados,
      childrenWithSignals: filhosComSinais(controle, bg),
    };
  }

  // ── API ────────────────────────────────────────────────────

  const temAchado = (item) => item.issues.length || item.childrenWithSignals.some((c) => c.issues.length);

  // Conta quantos itens têm cada achado; os dos filhos entram com o prefixo "child:".
  function resumir(itens) {
    const contagem = {};
    const somar = (chave) => { contagem[chave] = (contagem[chave] || 0) + 1; };
    for (const item of itens) {
      item.issues.forEach(somar);
      item.childrenWithSignals.forEach((c) => c.issues.forEach((i) => somar(`child:${i}`)));
    }
    return contagem;
  }

  function probeControls(opcoes = {}) {
    const { selector = SELETOR_PADRAO, root = document, onlyIssues = true, limit = LIMITE_PADRAO_DE_CONTROLES } = opcoes;
    const controles = [...root.querySelectorAll(selector)].slice(0, limit);
    const descritos = controles.map(describe);
    const itens = onlyIssues ? descritos.filter(temAchado) : descritos;
    return { scanned: controles.length, conflicts: itens.length, items: itens, summary: resumir(itens) };
  }

  const probeOne = (el) => (el ? describe(el) : null);

  return { parseColor, contrastRatio, probeOne, probeControls };
});
