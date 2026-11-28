"""Stage 4: German and French summaries in Suva's style.

Each language is written separately from the ruling (not translated), with its own style guide,
glossary and the most similar human-written Suva summaries as examples. Long rulings are first
condensed into key holdings per consideration. Every summary is verified (verify.py); on a failed
check the model gets one chance to correct it.
"""
from __future__ import annotations

import re

from . import llm, prompts, retrieval
from .config import settings
from .store import Store, get_store, now
from .textutil import key_citations, split_ruling, truncate_middle, tidy, tidy_summary
from .verify import check

LANG_NAME = {"de": "Deutsch", "fr": "français"}


def _notes(ruling: dict, store: Store) -> str:
    """Condense a long ruling into facts + key holdings with consideration numbers (map step)."""
    text = ruling.get("text") or ""
    limit = settings.llm_max_context_chars
    if len(text) <= limit:
        return text
    parts = split_ruling(text)
    reasons = parts["reasons"] or text
    chunk = max(8000, limit - 4000)
    pieces = [reasons[i : i + chunk] for i in range(0, len(reasons), chunk)]
    notes = []
    for p in pieces:
        out = llm.chat(
            [
                {"role": "system", "content": "Du bist Gerichtsschreiber. Extrahiere präzise und wörtlich nah."},
                {"role": "user", "content": "Liste die tragenden Rechtssätze und Feststellungen dieses Ausschnitts als Stichpunkte, "
                 "jeweils mit Erwägungsnummer (z.B. 'E. 4.2: ...'). Nur was im Text steht.\n\n<<<\n" + p + "\n>>>"},
            ],
            max_tokens=900,
            mock=lambda m: "\n".join("- " + s for s in re.split(r"(?<=\.)\s", p[:1500])[:6]),
        )
        notes.append(out)
    return (
        parts["header"][:1500] + "\n\nSACHVERHALT (gekürzt):\n" + truncate_middle(parts["facts"], 6000)
        + "\n\nKERNAUSSAGEN DER ERWÄGUNGEN:\n" + "\n".join(notes) + "\n\nDISPOSITIV:\n" + parts["ruling"][:1500]
    )


def _examples_block(ruling: dict, lang: str, store: Store, k: int = 3) -> str:
    idx = retrieval.index(store)
    query = (ruling.get("subject") or "") + " " + (ruling.get("text") or "")[:8000]
    exs = idx.top(query, k=k, exclude=ruling["case_id"], lang=lang)
    blocks = []
    for i, e in enumerate(exs, 1):
        blocks.append(f"### Beispiel {i} ({e['title']})\n{e[f'text_{lang}']}")
    return "\n\n".join(blocks)


def _system(lang: str, store: Store) -> str:
    style = prompts.load(f"style_{lang}.md", store)
    gl = prompts.glossary(store)
    gl_txt = "\n".join(f"- {de} = {fr}" for de, fr in gl)
    custom = store.kv_get(f"style_note_{lang}", "")
    if lang == "de":
        head = ("Du verfasst Zusammenfassungen von Bundesgerichtsurteilen für den Rechtsdienst der Suva, auf Deutsch. "
                "Halte dich genau an Stil, Aufbau und Tonalität der Beispiele.")
    else:
        head = ("Tu rédiges des résumés d'arrêts du Tribunal fédéral pour le service juridique de la Suva, en français. "
                "Respecte exactement le style, la structure et le ton des exemples.")
    return f"{head}\n\n{style}\n\nGlossar / glossaire DE = FR:\n{gl_txt}" + (f"\n\nZusätzliche Vorgaben / consignes supplémentaires:\n{custom}" if custom else "")


def _refs_block(ruling: dict, lang: str, store: Store) -> str:
    """Key references extracted from the ruling itself, so the model cites the legal basis instead of guessing (summary v4)."""
    tri = store.get("triage", ruling["case_id"]) or {}
    quoted = [str(q.get("consideration")).strip() for q in (tri.get("quotes") or []) if q.get("consideration")]
    kc = key_citations(ruling.get("text") or "", quoted)
    bge = [("BGE " if lang == "de" else "ATF ") + b for b in kc["bge"]]
    cons = [("E. " if lang == "de" else "consid. ") + c for c in kc["considerations"]]
    lines = []
    if kc["articles"]:
        lines.append(("Häufigste Gesetzesartikel in der Begründung: " if lang == "de" else "Articles de loi les plus cités dans les motifs : ") + ", ".join(kc["articles"]))
    if bge:
        lines.append(("Häufigste Leitentscheide: " if lang == "de" else "Arrêts de principe les plus cités : ") + ", ".join(bge))
    if cons:
        lines.append(("Tragende Erwägungen (laut Relevanzprüfung): " if lang == "de" else "Considérants décisifs (selon l'analyse de pertinence) : ") + ", ".join(cons))
    return "\n".join(lines)


