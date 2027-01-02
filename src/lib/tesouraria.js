/** Conferência cega da tesouraria e correção da forma de pagamento (migration 401). Quem decide é o banco. */
import { funcaoAusente } from "./parametrosCaixa";
import { letrasDoTexto } from "./financeiro.js";

export const MOTIVO_MINIMO = 5;
export const motivoValido = (texto) => letrasDoTexto(texto) >= MOTIVO_MINIMO;

const centavos = (v) => Math.round((Number(v) || 0) * 100);

const RECUSAS = [
  ["tesouraria_caixa_nao_encontrado", "Caixa não encontrado, ou seu usuário não tem acesso à tesouraria."],
  ["tesouraria_caixa_aberto", "Este caixa ainda está aberto. Feche antes de conferir."],
  ["tesouraria_ja_conferida", "Este caixa já foi conferido. Volte à lista para ver."],
  ["tesouraria_nao_conferida", "Esta conferência já estava aberta. Volte à lista para ver."],
  ["tesouraria_conte_antes", "Grave a contagem antes de ver o resultado."],
  ["tesouraria_contagem_invalida", "Confira os valores: eles não podem ser negativos nem ter mais de duas casas."],
  ["tesouraria_contagem_ja_gravada", "A primeira tentativa já tinha gravado a contagem, com os valores de antes. Volte à lista e abra o caixa para ver."],
  ["tesouraria_contagem_mudou", "Outra pessoa contou este caixa de novo. Volte à lista e abra o caixa para ver a última contagem."],
  ["tesouraria_fundo_invalido", "Confira o fundo de troco do próximo turno."],
  ["tesouraria_justifique_a_diferenca", `Há diferença. Escreva a justificativa (pelo menos ${MOTIVO_MINIMO} letras).`],
  ["tesouraria_motivo_obrigatorio", `Escreva o motivo (pelo menos ${MOTIVO_MINIMO} letras).`],
  ["quebra_ja_recebida", "O título de quebra deste caixa já foi recebido. Para reabrir, cancele-o antes em Contas a Receber; concluir de novo pode gerar outra cobrança."],
  ["tesouraria_so_pela_funcao", "A conferência agora é feita na tela Conferência da Tesouraria."],
  ["tesouraria_regra_invalida", "Não foi possível mudar a regra. Recarregue a página."],
  ["correcao_desligada", "A empresa não permite corrigir a forma. Ligue em Parâmetros do caixa."],
  ["correcao_motivo_obrigatorio", `Escreva o motivo (pelo menos ${MOTIVO_MINIMO} letras).`],
  ["correcao_venda_ja_mudou", "Esta venda mudou enquanto a tela estava aberta. Atualize e confira de novo."],
  ["correcao_caixa_ja_conferido", "O caixa desta venda já foi conferido. Reabra a conferência para corrigir."],
  ["correcao_forma_invalida", "Escolha uma forma ativa. Convênio e pontos não podem ser usados na correção."],
  ["correcao_mesma_forma", "A venda já está nessa forma."],
  ["correcao_venda_nao_encontrada", "Venda não encontrada, ou seu usuário não tem acesso."],
  ["forbidden", "Seu usuário não tem acesso à tesouraria."],
  ["permission denied", "Seu usuário não tem acesso à tesouraria."],
];

/** Por que a parcela não pode ser corrigida; a venda aparece na lista com este texto. */
const IMPEDIMENTOS = {
  venda_estornada: "Venda estornada",
  venda_sem_ligacao_com_o_caixa: "Sem ligação com o lançamento do caixa",
  forma_do_ifood: "Pagamento do iFood",
  forma_pontos: "Pago com pontos",
  forma_convenio: "Tem convênio: corrija pela tela Convênio",
  recebida_em_outro_caixa: "Parte recebida em outro caixa",
  troco_em_pagamento_parcial: "Troco descontado de pagamento parcial",
};
export const textoDoImpedimento = (codigo) => (codigo ? IMPEDIMENTOS[codigo] || "Não pode ser corrigida" : "");

export function mensagemDaTesouraria(erro) {
  const texto = String(erro?.message || "");
  const achada = RECUSAS.find(([codigo]) => texto.includes(codigo));
  if (achada) return achada[1];
  const impedimento = Object.keys(IMPEDIMENTOS).find((codigo) => texto.includes(codigo));
  return impedimento ? `${IMPEDIMENTOS[impedimento]}. Não é possível corrigir.` : "Não foi possível concluir. Confira a internet e tente de novo.";
}

async function chamar(supabase, nome, argumentos) {
  const { data, error } = await supabase.rpc(nome, argumentos);
  if (error) throw error;
  return data;
}

