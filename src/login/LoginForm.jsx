import { useEffect, useRef, useState } from "react";
import { Fingerprint } from "lucide-react";
import { LogoPP } from "../components/BrandLogo";
import { IconSpinner, IconAlerta } from "../components/PrimeIcons";
import { IconUser, IconQr } from "./icons";
import PasswordField from "./PasswordField";
import LoginAlert from "./LoginAlert";
import { FORM, VALIDACAO } from "./content";
import { lerLoginLembrado, salvarLoginLembrado, limparLoginLembrado } from "../lib/lembrarLogin";
import { biometriaDisponivel, lerCredencialBiometrica, confirmarBiometria } from "../lib/biometriaLogin";

// Campos mais enxutos (elegantes) e com FOCO NEUTRO (sem borda/anel colorido) —
// visual gourmet: no foco só um leve escurecer da borda + sombra neutra suave.
// 14px (abaixo dos 15px do botão, que fica como destaque). O zoom automático
// do iPhone ao focar não acontece porque a página usa maximum-scale=1.
// Usuário em caixa alta com leve espaçamento entre letras (estilo crachá);
// o texto de exemplo fica normal, leve e suave.
const CAMPO_CLS = "box-border min-h-[46px] w-full rounded-xl border bg-[var(--login-surface)] py-2.5 pl-10 pr-4 text-[14px] font-medium tracking-[0.08em] text-[var(--login-text-primary)] caret-[var(--login-primary)] outline-none transition placeholder:font-normal placeholder:tracking-normal placeholder:text-[13.5px] placeholder:text-[var(--login-text-secondary)]/55";
const FOCO_NEUTRO = "focus:border-[#012E46]/45 focus:shadow-[0_0_0_4px_rgba(1,46,70,0.08)]";

