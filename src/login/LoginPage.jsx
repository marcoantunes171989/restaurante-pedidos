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
import { linkWhatsappConsultor } from "../config/contato";
import { FORM, saudacaoDoHorario } from "./content";

const LINK_SUPORTE = linkWhatsappConsultor("Olá! Preciso de ajuda para acessar minha conta no Pedido Prime.");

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

  // "Lembrar esta empresa neste aparelho" (etapa 1): marcado guarda a empresa
  // e a próxima visita já abre na etapa 2; desmarcado vale só nesta visita.
  function handleEmpresaIdentificada(emp, { lembrar = true } = {}) {
    if (lembrar) salvarEmpresaLembrada(emp);
    else limparEmpresaLembrada();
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
  const etapa = (empresa || pularEtapaDeEmpresa) ? 2 : 1;
  const sistemaOk = !!dbReady && !!statusSistema && !statusSistema.emManutencao;
  const eyebrowCelular = etapa === 1 ? "Área administrativa" : saudacaoDoHorario();
  const tituloCelular = etapa === 1
    ? <>Qual é a sua <span className="text-[#F38525]">empresa</span>?</>
    : <>Bem-vindo de volta ao <span className="text-[#F38525]">Prime</span></>;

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
        className="pp-login-shell tema-claro-area relative flex h-dvh w-full flex-col overflow-hidden text-[#012E46] lg:flex-row"
        style={{ fontFamily: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif", backgroundColor: "#F4F6F8", boxSizing: "border-box", margin: 0 }}
      >
        <LoginBrandPanel eyebrowCelular={eyebrowCelular} tituloCelular={tituloCelular} sistemaOk={sistemaOk} />

        {/* Formulário. No celular é um painel branco com cantos de 28px que sobe
            por cima do cabeçalho; do tablet em diante, fundo claro com o card
            centralizado. Só esta coluna rola (a página fica travada). */}
        <main
          className="pp-login-main relative z-10 -mt-7 flex min-h-0 w-full flex-1 flex-col overflow-y-auto overscroll-contain rounded-t-[28px] bg-white md:mt-0 md:rounded-none md:bg-[#F4F6F8]"
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)" }}
        >
          <p className="absolute right-8 top-6 z-10 hidden gap-1.5 text-[13.5px] text-[#5B6B7C] lg:flex">
            {FORM.ajuda}
            <a href={LINK_SUPORTE} target="_blank" rel="noopener noreferrer" className="rounded font-semibold text-[#012E46] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46]">{FORM.falarSuporte}</a>
          </p>

          <div className="flex w-full flex-1 flex-col items-center px-6 pt-6 md:px-8 md:pt-8 lg:pt-10">
            <div aria-hidden="true" className="hidden flex-1 md:block" />
            <AvisoManutencaoLogin status={statusSistema} />
            <div className="pp-login-card flex w-full max-w-[448px] flex-1 flex-col md:flex-none md:rounded-[24px] md:border md:border-[#E8EBF0] md:bg-white md:p-10 md:shadow-[0_1px_2px_rgba(1,46,70,0.04),0_24px_48px_-16px_rgba(1,46,70,0.14)]">
              {/* key = etapa → transição suave (pp-anim-up) ao trocar de etapa. */}
              <div key={etapa} className="pp-anim-up flex flex-1 flex-col">
                {etapa === 2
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
                  : <LoginEmpresaStep onIdentificada={handleEmpresaIdentificada} onQrClick={() => setScanLogin(true)} />}
              </div>
            </div>
            <div className="w-full max-w-[448px] shrink-0 py-4">
              <LoginFooter onVoltar={voltarAoSite} />
              <p className="mt-2 text-center text-[12.5px] text-[#6B7A8B] lg:hidden">
                {FORM.ajuda}{" "}
                <a href={LINK_SUPORTE} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#012E46] hover:underline">{FORM.falarSuporte}</a>
              </p>
            </div>
            <div aria-hidden="true" className="hidden flex-1 md:block" />
          </div>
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
            // Na etapa 1 o usuário fica guardado e aparece preenchido na etapa 2.
            setTimeout(() => { try { document.getElementById(etapa === 2 ? "login-senha" : "login-empresa-documento")?.focus(); } catch { /* ignore */ } }, 50);
          }}
          onCancelar={() => setScanLogin(false)}
        />
      )}
    </div>
  );
}
