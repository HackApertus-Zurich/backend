export type Passage = { index: number; quote?: string; offset?: number };

function tokens(text: string) {
  return new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}]{5,}/gu) ?? []).filter(
      (word) =>
        ![
          "court",
          "tribunal",
          "bundesgericht",
          "fédéral",
          "versicherte",
          "beschwerdeführer",
          "assurée",
          "assuré",
          "recourant",
          "recourante",
          "selon",
          "cette",
          "deren",
          "wurde",
          "nicht",
        ].includes(word),
    ),
  );
}

const bilingualConcepts = [
  /unfall|accident/i,
  /kausal|causal|lien de causalité/i,
  /schulter|épaule/i,
  /knie|genou/i,
  /menisk|ménisqu/i,
  /sehne|tend[oie]/i,
  /rotatorenmanschette|(?:coiffe|manchette) des rotateurs/i,
  /verschleiss|abnützung|usure/i,
  /st[uü]rz|chute|tomb[ée]/i,
  /fahrrad|vélo|bicyclette/i,
  /rückfall|rechute/i,
  /fraktur|bruch|fracture/i,
  /fersenbein|calcan[ée]/i,
  /beton|béton/i,
  /leiter|échelle/i,
  /fussbad|bain de pieds/i,
  /hochdruckreiniger|nettoyeur à haute pression/i,
  /verkehrsunfall|accident (de la route|de circulation)/i,
  /geschwindigkeit|vitesse/i,
  /arthrose|arthrose/i,
  /operati|opérati|operiert|opér[ée]|intervention chirurgicale/i,
  /arbeitsunfähig|incapacité de travail/i,
  /erwerbsunfähig|incapacité de gain/i,
  /arbeitsfähig|capacité de travail/i,
  /invalidenrente|rente d.invalidité/i,
  /taggeld|indemnit[ée]s? journali[èe]re/i,
  /integritätsentschädigung|indemnit[ée] pour atteinte à l.intégrité|IPAI/i,
  /gutachten|experti[sz]/i,
  /beweis|preuve/i,
  /einsprache|opposition/i,
  /kantonsgericht|tribunal cantonal/i,
  /beschwerde.{0,55}abgewiesen|recours.{0,30}rejet/i,
  /überwiegend wahrscheinlich|vraisemblance prépondérante/i,
  /verschlimmerung|aggravation/i,
  /medizinische behandlung|traitement médical/i,
  /berufskrankheit|maladie professionnelle/i,
  /einkommen|revenu/i,
  /versicherung|assurance/i,
  /leistung|prestation/i,
  /prellung|contusion/i,
];

function references(text: string) {
  const articles = [...text.matchAll(/\b(?:art\.|artikel|article)\s*(\d+[a-z]?)/gi)].map(
    (match) => `art:${match[1]}`,
  );
  const values = [...text.matchAll(/\b(?:\d+(?:[.,]\d+)?\s*%|(?:19|20)\d{2})/g)].map((match) =>
    match[0].replace(/\s/g, "").replace(",", "."),
  );
  return new Set([...articles, ...values]);
}

function concepts(text: string) {
  return bilingualConcepts.flatMap((pattern, index) => (pattern.test(text) ? [index] : []));
}

const LEGAL_ABBREVIATION_END =
  /(?:^|[\s(])(?:Art|Artt|Abs|lit|Ziff|Nr|E|Erw|al|ch|let|consid|cf|vgl|bzw|ca|S|p|ff|i\.V\.m|z\.B|u\.a|resp|cons)\.\s*$/;

export function segmentSentences(text: string, language: string) {
  const segmenter = new Intl.Segmenter(language, { granularity: "sentence" });
  const sentences: { segment: string; index: number }[] = [];
  for (const { segment, index } of segmenter.segment(text)) {
    const previous = sentences.at(-1);
    const dateSplit =
      /\b\d{1,2}\.\s*$/.test(previous?.segment ?? "") &&
      /^(?:Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\b/.test(
        segment,
      );
    // legal abbreviations ("Art. 4 ATSG", "E. 3.2", "al. 2", "consid. 5") are not sentence ends
    const abbreviationSplit =
      LEGAL_ABBREVIATION_END.test(previous?.segment ?? "") || /^[\d\p{Ll}]/u.test(segment);
    if (previous && (dateSplit || abbreviationSplit)) {
      previous.segment += segment;
    } else {
      sentences.push({ segment, index });
    }
  }
  return sentences;
}

export function normalizeSentence(text: string) {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\p{P}+|\p{P}+$/gu, "")
    .trim();
}

export function coveredSourcePassages(
  source: readonly string[],
  sourceLanguage: string,
  summaries: Readonly<Record<"de" | "fr", string[]>>,
): Passage[] {
  const summarySentences = new Set(
    (["de", "fr"] as const).flatMap((language) =>
      summaries[language].flatMap((paragraph) =>
        segmentSentences(paragraph, language).map(({ segment }) => normalizeSentence(segment)),
      ),
    ),
  );
  if (!summarySentences.size) return [];
  return source.flatMap((paragraph, index) =>
    segmentSentences(paragraph, sourceLanguage).flatMap(({ segment, index: offset }) => {
      const normalized = normalizeSentence(segment);
      return normalized && summarySentences.has(normalized)
        ? [{ index, quote: segment.trimEnd(), offset }]
        : [];
    }),
  );
}

export function matches(
  text: string,
  paragraphs: string[],
  crossLanguage = false,
  sourceLanguage = "de",
  includeLikely = false,
): Passage[] {
  const words = tokens(text);
  const needles = concepts(text);
  const refs = references(text);
  const sentences = paragraphs.flatMap((text, index) =>
    segmentSentences(text, sourceLanguage).map(({ segment, index: offset }) => ({
      index,
      quote: segment.trimEnd(),
      offset,
    })),
  );
  const canonical = (value: string) => value.trim().replace(/\s+/g, " ");
  const original = canonical(text);
  const exact = sentences.find((passage) => canonical(passage.quote) === original);
  if (exact) return [exact];
  const ranked = sentences
    .map((passage) => {
      const { quote: paragraph } = passage;
      const matchedWords = [...tokens(paragraph)].filter((word) => words.has(word)).length;
      const matchedRefs = [...references(paragraph)].filter((ref) => refs.has(ref)).length;
      const common = concepts(paragraph).filter((concept) => needles.includes(concept));
      const specific = common.filter((concept) => ![0, 1, 8, 30, 37, 38].includes(concept)).length;
      const score =
        matchedWords * (crossLanguage ? 1 : 3) + matchedRefs * 5 + common.length + specific * 3;
      const valid = crossLanguage
        ? (specific >= 1 && common.length >= 2) ||
          (matchedRefs > 0 && common.length > 0) ||
          matchedWords >= 2
        : matchedWords >= 2 || specific >= 2 || (matchedRefs > 0 && common.length > 0);
      const likely = specific > 0 || matchedRefs > 0 || (!crossLanguage && matchedWords > 0);
      return { passage, score, valid, likely };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.passage.index - b.passage.index ||
        a.passage.offset - b.passage.offset,
    );
  const strong = ranked.filter((item) => item.valid).slice(0, 3);
  if (strong.length || !includeLikely) return strong.map(({ passage }) => passage);
  const closest = ranked.find((item) => item.likely);
  return closest ? [closest.passage] : [];
}

export function findParallelSentence(
  sentence: string,
  sourceQuote: string | undefined,
  paragraphs: string[],
  language: string,
) {
  return matches(
    sourceQuote ? `${sentence} ${sourceQuote}` : sentence,
    paragraphs,
    true,
    language,
  )[0]?.quote;
}
