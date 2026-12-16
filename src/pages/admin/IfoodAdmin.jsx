import { useState } from "react";
import { RefreshCw, Settings, ShoppingBag } from "lucide-react";
import { PageHeader, PrimeModal } from "../../components/Prime.jsx";
import CartaoIfood from "../../components/ifood/CartaoIfood.jsx";
import useIfoodPedidos from "../../components/ifood/useIfoodPedidos.jsx";
import { botao, botaoLeve, campo } from "../../components/ifood/estilosIfood";
import { chamarIfood, hora } from "../../lib/ifood";

function ModalConfig({ config, formas, credenciais, permiteTeste, ocupado, erro, onFechar, onSalvar, onTestar, onSimular }) {
  const [c, setC] = useState(() => {
    const porTipo = (re) => formas.find((f) => re.test(`${f.tipo} ${f.nome}`))?.id ?? "";
    return {
      ...config,
      formaOnlineId: config.formaOnlineId ?? porTipo(/ifood/i),
      formaDinheiroId: config.formaDinheiroId ?? porTipo(/dinheiro/i),
      formaCartaoId: config.formaCartaoId ?? porTipo(/cartao|cartão/i),
    };
  });
  const muda = (k, v) => setC((x) => ({ ...x, [k]: v }));
  const chave = (k, rotulo) => (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[13px] text-[var(--pp-text)]">
      <input type="checkbox" className="h-5 w-5 accent-[#012E46]" checked={!!c[k]} onChange={(e) => muda(k, e.target.checked)} />{rotulo}
    </label>
  );
  const forma = (k, rotulo) => (
    <label className="block text-[12px] font-semibold text-[var(--pp-text-body)]">{rotulo}
      <select className={campo} value={c[k] ?? ""} onChange={(e) => muda(k, e.target.value)}>
        <option value="">Escolha…</option>
        {formas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
      </select>
    </label>
  );
  return (
    <PrimeModal titulo="Configurar iFood" onFechar={onFechar} footer={<>
      <button type="button" className={botaoLeve} onClick={onFechar}>Fechar</button>
      <button type="button" className={botao} disabled={ocupado} onClick={() => onSalvar(c)}>Salvar</button>
    </>}>
      <label className="block text-[12px] font-semibold text-[var(--pp-text-body)]">ID da loja no iFood (merchantId)
        <input className={campo} value={c.merchantId} onChange={(e) => muda("merchantId", e.target.value)} placeholder="Está no Portal do Parceiro do iFood" />
      </label>
      <div className="mt-3">
        {chave("ativo", "Receber pedidos do iFood")}
        {chave("aceitarAutomatico", "Aceitar pedidos automaticamente")}
        {chave("nfceAutomatica", "Emitir a NFC-e ao despachar")}
      </div>
      <p className="mt-3 text-[12px] text-[var(--pp-text-muted)]">Como cada venda do iFood entra no caixa (cadastre em Formas de Pagamento):</p>
      <div className="mt-1.5 space-y-2">
        {forma("formaOnlineId", "Pago no iFood")}
        {forma("formaDinheiroId", "Dinheiro na entrega")}
        {forma("formaCartaoId", "Cartão na entrega")}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={botaoLeve} disabled={ocupado || !credenciais} onClick={onTestar}>Testar conexão</button>
        {permiteTeste && <button type="button" className={botaoLeve} disabled={ocupado} onClick={onSimular}>Criar pedido de teste</button>}
      </div>
      {!credenciais && <p className="mt-2 text-[12px] font-semibold text-[#8A5200]">As chaves do aplicativo iFood ainda não estão no servidor. O suporte precisa cadastrar IFOOD_CLIENT_ID e IFOOD_CLIENT_SECRET.</p>}
      {erro && <p role="alert" className="mt-2 text-[12px] font-semibold text-[#C81E4A]">{erro}</p>}
    </PrimeModal>
  );
}

export default function IfoodAdmin({
  supabase, lojaInfo, orders = [], produtos = [], formasPagamento = [], ctxFiscal = {}, impressoras = [], onMarcarPronto,
}) {
  const lojaId = lojaInfo?.id ?? null;
  const [salvando, setSalvando] = useState(false);
  const [configAberta, setConfigAberta] = useState(false);
  const [erroConfig, setErroConfig] = useState("");
  const { dados, colunas, formas, carregar, ocupado, msg, setMsg, avisoNota, modais, propsDoCartao } = useIfoodPedidos({
    supabase, lojaId, orders, produtos, formasPagamento, ctxFiscal, impressoras, onMarcarPronto,
  });

  const salvarConfig = async (config) => {
    setSalvando(true); setErroConfig("");
    const r = await chamarIfood(supabase, "config_salvar", lojaId, { config });
    setSalvando(false);
    if (!r.ok) { setErroConfig(r.erro); return; }
    setConfigAberta(false);
    carregar(true);
  };

  const acaoConfig = async (acao, ok) => {
    setSalvando(true); setErroConfig("");
    const r = await chamarIfood(supabase, acao, lojaId);
    setSalvando(false);
    if (!r.ok) { setErroConfig(r.erro); return; }
    setMsg(ok); setConfigAberta(false);
    carregar();
  };

  const config = dados.config;
  const situacao = !config?.merchantId || !config?.ativo
    ? { valor: "Desligado", tom: "alerta" }
    : config.ultimoErro || !dados.credenciaisNoServidor
      ? { valor: "Com problema", tom: "erro" }
      : { valor: "Conectado", tom: "ok" };

  return (
    <section className="pdv-toque space-y-3" data-testid="ifood-tela">
      <PageHeader
        icone={<ShoppingBag />} titulo="iFood" descricao="Aceite, acompanhe a cozinha e despache."
        indicadores={config ? [{ valor: situacao.valor, rotulo: config.ultimaSincronizacao ? `· atualizado ${hora(config.ultimaSincronizacao)}` : "", tom: situacao.tom }] : []}
        acao={
          <div className="flex gap-2">
            <button type="button" className={botaoLeve} disabled={ocupado} onClick={() => carregar(true)}><RefreshCw size={15} aria-hidden="true" />Atualizar</button>
            {dados.podeConfigurar && <button type="button" className={botao} onClick={() => { setErroConfig(""); setConfigAberta(true); }}><Settings size={15} aria-hidden="true" />Configurar</button>}
          </div>
        }
      />

      {dados.erro && <p role="alert" className="text-[13px] font-semibold text-[#C81E4A]">{dados.erro}</p>}
      {config?.ultimoErro && <p className="text-[12px] font-semibold text-[#C81E4A]">Última busca no iFood: {config.ultimoErro}</p>}
      {msg && <p role="status" className="text-[13px] font-semibold text-[#8A5200]">{msg}</p>}
      {avisoNota}
      {!dados.carregando && config && !config.merchantId && (
        <div className="rounded-2xl border border-dashed border-[var(--pp-border)] p-5 text-center">
          <p className="text-[14px] font-semibold text-[#012E46]">Ligue sua loja ao iFood</p>
          <p className="mt-1 text-[13px] text-[var(--pp-text-muted)]">Autorize o Pedido Prime no Portal do Parceiro do iFood, copie o ID da loja e toque em Configurar.</p>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {colunas.map((col) => (
          <div key={col.id} className="min-w-0 rounded-2xl border border-[var(--pp-border)] bg-white p-2" data-testid={`coluna-${col.id}`}>
            <h2 className="flex items-center justify-between px-1 py-1 text-[13px] font-semibold text-[#012E46]">
              {col.titulo}
              <span className={`rounded-full px-2 py-0.5 text-[12px] ${col.id === "novos" && col.pedidos.length ? "bg-[#012E46] text-white" : "border border-[var(--pp-border)] text-[var(--pp-text-muted)]"}`}>{col.pedidos.length}</span>
            </h2>
            <div className="mt-1 space-y-2">
              {col.pedidos.length === 0 && <p className="px-1 py-4 text-center text-[12px] text-[var(--pp-text-muted)]">{dados.carregando ? "Carregando…" : col.vazio}</p>}
              {col.pedidos.map((p) => <CartaoIfood key={p.id} {...propsDoCartao(p)} coluna={col.id} />)}
            </div>
          </div>
        ))}
      </div>

      {configAberta && config && (
        <ModalConfig
          config={config} formas={formas} credenciais={dados.credenciaisNoServidor} permiteTeste={dados.permiteTeste} ocupado={ocupado || salvando} erro={erroConfig}
          onFechar={() => setConfigAberta(false)} onSalvar={salvarConfig}
          onTestar={() => acaoConfig("testar_conexao", "Conexão com o iFood funcionando.")}
          onSimular={() => acaoConfig("simular", "Pedido de teste criado.")}
        />
      )}
      {modais}
    </section>
  );
}
