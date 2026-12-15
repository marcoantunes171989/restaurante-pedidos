import { useEffect, useRef, useState } from "react";
import { tocarSomAlerta } from "../../lib/notificacoes";

// Aviso nas outras telas do painel: há pedido do iFood esperando aceite (o prazo é curto).
export default function IfoodAlerta({ supabase, lojaId, onAbrir, intervaloMs = 30000 }) {
  const [novos, setNovos] = useState(0);
  const antes = useRef(0);

  useEffect(() => {
    if (!supabase?.rpc || lojaId == null) return undefined;
    let vivo = true;
    let id = null;
    const consultar = async () => {
      if (document.hidden) return;
      const { data, error } = await supabase.rpc("app_ifood_novos", { p_loja_id: lojaId });
      if (!vivo) return;
      if (error) { clearInterval(id); return; } // banco sem a integração: para de perguntar
      const n = Number(data) || 0;
      if (n > antes.current) tocarSomAlerta();
      antes.current = n;
      setNovos(n);
    };
    id = setInterval(consultar, intervaloMs);
    consultar();
    return () => { vivo = false; clearInterval(id); };
  }, [supabase, lojaId, intervaloMs]);

  if (!novos) return null;
  return (
    <button type="button" onClick={onAbrir} role="alert"
      className="fixed bottom-4 right-4 z-[150] min-h-11 rounded-2xl bg-[#012E46] px-4 py-3 text-[13px] font-semibold text-white shadow-2xl">
      iFood: {novos} {novos === 1 ? "pedido aguardando" : "pedidos aguardando"} aceite
    </button>
  );
}
