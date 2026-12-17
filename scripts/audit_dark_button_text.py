#!/usr/bin/env python3
"""Auditoria: fill escuro (#012E46) com texto escuro / sem texto claro.

Uso:
  python3 scripts/audit_dark_button_text.py [raiz]
  python3 scripts/audit_dark_button_text.py [raiz] --format json
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Iterator

PASTAS_IGNORADAS = {
    ".git", "node_modules", "dist", "build", ".next", "coverage", ".turbo", ".vercel", "__pycache__",
}
EXTENSOES = {".js", ".jsx", ".ts", ".tsx", ".css", ".scss", ".html"}
MAX_NO_TEXTO = 50

# Janela máxima (em caracteres) entre o fundo e o texto de uma mesma className.
JANELA = r"[^\n\"']{0,220}?"
FUNDO_PETROLEO = r"bg-\[#012E46\](?!/)"

# Conflitos de alta confiança na mesma linha / trecho curto.
PADROES = [
    {
        "id": "bg-petroleo-text-petroleo",
        "rx": re.compile(
            rf"({FUNDO_PETROLEO}{JANELA})text-\[#012E46\]"
            rf"|(text-\[#012E46\])({JANELA}{FUNDO_PETROLEO})"
        ),
        "msg": "bg #012E46 com text #012E46 (rótulo invisível)",
    },
    {
        "id": "bg-petroleo-text-graphite",
        "rx": re.compile(
            rf"{FUNDO_PETROLEO}{JANELA}text-\[var\(--pp-graphite\)\]"
            rf"|{FUNDO_PETROLEO}{JANELA}text-\[var\(--pp-text(?:-body)?\)\]"
        ),
        "msg": "bg #012E46 com texto grafite/body (baixo contraste)",
    },
    {
        "id": "filter-panel-mismatch",
        "rx": re.compile(
            r"\.pp-filter-panel\s*\{[^}]{0,400}?--filter-chip-selected:\s*var\(--pp-primary\)"
            r"[^}]{0,200}?--filter-chip-text-selected:\s*#012E46",
            re.S,
        ),
        "msg": "pp-filter-panel amarra primary+texto petróleo (quebra no admin)",
    },
    {
        "id": "filter-panel-text-petroleo",
        "rx": re.compile(
            r"\.pp-filter-panel\s*\{[^}]{0,500}?--filter-chip-text-selected:\s*#012E46",
            re.S,
        ),
        "msg": "pp-filter-panel com text-selected petróleo (filtros ativos exigem branco)",
    },
]


def iter_files(raiz: Path) -> Iterator[Path]:
    """Arquivos de código da árvore, sem as pastas de build/dependências."""
    for caminho in raiz.rglob("*"):
        if not caminho.is_file():
            continue
        if PASTAS_IGNORADAS.intersection(caminho.parts):
            continue
        if caminho.suffix.lower() in EXTENSOES:
            yield caminho


def audit_file(caminho: Path) -> list[dict]:
    try:
        texto = caminho.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return []
    return [
        {
            "file": str(caminho),
            "line": texto.count("\n", 0, achado.start()) + 1,
            "id": padrao["id"],
            "msg": padrao["msg"],
            "snippet": achado.group(0)[:160].replace("\n", " "),
        }
        for padrao in PADROES
        for achado in padrao["rx"].finditer(texto)
    ]


def auditar(raiz: Path) -> list[dict]:
    """Achados de toda a árvore, com o caminho de cada arquivo relativo à raiz."""
    achados = []
    for caminho in iter_files(raiz):
        for achado in audit_file(caminho):
            achados.append({**achado, "file": str(Path(achado["file"]).relative_to(raiz))})
    return achados


def montar_relatorio(raiz: Path, achados: list[dict]) -> dict:
    return {
        "root": str(raiz),
        "conflicts": len(achados),
        "files": sorted({a["file"] for a in achados}),
        "findings": achados,
    }


def imprimir_texto(relatorio: dict) -> None:
    achados = relatorio["findings"]
    print(f"Raiz: {relatorio['root']}")
    print(f"Conflitos: {relatorio['conflicts']} em {len(relatorio['files'])} arquivo(s)\n")
    for a in achados[:MAX_NO_TEXTO]:
        print(f"{a['file']}:{a['line']}  [{a['id']}] {a['msg']}")
        print(f"    {a['snippet']}")
    print()
    print("STATUS:", "OK" if not achados else "PENDENTE — há conflitos")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("root", nargs="?", default=".")
    parser.add_argument("--format", choices=("text", "json"), default="text")
    args = parser.parse_args(argv)

    raiz = Path(args.root).resolve()
    achados = auditar(raiz)
    relatorio = montar_relatorio(raiz, achados)
    if args.format == "json":
        json.dump(relatorio, sys.stdout, ensure_ascii=False, indent=2)
        print()
    else:
        imprimir_texto(relatorio)
    return 0 if not achados else 1


if __name__ == "__main__":
    raise SystemExit(main())
