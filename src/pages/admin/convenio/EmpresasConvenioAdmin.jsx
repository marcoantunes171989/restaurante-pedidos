// Tela "Financeiro › Empresas Convênio": cadastro e acompanhamento das empresas
// que compram a prazo. Vendas, fechamento e nota continuam em "Convênio".
import { useCallback, useEffect, useState } from "react";
import { PrimeButton, PrimeModal, CAMPO_INPUT_CLS } from "../../../components/Prime";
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

const FILTROS = [["todas", "Todas"], ["ativa", "Ativas"], ["perto_limite", "No limite"], ["bloqueada", "Bloqueadas"], ["inativa", "Inativas"]];
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4";

function Indicador({ rotulo, valor, cor = "text-[#012E46]" }) {
  return (
    <div className={`${CARTAO} pp-cartao-valor`}>
      <p className="text-[11px] text-[var(--pp-text-muted)]">{rotulo}</p>
      <p className={`pp-valor-cartao text-[24px] font-semibold ${cor}`}>{valor}</p>
    </div>
  );
}

export function SeloSituacao({ situacao }) {
  const { rotulo, classe } = SITUACOES_EMPRESA[situacao];
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${classe}`}>{rotulo}</span>;
}

export function BarraDeLimite({ resumo }) {
  const pct = Math.min(100, resumo.percentualUsado ?? 0);
  const cor = pct >= 90 ? "bg-red-600" : pct >= 70 ? "bg-[#F38525]" : "bg-[#012E46]";
  return (
    <>
      <p className="text-[var(--pp-text)]">
        {formatCurrency(resumo.usadoCiclo)} {resumo.limite != null ? `de ${formatCurrency(resumo.limite)}` : "usados · sem limite"}
      </p>
      {resumo.limite != null && (
        <div className="mt-1 h-1.5 w-full max-w-[9rem] overflow-hidden rounded-full bg-[var(--pp-bg)]">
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
  const visiveis = linhas
    .filter(({ situacao }) => filtro === "todas" || situacao === filtro || (filtro === "perto_limite" && situacao === "sem_limite") || (filtro === "ativa" && situacao === "perto_limite"))
    .filter(({ e }) => !termo || `${e.razaoSocial} ${e.nomeFantasia}`.toLowerCase().includes(termo)
      || (termoNumerico && `${e.cnpj} ${e.cpf}`.includes(termoNumerico)));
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
    <main className="tema-claro-area mx-auto max-w-6xl p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Financeiro</p>
          <h2 className="page-title text-2xl font-semibold text-[var(--pp-text)]">Empresas Convênio</h2>
          <p className="text-[12px] text-[var(--pp-text-muted)]">Cadastro das empresas que compram a prazo, com limite, fechamento e cobrança.</p>
        </div>
        <PrimeButton onClick={() => { setMsg(null); setEmEdicao({ ...VAZIO_EMPRESA_CONVENIO, lojaId }); }} className="!px-3 !py-2 text-[12px]">
          <span className="text-lg leading-none">+</span> Nova empresa
        </PrimeButton>
      </div>
      {msg && <div role="status" className={`mb-4 rounded-xl px-4 py-2.5 text-sm font-medium ${msg.tipo === "erro" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>{msg.texto}</div>}

      <div className="mb-4 grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 lg:grid-cols-4">
        <Indicador rotulo="Empresas ativas" valor={linhas.filter((l) => l.e.ativo !== false).length} />
        <Indicador rotulo="Usado, a faturar" valor={formatCurrency(total("usadoCiclo"))} />
        <Indicador rotulo="Faturado a receber" valor={formatCurrency(total("aReceber"))} />
        <Indicador rotulo="Vencido" valor={formatCurrency(total("vencido"))} cor={total("vencido") > 0 ? "text-red-700" : "text-emerald-700"} />
      </div>

      <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center">
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou CNPJ/CPF" aria-label="Buscar empresa" className={`${CAMPO_INPUT_CLS} lg:max-w-sm`} />
        <div className="flex flex-wrap gap-1.5">
          {FILTROS.map(([id, rotulo]) => (
            <button key={id} type="button" onClick={() => setFiltro(id)} aria-pressed={filtro === id}
              className={`rounded-full border px-3 py-1.5 text-[12px] font-semibold transition ${filtro === id ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[#012E46]"}`}>
              {rotulo}
            </button>
          ))}
        </div>
      </div>

      {carregando ? <p className="text-sm text-[var(--pp-text-muted)]">Carregando…</p> : visiveis.length === 0 ? (
        <p className={`${CARTAO} text-center text-[13px] text-[var(--pp-text-muted)]`}>
          {empresas.length === 0 ? "Nenhuma empresa conveniada cadastrada ainda." : "Nenhuma empresa encontrada com esse filtro."}
        </p>
      ) : (
        <>
          <div className="space-y-2 lg:hidden">
            {visiveis.map(({ e, resumo, situacao, clientes: qtd }) => (
              <button key={e.id} type="button" onClick={() => setEmEdicao(e)} className={`block w-full text-left ${CARTAO}`}>
                <div className="flex items-start justify-between gap-2">
                  <p className="pp-cabe text-sm font-semibold text-[var(--pp-text)]">{e.razaoSocial}</p>
                  <SeloSituacao situacao={situacao} />
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">{documentoDe(e)} · {qtd} cliente{qtd === 1 ? "" : "s"} · {vencimentoDe(e)}</p>
                <div className="mt-2 text-[12px]"><BarraDeLimite resumo={resumo} /></div>
              </button>
            ))}
          </div>
          <div className={`hidden overflow-x-auto lg:block ${CARTAO}`}>
            <table className="w-full text-left text-[13px]">
              <thead><tr className="text-[11px] uppercase tracking-widest text-[var(--pp-text-muted)]">
                <th className="px-2 py-2">Empresa</th><th className="px-2 py-2">Clientes</th><th className="px-2 py-2">Fechamento</th>
                <th className="px-2 py-2">Usado / limite</th><th className="px-2 py-2 text-right">A receber</th><th className="px-2 py-2">Situação</th><th className="px-2 py-2" />
              </tr></thead>
              <tbody className="divide-y divide-[var(--pp-border)]">
                {visiveis.map(({ e, resumo, situacao, clientes: qtd }) => (
                  <tr key={e.id}>
                    <td className="px-2 py-2.5">
                      <p className="font-semibold text-[var(--pp-text)]">{e.razaoSocial}</p>
                      <p className="text-[11px] text-[var(--pp-text-muted)]">{documentoDe(e)}</p>
                    </td>
                    <td className="px-2 py-2.5 text-[var(--pp-text)]">{qtd}</td>
                    <td className="px-2 py-2.5 text-[var(--pp-text)]">{vencimentoDe(e)}</td>
                    <td className="px-2 py-2.5"><BarraDeLimite resumo={resumo} /></td>
                    <td className="px-2 py-2.5 text-right font-semibold text-[#012E46]">{formatCurrency(resumo.aReceber)}</td>
                    <td className="px-2 py-2.5"><SeloSituacao situacao={situacao} /></td>
                    <td className="px-2 py-2.5 text-right">
                      <button type="button" onClick={() => setEmEdicao(e)} aria-label={`Editar ${e.razaoSocial}`}
                        className="rounded-lg border border-[var(--pp-border)] px-2.5 py-1 text-[11px] font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.06)]">Editar</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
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
