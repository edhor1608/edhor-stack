#!/usr/bin/env python3
"""Clarity regression check for technical documentation (STE-inspired).

Usage: python3 ste-check.py <file.md|mdx> [more files...]

Flags mechanically checkable violations of the technical-english rules:
passive voice, future tense for normal behavior, overlong sentences,
substitution-table words, filler, weak link text, "click", and Latin
abbreviations. Deterministic candidate generator — a hit is a flag to
judge, not automatically a bug (a passive is fine when the actor is
genuinely unknown; "will" is fine for a genuinely later event).
"""

import re
import sys

# substitution table from SKILL.md — phrase -> preferred replacement
SUBSTITUTIONS = {
    r"in order to": "to",
    r"prior to": "before",
    r"carr(?:y|ies|ied|ying) out": "do / run",
    r"perform(?:ing|ed|s)?": "do / run",
    r"utili[sz]e[sd]?": "use",
    r"leverag(?:e[sd]?|ing)": "use",
    r"in the event that": "if",
    r"ensure[sd]? that": "make sure / confirm that",
    r"it is possible to": "you can",
    r"it should be noted": "(delete)",
    r"via": "through / with",
    r"once you have": "after you",
    r"click here": "link text naming the target",
}
# filler that never carries information in documentation
FILLER = ["please", "simply", "just", "easily", "seamlessly", "effortlessly",
          "obviously", "of course", "very", "quite", "basically"]
LATIN = [r"e\.g\.", r"i\.e\.", r"etc\.?"]

MAX_INSTRUCTION_WORDS = 20   # STE guideline: procedural sentence length
MAX_DESCRIPTION_WORDS = 25   # STE guideline: descriptive sentence length

# passive: be-verb + past participle (heuristic; -en irregulars included)
PASSIVE = re.compile(
    r"\b(?:is|are|was|were|be|been|being)\s+(?:\w+ly\s+)?"
    r"(\w+(?:ed|wn|ne|en))\b", re.I)
# past participles the heuristic would otherwise miss / false-positive a lot
PASSIVE_ALLOW = {"used", "needed", "based", "related", "intended",
                 "supported", "required", "recommended", "deprecated"}


def prose_of(path: str) -> str:
    with open(path, encoding="utf-8") as handle:
        txt = handle.read()
    if txt.startswith("---\n") and "\n---\n" in txt[4:]:
        txt = txt.split("\n---\n", 1)[1]
    txt = re.sub(r"```.*?```", "", txt, flags=re.S)
    txt = re.sub(r"`[^`]*`", "CODE", txt)
    txt = re.sub(r"!\[.*?\]\(.*?\)", "", txt)
    txt = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", txt)
    txt = re.sub(r"^#.*$", "", txt, flags=re.M)
    return txt


def sentences(text: str) -> list[str]:
    chunks = re.split(r"(?<=[.!?:])\s+|\n+", text)
    return [c.strip("-* \t") for c in chunks if len(c.split()) > 2]


def main() -> None:
    for path in sys.argv[1:]:
        txt = prose_of(path)
        words = len(txt.split())
        flags = []

        for pattern, repl in SUBSTITUTIONS.items():
            if (n := len(re.findall(rf"\b{pattern}\b", txt, flags=re.I))):
                flags.append(f'substitute "{pattern}" x{n} -> {repl}')
        for w in FILLER:
            if (n := len(re.findall(rf"\b{w}\b", txt, flags=re.I))):
                flags.append(f'filler "{w}" x{n} (delete or state behavior)')
        for pat in LATIN:
            if (n := len(re.findall(pat, txt))):
                flags.append(f'latin abbreviation "{pat}" x{n} '
                             f"(write out or name the items)")
        if (n := len(re.findall(r"\bclick\b", txt, flags=re.I))):
            flags.append(f'"click" x{n} (Google style: "select" unless the '
                         f"input method matters)")

        for sent in sentences(txt):
            n = len(sent.split())
            imperative = bool(re.match(
                r"(?:Run|Select|Open|Create|Delete|Set|Add|Remove|Verify|"
                r"Configure|Install|Start|Stop|Restart|Enable|Disable|Check|"
                r"Copy|Update|Use)\b", sent))
            limit = MAX_INSTRUCTION_WORDS if imperative else MAX_DESCRIPTION_WORDS
            if n > limit:
                flags.append(f"{n}w sentence (limit ~{limit}): "
                             f"{sent[:70]}...")
            for m in PASSIVE.finditer(sent):
                if m.group(1).lower() not in PASSIVE_ALLOW:
                    flags.append(f'passive "{m.group(0)}": {sent[:70]}...')
            if re.search(r"\bwill\b", sent, flags=re.I):
                flags.append(f'future tense "will" (present tense unless '
                             f"genuinely later): {sent[:70]}...")

        status = "OK" if not flags else f"{len(flags)} flag(s)"
        print(f"\n== {path}: {words}w — {status}")
        for f in flags:
            print(f"  - {f}")


if __name__ == "__main__":
    main()
