// Preço que o cliente viu, para a impressão (NT 2026.010 v1.10 e manual do DANFE NFC-e v6.1). Quando IBS, CBS e IS somam "por fora"
// (vNFTot maior que vNF), o vProd do XML vai sem eles: o valor comercial do item é o vProd mais os tributos do próprio item.
const bloco = (xml, n) => (new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`).exec(xml || "") || [])[1] || "";
const valor = (xml, n) => Number((new RegExp(`<${n}>([^<]+)</${n}>`).exec(xml || "") || [])[1] || 0);

export function tributosPorFora(totalXml) {
  const vNFTot = valor(totalXml, "vNFTot");
  return vNFTot > 0 ? Math.max(0, Math.round((vNFTot - valor(bloco(totalXml, "ICMSTot"), "vNF")) * 100) / 100) : 0;
}

/** { vUnCom, vProd } do item como o cliente viu. `porFora`: a nota soma os tributos no total (tributosPorFora > 0). */
export function precoComercialDoItem(detXml, porFora) {
  const prod = bloco(detXml, "prod"), imp = bloco(detXml, "imposto");
  const vUnCom = valor(prod, "vUnComFinal") || valor(prod, "vUnCom"), vProd = valor(prod, "vProdFinal") || valor(prod, "vProd");
  if (!porFora || valor(prod, "vProdFinal")) return { vUnCom, vProd };
  const g = bloco(bloco(imp, "IBSCBS"), "gIBSCBS"), mono = bloco(imp, "gIBSCBSMono");
  const tributos = valor(g, "vIBS") + valor(bloco(g, "gCBS"), "vCBS") + valor(mono, "vTotIBSMonoItem") + valor(mono, "vTotCBSMonoItem") + valor(bloco(imp, "IS"), "vIS");
  const total = Math.round((vProd + tributos) * 100) / 100;
  return { vUnCom: total / (valor(prod, "qCom") || 1), vProd: total };
}
