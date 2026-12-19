/**
 * Sonda de contraste e conteúdo dos controles do Pedido Prime. Roda no navegador.
 *
 * Uso (DevTools ou `page.evaluate` do Playwright):
 *   const { probeControls } = await import('/scripts/runtime_control_probe.js');
 *   // ou cole o arquivo inteiro no console e chame window.PedidoPrimeControlProbe:
 *   probeControls({ selector: 'button, [role="tab"], .filter-chip' })
 *
 * Depende do DOM da página, então não funciona em `node -e`.
 *
 * Só relata achados de alta confiança: rótulo ausente, cor igual ao fundo, branco
 * sobre laranja, petróleo sobre petróleo e controle com apenas ponto ou ícone, sem nome.
 */
(function (escopoGlobal, criarSonda) {
  const comoModuloCommonJs = typeof module === "object" && module.exports;
  if (comoModuloCommonJs) module.exports = criarSonda();
  else escopoGlobal.PedidoPrimeControlProbe = criarSonda();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // Cores da marca usadas nas regras (RGB).
  const PETROLEO = { r: 1, g: 46, b: 70 };
  const LARANJA = { r: 243, g: 133, b: 37 };
  const BRANCO = { r: 255, g: 255, b: 255 };

  const SELETOR_PADRAO = 'button, [role="button"], [role="tab"], .filter-chip, a.btn-laranja, a.btn-petroleo';
  const MAX_FILHOS = 40;
  const CONTRASTE_MINIMO = 3;
  const LIMITE_PADRAO_DE_CONTROLES = 200;

  // ── cores ──────────────────────────────────────────────────

  const TRANSPARENTES = ["transparent", "rgba(0, 0, 0, 0)"];

  // Texto de cor CSS → { r, g, b, a } (o canvas normaliza qualquer formato); null se transparente ou ilegível.
  function parseColor(input) {
    if (!input || TRANSPARENTES.includes(input)) return null;
    const contexto = document.createElement("canvas").getContext("2d");
    contexto.fillStyle = "#000"; // base: uma cor inválida mantém o preto
    contexto.fillStyle = input;
    const normalizada = contexto.fillStyle;

    if (normalizada.startsWith("#")) {
      const hex = normalizada.slice(1);
      const cheio = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(cheio.slice(i, i + 2), 16));
      return { r, g, b, a: 1 };
    }
    const canais = normalizada.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!canais) return null;
    const [, r, g, b, alfa] = canais;
    return { r: Number(r), g: Number(g), b: Number(b), a: alfa == null ? 1 : Number(alfa) };
  }

  // As duas cores existem e cada canal difere no máximo `tol`.
  function near(a, b, tol = 18) {
    if (!a || !b) return false;
    return ["r", "g", "b"].every((canal) => Math.abs(a[canal] - b[canal]) <= tol);
  }

  // Fórmula de luminância relativa do WCAG: cada canal é linearizado antes da soma ponderada.
  const linearizarCanal = (valor8bits) => {
    const proporcao = valor8bits / 255;
    return proporcao <= 0.03928 ? proporcao / 12.92 : ((proporcao + 0.055) / 1.055) ** 2.4;
  };

  function luminance(cor) {
    if (!cor) return 0;
    const [r, g, b] = ["r", "g", "b"].map((canal) => linearizarCanal(cor[canal]));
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

  function accessibleName(el) {
    const nome = el.getAttribute("aria-label")
      || el.getAttribute("title")
      || el.getAttribute("aria-labelledby")
      || visibleText(el);
    return (nome || "").trim();
  }

  function pseudoStyle(el, qual) {
    try {
      const estilo = getComputedStyle(el, qual);
      const { content, color, backgroundColor, display, width, height } = estilo;
      return { content, color, backgroundColor, display, width, height };
    } catch {
      return null;
    }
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
    const achados = [];
    if (rect.width < 2 || rect.height < 2) achados.push("dimensoes-quase-zero");
    const escondido = cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0;
    if (escondido) achados.push("oculto-por-estilo");
    return achados;
  }

  function achadosDeRotulo(el, texto, nome) {
    if (texto && texto !== ".") return [];
    const temIcone = !!el.querySelector("svg, img, [class*='icon'], [aria-hidden='true']");
    const achados = [];
    if (!nome) achados.push(temIcone ? "so-icone-sem-nome-acessivel" : "sem-rotulo");
    if (texto === ".") achados.push("rotulo-ponto");
    return achados;
  }

  function descreverFilho(filho, bgControle) {
    const cs = getComputedStyle(filho);
    const fg = parseColor(cs.color);
    const bg = parseColor(cs.backgroundColor);
    const issues = aplicarRegras(REGRAS_COR_FILHO, fg, bg, bgControle);
    if ((filho.textContent || "").trim() === ".") issues.push("rotulo-ponto");
    return {
      tag: filho.tagName.toLowerCase(),
      className: String(filho.className || "").slice(0, 160),
      text: compactar(filho.textContent || "").slice(0, 80),
      color: cs.color,
      backgroundColor: cs.backgroundColor,
      fontSize: cs.fontSize,
      opacity: cs.opacity,
      issues,
    };
  }

  // Filhos com algum achado, ou com texto curtíssimo (≤ 2 caracteres, típico de ícone/ponto).
  const filhoRelevante = (c) => c.issues.length || (c.text && c.text.length <= 2);

  function describe(el) {
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const color = parseColor(cs.color);
    const bg = parseColor(cs.backgroundColor);
    const text = visibleText(el);
    const name = accessibleName(el);

    const issues = [
      ...achadosDeVisibilidade(cs, rect),
      ...achadosDeRotulo(el, text, name),
      ...aplicarRegras(REGRAS_COR_CONTROLE, color, bg),
    ];
    const fundoOpaco = bg && bg.a > 0.2 ? bg : null; // fundo quase transparente não conta
    const ratio = contrastRatio(color, fundoOpaco);
    if (ratio != null && ratio < CONTRASTE_MINIMO) issues.push(`contraste-baixo:${ratio.toFixed(2)}`);

    const childrenWithSignals = Array.from(el.querySelectorAll("*"))
      .slice(0, MAX_FILHOS)
      .map((filho) => descreverFilho(filho, bg))
      .filter(filhoRelevante);

    return {
      tag: el.tagName.toLowerCase(),
      className: String(el.className || "").slice(0, 220),
      id: el.id || null,
      role: el.getAttribute("role"),
      ariaPressed: el.getAttribute("aria-pressed"),
      ariaSelected: el.getAttribute("aria-selected"),
      text: text.slice(0, 120),
      accessibleName: name.slice(0, 120),
      color: cs.color,
      backgroundColor: cs.backgroundColor,
      fill: cs.fill,
      opacity: cs.opacity,
      visibility: cs.visibility,
      display: cs.display,
      fontSize: cs.fontSize,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      contrastRatio: ratio,
      before: pseudoStyle(el, "::before"),
      after: pseudoStyle(el, "::after"),
      issues,
      childrenWithSignals,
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

  function probeControls(options = {}) {
    const {
      selector = SELETOR_PADRAO,
      root = document,
      onlyIssues = true,
      limit = LIMITE_PADRAO_DE_CONTROLES,
    } = options;
    const nodes = Array.from(root.querySelectorAll(selector)).slice(0, limit);
    const resultados = nodes.map(describe);
    const itens = onlyIssues ? resultados.filter(temAchado) : resultados;
    return {
      scanned: nodes.length,
      conflicts: itens.length,
      items: itens,
      summary: resumir(itens),
    };
  }

  function probeOne(el) {
    return el ? describe(el) : null;
  }

  return { probeControls, probeOne, parseColor, contrastRatio };
});
