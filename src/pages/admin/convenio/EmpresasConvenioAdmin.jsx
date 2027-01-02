// Tela "Financeiro › Empresas Convênio": cadastro e acompanhamento das empresas
// que compram a prazo. Vendas, fechamento e nota continuam em "Convênio".
import { useCallback, useEffect, useState } from "react";
import { EmptyState, PageHeader, PrimeButton, PrimeModal } from "../../../components/Prime";
import { confirmar } from "../../../lib/confirmar.js";
import { formatCurrency } from "../../../lib/formatCurrency";
import { formatarDoc } from "../../../lib/formatarDoc.js";
import { hojeISO } from "../../../lib/periodos.js";
import {
  atualizarEmpresaConvenio, escutarEmpresasConvenio, fetchClientes, fetchEmpresasConvenio,
  fetchFechamentosConvenio, fetchLancamentosCompletos, inserirEmpresaConvenio,
} from "../../../lib/supabase";
import { SITUACOES_EMPRESA, VAZIO_EMPRESA_CONVENIO, resumoDaEmpresa, situacaoDaEmpresa } from "../../../lib/convenioControle";
import EmpresaConvenioForm from "./EmpresaConvenioForm";
import { AcaoDaLinha, AcoesDaLinha, BarraDaLista, CampoBusca, CLASSE_LINHA, CLASSE_LISTA, FiltroContado, Numeros, Situacao } from "../../../components/Lista.jsx";
import { CarregandoTexto } from "../../../components/Estados.jsx";

const FILTROS = [["todas", "Todas"], ["ativa", "Ativas"], ["perto_limite", "No limite"], ["bloqueada", "Bloqueadas"], ["inativa", "Inativas"]];

const TOM_DA_SITUACAO = { ativa: "ok", perto_limite: "destaque", sem_limite: "erro", bloqueada: "erro", inativa: "neutro" };

export function SeloSituacao({ situacao }) {
  return <Situacao tom={TOM_DA_SITUACAO[situacao] || "neutro"}>{SITUACOES_EMPRESA[situacao].rotulo}</Situacao>;
}

