import { CampoTexto } from "../Prime";
import { operadorPorCodigo } from "../../lib/caixaControle.js";

// Identificação do operador no caixa: código + senha. O nome aparece assim que o código é reconhecido,
// para quem digita ver quem é. A senha é conferida pelo banco (nunca fica no navegador).
export default function CredenciaisOperador({ operadores = [], valor, onChange, rotulo = "Operador", autoFocus = false }) {
  const { codigo = "", senha = "" } = valor || {};
  const achado = operadorPorCodigo(operadores, codigo);
  return (
    <div className="space-y-3" data-testid="credenciais-operador">
      <CampoTexto rotulo={`${rotulo} — código *`} value={codigo} autoComplete="off" autoFocus={autoFocus} placeholder="Ex.: 001"
        onChange={(e) => onChange({ codigo: e.target.value, senha })} />
      <p className="-mt-1 text-[12px] text-[var(--pp-text-muted,#667085)]" aria-live="polite" data-testid="nome-operador">
        {!codigo.trim() ? "Digite o código do operador." : achado ? `Operador: ${achado.nome}` : "Código não encontrado entre os operadores ativos."}
      </p>
      <CampoTexto rotulo="Senha do operador *" type="password" value={senha} autoComplete="off" placeholder="Senha"
        onChange={(e) => onChange({ codigo, senha: e.target.value })} />
    </div>
  );
}
