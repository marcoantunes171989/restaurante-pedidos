import { lazy, Suspense, useState } from "react";
import { ChevronDown, ExternalLink, Printer } from "lucide-react";
import { PageHeader, FilterChip } from "../../components/Prime";
import { IconConfig } from "../../components/PrimeIcons";
import ParametrosCaixa from "../../components/admin/ParametrosCaixa";
import { ehAdministrador } from "../../lib/telasExternasFiscais.js";

const AtalhosCaixaAdmin = lazy(() => import("./AtalhosCaixaAdmin"));

// ════════════════════════════════════════════════════════════
//  Admin — Configurações (abas Geral e Financeiro)
//  Geral: parâmetros do caixa da empresa (banco) e, só para administrador, o passo a passo do
//  QZ Tray (impressão automática sem diálogo). Financeiro: atalhos do caixa.
//  Saiu do App.jsx; recebe o cliente `supabase` por prop (só os parâmetros do caixa usam).
// ════════════════════════════════════════════════════════════

// ── Taxa de serviço — parametrização por empresa ──
// TODO: mover para coluna própria em `tab_lojas` (JSONB) quando existir
// migration para isso; por ora, persistida localmente por empresa (mesmo
// padrão dos favoritos), sem exigir alteração de banco.
const TAXA_SERVICO_DEFAULT = { enabled: true, percent: 10, chargingRule: "opcional", partialStrategy: "proporcional_itens" };
function lerConfigTaxaServico(lojaId) {
  try { return { ...TAXA_SERVICO_DEFAULT, ...JSON.parse(localStorage.getItem(`pedidoPrime:taxaServico:${lojaId || "geral"}`) || "{}") }; }
  catch { return TAXA_SERVICO_DEFAULT; }
}
function salvarConfigTaxaServico(lojaId, cfg) {
  try { localStorage.setItem(`pedidoPrime:taxaServico:${lojaId || "geral"}`, JSON.stringify(cfg)); } catch { /* sem localStorage (modo privado) */ }
}

// QZ Tray (impressão automática sem diálogo, ver ConfiguracoesAdmin): comandos prontos pra copiar
// e colar no PowerShell da máquina do caixa — nada disso roda aqui, é só documentação pro
// administrador executar na própria máquina onde o QZ Tray foi instalado.
const COMANDO_INSTALAR_TAREFA_QZ = `# Rode como Administrador, na máquina onde o QZ Tray foi instalado
$qzPath = @(
  "$Env:ProgramFiles\\QZ Tray\\qz-tray.exe",
  "\${Env:ProgramFiles(x86)}\\QZ Tray\\qz-tray.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $qzPath) {
  Write-Host "QZ Tray não encontrado nos locais padrão — ajuste o caminho manualmente no script." -ForegroundColor Yellow
} else {
  $action   = New-ScheduledTaskAction -Execute $qzPath
  $trigger  = New-ScheduledTaskTrigger -AtLogOn
  $settings = New-ScheduledTaskSettingsSet -Hidden -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
  Register-ScheduledTask -TaskName "QZ Tray (Pedido Prime)" -Action $action -Trigger $trigger -Settings $settings -RunLevel Highest -Force
  Write-Host "Pronto: o QZ Tray liga sozinho, sem nenhuma janela, a partir do próximo login nesta conta." -ForegroundColor Green
}`;
const COMANDO_REMOVER_TAREFA_QZ = `# Desfaz o passo acima — o QZ Tray volta a precisar ser aberto manualmente
Unregister-ScheduledTask -TaskName "QZ Tray (Pedido Prime)" -Confirm:$false`;

