import ModalCentral from "../../ModalCentral.jsx";
import { PrimeButton } from "../../Prime";
import { rotuloEventoAcesso } from "../../../lib/accessControl/constants.js";
import {
  classificarPresenca, duracaoSessaoMs, formatarDuracao, formatarDataHora, formatarHora, formatarTempoRelativo,
} from "../../../lib/accessControl/sessionDuration.js";
import { formatarLocalizacao, formatarMarcaModelo } from "../../../lib/accessControl/deviceInfo.js";
import { Presenca } from "./ListasAcessos.jsx";

const TEXTO_APOIO = "text-sm text-[var(--pp-text-muted)]";

// Grupos de rótulo/valor da sessão, na ordem em que aparecem na janela.
function gruposDaSessao(sessao) {
  const navegador = [sessao.browser, sessao.browserVersion].filter(Boolean).join(" ");
  const aparelho = sessao.deviceId ? `${String(sessao.deviceId).slice(0, 18)}…` : "—";
  return [
    ["Identificação", [
      ["Perfil", sessao.usuarioPerfil],
      ["Estabelecimento", sessao.lojaNome],
      ["E-mail", sessao.usuarioEmail],
    ]],
    ["Atividade da sessão", [
      ["Login", formatarDataHora(sessao.loginAt)],
      ["Tempo conectado", formatarDuracao(duracaoSessaoMs(sessao))],
      ["Última atividade", formatarTempoRelativo(sessao.lastActivityAt)],
      ["Saída", sessao.logoutAt ? formatarDataHora(sessao.logoutAt) : "—"],
    ]],
    ["Dispositivo", [
      ["Tipo", sessao.deviceType],
      ["Marca / modelo", formatarMarcaModelo(sessao)],
      ["Sistema", sessao.os],
      ["Navegador", navegador || "—"],
      ["Aplicação", sessao.isPwa ? "PWA" : "Navegador"],
      ["ID aparelho", aparelho],
    ]],
    ["Rede e localização", [
      ["IP", sessao.ipAddress || "—"],
      ["Cidade", sessao.city || "—"],
      ["Estado / UF", sessao.state || "—"],
      ["País", sessao.country || "—"],
      ["Localização", formatarLocalizacao(sessao)],
    ]],
  ];
}

function Grupo({ titulo, children }) {
  const classeDoTitulo = "mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#012E46]";

  return (
    <section className="rounded-2xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.035)] p-3.5">
      <h4 className={classeDoTitulo}>{titulo}</h4>
      <dl className="space-y-2">{children}</dl>
    </section>
  );
}

function Campo({ rotulo, valor }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] items-start gap-2 border-b border-[var(--pp-border)] pb-2 last:border-0 last:pb-0">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">{rotulo}</dt>
      <dd className="break-all text-sm font-semibold text-[var(--pp-text)]">{valor ?? "—"}</dd>
    </div>
  );
}

// Lista cronológica (permanência e eventos), com o aviso de quando não há nada.
function Historico({ titulo, itens, vazio, desenhar }) {
  return (
    <Grupo titulo={titulo}>
      {itens.length === 0 ? (
        <p className={TEXTO_APOIO}>{vazio}</p>
      ) : (
        <ul className="space-y-2">
          {itens.map((registro) => (
            <li key={registro.id} className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2">
              {desenhar(registro)}
            </li>
          ))}
        </ul>
      )}
    </Grupo>
  );
}

function desenharPermanencia(tela) {
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-[var(--pp-text)]">{tela.screenLabel || tela.screenKey}</p>
        <p className="shrink-0 text-xs font-semibold tabular-nums text-[#012E46]">
          {formatarDuracao(tela.durationMs)}
        </p>
      </div>
      <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">
        {formatarHora(tela.startedAt)}
        {tela.endedAt ? ` → ${formatarHora(tela.endedAt)}` : " · em andamento"}
      </p>
    </>
  );
}

function desenharEvento(evento) {
  return (
    <>
      <p className="text-xs font-semibold text-[#012E46]">{formatarHora(evento.createdAt)}</p>
      <p className="text-sm font-semibold text-[var(--pp-text)]">
        {rotuloEventoAcesso(evento.eventType)}
        {evento.description ? ` — ${evento.description}` : ""}
      </p>
    </>
  );
}

// Botões da janela. Enquanto uma ação roda, todos ficam travados.
function Acoes({ ativa, temAparelho, encerrando, excluindo, bloqueando, onEncerrar, onBloquear, onExcluir }) {
  const ocupado = encerrando || excluindo || bloqueando;
  return (
    <div className="space-y-2">
      {(ativa || !temAparelho) && (
        <p className="text-[12px] text-[var(--pp-text-muted)]">
          {ativa ? "Encerrar derruba a sessão no aparelho na hora. " : ""}
          {!temAparelho && "Sem ID de aparelho nesta sessão — bloqueio indisponível (usuário precisa relogar após a migration 101)."}
        </p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <PrimeButton onClick={onExcluir} disabled={ocupado} variante="ghost" className="!border-[#C81E4A]/30 !text-[#C81E4A]">
          {excluindo ? "Excluindo…" : "Excluir registro"}
        </PrimeButton>
        {temAparelho && (
          <PrimeButton onClick={onBloquear} disabled={ocupado} variante="danger">
            {bloqueando ? "Bloqueando…" : "Bloquear este dispositivo"}
          </PrimeButton>
        )}
        {ativa && (
          <PrimeButton onClick={onEncerrar} disabled={ocupado} variante="danger">
            {encerrando ? "Encerrando…" : "Encerrar sessão remotamente"}
          </PrimeButton>
        )}
      </div>
    </div>
  );
}

// Janela com tudo sobre uma sessão de acesso. `acoes` = estado e cliques dos botões do rodapé.
export default function DetalheSessao({ sessao, aberto, onFechar, eventos, pageStays, ...acoes }) {
  if (!aberto || !sessao) return null;

  return (
    <ModalCentral
      ariaLabel="Detalhes da sessão"
      titulo={sessao.usuarioNome || "Usuário"}
      badges={<Presenca presence={classificarPresenca(sessao)} />}
      colunas={2}
      tamanho="xl"
      onFechar={onFechar}
      rodape={<Acoes ativa={sessao.status === "active"} temAparelho={!!sessao.deviceId} {...acoes} />}
    >
      {gruposDaSessao(sessao).map(([titulo, campos]) => (
        <Grupo key={titulo} titulo={titulo}>
          {campos.map(([rotulo, valor]) => <Campo key={rotulo} rotulo={rotulo} valor={valor} />)}
        </Grupo>
      ))}
      <Historico titulo="Permanência por tela" itens={pageStays} vazio="Nenhuma permanência registrada nesta sessão." desenhar={desenharPermanencia} />
      <Historico titulo="Eventos da sessão" itens={eventos} vazio="Nenhum evento registrado." desenhar={desenharEvento} />
    </ModalCentral>
  );
}
