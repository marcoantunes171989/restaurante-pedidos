// Ligação da loja com o iFood: a loja informa só o ID dela, autoriza o Pedido Prime no Portal do
// Parceiro e testa. As chaves do aplicativo são do Pedido Prime e ficam no servidor (nunca na tela).
import { useState } from "react";
import { Check, X } from "lucide-react";
import { PrimeModal } from "../Prime.jsx";
import { chamarIfood, ehFormaIfood } from "../../lib/ifood";
import { botao, botaoLeve, campo } from "./estilosIfood";

export const PORTAL_PARCEIRO = "https://portal.ifood.com.br";

function Passo({ numero, titulo, children }) {
  return (
    <section className="border-t border-[var(--pp-border)] pt-3 first:border-t-0 first:pt-0">
      <h3 className="flex items-center gap-2 text-[13px] font-semibold text-[#012E46]">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#012E46] text-[12px] text-white">{numero}</span>
        {titulo}
      </h3>
      <div className="mt-2 space-y-2 text-[13px] text-[var(--pp-text-body)]">{children}</div>
    </section>
  );
}

function Item({ ok, titulo, ajuda }) {
  return (
    <li className="flex gap-2">
      {ok ? <Check size={16} className="mt-0.5 shrink-0 text-[var(--pp-success)]" aria-label="certo" /> : <X size={16} className="mt-0.5 shrink-0 text-[var(--pp-danger)]" aria-label="falta" />}
      <span>
        <span className="font-semibold text-[var(--pp-text)]">{titulo}</span>
        {!ok && ajuda && <span className="block text-[12px]">{ajuda}</span>}
      </span>
    </li>
  );
}

