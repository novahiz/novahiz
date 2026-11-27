#!/usr/bin/env python3
"""Scan de secrets dans le code courant d'un dépôt.

Contrat honnête : scanne les fichiers source du répertoire courant avec des
motifs de secrets et de patterns dangereux. Ne scanne PAS l'historique git
(voir audit_git_history.py), ne contacte aucun fournisseur, ne corrige rien.
Les faux positifs connus (nom de variable dans un message d'erreur, JSON-LD
échappé) sont signalés comme tels, pas comptés comme findings.

Sortie : lignes « CATEGORIE chemin:ligne extrait », puis résumé.
Codes de sortie : 0 = aucun finding, 1 = findings à examiner, 2 = erreur.
"""
import argparse
import os
import re
import sys

USAGE = """usage: audit_secrets.py [RACINE] [--help]

Scanne les secrets et patterns dangereux dans les fichiers source.

arguments:
  RACINE   répertoire à scanner (défaut : .)

vérifie:
  - secrets en dur (clés API, tokens, mots de passe littéraux)
  - patterns JWT / HS256 cassette
  - journalisation de données sensibles
  - hachages faibles (md5, sha1), eval/new Function, innerHTML

ne fait pas:
  - scan de l'historique git (utiliser audit_git_history.py)
  - vérification en ligne des clés trouvées
  - correction automatique

codes de sortie:
  0  aucun finding
  1  findings à examiner
  2  erreur d'utilisation
"""

PATTERNS = {
    "HARDCODED_SECRET": [
        re.compile(r"""(?:api[_-]?key|secret|password|token|private[_-]?key)["']?\s*[:=]\s*['"][A-Za-z0-9_+\-/]{16,}['"]""", re.I),
        re.compile(r"\bsk-[A-Za-z0-9]{16,}\b"),
        re.compile(r"\bghp_[A-Za-z0-9]{20,}\b"),
        re.compile(r"\bre_[A-Za-z0-9]{16,}\b"),
        re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
        re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    ],
    "JWT_SYMMETRIC": [re.compile(r"\bHS256\b")],
    "SENSITIVE_LOG": [
        re.compile(r"console\.(?:log|info|warn|error)\([^)]*(?:email|token|password|secret|cookie|authoriz|bearer)", re.I),
    ],
    "WEAK_HASH": [re.compile(r"(?:md5|sha1|createHash\(['\"]sha1)", re.I)],
    "CODE_INJECTION": [re.compile(r"(?:eval\(|new Function\()")],
    "UNESCAPED_HTML": [re.compile(r"dangerouslySetInnerHTML")],
}

EXTS = {".ts", ".tsx", ".js", ".jsx", ".json", ".toml", ".py", ".go", ".rs", ".java", ".php"}
SKIP_DIRS = {"node_modules", ".next", ".git", "dist", "build", "coverage"}
# Faux positifs connus : nom de variable manquant, script JSON-LD échappé
FALSE_POSITIVE = [
    re.compile(r"console\.error\([^)]*(?:absente|manquant|manquante|absent)"),
    re.compile(r"JSON\.stringify\("),
]

def scan(root):
    findings = []
    files = 0
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for fn in filenames:
            if os.path.splitext(fn)[1] not in EXTS:
                continue
            fp = os.path.join(dirpath, fn)
            try:
                with open(fp, "r", encoding="utf-8", errors="ignore") as f:
                    text = f.read()
            except OSError:
                continue
            files += 1
            for cat, pats in PATTERNS.items():
                for pat in pats:
                    for m in pat.finditer(text):
                        line = text.count("\n", 0, m.start()) + 1
                        snippet = m.group(0).replace("\n", " ")[:100]
                        fp_false = any(fp_re.search(text[max(0, m.start()-80):m.end()+40]) for fp_re in FALSE_POSITIVE)
                        findings.append((cat, os.path.relpath(fp, root), line, snippet, fp_false))
    return files, findings

def main():
    ap = argparse.ArgumentParser(description=USAGE, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("root", nargs="?", default=".", help="répertoire à scanner")
    args = ap.parse_args()
    if not os.path.isdir(args.root):
        print("ERREURe: répertoire introuvable : " + args.root, file=sys.stderr)
        return 2
    files, findings = scan(args.root)
    print("FILES_SCANNED=" + str(files))
    real = [f for f in findings if not f[4]]
    fp = [f for f in findings if f[4]]
    for cat, rel, line, snip, _ in real:
        print("{} {}:{} {}".format(cat, rel, line, snip))
    print("FINDINGS=" + str(len(real)))
    print("FALSE_POSITIVES=" + str(len(fp)))
    for cat, rel, line, snip, _ in fp:
        print("  FP {} {}:{} {}".format(cat, rel, line, snip[:60]))
    return 1 if real else 0

if __name__ == "__main__":
    sys.exit(main())
