// Chamadas da página pública /contato/<código> (migration 333).
import { supabase } from "./supabase";

export const formularioPublicoApi = {
  ler: async (codigo) => {
    const { data, error } = await supabase.rpc("pub_crm_formulario", { p_codigo: codigo });
    if (error) throw error;
    return data;
  },
  enviar: async (codigo, dados) => {
    const { error } = await supabase.rpc("pub_crm_formulario_enviar", { p_codigo: codigo, p_dados: dados });
    if (error) throw error;
  },
};

export const codigoDoCaminho = (caminho) => (/^\/contato\/([a-f0-9]{32})\/?$/i.exec(caminho || "") || [])[1] || "";
