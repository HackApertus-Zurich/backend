Beurteile das folgende Urteil.

Metadaten: {meta}

Urteilstext (gekürzt):
<<<
{text}
>>>

Antworte NUR mit einem JSON-Objekt in diesem Format:
{{
  "score": <Zahl 0-100, Relevanz für die Suva>,
  "tier": "high" | "moderate" | "low",
  "topics": [<2-5 kurze Stichworte auf Deutsch, z.B. "Integritätsentschädigung", "Beweiswert Gutachten">],
  "reason_de": "<2 Sätze: warum relevant oder nicht, mit Bezug auf die entscheidende Rechtsfrage>",
  "reason_fr": "<la même justification en français, 2 phrases>",
  "quotes": [{{"passage": "<wörtliches Zitat, max. 40 Wörter>", "consideration": "<Erwägung, z.B. 4.2>"}}],
  "suva_party": true | false
}}
Richtwerte: high >= 70 (Suva sollte das Urteil zusammenfassen), moderate 40-69, low < 40.
