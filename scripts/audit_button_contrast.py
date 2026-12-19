#!/usr/bin/env python3
"""Auditoria e correção de contraste nos botões do Pedido Prime.

Confere se o texto combina com o fundo: laranja pede texto petróleo, petróleo
pede texto branco. Com `--fix`, reescreve os arquivos com o texto correto.

Uso:
  python3 scripts/audit_button_contrast.py <raiz>
  python3 scripts/audit_button_contrast.py <raiz> --fix
  python3 scripts/audit_button_contrast.py <raiz> --format json
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Callable, Iterator

PETROLEO = "012E46"
LARANJA = "F38525"

PASTAS_IGNORADAS = {
    ".git", "node_modules", "dist", "build", ".next", "coverage",
    ".turbo", ".vercel", "__pycache__",
}
EXTENSOES = {".js", ".jsx", ".ts", ".tsx", ".css", ".scss", ".html", ".vue", ".svelte", ".mdx"}
MAX_ACHADOS_NO_TEXTO = 40
MAX_ARQUIVOS_ALTERADOS_NO_TEXTO = 40

# Distância máxima (em caracteres) entre o fundo e o texto dentro de uma mesma
# className; classNames longos (flex/gap/min-w) escapavam com 120 caracteres.
JANELA = r"[^\n\"']{0,280}"
FUNDO_LARANJA = r"bg-\[#F38525\](?!/)"
FUNDO_PETROLEO = r"bg-\[#012E46\](?!/)"


def _trocar_texto(nova_classe: str) -> Callable[[re.Match], str]:
    """Correção para padrões com duas ordens possíveis (fundo antes ou depois do texto).

    Na ordem "fundo antes do texto" mantém o fundo e põe a nova classe depois dele.
    Na ordem "texto antes do fundo" o resultado é a nova classe seguida do grupo 2
    (o trecho do fundo, grupo 3, não é devolvido).
    """
    def corrigir(achado: re.Match) -> str:
        fundo_antes_do_texto = achado.group(1)
        if fundo_antes_do_texto is not None:
            return fundo_antes_do_texto + nova_classe
        return nova_classe + achado.group(2)
    return corrigir


def _texto_petroleo_apos(achado: re.Match) -> str:
    """Mantém o trecho antes do texto e troca o texto branco por petróleo."""
    return achado.group(1) + "text-[#012E46]"


# Padrões de alta confiança (className / CSS na mesma linha ou trecho curto).
PADROES = [
    {
        "id": "btn-laranja-text-white",
        "rx": re.compile(rf"(btn-laranja(?:-claro)?{JANELA})text-white\b"),
        "fix": _texto_petroleo_apos,
        "msg": "btn-laranja com text-white (laranja exige texto petróleo)",
    },
    {
        "id": "bg-laranja-text-white",
        "rx": re.compile(
            rf"({FUNDO_LARANJA}{JANELA}?)text-white\b"
            rf"|(text-white\b)({JANELA}?{FUNDO_LARANJA})"
        ),
        "fix": _trocar_texto("text-[#012E46]"),
        "msg": "bg-[#F38525] com text-white",
    },
    # NOTA: filter-chip-selected é PETRÓLEO oficial → text-white é CORRETO (não flagrar).
    {
        "id": "var-primary-text-white",
        "rx": re.compile(
            r"(bg-\[var\(--(?:pp-primary(?:-hover)?|pp-laranja|client-primary(?:-hover)?)\)\]"
            rf"{JANELA}?)text-white\b"
        ),
        "fix": _texto_petroleo_apos,
        "msg": "fill laranja via var() com text-white",
    },
    {
        "id": "bg-petroleo-text-petroleo",
        "rx": re.compile(
            rf"({FUNDO_PETROLEO}{JANELA}?)text-\[#012E46\]"
            rf"|(text-\[#012E46\])({JANELA}?{FUNDO_PETROLEO})"
        ),
        "fix": _trocar_texto("text-white"),
        "msg": "bg/#012E46 com text-[#012E46]",
    },
    {
        "id": "bg-laranja-text-laranja",
        "rx": re.compile(
            rf"({FUNDO_LARANJA}{JANELA}?)text-\[#F38525\]"
            rf"|(text-\[#F38525\])({JANELA}?{FUNDO_LARANJA})"
        ),
        "fix": _trocar_texto("text-[#012E46]"),
        "msg": "bg/#F38525 com text-[#F38525]",
    },
    # CSS: .btn-laranja { ... color: #fff/white }
    # Ignora blocos .pp-admin-module (lá o fill vira petróleo → branco correto).
    {
        "id": "css-btn-laranja-white",
        "rx": re.compile(
            r"(?<!pp-admin-module )(?<!pp-admin-module\n)"
            r"((?:^|[^\-])\.btn-laranja(?:-claro)?[^{]{0,80}\{[^}]{0,400}?)"
            r"color:\s*(?:#fff(?:fff)?|white)\b",
            re.I | re.M,
        ),
        "fix": lambda achado: achado.group(1) + "color: #012E46",
        "msg": "CSS .btn-laranja com color branco (fora do admin)",
        "skip_if": lambda contexto: "pp-admin-module" in contexto,
    },
]

# Seletor de descendente (`.btn-laranja .text-white`): é a correção, não o conflito utilitário.
DESCENDENTE_RX = re.compile(r"btn-laranja(?:-claro)?\s+\.text-white\b")


def iter_files(raiz: Path) -> Iterator[Path]:
    """Arquivos de código da árvore, pulando pastas de build e de dependências."""
    for caminho in raiz.rglob("*"):
        eh_codigo = caminho.suffix.lower() in EXTENSOES
        if caminho.is_file() and eh_codigo and not PASTAS_IGNORADAS.intersection(caminho.parts):
            yield caminho


def deve_ignorar(padrao: dict, texto: str, achado: re.Match) -> bool:
    """O achado é um falso positivo (admin remapeia .btn-laranja para petróleo, etc.)?"""
    # Contexto ampliado: no admin o .btn-laranja vira fill petróleo (texto branco é o correto).
    inicio_do_contexto = max(0, achado.start() - 280)
    contexto = texto[inicio_do_contexto: achado.end() + 80]
    condicao_de_pulo = padrao.get("skip_if")
    if condicao_de_pulo and condicao_de_pulo(contexto):
        return True
    if DESCENDENTE_RX.search(achado.group(0)):
        return True
    no_admin = "pp-admin-module" in contexto
    padrao_de_botao_laranja = padrao["id"].startswith("css-") or "btn-laranja" in padrao["id"]
    return no_admin and padrao_de_botao_laranja


def audit_file(caminho: Path, fix: bool) -> list[dict]:
    try:
        texto = caminho.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return []
    original = texto
    achados = []
    for padrao in PADROES:
        # O texto pode já ter sido corrigido por um padrão anterior (modo --fix).
        base = texto
        for achado in padrao["rx"].finditer(base):
            if deve_ignorar(padrao, base, achado):
                continue
            achados.append({
                "file": str(caminho),
                "line": base.count("\n", 0, achado.start()) + 1,
                "id": padrao["id"],
                "msg": padrao["msg"],
                "snippet": achado.group(0)[:180].replace("\n", " "),
            })
        if fix:
            def substituir(achado, padrao=padrao, base=base):
                if deve_ignorar(padrao, base, achado):
                    return achado.group(0)
                return padrao["fix"](achado)
            texto = padrao["rx"].sub(substituir, base)
    if fix and texto != original:
        caminho.write_text(texto, encoding="utf-8")
    return achados


def relativo(caminho: str, raiz: Path) -> str:
    return str(Path(caminho).relative_to(raiz))


def varrer(raiz: Path, fix: bool) -> tuple[list[dict], set[str]]:
    """Audita (e, com `fix`, corrige) a árvore. Devolve os achados e os arquivos alterados."""
    achados: list[dict] = []
    alterados: set[str] = set()
    for caminho in iter_files(raiz):
        antes = caminho.read_text(encoding="utf-8", errors="ignore") if fix else None
        achados.extend({**a, "file": relativo(a["file"], raiz)} for a in audit_file(caminho, fix=fix))
        if fix:
            try:
                depois = caminho.read_text(encoding="utf-8")
            except OSError:
                depois = antes
            if depois != antes:
                alterados.add(str(caminho.relative_to(raiz)))
    return achados, alterados


def montar_relatorio(raiz: Path, fix: bool, achados: list[dict], alterados: set[str]) -> dict:
    return {
        "root": str(raiz),
        "fix": fix,
        "conflicts": len(achados),
        "files_with_conflicts": len({a["file"] for a in achados}),
        "files_changed": sorted(alterados),
        "findings": achados,
    }


def imprimir_texto(relatorio: dict) -> None:
    achados = relatorio["findings"]
    print(f"Raiz: {relatorio['root']}")
    print(f"Modo: {'FIX' if relatorio['fix'] else 'AUDIT'}")
    print(f"Conflitos: {relatorio['conflicts']} em {relatorio['files_with_conflicts']} arquivo(s)")
    if relatorio["fix"]:
        print(f"Arquivos alterados: {len(relatorio['files_changed'])}")
        for arquivo in relatorio["files_changed"][:MAX_ARQUIVOS_ALTERADOS_NO_TEXTO]:
            print(f"  ~ {arquivo}")
    print()
    por_id = Counter(a["id"] for a in achados)
    for id_padrao, quantidade in sorted(por_id.items(), key=lambda par: -par[1]):
        print(f"  {quantidade:4d}  {id_padrao}")
    print()
    for a in achados[:MAX_ACHADOS_NO_TEXTO]:
        print(f"{a['file']}:{a['line']}  [{a['id']}] {a['msg']}")
        print(f"    {a['snippet']}")
    if len(achados) > MAX_ACHADOS_NO_TEXTO:
        print(f"... +{len(achados) - MAX_ACHADOS_NO_TEXTO} ocorrências")
    print()
    print("STATUS:", "OK" if relatorio["conflicts"] == 0 else "PENDENTE — há conflitos")


def main(argv: list[str] | None = None) -> int:
    interpretador = argparse.ArgumentParser()
    interpretador.add_argument("root", nargs="?", default=".")
    interpretador.add_argument("--fix", action="store_true")
    interpretador.add_argument("--format", choices=("text", "json"), default="text")
    args = interpretador.parse_args(argv)

    raiz = Path(args.root).resolve()
    achados, alterados = varrer(raiz, args.fix)
    relatorio = montar_relatorio(raiz, args.fix, achados, alterados)

    if args.format == "json":
        json.dump(relatorio, sys.stdout, ensure_ascii=False, indent=2)
        print()
    else:
        imprimir_texto(relatorio)

    # Em modo fix, exit 0 (alterou); em audit, 1 se ainda há conflitos.
    if args.fix:
        return 0
    return 0 if relatorio["conflicts"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
