import { Eye, Trash2, Unlock } from "lucide-react";
import { rotuloEventoAcesso } from "../../../lib/accessControl/constants.js";
import {
  classificarPresenca, duracaoSessaoMs, formatarDuracao, formatarDataHora, formatarHora, formatarTempoRelativo,
} from "../../../lib/accessControl/sessionDuration.js";
import { formatarLocalizacao, formatarMarcaModelo, mascararIp, rotuloDispositivo } from "../../../lib/accessControl/deviceInfo.js";

const BTN_ICONE = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white transition disabled:opacity-40";

export function Presenca({ presence }) {
  const tom = {
    online: "bg-[rgba(94,140,49,0.12)] text-[#3F6420]",
    inativo: "bg-[rgba(243,133,37,0.12)] text-[#F38525]",
  }[presence] || "bg-[#F2F4F5] text-[var(--pp-text-muted)]";
  const rotulo = presence === "online" ? "Online" : presence === "inativo" ? "Inativo" : "Offline";
  return <span className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${tom}`}>{rotulo}</span>;
}

// Linha comum das quatro listas: texto à esquerda, ações à direita (abaixo, no celular).
function Linha({ titulo, selo = null, linhas, acoes = null }) {
  return (
    <li data-testid="acesso-linha" className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-[var(--pp-text)]">
          <span className="min-w-0 break-words">{titulo}</span>{selo}
        </p>
        {linhas.filter(Boolean).map((l, i) => <p key={i} className="break-words text-xs text-[var(--pp-text-muted)]">{l}</p>)}
      </div>
      {acoes && <div className="flex shrink-0 justify-end gap-2">{acoes}</div>}
    </li>
  );
}

const Lista = ({ children }) => <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">{children}</ul>;
const juntar = (...partes) => partes.filter(Boolean).join(" · ");

export function ListaSessoes({ rows, historico, agora, excluindo, onDetalhe, onExcluir }) {
  return (
    <Lista>
      {rows.map((s) => {
        const aparelho = [s.os, s.browser].filter(Boolean).join(" • ") || rotuloDispositivo(s);
        const quando = historico
          ? juntar(`Entrou ${formatarDataHora(s.loginAt)}`, s.logoutAt ? `saiu ${formatarHora(s.logoutAt)}` : "", `ficou ${formatarDuracao(duracaoSessaoMs(s, agora))}`)
          : juntar(`Entrou ${formatarHora(s.loginAt)}`, `há ${formatarDuracao(duracaoSessaoMs(s, agora))}`, `última atividade ${formatarTempoRelativo(s.lastActivityAt, agora)}`);
        return (
          <Linha key={s.id} titulo={s.usuarioNome} selo={<Presenca presence={classificarPresenca(s, agora)} />}
            linhas={[
              juntar(s.usuarioPerfil, s.lojaNome),
              quando,
              juntar(...new Set([formatarMarcaModelo(s), s.deviceType, aparelho]), s.isPwa ? "PWA" : "", mascararIp(s.ipAddress), formatarLocalizacao(s)),
            ]}
            acoes={(
              <>
                <button type="button" aria-label={`Ver detalhes de ${s.usuarioNome}`} title="Detalhes" onClick={() => onDetalhe(s)} className={`${BTN_ICONE} text-[#012E46] hover:border-[#012E46]`}>
                  <Eye size={16} aria-hidden="true" />
                </button>
                <button type="button" aria-label={`Excluir registro de ${s.usuarioNome}`} title="Excluir registro" disabled={excluindo} onClick={() => onExcluir(s)} className={`${BTN_ICONE} text-[#C81E4A] hover:border-[#C81E4A]`}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </>
            )} />
        );
      })}
    </Lista>
  );
}

export function ListaBloqueados({ rows, ocupado, onDesbloquear }) {
  return (
    <Lista>
      {rows.map((b) => {
        const nome = b.deviceLabel || [b.os, b.browser].filter(Boolean).join(" • ") || "Aparelho";
        return (
          <Linha key={b.id} titulo={nome}
            linhas={[
              juntar(b.usuarioNome, `bloqueado em ${formatarDataHora(b.blockedAt)}`, b.bloqueadoPorNome ? `por ${b.bloqueadoPorNome}` : ""),
              b.motivo,
              b.deviceId ? `Aparelho ${String(b.deviceId).slice(0, 22)}…` : "",
            ]}
            acoes={(
              <button type="button" disabled={ocupado} onClick={() => onDesbloquear(b)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46] disabled:opacity-40">
                <Unlock size={15} aria-hidden="true" />Desbloquear
              </button>
            )} />
        );
      })}
    </Lista>
  );
}

export function ListaEventos({ rows, excluindo, onExcluir }) {
  return (
    <Lista>
      {rows.map((ev) => (
        <Linha key={ev.id} titulo={<span className="text-[#C81E4A]">{rotuloEventoAcesso(ev.eventType)}</span>}
          linhas={[juntar(ev.usuarioNome || ev.metadata?.email, formatarDataHora(ev.createdAt)), ev.description]}
          acoes={(
            <button type="button" aria-label="Excluir evento" title="Excluir evento" disabled={excluindo} onClick={() => onExcluir(ev)} className={`${BTN_ICONE} text-[#C81E4A] hover:border-[#C81E4A]`}>
              <Trash2 size={16} aria-hidden="true" />
            </button>
          )} />
      ))}
    </Lista>
  );
}

export function ListaPermanencia({ rows, porUsuario }) {
  return (
    <Lista>
      {rows.map((r) => (
        <Linha key={r.chave} titulo={r.rotulo || "—"}
          linhas={[juntar(`${r.visitas} ${Number(r.visitas) === 1 ? "visita" : "visitas"}`, porUsuario ? "" : `${r.usuarios} ${Number(r.usuarios) === 1 ? "usuário" : "usuários"}`, r.detalhe)]}
          acoes={<span className="text-sm font-semibold tabular-nums text-[#012E46]">{formatarDuracao(r.tempoMs)}</span>} />
      ))}
    </Lista>
  );
}
