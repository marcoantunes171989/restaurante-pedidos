// Só para teste e comparação visual com o mockup. NUNCA importar em produção.
const NOMES = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const dd = (d) => String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0");
const soma = (a, k) => a.reduce((s, x) => s + x[k], 0);

export function dadosDeExemplo(n = 30) {
  const fd = [0.92, 0.66, 0.68, 0.76, 0.84, 1.12, 1.25];
  const ru = [0.02, -0.04, 0.05, -0.01, 0.03, -0.05, 0.01, 0.04, -0.02, 0.06, -0.03];
  const perfil = [0.35, 0.9, 0.8, 0.4, 0.2, 0.18, 0.22, 0.45, 0.85, 1, 0.82, 0.5, 0.22];
  const almoco = [1.3, 1.15, 1.15, 1.15, 1.1, 0.9, 0.85], jantar = [0.75, 0.8, 0.82, 0.9, 0.95, 1.2, 1.25];
  const dias = Array.from({ length: 60 }, (_, i) => {
    const d = new Date(2026, 11, 23 - (59 - i)), w = d.getDay();
    const ped = 128 * fd[w] * (0.88 + (0.19 * i) / 59) * (1 + ru[i % 11]);
    const p = perfil.map((x, h) => x * (h < 4 ? almoco[w] : jantar[w])), s = p.reduce((a, b) => a + b, 0);
    return { d, w, ped, fat: ped * (37.6 + ru[(i * 3) % 11] * 30), h: p.map((x) => (x / s) * ped) };
  });
  const cur = dias.slice(60 - n), ant = dias.slice(60 - 2 * n, 60 - n);
  const T = soma(cur, "fat"), P = soma(cur, "ped"), tam = n === 7 ? 1 : n === 15 ? 3 : 5;
  const blocos = []; for (let i = 0; i < n; i += tam) blocos.push(cur.slice(i, i + tam));
  const hr = perfil.map((_, h) => 11 + h + "h");
  const itens = [["X-Burger Prime", 0.142, 58], ["Smash Duplo", 0.118, 49], ["Batata Rústica", 0.11, 71], ["Refrigerante", 0.101, 62], ["Milkshake", 0.062, 66], ["Combo Família", 0.049, 41]];
  const pz = [1.25, 0.8, 1.35, 0.7, 1.1, 0.8, 1].slice(0, blocos.length), ps = pz.reduce((a, b) => a + b, 0);
  const notasDia = cur.map((x) => ({ rotulo: dd(x.d), nfce: Math.round(x.ped * 0.89), nfe: Math.max(1, Math.round(x.ped * 0.03)) }));
  const emitidas = notasDia.reduce((s, x) => s + x.nfce + x.nfe, 0);
  const pendencias = [["Em contingência", 0.0035], ["Rejeitadas", 0.0027], ["Aguardando envio", 0.0018]].map(([rotulo, r]) => ({ rotulo, qtd: Math.round(emitidas * r) }));
  const val = (a) => a.map(([rotulo, r]) => ({ rotulo, valor: T * r }));
  return {
    loja: "Burger Station", intervalo: dd(cur[0].d) + " a " + dd(cur[n - 1].d) + "/2026", rodape: "Mockup para aprovação · valores ilustrativos", granularidade: "dia",
    faturamento: T, faturamentoAnterior: soma(ant, "fat"), qtdPagos: P, meta: n * 5000,
    serie: cur.map((x, i) => ({ rotulo: dd(x.d), dica: NOMES[x.w] + " " + dd(x.d), valor: x.fat, anterior: ant[i].fat })),
    horas: hr.map((rotulo, h) => ({ rotulo, valor: ((cur.reduce((s, x) => s + x.h[h], 0) / n) * T) / P })),
    canais: val([["Mesa / QR Code", 0.34], ["Balcão", 0.26], ["Externo / Delivery", 0.22], ["WhatsApp", 0.18]]),
    preparo: [["Chapa", 14, 15], ["Fritura", 9, 12], ["Bar", 4, 6], ["Sobremesas", 12, 10]].map(([rotulo, min, meta]) => ({ rotulo, min, meta })),
    calor: { horas: hr, linhas: [1, 2, 3, 4, 5, 6, 0].map((w) => { const q = cur.filter((x) => x.w === w); return { dia: NOMES[w], valores: hr.map((_, h) => q.reduce((s, x) => s + x.h[h], 0) / q.length) }; }) },
    produtos: itens.map(([rotulo, r]) => ({ rotulo, qtd: P * r })),
    matriz: { corteQtd: P * 0.0794, corteMargem: 55, itens: itens.map(([rotulo, r, margem]) => ({ rotulo, qtd: P * r, margem })) },
    clientes: blocos.map((f, i) => { const t = soma(f, "ped") * 0.64, s = 0.3 + (0.1 * i * tam) / n; return { rotulo: dd(f[0].d), novos: Math.round(t * s), recorrentes: Math.round(t * (1 - s)) }; }),
    cancelamentos: [["Cliente desistiu", 0.0062], ["Demora", 0.0045], ["Item em falta", 0.0035], ["Erro de lançamento", 0.0024], ["Fora da área", 0.0014]].map(([rotulo, r]) => ({ rotulo, qtd: Math.round(P * r) })),
    resultado: { receita: T, produtos: T * 0.32, impostos: T * 0.06, taxas: T * 0.05, despesas: T * 0.3 },
    despesas: val([["Pessoal", 0.15], ["Aluguel", 0.05], ["Energia, água e gás", 0.04], ["Embalagens", 0.035], ["Marketing", 0.025]]),
    fluxo: blocos.map((f, i) => ({ rotulo: dd(f[0].d), entradas: soma(f, "fat") * 0.95, saidas: (T * 0.68 * pz[i]) / ps })),
    contas: [["Vencidas", 1240, 680], ["Hoje", 2150, 1890], ["7 dias", 9860, 7420], ["15 dias", 7340, 8950], ["30 dias", 11200, 9600]].map(([rotulo, receber, pagar]) => ({ rotulo, receber, pagar })),
    pagamentos: val([["Pix", 0.41], ["Crédito", 0.27], ["Débito", 0.19], ["Dinheiro", 0.09], ["Vale-refeição", 0.04]]),
    notasDia, notas: { emitidas, autorizadas: emitidas - pendencias.reduce((s, x) => s + x.qtd, 0) }, pendencias,
    cobertura: { nfce: T * 0.84, nfe: T * 0.08, total: T },
    tributos: blocos.map((f) => { const v = soma(f, "fat") * 0.92; return { rotulo: dd(f[0].d), estaduais: v * 0.12, federais: v * 0.085 }; }),
  };
}
