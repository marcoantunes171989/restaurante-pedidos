import { useState } from "react";
import { PageHeader, PrimeButton } from "../../components/Prime.jsx";
import CartaoIfood from "../../components/ifood/CartaoIfood.jsx";
import useIfoodPedidos from "../../components/ifood/useIfoodPedidos.jsx";
import ConexaoIfood, { PORTAL_PARCEIRO } from "../../components/ifood/ConexaoIfood.jsx";
import { chamarIfood, ehFormaIfood, hora } from "../../lib/ifood";
import { inserirFormaPagamento } from "../../lib/supabase";
import { buscarConfigFiscalVenda, salvarConfigFiscalVenda } from "../../lib/fiscal/fiscalApi";

export default function IfoodAdmin({
  supabase, lojaInfo, orders = [], produtos = [], formasPagamento = [], ctxFiscal = {}, impressoras = [], onMarcarPronto,
}) {
  const lojaId = lojaInfo?.id ?? null;
  const [salvando, setSalvando] = useState(false);
  const [configAberta, setConfigAberta] = useState(false);
  const [erroConfig, setErroConfig] = useState("");
  const { dados, colunas, formas, marketplaces, carregar, ocupado, msg, setMsg, avisoNota, modais, propsDoCartao } = useIfoodPedidos({
    supabase, lojaId, orders, produtos, formasPagamento, ctxFiscal, impressoras, onMarcarPronto,
  });

  const salvarConfig = async (config) => {
    setSalvando(true); setErroConfig("");
    // Finalizadora "iFood": criada na primeira vez, para separar no caixa o que veio pelo iFood.
    let forma = formas.find(ehFormaIfood);
    try {
      forma = forma || await inserirFormaPagamento({ nome: "iFood", tipo: "ifood", permiteTroco: false, active: true, lojaId });
    } catch {
      setSalvando(false);
      setErroConfig('Não foi possível criar a finalizadora "iFood". Peça a um administrador para criá-la em Formas de Pagamento.');
      return;
    }
    const r = await chamarIfood(supabase, "config_salvar", lojaId, { config: { ...config, formaOnlineId: forma.id } });
    setSalvando(false);
    if (!r.ok) { setErroConfig(r.erro); return; }
    setConfigAberta(false);
    carregar(true);
    // Código da finalizadora na nota: 99 (Outros, descrição "iFood"), até o contador indicar outro.
    try {
      const fiscal = await buscarConfigFiscalVenda(supabase, lojaId);
      const chaveDaForma = `id:${forma.id}`;
      if (!fiscal.mapaMeios[chaveDaForma] && Object.keys(fiscal.mapaMeios).length) {
        await salvarConfigFiscalVenda(supabase, lojaId, { mapaMeios: { ...fiscal.mapaMeios, [chaveDaForma]: "99" }, taxaServicoTratamento: fiscal.taxaServicoTratamento });
        setMsg('Finalizadora "iFood" pronta. Na nota ela sai como 99 (Outros) — confirme o código com o contador em Parâmetros fiscais.');
      }
    } catch {
      setMsg('Salvo. Informe o código fiscal da finalizadora "iFood" nas Configurações fiscais antes de emitir a nota.');
    }
  };

  const acaoConfig = async (acao, ok) => {
    setSalvando(true); setErroConfig("");
    const r = await chamarIfood(supabase, acao, lojaId);
    setSalvando(false);
    if (!r.ok) { setErroConfig(r.erro); return; }
    setMsg(ok); setConfigAberta(false);
    carregar();
  };

  const confirmarLoja = async (merchantId) => {
    setSalvando(true); setMsg("");
    const r = await chamarIfood(supabase, "confirmar_loja", lojaId, { merchantId });
    setSalvando(false);
    if (!r.ok) setMsg(r.erro);
    carregar(true);
  };

  const config = dados.config;
  const situacao = !config?.merchantId || !config?.ativo
    ? { valor: "Desligado", tom: "alerta" }
    : !config.confirmado
      ? { valor: "Aguardando confirmação", tom: "alerta" }
    : config.ultimoErro || !dados.credenciaisNoServidor
      ? { valor: "Com problema", tom: "erro" }
      : { valor: "Conectado", tom: "ok" };

  return (
    <section className="pdv-toque space-y-3" data-testid="ifood-tela">
      <PageHeader
        titulo="iFood" descricao="Aceite os pedidos do iFood, acompanhe a cozinha e despache."
        indicadores={config ? [{ valor: situacao.valor, rotulo: config.ultimaSincronizacao ? `, última busca às ${hora(config.ultimaSincronizacao)}` : "", tom: situacao.tom }] : []}
        acao={
          <div className="flex gap-2">
            <PrimeButton variante="ghost" disabled={ocupado} onClick={() => carregar(true)}>Atualizar</PrimeButton>
            {dados.podeConfigurar && <PrimeButton onClick={() => { setErroConfig(""); setConfigAberta(true); }}>Configurar</PrimeButton>}
          </div>
        }
      />

      {dados.erro && <p role="alert" className="text-[13px] font-semibold text-[#C81E4A]">{dados.erro}</p>}
      {config?.merchantId && !dados.credenciaisNoServidor && !dados.superAdmin && (
        <p className="text-[13px] font-semibold text-[#C81E4A]">A ligação com o iFood ainda não foi liberada. Fale com o suporte do Pedido Prime.</p>
      )}
      {config?.ultimoErro && (dados.credenciaisNoServidor || dados.superAdmin) && <p className="text-xs font-semibold text-[#C81E4A]">Última busca no iFood: {config.ultimoErro}</p>}
      {msg && <p role="status" className="text-[13px] font-semibold text-[#8A5200]">{msg}</p>}
      {avisoNota}
      {config?.merchantId && !config.confirmado && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F38525] bg-[#FFF4E5] p-3 text-[13px] text-[#012E46]">
          <p className="min-w-0 flex-[1_1_12rem]">
            <span className="font-semibold">A ligação do ID {config.merchantId} aguarda confirmação.</span>{" "}
            {dados.superAdmin ? "Confirme só depois de conferir que o ID é mesmo desta empresa." : "O suporte do Pedido Prime precisa confirmar; até lá os pedidos do iFood não chegam."}
          </p>
          {dados.superAdmin && (
            <PrimeButton disabled={ocupado || salvando} onClick={() => confirmarLoja(config.merchantId)}>Confirmar esta loja</PrimeButton>
          )}
        </div>
      )}
      {!dados.carregando && config && !config.merchantId && (
        <div className="rounded-xl border border-dashed border-[var(--pp-border)] p-5 text-center">
          <p className="text-sm font-semibold text-[#012E46]">Ligue sua loja ao iFood</p>
          <p className="mt-1 text-[13px] text-[var(--pp-text-muted)]">Toque em Configurar e siga os 4 passos. O ID da loja está no <a className="font-semibold underline" href={PORTAL_PARCEIRO} target="_blank" rel="noreferrer">Portal do Parceiro</a>.</p>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {colunas.map((col) => (
          <div key={col.id} className="min-w-0 rounded-xl border border-[var(--pp-border)] bg-white p-2" data-testid={`coluna-${col.id}`}>
            <h2 className="pp-titulo-item flex items-center justify-between px-1 py-1 text-[13px] font-semibold text-[#012E46]">
              {col.titulo}
              <span className={`rounded-full px-2 py-0.5 text-xs ${col.id === "novos" && col.pedidos.length ? "bg-[#012E46] text-white" : "border border-[var(--pp-border)] text-[var(--pp-text-muted)]"}`}>{col.pedidos.length}</span>
            </h2>
            <div className="mt-1 space-y-2">
              {col.pedidos.length === 0 && <p className="px-1 py-4 text-center text-xs text-[var(--pp-text-muted)]">{dados.carregando ? "Carregando…" : col.vazio}</p>}
              {col.pedidos.map((p) => <CartaoIfood key={p.id} {...propsDoCartao(p)} coluna={col.id} />)}
            </div>
          </div>
        ))}
      </div>

      {configAberta && config && (
        <ConexaoIfood
          supabase={supabase} lojaId={lojaId} config={config} formas={formas} marketplaces={marketplaces}
          credenciais={dados.credenciaisNoServidor} permiteTeste={dados.permiteTeste} ocupado={ocupado || salvando} erro={erroConfig}
          onFechar={() => setConfigAberta(false)} onSalvar={salvarConfig}
          onSimular={() => acaoConfig("simular", "Pedido de teste criado.")}
        />
      )}
      {modais}
    </section>
  );
}
