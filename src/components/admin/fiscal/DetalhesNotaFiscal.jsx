import { useEffect, useMemo, useState } from "react";
import { buscarHistoricoDocumento, conferirNotaSefaz, explicarNota, linhaDoHistorico, textoDiagnostico } from "../../../lib/fiscal/notasFiscais";
import { postarApiFiscal } from "../../../lib/fiscal/emissaoPdv";
import { buscarXmlDaNota, consumidorDoXml, mascaraDocumentoFiscal } from "../../../lib/fiscal/xmlNota";
import { agruparTentativas, camposTecnicos, categoriaDoEvento, fraseDaTentativa, resumoDasTentativas } from "../../../lib/fiscal/historicoTentativas";

/*
 * Painel "Detalhes e histórico" de uma nota, em duas abas:
 *  - Detalhes: o que aconteceu (explicação e próximo passo), os dados da nota e as ações feitas nesta tela.
 *  - Histórico: agrupado POR TENTATIVA DE ENVIO. Cada cartão traz o que foi preparado antes, o resultado
 *    da SEFAZ, a causa provável, o que fazer e (para o técnico) os campos técnicos de cada evento.
 */

// ---- Estilos reaproveitados ----
const CLASSE_BOTAO_LEVE = "inline-flex min-h-9 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#012E46] hover:border-[#012E46]";
const CLASSE_ROTULO_PEQUENO = "text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";
const CLASSE_CAIXA_BRANCA = "mt-3 rounded-lg border border-[var(--pp-border)] bg-white px-3 py-2";
const CLASSE_TEXTO_ERRO = "text-[#C81E4A]";
const CLASSE_TEXTO_OK = "text-[#1F7A3D]";

// Cor do selo e da borda do cartão conforme o resultado da tentativa.
const PAR_VERDE = ["bg-[#E8F5EC] text-[#1F7A3D]", "border-[#BFE3CB]"];
const PAR_VERMELHO = ["bg-[#FDECEF] text-[#C81E4A]", "border-[#F5C2CD]"];
const PAR_AMARELO = ["bg-[#FEF3E2] text-[#8A5200]", "border-[#F8D9A8]"];
const PAR_NEUTRO = ["bg-[#EEF2F5] text-[#012E46]", "border-[var(--pp-border)]"];
const COR_RESULTADO = {
  autorizada: PAR_VERDE,
  rejeitada: PAR_VERMELHO,
  tecnica: PAR_VERMELHO,
  tecnica_apos: PAR_AMARELO,
  nao_recebida: PAR_AMARELO,
  sem_resposta: PAR_AMARELO,
  sem_confirmacao: PAR_AMARELO,
  interrompida: PAR_NEUTRO,
  em_andamento: PAR_NEUTRO,
};
const QUEM_RESOLVE = { cliente: "Cliente", tecnico: "Técnico", contador: "Contador" };
const FILTROS = [["tudo", "Tudo"], ["envios", "Envios à SEFAZ"], ["manutencoes", "Manutenções"], ["sistema", "Sistema"]];
const STATUS_EMITIDOS = ["autorizado", "cancelado"];

