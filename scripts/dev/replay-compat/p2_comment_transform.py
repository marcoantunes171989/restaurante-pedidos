#!/usr/bin/env python3
"""P2 comment-only transform for replay-compat (157→158).

Fails closed unless the exact authorized comment phrase appears once,
exclusively in a dash-comment line, and executable body is unchanged.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

OLD_PHRASE = "Não exige ACTIVE_RELEASE_STATUSES."
NEW_PHRASE = "Não exige a constante de estados de release."
TOKEN = "ACTIVE_RELEASE_STATUSES"
FUNCTION_NAME = "app_maintenance_orchestration_smoke"


def strip_sql_comments(src: str) -> str:
    out: list[str] = []
    i = 0
    n = len(src)
    in_squote = False
    while i < n:
        ch = src[i]
        if in_squote:
            out.append(ch)
            if ch == "'" and i + 1 < n and src[i + 1] == "'":
                out.append(src[i + 1])
                i += 2
                continue
            if ch == "'":
                in_squote = False
            i += 1
            continue
        if ch == "'":
            in_squote = True
            out.append(ch)
            i += 1
            continue
        if ch == "-" and i + 1 < n and src[i + 1] == "-":
            while i < n and src[i] != "\n":
                i += 1
            continue
        if ch == "/" and i + 1 < n and src[i + 1] == "*":
            i += 2
            while i + 1 < n and not (src[i] == "*" and src[i + 1] == "/"):
                i += 1
            i = min(n, i + 2)
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def extract_body(defn: str) -> str:
    m = re.search(r"AS\s+\$(function)\$\s*(.*?)\s*\$\1\$", defn, flags=re.S | re.I)
    if not m:
        m = re.search(r"AS\s+\$\$\s*(.*?)\s*\$\$", defn, flags=re.S | re.I)
    if not m:
        raise ValueError("NOGO_NO_BODY")
    return m.group(m.lastindex)


def validate_preconditions(defdef: str, prosrc: str) -> dict:
    errors: list[str] = []
    if FUNCTION_NAME not in defdef and FUNCTION_NAME not in prosrc:
        errors.append("FUNCTION_NAME_MISSING")
    token_count = prosrc.count(TOKEN)
    if token_count != 1:
        errors.append(f"TOKEN_COUNT={token_count}")
    phrase_count = prosrc.count(OLD_PHRASE)
    if phrase_count != 1:
        errors.append(f"OLD_PHRASE_COUNT={phrase_count}")
    for line in prosrc.splitlines():
        if TOKEN in line:
            idx = line.find(TOKEN)
            dash = line.find("--")
            if not (dash >= 0 and idx > dash):
                errors.append(f"TOKEN_NOT_EXCLUSIVELY_COMMENT:{line!r}")
    if defdef.count(OLD_PHRASE) != 1:
        errors.append(f"DEFDEF_OLD_PHRASE={defdef.count(OLD_PHRASE)}")
    if defdef.count(TOKEN) != 1:
        errors.append(f"DEFDEF_TOKEN={defdef.count(TOKEN)}")
    exec_has = TOKEN in strip_sql_comments(prosrc)
    if exec_has:
        errors.append("EXECUTABLE_HAS_TOKEN")
    return {
        "ok": len(errors) == 0,
        "errors": errors,
        "token_count": token_count,
        "phrase_count": phrase_count,
        "executable_has_token": exec_has,
    }


def transform(defdef: str, prosrc: str | None = None) -> dict:
    src = prosrc if prosrc is not None else extract_body(defdef)
    pre = validate_preconditions(defdef, src)
    if not pre["ok"]:
        return {"ok": False, "stage": "preconditions", **pre}

    new_def = defdef.replace(OLD_PHRASE, NEW_PHRASE, 1)
    if TOKEN in new_def:
        return {"ok": False, "stage": "transform", "errors": ["TOKEN_REMAINS_IN_NEW_DEF"]}
    if new_def.count(NEW_PHRASE) != 1:
        return {"ok": False, "stage": "transform", "errors": ["NEW_PHRASE_COUNT"]}

    old_lines = defdef.splitlines()
    new_lines = new_def.splitlines()
    if len(old_lines) != len(new_lines):
        return {"ok": False, "stage": "diff", "errors": ["LINE_COUNT_CHANGED"]}
    changed = [(i, a, b) for i, (a, b) in enumerate(zip(old_lines, new_lines), 1) if a != b]
    if len(changed) != 1:
        return {"ok": False, "stage": "diff", "errors": [f"CHANGED_LINES={len(changed)}"], "changed": changed}
    li, a, b = changed[0]
    if not a.lstrip().startswith("--") or not b.lstrip().startswith("--"):
        return {"ok": False, "stage": "diff", "errors": ["CHANGED_LINE_NOT_COMMENT"]}

    old_body = extract_body(defdef)
    new_body = extract_body(new_def)
    old_exec = strip_sql_comments(old_body)
    new_exec = strip_sql_comments(new_body)
    if old_exec != new_exec:
        return {"ok": False, "stage": "executable", "errors": ["EXECUTABLE_BODY_DIFFERS"]}

    old_hash = hashlib.sha256(old_exec.encode()).hexdigest()
    new_hash = hashlib.sha256(new_exec.encode()).hexdigest()
    return {
        "ok": True,
        "changed_line": li,
        "before": a,
        "after": b,
        "executable_sha256_before": old_hash,
        "executable_sha256_after": new_hash,
        "new_definition": new_def.rstrip() + ";\n",
        "sql_with_tx": (
            "-- P2 comment-only reconciliation (replay-compat v1)\n"
            "BEGIN;\n"
            + new_def.rstrip()
            + ";\nCOMMIT;\n"
        ),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--functiondef", required=True, type=Path)
    ap.add_argument("--prosrc", type=Path)
    ap.add_argument("--out-sql", type=Path)
    ap.add_argument("--out-json", type=Path)
    ap.add_argument("--validate-only", action="store_true")
    args = ap.parse_args()

    defdef = args.functiondef.read_text(encoding="utf-8")
    prosrc = args.prosrc.read_text(encoding="utf-8") if args.prosrc else None
    if args.validate_only:
        body = prosrc if prosrc is not None else extract_body(defdef)
        result = validate_preconditions(defdef, body)
        if args.out_json:
            args.out_json.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print("P2_PRECONDITIONS=" + ("PASS" if result["ok"] else "FAIL"))
        return 0 if result["ok"] else 2

    result = transform(defdef, prosrc)
    if args.out_json:
        serializable = {k: v for k, v in result.items() if k not in ("new_definition", "sql_with_tx")}
        args.out_json.write_text(json.dumps(serializable, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    if not result.get("ok"):
        print("P2_TRANSFORM=FAIL", file=sys.stderr)
        print(json.dumps(result, ensure_ascii=False), file=sys.stderr)
        return 2
    if args.out_sql:
        args.out_sql.write_text(result["sql_with_tx"], encoding="utf-8")
    print("P2_TRANSFORM=PASS")
    print(f"EXECUTABLE_SHA256={result['executable_sha256_before']}")
    print(f"CHANGED_LINE={result['changed_line']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
