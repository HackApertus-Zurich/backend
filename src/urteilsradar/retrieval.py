"""Find the human summaries most similar to a ruling (style examples) with BM25. Fully local."""
from __future__ import annotations

import re
from functools import lru_cache

from rank_bm25 import BM25Okapi

from .store import Store, get_store

_TOKEN = re.compile(r"[a-zàâçéèêëîïôûùüÿäöß]{3,}")
_STOP = set("""der die das und oder nicht mit von für auf aus bei dem den des ein eine einer eines ist sind war wurde werden
hat haben als auch nach über unter zur zum sich dass sie ihr ihre wie wenn kann können
les des une dans pour par sur avec que qui pas est sont été être aux ces cette son ses leur plus
art abs erw consid bundesgericht tribunal fédéral arrêt urteil""".split())


def tokens(text: str) -> list[str]:
    return [t for t in _TOKEN.findall((text or "").lower()) if t not in _STOP]


class ExampleIndex:
    def __init__(self, examples: list[dict]):
        self.examples = examples
        docs = [tokens(e.get("text_de", "") + " " + e.get("text_fr", "")) for e in examples]
        self.bm25 = BM25Okapi(docs) if docs else None

    def top(self, query: str, k: int = 3, exclude: str | None = None, lang: str | None = None) -> list[dict]:
        if not self.bm25:
            return []
        scores = self.bm25.get_scores(tokens(query))
        ranked = sorted(range(len(self.examples)), key=lambda i: -scores[i])
        out = []
        for i in ranked:
            ex = self.examples[i]
            if exclude and ex["case_id"] == exclude:
                continue
            if lang and not ex.get(f"text_{lang}"):
                continue
            out.append({**ex, "similarity": float(scores[i])})
            if len(out) >= k:
                break
        return out

    def max_similarity(self, query: str, exclude: str | None = None) -> float:
        hits = self.top(query, 1, exclude=exclude)
        return hits[0]["similarity"] if hits else 0.0


_cache: dict[int, ExampleIndex] = {}


def index(store: Store | None = None) -> ExampleIndex:
    store = store or get_store()
    exs = store.all("examples")
    key = hash(tuple((e["case_id"], len(e.get("text_de") or ""), len(e.get("text_fr") or "")) for e in exs))
    if key not in _cache:
        _cache.clear()
        _cache[key] = ExampleIndex(exs)
    return _cache[key]