const FORMATO_DATA_HORA = { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" };

function formatarDataHora(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", FORMATO_DATA_HORA);
}

// Tempo de resposta em texto curto: "menos de 1 s", "12 s" ou "1 min 5 s".
function textoDaDuracao(ms) {
  if (ms == null) return null;
  if (ms < 1000) return "menos de 1 s";
  if (ms < 60000) return `${Math.round(ms / 1000)} s`;
  return `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`;
}

const maisRecentePrimeiro = (a, b) => String(b.criado_em).localeCompare(String(a.criado_em));

// Copia para a área de transferência; se o navegador negar, tenta pelo textarea escondido.
async function copiarParaAreaDeTransferencia(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch { /* sem permissão de área de transferência */ }
  try {
    const campo = document.createElement("textarea");
    campo.value = texto;
    campo.style.position = "fixed";
    campo.style.opacity = "0";
    document.body.appendChild(campo);
    campo.select();
    const copiou = document.execCommand("copy");
    campo.remove();
    return copiou;
  } catch {
    return false;
  }
}

/** Linha de um evento de preparo (antes de uma tentativa): manutenção com usuário/motivo/alterações, data renovada, refeito… */
function EventoDePreparo({ linha }) {
  const evento = linha.bruto;
  const payload = evento?.payload || {};

  if (evento?.tipo === "MANUTENCAO_FISCAL") {
    const alteracoes = Array.isArray(payload.alteracoes) ? payload.alteracoes : [];
    const autor = payload.usuario?.nome || payload.usuario?.email || "usuário não identificado";
    return (
      <li className="rounded-lg border border-[#F8D9A8] bg-[#FEF3E2] px-2 py-1.5 text-[12px]" data-testid="evento-manutencao">
        <span className="font-semibold text-[#8A5200]">Manutenção fiscal</span> · {formatarDataHora(evento.criado_em)} · por <b>{autor}</b>
        <span className="block text-[var(--pp-text-body)]">Motivo: {payload.motivo || "—"}</span>
        {alteracoes.length > 0 && (
          <ul className="mt-0.5 list-disc pl-4 text-[11px] text-[var(--pp-text-body)]">
            {alteracoes.map((a, i) => <li key={i}>{a.campo}: “{a.de || "vazio"}” → “{a.para || "vazio"}”</li>)}
          </ul>
        )}
      </li>
    );
  }
  if (evento?.tipo === "DH_EMISSAO_RENOVADA") {
    return <li className="text-[12px] text-[var(--pp-text-body)]">{formatarDataHora(evento.criado_em)} · Data/hora de emissão renovada para o reenvio ({formatarDataHora(payload.dhEmi)}).</li>;
  }
  return (
    <li className="text-[12px] text-[var(--pp-text-body)]">
      {formatarDataHora(evento?.criado_em)} · <span className="font-semibold">{linha.titulo}</span>{linha.texto ? ` — ${linha.texto}` : ""}
    </li>
  );
}

function ListaDeEventos({ eventos, linhasPorId }) {
  return eventos.map((e) => linhasPorId.get(e.id)).filter(Boolean).map((linha) => <EventoDePreparo key={linha.id} linha={linha} />);
}

function BlocoCausaEAcao({ analise }) {
  const caixa = "rounded-lg bg-[var(--pp-bg)] px-2 py-1.5";
  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-2" data-testid="analise-tentativa">
      <div className={caixa}>
        <p className={CLASSE_ROTULO_PEQUENO}>Causa provável</p>
        <p className="text-[12px] text-[var(--pp-text-body)]">{analise.causa}</p>
      </div>
      <div className={caixa}>
        <p className={CLASSE_ROTULO_PEQUENO}>O que fazer · {QUEM_RESOLVE[analise.quem] || "Cliente"}</p>
        <p className="text-[12px] font-semibold text-[var(--pp-text)]">{analise.acao}</p>
      </div>
    </div>
  );
}

