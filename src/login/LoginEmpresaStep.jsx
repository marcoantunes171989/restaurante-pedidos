import { useEffect, useRef, useState } from "react";
import { Building2 } from "lucide-react";
import { identificarEmpresaLogin } from "../lib/supabase";
import { normalizarDocumentoFiscal, validarDocumentoFiscal } from "../lib/emitenteFiscalService";
import { mascaraCnpjAlfanumerico, mascaraCpf } from "../lib/masks";
import {
  ProgressoEtapas, CabecalhoEtapa, CampoLogin, BotaoPrincipal, BotaoQr, DivisorOu,
} from "./LoginUi";

const MENSAGEM_ERRO = {
  DOCUMENTO_INVALIDO: "Informe um CNPJ ou CPF válido.",
  NAO_ENCONTRADA: "Não encontramos uma empresa com este documento.",
};

const TIPOS = {
  cnpj: { rotulo: "CNPJ da empresa", placeholder: "00.000.000/0000-00", tamanho: 14, mascara: mascaraCnpjAlfanumerico },
  cpf: { rotulo: "CPF do responsável", placeholder: "000.000.000-00", tamanho: 11, mascara: mascaraCpf },
};

// ════════════════════════════════════════════════════════════
//  Etapa 1 do login: identificar a empresa pelo CNPJ/CPF ANTES do usuário
//  e senha (regra de 06/12/2026). Layout A · Premium Clara: seletor
//  CNPJ | CPF com máscara durante a digitação, "Lembrar esta empresa" e
//  QR Code. A busca (identificarEmpresaLogin) não mudou.
// ════════════════════════════════════════════════════════════
export default function LoginEmpresaStep({ onIdentificada, onQrClick }) {
  const [tipo, setTipo] = useState("cnpj");
  const [documento, setDocumento] = useState("");
  const [tocado, setTocado] = useState(false);
  const [lembrar, setLembrar] = useState(true);
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState("");
  const campoRef = useRef(null);

  useEffect(() => { campoRef.current?.focus(); }, [tipo]);

  const cfg = TIPOS[tipo];
  const completo = documento.length === cfg.tamanho;
  const validacao = completo ? validarDocumentoFiscal(documento) : null;
  const docValido = !!validacao?.valido;
  const erroCampo = erro || ((tocado && completo && !docValido) ? `${tipo === "cnpj" ? "CNPJ" : "CPF"} inválido. Confira os números.` : "");

  function trocarTipo(novo) {
    if (novo === tipo) return;
    setTipo(novo);
    setDocumento("");
    setTocado(false);
    setErro("");
  }

  function aoDigitar(e) {
    let v = normalizarDocumentoFiscal(e.target.value);
    if (tipo === "cpf") v = v.replace(/\D/g, "");
    setDocumento(v.slice(0, cfg.tamanho));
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
      setErro(MENSAGEM_ERRO[r.error] || "Não foi possível conferir o documento agora. Tente novamente.");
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
        titulo={<>Qual é a sua <span className="text-[#F38525]">empresa</span>?</>}
        apoio="Informe o documento cadastrado no Pedido Prime para localizarmos o seu ambiente."
      />

      {/* Seletor CNPJ | CPF (controle segmentado) */}
      <div role="radiogroup" aria-label="Tipo de documento" className="mb-5 grid grid-cols-2 rounded-[14px] bg-[#F0F2F5] p-1">
        {Object.keys(TIPOS).map((t) => {
          const ativo = t === tipo;
          return (
            <button
              key={t} type="button" role="radio" aria-checked={ativo}
              onClick={() => trocarTipo(t)}
              className={`h-10 rounded-[11px] text-[13.5px] font-semibold uppercase tracking-wide transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#012E46] ${ativo ? "bg-white text-[#012E46] shadow-[0_1px_2px_rgba(1,46,70,0.08),0_2px_8px_rgba(1,46,70,0.06)]" : "bg-transparent text-[#6B7A8B] hover:text-[#012E46]"}`}
            >
              {t}
            </button>
          );
        })}
      </div>

      <CampoLogin
        ref={campoRef}
        id="login-empresa-documento"
        data-testid="login-empresa-documento"
        label={cfg.rotulo}
        Icone={Building2}
        inputMode={tipo === "cpf" ? "numeric" : "text"}
        autoCapitalize="characters"
        spellCheck={false}
        placeholder={cfg.placeholder}
        value={cfg.mascara(documento)}
        onChange={aoDigitar}
        onBlur={() => setTocado(true)}
        erro={erroCampo}
        valido={docValido && !erro}
        mensagemValida={docValido && !erro ? "Documento válido. Toque em Continuar." : ""}
        ajuda="A máscara é aplicada automaticamente enquanto você digita."
        className="tabular-nums tracking-[0.04em]"
      />

      <label className="mt-4 flex min-h-[40px] cursor-pointer select-none items-center gap-3 text-[13.5px] font-medium text-[#3D4B5A]">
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
