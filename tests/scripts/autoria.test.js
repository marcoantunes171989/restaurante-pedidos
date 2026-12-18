import { describe, expect, it } from "vitest";
import {
  classificarCommit,
  contarPorOrigem,
  ehArquivoDeTeste,
  linhaSemConteudo,
} from "../../scripts/dev/autoria.mjs";

describe("autoria: origem do commit", () => {
  it("reconhece o Claude Code pelo autor e pela assinatura", () => {
    expect(classificarCommit({ autor: "Claude" })).toBe("claude");
    expect(classificarCommit({ autor: "Ana", mensagem: "feat: x\n\nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" })).toBe("claude");
    expect(classificarCommit({ autor: "Ana", mensagem: "co-authored-by: claude opus" })).toBe("claude");
    expect(classificarCommit({ autor: "Ana", mensagem: "🤖 Generated with [Claude Code]" })).toBe("claude");
  });

  it("reconhece o Cursor pelo autor, pelo e-mail e pela assinatura", () => {
    expect(classificarCommit({ autor: "Cursor Agent" })).toBe("cursor");
    expect(classificarCommit({ autor: "x", email: "cursoragent@cursor.com" })).toBe("cursor");
    expect(classificarCommit({ autor: "Ana", mensagem: "Co-authored-by: Cursor <a@b>" })).toBe("cursor");
  });

  it("o Cursor tem precedência sobre o Claude quando as duas marcas aparecem", () => {
    expect(classificarCommit({ autor: "Cursor Agent", mensagem: "Co-Authored-By: Claude" })).toBe("cursor");
  });

  it("commit sem nenhuma marca é 'sem-marca'", () => {
    expect(classificarCommit({ autor: "Ana", email: "ana@x.com", mensagem: "fix: ajuste" })).toBe("sem-marca");
    expect(classificarCommit({})).toBe("sem-marca");
  });
});

describe("autoria: linhas e arquivos", () => {
  it("ignora linha vazia e linha só de pontuação ou de fechamento", () => {
    for (const texto of ["", "   ", "}", "  });", "]", ")", "</div>", "</Foo.Bar>", ";", ","]) {
      expect(linhaSemConteudo(texto), JSON.stringify(texto)).toBe(true);
    }
    for (const texto of ["const a = 1", "return x;", "<div>", "// comentário", "} else {"]) {
      expect(linhaSemConteudo(texto), JSON.stringify(texto)).toBe(false);
    }
  });

  it("separa arquivo de teste de arquivo de produção", () => {
    for (const caminho of ["src/a.test.js", "src/a.spec.jsx", "src/__snapshots__/x.snap", "src/x.golden.json", "src/y.saida.test.js"]) {
      expect(ehArquivoDeTeste(caminho), caminho).toBe(true);
    }
    for (const caminho of ["src/App.jsx", "api/releases.js", "server/release-core.js"]) {
      expect(ehArquivoDeTeste(caminho), caminho).toBe(false);
    }
  });

  it("conta por origem sem contar as linhas sem conteúdo", () => {
    const linhas = [
      { origem: "claude", vazia: false },
      { origem: "claude", vazia: false },
      { origem: "cursor", vazia: false },
      { origem: "cursor", vazia: true },
      { origem: "sem-marca", vazia: false },
    ];
    expect(contarPorOrigem(linhas)).toEqual({ claude: 2, cursor: 1, "sem-marca": 1 });
    expect(contarPorOrigem([])).toEqual({ claude: 0, cursor: 0, "sem-marca": 0 });
  });
});
