// Fonte dos relatórios impressos: Inter, a mesma das telas. A janela de impressão é um documento
// novo e não herda a fonte do sistema, por isso ela vai embutida no HTML. É carregada uma vez, ao
// abrir o sistema: na hora de imprimir não depende de internet. Se não carregou, sai em Segoe UI.
// Não vale para DANFE nem cupom térmico.
let estilo = "";
import("../assets/inter-latin.woff2?inline")
  .then((fonte) => { estilo = `<style>@font-face{font-family:'Inter';font-weight:100 900;src:url(${fonte.default}) format('woff2')}</style>`; })
  .catch(() => {});

export const estiloFonteImpressao = () => estilo;
