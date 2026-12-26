import { useEffect, useState } from "react";
import { QRScannerModal as LeitorQrModal } from "../components/QRScanner";
import { lerLoginQRTexto as interpretarQrDoLogin } from "../lib/loginQr";
import { loginPorQrLiberado, logoutSupabaseAuth as encerrarSessaoSupabase } from "../lib/supabase";
import { usandoSupabaseAuth as supabaseAuthEstaAtivo } from "../lib/authMode";
import { lerEmpresaLembrada, salvarEmpresaLembrada, limparEmpresaLembrada } from "../lib/lembrarEmpresaLogin";
import LoginEmpresaStep from "./LoginEmpresaStep";
import EtapaUsuarioESenha from "./LoginForm";
import RodapeDoLogin from "./LoginFooter";
import { AvisoManutencaoLogin } from "../components/TelaManutencao";
import { FORM } from "./content";

const FONTE_LOGIN = "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif";

// Chaves de sessionStorage que "Voltar ao site" apaga para "/" não restaurar a tela anterior.
const CHAVES_SESSAO_DO_LOGIN = ["pp_sessao_ativa", "pp_sessao_email", "pp_restore_once", "pp_pos_login_redirect"];

// Atraso curto para o campo existir no DOM antes de receber o foco depois do QR.
const ATRASO_FOCO_APOS_QR_MS = 50;

// Espera antes de perguntar de novo se a empresa libera o QR, quando a consulta falha.
const ESPERA_NOVA_CONSULTA_QR_MS = 3000;

/**
 * Trava a tela de login enquanto ela está aberta: sem arrastar, sem efeito
 * elástico e sem zoom. O iOS ignora "user-scalable=no", então o gesto de
 * pinça é barrado aqui. O resto do sistema não é afetado.
 */
function useTelaDeLoginTravada() {
  useEffect(() => {
    const raiz = document.documentElement;
    raiz.classList.add("pp-login-travada");
    const barrar = (evento) => evento.preventDefault();
    const barrarPinca = (evento) => {
      if (evento.touches && evento.touches.length > 1) evento.preventDefault();
    };
    document.addEventListener("gesturestart", barrar, { passive: false });
    document.addEventListener("gesturechange", barrar, { passive: false });
    document.addEventListener("touchmove", barrarPinca, { passive: false });
    return () => {
      raiz.classList.remove("pp-login-travada");
      document.removeEventListener("gesturestart", barrar);
      document.removeEventListener("gesturechange", barrar);
      document.removeEventListener("touchmove", barrarPinca);
    };
  }, []);
}

/** Limpa a sessão local e o JWT para a home não restaurar a tela anterior. */
async function sairParaOSite() {
  try { CHAVES_SESSAO_DO_LOGIN.forEach((chave) => sessionStorage.removeItem(chave)); } catch { /* storage indisponível: segue para a home */ }
  if (supabaseAuthEstaAtivo()) {
    try {
      await encerrarSessaoSupabase();
    } catch {
      /* sem sessão para encerrar */
    }
  }
  window.location.href = "/";
}

/** Moldura do tema claro: data-theme fica num ANCESTRO de .tema-claro-area (o seletor de src/index.css pede nós distintos). */
function TemaClaro({ children }) {
  return <div data-theme="light">{children}</div>;
}

