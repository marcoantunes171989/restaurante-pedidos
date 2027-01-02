import { useEffect, useMemo, useState } from "react";
import {
  buscarEmitenteFiscal, resumoCredenciaisFiscais, listarSeriesFiscais, buscarConfigFiscalVenda, resumoTabelasIbpt, resumoIbptApi,
} from "../../../lib/fiscal/fiscalApi";
import { lerNotasParaAvisos } from "../../../lib/fiscal/notasFiscais";
import { alertasFiscais } from "../../../lib/fiscal/alertasFiscais";
import { passosAtivacao } from "../../../lib/fiscal/ativacaoFiscal";
import { indicadoresNotas, inicioDoDiaBr, alertaIbpt, destinoDoPasso, destinoDoAlerta, statusGeral } from "../../../lib/fiscal/painelFiscal";
import { CarregandoTexto } from "../../Estados.jsx";
import { PrimeButton } from "../../Prime.jsx";
import { AcaoDaLinha, AcoesDaLinha, CLASSE_LINHA, CLASSE_LISTA, Numeros, Situacao } from "../../Lista.jsx";

// ════════════════════════════════════════════════════════════
//  Painel Fiscal (etapa 2) — visão geral SÓ DE LEITURA: nada aqui grava.
//  Junta o passo a passo "Ativar nota fiscal", os indicadores das notas e os
//  alertas; cada botão leva à tela/aba onde a ação de fato acontece.
// ════════════════════════════════════════════════════════════

const TOM = { ok: "ok", alerta: "destaque", erro: "erro", neutro: "neutro" };
const AMBIENTE = { producao: "Produção, com valor fiscal", homologacao: "Homologação, sem valor fiscal" };
const ROTULO_DO_ALERTA = { emissao: "Abrir Emissão", ibpt: "Abrir Tributos (IBPT)" };
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * @param {object} p
 * @param {(destino:{tela:string, aba:string|null})=>void} p.onIr  navega (tela do menu + aba da Tributação)
 */
