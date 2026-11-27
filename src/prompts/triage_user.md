Beurteile das folgende Urteil.

Metadaten: {meta}

Urteilstext (gekürzt):
<<<
{text}
>>>

Antworte NUR mit einem JSON-Objekt in diesem Format:
{{
  "topic_fit": <0-100: wie direkt betrifft das Urteil die Arbeit der Suva (UVG-Leistungen, Kausalität, Invaliditätsbemessung, Beweiswert, Einsprache-/ATSG-Verfahren, Suva als Partei)?>,
  "guidance": <0-100: Leitwirkung für künftige Fälle. 80-100 = neue oder präzisierte Rechtsfrage, Praxisänderung, Grundsatz mit Breitenwirkung, BGE-Kandidat, klare Vorgaben an Versicherer; 40-79 = lehrreiche Anwendung bekannter Grundsätze auf typische Konstellation; 0-39 = reine Würdigung von Tatsachen oder Routineanwendung gefestigter Praxis ohne neuen Gehalt>,
  "score": <0-100, Gesamtrelevanz für die Suva; ein Urteil mit hohem topic_fit, aber geringer guidance, erhält höchstens 65>,
  "tier": "high" | "moderate" | "low",
  "topics": [<2-5 kurze Stichworte auf Deutsch, z.B. "Integritätsentschädigung", "Beweiswert Gutachten">],
  "reason_de": "<2 Sätze: warum relevant oder nicht, mit Bezug auf die entscheidende Rechtsfrage>",
  "reason_fr": "<la même justification en français, 2 phrases>",
  "quotes": [{{"passage": "<wörtliches Zitat, max. 40 Wörter>", "consideration": "<Erwägung, z.B. 4.2>"}}],
  "suva_party": true | false
}}
Richtwerte: high >= 70 (Suva sollte das Urteil zusammenfassen), moderate 40-69, low < 40. Vergib hohe Werte sparsam: von 100 materiellen UVG-Urteilen fasst die Suva etwa 45 zusammen, von 100 IV-Urteilen etwa 10.
