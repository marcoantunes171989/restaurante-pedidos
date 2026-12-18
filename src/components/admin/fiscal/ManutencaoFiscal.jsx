import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { aplicarAlteracoes, celulasDaNota } from "../../../lib/fiscal/manutencaoCampos";
import { buscarHistoricoDocumento } from "../../../lib/fiscal/notasFiscais";
import { montarXmlNFe } from "../../../lib/fiscal/nfeXml";
import { xmlIndentado } from "../../../lib/fiscal/xmlNota";

/*
 * Manutenção Fiscal: mostra os dados da nota em células editáveis, a prévia do XML formatado,
 * grava as alterações com log (usuário, data e motivo) e retransmite.
 * Vale só para notas que a SEFAZ ainda não autorizou. Quantidades, valores, chave e identificação
 * ficam travados (vêm do pedido ou do cadastro).
 */

// ---- Estilos reaproveitados ----
const ESTILO_BASE_BOTAO = "inline-flex min-h-9 items-center justify-center rounded-xl px-3 py-1.5 text-[12px] font-semibold transition";
const CLASSE_BOTAO_PRINCIPAL = `${ESTILO_BASE_BOTAO} bg-[#012E46] text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45`;
const CLASSE_BOTAO_LEVE = `${ESTILO_BASE_BOTAO} border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:border-[#012E46] disabled:opacity-45`;
const CLASSE_ROTULO_PEQUENO = "text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";
const CLASSE_CABECALHO_COLUNA = "px-2 py-1 font-semibold text-[var(--pp-text-muted)]";
const CLASSE_TEXTO_ERRO = "text-[#C81E4A]";

// ---- Textos fixos ----
const MSG_FALHA_ABRIR = "Não foi possível abrir a manutenção desta nota.";
const MSG_FALHA_GRAVAR = "Não foi possível gravar.";
const MSG_FALHA_GRAVAR_REDE = "Não foi possível gravar agora. Tente novamente.";
const TITULO_CAMPO_TRAVADO = "Campo travado: altere pelo pedido ou cadastro";
const TITULO_LOG_MANUTENCAO = "Manutenção fiscal";
const MOTIVO_MINIMO = 5;
const ABAS = [["campos", "Campos"], ["xml", "XML formatado"], ["log", "Log de manutenções"]];
const GRUPOS_SEM_PREFIXO = ["Empresa", "Nota", "Cliente"];
const SECOES_EM_GRADE = ["Itens", "Pagamentos"];