// ════════════════════════════════════════════════════════════
//  Formulário de autenticação — único ponto de cor forte é o botão
//  "Entrar na plataforma" (terracota). Campos neutros, validação local
//  (usuário/senha vazios) além da mensagem de erro
//  vinda do servidor. Não altera a lógica de login em si: só decide
//  QUANDO chamá-la e o que mostrar antes disso.
// ════════════════════════════════════════════════════════════
export default function LoginForm({ loginForm, setLoginForm, login, message, dbReady = true, onQrClick, empresa = null, onTrocarEmpresa }) {
  const [entrando, setEntrando] = useState(false);
  const [avisoSenha, setAvisoSenha] = useState(false);
  const [tocado, setTocado] = useState({ usuario: false, senha: false });
  const [tentativa, setTentativa] = useState(false);
  // "Lembrar neste dispositivo": começa marcado quando já existe usuário/senha
  // salvos (ver lembrarLogin.js) — reflete o estado real, não assume opt-in.
  const [lembrar, setLembrar] = useState(() => !!lerLoginLembrado());
  // Guarda em ref (síncrona) — o guard só em useState(entrando) tem uma
  // janela de corrida real: dois cliques rápidos podem rodar handleSubmit
  // duas vezes antes do primeiro re-render aplicar o novo estado, chamando
  // login() (e a API de auth) duas vezes. Ref não sofre esse atraso.
  const enviandoRef = useRef(false);
  // Botão "Entrar com biometria": só aparece com credencial cadastrada
  // neste aparelho (ver BiometriaEnrollDialog) E o autenticador de
  // plataforma realmente disponível agora (checagem assíncrona do SO).
  const [credencialBiometrica] = useState(() => lerCredencialBiometrica());
  const [biometriaPronta, setBiometriaPronta] = useState(false);
  const [autenticandoBiometria, setAutenticandoBiometria] = useState(false);

  // Mensagem vinda do servidor (credenciais inválidas, licença etc.) encerra
  // o estado "Entrando..." local — preserva o comportamento original.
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
      if (!lembrado?.usuario || !lembrado?.password) return; // credencial sem o que liberar (ex.: "Lembrar" foi desligado depois)
      setEntrando(true);
      login({ usuario: lembrado.usuario, password: lembrado.password });
    } finally {
      setAutenticandoBiometria(false);
    }
  }

  // Preenche usuário/senha salvos neste dispositivo — só uma vez, ao montar,
  // e só se o formulário ainda estiver vazio (nunca sobrescreve o que o
  // usuário já digitou ou um restore em andamento).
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

  const mostrarErroUsuario = (tocado.usuario || tentativa) && (usuarioVazio || usuarioEhEmail);
  const erroUsuarioTexto = usuarioVazio ? VALIDACAO.usuarioVazio : VALIDACAO.usuarioEhEmail;
  const mostrarErroSenha = (tocado.senha || tentativa) && senhaVazia;

  function handleSubmit(e) {
    e.preventDefault();
    if (enviandoRef.current) return; // impede envio duplicado
    setTentativa(true);
    if (usuarioVazio || usuarioEhEmail || senhaVazia) return; // validação local — não chama login()
    if (lembrar) salvarLoginLembrado(String(loginForm.usuario).trim(), loginForm.password);
    else limparLoginLembrado();
    enviandoRef.current = true;
    setEntrando(true);
    login();
  }

  return (
    <div className="pp-anim-up pp-login-card relative w-full max-w-[420px] shrink-0 md:rounded-[24px] md:border md:border-[#E3E8EB] md:bg-white md:px-9 md:py-8 md:shadow-[0_1px_2px_rgba(1,46,70,0.04),0_24px_64px_rgba(1,46,70,0.09)]">
      <form
        onSubmit={handleSubmit}
        autoComplete="off"
        noValidate
        className="pp-login-form relative flex flex-col gap-4 bg-transparent"
      >
        <div className="mb-2 text-left">
          <div className="pp-login-logo-mobile mb-5 flex h-11 items-center md:hidden"><LogoPP size={42} /></div>
          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#F38525]">Área administrativa</span>
          <h1 className="font-display mt-2 text-[clamp(1.45rem,5.6vw,1.75rem)] font-extrabold leading-tight tracking-[-0.025em] text-[#012E46]">
            {(() => {
              // "Prime" em laranja (só nesta tela) — mantém o resto no grafite.
              const t = FORM.titulo;
              const i = t.toLowerCase().lastIndexOf("prime");
              return i === -1 ? t : <>{t.slice(0, i)}<span className="text-[#F38525]">{t.slice(i)}</span></>;
            })()}
          </h1>
          <p className="pp-login-subtitulo mt-2 text-sm leading-6 text-[var(--login-text-secondary)]">{FORM.subtitulo}</p>
        </div>

        {/* Empresa identificada na etapa anterior (CNPJ/CPF, ver LoginEmpresaStep)
            — mostra em qual estabelecimento o login vai entrar, com opção de
            trocar sem perder o fluxo. */}
        {empresa && (
          <div className="-mt-1 mb-1 flex items-center justify-between gap-2 rounded-xl border border-[var(--login-border)] bg-[var(--login-surface-secondary)] px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              {empresa.logoUrl
                ? <img src={empresa.logoUrl} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
                /* Cor inline (não a classe `text-white`): dentro de `.tema-claro-area`
                   o projeto força `.text-white` para grafite (ver src/index.css,
                   "Textos neutros → escuros"), e esse fundo petróleo específico
                   não está na lista de exceções que devolvem branco. */
                : <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold" style={{ backgroundColor: "var(--login-primary)", color: "#FFFFFF" }}>{(empresa.nome || "?").trim().charAt(0).toUpperCase()}</span>}
              <span className="min-w-0 truncate text-[13px] font-semibold text-[var(--login-text-primary)]" title={empresa.nome}>{empresa.nome}</span>
            </div>
            {onTrocarEmpresa && (
              <button type="button" onClick={onTrocarEmpresa} className="shrink-0 text-[12px] font-bold text-[var(--login-primary-hover)] hover:text-[var(--login-primary)]">
                Trocar
              </button>
            )}
          </div>
        )}

        {/* Aviso persistente de indisponibilidade do servidor — só aparece quando
            o app não conseguiu alcançar o Supabase (dbReady=false). Fica sempre
            visível, independente da mensagem de erro do formulário, para o
            usuário entender o estado antes mesmo de tentar entrar. */}
        {!dbReady && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-[var(--login-error)]/25 bg-[var(--login-error-soft)] p-3 text-sm">
            <span className="mt-0.5 shrink-0 text-[var(--login-error)]"><IconAlerta /></span>
            <span className="font-semibold text-[var(--login-error)]">{FORM.offline}</span>
          </div>
        )}

        {/* Campos-isca ocultos — absorvem o autofill do navegador antes dos reais */}
        <input type="text" name="username" autoComplete="username" tabIndex={-1} aria-hidden="true" className="pointer-events-none absolute h-0 w-0 opacity-0" />
        <input type="password" name="password" autoComplete="current-password" tabIndex={-1} aria-hidden="true" className="pointer-events-none absolute h-0 w-0 opacity-0" />

        {/* Credenciais: usuário, senha e "lembrar" num bloco mais junto
            (espaçamento menor entre eles do que entre os blocos da tela). */}
        <div className="pp-login-credenciais flex flex-col gap-2.5">
        {/* Usuário — sempre em CAIXA ALTA (migration 300) */}
        <div>
          <label htmlFor="login-usuario" className="mb-1.5 block text-[13px] font-semibold text-[var(--login-text-primary)]">{FORM.labelUsuario}</label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--login-text-secondary)]"><IconUser /></span>
            <input
              id="login-usuario" autoFocus type="text" inputMode="text"
              autoComplete="username" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
              name="login_usuario_nofill" data-lpignore="true" data-form-type="other"
              value={loginForm.usuario || ""}
              onChange={(e) => setLoginForm({ ...loginForm, usuario: e.target.value.replace(/\s+/g, "").toUpperCase() })}
              onBlur={() => setTocado((t) => ({ ...t, usuario: true }))}
              placeholder={FORM.placeholderUsuario}
              aria-invalid={mostrarErroUsuario}
              aria-describedby={mostrarErroUsuario ? "login-usuario-erro" : "login-mensagem"}
              className={`${CAMPO_CLS} ${mostrarErroUsuario ? "border-[var(--login-error)] focus:border-[var(--login-error)] focus:shadow-[0_0_0_3px_rgba(180,35,77,0.12)]" : `border-[var(--login-border)] ${FOCO_NEUTRO}`}`}
            />
          </div>
          {mostrarErroUsuario && <p id="login-usuario-erro" className="mt-1.5 text-xs font-semibold text-[var(--login-error)]">{erroUsuarioTexto}</p>}
        </div>

        {/* Senha */}
        <PasswordField
          id="login-senha"
          label={FORM.labelSenha}
          value={loginForm.password}
          onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
          onBlur={() => setTocado((t) => ({ ...t, senha: true }))}
          error={mostrarErroSenha ? VALIDACAO.senhaVazia : ""}
          describedById="login-senha-erro"
          topRight={
            <button type="button" onClick={() => setAvisoSenha((v) => !v)} aria-expanded={avisoSenha} aria-controls="login-aviso-senha"
              className="mb-1.5 text-[12px] font-bold text-[var(--login-primary-hover)] transition hover:text-[var(--login-primary)]">
              {FORM.esqueciSenha}
            </button>
          }
        />
        {avisoSenha && (
          <p id="login-aviso-senha" className="pp-anim-up rounded-xl border border-[var(--login-border)] bg-[var(--login-surface-secondary)] p-2.5 text-xs leading-5 text-[var(--login-text-secondary)]">
            {FORM.avisoSenha}
          </p>
        )}

        {/* "Lembrar" — salva usuário/senha neste dispositivo (ver lembrarLogin.js).
            Some junto com a desmarcação: ao desmarcar e enviar, o que já
            estava salvo é apagado (handleSubmit). */}
        <label htmlFor="login-lembrar" className="-mt-0.5 flex min-h-[36px] cursor-pointer select-none items-center gap-2.5 text-[13px] font-semibold text-[var(--login-text-secondary)]">
          <input
            id="login-lembrar" type="checkbox" checked={lembrar}
            onChange={(e) => setLembrar(e.target.checked)}
            className="h-4 w-4 shrink-0 rounded border-[var(--login-border)] text-[var(--login-primary)] accent-[var(--login-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--login-primary)]"
          />
          Lembrar meu acesso neste aparelho
        </label>
        </div>

        <LoginAlert id="login-mensagem" message={message} />

        <button type="submit" disabled={entrando}
          className="flex h-[50px] w-full items-center justify-center gap-2 rounded-xl btn-petroleo px-5 text-[15px] font-semibold tracking-[0.01em] text-white shadow-[0_10px_24px_rgba(1,46,70,0.18)] transition duration-200 hover:-translate-y-0.5 active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--login-primary)] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-70 disabled:hover:translate-y-0">
          {entrando ? <><IconSpinner /> {FORM.botaoEntrando}</> : FORM.botaoEntrar}
        </button>

        {biometriaPronta && (
          <button type="button" onClick={entrarComBiometria} disabled={entrando || autenticandoBiometria}
            className="flex h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#012E46]/15 bg-white text-sm font-semibold text-[#012E46] transition hover:border-[#012E46]/30 hover:bg-[#F7F9FA] disabled:cursor-not-allowed disabled:opacity-70">
            <Fingerprint size={17} aria-hidden="true" /> {autenticandoBiometria ? "Confirmando…" : "Entrar com biometria"}
          </button>
        )}
      </form>

      {onQrClick && (
        <>
          <div className="my-4 flex items-center gap-3">
            <span className="h-px flex-1 bg-[var(--login-border)]" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--login-text-secondary)]">ou</span>
            <span className="h-px flex-1 bg-[var(--login-border)]" />
          </div>
          <button type="button" onClick={onQrClick}
            className="flex h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#012E46]/15 bg-white text-sm font-semibold text-[#012E46] transition hover:border-[#012E46]/30 hover:bg-[#F7F9FA]">
            <IconQr /> {FORM.botaoQr}
          </button>
        </>
      )}
    </div>
  );
}
