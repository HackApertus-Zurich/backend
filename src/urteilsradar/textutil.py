"""Text helpers: language guess, ruling structure, cited considerations and articles."""
from __future__ import annotations

import re

_STOP = {
    "de": {"der", "die", "und", "das", "nicht", "mit", "ist", "des", "dem", "zu", "vom", "wird", "dass"},
    "fr": {"le", "la", "les", "et", "des", "du", "est", "que", "pas", "une", "dans", "pour", "au"},
    "it": {"il", "che", "della", "di", "e", "del", "non", "per", "nel", "alla", "sono", "una", "gli"},
}


_CITE_LINE = re.compile(r"(?<!\n)[ \t]*\n[ \t]*((?:Art\.|art\.|Abs\.|al\.|BGE|ATF|SR|RS|E\.|consid\.)[^\n]{0,80}?)[ \t]*\n(?!\n)[ \t]*")


def tidy(text: str) -> str:
    """Re-join citations that HTML extraction put on their own line ("im Sinne von\\nArt. 4 ATSG\\nvorliegt")."""
    if not text:
        return text
    prev = None
    while prev != text:
        prev, text = text, _CITE_LINE.sub(r" \1 ", text)
    text = re.sub(r"\(\s+", "(", text)
    text = re.sub(r"\s+([),.;:])", r"\1", text)
    text = re.sub(r"(l'|d'|qu'|l’|d’) +", r"\1", text)
    return re.sub(r"[ \t]{2,}", " ", text)


def tidy_summary(text: str) -> str:
    """Summaries are paragraphs: no single line breaks inside a paragraph."""
    text = tidy(text or "")
    paras = [re.sub(r"\s*\n\s*", " ", p).strip() for p in re.split(r"\n\s*\n", text)]
    return "\n\n".join(p for p in paras if p)


def guess_lang(text: str) -> str:
    words = re.findall(r"[a-zàâçéèêëîïôûùüÿñæœäöß]+", (text or "")[:6000].lower())
    scores = {lang: sum(w in stop for w in words) for lang, stop in _STOP.items()}
    return max(scores, key=scores.get) if any(scores.values()) else "de"


# Headings that open the parts of a ruling in DE / FR / IT
_FACTS = r"(Sachverhalt|Faits|Fatti)\s*:?"
_REASONS = r"(Erw[äa]gungen|Erw[äa]gung|Consid[ée]rant en droit|Consid[ée]rants en droit|Considérant|Considerando in diritto|Diritto)\s*:?"
_RULING = r"(Demnach erkennt das Bundesgericht|Par ces motifs, le Tribunal f[ée]d[ée]ral prononce|Per questi motivi, il Tribunale federale pronuncia)"


def split_ruling(text: str) -> dict[str, str]:
    """Best-effort split into header / facts / reasons / ruling (dispositive)."""
    text = text or ""
    out = {"header": "", "facts": "", "reasons": "", "ruling": ""}
    m_f = re.search(_FACTS, text)
    m_r = re.search(_REASONS, text[m_f.end():] if m_f else text)
    m_d = re.search(_RULING, text)
    f0 = m_f.start() if m_f else None
    r0 = (m_f.end() + m_r.start()) if (m_f and m_r) else (m_r.start() if m_r else None)
    d0 = m_d.start() if m_d else None
    out["header"] = text[: f0 if f0 is not None else (r0 or 0)]
    if f0 is not None:
        out["facts"] = text[f0 : r0 if r0 else (d0 or len(text))]
    if r0 is not None:
        out["reasons"] = text[r0 : d0 if d0 else len(text)]
    if d0 is not None:
        out["ruling"] = text[d0:]
    if not any(out[k] for k in ("facts", "reasons", "ruling")):
        out["reasons"] = text
    return out


def consideration_numbers(text: str) -> set[str]:
    """Numbers of considerations present in a ruling (lines starting with 1., 2.1, 3.2.1 ...)."""
    nums = set(re.findall(r"(?m)^\s*(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+\S", text or ""))
    return {n.rstrip(".") for n in nums}


