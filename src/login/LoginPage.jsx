import { useEffect, useState } from "react";
import { QRScannerModal } from "../components/QRScanner";
import { lerLoginQRTexto } from "../lib/loginQr";
import { logoutSupabaseAuth } from "../lib/supabase";
import { usandoSupabaseAuth } from "../lib/authMode";
import { lerEmpresaLembrada, salvarEmpresaLembrada, limparEmpresaLembrada } from "../lib/lembrarEmpresaLogin";
import LoginBrandPanel from "./LoginBrandPanel";
import LoginEmpresaStep from "./LoginEmpresaStep";
import LoginForm from "./LoginForm";
import LoginFooter from "./LoginFooter";
import { AvisoManutencaoLogin } from "../components/TelaManutencao";

// ════════════════════════════════════════════════════════════
//  Tela de login — composição nova (marca + autenticação), lógica de
//  autenticação/sessão preservada integralmente (login/setLoginForm/
//  message vêm de RestaurantePedidoApp, sem alteração de contrato).
//  Desktop/tablet: duas colunas (institucional + formulário). Mobile:
//  coluna única, formulário em primeiro lugar.
// ════════════════════════════════════════════════════════════
export default function LoginPage({ loginForm, setLoginForm, login, message, dbReady = true, statusSistema = null }) {
  const [scanLogin, setScanLogin] = useState(false);
  // Empresa identificada por CNPJ/CPF (nova etapa, antes das credenciais) —
  // lembrada neste dispositivo para não pedir o CNPJ de novo a cada login
  // (ver lembrarEmpresaLogin.js). loginForm.empresaId viaja junto com o
  // e-mail/senha para App.jsx conferir, depois do login, que a conta
  // autenticada pertence mesmo a essa empresa (ver login()/
  // loginComSupabaseAuth em App.jsx) — nenhuma rota nova, só esse campo a
  // mais no mesmo objeto que já existia.
  const [empresa, setEmpresa] = useState(() => lerEmpresaLembrada());

  // Tela de login TRAVADA (sem arrastar, sem efeito elástico e sem zoom),
  // só enquanto ela está aberta — o resto do sistema não muda. O iOS ignora
  // "user-scalable=no" do viewport, por isso o gesto de pinça é barrado aqui.
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("pp-login-travada");
    const bloquearGesto = (e) => e.preventDefault();
    const bloquearPinca = (e) => { if (e.touches && e.touches.length > 1) e.preventDefault(); };
    document.addEventListener("gesturestart", bloquearGesto, { passive: false });
    document.addEventListener("gesturechange", bloquearGesto, { passive: false });
    document.addEventListener("touchmove", bloquearPinca, { passive: false });
    return () => {
      html.classList.remove("pp-login-travada");
      document.removeEventListener("gesturestart", bloquearGesto);
      document.removeEventListener("gesturechange", bloquearGesto);
      document.removeEventListener("touchmove", bloquearPinca);
    };
  }, []);

  useEffect(() => {
    if (empresa && loginForm.empresaId !== empresa.id) {
      setLoginForm((f) => ({ ...f, empresaId: empresa.id }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresa]);

  function handleEmpresaIdentificada(emp) {
    salvarEmpresaLembrada(emp);
    setEmpresa(emp);
  }

  function handleTrocarEmpresa() {
    limparEmpresaLembrada();
    setEmpresa(null);
    setLoginForm((f) => ({ ...f, empresaId: null }));
  }

  // Sessão existente que caiu (expirou, foi revogada, apagada em outra aba,
  // F5 sem conexão etc. — ver useSessaoAuthPerdida/restore em App.jsx): App.jsx
  // já manda uma `message` explicando o que houve. Nesses casos SEMPRE mostra
  // a tela de credenciais direto (mesmo sem empresa lembrada), nunca a etapa
  // de CNPJ — pular o aviso aqui seria escondê-lo do usuário (LoginEmpresaStep
  // não tem onde mostrar `message`), e pedir o CNPJ de novo não faz sentido
  // pra quem só teve a sessão caída, não trocou de empresa.
  const pularEtapaDeEmpresa = !!(message && message.text);

  async function voltarAoSite() {
    // Limpa sessão local + JWT para "/" não auto-restaurar a tela anterior.
    try {
      sessionStorage.removeItem("pp_sessao_ativa");
      sessionStorage.removeItem("pp_sessao_email");
      sessionStorage.removeItem("pp_restore_once");
      sessionStorage.removeItem("pp_pos_login_redirect");
    } catch { /* ignore */ }
    if (usandoSupabaseAuth()) {
      try { await logoutSupabaseAuth(); } catch { /* ignore */ }
    }
    window.location.href = "/";
  }

  return (
    // data-theme como ANCESTRO de .tema-claro-area (não no mesmo nó) — ver
    // nota em src/index.css: o combinador descendente `[data-theme="light"]
    // .tema-claro-area` só casa quando estão em elementos diferentes.
    <div data-theme="light">
      <div
        className="pp-login-shell tema-claro-area pp-brand-manrope relative flex h-dvh w-full items-stretch overflow-hidden text-[var(--login-text-primary)]"
        style={{ fontFamily: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif", backgroundColor: "var(--login-background)", boxSizing: "border-box", margin: 0 }}
      >
        <LoginBrandPanel />

        <main
          className="pp-login-main relative z-10 flex h-dvh w-full flex-1 flex-col items-center overflow-y-auto overscroll-contain bg-white px-[clamp(1.25rem,5vw,4rem)] md:bg-[#F6F8F9]"
          style={{ paddingTop: "calc(env(safe-area-inset-top) + clamp(0.75rem, 2vh, 1.5rem))", paddingBottom: "calc(env(safe-area-inset-bottom) + clamp(1rem, 2.5vh, 2rem))" }}
        >
          {/* Espaçadores flexíveis: centralizam o conteúdo na altura disponível
              e, se a tela for baixa demais (celular deitado), o conteúdo
              rola por dentro sem mover a página. */}
          <div aria-hidden="true" className="flex-1" />
          <AvisoManutencaoLogin status={statusSistema} />
          {(empresa || pularEtapaDeEmpresa)
            ? (
              <LoginForm
                loginForm={loginForm}
                setLoginForm={setLoginForm}
                login={login}
                message={message}
                dbReady={dbReady}
                onQrClick={() => setScanLogin(true)}
                empresa={empresa}
                onTrocarEmpresa={handleTrocarEmpresa}
              />
            )
            : <LoginEmpresaStep onIdentificada={handleEmpresaIdentificada} />}
          <div className="w-full max-w-[420px]">
            <LoginFooter onVoltar={voltarAoSite} />
          </div>
          <div aria-hidden="true" className="flex-1" />
        </main>
      </div>

      {scanLogin && (
        <QRScannerModal
          modo="login"
          onSucesso={(texto) => {
            setScanLogin(false);
            const lido = lerLoginQRTexto(texto);
            if (!lido) return;
            // O QR traz só o usuário (nunca a senha): preenche o campo e a
            // pessoa digita a senha. Mescla para preservar a empresa escolhida.
            setLoginForm((f) => ({ ...f, usuario: lido.usuario, password: "" }));
            setTimeout(() => { try { document.getElementById("login-senha")?.focus(); } catch { /* ignore */ } }, 50);
          }}
          onCancelar={() => setScanLogin(false)}
        />
      )}
    </div>
  );
}
