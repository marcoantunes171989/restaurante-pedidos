#!/usr/bin/env python3
"""Compare structural inventories with explicit environmental normalizations."""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys
from collections import defaultdict
from pathlib import Path


ENV_EXCLUSION_RULES = [
    {
        "id": "realtime_messages_date_partitions",
        "reason": "Realtime message partitions rotate by calendar day; names differ by dump vs live date.",
        "match": re.compile(r"^((COLUMN|CONSTRAINT|INDEX|RLS|TABLE)\|realtime\.messages_\d{4}_\d{2}_\d{2})"),
    },
    {
        "id": "supabase_vault_extension_objects",
        "reason": "supabase_vault / vault.* are platform extension objects not part of app migration contract 001-161.",
        "match": re.compile(r"^((COLUMN|CONSTRAINT|INDEX|RLS|TABLE|VIEW|FUNCTION)\|vault\.|EXTENSION\|supabase_vault)"),
    },
    {
        "id": "auth_admin_platform_policy",
        "reason": "Policy auth_admin_read for supabase_auth_admin is platform/auth wiring; role may be absent on bare clone.",
        "match": re.compile(r"^POLICY\|public\.tab_usuarios\.auth_admin_read\|"),
    },
]


def load(path: Path) -> dict[str, list[str]]:
    cats: dict[str, list[str]] = defaultdict(list)
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = line.strip()
        if not line or "|" not in line:
            continue
        if line.startswith("(") or line.startswith("SET") or line.startswith("BEGIN") or line.startswith("COMMIT"):
            continue
        cat = line.split("|", 1)[0]
        if cat.startswith("META_"):
            cats["META"].append(line)
            continue
        if cat in {
            "SCHEMA",
            "EXTENSION",
            "TABLE",
            "COLUMN",
            "CONSTRAINT",
            "INDEX",
            "SEQUENCE",
            "VIEW",
            "FUNCTION",
            "TRIGGER",
            "POLICY",
            "RLS",
        }:
            payload = line
            if cat == "TABLE":
                payload = re.sub(r"\|owner=.*$", "", line)
            if cat == "FUNCTION":
                payload = re.sub(r"\|owner=[^|]*", "|owner=*", line)
                payload = re.sub(r"\|acl=.*$", "|acl=*", payload)
            cats[cat].append(payload)
    for k in cats:
        cats[k] = sorted(set(cats[k]))
    return cats


def is_environmental(line: str) -> str | None:
    for rule in ENV_EXCLUSION_RULES:
        if rule["match"].search(line):
            return rule["id"]
    return None


def canon(cats: dict[str, list[str]]) -> str:
    parts: list[str] = []
    for cat in sorted(k for k in cats if k != "META"):
        parts.append(cat)
        parts.extend(cats[cat])
    return hashlib.sha256("\n".join(parts).encode()).hexdigest()