// ────────────────────────────────────────────────────────────
//  Tela de login: uma coluna só, igual no celular, tablet e computador.
//  Nome do sistema, uma etapa por vez (empresa, depois usuário e senha),
//  ajuda e volta ao site. A autenticação e a sessão vêm de
//  RestaurantePedidoApp (login/setLoginForm/message).
// ────────────────────────────────────────────────────────────
export default function LoginPage({ loginForm, setLoginForm, login, message, dbReady = true, statusSistema = null }) {
  const [leitorQrAberto, setLeitorQrAberto] = useState(false);
  // Empresa identificada por CNPJ na etapa 1, lembrada neste aparelho
  // (lembrarEmpresaLogin.js). O empresaId viaja junto do usuário/senha para o
  // App conferir, após o login, que a conta pertence mesmo a essa empresa.
  const [empresa, setEmpresa] = useState(() => lerEmpresaLembrada());

  // QR Code é parâmetro da empresa (padrão: Não). Guarda o documento liberado,
  // para a resposta de uma empresa não valer para outra.
  const [documentoComQr, setDocumentoComQr] = useState(null);
  const documento = empresa?.documento || null;
  useEffect(() => {
    let ativo = true;
    let espera;
    const consultar = (podeRepetir) => loginPorQrLiberado(documento).then((liberado) => {
      if (!ativo) return;
      if (liberado === null && podeRepetir) espera = setTimeout(() => consultar(false), ESPERA_NOVA_CONSULTA_QR_MS);
      else setDocumentoComQr(liberado ? documento : null);
    });
    if (documento) consultar(true);
    return () => { ativo = false; clearTimeout(espera); };
  }, [documento]);
  const qrLiberado = Boolean(documento) && documentoComQr === documento;

  useTelaDeLoginTravada();

  // Mantém o empresaId do formulário igual ao da empresa escolhida.
  useEffect(() => {
    if (empresa && loginForm.empresaId !== empresa.id) {
      setLoginForm((anterior) => ({ ...anterior, empresaId: empresa.id }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresa]);

  // "Lembrar neste aparelho": marcado guarda a empresa e a próxima visita já
  // abre na etapa 2; desmarcado vale só para esta visita.
  function aoIdentificarEmpresa(escolhida, { lembrar = true } = {}) {
    if (lembrar) salvarEmpresaLembrada(escolhida);
    else limparEmpresaLembrada();
    setEmpresa(escolhida);
  }

  // Aviso que já estava na tela quando a pessoa pediu para trocar de empresa:
  // vale para a empresa anterior, então não segura a etapa nem reaparece.
  const [avisoDescartado, setAvisoDescartado] = useState(null);
  const aviso = message === avisoDescartado ? null : message;

  function aoTrocarEmpresa() {
    setAvisoDescartado(message);
    limparEmpresaLembrada();
    setEmpresa(null);
    setLoginForm((anterior) => ({ ...anterior, empresaId: null }));
  }

  // Quando uma sessão existente cai (expirou, foi revogada, F5 sem conexão...)
  // o App manda uma mensagem explicando. Aí vai direto às credenciais, mesmo
  // sem empresa lembrada: a etapa do CNPJ não tem onde exibir o aviso, e
  // pedir o CNPJ de novo não faz sentido para quem só perdeu a sessão.
  const temMensagem = Boolean(aviso && aviso.text);
  const etapa = empresa || temMensagem ? 2 : 1;

  const abrirLeitorQr = () => setLeitorQrAberto(true);

  // O QR traz só o usuário (nunca a senha): preenche o campo e a pessoa
  // digita a senha. Mescla para preservar a empresa escolhida.
  function aoLerQr(texto) {
    setLeitorQrAberto(false);
    const lido = interpretarQrDoLogin(texto);
    if (!lido) return;
    setLoginForm((anterior) => ({ ...anterior, usuario: lido.usuario, password: "" }));
    const focarCampo = () => {
      try {
        document.getElementById("login-senha")?.focus();
      } catch {
        /* campo ausente: sem foco */
      }
    };
    setTimeout(focarCampo, ATRASO_FOCO_APOS_QR_MS);
  }

  return (
    <TemaClaro>
      <div
        className="pp-login-shell tema-claro-area flex h-dvh w-full flex-col overflow-hidden text-[#012E46]"
        style={{ fontFamily: FONTE_LOGIN, backgroundColor: "#FFFFFF", boxSizing: "border-box", margin: 0 }}
      >
        {/* A página fica fixa; só esta coluna rola, se a tela for muito baixa. */}
        <main
          className="pp-login-main flex min-h-0 w-full flex-1 flex-col items-center overflow-y-auto overscroll-contain px-6"
          style={{
            paddingTop: "calc(env(safe-area-inset-top) + 1.5rem)",
            paddingBottom: "calc(env(safe-area-inset-bottom) + 1.5rem)",
          }}
        >
          {/* my-auto centraliza na altura sem cortar o topo quando precisa rolar. */}
          <div className="my-auto flex w-full max-w-[380px] shrink-0 flex-col">
            <p className="mb-8 text-center text-[20px] font-semibold text-[#012E46]">{FORM.marca}</p>

            <AvisoManutencaoLogin status={statusSistema} />

            {/* key = etapa: a troca de etapa ganha a transição pp-anim-up. */}
            <div key={etapa} className="pp-anim-up">
              {etapa === 2 ? (
                <EtapaUsuarioESenha
                  message={aviso}
                  login={login}
                  setLoginForm={setLoginForm}
                  loginForm={loginForm}
                  dbReady={dbReady}
                  onQrClick={qrLiberado ? abrirLeitorQr : undefined}
                  empresa={empresa}
                  onTrocarEmpresa={aoTrocarEmpresa}
                />
              ) : (
                <LoginEmpresaStep onIdentificada={aoIdentificarEmpresa} />
              )}
            </div>

            <RodapeDoLogin onVoltar={sairParaOSite} />
          </div>
        </main>
      </div>

      {leitorQrAberto && <LeitorQrModal modo="login" onSucesso={aoLerQr} onCancelar={() => setLeitorQrAberto(false)} />}
    </TemaClaro>
  );
}