const FORMATO_DATA_HORA = { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" };

function formatarDataHora(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", FORMATO_DATA_HORA);
}

// Na grade de itens o rótulo "CST ICMS" aparece como "CSOSN" (regime Simples Nacional).
function rotuloDaColuna(celula) {
  return celula.rotulo.replace(/^CST ICMS$/, "CSOSN");
}

function valorExibido(celula, edicoes) {
  return edicoes[celula.caminho] ?? String(celula.valor ?? "");
}

function estadoDeFalhaAoAbrir() {
  return { carregando: false, erro: MSG_FALHA_ABRIR, base: null, documento: null };
}

// ---- Célula editável (ou travada) ----
function CelulaDaNota({ cel, valor, erro, mudou, onMudar }) {
  const larguraMinima = cel.tipo === "xProd" ? "min-w-[200px]" : "min-w-[84px]";
  const classeBase = `w-full ${larguraMinima} rounded-md border px-2 py-1 text-[12px] outline-none`;

  if (!cel.editavel) {
    return (
      <div className={`${classeBase} border-transparent bg-[var(--pp-bg)] text-[var(--pp-text-muted)]`} title={TITULO_CAMPO_TRAVADO} data-travado="true">
        {String(cel.valor ?? "") || "—"}
      </div>
    );
  }

  let classeCor = "border-[var(--pp-border)] bg-white focus:border-[#012E46]";
  if (mudou) classeCor = "border-[#F38525] bg-[#FEF3E2]";
  if (erro) classeCor = "border-[#C81E4A] bg-[#FDECEF]";

  const propsDoCampo = {
    value: valor,
    onChange: (e) => onMudar(cel.caminho, e.target.value),
    "aria-label": `${cel.grupo} ${cel.rotulo}`,
    "data-caminho": cel.caminho,
    title: erro || cel.rotulo,
    className: `${classeBase} ${classeCor}`,
  };

  if (!cel.opcoes) return <input type="text" {...propsDoCampo} />;

  // Valor atual fora da lista (ex.: CSOSN vazio): mostra "— escolher —" em vez de fingir que a 1ª opção já está gravada.
  const valorForaDaLista = !cel.opcoes.includes(valor);
  return (
    <select {...propsDoCampo}>
      {valorForaDaLista && <option value={valor}>{valor === "" ? "— escolher —" : valor}</option>}
      {cel.opcoes.map((opcao) => <option key={opcao} value={opcao}>{opcao}</option>)}
    </select>
  );
}

// ---- Seção em grade (Itens e Pagamentos) ----
function GradeDaSecao({ secao, celulas, edicoes, erros, alteradas, onMudar }) {
  const doSecao = celulas.filter((c) => c.secao === secao);
  const grupos = [...new Set(doSecao.map((c) => c.grupo))];
  const colunas = [...new Set(doSecao.map(rotuloDaColuna))];

  return (
    <div className="overflow-x-auto rounded-lg border border-[var(--pp-border)] bg-white">
      <table className="w-full text-left text-[12px]">
        <thead>
          <tr className="bg-[var(--pp-bg)]">
            <th className={CLASSE_CABECALHO_COLUNA}>{secao === "Itens" ? "Item" : "Pagamento"}</th>
            {colunas.map((coluna) => <th key={coluna} className={CLASSE_CABECALHO_COLUNA}>{coluna}</th>)}
          </tr>
        </thead>
        <tbody>
          {grupos.map((grupo) => (
            <tr key={grupo} className="border-t border-[var(--pp-border)] align-top">
              <td className="whitespace-nowrap px-2 py-1 font-semibold text-[var(--pp-text)]">{grupo}</td>
              {colunas.map((coluna) => {
                const cel = doSecao.find((c) => c.grupo === grupo && rotuloDaColuna(c) === coluna);
                return (
                  <td key={coluna} className="px-1 py-1">
                    {cel ? <CelulaDaNota cel={cel} valor={valorExibido(cel, edicoes)} erro={erros[cel.caminho]} mudou={alteradas.has(cel.caminho)} onMudar={onMudar} /> : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---- Seção em lista de campos (Empresa, Nota, Cliente, Totais...) ----
function CamposDaSecao({ secao, celulas, edicoes, erros, alteradas, onMudar }) {
  return (
    <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
      {celulas.filter((c) => c.secao === secao).map((cel) => {
        const prefixo = GRUPOS_SEM_PREFIXO.includes(cel.grupo) ? "" : `${cel.grupo} · `;
        return (
          <label key={cel.caminho} className="block min-w-0">
            <span className={CLASSE_ROTULO_PEQUENO}>{prefixo}{cel.rotulo}</span>
            <CelulaDaNota cel={cel} valor={valorExibido(cel, edicoes)} erro={erros[cel.caminho]} mudou={alteradas.has(cel.caminho)} onMudar={onMudar} />
            {erros[cel.caminho] && <span className={`mt-0.5 block text-[11px] font-semibold ${CLASSE_TEXTO_ERRO}`}>{erros[cel.caminho]}</span>}
          </label>
        );
      })}
    </div>
  );
}

function AbaCampos(props) {
  const secoes = [...new Set(props.celulas.map((c) => c.secao))];
  return (
    <div className="mt-2 space-y-3" data-testid="manutencao-campos">
      {secoes.map((secao) => (
        <section key={secao}>
          <p className={`mb-1 ${CLASSE_ROTULO_PEQUENO}`}>{secao}</p>
          {SECOES_EM_GRADE.includes(secao) ? <GradeDaSecao secao={secao} {...props} /> : <CamposDaSecao secao={secao} {...props} />}
        </section>
      ))}
    </div>
  );
}

function AbaXml({ xml }) {
  return (
    <div className="mt-2" data-testid="manutencao-xml">
      <p className="text-[11px] text-[var(--pp-text-muted)]">Prévia do XML da nota com as suas alterações (sem assinatura; a assinatura é feita ao transmitir).</p>
      {xml.erro
        ? <p className={`mt-1 text-[12px] font-semibold ${CLASSE_TEXTO_ERRO}`}>Com estas alterações o XML não pode ser montado: {xml.erro}</p>
        : <pre className="mt-1 max-h-[380px] overflow-auto whitespace-pre rounded-lg border border-[var(--pp-border)] bg-white p-2 text-[11px] leading-snug text-[var(--pp-text)]">{xml.texto}</pre>}
    </div>
  );
}

function AbaLog({ log, carregando }) {
  const semRegistros = !carregando && !log.erro && log.linhas.length === 0;
  return (
    <div className="mt-2" data-testid="manutencao-log">
      {carregando && <p className="text-[12px] text-[var(--pp-text-muted)]">Carregando o log…</p>}
      {log.erro && <p className="text-[12px] text-[var(--pp-laranja)]">{log.erro}</p>}
      {semRegistros && <p className="text-[12px] text-[var(--pp-text-muted)]">Nenhuma manutenção registrada nesta nota.</p>}
      <ol className="space-y-2">
        {log.linhas.map((linha) => (
          <li key={linha.id} className="rounded-lg border border-[var(--pp-border)] bg-white px-2 py-1.5 text-[12px]">
            <span className="font-semibold text-[var(--pp-text)]">{formatarDataHora(linha.quando)}</span>
            <span className="block break-words text-[var(--pp-text-body)]">{linha.texto}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function MensagemResultado({ resultado }) {
  const cor = resultado.ok ? "text-[#1F7A3D]" : CLASSE_TEXTO_ERRO;
  return <p role="status" data-testid="manutencao-resultado" className={`mt-2 text-[12px] font-semibold ${cor}`}>{resultado.texto}</p>;
}

function SeletorDeAbas({ aba, onEscolher }) {
  return (
    <div className="inline-flex overflow-hidden rounded-xl border border-[var(--pp-border)]" role="group" aria-label="Seções da manutenção">
      {ABAS.map(([id, rotulo]) => (
        <button key={id} type="button" aria-pressed={aba === id} onClick={() => onEscolher(id)} className={`px-3 py-1.5 text-[12px] font-semibold ${aba === id ? "bg-[#012E46] text-white" : "bg-white text-[var(--pp-text-body)]"}`}>{rotulo}</button>
      ))}
    </div>
  );
}

// ---- Rodapé: resumo das alterações, motivo e botões de gravação ----
function RodapeDeGravacao({ aplicado, temErro, motivo, onMotivo, salvando, pode, resultado, temEdicoes, onGravar, onDescartar }) {
  const total = aplicado.aplicadas.length;
  return (
    <div className="mt-3 rounded-lg border border-[var(--pp-border)] bg-white p-2" data-testid="manutencao-rodape">
      <p className="text-[12px] font-semibold text-[var(--pp-text)]" data-testid="manutencao-resumo">
        {total ? `${total} alteração(ões) a gravar` : "Nenhuma alteração ainda."}
        {temErro ? ` · ${aplicado.erros.length} campo(s) com erro` : ""}
      </p>
      {total > 0 && (
        <ul className="mt-1 list-disc pl-4 text-[11px] text-[var(--pp-text-body)]">
          {aplicado.aplicadas.map((a) => <li key={a.caminho}>{a.rotulo}: “{a.de || "vazio"}” → “{a.para || "vazio"}”</li>)}
        </ul>
      )}
      <label className="mt-2 block">
        <span className={CLASSE_ROTULO_PEQUENO}>Motivo da manutenção (obrigatório, fica no log)</span>
        <input type="text" value={motivo} onChange={(e) => onMotivo(e.target.value)} placeholder="Ex.: NCM do lanche estava errado (rejeição 778)" data-testid="manutencao-motivo"
          className="mt-0.5 min-h-9 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] text-[var(--pp-text)] outline-none focus:border-[#012E46]" />
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={CLASSE_BOTAO_PRINCIPAL} disabled={!pode} onClick={() => onGravar(true)} data-testid="manutencao-gravar-transmitir">{salvando === "transmitir" ? "Gravando e transmitindo…" : "Gravar e transmitir novamente"}</button>
        <button type="button" className={CLASSE_BOTAO_LEVE} disabled={!pode} onClick={() => onGravar(false)} data-testid="manutencao-gravar">{salvando === "gravar" ? "Gravando…" : "Só gravar"}</button>
        <button type="button" className={CLASSE_BOTAO_LEVE} disabled={!!salvando || !temEdicoes} onClick={onDescartar}>Descartar alterações</button>
      </div>
      {resultado && <MensagemResultado resultado={resultado} />}
    </div>
  );
}

export default function ManutencaoFiscal({ nota, buscar, supabase, mensagemEmissao, onConcluido, onFechar }) {
  const [estado, setEstado] = useState({ carregando: true, erro: "", base: null, documento: null });
  const [edicoes, setEdicoes] = useState({});
  const [motivo, setMotivo] = useState("");
  const [aba, setAba] = useState("campos");
  const [salvando, setSalvando] = useState("");
  const [resultado, setResultado] = useState(null);
  const [concluida, setConcluida] = useState(false); // retransmissão deu certo: não há mais o que editar
  const [log, setLog] = useState({ chave: "", linhas: [], erro: "" });
  const chaveDoLog = `${nota.id}|${resultado?.texto || ""}`;

  // A função de busca vem do pai e pode mudar a cada render: guardamos a mais recente numa ref.
  const buscarRef = useRef(buscar);
  useEffect(() => { buscarRef.current = buscar; });

  const abrir = useCallback(async () => {
    try {
      const resposta = await buscarRef.current({ acao: "manutencao_abrir", documentoId: nota.id });
      if (!resposta?.ok) {
        setEstado({ ...estadoDeFalhaAoAbrir(), erro: resposta?.erro || MSG_FALHA_ABRIR });
        return;
      }
      setEstado({ carregando: false, erro: "", base: resposta.dados, documento: resposta.documento });
      setEdicoes({});
    } catch {
      setEstado(estadoDeFalhaAoAbrir());
    }
  }, [nota.id]);
  useEffect(() => { abrir(); }, [abrir]);

  const alteracoes = useMemo(() => Object.entries(edicoes).map(([caminho, valor]) => ({ caminho, valor })), [edicoes]);
  const aplicado = useMemo(
    () => (estado.base ? aplicarAlteracoes(estado.base, alteracoes) : { dados: null, aplicadas: [], erros: [], errosPorCaminho: {} }),
    [estado.base, alteracoes],
  );
  const celulas = useMemo(() => (estado.base ? celulasDaNota(estado.base) : []), [estado.base]);
  const alteradas = useMemo(() => new Set(aplicado.aplicadas.map((a) => a.caminho)), [aplicado.aplicadas]);

  // O XML só é montado quando a aba dele está aberta.
  const xml = useMemo(() => {
    if (aba !== "xml" || !aplicado.dados) return { texto: "", erro: "" };
    try {
      return { texto: xmlIndentado(montarXmlNFe(aplicado.dados).xml), erro: "" };
    } catch (e) {
      return { texto: "", erro: e.message };
    }
  }, [aba, aplicado.dados]);

  // O log só é buscado quando a aba dele está aberta; "vivo" evita gravar estado depois de fechar.
  useEffect(() => {
    if (aba !== "log" || !supabase) return undefined;
    let vivo = true;
    buscarHistoricoDocumento(supabase, nota.id)
      .then((linhas) => { if (vivo) setLog({ chave: chaveDoLog, linhas: linhas.filter((l) => l.titulo === TITULO_LOG_MANUTENCAO), erro: "" }); })
      .catch((e) => { if (vivo) setLog({ chave: chaveDoLog, linhas: [], erro: e.message }); });
    return () => { vivo = false; };
  }, [aba, supabase, nota.id, chaveDoLog]);
  const logCarregando = aba === "log" && log.chave !== chaveDoLog;

  // Voltar ao valor original remove a edição daquele campo.
  const registrarEdicao = (caminho, valor) => setEdicoes((anteriores) => {
    const original = String(celulas.find((c) => c.caminho === caminho)?.valor ?? "");
    const proximas = { ...anteriores };
    if (valor === original) delete proximas[caminho]; else proximas[caminho] = valor;
    return proximas;
  });

  const temErro = aplicado.erros.length > 0;
  const motivoValido = motivo.trim().length >= MOTIVO_MINIMO;
  const podeGravar = !salvando && aplicado.aplicadas.length > 0 && !temErro && motivoValido;

  // Junta no texto do resultado a confirmação da gravação e, se houve, o retorno da retransmissão.
  function montarResultadoDaGravacao(resposta) {
    const quem = resposta.usuario?.nome || "usuário";
    let texto = `Manutenção gravada por ${quem} em ${formatarDataHora(resposta.em || new Date().toISOString())}.`;
    let ok = true;
    if (resposta.emissao) {
      const retorno = mensagemEmissao
        ? mensagemEmissao(resposta.emissao)
        : { ok: !!resposta.emissao.ok, texto: resposta.emissao.erro || resposta.emissao.xMotivo || "" };
      ok = !!retorno.ok;
      texto += ` Retransmissão: ${retorno.texto}`;
    }
    return { ok, texto };
  }

  async function gravar(transmitir) {
    setSalvando(transmitir ? "transmitir" : "gravar");
    setResultado(null);
    try {
      const resposta = await buscarRef.current({
        acao: "manutencao_salvar",
        documentoId: nota.id,
        motivo: motivo.trim(),
        alteracoes: aplicado.aplicadas.map((a) => ({ caminho: a.caminho, valor: a.para })),
        transmitir,
      });
      if (!resposta?.ok) {
        const partes = [resposta?.erro || MSG_FALHA_GRAVAR, resposta?.detalhe, ...(resposta?.erros || [])];
        setResultado({ ok: false, texto: partes.filter(Boolean).join(" ") });
        return;
      }
      const desfecho = montarResultadoDaGravacao(resposta);
      setResultado(desfecho);
      setMotivo("");
      onConcluido?.(desfecho);
      if (resposta.emissao?.ok) {
        // some o editor: nada de "alterações a gravar" numa nota já transmitida
        setEdicoes({});
        setConcluida(true);
      } else {
        await abrir(); // continua editável: mostra os dados já gravados
      }
    } catch {
      setResultado({ ok: false, texto: MSG_FALHA_GRAVAR_REDE });
    } finally {
      setSalvando("");
    }
  }

  const sigla = Number(nota.modelo) === 55 ? "NF-e" : "NFC-e";
  const propsDosCampos = { celulas, edicoes, erros: aplicado.errosPorCaminho, alteradas, onMudar: registrarEdicao };
  const textoDeAjuda = concluida
    ? "Nota retransmitida. Feche para voltar à lista; o log fica em Detalhes e histórico."
    : "Altere os campos permitidos, grave e transmita de novo. Tudo fica registrado no log (usuário, data e motivo). Cinza = travado.";

  return (
    <div className="mt-2 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3" data-testid="manutencao-fiscal">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[13px] font-semibold text-[var(--pp-text)]">Manutenção fiscal da {sigla} nº {nota.numero}</p>
          <p className="text-[11px] text-[var(--pp-text-muted)]">{textoDeAjuda}</p>
        </div>
        <button type="button" className={CLASSE_BOTAO_LEVE} onClick={onFechar}>Fechar</button>
      </div>

      {estado.carregando && <p className="mt-2 text-[12px] text-[var(--pp-text-muted)]">Abrindo os dados da nota…</p>}
      {estado.erro && <p className={`mt-2 text-[12px] font-semibold ${CLASSE_TEXTO_ERRO}`} data-testid="manutencao-erro">{estado.erro}</p>}

      {concluida && resultado && <MensagemResultado resultado={resultado} />}

      {estado.base && !concluida && (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <SeletorDeAbas aba={aba} onEscolher={setAba} />
            {estado.documento?.xMotivo && <span className="text-[11px] text-[var(--pp-text-muted)]">Último retorno: {estado.documento.cStat ? `${estado.documento.cStat} — ` : ""}{estado.documento.xMotivo}</span>}
          </div>

          {aba === "campos" && <AbaCampos {...propsDosCampos} />}
          {aba === "xml" && <AbaXml xml={xml} />}
          {aba === "log" && <AbaLog log={log} carregando={logCarregando} />}

          <RodapeDeGravacao
            aplicado={aplicado}
            temErro={temErro}
            motivo={motivo}
            onMotivo={setMotivo}
            salvando={salvando}
            pode={podeGravar}
            resultado={resultado}
            temEdicoes={Object.keys(edicoes).length > 0}
            onGravar={gravar}
            onDescartar={() => setEdicoes({})}
          />
        </>
      )}
    </div>
  );
}