export default function ConexaoIfood({
  supabase, lojaId, config, formas = [], credenciais, permiteTeste, marketplaces = [], ocupado, erro, onFechar, onSalvar, onSimular,
}) {
  const [c, setC] = useState(() => {
    const porTipo = (re) => formas.find((f) => !ehFormaIfood(f) && re.test(`${f.tipo} ${f.nome}`))?.id ?? "";
    return {
      ...config,
      formaDinheiroId: config.formaDinheiroId ?? porTipo(/dinheiro/i),
      formaCartaoId: config.formaCartaoId ?? porTipo(/cartao|cartão/i),
    };
  });
  const [teste, setTeste] = useState(null); // { itens } | { erro }
  const [testando, setTestando] = useState(false);
  const muda = (k, v) => { setC((x) => ({ ...x, [k]: v })); if (k === "merchantId") setTeste(null); };
  const id = String(c.merchantId || "").trim();
  const temIntermediador = marketplaces.some((m) => /ifood/i.test(m?.nome || "") && m?.cnpj && m?.idCadIntTran);

  const testar = async () => {
    setTestando(true); setTeste(null);
    const r = await chamarIfood(supabase, "validar", lojaId, { merchantId: id });
    setTestando(false);
    setTeste(r.ok ? { itens: r.itens || [] } : { erro: r.erro });
  };

  const chave = (k, rotulo) => (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[13px] text-[var(--pp-text)]">
      <input type="checkbox" className="h-5 w-5 accent-[#012E46]" checked={!!c[k]} onChange={(e) => muda(k, e.target.checked)} />{rotulo}
    </label>
  );
  const forma = (k, rotulo) => (
    <label className="block text-[12px] font-semibold text-[var(--pp-text-body)]">{rotulo}
      <select className={campo} value={c[k] ?? ""} onChange={(e) => muda(k, e.target.value)}>
        <option value="">Escolha…</option>
        {formas.filter((f) => !ehFormaIfood(f)).map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
      </select>
    </label>
  );

  return (
    <PrimeModal titulo="Conectar ao iFood" maxWidth="max-w-xl" onFechar={onFechar} footer={<>
      <button type="button" className={botaoLeve} onClick={onFechar}>Fechar</button>
      <button type="button" className={botao} disabled={ocupado} onClick={() => onSalvar(c)}>Salvar</button>
    </>}>
      <div className="space-y-4">
        <Passo numero={1} titulo="Informe o ID da sua loja no iFood">
          <label className="block text-[12px] font-semibold">ID da loja (Merchant ID)
            <input className={campo} value={c.merchantId} onChange={(e) => muda("merchantId", e.target.value)} placeholder="Ex.: 1a2b3c4d-1234-5678-9abc-1234567890ab" autoComplete="off" spellCheck="false" />
          </label>
          <details className="rounded-xl border border-[var(--pp-border)] px-3 py-2">
            <summary className="cursor-pointer text-[13px] font-semibold text-[#012E46]">Onde encontro esse ID?</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-[12px]">
              <li>Entre no <a className="font-semibold underline" href={PORTAL_PARCEIRO} target="_blank" rel="noreferrer">Portal do Parceiro do iFood</a> com o usuário do dono da loja.</li>
              <li>Abra <b>Minha Loja › Loja</b> (em algumas contas, o menu <b>Perfil</b>).</li>
              <li>Copie o <b>ID da loja</b> e cole no campo acima, sem espaços.</li>
              <li>Com mais de uma loja no iFood, cada uma tem o seu ID.</li>
            </ol>
          </details>
        </Passo>

        <Passo numero={2} titulo="Autorize o Pedido Prime no iFood">
          <p>Envie o ID ao suporte do Pedido Prime, que pede o acesso ao iFood. Quando a solicitação aparecer no Portal do Parceiro, aprove-a.</p>
          <p>Depois de salvar, o suporte confirma que o ID é da sua empresa. Os pedidos só chegam após essa confirmação.</p>
          <p className="text-[12px]">Você não precisa informar usuário, senha nem chave do iFood aqui.</p>
        </Passo>

        <Passo numero={3} titulo="Teste a conexão">
          <button type="button" className={botaoLeve} disabled={testando || !id} onClick={testar}>{testando ? "Testando…" : "Testar conexão"}</button>
          {!credenciais && <p className="text-[12px] font-semibold text-[#8A5200]">O sistema ainda não tem as chaves do iFood no servidor: fale com o suporte do Pedido Prime.</p>}
          {teste?.erro && <p role="alert" className="text-[12px] font-semibold text-[var(--pp-danger)]">{teste.erro}</p>}
          {teste?.itens && (
            <ul className="space-y-1.5" data-testid="teste-ifood">
              {teste.itens.map((i) => <Item key={i.id} {...i} />)}
              <Item ok={temIntermediador} titulo="iFood cadastrado como intermediador na nota" ajuda="Necessário na nota de entrega: cadastre em Parâmetros › Emissão › Entrega a domicílio na NFC-e › Vendas por marketplace, com os dados que o contador confirmar." />
            </ul>
          )}
        </Passo>

        <Passo numero={4} titulo="Como receber os pedidos">
          <div>
            {chave("ativo", "Receber pedidos do iFood")}
            {chave("aceitarAutomatico", "Aceitar pedidos automaticamente")}
            {chave("nfceAutomatica", "Emitir a NFC-e ao despachar")}
          </div>
          <p className="rounded-xl border border-[var(--pp-border)] px-3 py-2 text-[12px]">
            Pedido <b>pago no iFood</b> entra no caixa na finalizadora <b>iFood</b>, criada sozinha ao salvar. Assim você vê quanto veio pelo iFood.
            Dinheiro e cartão recebidos na entrega entram nas suas formas de sempre:
          </p>
          {forma("formaDinheiroId", "Dinheiro na entrega")}
          {forma("formaCartaoId", "Cartão na entrega")}
          {permiteTeste && <button type="button" className={botaoLeve} disabled={ocupado} onClick={onSimular}>Criar pedido de teste</button>}
        </Passo>
        {erro && <p role="alert" className="text-[12px] font-semibold text-[var(--pp-danger)]">{erro}</p>}
      </div>
    </PrimeModal>
  );
}
