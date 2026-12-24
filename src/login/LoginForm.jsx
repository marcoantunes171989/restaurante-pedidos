import { useRef, useState, useEffect } from "react";
import { BadgeCheck, User, WifiOff } from "lucide-react";
import CampoSenha from "./PasswordField";
import AlertaDoLogin from "./LoginAlert";
import { FORM as TEXTOS, VALIDACAO, saudacaoDoHorario, documentoMascaradoCurto } from "./content";
import { ProgressoEtapas, CabecalhoEtapa, CampoLogin, BotaoPrincipal, BotaoQr } from "./LoginUi";
import { lerLoginLembrado, salvarLoginLembrado, limparLoginLembrado } from "../lib/lembrarLogin";
import {
  biometriaDisponivel, lerCredencialBiometrica, confirmarBiometria, limparBiometria, registrarBiometria, mensagemErroCadastroBiometria,
} from "../lib/biometriaLogin";
import { detectarPlataforma } from "../lib/pwaDetection";
import BiometriaOpcao from "./BiometriaOpcao";

const CLASSE_LINK_ESQUECI =
  "rounded text-[13px] font-medium text-[#012E46] transition hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46]";
const CLASSE_BOTAO_TROCAR =
  "shrink-0 rounded-lg px-2 py-2 text-[13px] font-semibold text-[#012E46] transition hover:bg-[#F7F8FA] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#012E46]";
const CLASSE_CHAVE =
  "relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46]";
const CLASSE_BOLINHA = "absolute top-1 h-5 w-5 rounded-full bg-white shadow-[0_1px_3px_rgba(1,46,70,0.25)] transition-transform duration-200";
const CLASSE_ISCA = "pointer-events-none absolute h-0 w-0 opacity-0";

/** A biometria só libera o login lembrado do MESMO usuário que a cadastrou. */
function biometriaCadastrada() {
  const credencial = lerCredencialBiometrica();
  const salvo = lerLoginLembrado();
  if (!credencial || !salvo?.usuario || !salvo?.password) return null;
  return credencial.email.toLowerCase() === salvo.usuario.toLowerCase() ? credencial : null;
}