// Confia no certificado via linha de comando (qz-tray-console.exe --whitelist), em vez de depender
// da janela nativa "Action Required" — nela, marcar "Remember this decision" mostra o botão Allow
// com uma sobreposição esquisita (bug visual do próprio QZ Tray, não deste sistema) e, em alguns
// casos, não grava a confiança de verdade. O comando baixa o mesmo certificado servido por
// /qz-digital-certificate.txt e grava a confiança direto no allowed.dat do QZ Tray.
//
// IMPORTANTE (motivo de o --whitelist sozinho não ter sido suficiente num teste real): o QZ Tray
// guarda essa confiança em DOIS lugares possíveis — "%APPDATA%\qz\allowed.dat" (só da conta do
// Windows em que o comando rodou) e "%ProgramData%\qz\allowed.dat" (de toda a máquina). Rodar o
// comando como Administrador não garante usar a pasta certa: se o QZ Tray do dia a dia abre numa
// conta diferente da que recebeu o clique "Executar como Administrador", ele lê o allowed.dat da
// OUTRA pasta e a confiança gravada não vale pra ele — aí a janela "Action Required" volta a
// aparecer em toda impressão, mesmo com o comando tendo rodado com sucesso. Por isso o comando
// agora também copia a confiança gravada para a outra pasta automaticamente, cobrindo os dois
// casos sem precisar descobrir qual conta o QZ Tray realmente usa. Ver docs oficiais:
// https://qz.io/docs/headless e https://github.com/qzind/tray/wiki/headless (issue #749).
function comandoConfiarCertificadoQz(origem) {
  return `# Rode como Administrador, na máquina onde o QZ Tray foi instalado
$qzExe = @(
  "$Env:ProgramFiles\\QZ Tray\\qz-tray.exe",
  "\${Env:ProgramFiles(x86)}\\QZ Tray\\qz-tray.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
$qzConsole = @(
  "$Env:ProgramFiles\\QZ Tray\\qz-tray-console.exe",
  "\${Env:ProgramFiles(x86)}\\QZ Tray\\qz-tray-console.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $qzConsole) {
  Write-Host "QZ Tray não encontrado nos locais padrão — ajuste o caminho manualmente no script." -ForegroundColor Yellow
} else {
  Get-Process "qz-tray" -ErrorAction SilentlyContinue | Stop-Process -Force
  $certPath = Join-Path $Env:TEMP "qz-digital-certificate.txt"
  Invoke-WebRequest -Uri "${origem}/qz-digital-certificate.txt" -OutFile $certPath -UseBasicParsing
  & $qzConsole --whitelist $certPath

  # Sincroniza a confiança entre a pasta da conta atual e a pasta de toda a máquina, nos dois
  # sentidos, para funcionar não importa em qual conta o QZ Tray realmente é executado no dia a dia.
  $userAllowed = Join-Path $Env:APPDATA "qz\\allowed.dat"
  $sysDir = Join-Path $Env:ProgramData "qz"
  $sysAllowed = Join-Path $sysDir "allowed.dat"
  if (-not (Test-Path $sysDir)) { New-Item -ItemType Directory -Path $sysDir -Force | Out-Null }
  foreach ($par in @(@($userAllowed, $sysAllowed), @($sysAllowed, $userAllowed))) {
    $origemArq, $destinoArq = $par
    if (Test-Path $origemArq) {
      $existentes = if (Test-Path $destinoArq) { Get-Content $destinoArq } else { @() }
      $novas = Get-Content $origemArq | Where-Object { $_ -and ($existentes -notcontains $_) }
      if ($novas) { Add-Content -Path $destinoArq -Value $novas }
    }
  }

  Remove-Item $certPath -ErrorAction SilentlyContinue
  if ($qzExe) { Start-Process $qzExe }
  Write-Host "Confira a linha acima: se apareceu 'Successfully added Pedido Prime to allowed list', terminou — a confiança foi gravada e sincronizada nas duas pastas (da conta atual e de toda a máquina), então o QZ Tray não deve perguntar mais nada, nem pra imprimir nem pra acessar impressoras, não importa em qual conta ele seja executado." -ForegroundColor Green
}`;
}