def _draft_task(ruling: dict, lang: str, tier: str) -> str:
    length = {
        # Word targets follow the medians of Suva's own summaries (DE ~180, FR ~225 words).
        "high": "2 bis 4 Absätze, etwa 150 bis 280 Wörter" if lang == "de" else "2 à 4 paragraphes, environ 170 à 300 mots, pas plus",
        "moderate": "1 bis 2 Absätze, etwa 60 bis 150 Wörter" if lang == "de" else "1 à 2 paragraphes, environ 70 à 170 mots",
        "low": "1 bis 3 Sätze" if lang == "de" else "1 à 3 phrases",
    }.get(tier, "2 bis 4 Absätze")
    if lang == "de":
        task = (f"Verfasse die Zusammenfassung des folgenden Urteils {ruling['case_id']} auf Deutsch. Umfang: {length}. "
                "Nenne die massgebenden Gesetzesartikel (mit Erlass, z.B. Art. 6 Abs. 2 UVG), die tragenden Erwägungen als (E. x.y) "
                "und die zentralen BGE, auf die sich das Bundesgericht stützt, jeweils dort im Text, wo die Aussage steht, "
                "aber nur, wenn sie im Urteil vorkommen. Gib nur den Text der Zusammenfassung aus, ohne Titel.")
    else:
        task = (f"Rédige le résumé de l'arrêt {ruling['case_id']} ci-dessous en français. Longueur : {length}. "
                "Cite les articles de loi déterminants (avec l'acte, p. ex. art. 6 al. 2 LAA), les considérants décisifs (consid. x.y) et les ATF "
                "sur lesquels le Tribunal fédéral s'appuie, à l'endroit du texte où figure l'affirmation, seulement s'ils figurent dans l'arrêt. Rédige directement à partir de l'arrêt, "
                "pas une traduction. Ne commence pas par « Dans cette affaire » : entre directement par les faits, la question juridique "
                "ou la règle retenue. Donne uniquement le texte du résumé, sans titre.")
    return task


def _user(ruling: dict, lang: str, source: str, examples: str, tier: str, instruction: str = "", refs: str = "") -> str:
    task = _draft_task(ruling, lang, tier)
    extra = f"\n\nZusätzliche Anweisung / instruction : {instruction}" if instruction else ""
    if refs:
        extra = ("\n\nFundstellen aus dem Urteil (nenne die für das Ergebnis einschlägigen):\n" if lang == "de"
                 else "\n\nRéférences tirées de l'arrêt (cite celles qui fondent le résultat) :\n") + refs + extra
    return f"Beispiele von Suva-Juristen:\n\n{examples}\n\n---\n{task}{extra}\n\nURTEIL / ARRÊT:\n<<<\n{source}\n>>>"


def _clean(text: str) -> str:
    text = re.sub(r"^\s*(#+\s*)?(Zusammenfassung|Résumé)\s*:?\s*\n", "", text.strip(), flags=re.I)
    return tidy_summary(text.replace("ß", "ss")).strip()


def _summary_source(ruling: dict, store: Store) -> str:
    return truncate_middle(tidy(_notes(ruling, store)), settings.llm_max_context_chars)


def _summary_references(ruling: dict, lang: str, store: Store) -> str:
    return _refs_block(ruling, lang, store) if lang in REFS_LANGS else ""


def revision_context(ruling: dict, languages, store: Store) -> dict:
    tri = store.get("triage", ruling["case_id"]) or {}
    tier = tri.get("override_tier") or tri.get("tier") or "high"
    return {
        "case_id": ruling["case_id"],
        "relevance_tier": tier,
        "judgment": _summary_source(ruling, store),
        "language_guidance": {
            lang: {
                "style_and_glossary": _system(lang, store),
                "drafting_rules": _draft_task(ruling, lang, tier),
                "suva_examples": _examples_block(ruling, lang, store) if ruling["case_id"] else "",
                "citation_context": _summary_references(ruling, lang, store),
            }
            for lang in languages
        },
    }


