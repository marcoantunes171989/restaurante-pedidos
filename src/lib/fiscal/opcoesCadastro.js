// Listas de opções fiscais usadas nos cadastros normalizados (migration 081).
export const UNIDADES_FISCAIS = ["UN - Unidade", "KG - Quilograma", "L - Litro", "PC - Pacote", "CX - Caixa", "DZ - Dúzia"];

export const ORIGENS_FISCAIS = ["0 - Nacional", "1 - Estrangeira (importação direta)", "2 - Estrangeira (mercado interno)", "3 - Nacional (>40% importação)", "5 - Nacional (<40% importação)"];

export const CST_ICMS = ["00 - Tributada integralmente", "10 - Tributada com ST", "20 - Com redução de base", "40 - Isenta", "41 - Não tributada", "60 - ICMS cobrado por ST", "90 - Outras"];

export const CSOSN_ICMS = ["101 - Tributada com permissão de crédito", "102 - Tributada sem permissão de crédito", "103 - Isenção do ICMS (faixa de receita)", "300 - Imune", "400 - Não tributada pelo Simples", "500 - ICMS cobrado por ST", "900 - Outros"];

export const CST_PIS_COFINS = ["01 - Operação Tributável (alíquota básica)", "02 - Operação Tributável (alíquota diferenciada)", "04 - Tributável (monofásica, alíquota zero)", "06 - Tributável (alíquota zero)", "07 - Operação Isenta", "08 - Operação sem incidência", "09 - Operação com suspensão", "49 - Outras operações de saída", "99 - Outras operações"];

export const CST_IPI = ["50 - Saída tributada", "51 - Saída tributável (alíquota zero)", "52 - Saída isenta", "53 - Saída não tributada", "54 - Saída imune", "55 - Saída com suspensão", "99 - Outras saídas"];
