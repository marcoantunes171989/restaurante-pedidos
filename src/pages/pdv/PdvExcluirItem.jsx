// Confirmação antes de cancelar um item. "Excluir" não apaga ainda: abre o PIN do supervisor por cima.
import ModalCentral from "../../components/ModalCentral.jsx";

const botao = "min-h-11 rounded-xl px-4 text-[13px] font-semibold transition disabled:opacity-60";

export default function PdvExcluirItem({ item, removendo = false, onExcluir, onFechar }) {
  return (
    <ModalCentral
      ariaLabel="Confirmar exclusão"
      titulo="Excluir produto?"
      tamanho="md"
      camada="z-[125]"
      onFechar={onFechar}
      rodape={(
        <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <button type="button" onClick={onFechar} className={`${botao} border border-[var(--pp-border)] bg-white text-[#012E46]`}>
            Cancelar
          </button>
          <button type="button" disabled={removendo} onClick={onExcluir} className={`${botao} bg-[var(--pp-danger)] text-white hover:bg-[#A8183E]`}>
            {removendo ? "Removendo…" : "Excluir"}
          </button>
        </div>
      )}
    >
      <p className="text-sm leading-6 text-[var(--pp-text-body)]">
        Remover <strong className="font-semibold text-[var(--pp-text)]">{item.quantity}x {item.name}</strong> desta conta?
        Exige o PIN de um supervisor e fica registrado na auditoria.
      </p>
    </ModalCentral>
  );
}
