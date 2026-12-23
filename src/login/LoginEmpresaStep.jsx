import { useEffect, useRef, useState } from "react";
import { Building2 } from "lucide-react";
import { identificarEmpresaLogin } from "../lib/supabase";
import { normalizarDocumentoFiscal, validarDocumentoFiscal } from "../lib/emitenteFiscalService";
import { mascaraCnpjAlfanumerico } from "../lib/masks";
import {
  ProgressoEtapas, CabecalhoEtapa, CampoLogin, BotaoPrincipal, BotaoQr, DivisorOu,
} from "./LoginUi";

const MENSAGEM_ERRO = {
  DOCUMENTO_INVALIDO: "Informe um CNPJ válido.",
  NAO_ENCONTRADA: "Não encontramos uma empresa com este CNPJ.",
};

const TAMANHO_CNPJ = 14;

// ════════════════════════════════════════════════════════════
//  Etapa 1 do login: identificar a empresa pelo CNPJ ANTES do usuário
//  e senha (regra de 06/12/2026). Só CNPJ (pedido de 22/12/2026), com
//  máscara durante a digitação, "Lembrar esta empresa" e QR Code.
// ════════════════════════════════════════════════════════════
export default function LoginEmpresaStep({ onIdentificada, onQrClick }) {
  const [documento, setDocumento] = useState("");
  const [tocado, setTocado] = useState(false);
  const [lembrar, setLembrar] = useState(true);
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState("");
  const campoRef = useRef(null);

  useEffect(() => { campoRef.current?.focus(); }, []);

  const completo = documento.length === TAMANHO_CNPJ;
  const validacao = completo ? validarDocumentoFiscal(documento) : null;
  const docValido = !!validacao?.valido;
  const erroCampo = erro || ((tocado && completo && !docValido) ? "CNPJ inválido. Confira os números." : "");

  function aoDigitar(e) {
    setDocumento(normalizarDocumentoFiscal(e.target.value).slice(0, TAMANHO_CNPJ));
    setErro("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setTocado(true);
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
    onIdentificada?.({ ...r.empresa, documento: normalizarDocumentoFiscal(documento) }, { lembrar });
  }

  return (
    <form onSubmit={handleSubmit} autoComplete="off" noValidate className="pp-login-etapa flex flex-1 flex-col">
      <ProgressoEtapas etapa={1} />
      <CabecalhoEtapa
        eyebrow="Área administrativa"
        titulo="Qual é a sua empresa?"
        apoio="Informe o CNPJ cadastrado no Pedido Prime para localizarmos o seu ambiente."
      />

      <CampoLogin
        ref={campoRef}
        id="login-empresa-documento"
        data-testid="login-empresa-documento"
        label="CNPJ da empresa"
        Icone={Building2}
        inputMode="text"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder="00.000.000/0000-00"
        value={mascaraCnpjAlfanumerico(documento)}
        onChange={aoDigitar}
        onBlur={() => setTocado(true)}
        erro={erroCampo}
        valido={docValido && !erro}
        mensagemValida={docValido && !erro ? "CNPJ válido. Toque em Continuar." : ""}
        ajuda="A máscara é aplicada automaticamente enquanto você digita."
        className="tabular-nums tracking-[0.04em]"
      />

      <label className="mt-4 flex min-h-[40px] cursor-pointer select-none items-center gap-3 text-[13px] font-medium text-[#3D4B5A]">
        <input
          type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)}
          className="h-[18px] w-[18px] shrink-0 rounded accent-[#012E46] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46]"
        />
        Lembrar esta empresa neste aparelho
      </label>

      <div className="pp-login-acoes mt-auto flex flex-col gap-3 pt-6 md:mt-5 md:pt-0">
        <BotaoPrincipal carregando={buscando} textoCarregando="Buscando empresa…" disabled={!docValido}>
          Continuar
        </BotaoPrincipal>
        {onQrClick && (
          <>
            <DivisorOu />
            <BotaoQr onClick={onQrClick}>Acessar com QR Code</BotaoQr>
          </>
        )}
      </div>
    </form>
  );
}
