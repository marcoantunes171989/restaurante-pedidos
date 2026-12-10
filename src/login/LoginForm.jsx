import { useEffect, useRef, useState } from "react";
import { BadgeCheck, Fingerprint, User, WifiOff } from "lucide-react";
import PasswordField from "./PasswordField";
import LoginAlert from "./LoginAlert";
import { FORM, VALIDACAO, saudacaoDoHorario, documentoMascaradoCurto } from "./content";
import {
  ProgressoEtapas, CabecalhoEtapa, CampoLogin, BotaoPrincipal, BotaoQr,
  LARANJA_TEXTO,
} from "./LoginUi";
import { lerLoginLembrado, salvarLoginLembrado, limparLoginLembrado } from "../lib/lembrarLogin";
import { biometriaDisponivel, lerCredencialBiometrica, confirmarBiometria } from "../lib/biometriaLogin";

// ════════════════════════════════════════════════════════════
//  Etapa 2 do login — usuário e senha (Layout A · Premium Clara). Lógica
//  preservada: validação local (usuário/senha vazios, e-mail no campo de
//  usuário), "manter conectado" (= lembrar acesso, ver lembrarLogin.js),
//  biometria e trava de envio duplo. Só decide QUANDO chamar login().
// ════════════════════════════════════════════════════════════
export default function LoginForm({ loginForm, setLoginForm, login, message, dbReady = true, onQrClick, empresa = null, onTrocarEmpresa }) {
  const [entrando, setEntrando] = useState(false);
  const [avisoSenha, setAvisoSenha] = useState(false);
  const [tocado, setTocado] = useState({ usuario: false, senha: false });
  const [tentativa, setTentativa] = useState(false);
  // "Manter conectado": ligado quando já existe usuário/senha salvos neste
  // aparelho — reflete o estado real, não assume opt-in.
  const [lembrar, setLembrar] = useState(() => !!lerLoginLembrado());
  // Ref síncrona contra duplo clique (o estado só muda no próximo render).
  const enviandoRef = useRef(false);
  const [credencialBiometrica] = useState(() => lerCredencialBiometrica());
  const [biometriaPronta, setBiometriaPronta] = useState(false);
  const [autenticandoBiometria, setAutenticandoBiometria] = useState(false);

  // Mensagem do servidor (credenciais inválidas, licença etc.) encerra o "Validando…".
  useEffect(() => { if (message && message.text) { setEntrando(false); enviandoRef.current = false; } }, [message]);

  useEffect(() => {
    if (!credencialBiometrica) return;
    biometriaDisponivel().then((ok) => { if (ok) setBiometriaPronta(true); });
  }, [credencialBiometrica]);

  async function entrarComBiometria() {
    if (!credencialBiometrica || autenticandoBiometria) return;
    setAutenticandoBiometria(true);
    try {
      const reconhecida = await confirmarBiometria(credencialBiometrica.credentialId);
      if (!reconhecida) return;
      const lembrado = lerLoginLembrado();
      if (!lembrado?.usuario || !lembrado?.password) return;
      setEntrando(true);
      login({ usuario: lembrado.usuario, password: lembrado.password });
    } finally {
      setAutenticandoBiometria(false);
    }
  }

  // Preenche usuário/senha salvos — uma vez, só com o formulário vazio.
  useEffect(() => {
    const salvo = lerLoginLembrado();
    if (salvo && !loginForm.usuario && !loginForm.password) {
      setLoginForm((f) => ({ ...f, usuario: salvo.usuario, password: salvo.password }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const usuarioVazio = !String(loginForm.usuario || "").trim();
  const usuarioEhEmail = String(loginForm.usuario || "").includes("@");
  const senhaVazia = !loginForm.password;

  // Erro só depois de sair do campo (onBlur) ou de tentar enviar — nunca ao abrir.
  const erroUsuario = (tocado.usuario || tentativa) && (usuarioVazio || usuarioEhEmail)
    ? (usuarioVazio ? VALIDACAO.usuarioVazio : VALIDACAO.usuarioEhEmail) : "";
  const erroSenha = (tocado.senha || tentativa) && senhaVazia ? VALIDACAO.senhaVazia : "";

  function handleSubmit(e) {
    e.preventDefault();
    if (enviandoRef.current) return;
    setTentativa(true);
    if (usuarioVazio || usuarioEhEmail || senhaVazia) return;
    if (lembrar) salvarLoginLembrado(String(loginForm.usuario).trim(), loginForm.password);
    else limparLoginLembrado();
    enviandoRef.current = true;
    setEntrando(true);
    login();
  }

  const docCurto = empresa ? documentoMascaradoCurto(empresa.documento) : "";

  return (
    <form onSubmit={handleSubmit} autoComplete="off" noValidate className="pp-login-etapa flex flex-1 flex-col">
      <ProgressoEtapas etapa={2} />

      {/* Empresa identificada na etapa 1 — com "Trocar" (volta e limpa). */}
      {empresa && (
        <div className="mb-6 flex items-center gap-3.5 rounded-[16px] border border-[#E8EBF0] bg-white p-3.5">
          {empresa.logoUrl
            ? <img src={empresa.logoUrl} alt="" className="h-11 w-11 shrink-0 rounded-[12px] object-cover" />
            : <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] text-[17px] font-bold" style={{ backgroundColor: "#012E46", color: "#FFFFFF" }} aria-hidden="true">{(empresa.nome || "?").trim().charAt(0).toUpperCase()}</span>}
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[14.5px] font-semibold text-[#012E46]">
              <span className="truncate" title={empresa.nome}>{empresa.nome}</span>
              <BadgeCheck className="h-4 w-4 shrink-0 text-[#2F9E52]" aria-label="Empresa verificada" />
            </p>
            {docCurto && <p className="mt-0.5 truncate text-[12.5px] tabular-nums text-[#6B7A8B]">{docCurto}</p>}
          </div>
          {onTrocarEmpresa && (
            <button type="button" onClick={onTrocarEmpresa}
              className="shrink-0 rounded-lg px-2 py-1.5 text-[13px] font-semibold transition hover:bg-[#F7F8FA] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#012E46]"
              style={{ color: LARANJA_TEXTO }}>
              Trocar
            </button>
          )}
        </div>
      )}

      <CabecalhoEtapa
        eyebrow={saudacaoDoHorario()}
        titulo={<>Bem-vindo de volta ao <span className="text-[#F38525]">Prime</span></>}
        apoio="Entre com seu usuário e senha para acessar o ambiente de gestão."
      />

      {/* Servidor fora do ar: aviso fixo antes de tentar entrar. */}
      {!dbReady && (
        <div role="alert" className="mb-5 flex items-start gap-3 rounded-[14px] border border-[var(--login-error)]/20 bg-[#FFF7F3] p-3.5 text-[13.5px]">
          <WifiOff className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[var(--login-error)]" aria-hidden="true" />
          <span className="font-medium text-[var(--login-error)]">{FORM.offline}</span>
        </div>
      )}

      {/* Alerta do servidor no topo do formulário (login inválido, sessão encerrada…). */}
      <LoginAlert id="login-mensagem" message={message} />

      {/* Campos-isca ocultos — absorvem o autofill do navegador antes dos reais */}
      <input type="text" name="username" autoComplete="username" tabIndex={-1} aria-hidden="true" className="pointer-events-none absolute h-0 w-0 opacity-0" />
      <input type="password" name="password" autoComplete="current-password" tabIndex={-1} aria-hidden="true" className="pointer-events-none absolute h-0 w-0 opacity-0" />

      <div className="flex flex-col gap-4">
        {/* Usuário — como digitado; o login não diferencia maiúsculas (migration 301) */}
        <CampoLogin
          id="login-usuario"
          label={FORM.labelUsuario}
          Icone={User}
          autoFocus type="text" inputMode="text"
          autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          name="login_usuario_nofill" data-lpignore="true" data-form-type="other"
          value={loginForm.usuario || ""}
          onChange={(e) => setLoginForm({ ...loginForm, usuario: e.target.value.replace(/\s+/g, "") })}
          onBlur={() => setTocado((t) => ({ ...t, usuario: true }))}
          placeholder={FORM.placeholderUsuario}
          erro={erroUsuario}
          className="tracking-[0.01em]"
        />

        <div>
          <PasswordField
            id="login-senha"
            label={FORM.labelSenha}
            value={loginForm.password}
            onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
            onBlur={() => setTocado((t) => ({ ...t, senha: true }))}
            error={erroSenha}
            topRight={
              <button type="button" onClick={() => setAvisoSenha((v) => !v)} aria-expanded={avisoSenha} aria-controls="login-aviso-senha"
                className="rounded text-[12.5px] font-semibold transition hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46]"
                style={{ color: LARANJA_TEXTO }}>
                {FORM.esqueciSenha}
              </button>
            }
          />
          {avisoSenha && (
            <p id="login-aviso-senha" className="pp-anim-up mt-2.5 rounded-[12px] border border-[#E8EBF0] bg-[#F7F8FA] p-3 text-[12.5px] leading-5 text-[#5B6B7C]">
              {FORM.avisoSenha}
            </p>
          )}
        </div>

        {/* Manter conectado (= lembrar acesso neste aparelho) — chave/switch. */}
        <div className="flex min-h-[40px] items-center justify-between gap-4">
          <span id="login-lembrar-rotulo" className="text-[13.5px] font-medium text-[#3D4B5A]">{FORM.manterConectado}</span>
          <button
            type="button" id="login-lembrar" role="switch" aria-checked={lembrar} aria-labelledby="login-lembrar-rotulo"
            onClick={() => setLembrar((v) => !v)}
            className="relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46]"
            style={{ backgroundColor: lembrar ? "#012E46" : "#D9DEE5" }}
          >
            <span className="absolute top-1 h-5 w-5 rounded-full bg-white shadow-[0_1px_3px_rgba(1,46,70,0.25)] transition-transform duration-200"
              style={{ left: 4, transform: lembrar ? "translateX(20px)" : "translateX(0)" }} />
          </button>
        </div>
      </div>

      <div className="pp-login-acoes mt-auto flex flex-col gap-3 pt-6 md:mt-6 md:pt-0">
        <BotaoPrincipal carregando={entrando} textoCarregando={FORM.botaoEntrando}>
          {FORM.botaoEntrar}
        </BotaoPrincipal>
        {biometriaPronta && (
          <button type="button" onClick={entrarComBiometria} disabled={entrando || autenticandoBiometria}
            className="flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[14px] border-[1.5px] border-[#D9DEE5] bg-transparent text-[14.5px] font-semibold text-[#012E46] transition hover:border-[#012E46]/35 hover:bg-white disabled:cursor-not-allowed disabled:opacity-60">
            <Fingerprint className="h-[18px] w-[18px]" aria-hidden="true" /> {autenticandoBiometria ? "Confirmando…" : "Entrar com biometria"}
          </button>
        )}
        {onQrClick && <BotaoQr onClick={onQrClick}>{FORM.botaoQr}</BotaoQr>}
      </div>
    </form>
  );
}
