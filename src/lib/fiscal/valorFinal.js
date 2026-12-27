// Valor final do produto na NF-e e NFC-e ("preço de gôndola", NT 2026.012 v1.00).
// DESLIGADO: o pacote oficial de schemas ainda não traz estes campos (010i v1.03, de 21/12/2026), e a SEFAZ recusa o que o
// schema não conhece. Quando sair o pacote: instalar em server/fiscal/schemas, conferir nome e ordem dos campos, passar os
// testes e só então mudar VALOR_FINAL_NO_SCHEMA para true. As datas abaixo ligam cada ambiente sozinhas.
export const VALOR_FINAL_NO_SCHEMA = false;

// Implantação por ambiente (NT 2026.012, cronograma). Obrigatório: 15/03/2027 em homologação e 05/04/2027 em produção.
export const INICIO_VALOR_FINAL = Object.freeze({ homologacao: "2027-01-25", producao: "2027-03-15" });

// Simples sem regime regular (1) e MEI (4): IBS e CBS já estão no preço, então o valor final é o próprio valor do item (item 4.3).
const REGIMES_SEM_ACRESCIMO = ["1", "4"];

export function informaValorFinal({ ambiente, crt, data, noSchema = VALOR_FINAL_NO_SCHEMA } = {}) {
  const inicio = INICIO_VALOR_FINAL[ambiente];
  return noSchema === true && !!inicio && REGIMES_SEM_ACRESCIMO.includes(String(crt)) && new Date(data).getTime() >= Date.parse(`${inicio}T00:00:00-03:00`);
}