CITE_RE = re.compile(r"\b(?:E\.|Erw\.|consid\.|cons\.)\s*(\d{1,2}(?:\.\d{1,2}){0,3})")
ART_RE = re.compile(r"\bArt\.\s*(\d{1,3}[a-z]{0,6})(?:\s*(?:Abs\.|al\.|cpv\.)\s*\d+)?\s*([A-ZÄÖÜ][A-Za-zÄÖÜäöü]{1,7})", re.I)


BGE_RE = re.compile(r"\b(?:BGE|ATF|DTF)\s*(\d{2,3})\s*(IV|V|I{1,3})\s*(\d{1,4})")


def cited_bge(text: str) -> list[str]:
    return sorted(set(f"{a} {b} {c}" for a, b, c in BGE_RE.findall(text or "")))


def citation_keys(text: str) -> set[str]:
    """Normalised references in a text: articles (number + law, with LAA/OLAA/LPGA mapped to UVG/UVV/ATSG), considerations, BGE."""
    law = {"LAA": "UVG", "OLAA": "UVV", "LPGA": "ATSG", "LAI": "IVG", "RAI": "IVV", "CPC": "ZPO", "LTF": "BGG", "CC": "ZGB", "CO": "OR"}
    keys = {f"art {a} {law.get(l, l)}" for a, l in cited_articles(text)}
    keys |= {f"e {c}" for c in cited_considerations(text)}
    keys |= {f"bge {b}" for b in cited_bge(text)}
    return keys


def key_citations(text: str, quoted: list[str] | None = None, k_art: int = 6, k_bge: int = 4) -> dict:
    """The references the court leans on most: most frequent articles and BGE in the reasons, plus quoted considerations."""
    from collections import Counter
    reasons = split_ruling(text).get("reasons") or text or ""
    # substantive acts only; procedural BGG/LTF articles fill every ruling's first consideration
    acts = {"UVG", "UVV", "ATSG", "IVG", "IVV", "AHVG", "AHVV", "BVG", "KVG", "KVV", "MVG", "AVIG", "ZGB", "OR", "BV", "EMRK", "VWVG",
            "LAA", "OLAA", "LPGA", "LAI", "RAI", "LAVS", "LPP", "LAMAL", "LAM", "LACI", "CC", "CO", "CST", "CEDH", "PA"}
    arts = Counter((a.lower(), l.upper()) for a, l in ART_RE.findall(reasons) if l.upper() in acts)
    bges = Counter(f"{a} {b} {c}" for a, b, c in BGE_RE.findall(reasons))
    cons = set()
    for q in quoted or []:
        m = re.search(r"\d{1,2}(?:\.\d{1,2}){0,3}", q)
        if m and m.group(0) != "1":
            cons.add(m.group(0))
    return {"articles": [f"Art. {a} {l}" for (a, l), _ in arts.most_common(k_art)],
            "bge": [b for b, _ in bges.most_common(k_bge)],
            "considerations": sorted(cons, key=lambda x: [int(n) for n in x.split(".")])}


# a consideration of a cited precedent ("BGE 145 V 97 E. 8.5", "139 V 225 E. 5.2") is not one of this ruling's
_PRECEDENT_CITE = re.compile(r"(?:\b(?:BGE|ATF|DTF)\s*)?\b\d{2,3}\s*(?:IV|V|I{1,3})\s*\d{1,4}\s*(?:E\.|Erw\.|consid\.|cons\.)\s*\d{1,2}(?:\.\d{1,2}){0,3}")


def cited_considerations(summary: str) -> list[str]:
    own = _PRECEDENT_CITE.sub(" ", summary or "")
    return sorted(set(CITE_RE.findall(own)), key=lambda s: [int(x) for x in s.split(".")])


def cited_articles(summary: str) -> list[tuple[str, str]]:
    return sorted(set((a.lower(), law.upper()) for a, law in ART_RE.findall(summary or "")))


def truncate_middle(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    head = int(limit * 0.35)
    tail = limit - head
    return text[:head] + "\n\n[...]\n\n" + text[-tail:]
