import ModalCentral from "../../ModalCentral.jsx";
import { PrimeButton } from "../../Prime";
import { rotuloEventoAcesso } from "../../../lib/accessControl/constants.js";
import {
  classificarPresenca, duracaoSessaoMs, formatarDuracao, formatarDataHora, formatarHora, formatarTempoRelativo,
} from "../../../lib/accessControl/sessionDuration.js";
import { formatarLocalizacao, formatarMarcaModelo } from "../../../lib/accessControl/deviceInfo.js";
import { Presenca } from "./ListasAcessos.jsx";

function InfoGroup({ titulo, children }) {
  return (
    <section className="rounded-2xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.035)] p-3.5">
      <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#012E46]">{titulo}</h4>
      <dl className="space-y-2">{children}</dl>
    </section>
  );
}

function InfoRow({ label, value }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] items-start gap-2 border-b border-[var(--pp-border)] pb-2 last:border-0 last:pb-0">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">{label}</dt>
      <dd className="break-all text-sm font-semibold text-[var(--pp-text)]">{value ?? "—"}</dd>
    </div>
  );
}

export default function DetalheSessao({
  sessao,
  aberto,
  onFechar,
  eventos,
  pageStays,
  encerrando,
  excluindo,
  bloqueando,
  onEncerrar,
  onBloquear,
  onExcluir,
}) {
  if (!aberto || !sessao) return null;
  const presence = classificarPresenca(sessao);
  const podeEncerrar = sessao.status === "active";
  const podeBloquear = !!sessao.deviceId;
  const busy = encerrando || excluindo || bloqueando;
  return (
    <ModalCentral ariaLabel="Detalhes da sessão" titulo={sessao.usuarioNome || "Usuário"} badges={<Presenca presence={presence} />} colunas={2} tamanho="xl" onFechar={onFechar}
      rodape={
        <div className="space-y-2">
          {(podeEncerrar || !podeBloquear) && (
            <p className="text-[12px] text-[var(--pp-text-muted)]">
              {podeEncerrar ? "Encerrar derruba a sessão no aparelho na hora. " : ""}
              {!podeBloquear && "Sem ID de aparelho nesta sessão — bloqueio indisponível (usuário precisa relogar após a migration 101)."}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <PrimeButton variante="ghost" className="!border-[#C81E4A]/30 !text-[#C81E4A]" disabled={busy} onClick={onExcluir}>
              {excluindo ? "Excluindo…" : "Excluir registro"}
            </PrimeButton>
            {podeBloquear && (
              <PrimeButton variante="danger" disabled={busy} onClick={onBloquear}>
                {bloqueando ? "Bloqueando…" : "Bloquear este dispositivo"}
              </PrimeButton>
            )}
            {podeEncerrar && (
              <PrimeButton variante="danger" disabled={busy} onClick={onEncerrar}>
                {encerrando ? "Encerrando…" : "Encerrar sessão remotamente"}
              </PrimeButton>
            )}
          </div>
        </div>
      }>
          <InfoGroup titulo="Identificação">
            <InfoRow label="Perfil" value={sessao.usuarioPerfil} />
            <InfoRow label="Estabelecimento" value={sessao.lojaNome} />
            <InfoRow label="E-mail" value={sessao.usuarioEmail} />
          </InfoGroup>

          <InfoGroup titulo="Atividade da sessão">
            <InfoRow label="Login" value={formatarDataHora(sessao.loginAt)} />
            <InfoRow label="Tempo conectado" value={formatarDuracao(duracaoSessaoMs(sessao))} />
            <InfoRow label="Última atividade" value={formatarTempoRelativo(sessao.lastActivityAt)} />
            <InfoRow label="Saída" value={sessao.logoutAt ? formatarDataHora(sessao.logoutAt) : "—"} />
          </InfoGroup>

          <InfoGroup titulo="Dispositivo">
            <InfoRow label="Tipo" value={sessao.deviceType} />
            <InfoRow label="Marca / modelo" value={formatarMarcaModelo(sessao)} />
            <InfoRow label="Sistema" value={sessao.os} />
            <InfoRow label="Navegador" value={[sessao.browser, sessao.browserVersion].filter(Boolean).join(" ") || "—"} />
            <InfoRow label="Aplicação" value={sessao.isPwa ? "PWA" : "Navegador"} />
            <InfoRow label="ID aparelho" value={sessao.deviceId ? `${String(sessao.deviceId).slice(0, 18)}…` : "—"} />
          </InfoGroup>

          <InfoGroup titulo="Rede e localização">
            <InfoRow label="IP" value={sessao.ipAddress || "—"} />
            <InfoRow label="Cidade" value={sessao.city || "—"} />
            <InfoRow label="Estado / UF" value={sessao.state || "—"} />
            <InfoRow label="País" value={sessao.country || "—"} />
            <InfoRow label="Localização" value={formatarLocalizacao(sessao)} />
          </InfoGroup>

          <InfoGroup titulo="Permanência por tela">
            {pageStays.length === 0 ? (
              <p className="text-sm text-[var(--pp-text-muted)]">Nenhuma permanência registrada nesta sessão.</p>
            ) : (
              <ul className="space-y-2">
                {pageStays.map((ps) => (
                  <li key={ps.id} className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-[var(--pp-text)]">{ps.screenLabel || ps.screenKey}</p>
                      <p className="shrink-0 text-xs font-semibold tabular-nums text-[#012E46]">
                        {formatarDuracao(ps.durationMs)}
                      </p>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">
                      {formatarHora(ps.startedAt)}
                      {ps.endedAt ? ` → ${formatarHora(ps.endedAt)}` : " · em andamento"}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </InfoGroup>

          <InfoGroup titulo="Eventos da sessão">
            {eventos.length === 0 ? (
              <p className="text-sm text-[var(--pp-text-muted)]">Nenhum evento registrado.</p>
            ) : (
              <ul className="space-y-2">
                {eventos.map((ev) => (
                  <li key={ev.id} className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2">
                    <p className="text-xs font-semibold text-[#012E46]">{formatarHora(ev.createdAt)}</p>
                    <p className="text-sm font-semibold text-[var(--pp-text)]">
                      {rotuloEventoAcesso(ev.eventType)}
                      {ev.description ? ` — ${ev.description}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </InfoGroup>
    </ModalCentral>
  );
}

