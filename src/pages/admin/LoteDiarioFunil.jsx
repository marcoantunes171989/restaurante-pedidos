import { useCallback, useEffect, useState } from "react";
import { PrimeButton } from "../../components/Prime";
import { AvisoCrm } from "../../components/admin/CrmUi";

// Lote diário da base pública de CNPJ (migration 376). Só cria cartões em Novos contatos: a 1ª mensagem sai no clique.
const dataBr = (d) => String(d || "").split("-").reverse().join("/");

export default function LoteDiarioFunil({ lojaId, api, config, ocupado, onSalvar }) {
  const [resumo, setResumo] = useState(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState(null);
  const [importando, setImportando] = useState(false);
  const [versao, setVersao] = useState(0);
  const recarregar = useCallback(() => setVersao((n) => n + 1), []);
  useEffect(() => {
    let vivo = true;
    Promise.resolve(api.loteResumo?.(lojaId)).then((r) => { if (vivo) { setResumo(r || null); setErro(""); } }).catch((e) => { if (vivo) setErro(e?.message || "Não foi possível ler a base."); });
    return () => { vivo = false; };
  }, [api, lojaId, versao]);

  const importar = async (e) => {
    const arquivo = e.target.files?.[0]; e.target.value = "";
    if (!arquivo) return;
    setImportando(true); setAviso(null);
    try {
      let doc = null;
      try { doc = JSON.parse(await arquivo.text()); } catch { /* cai na mensagem abaixo */ }
      if (doc?.origem !== "cnpj_rfb" || !Array.isArray(doc.leads)) throw new Error("Arquivo inválido: escolha o arquivo .json da base de CNPJ.");
      const r = await api.loteImportar(lojaId, doc);
      setAviso({ tipo: "ok", texto: [`${r.inseridos} novos na base`, r.duplicados && `${r.duplicados} já estavam`, r.bloqueados && `${r.bloqueados} pediram para não receber contato`, r.invalidos && `${r.invalidos} inválidos`].filter(Boolean).join(" · ") });
      recarregar();
    } catch (x) { setAviso({ tipo: "erro", texto: x?.message || "Não foi possível importar." }); }
    finally { setImportando(false); }
  };

  const estoque = resumo?.estoque || {};
  const cidades = config.captacao_cidades.filter((c) => estoque[c]);
  const total = cidades.reduce((s, c) => s + estoque[c], 0);
  const ligado = config.captacao_diaria;
  return (
    <section aria-label="Contatos do dia pela base de CNPJ" className="flex flex-col gap-3 rounded-2xl border border-[var(--pp-border)] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-[1_1_14rem]">
          <h3 className="font-semibold text-[var(--pp-text)]">Contatos do dia pela base de CNPJ</h3>
          <p className="text-xs text-[var(--pp-text-muted)]">Todo dia útil, às 8h, entram até {config.captacao_por_dia} em Novos contatos. Pausa com 60 sem contato. Nenhuma mensagem sai sozinha.</p>
        </div>
        <PrimeButton variante={ligado ? "ghost" : "blue"} disabled={ocupado || Boolean(erro)} aria-label={`${ligado ? "Desligar" : "Ligar"} contatos do dia`}
          onClick={() => onSalvar({ ...config, captacao_diaria: !ligado }, ligado ? "Contatos do dia desligados." : "Contatos do dia ligados.")}>{ligado ? "Desligar" : "Ligar"}</PrimeButton>
      </div>
      {erro && <p role="alert" className="text-xs font-semibold text-[#8A4B12]">{erro}</p>}
      {resumo && (
        <dl className="grid grid-cols-1 gap-2 text-[13px] sm:grid-cols-3">
          <div><dt className="text-xs text-[var(--pp-text-muted)]">Situação</dt><dd className="font-semibold text-[var(--pp-text)]">{ligado ? "Ligado" : "Desligado"}{resumo.ultimo_dia ? ` · último lote ${dataBr(resumo.ultimo_dia)}, ${resumo.ultimo_total}` : ""}</dd></div>
          <div><dt className="text-xs text-[var(--pp-text-muted)]">Sem contato agora</dt><dd className="font-semibold text-[var(--pp-text)]">{resumo.sem_contato} de 60</dd></div>
          <div><dt className="text-xs text-[var(--pp-text-muted)]">Restam na base</dt><dd className="font-semibold text-[var(--pp-text)]">{total} · cerca de {Math.ceil(total / config.captacao_por_dia)} dias úteis</dd></div>
        </dl>
      )}
      {cidades.length > 0 && <p className="text-xs text-[var(--pp-text-body)]">Ordem de entrada: {cidades.map((c) => `${c} (${estoque[c]})`).join(", ")}</p>}
      {resumo && total === 0 && <p className="text-xs font-semibold text-[#8A4B12]">A base das suas cidades está vazia. Importe o arquivo.</p>}
      <label className="text-[13px] font-semibold text-[var(--pp-text-body)]">{importando ? "Importando…" : "Importar base (.json)"}
        <input type="file" accept="application/json,.json" aria-label="Importar base de CNPJ" disabled={importando || Boolean(erro)} onChange={importar} className="mt-1 block w-full max-w-full text-[13px] font-normal" /></label>
      <AvisoCrm aviso={aviso} />
    </section>
  );
}