/** Cartão com a empresa identificada na etapa 1 e o botão "Trocar". */
function CartaoEmpresa({ empresa, onTrocar }) {
  const documento = documentoMascaradoCurto(empresa.documento);
  const inicial = (empresa.nome || "?").trim().charAt(0).toUpperCase();
  return (
    <div className="mb-6 flex items-center gap-3.5 rounded-[16px] border border-[#E8EBF0] bg-white p-3.5 max-sm:gap-2 max-sm:p-3">
      {empresa.logoUrl ? (
        <img src={empresa.logoUrl} alt="" className="h-11 w-11 shrink-0 rounded-[12px] object-cover" />
      ) : (
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] text-[13px] font-semibold"
          style={{ backgroundColor: "#012E46", color: "#FFFFFF" }}
          aria-hidden="true"
        >
          {inicial}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#012E46]">
          <span className="min-w-0 pp-cabe" title={empresa.nome}>{empresa.nome}</span>
          <BadgeCheck className="h-4 w-4 shrink-0 text-[#8A97A6]" aria-label="Empresa verificada" />
        </p>
        {documento && <p className="mt-0.5 pp-cabe text-[12px] max-sm:tracking-tight tabular-nums text-[#6B7A8B]">{documento}</p>}
      </div>
      {onTrocar && (
        <button type="button" onClick={onTrocar} className={CLASSE_BOTAO_TROCAR}>
          Trocar
        </button>
      )}
    </div>
  );
}

/** Aviso fixo de servidor fora do ar, antes de tentar entrar. */
function AvisoServidorOffline() {
  return (
    <div role="alert" className="mb-5 flex items-start gap-3 rounded-[14px] border border-[var(--login-error)]/20 bg-[#FFF7F3] p-3.5 text-[13px]">
      <WifiOff className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[var(--login-error)]" aria-hidden="true" />
      <span className="font-medium text-[var(--login-error)]">{TEXTOS.offline}</span>
    </div>
  );
}

/** Chave (switch) "Lembrar usuário e senha". */
function ChaveManterConectado({ ligada, aoAlternar }) {
  return (
    <div className="flex min-h-[40px] items-center justify-between gap-4">
      <span id="login-lembrar-rotulo" className="text-[13px] font-medium text-[#3D4B5A]">{TEXTOS.manterConectado}</span>
      <button
        type="button"
        id="login-lembrar"
        role="switch"
        aria-checked={ligada}
        aria-labelledby="login-lembrar-rotulo"
        onClick={aoAlternar}
        className={CLASSE_CHAVE}
        style={{ backgroundColor: ligada ? "#012E46" : "#D9DEE5" }}
      >
        <span className={CLASSE_BOLINHA} style={{ left: 4, transform: ligada ? "translateX(20px)" : "translateX(0)" }} />
      </button>
    </div>
  );
}

// ────────────────────────────────────────────────────────────
//  Etapa 2 do login: usuário e senha. Este componente só decide QUANDO
//  chamar login(): valida usuário/senha vazios e e-mail no campo de usuário,
//  trata "lembrar usuário e senha" (lembrarLogin.js), biometria e trava de envio
//  duplo.
// ────────────────────────────────────────────────────────────
export default function LoginForm({
  loginForm,
  setLoginForm,
  login,
  message,
  dbReady = true,
  onQrClick,
  empresa = null,
  onTrocarEmpresa,
}) {
  const [validando, setValidando] = useState(false);
  const [dicaSenhaAberta, setDicaSenhaAberta] = useState(false);
  const [tocado, setTocado] = useState({ usuario: false, senha: false });
  const [jaTentou, setJaTentou] = useState(false);
  // "Lembrar usuário e senha" já nasce ligado quando há usuário/senha salvos neste aparelho.
  const [lembrar, setLembrar] = useState(() => Boolean(lerLoginLembrado()));
  // Ref síncrona contra duplo clique (o estado só muda no próximo render).
  const envioEmAndamento = useRef(false);
  const [credencialBiometrica, setCredencialBiometrica] = useState(biometriaCadastrada);
  const [biometriaPronta, setBiometriaPronta] = useState(false);
  const [avisoBiometria, setAvisoBiometria] = useState("");
  const [autenticandoBiometria, setAutenticandoBiometria] = useState(false);

  // Mensagem do servidor (credencial inválida, licença etc.) encerra o "Validando…".
  useEffect(() => {
    if (message && message.text) {
      setValidando(false);
      envioEmAndamento.current = false;
    }
  }, [message]);

  // Cadastrada: aparece em qualquer aparelho com leitor. Sem cadastro, o
  // convite "Ativar" só no celular/tablet (mesma regra do diálogo).
  useEffect(() => {
    if (!credencialBiometrica && !["ios", "android"].includes(detectarPlataforma().so)) return;
    biometriaDisponivel().then((disponivel) => {
      if (disponivel) setBiometriaPronta(true);
    });
  }, [credencialBiometrica]);

  // Um toque: abre o leitor do aparelho e, cadastrado, já entra. Nada pode ser
  // aguardado antes de registrarBiometria, senão o iPhone recusa o pedido.
  async function ativarBiometria() {
    if (autenticandoBiometria || envioEmAndamento.current) return;
    setJaTentou(true);
    if (usuarioInvalido || semSenha) {
      setAvisoBiometria("Digite usuário e senha e toque em Ativar biometria.");
      return;
    }
    const usuario = String(loginForm.usuario).trim();
    setAutenticandoBiometria(true);
    setAvisoBiometria("");
    try {
      await registrarBiometria(usuario);
      salvarLoginLembrado(usuario, loginForm.password);
      setLembrar(true);
      setCredencialBiometrica(lerCredencialBiometrica());
      setValidando(true);
      envioEmAndamento.current = true;
      login();
    } catch (falha) {
      setAvisoBiometria(mensagemErroCadastroBiometria(falha));
    } finally {
      setAutenticandoBiometria(false);
    }
  }

  async function entrarComBiometria() {
    if (!credencialBiometrica || autenticandoBiometria) return;
    setAutenticandoBiometria(true);
    setAvisoBiometria("");
    try {
      const reconhecida = await confirmarBiometria(credencialBiometrica.credentialId);
      const salvo = lerLoginLembrado();
      if (!reconhecida || !salvo?.usuario || !salvo?.password) {
        setAvisoBiometria("Biometria não confirmada. Toque para tentar de novo ou entre com sua senha.");
        return;
      }
      setValidando(true);
      login({ usuario: salvo.usuario, password: salvo.password });
    } finally {
      setAutenticandoBiometria(false);
    }
  }

  // Preenche usuário/senha salvos, uma única vez e só com o formulário vazio.
  useEffect(() => {
    const salvo = lerLoginLembrado();
    if (salvo && !loginForm.usuario && !loginForm.password) {
      setLoginForm((anterior) => ({ ...anterior, usuario: salvo.usuario, password: salvo.password }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const usuarioVazio = !String(loginForm.usuario || "").trim();
  const usuarioEhEmail = String(loginForm.usuario || "").includes("@");
  const semSenha = !loginForm.password;

  // Erro só aparece depois de sair do campo ou de tentar enviar, nunca ao abrir.
  const usuarioInvalido = usuarioVazio || usuarioEhEmail;
  const erroUsuario = (tocado.usuario || jaTentou) && usuarioInvalido
    ? (usuarioVazio ? VALIDACAO.usuarioVazio : VALIDACAO.usuarioEhEmail)
    : "";
  const erroSenha = (tocado.senha || jaTentou) && semSenha ? VALIDACAO.senhaVazia : "";

  const marcarTocado = (campo) => () => setTocado((atual) => ({ ...atual, [campo]: true }));

  function aoEnviar(evento) {
    evento.preventDefault();
    if (envioEmAndamento.current) return;
    setJaTentou(true);
    if (usuarioInvalido || semSenha) return;
    if (lembrar) salvarLoginLembrado(String(loginForm.usuario).trim(), loginForm.password);
    else {
      limparLoginLembrado();
      limparBiometria(); // sem senha lembrada a biometria não tem o que liberar
    }
    setValidando(true);
    envioEmAndamento.current = true;
    login();
  }

  return (
    <form onSubmit={aoEnviar} autoComplete="off" noValidate className="pp-login-etapa flex flex-1 flex-col">
      <ProgressoEtapas etapa={2} />

      {empresa && <CartaoEmpresa empresa={empresa} onTrocar={onTrocarEmpresa} />}

      <CabecalhoEtapa
        eyebrow={saudacaoDoHorario()}
        titulo="Bem-vindo de volta"
        apoio="Entre com seu usuário e senha para acessar o ambiente de gestão."
      />

      {!dbReady && <AvisoServidorOffline />}

      {/* Alerta do servidor no topo do formulário (login inválido, sessão encerrada...). */}
      <AlertaDoLogin id="login-mensagem" message={message} />

      {/* Campos-isca ocultos: absorvem o autofill do navegador antes dos campos reais. */}
      <input type="text" name="username" autoComplete="username" tabIndex={-1} aria-hidden="true" className={CLASSE_ISCA} />
      <input type="password" name="password" autoComplete="current-password" tabIndex={-1} aria-hidden="true" className={CLASSE_ISCA} />

      <div className="flex flex-col gap-4">
        {/* Usuário como digitado (sem espaços); o login ignora maiúsculas (migration 301). */}
        <CampoLogin
          id="login-usuario"
          label={TEXTOS.labelUsuario}
          Icone={User}
          autoFocus
          type="text"
          inputMode="text"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          name="login_usuario_nofill"
          data-lpignore="true"
          data-form-type="other"
          value={loginForm.usuario || ""}
          onChange={(evento) => setLoginForm({ ...loginForm, usuario: evento.target.value.replace(/\s+/g, "") })}
          onBlur={marcarTocado("usuario")}
          placeholder={TEXTOS.placeholderUsuario}
          erro={erroUsuario}
          className="tracking-[0.01em]"
        />

        <div>
          <CampoSenha
            id="login-senha" label={TEXTOS.labelSenha} value={loginForm.password}
            onChange={(evento) => setLoginForm({ ...loginForm, password: evento.target.value })}
            onBlur={marcarTocado("senha")}
            error={erroSenha}
            topRight={(
              <button
                type="button"
                onClick={() => setDicaSenhaAberta((aberto) => !aberto)}
                aria-expanded={dicaSenhaAberta}
                aria-controls="login-aviso-senha"
                className={CLASSE_LINK_ESQUECI}
              >
                {TEXTOS.esqueciSenha}
              </button>
            )}
          />
          {dicaSenhaAberta && (
            <p id="login-aviso-senha" className="pp-anim-up mt-2.5 rounded-[12px] border border-[#E8EBF0] bg-[#F7F8FA] p-3 text-[12px] leading-5 text-[#5B6B7C]">
              {TEXTOS.avisoSenha}
            </p>
          )}
        </div>

        <ChaveManterConectado ligada={lembrar} aoAlternar={() => setLembrar((ligada) => !ligada)} />
      </div>

      <div className="pp-login-acoes mt-auto flex flex-col gap-3 pt-6 md:mt-6 md:pt-0">
        <BotaoPrincipal carregando={validando} textoCarregando={TEXTOS.botaoEntrando}>
          {TEXTOS.botaoEntrar}
        </BotaoPrincipal>
        {biometriaPronta && (
          <BiometriaOpcao
            ativa={Boolean(credencialBiometrica)}
            confirmando={autenticandoBiometria}
            desabilitada={validando || autenticandoBiometria}
            aviso={avisoBiometria}
            onClick={credencialBiometrica ? entrarComBiometria : ativarBiometria}
          />
        )}
        {onQrClick && <BotaoQr onClick={onQrClick}>{TEXTOS.botaoQr}</BotaoQr>}
      </div>
    </form>
  );
}