function BlocoComandoPowerShell({ comando }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(comando); setCopiado(true); setTimeout(() => setCopiado(false), 1500); } catch { /* sem permissão de clipboard */ }
  };
  return (
    <div className="relative mt-2 rounded-xl border border-[var(--pp-border)] bg-[#0B1E2A] p-3 pr-20">
      <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-5 text-[#D7E6EE]">{comando}</pre>
      <button type="button" onClick={copiar} className="absolute right-2 top-2 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/20">
        {copiado ? "Copiado!" : "Copiar"}
      </button>
    </div>
  );
}


const BOTAO_LINK = "flex items-center justify-between gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#012E46] transition hover:bg-[#F7F9FA]";
const TEXTO = "text-[13px] leading-5 text-[var(--pp-text-body)]";
const NOTA = "text-xs leading-5 text-[var(--pp-text-muted)]";

// Passo recolhível do QZ Tray: número, título e resumo na linha; o conteúdo abre ao clicar.
function PassoQz({ numero, titulo, resumo, aberto = false, children }) {
  return (
    <details open={aberto} data-testid={`qz-passo-${numero}`} className="group rounded-xl border border-[var(--pp-border)] bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-3.5 py-3 [&::-webkit-details-marker]:hidden">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#012E46] text-xs font-semibold text-white">{numero}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-[var(--pp-text)]">{titulo}</span>
          <span className="block text-xs text-[var(--pp-text-muted)]">{resumo}</span>
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-[var(--pp-text-muted)] transition group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-2 border-t border-[var(--pp-border)] px-4 py-4">{children}</div>
    </details>
  );
}

