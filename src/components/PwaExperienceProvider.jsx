import PwaUpdateBanner from "./PwaUpdateBanner";

/**
 * PwaExperienceProvider — montado uma única vez na raiz (src/main.jsx).
 * Renderiza só o aviso de atualização (standalone). O convite de
 * instalação ("Tenha o Pedido Prime como aplicativo") foi removido por
 * decisão do usuário — ver PwaExperienceDialog.jsx/usePwaEnvironment.js/
 * usePwaPromptTimer.js, que ficaram sem uso.
 */
export default function PwaExperienceProvider({ swAtivado = false }) {
  return <PwaUpdateBanner swAtivado={swAtivado} />;
}
