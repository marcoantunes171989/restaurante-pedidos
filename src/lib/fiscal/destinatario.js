// Dados de quem recebe a nota, no formato do formulário do caixa (NOTA_VAZIA em emissaoPdv.js).
const OBRIGATORIOS = [["nome", "razão social"], ["CEP", "CEP"], ["nro", "número"], ["xLgr", "rua"], ["xBairro", "bairro"], ["xMun", "município"], ["UF", "UF"]];
const so = (v) => String(v ?? "").replace(/\D/g, "");

export const municipioIdentificado = (v) => /^\d{7}$/.test(so(v?.cMun));

/** O que falta para a NF-e aceitar o destinatário, em palavras. */
export function faltasDoDestinatario(v = {}) {
  const faltas = OBRIGATORIOS.filter(([k]) => !String(v[k] ?? "").trim() || (k === "CEP" && so(v[k]).length !== 8)).map(([, nome]) => nome);
  return !municipioIdentificado(v) && String(v.xMun ?? "").trim() ? [...faltas, "código do município"] : faltas;
}

/**
 * Resposta da consulta do CNPJ → campos do formulário. Troca TODOS os dados: sobra da empresa anterior (Inscrição Estadual,
 * complemento) iria para a nota da empresa errada. `ieDigitada` = o que o operador escreveu à mão para ESTE CNPJ, e vale mais.
 */
export function destinatarioDaConsulta(dados, { ie = "", ieDigitada = "" } = {}) {
  const c = dados.campos;
  return {
    nome: c.razaoSocial || dados.nome || "", ie: ieDigitada || ie || "", CEP: c.cep || "", xLgr: c.logradouro || "", nro: c.numero || "", xCpl: c.complemento || "",
    xBairro: c.bairro || "", xMun: c.municipio || "", UF: c.uf || "", cMun: c.codigoMunicipioIbge || "", fone: c.telefoneFiscal || "",
  };
}
