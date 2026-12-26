import { useEffect, useRef, useState } from "react";
import { Building2 } from "lucide-react";
import { identificarEmpresaLogin } from "../lib/supabase";
import { normalizarDocumentoFiscal, validarDocumentoFiscal } from "../lib/emitenteFiscalService";
import { mascaraCnpjAlfanumerico } from "../lib/masks";
import { CabecalhoEtapa, CaixaLembrar, CampoLogin, BotaoPrincipal } from "./LoginUi";
import { FORM as TEXTOS, VALIDACAO } from "./content";

const MENSAGEM_ERRO = {
  DOCUMENTO_INVALIDO: "Informe um CNPJ válido.",
  NAO_ENCONTRADA: "Não encontramos uma empresa com este CNPJ.",
};

const TAMANHO_CNPJ = 14;

// ════════════════════════════════════════════════════════════
//  Etapa 1 do login: identificar a empresa pelo CNPJ ANTES do usuário
//  e senha (regra de 06/12/2026). Só CNPJ (pedido de 22/12/2026), com
//  máscara durante a digitação e "Lembrar neste aparelho". O botão fica
//  sempre ativo: ao tocar, o campo diz o que falta.
// ════════════════════════════════════════════════════════════
export default function LoginEmpresaStep({ onIdentificada }) {
  const [documento, setDocumento] = useState("");
  const [tocado, setTocado] = useState(false);
  const [jaTentou, setJaTentou] = useState(false);
  const [lembrar, setLembrar] = useState(true);
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState("");
  const campoRef = useRef(null);

  useEffect(() => { campoRef.current?.focus(); }, []);

  const completo = documento.length === TAMANHO_CNPJ;
  const docValido = completo && !!validarDocumentoFiscal(documento)?.valido;

  // Incompleto só é cobrado depois de tocar em Continuar; inválido, ao sair do campo.
  let erroCampo = erro;
  if (!erroCampo && jaTentou && !completo) erroCampo = VALIDACAO.cnpjIncompleto;
  if (!erroCampo && (tocado || jaTentou) && completo && !docValido) erroCampo = VALIDACAO.cnpjInvalido;

  function aoDigitar(e) {
    setDocumento(normalizarDocumentoFiscal(e.target.value).slice(0, TAMANHO_CNPJ));
    setErro("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setJaTentou(true);
    if (!docValido || buscando) {
      campoRef.current?.focus();
      return;
    }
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
    <form onSubmit={handleSubmit} autoComplete="off" noValidate className="pp-login-etapa flex flex-col">
      <CabecalhoEtapa titulo={TEXTOS.tituloEmpresa} subtitulo={TEXTOS.subtituloEmpresa} />

      <CampoLogin
        ref={campoRef}
        id="login-empresa-documento"
        data-testid="login-empresa-documento"
        label="CNPJ"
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
        className="tabular-nums tracking-[0.04em]"
      />

      <div className="mt-3">
        <CaixaLembrar id="login-lembrar-empresa" marcada={lembrar} aoMudar={setLembrar}>
          {TEXTOS.lembrarEmpresa}
        </CaixaLembrar>
      </div>

      <div className="pp-login-acoes mt-5 flex flex-col gap-3">
        <BotaoPrincipal carregando={buscando} textoCarregando={TEXTOS.botaoBuscando}>
          {TEXTOS.botaoContinuar}
        </BotaoPrincipal>
      </div>
    </form>
  );
}
