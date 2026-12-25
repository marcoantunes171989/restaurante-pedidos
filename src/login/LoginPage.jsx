import { useEffect, useState } from "react";
import { QRScannerModal as LeitorQrModal } from "../components/QRScanner";
import { lerLoginQRTexto as interpretarQrDoLogin } from "../lib/loginQr";
import { loginPorQrLiberado, logoutSupabaseAuth as encerrarSessaoSupabase } from "../lib/supabase";
import { usandoSupabaseAuth as supabaseAuthEstaAtivo } from "../lib/authMode";
import { lerEmpresaLembrada, salvarEmpresaLembrada, limparEmpresaLembrada } from "../lib/lembrarEmpresaLogin";
import PainelDaMarca from "./LoginBrandPanel";
import LoginEmpresaStep from "./LoginEmpresaStep";
import EtapaUsuarioESenha from "./LoginForm";
import RodapeDoLogin from "./LoginFooter";
import { AvisoManutencaoLogin } from "../components/TelaManutencao";
import { linkWhatsappConsultor as linkDoConsultor } from "../config/contato";
import { FORM } from "./content";

const LINK_SUPORTE = linkDoConsultor("Olá! Preciso de ajuda para acessar minha conta no Pedido Prime.");

const FONTE_LOGIN = "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif";
const CLASSE_LINK_SUPORTE_DESKTOP =
  "rounded font-semibold text-[#012E46] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46]";
const CLASSE_LINK_SUPORTE_CELULAR = "font-semibold text-[#012E46] hover:underline";

// Chaves de sessionStorage que "Voltar ao site" apaga para "/" não restaurar a tela anterior.
const CHAVES_SESSAO_DO_LOGIN = ["pp_sessao_ativa", "pp_sessao_email", "pp_restore_once", "pp_pos_login_redirect"];

// Atraso curto para o campo existir no DOM antes de receber o foco depois do QR.
const ATRASO_FOCO_APOS_QR_MS = 50;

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

/** Link "Falar com o suporte" (WhatsApp do consultor). */
function LinkSuporte({ className }) {
  return (
    <a href={LINK_SUPORTE} target="_blank" rel="noopener noreferrer" className={className}>
      {FORM.falarSuporte}
    </a>
  );
}

// ────────────────────────────────────────────────────────────
//  Tela de login: marca + autenticação em duas etapas (empresa, depois
//  usuário e senha). A autenticação e a sessão vêm de RestaurantePedidoApp
//  (login/setLoginForm/message), sem mudar o contrato.
//  Desktop/tablet: duas colunas. Celular: coluna única, formulário primeiro.
// ────────────────────────────────────────────────────────────
export default function LoginPage({ loginForm, setLoginForm, login, message, dbReady = true, statusSistema = null }) {
  const [leitorQrAberto, setLeitorQrAberto] = useState(false);
  // Empresa identificada por CNPJ/CPF na etapa 1, lembrada neste aparelho
  // (lembrarEmpresaLogin.js). O empresaId viaja junto do usuário/senha para o
  // App conferir, após o login, que a conta pertence mesmo a essa empresa.
  const [empresa, setEmpresa] = useState(() => lerEmpresaLembrada());

  // QR Code é parâmetro da empresa (padrão: Não). Guarda o documento liberado,
  // para a resposta de uma empresa não valer para outra.
  const [documentoComQr, setDocumentoComQr] = useState(null);
  const documento = empresa?.documento || null;
  useEffect(() => {
    let ativo = true;
    if (documento) loginPorQrLiberado(documento).then((liberado) => { if (ativo) setDocumentoComQr(liberado ? documento : null); });
    return () => { ativo = false; };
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

  // "Lembrar esta empresa neste aparelho": marcado guarda a empresa e a
  // próxima visita já abre na etapa 2; desmarcado vale só para esta visita.
  function aoIdentificarEmpresa(escolhida, { lembrar = true } = {}) {
    if (lembrar) salvarEmpresaLembrada(escolhida);
    else limparEmpresaLembrada();
    setEmpresa(escolhida);
  }

  function aoTrocarEmpresa() {
    limparEmpresaLembrada();
    setEmpresa(null);
    setLoginForm((anterior) => ({ ...anterior, empresaId: null }));
  }

  // Quando uma sessão existente cai (expirou, foi revogada, F5 sem conexão...)
  // o App manda uma mensagem explicando. Aí vai direto às credenciais, mesmo
  // sem empresa lembrada: a etapa do CNPJ não tem onde exibir o aviso, e
  // pedir o CNPJ de novo não faz sentido para quem só perdeu a sessão.
  const temMensagem = Boolean(message && message.text);
  const etapa = empresa || temMensagem ? 2 : 1;
  const sistemaOk = Boolean(dbReady) && Boolean(statusSistema) && !statusSistema.emManutencao;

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
        className="pp-login-shell tema-claro-area relative flex h-dvh w-full flex-col overflow-hidden text-[#012E46] lg:flex-row"
        style={{ fontFamily: FONTE_LOGIN, backgroundColor: "#FFFFFF", boxSizing: "border-box", margin: 0 }}
      >
        <PainelDaMarca sistemaOk={sistemaOk} />

        {/* Formulário centralizado sobre fundo branco; apenas esta coluna rola, a página fica fixa. */}
        <main
          className="pp-login-main relative flex min-h-0 w-full flex-1 flex-col overflow-y-auto overscroll-contain bg-white"
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)" }}
        >
          <p className="absolute right-8 top-6 z-10 hidden gap-1.5 text-[13px] text-[#5B6B7C] lg:flex">
            {FORM.ajuda}
            <LinkSuporte className={CLASSE_LINK_SUPORTE_DESKTOP} />
          </p>

          <div className="flex w-full flex-1 flex-col items-center px-6 pt-2 md:px-8 md:pt-8 lg:pt-10">
            <div aria-hidden="true" className="flex-1" />
            <AvisoManutencaoLogin status={statusSistema} />
            <div className="pp-login-card flex w-full max-w-[448px] flex-col md:p-10">
              {/* key = etapa: a troca de etapa ganha a transição pp-anim-up. */}
              <div key={etapa} className="pp-anim-up flex flex-1 flex-col">
                {etapa === 2 ? (
                  <EtapaUsuarioESenha
                    message={message}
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
            </div>
            <div className="w-full max-w-[448px] shrink-0 py-4">
              <RodapeDoLogin onVoltar={sairParaOSite} />
              <p className="mt-2 text-center text-[12px] text-[#6B7A8B] lg:hidden">
                {FORM.ajuda} <LinkSuporte className={CLASSE_LINK_SUPORTE_CELULAR} />
              </p>
            </div>
            <div aria-hidden="true" className="flex-1" />
          </div>
        </main>
      </div>

      {leitorQrAberto && <LeitorQrModal modo="login" onSucesso={aoLerQr} onCancelar={() => setLeitorQrAberto(false)} />}
    </TemaClaro>
  );
}