export default function PainelFiscal({ supabase, lojaInfo, formasPagamento = [], produtos = [], regrasLoja = [], ctxFiscal = {}, emitenteLegado = null, onIr = () => {} }) {
  const lojaId = lojaInfo?.id ?? null;
  const [estado, setEstado] = useState({ carregando: true, erro: "", dados: null });
  const [verPassos, setVerPassos] = useState(false);
  const [leitura, setLeitura] = useState(0); // "Tentar de novo"

  useEffect(() => {
    if (lojaId == null) return undefined;
    let vivo = true;
    (async () => {
      try {
        const [emitente, credenciais, series, config, notas, ibpt, ibptApi] = await Promise.all([
          buscarEmitenteFiscal(supabase, lojaId, { legado: emitenteLegado }),
          resumoCredenciaisFiscais(supabase, lojaId).catch(() => []),
          listarSeriesFiscais(supabase, lojaId).catch(() => []),
          buscarConfigFiscalVenda(supabase, lojaId).catch(() => ({ mapaMeios: {}, taxaServicoTratamento: null })),
          lerNotasParaAvisos(supabase, lojaId, inicioDoDiaBr()).catch(() => null), // null = não leu: não é o mesmo que "sem notas"
          resumoTabelasIbpt(supabase, lojaId).catch(() => null),
          resumoIbptApi(supabase, lojaId).catch(() => null),
        ]);
        if (vivo) setEstado({ carregando: false, erro: "", dados: { emitente, credenciais, series, config, notas, ibpt, ibptApi } });
      } catch (e) {
        if (vivo) setEstado({ carregando: false, erro: e?.message || "Não foi possível carregar o painel fiscal.", dados: null });
      }
    })();
    return () => { vivo = false; };
  }, [supabase, lojaId, emitenteLegado, leitura]);

  const formas = useMemo(() => formasPagamento.filter((f) => f.active !== false && (f.nome || "").trim()), [formasPagamento]);

  const calc = useMemo(() => {
    const d = estado.dados;
    if (!d) return null;
    const bruta = passosAtivacao({ emitente: d.emitente, documentoLoja: lojaInfo?.documento || "", credenciais: d.credenciais, series: d.series, formas, config: d.config, produtos, regrasLoja, ctxFiscal, teste: null });
    // O teste de conexão só existe na tela Emissão (fica na memória dela): com a emissão já ligada, o passo é considerado feito.
    const passos = bruta.passos.map((p) => (p.id === "teste" && bruta.ligada ? { ...p, ok: true, detalhe: "Emissão em operação." } : p));
    const feitos = passos.filter((p) => p.ok).length;
    const ativacao = { ...bruta, passos, feitos, prontos: passos.filter((p) => p.id !== "ligar").every((p) => p.ok) };
    const alertas = [
      ...(d.notas ? [] : [{ id: "notas-falha", nivel: "alerta", destino: "ler-de-novo", texto: "Não foi possível ler as notas agora: os números acima não estão disponíveis." }]),
      ...alertasFiscais({ notas: d.notas || [], credenciais: d.credenciais }),
      ...[alertaIbpt(d.ibpt, new Date(), d.ibptApi)].filter(Boolean),
    ].sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "erro" ? -1 : 1));
    return { ativacao, alertas, ind: d.notas && indicadoresNotas(d.notas, new Date(), d.emitente?.nfceAmbiente), status: statusGeral({ ativacao, alertas }) };
  }, [estado.dados, formas, produtos, regrasLoja, ctxFiscal, lojaInfo?.documento]);

  if (lojaId == null) return <p className="text-[13px] text-[var(--pp-text-muted)]">Selecione uma empresa.</p>;
  if (estado.carregando) return <CarregandoTexto rotulo="Carregando painel fiscal…" />;
  if (estado.erro || !calc) return <p role="alert" className="text-sm font-semibold text-[var(--pp-danger)]">{estado.erro || "Sem dados."}</p>;

  const { ativacao, alertas, ind, status } = calc;
  const amb = estado.dados.emitente?.nfceAmbiente;
  const proximo = ativacao.passos.find((p) => !p.ok);

  const tudoPronto = !proximo; // nada a fazer: os passos concluídos ficam recolhidos
  const pendentes = ativacao.total - ativacao.feitos;

  return (
    <div className="space-y-5" data-testid="painel-fiscal">
      <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Situacao tom={TOM[status.tom]}><b className="text-[15px] font-semibold text-[#012E46]">{status.titulo}</b></Situacao>
        <span className="text-[13px] text-[var(--pp-text-muted)]">{AMBIENTE[amb] || "Emissão desligada, só simulação"}</span>
      </div>

      <div data-testid="painel-indicadores">
        <Numeros rotulo="Notas fiscais" itens={[
          { rotulo: "Autorizado hoje", valor: ind ? brl(ind.valorHoje) : "—", apoio: ind && `${ind.hoje} ${ind.hoje === 1 ? "nota" : "notas"}${amb === "homologacao" ? " de teste" : ""} hoje` },
          { rotulo: "Com problema em 7 dias", valor: ind ? ind.comProblema : "—", cor: ind?.comProblema ? "var(--pp-danger)" : null },
          { rotulo: "Em contingência", valor: ind ? ind.emContingencia : "—", apoio: ind?.emContingencia ? "aguardando envio à SEFAZ" : null },
        ]} />
      </div>

      {alertas.length > 0 && (
        <section className="space-y-3" aria-label="Alertas fiscais" data-testid="painel-alertas">
          <h2 className="text-lg font-semibold text-[#012E46]">O que precisa de atenção</h2>
          <ul className={CLASSE_LISTA}>
            {alertas.map((a) => (
              <li key={a.id} className={CLASSE_LINHA}>
                <p className="min-w-0 flex-[1_1_14rem] text-sm text-[var(--pp-text)]"><span className={`mr-2 inline-block h-2 w-2 rounded-full align-middle ${a.nivel === "erro" ? "bg-[var(--pp-danger)]" : "bg-[var(--pp-laranja)]"}`} aria-hidden="true" />{a.nivel === "erro" && <b className="font-semibold text-[var(--pp-danger)]">Urgente: </b>}{a.texto}</p>
                {a.destino === "ler-de-novo"
                  ? <PrimeButton variante="ghost" compacto onClick={() => setLeitura((n) => n + 1)}>Tentar de novo</PrimeButton>
                  : <PrimeButton variante="ghost" compacto onClick={() => onIr(destinoDoAlerta(a.destino, a))}>{ROTULO_DO_ALERTA[a.destino] || "Ver notas"}</PrimeButton>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3" aria-labelledby="painel-passos">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="painel-passos" className="text-lg font-semibold text-[#012E46]">{ativacao.ligada && ativacao.prontos ? "Nota fiscal ativada" : "Ativar nota fiscal"}</h2>
          {tudoPronto
            ? <AcaoDaLinha aria-expanded={verPassos} onClick={() => setVerPassos((v) => !v)}>{verPassos ? "Ocultar passos" : `Ver os ${ativacao.total} passos`}</AcaoDaLinha>
            : <span className="text-[13px] text-[var(--pp-text-muted)]">{ativacao.feitos} de {ativacao.total} passos{pendentes === 1 ? ", falta 1" : `, faltam ${pendentes}`}</span>}
        </div>
        {(!tudoPronto || verPassos) && <ol className={CLASSE_LISTA} data-testid="painel-lista-passos">
          {ativacao.passos.map((p) => {
            const atual = proximo?.id === p.id;
            return (
              <li key={p.id} className={CLASSE_LINHA}>
                <div className="min-w-0 flex-[1_1_14rem]">
                  <p className="text-sm font-medium text-[var(--pp-text)]">{p.titulo}</p>
                  {!p.ok && <p className="text-[13px] text-[var(--pp-text-muted)]">{p.detalhe}</p>}
                  {!p.ok && p.lista?.length > 0 && (
                    <ul className="mt-1 list-disc pl-4 text-[13px] text-[var(--pp-text)]">
                      {p.lista.map((x) => <li key={x.id}>{x.nome}: {x.pendencias.join(", ")}</li>)}
                    </ul>
                  )}
                </div>
                <Situacao tom={p.ok ? "ok" : atual ? "destaque" : "neutro"}>{p.ok ? "Pronto" : atual ? "Fazer agora" : "Pendente"}</Situacao>
                {!p.ok && (
                  <PrimeButton variante={atual ? "blue" : "ghost"} compacto onClick={() => onIr(destinoDoPasso(p.alvo))}>
                    {p.id === "ligar" ? "Ir para Emissão" : p.acao || "Abrir"}
                  </PrimeButton>
                )}
              </li>
            );
          })}
        </ol>}
      </section>

      <nav aria-label="Atalhos">
        <AcoesDaLinha className="sm:!-ml-2.5">
          <AcaoDaLinha onClick={() => onIr({ tela: "notas-fiscais", aba: null })}>Notas emitidas</AcaoDaLinha>
          <AcaoDaLinha onClick={() => onIr({ tela: "emissao-fiscal", aba: null })}>Certificado, CSC e séries</AcaoDaLinha>
          <AcaoDaLinha onClick={() => onIr({ tela: "tributos-ibpt", aba: null })}>Tributos (IBPT)</AcaoDaLinha>
        </AcoesDaLinha>
      </nav>
    </div>
  );
}