function ImpressaoQzTray() {
  return (
    <section data-testid="qz-tray" className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]">
          <Printer className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-[var(--pp-text)]">QZ Tray — impressão automática sem diálogo</h3>
          <p className={`mt-1 ${TEXTO}`}>
            Nenhum navegador manda imprimir numa impressora específica sem abrir o diálogo do sistema — é um bloqueio de
            segurança dos navegadores, não deste sistema. O QZ Tray é um programa gratuito que roda na máquina do caixa e
            imprime direto na impressora marcada em <b className="font-semibold">Setor Impressoras</b>, sem perguntar nada.
            Instale só na(s) máquina(s) que fazem caixa ou emissão fiscal.
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <PassoQz numero={1} aberto titulo="Instalar o QZ Tray" resumo="Baixe e instale na máquina do caixa.">
          <div className="grid gap-2 sm:grid-cols-2">
            <a href="https://qz.io/download/" target="_blank" rel="noopener noreferrer" className={BOTAO_LINK}>
              Baixar QZ Tray para Windows <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
            <a href="https://qz.io/download/" target="_blank" rel="noopener noreferrer" className={BOTAO_LINK}>
              Baixar QZ Tray para macOS <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
          <p className={NOTA}>
            O link abre a página oficial de downloads do QZ Tray (qz.io), que detecta o sistema e mostra o instalador certo.
            Não existe QZ Tray para iOS/Android: só Windows, macOS e Linux, porque ele precisa ficar ligado o tempo todo na
            máquina do caixa, falando com a impressora.
          </p>
        </PassoQz>

        <PassoQz numero={2} titulo="Confiar no certificado (uma vez)" resumo="Pelo PowerShell, como Administrador — recomendado.">
          <p className={TEXTO}>
            Em vez de clicar nas janelas "Action Required" do QZ Tray (que têm um bug visual conhecido: marcar{" "}
            <b className="font-semibold">"Remember this decision"</b> deixa o botão <b className="font-semibold">Allow</b> com
            uma sobreposição esquisita e às vezes não salva a confiança de verdade), rode o comando abaixo. Ele baixa o mesmo
            certificado e confia nele pela linha de comando do próprio QZ Tray, gravando a confiança nas duas pastas onde o QZ
            Tray pode procurar (da conta do Windows que rodou o comando e da máquina toda), para funcionar mesmo que o QZ Tray
            do dia a dia rode numa conta diferente da que recebeu o "Executar como Administrador". Cobre os dois tipos de
            pedido (imprimir e acessar impressoras) de uma vez, porque a confiança é pelo certificado.
          </p>
          <BlocoComandoPowerShell comando={comandoConfiarCertificadoQz(window.location.origin)} />
          <p className={NOTA}>
            Se a janela "Action Required" continuar aparecendo depois do comando: feche o QZ Tray pela bandeja do Windows
            (ícone perto do relógio → Exit/Sair) e rode o comando de novo. Ele já tenta fechar sozinho, mas se o processo
            estiver preso o fechamento pode falhar em silêncio e o QZ Tray antigo (sem a confiança nova) continuar rodando.
          </p>
          <p className={NOTA}>
            Alternativa manual: na primeira impressão, o QZ Tray mostra uma ou duas janelas "Action Required" perguntando se
            confia no certificado (ele é próprio da Pedido Prime, por isso aparece como "Untrusted website" — é esperado).
            Marque <b className="font-semibold">"Remember this decision"</b> em cada uma antes de clicar em{" "}
            <b className="font-semibold">Allow</b>. Se o botão sumir ou ficar estranho, prefira o comando acima.
          </p>
        </PassoQz>

        <PassoQz numero={3} titulo="Deixar ligado sozinho" resumo="Sobrevive a reiniciar e desligar a máquina.">
          <p className={TEXTO}>
            Depois de instalar, abra o PowerShell <b className="font-semibold">como Administrador</b> nessa máquina e cole o
            comando abaixo uma vez. Ele cria uma tarefa do Windows que liga o QZ Tray sozinho, sem nenhuma janela, toda vez que
            alguém entrar nessa conta (inclusive depois de reiniciar ou desligar e ligar de novo).
          </p>
          <BlocoComandoPowerShell comando={COMANDO_INSTALAR_TAREFA_QZ} />
          <p className={NOTA}>
            Para funcionar sem ninguém digitar a senha do Windows depois de ligar a máquina, essa conta também precisa entrar
            sozinha (login automático). Isso é opcional e é uma configuração de segurança do Windows — avalie com cuidado
            antes de ativar numa máquina compartilhada. A Microsoft tem uma ferramenta oficial, mais segura que editar o
            registro à mão:{" "}
            <a className="font-semibold text-[#012E46] underline" target="_blank" rel="noopener noreferrer" href="https://learn.microsoft.com/sysinternals/downloads/autologon">Sysinternals Autologon</a>.
          </p>
          <p className={NOTA}>
            Não é um "serviço do Windows" tradicional (rodando antes de alguém entrar), porque o QZ Tray precisa de uma sessão
            de área de trabalho. A tarefa agendada acima é o jeito correto e suportado de deixá-lo automático.
          </p>
        </PassoQz>

        <PassoQz numero={4} titulo="O diálogo de impressão do sistema ainda abre?" resumo="Confira o nome da impressora.">
          <p className={TEXTO}>
            Confira se o nome em <b className="font-semibold">Setor Impressoras → Destino do driver</b> é idêntico ao nome que
            aparece nas impressoras do Windows/macOS. Qualquer diferença de nome faz o QZ Tray não achar a impressora, e o
            sistema volta ao jeito manual, mostrando o aviso "QZ Tray não disponível".
          </p>
        </PassoQz>

        <PassoQz numero={5} titulo="Desfazer" resumo="O QZ Tray volta a precisar ser aberto manualmente.">
          <BlocoComandoPowerShell comando={COMANDO_REMOVER_TAREFA_QZ} />
        </PassoQz>
      </div>
    </section>
  );
}

