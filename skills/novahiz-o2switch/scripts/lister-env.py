#!/usr/bin/env python3
"""Lister les noms de variables d'environnement utilisees par un projet.

Contrat honnete : lecture seule. Le script ne lit que les noms references dans
le code source ; il n'ouvre jamais de fichier de secrets et n'affiche aucune
valeur. Sortie : liste triee, texte ou JSON.

usage: lister-env.py [RACINE] [--format text|json] [--help]

racine      dossier du projet a analyser (defaut: .)
--format    text (defaut) ou json
--help      afficher cette aide

dossiers ignores : node_modules, .next, .git, dist, build, coverage, vendor.
extensions lues : .js, .jsx, .ts, .tsx, .mjs, .cjs, .mts, .cts, .env.example.

codes de sortie : 0 succes, 2 racine introuvable.
"""
import argparse
import json
import os
import re
import sys

PATTERNS = [
    re.compile(r"process\.env\.([A-Z][A-Z0-9_]*)"),
    re.compile(r"process\.env\[[\"']([A-Z][A-Z0-9_]*)[\"']\]"),
    re.compile(r"^([A-Z][A-Z0-9_]*)=.*$", re.MULTILINE),
]
SKIP_DIRS = {"node_modules", ".next", ".git", "dist", "build", "coverage", "vendor"}
EXTS = {".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".mts", ".cts"}


def collect(root):
    names = set()
    for current, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS and not d.startswith(".")]
        for name in files:
            path = os.path.join(current, name)
            if name.endswith(".env.example") or os.path.splitext(name)[1] in EXTS:
                try:
                    with open(path, "r", encoding="utf-8", errors="replace") as handle:
                        text = handle.read()
                except OSError:
                    continue
                for pattern in PATTERNS:
                    names.update(pattern.findall(text))
    return sorted(names)


def main(argv):
    parser = argparse.ArgumentParser(
        description="Lister les noms de variables d'environnement d'un projet."
    )
    parser.add_argument("racine", nargs="?", default=".", help="dossier du projet")
    parser.add_argument("--format", choices=["text", "json"], default="text",
                        help="format de sortie")
    args = parser.parse_args(argv)
    if not os.path.isdir(args.racine):
        print(f"Racine introuvable: {args.racine}", file=sys.stderr)
        return 2
    names = collect(args.racine)
    if args.format == "json":
        print(json.dumps({"root": args.racine, "count": len(names), "names": names},
                         ensure_ascii=False, indent=2))
    else:
        print(f"Variables trouvees: {len(names)}")
        for name in names:
            print(f"  {name}")
        print("Valeurs non lues : a saisir dans cPanel depuis le coffre chiffré.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
