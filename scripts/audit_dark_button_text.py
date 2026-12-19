#!/usr/bin/env python3
"""Auditoria: botões com fundo petróleo (#012E46) sem texto claro.

Procura classes e CSS em que o fundo escuro aparece junto de um texto escuro
(ou de grafite/corpo), o que deixa o rótulo invisível ou com pouco contraste.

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
LIMITE_DE_ACHADOS_NO_TEXTO = 50
TAMANHO_DO_TRECHO = 160

# Distância máxima (em caracteres) entre o fundo e o texto dentro de uma mesma className.
DISTANCIA_FUNDO_TEXTO = r"[^\n\"']{0,220}?"
FUNDO_PETROLEO = r"bg-\[#012E46\](?!/)"
TEXTO_PETROLEO = r"text-\[#012E46\]"


def _padrao(identificador: str, regex: re.Pattern, mensagem: str) -> dict:
    return {"id": identificador, "rx": regex, "msg": mensagem}


# Conflitos de alta confiança, na mesma linha ou num trecho curto.
PADROES = [
    _padrao(
        "bg-petroleo-text-petroleo",
        re.compile(
            rf"({FUNDO_PETROLEO}{DISTANCIA_FUNDO_TEXTO}){TEXTO_PETROLEO}"
            rf"|({TEXTO_PETROLEO})({DISTANCIA_FUNDO_TEXTO}{FUNDO_PETROLEO})"
        ),
        "bg #012E46 com text #012E46 (rótulo invisível)",
    ),
    _padrao(
        "bg-petroleo-text-graphite",
        re.compile(
            rf"{FUNDO_PETROLEO}{DISTANCIA_FUNDO_TEXTO}text-\[var\(--pp-graphite\)\]"
            rf"|{FUNDO_PETROLEO}{DISTANCIA_FUNDO_TEXTO}text-\[var\(--pp-text(?:-body)?\)\]"
        ),
        "bg #012E46 com texto grafite/body (baixo contraste)",
    ),
    _padrao(
        "filter-panel-mismatch",
        re.compile(
            r"\.pp-filter-panel\s*\{[^}]{0,400}?--filter-chip-selected:\s*var\(--pp-primary\)"
            r"[^}]{0,200}?--filter-chip-text-selected:\s*#012E46",
            re.S,
        ),
        "pp-filter-panel amarra primary+texto petróleo (quebra no admin)",
    ),
    _padrao(
        "filter-panel-text-petroleo",
        re.compile(
            r"\.pp-filter-panel\s*\{[^}]{0,500}?--filter-chip-text-selected:\s*#012E46",
            re.S,
        ),
        "pp-filter-panel com text-selected petróleo (filtros ativos exigem branco)",
    ),
]


def listar_arquivos_de_codigo(raiz: Path) -> Iterator[Path]:
    """Arquivos de código da árvore, pulando pastas de build e de dependências."""
    for caminho in raiz.rglob("*"):
        if not caminho.is_file():
            continue
        if PASTAS_IGNORADAS.intersection(caminho.parts):
            continue
        if caminho.suffix.lower() in EXTENSOES:
            yield caminho


def numero_da_linha(texto: str, posicao: int) -> int:
    """Linha (a partir de 1) em que a posição do texto cai."""
    return texto.count("\n", 0, posicao) + 1


def achados_do_arquivo(caminho: Path) -> list[dict]:
    try:
        texto = caminho.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return []
    achados = []
    for padrao in PADROES:
        for ocorrencia in padrao["rx"].finditer(texto):
            achados.append({
                "file": str(caminho),
                "line": numero_da_linha(texto, ocorrencia.start()),
                "id": padrao["id"],
                "msg": padrao["msg"],
                "snippet": ocorrencia.group(0)[:TAMANHO_DO_TRECHO].replace("\n", " "),
            })
    return achados


def auditar(raiz: Path) -> list[dict]:
    """Achados de toda a árvore, com o caminho de cada arquivo relativo à raiz."""
    achados = []
    for caminho in listar_arquivos_de_codigo(raiz):
        for achado in achados_do_arquivo(caminho):
            achados.append({**achado, "file": str(Path(achado["file"]).relative_to(raiz))})
    return achados


def montar_relatorio(raiz: Path, achados: list[dict]) -> dict:
    return {
        "root": str(raiz),
        "conflicts": len(achados),
        "files": sorted({achado["file"] for achado in achados}),
        "findings": achados,
    }


def imprimir_texto(relatorio: dict) -> None:
    achados = relatorio["findings"]
    print(f"Raiz: {relatorio['root']}")
    print(f"Conflitos: {relatorio['conflicts']} em {len(relatorio['files'])} arquivo(s)\n")
    for achado in achados[:LIMITE_DE_ACHADOS_NO_TEXTO]:
        print(f"{achado['file']}:{achado['line']}  [{achado['id']}] {achado['msg']}")
        print(f"    {achado['snippet']}")
    print()
    print("STATUS:", "OK" if not achados else "PENDENTE — há conflitos")


def main(argv: list[str] | None = None) -> int:
    interpretador = argparse.ArgumentParser()
    interpretador.add_argument("root", nargs="?", default=".")
    interpretador.add_argument("--format", choices=("text", "json"), default="text")
    argumentos = interpretador.parse_args(argv)

    raiz = Path(argumentos.root).resolve()
    achados = auditar(raiz)
    relatorio = montar_relatorio(raiz, achados)
    if argumentos.format == "json":
        json.dump(relatorio, sys.stdout, ensure_ascii=False, indent=2)
        print()
    else:
        imprimir_texto(relatorio)
    return 0 if not achados else 1


if __name__ == "__main__":
    raise SystemExit(main())
