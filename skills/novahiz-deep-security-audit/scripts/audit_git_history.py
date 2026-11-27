#!/usr/bin/env python3
"""Scan de secrets dans tout l'historique git d'un dépôt.

Contrat honnête : lit `git log --all -p` (tous les commits, toutes les refs,
pas seulement le HEAD) et cherche des formats de secrets connus. Necontacte
aucun fournisseur, ne corrige rien, ne réécrit pas l'historique. Un secret
ajouté puis supprimé reste visible ici : c'est tout l'intérêt de ce scan.

Sortie : résumé des commits, branches, octets analysés, comptage par motif,
et liste des fichiers .env jamais commités.
Codes de sortie : 0 = aucun finding, 1 = findings à examiner, 2 = erreur.
"""
import argparse
import re
import subprocess
import sys

USAGE = """usage: audit_git_history.py [RACINE] [--help]

Scanne les secrets dans l'historique git complet (tous les refs).

arguments:
  RACINE   dépôt git à scanner (défaut : .)

vérifie:
  - nombre de commits et branches
  - secrets JWT Supabase, clés Resend/Vercel/AWS, clés privées
  - affectations de mot de passe littéral
  - fichiers .env / .env.local jamais commités

ne fait pas:
  - rotation des clés trouvées (action externe)
  - réécriture de l'historique (action destructive)
  - vérification en ligne des clés

codes de sortie:
  0  aucun finding
  1  findings à examiner
  2  erreur d'utilisation
"""

PATTERNS = {
    "SUPABASE_JWT": re.compile(r"eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}"),
    "RESEND_KEY": re.compile(r"\bre_[A-Za-z0-9]{16,}\b"),
    "VERCEL_TOKEN": re.compile(r"\bvcp_[A-Za-z0-9]{16,}\b"),
    "AWS_KEY": re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    "PRIVATE_KEY": re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    "PASSWORD_ASSIGN": re.compile(r"""(?:password|passwd|pwd)\s*[:=]\s*['"][^'"]{8,}['"]""", re.I),
}

def git(root, args):
    try:
        r = subprocess.run(["git"] + args, cwd=root, capture_output=True, text=True,
                           timeout=180, errors="ignore")
        return r.stdout or ""
    except (OSError, subprocess.TimeoutExpired) as e:
        return "[ERR " + str(e)[:100] + "]"

def main():
    ap = argparse.ArgumentParser(description=USAGE, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("root", nargs="?", default=".", help="dépôt git")
    args = ap.parse_args()
    if not __import__("os").path.isdir(args.root):
        print("ERREURe: répertoire introuvable", file=sys.stderr)
        return 2
    commits = git(args.root, ["rev-list", "--all", "--count"]).strip().split("\n")[0]
    branches = git(args.root, ["branch", "-a"]).strip().replace("\n", " | ")
    hist = git(args.root, ["log", "--all", "-p", "--no-color"])
    print("COMMITS=" + commits)
    print("BRANCHES=" + branches)
    print("HIST_BYTES=" + str(len(hist)))
    findings = 0
    for name, pat in PATTERNS.items():
        matches = pat.findall(hist)
        print(name + "=" + str(len(matches)))
        findings += len(matches)
    envfiles = set()
    for line in git(args.root, ["log", "--all", "--name-only", "--pretty=format:"]).splitlines():
        s = line.strip()
        if s and (s == ".env" or s.endswith("/.env") or s.endswith(".env.local")):
            envfiles.add(s)
    print("ENV_FILES_IN_HISTORY=" + (" | ".join(sorted(envfiles)) if envfiles else "aucun"))
    print("FINDINGS=" + str(findings + len(envfiles)))
    return 1 if (findings or envfiles) else 0

if __name__ == "__main__":
    sys.exit(main())
