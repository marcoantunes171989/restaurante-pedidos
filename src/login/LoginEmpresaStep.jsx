import { useState } from "react";
import { LogoPP } from "../components/BrandLogo";
import { IconSpinner, IconAlerta } from "../components/PrimeIcons";
import CampoDocumentoFiscal from "../components/CampoDocumentoFiscal";
import { identificarEmpresaLogin } from "../lib/supabase";
import { normalizarDocumentoFiscal, validarDocumentoFiscal } from "../lib/emitenteFiscalService";

const CAMPO_CLS = "box-border min-h-[44px] w-full rounded-[11px] border bg-[var(--login-surface)] px-4 text-[15px] text-[var(--login-text-primary)] caret-[var(--login-primary)] outline-none transition placeholder:text-[var(--login-text-secondary)]/60 border-[var(--login-border)] focus:border-[#C9C3B9] focus:shadow-[0_0_0_3px_rgba(45,52,54,0.05)]";

const MENSAGEM_ERRO = {
  DOCUMENTO_INVALIDO: "Informe um CNPJ ou CPF válido.",
  NAO_ENCONTRADA: "Não encontramos nenhuma empresa com esse CNPJ/CPF no Pedido Prime.",
};

// ════════════════════════════════════════════════════════════
//  Primeira etapa do login (pedido do usuário, 06/12/2026): identificar a
//  empresa pelo CNPJ/CPF ANTES de mostrar e-mail/senha — assim o sistema
//  (e o próprio usuário) sabe em qual estabelecimento ele vai entrar. Só
//  depois de uma empresa ativa ser encontrada é que a etapa de credenciais
//  (LoginForm) aparece, já identificada (ver LoginPage).
// ════════════════════════════════════════════════════════════
export default function LoginEmpresaStep({ onIdentificada }) {
  const [documento, setDocumento] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState("");

  const docValidacao = documento ? validarDocumentoFiscal(documento) : null;
  const docValido = !!docValidacao?.valido;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!docValido || buscando) return;
    setBuscando(true);
    setErro("");
    const r = await identificarEmpresaLogin(documento);
    setBuscando(false);
    if (!r.ok) {
      setErro(MENSAGEM_ERRO[r.error] || "Não foi possível conferir o CNPJ agora. Tente novamente.");
      return;
    }
    if (r.empresa.ativo === false) {
      setErro("Esta empresa está inativa no Pedido Prime. Fale com o suporte.");
      return;
    }
    if (r.empresa.licencaBloqueada) {
      setErro("A licença desta empresa está suspensa. Fale com o suporte para reativar.");
      return;
    }
    onIdentificada({ ...r.empresa, documento: normalizarDocumentoFiscal(documento) });
  }

  return (
    <div className="pp-anim-up relative w-full max-w-[390px] shrink-0">
      <form onSubmit={handleSubmit} autoComplete="off" noValidate className="relative flex flex-col gap-3.5 bg-transparent p-1 sm:p-2">
        <div className="mb-2 text-left">
          <div className="mb-8 flex h-11 items-center md:hidden"><LogoPP size={42} /></div>
          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#F38525]">Área administrativa</span>
          <h1 className="font-display mt-2 text-[1.65rem] font-extrabold tracking-[-0.025em] text-[#012E46]">
            Qual é a sua <span className="text-[#F38525]">empresa</span>?
          </h1>
          <p className="mt-2 text-sm leading-6 text-[var(--login-text-secondary)]">
            Informe o CNPJ ou CPF cadastrado no Pedido Prime para continuar.
          </p>
        </div>

        <div>
          <label htmlFor="login-empresa-documento" className="mb-1.5 block text-[13px] font-semibold text-[var(--login-text-primary)]">CNPJ ou CPF da empresa</label>
          <CampoDocumentoFiscal
            id="login-empresa-documento"
            testId="login-empresa-documento"
            value={documento}
            onChange={setDocumento}
            autoFocus
            className={CAMPO_CLS}
          />
        </div>

        {erro && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-[var(--login-error)]/25 bg-[var(--login-error-soft)] p-3 text-sm">
            <span className="mt-0.5 shrink-0 text-[var(--login-error)]"><IconAlerta /></span>
            <span className="font-semibold text-[var(--login-error)]">{erro}</span>
          </div>
        )}

        <button type="submit" disabled={buscando || !docValido}
          className="mt-1 flex h-[46px] w-full items-center justify-center gap-2 rounded-[11px] btn-petroleo px-5 text-sm font-bold text-white shadow-[0_10px_24px_rgba(1,46,70,0.16)] transition duration-200 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--login-primary)] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-70 disabled:hover:translate-y-0">
          {buscando ? <><IconSpinner /> Verificando...</> : "Continuar"}
        </button>
      </form>
    </div>
  );
}