def main() -> int:
    ev = Path(os.environ.get("EV_DIR") or sys.argv[1])
    dev = load(ev / "inventory_dev.txt")
    clone = load(ev / "inventory_clone.txt")

    report = {
        "categories": {},
        "exclusions": [
            {
                "id": r["id"],
                "reason": r["reason"],
            }
            for r in ENV_EXCLUSION_RULES
        ]
        + [
            {"id": "table_owner", "reason": "pg_restore --no-owner"},
            {"id": "function_owner_acl", "reason": "normalized owner/acl for clone restore"},
            {"id": "meta", "reason": "environmental metadata"},
        ],
        "excluded_counts": defaultdict(int),
        "equivalent_raw": True,
        "equivalent_normalized": True,
    }

    for cat in sorted(set(dev) | set(clone)):
        if cat == "META":
            report["categories"][cat] = {
                "status": "ENVIRONMENTAL",
                "dev": len(dev.get(cat, [])),
                "clone": len(clone.get(cat, [])),
            }
            continue
        a, b = set(dev.get(cat, [])), set(clone.get(cat, []))
        only_dev, only_clone = sorted(a - b), sorted(b - a)
        raw_status = "PASS" if not only_dev and not only_clone else "DIFF"
        if raw_status == "DIFF":
            report["equivalent_raw"] = False

        nd, nc = [], []
        for x in only_dev:
            rid = is_environmental(x)
            if rid:
                report["excluded_counts"][rid] += 1
            else:
                nd.append(x)
        for x in only_clone:
            rid = is_environmental(x)
            if rid:
                report["excluded_counts"][rid] += 1
            else:
                nc.append(x)
        norm_status = "PASS" if not nd and not nc else "DIFF"
        if norm_status == "DIFF":
            report["equivalent_normalized"] = False

        report["categories"][cat] = {
            "dev": len(a),
            "clone": len(b),
            "only_dev_count_raw": len(only_dev),
            "only_clone_count_raw": len(only_clone),
            "only_dev_count_normalized": len(nd),
            "only_clone_count_normalized": len(nc),
            "only_dev_sample_normalized": nd[:30],
            "only_clone_sample_normalized": nc[:30],
            "only_dev_sample_raw": only_dev[:15],
            "only_clone_sample_raw": only_clone[:15],
            "status_raw": raw_status,
            "status_normalized": norm_status,
            "hash_dev": hashlib.sha256("\n".join(sorted(a)).encode()).hexdigest(),
            "hash_clone": hashlib.sha256("\n".join(sorted(b)).encode()).hexdigest(),
        }

    # Normalized sets for canonical hash
    def normalized_cats(src: dict[str, list[str]]) -> dict[str, list[str]]:
        out: dict[str, list[str]] = {}
        for cat, rows in src.items():
            if cat == "META":
                continue
            kept: list[str] = []
            for row in rows:
                if re.search(r"realtime\.messages_\d{4}_\d{2}_\d{2}", row):
                    kept.append(re.sub(r"messages_\d{4}_\d{2}_\d{2}", "messages_DATE", row))
                    continue
                if is_environmental(row):
                    continue
                kept.append(row)
            out[cat] = sorted(set(kept))
        return out

    ndev = normalized_cats(dev)
    nclone = normalized_cats(clone)
    report["hash_dev_canonical_normalized"] = canon(ndev)
    report["hash_clone_canonical_normalized"] = canon(nclone)
    report["hash_dev_canonical_raw"] = canon({k: v for k, v in dev.items() if k != "META"})
    report["hash_clone_canonical_raw"] = canon({k: v for k, v in clone.items() if k != "META"})
    report["excluded_counts"] = dict(report["excluded_counts"])
    report["STRUCTURAL_EQUIVALENCE_RAW"] = "PASS" if report["equivalent_raw"] else "FAIL"
    report["STRUCTURAL_EQUIVALENCE"] = "PASS" if report["equivalent_normalized"] else "FAIL"
    report["STRUCTURAL_COMPARISON_METHOD"] = "canonical_inventory_normalized_environmental_exclusions"

    (ev / "structural_compare.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"STRUCTURAL_EQUIVALENCE_RAW={report['STRUCTURAL_EQUIVALENCE_RAW']}")
    print(f"STRUCTURAL_EQUIVALENCE={report['STRUCTURAL_EQUIVALENCE']}")
    print(f"HASH_DEV_NORM={report['hash_dev_canonical_normalized']}")
    print(f"HASH_CLONE_NORM={report['hash_clone_canonical_normalized']}")
    for cat, info in report["categories"].items():
        if cat == "META":
            print(f"{cat}: ENVIRONMENTAL")
            continue
        print(
            f"{cat}: raw={info['status_raw']} norm={info['status_normalized']} "
            f"dev={info['dev']} clone={info['clone']} "
            f"nd={info['only_dev_count_normalized']} nc={info['only_clone_count_normalized']}"
        )
    return 0 if report["equivalent_normalized"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
