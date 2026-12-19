import { useMemo, useState } from "react";
import { mascaraTelefone } from "../../lib/masks";

const apenasNumeros = (texto) => String(texto || "").replace(/\D/g, "");

/** Menor quantidade de dígitos para procurar o telefone no cadastro. */
const MIN_DIGITOS_BUSCA = 8;
/** Menor quantidade de dígitos para aceitar a identificação. */
const MIN_DIGITOS_VALIDOS = 10;

/**
 * Estado da janela "Identificar cliente": o telefone é a chave, o cadastro existente
 * preenche o nome enquanto o caixa não digitar o dele, e `confirmar` entrega o resultado.
 */
export function useIdentificacaoCliente({ clientes, telefoneInicial, nomeInicial, salvando, onConfirmar }) {
  const [telefone, setTelefone] = useState(mascaraTelefone(telefoneInicial));
  const [nomeDigitado, setNomeDigitado] = useState(nomeInicial || "");
  const [caixaMexeuNoNome, setCaixaMexeuNoNome] = useState(false);

  const digitos = apenasNumeros(telefone);
  const buscaAtiva = digitos.length >= MIN_DIGITOS_BUSCA;
  const cadastro = useMemo(() => {
    if (digitos.length < MIN_DIGITOS_BUSCA) return null;
    return clientes.find((cliente) => apenasNumeros(cliente.telefone) === digitos) || null;
  }, [clientes, digitos]);

  const usaNomeDoCadastro = !caixaMexeuNoNome && !!cadastro?.nome;
  const nome = usaNomeDoCadastro ? cadastro.nome : nomeDigitado;
  const podeConfirmar = !salvando && digitos.length >= MIN_DIGITOS_VALIDOS && nome.trim().length >= 2;

  return {
    telefone,
    nome,
    cadastro,
    buscaAtiva,
    podeConfirmar,
    digitarTelefone: (texto) => setTelefone(mascaraTelefone(texto)),
    digitarNome: (texto) => {
      setCaixaMexeuNoNome(true);
      setNomeDigitado(texto);
    },
    confirmar: () => onConfirmar?.({ nome: nome.trim(), telefone: digitos, jaCadastrado: !!cadastro }),
  };
}