function DetalhesTecnicosDaTentativa({ eventos }) {
  return (
    <details className="mt-2" data-testid="detalhes-tecnicos">
      <summary className="cursor-pointer text-[12px] font-semibold text-[#012E46]">Detalhes técnicos</summary>
      <div className="mt-1 space-y-2">
        {eventos.map((e) => (
          <div key={e.id} className="rounded-lg border border-[var(--pp-border)] px-2 py-1">
            <p className="text-[11px] font-semibold text-[var(--pp-text)]">{formatarDataHora(e.criado_em)} · {e.tipo}</p>
            <dl className="grid gap-x-3 sm:grid-cols-[auto_1fr]">
              {camposTecnicos(e).filter(([nome]) => nome !== "Evento").map(([nome, valor]) => (
                <div key={nome} className="contents">
                  <dt className="text-[11px] text-[var(--pp-text-muted)]">{nome}</dt>
                  <dd className="break-all text-[11px] text-[var(--pp-text)]">{valor}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </details>
  );
}

function CartaoTentativa({ t, linhasPorId, maisRecente, mostrarPreparo }) {
  const [corDoSelo, corDaBorda] = COR_RESULTADO[t.resultado.tipo] || COR_RESULTADO.sem_confirmacao;
  const duracao = textoDaDuracao(t.duracaoMs);
  const preparo = t.preparo.map((e) => linhasPorId.get(e.id)).filter(Boolean);
  const { resultado } = t;

  return (
    <li className={`rounded-xl border bg-white p-3 ${corDaBorda}`} data-testid="tentativa" data-numero={t.numero} data-resultado={resultado.tipo}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-semibold text-[var(--pp-text)]">
          {t.consulta ? "Consulta à SEFAZ" : `Tentativa ${t.numero}`}
          {maisRecente ? <span className="ml-1 text-[11px] font-semibold text-[var(--pp-text-muted)]">(mais recente)</span> : null}
        </p>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${corDoSelo}`}>{resultado.titulo}</span>
      </div>
      <p className="text-[12px] text-[var(--pp-text-muted)]">
        {formatarDataHora(t.inicio)}{duracao ? ` · resposta em ${duracao}` : ""}{resultado.protocolo ? ` · protocolo ${resultado.protocolo}` : ""}
      </p>
      {resultado.xMotivo && <p className="mt-1 break-words text-[12px] font-semibold text-[var(--pp-text)]">“{resultado.xMotivo}”</p>}

      {resultado.tipo !== "autorizada" && <BlocoCausaEAcao analise={t.analise} />}

      {mostrarPreparo && preparo.length > 0 && (
        <div className="mt-2" data-testid="preparo-tentativa">
          <p className={CLASSE_ROTULO_PEQUENO}>Antes desta tentativa</p>
          <ul className="mt-1 space-y-1">{preparo.map((linha) => <EventoDePreparo key={linha.id} linha={linha} />)}</ul>
        </div>
      )}

      <DetalhesTecnicosDaTentativa eventos={[...t.preparo, ...t.eventos]} />
    </li>
  );
}

// ---- Aba "Detalhes" ----
function CaixaDeValidacaoSefaz({ ultimaConferencia, conferencia, onConferir }) {
  const linhaConferida = ultimaConferencia ? linhaDoHistorico(ultimaConferencia) : null;
  return (
    <div className={CLASSE_CAIXA_BRANCA} data-testid="validacao-sefaz">
      <p className={CLASSE_ROTULO_PEQUENO}>Validação na base nacional da SEFAZ</p>
      <p className="mt-0.5 text-[12px] text-[var(--pp-text-body)]">Esta nota é definitiva: o XML, a chave e o protocolo não podem ser alterados. Para confirmar que ela consta como válida na SEFAZ, confira abaixo (a conferência só lê e fica registrada no histórico).</p>
      {linhaConferida && (
        <p className={`mt-1 text-[12px] font-semibold ${linhaConferida.falha ? CLASSE_TEXTO_ERRO : CLASSE_TEXTO_OK}`} data-testid="ultima-conferencia">
          Última conferência {formatarDataHora(linhaConferida.quando)}: {linhaConferida.texto}
        </p>
      )}
      {!linhaConferida && <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">Ainda não conferida nesta tela.</p>}
      {conferencia.texto && <p role="status" className={`mt-1 text-[12px] font-semibold ${conferencia.ok ? CLASSE_TEXTO_OK : CLASSE_TEXTO_ERRO}`} data-testid="resultado-conferencia">{conferencia.texto}</p>}
      <button type="button" className={`${CLASSE_BOTAO_LEVE} mt-2`} disabled={conferencia.ocupado} onClick={onConferir} data-testid="btn-conferir-sefaz">
        {conferencia.ocupado ? "Consultando a SEFAZ…" : "Conferir na SEFAZ"}
      </button>
    </div>
  );
}

function CaixaDaBaixaDoNumero({ nota, baixa }) {
  return (
    <div className={CLASSE_CAIXA_BRANCA} data-testid="baixa-numero">
      <p className={CLASSE_ROTULO_PEQUENO}>{nota.protocolo ? "Número inutilizado na SEFAZ" : "Número não usado"}</p>
      {baixa
        ? <p className="mt-0.5 text-[12px] text-[var(--pp-text-body)]">{formatarDataHora(baixa.criado_em)} · {linhaDoHistorico(baixa).texto}</p>
        : <p className="mt-0.5 text-[12px] text-[var(--pp-text-muted)]">Carregando o registro…</p>}
    </div>
  );
}

function ExplicacaoDaNota({ explicacao }) {
  const erro = explicacao.tom === "erro";
  return (
    <div className={`mt-2 rounded-lg border px-3 py-2 ${erro ? "border-[#F5C2CD] bg-[#FDECEF]" : "border-[#F8D9A8] bg-[#FEF3E2]"}`} data-testid="explicacao-nota">
      <p className={`text-[13px] font-semibold ${erro ? CLASSE_TEXTO_ERRO : "text-[#8A5200]"}`}>{explicacao.titulo}</p>
      <p className="mt-0.5 text-[12px] text-[var(--pp-text-body)]">{explicacao.causa}</p>
      {explicacao.passos.length > 0 && (
        <ul className="mt-1 list-disc pl-4 text-[12px] font-semibold text-[var(--pp-text)]">
          {explicacao.passos.map((passo) => <li key={passo}>{passo}</li>)}
        </ul>
      )}
    </div>
  );
}

function AcoesFeitasNestaTela({ tentativas }) {
  return (
    <>
      <p className={`mt-3 ${CLASSE_ROTULO_PEQUENO}`}>Ações feitas nesta tela</p>
      <ol className="mt-1 space-y-1.5" data-testid="tentativas-lista">
        {tentativas.map((acao, i) => (
          <li key={`${acao.quando}-${i}`} className="flex gap-2 text-[12px]">
            <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${acao.ok ? "bg-[#1F7A3D]" : "bg-[#C81E4A]"}`} aria-hidden="true" />
            <span className="min-w-0">
              <span className="font-semibold text-[var(--pp-text)]">{acao.acao}</span>
              <span className="text-[var(--pp-text-muted)]"> · {formatarDataHora(acao.quando)}</span>
              <span className="block break-words text-[var(--pp-text-body)]">{acao.texto}</span>
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

// Texto do campo "CPF/CNPJ do consumidor": undefined = ainda consultando o XML, null = nota sem documento.
function textoDoConsumidor(consumidor) {
  if (consumidor === undefined) return "consultando o XML…";
  if (!consumidor) return "não identificado (a nota saiu sem CPF/CNPJ)";
  return `${consumidor.tipo} ${mascaraDocumentoFiscal(consumidor.documento)} (consta no XML enviado à SEFAZ)`;
}

function montarCamposDaNota(nota, consumidor) {
  const campos = [
    ["Situação", `${nota.status}${nota.cStat != null ? ` · código ${nota.cStat}` : ""}`],
    ["Motivo / resposta", nota.xMotivo || "—"],
    ["Chave de acesso", nota.chave || "ainda não gerada"],
    ["Protocolo", nota.protocolo || "—"],
  ];
  if (STATUS_EMITIDOS.includes(nota.status)) campos.push(["CPF/CNPJ do consumidor na nota", textoDoConsumidor(consumidor)]);
  campos.push(
    ["Ambiente", nota.ambiente === "homologacao" ? "Homologação (teste, sem valor fiscal)" : "Produção"],
    ["Tipo de emissão", Number(nota.tpEmis || 1) === 1 ? "Normal" : `Contingência (${nota.tpEmis})`],
    ["Criada em", formatarDataHora(nota.criadoEm)],
    ["Autorizada em", nota.dhAutorizacao ? formatarDataHora(nota.dhAutorizacao) : "—"],
  );
  return campos;
}

// ---- Aba "Histórico" ----
function ResumoDoHistorico({ resumo }) {
  return (
    <p className="rounded-lg bg-white px-3 py-2 text-[12px] text-[var(--pp-text)]" data-testid="historico-resumo">
      <b>{resumo.envios}</b> tentativa(s) de envio
      {resumo.rejeicoes ? <> · <b>{resumo.rejeicoes}</b> rejeição(ões) da SEFAZ</> : null}
      {resumo.falhasTecnicas ? <> · <b>{resumo.falhasTecnicas}</b> falha(s) técnica(s)</> : null}
      {resumo.consultas ? <> · <b>{resumo.consultas}</b> consulta(s)</> : null}
      {resumo.manutencoes ? <> · <b>{resumo.manutencoes}</b> manutenção(ões) fiscal(is)</> : null}
      {resumo.ultima ? <span className="block text-[var(--pp-text-muted)]">Última: {fraseDaTentativa(resumo.ultima)}</span> : null}
    </p>
  );
}

function FiltrosDoHistorico({ filtro, onEscolher }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Filtrar o histórico por tipo">
      {FILTROS.map(([id, rotulo]) => (
        <button key={id} type="button" aria-pressed={filtro === id} data-testid={`filtro-${id}`} onClick={() => onEscolher(id)}
          className={`rounded-full border px-3 py-1 text-[12px] font-semibold ${filtro === id ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}>{rotulo}</button>
      ))}
    </div>
  );
}

function ListaSimplesDeEventos({ testid, espaco, eventos, linhasPorId, vazio }) {
  return (
    <ul className={`mt-2 ${espaco}`} data-testid={testid}>
      <ListaDeEventos eventos={eventos} linhasPorId={linhasPorId} />
      {eventos.length === 0 && <li className="text-[12px] text-[var(--pp-text-muted)]">{vazio}</li>}
    </ul>
  );
}

function CorpoDoHistorico({ filtro, onEscolherFiltro, grupo, resumo, manutencoes, sistema, linhasPorId }) {
  const mostrarTentativas = filtro === "tudo" || filtro === "envios";
  return (
    <>
      <ResumoDoHistorico resumo={resumo} />
      <FiltrosDoHistorico filtro={filtro} onEscolher={onEscolherFiltro} />

      {mostrarTentativas && (
        <ol className="mt-2 space-y-2" data-testid="historico-tentativas">
          {[...grupo.tentativas].reverse().map((t, i) => <CartaoTentativa key={t.numero} t={t} linhasPorId={linhasPorId} maisRecente={i === 0} mostrarPreparo={filtro === "tudo"} />)}
          {grupo.tentativas.length === 0 && <li className="text-[12px] text-[var(--pp-text-muted)]">Nenhuma tentativa de envio à SEFAZ registrada ainda.</li>}
        </ol>
      )}
      {filtro === "tudo" && grupo.depois.length > 0 && (
        <div className="mt-2" data-testid="historico-depois">
          <p className={CLASSE_ROTULO_PEQUENO}>Depois da última tentativa (preparando a próxima)</p>
          <ul className="mt-1 space-y-1"><ListaDeEventos eventos={grupo.depois} linhasPorId={linhasPorId} /></ul>
        </div>
      )}
      {filtro === "manutencoes" && <ListaSimplesDeEventos testid="historico-manutencoes" espaco="space-y-1.5" eventos={manutencoes} linhasPorId={linhasPorId} vazio="Nenhuma manutenção fiscal registrada nesta nota." />}
      {filtro === "sistema" && <ListaSimplesDeEventos testid="historico-sistema" espaco="space-y-1" eventos={sistema} linhasPorId={linhasPorId} vazio="Nenhum evento do sistema." />}
    </>
  );
}

export default function DetalhesNotaFiscal({ nota, supabase, tentativas = [], onFechar }) {
  const [aba, setAba] = useState("detalhes");
  const [filtro, setFiltro] = useState("tudo");
  const [hist, setHist] = useState({ carregando: true, linhas: [], erro: "", pendente: false });
  const [copiado, setCopiado] = useState("");
  const [versao, setVersao] = useState(0); // sobe depois de uma conferência: recarrega o histórico
  const [conferencia, setConferencia] = useState({ ocupado: false, ok: null, texto: "" });
  // Consumidor (CPF/CNPJ) que realmente foi no XML da nota: undefined = carregando, null = não identificado.
  const [consumidor, setConsumidor] = useState(undefined);
  const explicacao = explicarNota(nota);
  const notaEmitidaOuCancelada = STATUS_EMITIDOS.includes(nota.status);

  // Histórico da nota (recarrega quando a situação muda ou depois de uma conferência).
  useEffect(() => {
    let vivo = true;
    buscarHistoricoDocumento(supabase, nota.id)
      .then((linhas) => { if (vivo) setHist({ carregando: false, linhas, erro: "", pendente: false }); })
      .catch((e) => { if (vivo) setHist({ carregando: false, linhas: [], erro: e.message, pendente: e.code === "MIGRACAO_PENDENTE" }); });
    return () => { vivo = false; };
  }, [supabase, nota.id, nota.status, nota.cStat, versao]);

  // Documento do consumidor, lido do XML (só existe XML para nota autorizada ou cancelada).
  useEffect(() => {
    let vivo = true;
    if (!STATUS_EMITIDOS.includes(nota.status)) return undefined;
    buscarXmlDaNota({ documentoId: nota.id, buscar: (corpo) => postarApiFiscal(supabase, corpo) })
      .then((r) => { if (vivo) setConsumidor(r.ok ? consumidorDoXml(r.xml) : undefined); })
      .catch(() => { if (vivo) setConsumidor(undefined); });
    return () => { vivo = false; };
  }, [supabase, nota.id, nota.status]);

  const brutos = useMemo(() => hist.linhas.map((l) => l.bruto).filter(Boolean), [hist.linhas]);
  const linhasPorId = useMemo(() => new Map(hist.linhas.map((l) => [l.id, l])), [hist.linhas]);
  const grupo = useMemo(() => agruparTentativas(brutos), [brutos]);
  const resumo = useMemo(() => resumoDasTentativas(grupo), [grupo]);
  const manutencoes = useMemo(() => brutos.filter((e) => categoriaDoEvento(e) === "manutencao").sort(maisRecentePrimeiro), [brutos]);
  const sistema = useMemo(() => brutos.filter((e) => categoriaDoEvento(e) === "sistema" && e.tipo !== "MANUTENCAO_FISCAL").sort(maisRecentePrimeiro), [brutos]);

  // Controle fiscal: a última conferência na base nacional e, se o número foi inutilizado / não usado, como e quando.
  const ultimoEventoDoTipo = (tipos) => brutos.filter((e) => tipos.includes(e.tipo)).sort(maisRecentePrimeiro)[0] || null;
  const ultimaConferencia = ultimoEventoDoTipo(["CONFERIDA_SEFAZ"]);
  const baixaDoNumero = ultimoEventoDoTipo(["INUTILIZADO", "NUMERO_NAO_USADO"]);
  const emitida = notaEmitidaOuCancelada && !!nota.chave;

  async function conferirNaSefaz() {
    setConferencia({ ocupado: true, ok: null, texto: "" });
    try {
      const r = await conferirNotaSefaz(supabase, nota.id);
      const protocolo = r.protocolo ? `, protocolo ${r.protocolo}` : "";
      const texto = r.conforme
        ? `Conforme: a SEFAZ confirma a nota (código ${r.cStat}${protocolo}).`
        : `DIVERGENTE: ${(r.divergencias || []).join(" ")}`;
      setConferencia({ ocupado: false, ok: r.conforme, texto });
      setVersao((v) => v + 1);
    } catch (e) {
      setConferencia({ ocupado: false, ok: false, texto: e.message });
    }
  }

  async function copiarDiagnostico() {
    const copiou = await copiarParaAreaDeTransferencia(textoDiagnostico(nota, hist.linhas, tentativas));
    setCopiado(copiou ? "Diagnóstico copiado. Cole na conversa com o suporte." : "Não foi possível copiar: selecione e copie o texto manualmente.");
  }

  const campos = montarCamposDaNota(nota, consumidor);
  const botaoDeAba = (id, rotulo) => (
    <button type="button" role="tab" aria-selected={aba === id} data-testid={`aba-${id}`} onClick={() => setAba(id)}
      className={`px-3 py-1.5 text-[12px] font-semibold ${aba === id ? "bg-[#012E46] text-white" : "bg-white text-[var(--pp-text-body)]"}`}>{rotulo}</button>
  );
  const sufixoDeEnvios = resumo.envios ? ` (${resumo.envios} envio${resumo.envios > 1 ? "s" : ""})` : "";
  const historicoPronto = !hist.carregando && !hist.erro;

  return (
    <div className="mt-2 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3" data-testid="detalhes-nota">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-semibold text-[var(--pp-text)]">Detalhes e histórico</p>
        <div className="flex gap-2">
          <button type="button" className={CLASSE_BOTAO_LEVE} onClick={copiarDiagnostico}>Copiar diagnóstico</button>
          <button type="button" className={CLASSE_BOTAO_LEVE} onClick={onFechar}>Fechar</button>
        </div>
      </div>
      {copiado && <p role="status" className={`mt-1 text-[12px] font-semibold ${CLASSE_TEXTO_OK}`}>{copiado}</p>}

      <div className="mt-2 inline-flex overflow-hidden rounded-xl border border-[var(--pp-border)]" role="tablist" aria-label="Detalhes e histórico">
        {botaoDeAba("detalhes", "Detalhes")}
        {botaoDeAba("historico", `Histórico${sufixoDeEnvios}`)}
      </div>

      {aba === "detalhes" && (
        <div data-testid="painel-detalhes">
          {explicacao && <ExplicacaoDaNota explicacao={explicacao} />}
          <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {campos.map(([nome, valor]) => (
              <div key={nome} className="min-w-0">
                <dt className={CLASSE_ROTULO_PEQUENO}>{nome}</dt>
                <dd className="break-words text-[12px] text-[var(--pp-text)]">{valor}</dd>
              </div>
            ))}
          </dl>
          {emitida && <CaixaDeValidacaoSefaz ultimaConferencia={ultimaConferencia} conferencia={conferencia} onConferir={conferirNaSefaz} />}
          {nota.status === "descartado" && <CaixaDaBaixaDoNumero nota={nota} baixa={baixaDoNumero} />}
          {tentativas.length > 0 && <AcoesFeitasNestaTela tentativas={tentativas} />}
        </div>
      )}

      {aba === "historico" && (
        <div data-testid="painel-historico" className="mt-2">
          {hist.carregando && <p className="text-[12px] text-[var(--pp-text-muted)]">Carregando o histórico…</p>}
          {!hist.carregando && hist.erro && (
            <p className={`text-[12px] ${hist.pendente ? "text-[var(--pp-laranja)]" : CLASSE_TEXTO_ERRO}`} data-testid="historico-erro">
              {hist.erro}{hist.pendente ? " Peça para rodar o script no banco. Enquanto isso, a aba Detalhes já mostra a situação e o motivo atuais." : ""}
            </p>
          )}
          {historicoPronto && brutos.length === 0 && <p className="text-[12px] text-[var(--pp-text-muted)]">Nenhum evento registrado ainda.</p>}
          {historicoPronto && brutos.length > 0 && (
            <CorpoDoHistorico filtro={filtro} onEscolherFiltro={setFiltro} grupo={grupo} resumo={resumo} manutencoes={manutencoes} sistema={sistema} linhasPorId={linhasPorId} />
          )}
        </div>
      )}
    </div>
  );
}