/** Lista sem valores. `ausente`: o banco ainda não tem a 401. */
export async function buscarCaixasDaTesouraria(supabase, lojaId, conferidos = false, limite = 60) {
  try {
    return await chamar(supabase, "app_tesouraria_caixas", { p_loja_id: lojaId, p_conferidos: conferidos, p_limite: limite });
  } catch (e) {
    if (funcaoAusente(e)) return { ausente: true, caixas: [], pendentes: 0 };
    throw e;
  }
}
/** `chave`: a mesma nas novas tentativas da mesma contagem, para o banco não gravar duas. */
export const gravarContagem = (supabase, { caixaId, chave, contado }) => chamar(supabase, "app_tesouraria_contar", { p_caixa_id: caixaId, p_chave: chave, p_contado: contado });
export const buscarResultado = (supabase, caixaId) => chamar(supabase, "app_tesouraria_resultado", { p_caixa_id: caixaId });
export const concluirConferencia = (supabase, { caixaId, contagem, proximoFundo, justificativa }) =>
  chamar(supabase, "app_tesouraria_concluir", { p_caixa_id: caixaId, p_contagem: contagem, p_proximo_fundo: proximoFundo ?? null, p_justificativa: justificativa || null });
export const reabrirConferencia = (supabase, { caixaId, motivo }) => chamar(supabase, "app_tesouraria_reabrir", { p_caixa_id: caixaId, p_motivo: motivo });
/** { confere, corrigirForma, mostrarValores }; `null`: o banco ainda não tem a 401. */
export async function buscarRegras(supabase, lojaId) {
  try {
    return await chamar(supabase, "app_tesouraria_regras", { p_loja_id: lojaId });
  } catch (e) {
    if (funcaoAusente(e)) return null;
    throw e;
  }
}
/** `regra`: "corrigirForma" ou "mostrarValores". Devolve as regras como ficaram. */
export const definirRegra = (supabase, lojaId, regra, ligada) => chamar(supabase, "app_tesouraria_definir_regra", { p_loja_id: lojaId, p_regra: regra, p_ligada: ligada });
export const corrigirForma = (supabase, { pagamentoId, posicao, formaAtual, formaId, motivo }) =>
  chamar(supabase, "app_pagamento_corrigir_forma", { p_pagamento_id: pagamentoId, p_posicao: posicao, p_forma_atual: formaAtual, p_forma_id: formaId, p_motivo: motivo });
export const buscarCorrecoes = (supabase, lojaId, antesDe = null) => chamar(supabase, "app_pagamento_correcoes", { p_loja_id: lojaId, p_antes_de: antesDe });

/** Linhas com a diferença (contado menos sistema) e o total, em centavos exatos. */
export function comparar(formas = []) {
  const linhas = formas.map((f) => ({ ...f, diferenca: f.contado == null ? null : (centavos(f.contado) - centavos(f.esperado)) / 100 }));
  const soma = (campo) => linhas.reduce((s, l) => s + centavos(l[campo]), 0) / 100;
  return { linhas, esperado: soma("esperado"), contado: soma("contado"), diferenca: soma("diferenca"), bateu: linhas.every((l) => l.diferenca === 0) };
}

/**
 * Sobra em uma forma e falta em outra: o sinal de venda lançada na forma errada. Cada sobra explica uma falta só:
 * primeiro os pares de mesmo valor, depois o que restou, do maior para o menor.
 * `semExplicacao`: o que continua faltando ou sobrando em cada forma.
 */
export function explicarDiferencas(linhas) {
  const restos = linhas.filter((l) => l.diferenca).map((l) => ({ forma: l.forma, resto: centavos(l.diferenca) }));
  const faltas = restos.filter((r) => r.resto < 0).sort((a, b) => a.resto - b.resto);
  const sobras = restos.filter((r) => r.resto > 0).sort((a, b) => b.resto - a.resto);
  const trocas = [];
  const usar = (f, s) => {
    const valor = Math.min(-f.resto, s.resto);
    f.resto += valor; s.resto -= valor;
    trocas.push({ de: f.forma, para: s.forma, valor: valor / 100 });
  };
  faltas.forEach((f) => { const s = sobras.find((x) => x.resto === -f.resto); if (s) usar(f, s); });
  faltas.forEach((f) => { const s = f.resto && sobras.filter((x) => x.resto > 0).sort((a, b) => b.resto - a.resto)[0]; if (s) usar(f, s); });
  return { trocas, semExplicacao: restos.filter((r) => r.resto).map((r) => ({ forma: r.forma, valor: r.resto / 100 })) };
}
export const trocasProvaveis = (linhas) => explicarDiferencas(linhas).trocas;

/** Parcelas do caixa em linhas; com troca provável, primeiro as que têm exatamente o valor que falta. */
export function parcelasDasVendas(vendas = [], trocas = []) {
  const explica = (p) => trocas.find((t) => t.de === p.forma && centavos(t.valor) === centavos(p.valor));
  return vendas.flatMap((v) => (v.parcelas || []).map((p) => {
    const troca = p.motivo ? null : explica(p);
    return { ...p, chave: `${v.pagamentoId}-${p.posicao}`, venda: v, sugestao: troca?.para || null };
  })).sort((a, b) => Number(!!b.sugestao) - Number(!!a.sugestao));
}
