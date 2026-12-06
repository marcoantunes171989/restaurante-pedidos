import { mascaraDocumentoFiscal } from "../lib/masks";
import { normalizarDocumentoFiscal, validarDocumentoFiscal } from "../lib/emitenteFiscalService";

/**
 * Campo PADRÃO de CPF/CNPJ do sistema (pedido do usuário, 06/12/2026):
 * máscara automática ao digitar — 000.000.000-00 (CPF) ou 00.000.000/0000-00
 * (CNPJ, incl. alfanumérico, regra da Receita vigente a partir de 2026) — e
 * validação do dígito verificador, com aviso ✓/✕ discreto abaixo do campo.
 * Mesmo padrão que já existia só no cadastro da loja (LojaCadastroModal.jsx),
 * agora extraído aqui pra ser reaproveitado em qualquer tela do sistema que
 * peça CPF/CNPJ, sem duplicar a lógica de máscara/validação em cada uma.
 *
 * `value`/`onChange` trafegam o valor CANÔNICO (sem máscara, maiúsculo —
 * ver normalizarDocumentoFiscal): quem guarda o estado nunca lida com o
 * texto formatado, só a tela mostra formatado.
 */
export default function CampoDocumentoFiscal({
  value = "",
  onChange,
  id,
  testId = "campo-documento-fiscal",
  label,
  obrigatorio = false,
  placeholder = "000.000.000-00 ou 00.000.000/0000-00",
  className = "min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold tabular-nums text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)]",
  labelClassName = "mb-1 block text-[11px] font-semibold text-[var(--pp-text-muted)]",
  mostrarValido = true,
  avisoClassName = "mt-1 block text-[11px] font-semibold",
  ...rest
}) {
  const docNorm = normalizarDocumentoFiscal(value);
  const validacao = docNorm ? validarDocumentoFiscal(docNorm) : null;
  const invalido = !!validacao && !validacao.valido;
  const corInvalida = "text-[var(--pp-danger)]";
  const corValida = "text-[var(--pp-success-text)]";

  const input = (
    <input
      id={id}
      data-testid={testId}
      value={mascaraDocumentoFiscal(value)}
      onChange={(e) => onChange?.(normalizarDocumentoFiscal(e.target.value).slice(0, 14))}
      placeholder={placeholder}
      autoComplete="off"
      aria-invalid={invalido || undefined}
      className={invalido ? `${className} border-[var(--pp-danger)] focus:border-[var(--pp-danger)]` : className}
      {...rest}
    />
  );
  const aviso = invalido
    ? <span role="alert" className={`${avisoClassName} ${corInvalida}`}>✕ {validacao.motivo}</span>
    : (mostrarValido && validacao?.valido ? <span className={`${avisoClassName} ${corValida}`}>✓ {validacao.motivo}</span> : null);

  // Sem `label` (texto visível), não envolve num <label> — a tela já cuida do próprio
  // rótulo (ex.: aria-label num grid de campos lado a lado, como EntregaNfceConfig.jsx).
  if (!label) {
    return <>{input}{aviso}</>;
  }
  return (
    <label className="block" htmlFor={id}>
      <span className={labelClassName}>{label}{obrigatorio ? " *" : ""}</span>
      {input}
      {aviso}
    </label>
  );
}
