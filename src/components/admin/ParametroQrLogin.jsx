import { useEffect, useState } from "react";
import CampoSimNao from "./CampoSimNao";
import { GrupoConfig, LinhaConfig } from "./LayoutConfig";

// Parâmetros › Acesso ao sistema: "Permitir entrar com QR Code?" por empresa (migration 377, padrão Não).
export default function ParametroQrLogin({ supabase, lojaId, podeEditar = false }) {
  const [valor, setValor] = useState(null); // null = carregando ou banco sem a função
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!supabase || lojaId == null) return undefined;
    let ativo = true;
    supabase.rpc("app_login_qr_code", { p_loja_id: lojaId })
      .then(({ data, error }) => { if (ativo && !error) setValor(data === true); }, () => {});
    return () => { ativo = false; };
  }, [supabase, lojaId]);

  if (valor === null) return null;

  async function escolher(novo) {
    if (novo === valor) return;
    setSalvando(true);
    setErro("");
    try {
      const { data, error } = await supabase.rpc("app_salvar_login_qr_code", { p_loja_id: lojaId, p_ativo: novo });
      if (error) throw error;
      setValor(data === true);
    } catch {
      setErro("Não foi possível salvar. Tente novamente.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <GrupoConfig titulo="Acesso ao sistema">
      <LinhaConfig titulo="Entrar com QR Code" descricao="Mostra o botão de QR Code na tela de login, depois que a empresa é identificada.">
        <CampoSimNao testid="login-qr" rotulo="Permitir entrar com QR Code?" valor={valor}
          disabled={!podeEditar || salvando} onChange={escolher} />
        {erro && <p role="alert" className="text-[12px] font-semibold text-[#A0173B]">{erro}</p>}
      </LinhaConfig>
    </GrupoConfig>
  );
}