// Taxa de serviço guardada neste navegador: só aparece quando a empresa ainda não tem parâmetros no banco.
function TaxaServicoLocal({ lojaId }) {
  const [taxaCfg, setTaxaCfg] = useState(() => lerConfigTaxaServico(lojaId));
  function atualizarTaxa(patch) {
    setTaxaCfg((cur) => { const novo = { ...cur, ...patch }; salvarConfigTaxaServico(lojaId, novo); return novo; });
  }
  return (
    <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
      <h3 className="text-base font-semibold text-[var(--pp-text)]">Taxa de serviço</h3>
      <p className={`mt-1 ${TEXTO}`}>Configure como a taxa de serviço será sugerida/cobrada no caixa. A regra definida aqui será aplicada automaticamente no fechamento.</p>
      <label className="mt-4 flex min-h-11 cursor-pointer items-center justify-between gap-2">
        <span className="text-sm font-semibold text-[var(--pp-text)]">Cobrar taxa de serviço</span>
        <input type="checkbox" checked={taxaCfg.enabled} onChange={(e) => atualizarTaxa({ enabled: e.target.checked })} className="h-5 w-5 accent-[#012E46]" />
      </label>
      <label className="mt-3 block max-w-40">
        <span className="mb-1 block text-xs font-semibold text-[var(--pp-text-body)]">Percentual da taxa</span>
        <input type="number" min="0" max="100" step="1" value={taxaCfg.percent}
          onChange={(e) => atualizarTaxa({ percent: Math.max(0, Number(e.target.value) || 0) })}
          className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[#012E46]" />
      </label>
      <div className="mt-3">
        <span className="mb-1.5 block text-xs font-semibold text-[var(--pp-text-body)]">Regra de cobrança</span>
        <div className="flex flex-wrap gap-2">
          {[["fixa", "Fixa"], ["opcional", "Opcional"], ["nao_cobrar", "Não cobrar"]].map(([id, label]) => (
            <FilterChip key={id} size="sm" selected={taxaCfg.chargingRule === id} label={label} onClick={() => atualizarTaxa({ chargingRule: id })} />
          ))}
        </div>
      </div>
      <div className="mt-3">
        <span className="mb-1.5 block text-xs font-semibold text-[var(--pp-text-body)]">Estratégia no pagamento parcial</span>
        <div className="flex flex-wrap gap-2">
          {[["proporcional_itens", "Proporcional aos itens"], ["proporcional_valor", "Proporcional ao valor"], ["manual", "Manual"], ["nao_ratear", "Não ratear"]].map(([id, label]) => (
            <FilterChip key={id} size="sm" selected={taxaCfg.partialStrategy === id} label={label} onClick={() => atualizarTaxa({ partialStrategy: id })} />
          ))}
        </div>
      </div>
    </section>
  );
}

const ABAS_CONFIG = [["geral", "Geral"], ["financeiro", "Financeiro"]];

export default function ConfiguracoesAdmin({ lojaInfo, currentUser = null, supabase = null }) {
  const [abaConfig, setAbaConfig] = useState("geral");
  return (
    <main className="space-y-3">
      <PageHeader
        icone={<IconConfig />}
        titulo="Configurações"
        descricao="Parâmetros do caixa da empresa: taxa de serviço, limites de desconto/acréscimo e atalhos do caixa."
      />

      <div role="tablist" aria-label="Seções das configurações" className="inline-flex rounded-xl border border-[var(--pp-border)] bg-[#F7F9FA] p-1">
        {ABAS_CONFIG.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={abaConfig === id} onClick={() => setAbaConfig(id)}
            className={`rounded-lg px-5 py-2 text-[13px] font-semibold transition ${abaConfig === id ? "bg-[#012E46] text-white" : "text-[#667085] hover:text-[#012E46]"}`}>
            {label}
          </button>
        ))}
      </div>

      {abaConfig === "financeiro" && (
        <Suspense fallback={<p className="py-6 text-center text-sm text-[var(--pp-text-muted)]">Carregando…</p>}>
          <AtalhosCaixaAdmin lojaInfo={lojaInfo} />
        </Suspense>
      )}

      {abaConfig === "geral" && (
        <div className="space-y-3">
          <ParametrosCaixa key={lojaInfo?.id ?? "sem-loja"} supabase={supabase} lojaId={lojaInfo?.id ?? null}
            semBanco={<TaxaServicoLocal lojaId={lojaInfo?.id} />} />
          {ehAdministrador(currentUser) && <ImpressaoQzTray />}
        </div>
      )}
    </main>
  );
}