def write(ruling: dict, lang: str, store: Store | None = None, tier: str = "high", instruction: str = "") -> tuple[str, dict]:
    store = store or get_store()
    source = _summary_source(ruling, store)
    msgs = [
        {"role": "system", "content": _system(lang, store)},
        {"role": "user", "content": _user(ruling, lang, source, _examples_block(ruling, lang, store), tier, instruction,
                                               _summary_references(ruling, lang, store))},
    ]
    mock = lambda m: (f"[Offline-Entwurf {lang.upper()}] " + " ".join(re.split(r"(?<=\.)\s", (ruling.get('text') or '')[:600])[:2]))
    text = _clean(llm.chat(msgs, temperature=0.2, max_tokens=1100, mock=mock))
    report = check(text, ruling.get("text") or "")
    if not report["ok"] and not settings.llm_mock:
        problems = []
        if report["missing_considerations"]:
            problems.append("Diese Erwägungen gibt es im Urteil nicht: " + ", ".join(report["missing_considerations"]))
        if report.get("missing_dates"):
            problems.append("Diese Daten stehen nicht im Urteil, prüfe sie am Sachverhalt: " + ", ".join(report["missing_dates"]) + ".")
        if report["outcome_conflict"]:
            problems.append(f"Das Ergebnis stimmt nicht mit dem Dispositiv überein ({', '.join(report['ruling_outcome'])}).")
        msgs += [{"role": "assistant", "content": text}, {"role": "user", "content": "Korrigiere: " + " ".join(problems) + " Gib nur den korrigierten Text aus."}]
        text = _clean(llm.chat(msgs, temperature=0.1, max_tokens=1100))
        report = check(text, ruling.get("text") or "")
    # Apertus tends to overshoot the length target, most of all in French; one shortening round.
    limit = MAX_WORDS.get(tier, {}).get(lang)
    if limit and report.get("words", 0) > limit * 1.15 and not settings.llm_mock:
        ask = (f"Kürze den Text auf höchstens {limit} Wörter. Behalte Ergebnis, tragende Begründung und zitierte Erwägungen/BGE; "
               "streiche Details zum Sachverhalt, Beträge und Wiederholungen. Gib nur den gekürzten Text aus.") if lang == "de" else (
               f"Raccourcis le texte à {limit} mots au maximum. Garde l'issue, la motivation décisive et les considérants/ATF cités ; "
               "supprime les détails de fait, les montants et les répétitions. Donne uniquement le texte raccourci.")
        short = _clean(llm.chat(msgs + [{"role": "assistant", "content": text}, {"role": "user", "content": ask}], temperature=0.1, max_tokens=900))
        short_report = check(short, ruling.get("text") or "")
        if short.strip() and (short_report["ok"] or not report["ok"]):
            text, report = short, short_report
    return text, report


# Summary v4: the reference list raised German citation recall (0.40 -> 0.57) and the judge's citation score (4.0 -> 4.6),
# but in French it cost facts and style (4.38 -> 3.62, 3.5 -> 3.0) on the same 8 rulings, so French keeps the v3 prompt.
REFS_LANGS = {"de"}

MAX_WORDS = {"high": {"de": 280, "fr": 300}, "moderate": {"de": 150, "fr": 170}, "low": {"de": 60, "fr": 70}}


def summarise(case_id: str, store: Store | None = None, langs=("de", "fr"), instruction: str = "") -> dict:
    store = store or get_store()
    ruling = store.get("rulings", case_id)
    if not ruling or not ruling.get("text"):
        raise ValueError(f"No text stored for {case_id}")
    tri = store.get("triage", case_id) or {}
    tier = tri.get("override_tier") or tri.get("tier") or "high"
    prev = store.get("summaries", case_id) or {}
    row = {"case_id": case_id, "model": settings.llm_name, "updated_at": now(), "status": "draft"}
    checks = dict(prev.get("checks") or {})
    for lang in langs:
        text, report = write(ruling, lang, store, tier, instruction)
        row[f"summary_{lang}"] = text
        checks[lang] = report
    row["checks"] = checks
    row["cited"] = sorted({c for r in checks.values() for c in r.get("cited_considerations", [])})
    row["verified"] = int(all(r.get("ok") for r in checks.values()))
    store.upsert("summaries", row, activity="summary_generated")
    return store.get("summaries", case_id)


def run(case_ids: list[str], store: Store | None = None, log=print) -> list[dict]:
    store = store or get_store()
    import os
    from concurrent.futures import ThreadPoolExecutor

    def one(cid):
        try:
            return cid, summarise(cid, store), None
        except Exception as e:  # one failure must not stop the batch
            return cid, None, e

    out = []
    workers = max(1, int(os.environ.get("SUMMARY_WORKERS", "6")))
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for i, (cid, row, err) in enumerate(pool.map(one, case_ids), 1):
            if err is not None:
                if type(err).__name__ == "LLMConfigError":
                    raise err  # wrong key/model/URL: stop the batch instead of failing every ruling
                log(f"  [{i}/{len(case_ids)}] {cid}: ERROR {err}")
                continue
            out.append(row)
            log(f"  [{i}/{len(case_ids)}] {cid}: done")
    return out
