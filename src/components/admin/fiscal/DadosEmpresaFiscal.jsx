import { useEffect, useMemo, useRef, useState } from "react";
import LojaCadastroModal from "../loja/LojaCadastroModal";
import { buscarEmitenteFiscal } from "../../../lib/fiscal/fiscalApi";
import { pendenciasEmitenteNfce } from "../../../lib/emitenteFiscalService";
import { secoesDadosFiscais } from "../../../lib/fiscal/dadosEmpresaFiscal";
import { CarregandoTexto } from "../../Estados.jsx";
import { PrimeButton } from "../../Prime.jsx";
import { AcaoDaLinha, CLASSE_LISTA, Situacao } from "../../Lista.jsx";

// ════════════════════════════════════════════════════════════
//  Dados da Empresa (etapa 4) — quem emite a nota. A tela MOSTRA os dados
//  fiscais do emitente; a edição abre o mesmo cadastro da empresa de sempre
//  (mesmas validações e mesmo caminho de gravação), já na aba certa.
// ════════════════════════════════════════════════════════════


/**
 * @param {object} p
 * @param {object} p.emitenteApi  API do emitente (fetch/salvar/salvarIdentidade)
 * @param {(id:number, dados:object)=>Promise<void>} p.onSalvarIdentidade  grava nome/CNPJ (mesmo caminho do cadastro da empresa)
 */
export default function DadosEmpresaFiscal({ supabase, lojaInfo, emitenteApi = null, onSalvarIdentidade = async () => {}, abrirEdicao = false, onEdicaoAberta = null }) {
  const lojaId = lojaInfo?.id ?? null;
  const [estado, setEstado] = useState({ carregando: true, emitente: null });
  const [recarga, setRecarga] = useState(0);
  const [editando, setEditando] = useState(null); // aba inicial do cadastro

  // O App recria `emitenteApi` a cada renderização: guardamos em um ref para NÃO reler o cadastro a cada vez.
  const apiRef = useRef(emitenteApi);
  useEffect(() => { apiRef.current = emitenteApi; });

  useEffect(() => {
    if (lojaId == null) return undefined;
    let vivo = true;
    buscarEmitenteFiscal(supabase, lojaId, { legado: apiRef.current?.fetch || null })
      .then((e) => { if (vivo) setEstado({ carregando: false, emitente: e }); })
      .catch(() => { if (vivo) setEstado({ carregando: false, emitente: null }); });
    return () => { vivo = false; };
  }, [supabase, lojaId, recarga]);

  const doc = lojaInfo?.documento || "";
  const secoes = useMemo(() => secoesDadosFiscais(estado.emitente, doc), [estado.emitente, doc]);
  const pend = useMemo(() => pendenciasEmitenteNfce(estado.emitente || {}, doc), [estado.emitente, doc]);

  // Vindo do assistente "Ativar nota fiscal": abre o cadastro já na aba do primeiro campo que falta.
  const aberturaFeita = useRef(false);
  useEffect(() => {
    if (!abrirEdicao || estado.carregando || aberturaFeita.current || !emitenteApi) return;
    aberturaFeita.current = true;
    const primeira = secoes.find((s) => s.campos.some((c) => c.faltando));
    setEditando(primeira?.aba || "documentos"); // nada faltando nos campos: o que resta é habilitar NFC-e/NF-e
    onEdicaoAberta?.();
  }, [abrirEdicao, estado.carregando, secoes, emitenteApi, onEdicaoAberta]);

  if (lojaId == null) return <p className="text-[13px] text-[var(--pp-text-muted)]">Selecione uma empresa.</p>;
  if (estado.carregando) return <CarregandoTexto rotulo="Carregando dados fiscais…" />;

  const pronto = pend.length === 0;

  return (
    <div className="space-y-5" data-testid="dados-empresa-fiscal">
      <div role="status" className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-[1_1_16rem]">
          <Situacao tom={pronto ? "ok" : "destaque"}><b className="text-[15px] font-semibold text-[#012E46]">{pronto ? "Cadastro completo para emitir nota" : pend.length === 1 ? "Falta 1 item para emitir nota" : `Faltam ${pend.length} itens para emitir nota`}</b></Situacao>
          {!pronto && <p className="mt-1 text-[13px] text-[var(--pp-text-muted)]">{estado.emitente ? `${pend.join(", ")}.` : "Esta empresa ainda não tem cadastro fiscal. Use “Editar dados fiscais” para começar."}</p>}
        </div>
        {emitenteApi && <PrimeButton onClick={() => setEditando("empresa")}>Editar dados fiscais</PrimeButton>}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        {secoes.map((s) => (
          <section key={s.id} className="min-w-0 space-y-2" aria-label={s.titulo}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-[#012E46]">{s.titulo}</h2>
              {emitenteApi && <AcaoDaLinha onClick={() => setEditando(s.aba)} aria-label={`Editar ${s.titulo}`}>Editar</AcaoDaLinha>}
            </div>
            <dl className={CLASSE_LISTA}>
              {s.campos.map((c) => (
                <div key={c.rotulo} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5">
                  <dt className="text-[13px] text-[var(--pp-text-muted)]">{c.rotulo}</dt>
                  <dd className={`min-w-0 break-words text-sm ${c.faltando ? "font-semibold text-[#8A5200]" : c.valor === "Não informado" ? "text-[var(--pp-text-muted)]" : "font-medium text-[var(--pp-text)]"}`}>{c.faltando ? "Falta preencher" : c.valor}</dd>
                  {c.aviso && <p role="alert" className="w-full text-[13px] font-semibold text-[#8A5200]">{c.aviso}</p>}
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>

      {editando && emitenteApi && (
        <LojaCadastroModal
          mode="edit"
          loja={lojaInfo}
          emitenteApi={emitenteApi}
          operacaoEditavel={false}
          initialTab={editando}
          onSalvarOperacional={onSalvarIdentidade}
          onFechar={() => { setEditando(null); setRecarga((n) => n + 1); }}
        />
      )}
    </div>
  );
}