export function BarraDeLimite({ resumo }) {
  const pct = Math.min(100, resumo.percentualUsado ?? 0);
  const cor = pct >= 90 ? "bg-[var(--pp-danger)]" : pct >= 70 ? "bg-[#F38525]" : "bg-[#012E46]";
  return (
    <>
      <p className="text-[13px] text-[var(--pp-text)]">
        {formatCurrency(resumo.usadoCiclo)} {resumo.limite != null ? `de ${formatCurrency(resumo.limite)}` : "sem limite"}
      </p>
      {resumo.limite != null && (
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#E5EAED]">
          <div className={`h-full rounded-full ${cor}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </>
  );
}

const documentoDe = (e) => formatarDoc(e.documentoTipo === "cpf" ? e.cpf : e.cnpj) || "—";
const vencimentoDe = (e) => (e.condicaoVencimento === "prazo_dias" ? `${e.prazoDias} dias após a venda` : `Fecha dia ${e.diaFechamento}`);

export default function EmpresasConvenioAdmin({ lojaId = null }) {
  const [empresas, setEmpresas] = useState([]);
  const [titulos, setTitulos] = useState([]);
  const [fechamentos, setFechamentos] = useState([]);
  const [clientes, setClientes] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todas");
  const [emEdicao, setEmEdicao] = useState(null); // empresa aberta na janela (sem id = nova)
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState(null);

  const carregarValores = useCallback(() => {
    fetchLancamentosCompletos(lojaId).then((l) => setTitulos(l.filter((t) => t.status !== "cancelado"))).catch(() => {});
    fetchFechamentosConvenio(null).then(setFechamentos).catch(() => {});
    fetchClientes().then(setClientes).catch(() => {});
  }, [lojaId]);

  useEffect(() => {
    let vivo = true;
    const daLoja = (lista) => lista.filter((e) => lojaId == null || e.lojaId === lojaId);
    fetchEmpresasConvenio(lojaId)
      .then((l) => { if (vivo) setEmpresas(l); })
      .catch((e) => { if (vivo) setMsg({ tipo: "erro", texto: e?.message || "Não foi possível carregar as empresas." }); })
      .finally(() => { if (vivo) setCarregando(false); });
    carregarValores();
    const parar = escutarEmpresasConvenio((l) => { if (vivo) setEmpresas(daLoja(l)); });
    return () => { vivo = false; parar?.(); };
  }, [lojaId, carregarValores]);

  const hoje = hojeISO();
  const linhas = empresas.map((e) => {
    const resumo = resumoDaEmpresa(e, titulos, fechamentos, hoje);
    return { e, resumo, situacao: situacaoDaEmpresa(e, resumo), clientes: clientes.filter((c) => c.empresaConvenioId === e.id).length };
  });
  const termo = busca.trim().toLowerCase();
  const termoNumerico = termo.replace(/\D/g, "");
  const doFiltro = (lista, id) => lista.filter(({ situacao }) => id === "todas" || situacao === id || (id === "perto_limite" && situacao === "sem_limite") || (id === "ativa" && situacao === "perto_limite"));
  const encontradas = linhas.filter(({ e }) => !termo || `${e.razaoSocial} ${e.nomeFantasia}`.toLowerCase().includes(termo)
      || (termoNumerico && `${e.cnpj} ${e.cpf}`.includes(termoNumerico)));
  const visiveis = doFiltro(encontradas, filtro);
  const total = (campo) => linhas.reduce((s, l) => s + l.resumo[campo], 0);

  function gravarNaLista(salva) {
    setEmpresas((lista) => [...lista.filter((x) => x.id !== salva.id), salva].sort((a, b) => a.razaoSocial.localeCompare(b.razaoSocial, "pt-BR")));
  }
  async function salvar(dados) {
    setSalvando(true);
    try {
      const salva = dados.id ? await atualizarEmpresaConvenio(dados.id, { ...dados, lojaId }) : await inserirEmpresaConvenio({ ...dados, lojaId });
      gravarNaLista(salva);
      setEmEdicao(null);
      setMsg({ tipo: "sucesso", texto: "Empresa conveniada salva." });
    } catch (e) { setMsg({ tipo: "erro", texto: e?.message || "Erro ao salvar empresa." }); }
    setSalvando(false);
  }
  async function alternarAtivo(empresa) {
    const inativar = empresa.ativo !== false;
    const resposta = await confirmar({
      titulo: inativar ? "Inativar convênio" : "Reativar convênio",
      mensagem: inativar
        ? `"${empresa.razaoSocial}" deixa de comprar no convênio. Os títulos já lançados continuam para fechamento e cobrança.`
        : `"${empresa.razaoSocial}" volta a comprar no convênio.`,
      confirmar: inativar ? "Inativar" : "Reativar",
      perigo: inativar,
    });
    if (resposta === null) return;
    try {
      gravarNaLista(await atualizarEmpresaConvenio(empresa.id, { ...empresa, ativo: !inativar }));
      setEmEdicao(null);
      setMsg({ tipo: "sucesso", texto: inativar ? "Convênio inativado." : "Convênio reativado." });
    } catch (e) { setMsg({ tipo: "erro", texto: e?.message || "Erro ao atualizar." }); }
  }

  return (
    <main className="space-y-5">
      <PageHeader titulo="Empresas de convênio" descricao="Empresas que compram a prazo, com limite, dia de fechamento e forma de cobrança."
        acao={<PrimeButton onClick={() => { setMsg(null); setEmEdicao({ ...VAZIO_EMPRESA_CONVENIO, lojaId }); }}>Nova empresa</PrimeButton>} />
      {msg && <p role={msg.tipo === "erro" ? "alert" : "status"} className={`rounded-xl border px-4 py-2.5 text-sm font-semibold ${msg.tipo === "erro" ? "border-[rgba(220,38,38,0.3)] bg-[rgba(220,38,38,0.08)] text-[var(--pp-danger-text)]" : "border-[var(--pp-success-border)] bg-[var(--pp-success-soft)] text-[var(--pp-success-text)]"}`}>{msg.texto}</p>}

      <Numeros rotulo="Resumo das empresas" itens={[
        { rotulo: "Usado, a faturar", valor: formatCurrency(total("usadoCiclo")) },
        { rotulo: "Faturado a receber", valor: formatCurrency(total("aReceber")) },
        { rotulo: "Vencido", valor: formatCurrency(total("vencido")), cor: total("vencido") > 0 ? "#DC2626" : null },
      ]} />

      <BarraDaLista>
        <FiltroContado valor={filtro} onMudar={setFiltro} opcoes={FILTROS.map(([id, nome]) => [id, nome, doFiltro(encontradas, id).length])} />
        <CampoBusca rotulo="Buscar empresa" placeholder="Nome ou CNPJ/CPF" valor={busca} onMudar={setBusca} />
      </BarraDaLista>

      {carregando ? <CarregandoTexto /> : visiveis.length === 0 ? (
        <EmptyState titulo={empresas.length === 0 ? "Nenhuma empresa cadastrada ainda" : "Nenhuma empresa encontrada"}
          dica={empresas.length === 0 ? "Cadastre a primeira empresa que vai comprar a prazo." : "Mude a busca ou a situação."} />
      ) : (
        <ul className={CLASSE_LISTA}>
          {visiveis.map(({ e, resumo, situacao, clientes: qtd }) => (
            <li key={e.id} className={CLASSE_LINHA}>
              <div className="min-w-0 flex-[1_1_14rem]">
                <p className="pp-cabe text-sm font-medium text-[var(--pp-text)]">{e.razaoSocial}</p>
                <p className="text-[13px] text-[var(--pp-text-muted)]">{documentoDe(e)}, {qtd} cliente{qtd === 1 ? "" : "s"}, {vencimentoDe(e).replace(/^F/, "f")}</p>
              </div>
              <div className="w-full sm:w-48"><BarraDeLimite resumo={resumo} /></div>
              <div className="sm:w-32"><SeloSituacao situacao={situacao} /></div>
              <div className="ml-auto text-right sm:w-28">
                <p className="text-sm font-semibold tabular-nums text-[#012E46]">{formatCurrency(resumo.aReceber)}</p>
                <p className="text-[13px] text-[var(--pp-text-muted)]">a receber</p>
              </div>
              <AcoesDaLinha><AcaoDaLinha onClick={() => setEmEdicao(e)} aria-label={`Editar ${e.razaoSocial}`}>Editar</AcaoDaLinha></AcoesDaLinha>
            </li>
          ))}
        </ul>
      )}

      {emEdicao && (
        <PrimeModal titulo={emEdicao.id ? emEdicao.razaoSocial : "Nova empresa conveniada"}
          subtitulo={emEdicao.id ? "Editar convênio" : "Cadastro de convênio"} maxWidth="max-w-3xl" onFechar={() => setEmEdicao(null)}>
          <EmpresaConvenioForm empresa={emEdicao} outras={empresas}
            resumo={emEdicao.id ? resumoDaEmpresa(emEdicao, titulos, fechamentos, hoje) : undefined}
            onSalvar={salvar} onInativar={alternarAtivo} salvando={salvando} />
          {msg?.tipo === "erro" && <p role="alert" className="mt-3 text-[12px] font-semibold text-red-600">{msg.texto}</p>}
        </PrimeModal>
      )}
    </main>
  );
}
