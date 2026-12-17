#!/usr/bin/env python3
"""Valida a integridade da documentação Markdown do repositório.

Verifica:
1. Colisões de nomes case-insensitive (ex.: README.md vs readme.md).
2. Links e imagens locais quebrados.
3. Links internos residuais do GitBook (broken://, /pages/, /spaces/, /files/, /kasula-docs/).
4. Tags proprietárias do GitBook fora de blocos de código.
"""

from __future__ import annotations

import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IGNORE_DIRS = {".git", "node_modules", ".venv", "__pycache__"}

FENCED_CODE_RE = re.compile(r"```.*?```", re.DOTALL)
INLINE_CODE_RE = re.compile(r"`[^`\n]+`")
MD_LINK_RE = re.compile(r"!?\[[^\]]*\]\(([^)]+)\)")
HTML_ATTR_RE = re.compile(r'\b(?:href|src)="([^"]+)"')
GITBOOK_TAG_RE = re.compile(
    r"\{%\s*(?:hint|stepper|step|tabs|tab|columns|column|code|content-ref|updates|update|embed)\b"
)
FORBIDDEN_PREFIXES = (
    "broken://",
    "/pages/",
    "/spaces/",
    "/files/",
    "/kasula-docs/",
)
EXTERNAL_PREFIXES = ("http://", "https://", "mailto:", "tel:", "#")


def iter_repo_files() -> list[Path]:
    found: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = sorted(d for d in dirnames if d not in IGNORE_DIRS)
        for name in sorted(filenames):
            found.append(Path(dirpath) / name)
    return found


def strip_code(text: str) -> str:
    text = FENCED_CODE_RE.sub("", text)
    text = INLINE_CODE_RE.sub("", text)
    return text


def check_case_collisions(files: list[Path]) -> list[str]:
    errors: list[str] = []
    seen: dict[str, Path] = {}
    for path in files:
        rel = path.relative_to(ROOT)
        key = rel.as_posix().lower()
        if key in seen:
            errors.append(
                f"Colisão de maiúsculas/minúsculas: '{seen[key].as_posix()}' e '{rel.as_posix()}'"
            )
        else:
            seen[key] = rel
    return errors


def check_markdown_file(path: Path) -> list[str]:
    errors: list[str] = []
    rel = path.relative_to(ROOT).as_posix()
    raw = path.read_text(encoding="utf-8")
    cleaned = strip_code(raw)

    if GITBOOK_TAG_RE.search(cleaned):
        errors.append(f"{rel}: contém tag proprietária do GitBook fora de bloco de código")

    targets: list[str] = []
    targets.extend(MD_LINK_RE.findall(cleaned))
    targets.extend(HTML_ATTR_RE.findall(cleaned))

    for target in targets:
        url = target.strip().strip("<>").split()[0]
        if not url:
            continue
        if any(url.startswith(prefix) for prefix in FORBIDDEN_PREFIXES):
            errors.append(f"{rel}: link residual/quebrado '{url}'")
            continue
        if url.startswith(EXTERNAL_PREFIXES):
            continue
        local_part = url.split("#", 1)[0].split("?", 1)[0]
        if not local_part:
            continue
        resolved = (path.parent / local_part).resolve()
        if not resolved.exists():
            errors.append(f"{rel}: destino local não encontrado '{url}'")

    return errors


def main() -> int:
    files = iter_repo_files()
    errors: list[str] = []
    errors.extend(check_case_collisions(files))

    md_files = [p for p in files if p.suffix.lower() == ".md"]
    for md in md_files:
        errors.extend(check_markdown_file(md))

    if errors:
        print(f"Falha na validação ({len(errors)} problema(s)):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(f"OK: {len(files)} arquivos verificados ({len(md_files)} Markdown), 0 problemas.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
