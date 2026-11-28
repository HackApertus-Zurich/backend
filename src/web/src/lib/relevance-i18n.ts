/**
 * Texts of the relevance panel in the three interface languages.
 *
 * The app-wide `t()` (lib/ui-language) translates fixed strings; the relevance panel needs sentences
 * with numbers in them, so it keeps its own typed text set here. Swiss conventions: "ss" for ß;
 * in French UVG/UVV/ATSG/IV are LAA/OLAA/LPGA/AI.
 */
import type { UiLanguage } from "./ui-language";

type Tier = "high" | "moderate" | "low";

const en = {
  locale: "en-GB",
  tier: {
    high: "Highly relevant",
    moderate: "Moderately relevant",
    low: "Low relevance",
  } as Record<Tier, string>,
  state: { yes: "Yes", partial: "Partly", no: "No", against: "Counts against" },

  // panel
  heading: "Relevance to Suva",
  loading: "Loading relevance…",
  unscored: "This ruling has not been scored yet.",
  setByLawyer: "set by a lawyer",
  confidence: (v: number) => `Confidence ${v}`,
  disputed: "Disputed by a reviewer",
  doubleChecked: "Double-checked",
  verified: "Checked by a lawyer",
  edge: "Edge case",
  keyIssues: "Key legal issues",
  keyFacts: "Key facts",
  why: "Why it matters for Suva",
  reasonLanguage: "Explanation language",
  lawyerNote: "Lawyer's note:",
  modelSaid: (tier: string) => `(model said “${tier}”)`,
  passages: "Decisive passages",
  consideration: (c: string) => `Consideration ${c}`,
  quoted: "Quoted verbatim",
  checkedQuote: " · checked against the ruling text",
  showInJudgment: "Show in judgment →",
  how: "How the system decided",
  rulesOnly: "rules only",
  independentChecks: (n: number) => `${n} independent checks`,
  introFormula:
    "The score from 0 to 100 combines three independent assessments of the ruling, always with the same formula:",
  formula: (m: number, r: number, s: number) =>
    `Score = ${m} × Apertus + ${r} × rule checks + ${s} × similarity`,
  introCapped:
    "This ruling did not pass the pre-filter, so only the rule checks count, capped at 20 points.",
  introClick: "Click “How is this calculated?” under any step to follow the numbers.",
  howCalculated: "How is this calculated?",
  prefilter: "Pre-filter",
  passed: "passed",
  notPassed: "not passed",
  gatePassed:
    "A link to accident or disability insurance was found, so Apertus read the full ruling.",
  gateFailed:
    "No link to accident or disability insurance was found, so the ruling was not sent to Apertus.",
  stageMath: (v: number, w: number) => `${v}/100 × ${w} = `,
  stageCapped: (v: number) => `${v}/100, capped at 20 → `,
  score: "Score",
  cutoffs: (h: number, m: number) =>
    `Cutoffs: highly relevant from ${h}, moderately relevant from ${m}.`,
  weightsChanged: (s: string) => ` Stored score ${s}; the sum above uses today's weights.`,
  confidenceLine: (v: number, agree: string, margin: number) =>
    `Confidence ${v}/100 = half ${agree} + half distance from the nearest cutoff (${margin} points; full from 12).`,
  agreeModel: (p: number) => `agreement between Apertus and the rules (${p} %)`,
  agreeFixed: (p: number) => `a fixed ${p} % because Apertus did not assess it`,
  pleaseCheck: "Please check:",
  scoredBy: (model: string | null, date: string | null) =>
    `${model ? `Scored by ${model}` : "Scored by the rules"}${date ? ` on ${date}` : ""}. Weights, cutoffs and terms can be adjusted in Settings.`,

  // stages
  stageTitle: {
    rules: "Rule checks",
    model: "Apertus assessment",
    sim: "Similarity to Suva's past selections",
  },
  stageShort: { rules: "rule checks", model: "Apertus", sim: "similarity" },
  stageDesc: {
    rules: "Fixed, transparent checks on the text. Same input, same result.",
    rulesCapped: "The rules alone decide, capped at 20 points.",
    model:
      "Apertus reads the ruling with Suva's selection criteria; its score is the mean of these three ratings.",
    sim: "How closely the text matches rulings Suva chose and summarised before.",
  },

  // rule checks
  party: "Suva is a party to the case",
  notParty: "Suva is not a party",
  fieldIv: "Legal field: disability insurance (IV)",
  fieldIvDetail: "IV principles also apply in accident insurance (ATSG)",
  fieldAccident: "Legal field: accident insurance",
  fieldNot: "Legal field is not accident insurance",
  alsoIv: "Also concerns disability insurance (IV)",
  chamber8C: "Decided by the social-insurance chamber 8C",
  chamberOther: (c: string) => `Chamber ${c}, not the accident-insurance chamber 8C`,
  unknown: "unknown",
  articles: (n: number) =>
    n === 1 ? "Cites UVG/UVV articles once" : `Cites UVG/UVV articles ${n} times`,
  noArticles: "No UVG/UVV article cited",
  articlesDetail: "4 points per citation, at most 25",
  terms: "Insurance-law terms found in the text",
  noTerms: "No insurance-law terms found",
  termsDetail: (w: number) => `Term weight ${w} × 0.6, at most 25 · terms editable in Settings`,
  procedural: "Procedural decision only (e.g. not entered into)",
  negative: "Off-topic terms (criminal, tax, construction or immigration law)",

  // Apertus ratings
  fitCore: "Core Suva subject matter",
  fitRelated: "Related to Suva's work",
  fitPeripheral: "Peripheral to Suva's work",
  fitDetail: (v: number) => `Fit with Suva practice ${v}/100`,
  guidanceHigh: "Clarifies or refines a legal question",
  guidanceMid: "Applies settled principles to a typical case",
  guidanceLow: "Routine application of settled practice",
  guidanceDetail: (v: number) => `Guidance value for future cases ${v}/100`,
  overall: "Overall relevance for Suva",

  // similarity
  simHigh: "Very close to rulings Suva has summarised before",
  simMid: "Resembles rulings Suva has summarised before",
  simLow: "Little resemblance to earlier Suva selections",
  simDetail: "Text match (BM25) against Suva's past selections",

  // key facts: label + hint
  facts: {
    party: [
      "Suva is a party",
      "Suva is named as a party in the ruling. This adds points but is not required: more than half of the rulings Suva selected involved other insurers or IV offices.",
    ],
    accident: ["Accident insurance", "The court filed the ruling under accident insurance (UVG)."],
    disability: [
      "Disability insurance",
      "The court filed the ruling under disability insurance (IV). IV rulings often decide questions that also apply to accident insurance through the ATSG.",
    ],
    chamber: [
      "Chamber 8C",
      "The Federal Supreme Court's fourth public-law division (8C) decides accident and disability insurance appeals.",
    ],
    similar: [
      "Like past Suva selections",
      "The text closely matches rulings Suva selected and summarised before.",
    ],
    procedural: [
      "Procedural only",
      "The court did not decide on the merits (e.g. the appeal was not entered into). Usually not relevant unless it settles a general procedural question.",
    ],
    negative: [
      "Off-topic terms",
      "The text contains terms from unrelated fields (criminal, tax, construction or immigration law).",
    ],
    gate: [
      "Pre-filter not passed",
      "No link to accident or disability insurance was found, so Apertus did not read the ruling.",
    ],
  } as Record<string, [string, string]>,
  factArticles: (n: number) => `${n} UVG/UVV citation${n === 1 ? "" : "s"}`,
  factArticlesHint:
    "How often the ruling cites articles of the UVG or UVV (Federal Act and Ordinance on Accident Insurance).",
  factGuidance: { high: "Clarifies the law", mid: "Settled practice applied", low: "Routine" },
  factGuidanceHint: (v: number) =>
    `Apertus rates the guidance value for future cases at ${v}/100. 80 or more: the ruling clarifies or refines a legal question. 40–79: known principles applied to a typical case, useful as an example. Below 40: routine.`,

  // hover hints
  hint: {
    score:
      "Relevance score from 0 to 100. It combines Apertus' assessment, fixed rule checks and similarity to rulings Suva selected before.",
    tierHigh: (h: number) => `Score of ${h} or more: Suva should know and summarise this ruling.`,
    tierModerate: (m: number, h: number) =>
      `Score from ${m} to below ${h}: worth a look; summarise it if it fits current cases.`,
    tierLow: (m: number) => `Score below ${m}: normally no action needed.`,
    override: "A lawyer changed the tier. Their reason is shown below and guides future scoring.",
    confidence:
      "How sure the system is about the tier (0–100): high when Apertus and the rule checks agree and the score is far from a cutoff. With low confidence, read the ruling yourself.",
    edge: "Something makes the tier uncertain, e.g. the score is close to a cutoff or Apertus and the rules disagree. Please double-check.",
    verified: "A lawyer approved the summary or agreed with this assessment.",
    doubleChecked: "Two different lawyers agreed with this assessment (four-eyes principle).",
    disputed: "A reviewer disagreed with this assessment. See the review details.",
    issues:
      "The legal questions the ruling decides, as identified by Apertus from the ruling text.",
    issue: "Legal question identified by Apertus in this ruling.",
    why: "Apertus' explanation in two sentences, in German and French.",
    passages:
      "Verbatim quotes Apertus based its assessment on. Each quote is checked against the ruling text; quotes that cannot be found are discarded.",
    keyword:
      "Term from the insurance-law keyword list found in the ruling text. Lawyers can edit the list in Settings.",
    points: "Points this check adds to the rule score (0–100).",
    stageMath: "The step's value (0–100) × its weight = the points it adds to the score.",
    gate: "A fast screen before any AI is used. Rulings without a link to accident or disability insurance are not sent to Apertus.",
    rules: "Fixed checks on the text: same input, same result.",
    model:
      "Apertus, the Swiss open language model, reads the ruling with Suva's selection criteria.",
    sim: "Text comparison with the rulings Suva selected and summarised in the past.",
  },

  // "How is this calculated?"
  ex: {
    gateIntro:
      "Every new Federal Court ruling goes through this fast screen before any AI is used. A ruling passes if any of these is true:",
    gateRules: [
      "it comes from chamber 8C (accident insurance) or 9C (mostly disability insurance), or its legal field is disability insurance;",
      "Suva is a party, the legal field is accident insurance, or a UVG/UVV article is cited;",
      "it comes from a related chamber (4A, 1C, 2C, 6B) and contains enough insurance-law terms.",
    ],
    passReason: {
      none: "Here none of these applied.",
      chamber8C: "Here: decided by chamber 8C.",
      iv: "Here: a disability-insurance case.",
      party: "Here: Suva is a party.",
      field: "Here: the legal field is accident insurance.",
      articles: "Here: a UVG/UVV article is cited.",
      terms: "Here: a related chamber with enough insurance-law terms.",
    },
    gateTuned:
      "The screen is deliberately generous: it was tuned so that every ruling Suva selected in Q4 2025 and Q1 2026 passes. Rulings that fail are not read by Apertus and get at most 20 points.",
    otherInsurersTitle: "Not only Suva cases.",
    otherInsurers:
      "Rulings involving other accident insurers (AXA, Allianz, Vaudoise …) or IV offices are assessed the same way: the UVG applies to all accident insurers, and IV rulings decide questions that also apply through the ATSG. More than half of the rulings Suva selected in Q4 2025 and Q1 2026 did not involve Suva as a party.",
    rulesIntro:
      "Each check above adds or removes a fixed number of points. The points are added up and kept between 0 and 100.",
    of100: "of 100",
    points: "points",
    rulesWeight: (pct: number, max: number) =>
      `The rule checks are simple and fully predictable, so they count for ${pct} % of the score (at most ${max} points):`,
    rulesCapped: (v: string, p: string) =>
      `Because the ruling did not pass the pre-filter, the rule checks alone decide and the score is capped at 20: min(${v}, 20) = ${p}.`,
    modelIntro: (model: string | null) =>
      `Apertus is the Swiss open language model${model ? ` (here ${model})` : ""}. It reads the facts, the reasons and the outcome of the ruling together with instructions that describe which rulings Suva selects. These instructions were distilled from Suva's 60 relevant rulings of Q4 2025 and Q1 2026. It gives three ratings from 0 to 100:`,
    overall: "Overall relevance for Suva:",
    fit: "Fit with Suva practice:",
    fitText:
      "How directly the ruling concerns Suva's work: UVG benefits, causality, disability assessment, evidence, objection and ATSG procedure, Suva as a party.",
    guidance: "Guidance value:",
    guidanceText:
      "80–100: a new or clarified legal question; 40–79: settled principles applied to a typical case; below 40: routine.",
    average: "Apertus' score is the average of the three ratings:",
    weight: (pct: number, max: number) =>
      `It counts for ${pct} % of the score (at most ${max} points):`,
    quotesReal:
      "Apertus has to quote the ruling word for word. Quotes that cannot be found in the ruling text are discarded, so every passage shown above is real.",
    simIntro:
      "The text of the ruling is compared with the rulings Suva selected and summarised in the past. The comparison uses BM25, a standard search method that rewards shared and rare legal terms.",
    simScale: (raw: string) =>
      `The closest past Suva ruling scores ${raw}. A close match usually scores 20–30, so the value is multiplied by 4 and capped at 100:`,
    totalIntro: "The score is the sum of the points from each step:",
    tierRule: (h: number, m: number) =>
      `The tier follows from fixed cutoffs: highly relevant from ${h}, moderately relevant from ${m}, otherwise low relevance.`,
    tierHere: (s: string, h: number, m: number, v: number) =>
      v >= h
        ? `Here ${s} is at or above ${h}.`
        : v >= m
          ? `Here ${s} is below ${h} and at or above ${m}.`
          : `Here ${s} is below ${h} and ${m}.`,
    chosen: (h: number) =>
      `The weights and the cutoff of ${h} were chosen on Suva's own 60 labelled rulings of Q4 2025 and Q1 2026. They favour not missing a relevant ruling over a shorter list. A lawyer can change the tier of any ruling. The change and its reason are logged and guide future scoring.`,
    confIntro:
      "Confidence says how sure the system is about the tier, not about the legal question. It has two equal halves:",
    agreement: "Agreement.",
    agreementText: (m: string, r: string) =>
      `Apertus gave ${m}, the rule checks ${r}. The closer they are, the better:`,
    agreementFixed: "Apertus did not assess this ruling, so agreement is fixed at 40 %.",
    margin: "Safety margin.",
    marginText: (d: number) =>
      `The score is ${d} points from the nearest cutoff. 12 points or more counts as fully safe:`,
    edgeRule:
      "A ruling is marked as an edge case to double-check if confidence is below 40, the score is within 3 points of a cutoff, Apertus and the rules differ by 50 points or more, Apertus gave no usable answer, or a lawyer changed the tier.",
  },

  // backend edge-case flags (explain.py `confidence`), matched by pattern
  flags: [
    [
      /^close to a cutoff \(([\d.]+) points\)$/,
      (m: RegExpMatchArray) => `close to a cutoff (${m[1]} points)`,
    ],
    [
      /^model \((\d+)\) and rules \((\d+)\) disagree$/,
      (m: RegExpMatchArray) => `Apertus (${m[1]}) and rules (${m[2]}) disagree`,
    ],
    [/^no usable model answer/, () => "no usable answer from Apertus (rules + similarity only)"],
    [/^pre-filter rejected despite/, () => "pre-filter rejected despite Suva/UVG signals"],
    [/^re-tiered by a lawyer$/, () => "tier changed by a lawyer"],
  ] as [RegExp, (m: RegExpMatchArray) => string][],
};

export type RelText = typeof en;

const de: RelText = {
  ...en,
  locale: "de-CH",
  tier: { high: "Hoch relevant", moderate: "Mittel relevant", low: "Wenig relevant" },
  state: { yes: "Ja", partial: "Teilweise", no: "Nein", against: "Spricht dagegen" },

  heading: "Relevanz für die Suva",
  loading: "Relevanz wird geladen…",
  unscored: "Dieses Urteil wurde noch nicht bewertet.",
  setByLawyer: "von Jurist:in gesetzt",
  confidence: (v) => `Konfidenz ${v}`,
  disputed: "Von Prüfer:in bestritten",
  doubleChecked: "Doppelt geprüft",
  verified: "Von Jurist:in geprüft",
  edge: "Grenzfall",
  keyIssues: "Zentrale Rechtsfragen",
  keyFacts: "Wichtigste Merkmale",
  why: "Warum es für die Suva wichtig ist",
  reasonLanguage: "Sprache der Begründung",
  lawyerNote: "Notiz der Jurist:in:",
  modelSaid: (tier) => `(Modell: «${tier}»)`,
  passages: "Massgebliche Passagen",
  consideration: (c) => `Erwägung ${c}`,
  quoted: "Wörtlich zitiert",
  checkedQuote: " · mit dem Urteilstext abgeglichen",
  showInJudgment: "Im Urteil zeigen →",
  how: "Wie das System entschieden hat",
  rulesOnly: "nur Regeln",
  independentChecks: (n) => `${n} unabhängige Prüfungen`,
  introFormula:
    "Der Score von 0 bis 100 verbindet drei unabhängige Beurteilungen des Urteils, immer mit derselben Formel:",
  formula: (m, r, s) => `Score = ${m} × Apertus + ${r} × Regelprüfung + ${s} × Ähnlichkeit`,
  introCapped:
    "Dieses Urteil hat den Vorfilter nicht bestanden; es zählt nur die Regelprüfung, höchstens 20 Punkte.",
  introClick:
    "Klicken Sie bei jedem Schritt auf «Wie wird das berechnet?», um die Zahlen nachzuvollziehen.",
  howCalculated: "Wie wird das berechnet?",
  prefilter: "Vorfilter",
  passed: "bestanden",
  notPassed: "nicht bestanden",
  gatePassed:
    "Ein Bezug zur Unfall- oder Invalidenversicherung wurde gefunden; Apertus hat das ganze Urteil gelesen.",
  gateFailed:
    "Kein Bezug zur Unfall- oder Invalidenversicherung gefunden; das Urteil wurde nicht an Apertus gegeben.",
  stageCapped: (v) => `${v}/100, höchstens 20 → `,
  score: "Score",
  cutoffs: (h, m) => `Schwellen: hoch relevant ab ${h}, mittel relevant ab ${m}.`,
  weightsChanged: (s) =>
    ` Gespeicherter Score ${s}; die Summe oben verwendet die heutigen Gewichte.`,
  confidenceLine: (v, agree, margin) =>
    `Konfidenz ${v}/100 = halb ${agree} + halb Abstand zur nächsten Schwelle (${margin} Punkte; voll ab 12).`,
  agreeModel: (p) => `Übereinstimmung von Apertus und Regeln (${p} %)`,
  agreeFixed: (p) => `fix ${p} %, weil Apertus nicht beurteilt hat`,
  pleaseCheck: "Bitte prüfen:",
  scoredBy: (model, date) =>
    `${model ? `Bewertet von ${model}` : "Bewertet durch die Regeln"}${date ? ` am ${date}` : ""}. Gewichte, Schwellen und Begriffe lassen sich in den Einstellungen anpassen.`,

  stageTitle: {
    rules: "Regelprüfung",
    model: "Beurteilung durch Apertus",
    sim: "Ähnlichkeit zu früheren Suva-Auswahlen",
  },
  stageShort: { rules: "Regelprüfung", model: "Apertus", sim: "Ähnlichkeit" },
  stageDesc: {
    rules: "Feste, transparente Prüfungen am Text. Gleiche Eingabe, gleiches Ergebnis.",
    rulesCapped: "Nur die Regeln entscheiden, höchstens 20 Punkte.",
    model:
      "Apertus liest das Urteil mit den Auswahlkriterien der Suva; sein Score ist der Mittelwert der drei Bewertungen.",
    sim: "Wie stark der Text Urteilen gleicht, die die Suva früher ausgewählt und zusammengefasst hat.",
  },

  party: "Die Suva ist Partei",
  notParty: "Die Suva ist nicht Partei",
  fieldIv: "Rechtsgebiet: Invalidenversicherung (IV)",
  fieldIvDetail: "IV-Grundsätze gelten über das ATSG auch in der Unfallversicherung",
  fieldAccident: "Rechtsgebiet: Unfallversicherung",
  fieldNot: "Rechtsgebiet ist nicht Unfallversicherung",
  alsoIv: "Betrifft auch die Invalidenversicherung (IV)",
  chamber8C: "Entschieden von der sozialrechtlichen Abteilung 8C",
  chamberOther: (c) => `Abteilung ${c}, nicht die Unfallversicherungs-Abteilung 8C`,
  unknown: "unbekannt",
  articles: (n) => (n === 1 ? "Zitiert einmal UVG/UVV" : `Zitiert ${n}-mal UVG/UVV`),
  noArticles: "Kein UVG/UVV-Artikel zitiert",
  articlesDetail: "4 Punkte pro Zitat, höchstens 25",
  terms: "Versicherungsrechtliche Begriffe im Text gefunden",
  noTerms: "Keine versicherungsrechtlichen Begriffe gefunden",
  termsDetail: (w) =>
    `Begriffsgewicht ${w} × 0.6, höchstens 25 · Begriffe in den Einstellungen anpassbar`,
  procedural: "Nur prozessualer Entscheid (z. B. Nichteintreten)",
  negative: "Fachfremde Begriffe (Straf-, Steuer-, Bau- oder Ausländerrecht)",

  fitCore: "Kernthema der Suva",
  fitRelated: "Mit der Arbeit der Suva verwandt",
  fitPeripheral: "Am Rand der Arbeit der Suva",
  fitDetail: (v) => `Passung zur Suva-Praxis ${v}/100`,
  guidanceHigh: "Klärt oder präzisiert eine Rechtsfrage",
  guidanceMid: "Wendet gefestigte Grundsätze auf einen typischen Fall an",
  guidanceLow: "Routineanwendung gefestigter Praxis",
  guidanceDetail: (v) => `Leitwirkung für künftige Fälle ${v}/100`,
  overall: "Gesamtrelevanz für die Suva",

  simHigh: "Sehr ähnlich zu früher von der Suva zusammengefassten Urteilen",
  simMid: "Ähnelt früher von der Suva zusammengefassten Urteilen",
  simLow: "Wenig Ähnlichkeit mit früheren Suva-Auswahlen",
  simDetail: "Textvergleich (BM25) mit früheren Suva-Auswahlen",

  facts: {
    party: [
      "Suva ist Partei",
      "Die Suva ist im Urteil als Partei genannt. Das gibt Punkte, ist aber keine Voraussetzung: Bei mehr als der Hälfte der von der Suva ausgewählten Urteile waren andere Versicherer oder IV-Stellen Partei.",
    ],
    accident: [
      "Unfallversicherung",
      "Das Gericht ordnet das Urteil der Unfallversicherung (UVG) zu.",
    ],
    disability: [
      "Invalidenversicherung",
      "Das Gericht ordnet das Urteil der Invalidenversicherung (IV) zu. IV-Urteile entscheiden oft Fragen, die über das ATSG auch in der Unfallversicherung gelten.",
    ],
    chamber: [
      "Abteilung 8C",
      "Die IV. öffentlich-rechtliche Abteilung (8C) des Bundesgerichts entscheidet Beschwerden zur Unfall- und Invalidenversicherung.",
    ],
    similar: [
      "Wie frühere Suva-Auswahlen",
      "Der Text gleicht stark Urteilen, die die Suva früher ausgewählt und zusammengefasst hat.",
    ],
    procedural: [
      "Nur prozessual",
      "Das Gericht hat nicht materiell entschieden (z. B. Nichteintreten). Meist nicht relevant, ausser es klärt eine allgemeine Verfahrensfrage.",
    ],
    negative: [
      "Fachfremde Begriffe",
      "Der Text enthält Begriffe aus fremden Rechtsgebieten (Straf-, Steuer-, Bau- oder Ausländerrecht).",
    ],
    gate: [
      "Vorfilter nicht bestanden",
      "Kein Bezug zur Unfall- oder Invalidenversicherung gefunden; Apertus hat das Urteil nicht gelesen.",
    ],
  },
  factArticles: (n) => `${n} UVG/UVV-Zitat${n === 1 ? "" : "e"}`,
  factArticlesHint:
    "Wie oft das Urteil Artikel des UVG oder der UVV (Bundesgesetz und Verordnung über die Unfallversicherung) zitiert.",
  factGuidance: { high: "Klärt das Recht", mid: "Gefestigte Praxis angewendet", low: "Routine" },
  factGuidanceHint: (v) =>
    `Apertus bewertet die Leitwirkung für künftige Fälle mit ${v}/100. Ab 80: Das Urteil klärt oder präzisiert eine Rechtsfrage. 40–79: Bekannte Grundsätze an einem typischen Fall, nützlich als Beispiel. Unter 40: Routine.`,

  hint: {
    score:
      "Relevanz-Score von 0 bis 100. Er verbindet die Beurteilung durch Apertus, feste Regelprüfungen und die Ähnlichkeit zu früher von der Suva ausgewählten Urteilen.",
    tierHigh: (h) => `Score ab ${h}: Die Suva sollte dieses Urteil kennen und zusammenfassen.`,
    tierModerate: (m, h) =>
      `Score von ${m} bis unter ${h}: Ein Blick lohnt sich; zusammenfassen, wenn es zu aktuellen Fällen passt.`,
    tierLow: (m) => `Score unter ${m}: In der Regel kein Handlungsbedarf.`,
    override:
      "Eine Jurist:in hat die Stufe geändert. Die Begründung steht unten und fliesst in künftige Bewertungen ein.",
    confidence:
      "Wie sicher das System bei der Stufe ist (0–100): hoch, wenn Apertus und Regelprüfung übereinstimmen und der Score weit von einer Schwelle entfernt ist. Bei tiefer Konfidenz das Urteil selbst lesen.",
    edge: "Etwas macht die Stufe unsicher, z. B. liegt der Score nahe an einer Schwelle oder Apertus und Regeln widersprechen sich. Bitte prüfen.",
    verified: "Eine Jurist:in hat die Zusammenfassung freigegeben oder der Beurteilung zugestimmt.",
    doubleChecked: "Zwei verschiedene Jurist:innen haben zugestimmt (Vier-Augen-Prinzip).",
    disputed: "Eine Prüfer:in widerspricht dieser Beurteilung. Siehe Prüfdetails.",
    issues:
      "Die Rechtsfragen, die das Urteil entscheidet, von Apertus aus dem Urteilstext erkannt.",
    issue: "Von Apertus in diesem Urteil erkannte Rechtsfrage.",
    why: "Begründung von Apertus in zwei Sätzen, auf Deutsch und Französisch.",
    passages:
      "Wörtliche Zitate, auf die Apertus seine Beurteilung stützt. Jedes Zitat wird mit dem Urteilstext abgeglichen; nicht auffindbare Zitate werden verworfen.",
    keyword:
      "Begriff aus der versicherungsrechtlichen Stichwortliste, im Urteilstext gefunden. Jurist:innen können die Liste in den Einstellungen bearbeiten.",
    points: "Punkte, die diese Prüfung zum Regel-Score (0–100) beiträgt.",
    stageMath: "Wert des Schritts (0–100) × Gewicht = Punkte, die er zum Score beiträgt.",
    gate: "Schneller Filter, bevor KI eingesetzt wird. Urteile ohne Bezug zur Unfall- oder Invalidenversicherung gehen nicht an Apertus.",
    rules: "Feste Prüfungen am Text: gleiche Eingabe, gleiches Ergebnis.",
    model:
      "Apertus, das offene Schweizer Sprachmodell, liest das Urteil mit den Auswahlkriterien der Suva.",
    sim: "Textvergleich mit den Urteilen, die die Suva früher ausgewählt und zusammengefasst hat.",
  },

  ex: {
    gateIntro:
      "Jedes neue Bundesgerichtsurteil durchläuft diesen schnellen Filter, bevor KI eingesetzt wird. Ein Urteil besteht, wenn eines davon zutrifft:",
    gateRules: [
      "es stammt aus der Abteilung 8C (Unfallversicherung) oder 9C (vor allem Invalidenversicherung), oder sein Rechtsgebiet ist die Invalidenversicherung;",
      "die Suva ist Partei, das Rechtsgebiet ist die Unfallversicherung oder ein UVG/UVV-Artikel wird zitiert;",
      "es stammt aus einer verwandten Abteilung (4A, 1C, 2C, 6B) und enthält genügend versicherungsrechtliche Begriffe.",
    ],
    passReason: {
      none: "Hier traf nichts davon zu.",
      chamber8C: "Hier: entschieden von der Abteilung 8C.",
      iv: "Hier: ein Fall der Invalidenversicherung.",
      party: "Hier: Die Suva ist Partei.",
      field: "Hier: Das Rechtsgebiet ist die Unfallversicherung.",
      articles: "Hier: Ein UVG/UVV-Artikel wird zitiert.",
      terms: "Hier: eine verwandte Abteilung mit genügend versicherungsrechtlichen Begriffen.",
    },
    gateTuned:
      "Der Filter ist bewusst grosszügig: Er wurde so eingestellt, dass jedes von der Suva im Q4 2025 und Q1 2026 ausgewählte Urteil besteht. Urteile, die nicht bestehen, liest Apertus nicht; sie erhalten höchstens 20 Punkte.",
    otherInsurersTitle: "Nicht nur Suva-Fälle.",
    otherInsurers:
      "Urteile mit anderen Unfallversicherern (AXA, Allianz, Vaudoise …) oder IV-Stellen werden gleich beurteilt: Das UVG gilt für alle Unfallversicherer, und IV-Urteile entscheiden Fragen, die über das ATSG ebenfalls gelten. Bei mehr als der Hälfte der von der Suva im Q4 2025 und Q1 2026 ausgewählten Urteile war die Suva nicht Partei.",
    rulesIntro:
      "Jede Prüfung oben gibt oder nimmt eine feste Anzahl Punkte. Die Punkte werden addiert und zwischen 0 und 100 gehalten.",
    of100: "von 100",
    points: "Punkte",
    rulesWeight: (pct, max) =>
      `Die Regelprüfung ist einfach und vollständig vorhersehbar; sie zählt deshalb ${pct} % des Scores (höchstens ${max} Punkte):`,
    rulesCapped: (v, p) =>
      `Weil das Urteil den Vorfilter nicht bestanden hat, entscheidet allein die Regelprüfung, höchstens 20 Punkte: min(${v}, 20) = ${p}.`,
    modelIntro: (model) =>
      `Apertus ist das offene Schweizer Sprachmodell${model ? ` (hier ${model})` : ""}. Es liest Sachverhalt, Erwägungen und Dispositiv des Urteils zusammen mit Anweisungen, welche Urteile die Suva auswählt. Diese Anweisungen wurden aus den 60 relevanten Urteilen der Suva aus Q4 2025 und Q1 2026 abgeleitet. Es vergibt drei Bewertungen von 0 bis 100:`,
    overall: "Gesamtrelevanz für die Suva:",
    fit: "Passung zur Suva-Praxis:",
    fitText:
      "Wie direkt das Urteil die Arbeit der Suva betrifft: UVG-Leistungen, Kausalität, Invaliditätsbemessung, Beweisrecht, Einsprache- und ATSG-Verfahren, Suva als Partei.",
    guidance: "Leitwirkung:",
    guidanceText:
      "80–100: neue oder präzisierte Rechtsfrage; 40–79: gefestigte Grundsätze an einem typischen Fall; unter 40: Routine.",
    average: "Der Score von Apertus ist der Mittelwert der drei Bewertungen:",
    weight: (pct, max) => `Er zählt ${pct} % des Scores (höchstens ${max} Punkte):`,
    quotesReal:
      "Apertus muss das Urteil wörtlich zitieren. Zitate, die im Urteilstext nicht vorkommen, werden verworfen; jede Passage oben ist also echt.",
    simIntro:
      "Der Urteilstext wird mit den Urteilen verglichen, die die Suva früher ausgewählt und zusammengefasst hat. Der Vergleich nutzt BM25, ein gängiges Suchverfahren, das gemeinsame und seltene Fachbegriffe stärker gewichtet.",
    simScale: (raw) =>
      `Das ähnlichste frühere Suva-Urteil erreicht ${raw}. Eine enge Übereinstimmung liegt meist bei 20–30; der Wert wird deshalb mit 4 multipliziert und bei 100 gekappt:`,
    totalIntro: "Der Score ist die Summe der Punkte aus jedem Schritt:",
    tierRule: (h, m) =>
      `Die Stufe folgt aus festen Schwellen: hoch relevant ab ${h}, mittel relevant ab ${m}, sonst wenig relevant.`,
    tierHere: (s, h, m, v) =>
      v >= h
        ? `Hier liegt ${s} auf oder über ${h}.`
        : v >= m
          ? `Hier liegt ${s} unter ${h} und auf oder über ${m}.`
          : `Hier liegt ${s} unter ${h} und ${m}.`,
    chosen: (h) =>
      `Die Gewichte und die Schwelle ${h} wurden an den 60 von der Suva markierten Urteilen aus Q4 2025 und Q1 2026 gewählt. Sie gewichten «kein relevantes Urteil verpassen» höher als eine kürzere Liste. Jurist:innen können die Stufe jedes Urteils ändern; Änderung und Begründung werden protokolliert und fliessen in künftige Bewertungen ein.`,
    confIntro:
      "Die Konfidenz sagt, wie sicher das System bei der Stufe ist, nicht bei der Rechtsfrage. Sie besteht aus zwei gleichen Hälften:",
    agreement: "Übereinstimmung.",
    agreementText: (m, r) =>
      `Apertus gab ${m}, die Regelprüfung ${r}. Je näher beieinander, desto besser:`,
    agreementFixed:
      "Apertus hat dieses Urteil nicht beurteilt; die Übereinstimmung ist deshalb fix 40 %.",
    margin: "Sicherheitsabstand.",
    marginText: (d) =>
      `Der Score liegt ${d} Punkte von der nächsten Schwelle entfernt. Ab 12 Punkten gilt er als ganz sicher:`,
    edgeRule:
      "Ein Urteil wird als Grenzfall markiert, wenn die Konfidenz unter 40 liegt, der Score weniger als 3 Punkte von einer Schwelle entfernt ist, Apertus und Regeln um 50 Punkte oder mehr abweichen, Apertus keine verwertbare Antwort gab oder eine Jurist:in die Stufe geändert hat.",
  },

  flags: [
    [/^close to a cutoff \(([\d.]+) points\)$/, (m) => `nahe an einer Schwelle (${m[1]} Punkte)`],
    [
      /^model \((\d+)\) and rules \((\d+)\) disagree$/,
      (m) => `Apertus (${m[1]}) und Regeln (${m[2]}) widersprechen sich`,
    ],
    [
      /^no usable model answer/,
      () => "keine verwertbare Antwort von Apertus (nur Regeln + Ähnlichkeit)",
    ],
    [/^pre-filter rejected despite/, () => "Vorfilter abgelehnt trotz Suva/UVG-Hinweisen"],
    [/^re-tiered by a lawyer$/, () => "Stufe von Jurist:in geändert"],
  ],
};

const fr: RelText = {
  ...en,
  locale: "fr-CH",
  tier: { high: "Très pertinent", moderate: "Moyennement pertinent", low: "Peu pertinent" },
  state: { yes: "Oui", partial: "En partie", no: "Non", against: "Joue en défaveur" },

  heading: "Pertinence pour la Suva",
  loading: "Chargement de la pertinence…",
  unscored: "Cet arrêt n’a pas encore été évalué.",
  setByLawyer: "fixé par un·e juriste",
  confidence: (v) => `Confiance ${v}`,
  disputed: "Contesté par un·e réviseur·e",
  doubleChecked: "Vérifié deux fois",
  verified: "Vérifié par un·e juriste",
  edge: "Cas limite",
  keyIssues: "Questions juridiques clés",
  keyFacts: "Éléments clés",
  why: "Pourquoi c’est important pour la Suva",
  reasonLanguage: "Langue de l’explication",
  lawyerNote: "Note du/de la juriste :",
  modelSaid: (tier) => `(le modèle indiquait « ${tier} »)`,
  passages: "Passages déterminants",
  consideration: (c) => `Considérant ${c}`,
  quoted: "Cité mot pour mot",
  checkedQuote: " · vérifié dans le texte de l’arrêt",
  showInJudgment: "Voir dans l’arrêt →",
  how: "Comment le système a décidé",
  rulesOnly: "règles seulement",
  independentChecks: (n) => `${n} évaluations indépendantes`,
  introFormula:
    "Le score de 0 à 100 combine trois évaluations indépendantes de l’arrêt, toujours avec la même formule :",
  formula: (m, r, s) => `Score = ${m} × Apertus + ${r} × règles + ${s} × similarité`,
  introCapped:
    "Cet arrêt n’a pas passé le préfiltre : seules les règles comptent, avec un maximum de 20 points.",
  introClick:
    "Cliquez sur « Comment est-ce calculé ? » sous chaque étape pour suivre les chiffres.",
  howCalculated: "Comment est-ce calculé ?",
  prefilter: "Préfiltre",
  passed: "passé",
  notPassed: "non passé",
  gatePassed:
    "Un lien avec l’assurance-accidents ou l’assurance-invalidité a été trouvé ; Apertus a lu l’arrêt en entier.",
  gateFailed:
    "Aucun lien avec l’assurance-accidents ou l’assurance-invalidité ; l’arrêt n’a pas été transmis à Apertus.",
  stageCapped: (v) => `${v}/100, au plus 20 → `,
  score: "Score",
  cutoffs: (h, m) => `Seuils : très pertinent dès ${h}, moyennement pertinent dès ${m}.`,
  weightsChanged: (s) =>
    ` Score enregistré ${s} ; la somme ci-dessus utilise les pondérations actuelles.`,
  confidenceLine: (v, agree, margin) =>
    `Confiance ${v}/100 = moitié ${agree} + moitié distance au seuil le plus proche (${margin} points ; complète dès 12).`,
  agreeModel: (p) => `accord entre Apertus et les règles (${p} %)`,
  agreeFixed: (p) => `${p} % fixes, car Apertus n’a pas évalué l’arrêt`,
  pleaseCheck: "À vérifier :",
  scoredBy: (model, date) =>
    `${model ? `Évalué par ${model}` : "Évalué par les règles"}${date ? ` le ${date}` : ""}. Pondérations, seuils et termes sont réglables dans les Paramètres.`,

  stageTitle: {
    rules: "Règles",
    model: "Évaluation par Apertus",
    sim: "Similarité avec les choix passés de la Suva",
  },
  stageShort: { rules: "règles", model: "Apertus", sim: "similarité" },
  stageDesc: {
    rules: "Contrôles fixes et transparents sur le texte. Même entrée, même résultat.",
    rulesCapped: "Seules les règles décident, au maximum 20 points.",
    model:
      "Apertus lit l’arrêt avec les critères de sélection de la Suva ; son score est la moyenne des trois notes.",
    sim: "Dans quelle mesure le texte ressemble aux arrêts que la Suva a choisis et résumés.",
  },

  party: "La Suva est partie à la procédure",
  notParty: "La Suva n’est pas partie",
  fieldIv: "Domaine : assurance-invalidité (AI)",
  fieldIvDetail: "Les principes AI s’appliquent aussi à l’assurance-accidents (LPGA)",
  fieldAccident: "Domaine : assurance-accidents",
  fieldNot: "Le domaine n’est pas l’assurance-accidents",
  alsoIv: "Concerne aussi l’assurance-invalidité (AI)",
  chamber8C: "Tranché par la cour de droit social 8C",
  chamberOther: (c) => `Cour ${c}, pas la cour de l’assurance-accidents 8C`,
  unknown: "inconnue",
  articles: (n) => (n === 1 ? "Cite une fois la LAA/OLAA" : `Cite ${n} fois la LAA/OLAA`),
  noArticles: "Aucun article LAA/OLAA cité",
  articlesDetail: "4 points par citation, au plus 25",
  terms: "Termes du droit des assurances trouvés dans le texte",
  noTerms: "Aucun terme du droit des assurances trouvé",
  termsDetail: (w) =>
    `Poids des termes ${w} × 0.6, au plus 25 · termes réglables dans les Paramètres`,
  procedural: "Décision purement procédurale (p. ex. irrecevabilité)",
  negative:
    "Termes étrangers au domaine (droit pénal, fiscal, de la construction ou des étrangers)",

  fitCore: "Thème central pour la Suva",
  fitRelated: "Lié au travail de la Suva",
  fitPeripheral: "En marge du travail de la Suva",
  fitDetail: (v) => `Adéquation avec la pratique de la Suva ${v}/100`,
  guidanceHigh: "Clarifie ou précise une question juridique",
  guidanceMid: "Applique des principes établis à un cas typique",
  guidanceLow: "Application de routine d’une pratique établie",
  guidanceDetail: (v) => `Portée pour les cas futurs ${v}/100`,
  overall: "Pertinence globale pour la Suva",

  simHigh: "Très proche d’arrêts déjà résumés par la Suva",
  simMid: "Ressemble à des arrêts déjà résumés par la Suva",
  simLow: "Peu de ressemblance avec les choix passés de la Suva",
  simDetail: "Comparaison de texte (BM25) avec les choix passés de la Suva",

  facts: {
    party: [
      "La Suva est partie",
      "La Suva est nommée comme partie dans l’arrêt. Cela rapporte des points mais n’est pas requis : dans plus de la moitié des arrêts choisis par la Suva, la partie était un autre assureur ou un office AI.",
    ],
    accident: [
      "Assurance-accidents",
      "Le tribunal classe l’arrêt dans l’assurance-accidents (LAA).",
    ],
    disability: [
      "Assurance-invalidité",
      "Le tribunal classe l’arrêt dans l’assurance-invalidité (AI). Les arrêts AI tranchent souvent des questions qui valent aussi pour l’assurance-accidents via la LPGA.",
    ],
    chamber: [
      "Cour 8C",
      "La IVe Cour de droit public (8C) du Tribunal fédéral tranche les recours en assurance-accidents et assurance-invalidité.",
    ],
    similar: [
      "Comme les choix passés de la Suva",
      "Le texte ressemble fortement à des arrêts que la Suva a choisis et résumés.",
    ],
    procedural: [
      "Purement procédural",
      "Le tribunal n’a pas statué sur le fond (p. ex. irrecevabilité). En général pas pertinent, sauf si une question de procédure générale est tranchée.",
    ],
    negative: [
      "Termes hors domaine",
      "Le texte contient des termes de domaines étrangers (droit pénal, fiscal, de la construction ou des étrangers).",
    ],
    gate: [
      "Préfiltre non passé",
      "Aucun lien avec l’assurance-accidents ou l’assurance-invalidité ; Apertus n’a pas lu l’arrêt.",
    ],
  },
  factArticles: (n) => `${n} citation${n === 1 ? "" : "s"} LAA/OLAA`,
  factArticlesHint:
    "Combien de fois l’arrêt cite des articles de la LAA ou de l’OLAA (loi et ordonnance sur l’assurance-accidents).",
  factGuidance: { high: "Clarifie le droit", mid: "Pratique établie appliquée", low: "Routine" },
  factGuidanceHint: (v) =>
    `Apertus évalue la portée pour les cas futurs à ${v}/100. Dès 80 : l’arrêt clarifie ou précise une question juridique. 40–79 : principes connus appliqués à un cas typique, utile comme exemple. Moins de 40 : routine.`,

  hint: {
    score:
      "Score de pertinence de 0 à 100. Il combine l’évaluation d’Apertus, des règles fixes et la similarité avec les arrêts choisis par la Suva.",
    tierHigh: (h) => `Score dès ${h} : la Suva devrait connaître et résumer cet arrêt.`,
    tierModerate: (m, h) =>
      `Score de ${m} à moins de ${h} : à regarder ; à résumer s’il concerne des cas actuels.`,
    tierLow: (m) => `Score inférieur à ${m} : en principe, aucune action nécessaire.`,
    override:
      "Un·e juriste a modifié le niveau. Sa justification figure ci-dessous et guide les évaluations futures.",
    confidence:
      "Degré de certitude du système sur le niveau (0–100) : élevé si Apertus et les règles concordent et que le score est loin d’un seuil. Si la confiance est faible, lisez l’arrêt vous-même.",
    edge: "Un élément rend le niveau incertain, p. ex. un score proche d’un seuil ou un désaccord entre Apertus et les règles. À vérifier.",
    verified: "Un·e juriste a validé le résumé ou approuvé cette évaluation.",
    doubleChecked:
      "Deux juristes différent·e·s ont approuvé cette évaluation (principe des quatre yeux).",
    disputed: "Un·e réviseur·e conteste cette évaluation. Voir les détails de la révision.",
    issues: "Les questions juridiques que tranche l’arrêt, identifiées par Apertus dans le texte.",
    issue: "Question juridique identifiée par Apertus dans cet arrêt.",
    why: "Explication d’Apertus en deux phrases, en allemand et en français.",
    passages:
      "Citations mot pour mot sur lesquelles Apertus fonde son évaluation. Chaque citation est vérifiée dans le texte de l’arrêt ; celles qui ne s’y trouvent pas sont écartées.",
    keyword:
      "Terme de la liste de mots-clés du droit des assurances trouvé dans l’arrêt. Les juristes peuvent modifier la liste dans les Paramètres.",
    points: "Points que ce contrôle ajoute au score des règles (0–100).",
    stageMath: "Valeur de l’étape (0–100) × pondération = points ajoutés au score.",
    gate: "Filtre rapide avant tout recours à l’IA. Les arrêts sans lien avec l’assurance-accidents ou l’assurance-invalidité ne sont pas transmis à Apertus.",
    rules: "Contrôles fixes sur le texte : même entrée, même résultat.",
    model:
      "Apertus, le modèle de langage ouvert suisse, lit l’arrêt avec les critères de sélection de la Suva.",
    sim: "Comparaison du texte avec les arrêts que la Suva a choisis et résumés par le passé.",
  },

  ex: {
    gateIntro:
      "Chaque nouvel arrêt du Tribunal fédéral passe par ce filtre rapide avant tout recours à l’IA. Un arrêt passe si l’une de ces conditions est remplie :",
    gateRules: [
      "il provient de la cour 8C (assurance-accidents) ou 9C (surtout assurance-invalidité), ou son domaine est l’assurance-invalidité ;",
      "la Suva est partie, le domaine est l’assurance-accidents ou un article LAA/OLAA est cité ;",
      "il provient d’une cour apparentée (4A, 1C, 2C, 6B) et contient suffisamment de termes du droit des assurances.",
    ],
    passReason: {
      none: "Ici, aucune ne s’appliquait.",
      chamber8C: "Ici : tranché par la cour 8C.",
      iv: "Ici : un cas d’assurance-invalidité.",
      party: "Ici : la Suva est partie.",
      field: "Ici : le domaine est l’assurance-accidents.",
      articles: "Ici : un article LAA/OLAA est cité.",
      terms: "Ici : une cour apparentée avec suffisamment de termes du droit des assurances.",
    },
    gateTuned:
      "Le filtre est volontairement large : il a été réglé pour que chaque arrêt choisi par la Suva au T4 2025 et au T1 2026 passe. Les arrêts qui ne passent pas ne sont pas lus par Apertus et obtiennent au plus 20 points.",
    otherInsurersTitle: "Pas seulement les cas de la Suva.",
    otherInsurers:
      "Les arrêts impliquant d’autres assureurs-accidents (AXA, Allianz, Vaudoise …) ou des offices AI sont évalués de la même manière : la LAA s’applique à tous les assureurs-accidents, et les arrêts AI tranchent des questions qui valent aussi via la LPGA. Dans plus de la moitié des arrêts choisis par la Suva au T4 2025 et au T1 2026, la Suva n’était pas partie.",
    rulesIntro:
      "Chaque contrôle ci-dessus ajoute ou retire un nombre fixe de points. Les points sont additionnés et maintenus entre 0 et 100.",
    of100: "sur 100",
    points: "points",
    rulesWeight: (pct, max) =>
      `Les règles sont simples et entièrement prévisibles ; elles comptent donc pour ${pct} % du score (au plus ${max} points) :`,
    rulesCapped: (v, p) =>
      `Comme l’arrêt n’a pas passé le préfiltre, seules les règles décident, avec un maximum de 20 : min(${v}, 20) = ${p}.`,
    modelIntro: (model) =>
      `Apertus est le modèle de langage ouvert suisse${model ? ` (ici ${model})` : ""}. Il lit les faits, les considérants et le dispositif de l’arrêt avec des instructions décrivant les arrêts que la Suva sélectionne. Ces instructions ont été tirées des 60 arrêts pertinents de la Suva du T4 2025 et du T1 2026. Il attribue trois notes de 0 à 100 :`,
    overall: "Pertinence globale pour la Suva :",
    fit: "Adéquation avec la pratique de la Suva :",
    fitText:
      "Dans quelle mesure l’arrêt touche le travail de la Suva : prestations LAA, causalité, évaluation de l’invalidité, preuve, procédure d’opposition et LPGA, Suva partie.",
    guidance: "Portée :",
    guidanceText:
      "80–100 : question juridique nouvelle ou précisée ; 40–79 : principes établis appliqués à un cas typique ; moins de 40 : routine.",
    average: "Le score d’Apertus est la moyenne des trois notes :",
    weight: (pct, max) => `Il compte pour ${pct} % du score (au plus ${max} points) :`,
    quotesReal:
      "Apertus doit citer l’arrêt mot pour mot. Les citations introuvables dans le texte sont écartées : chaque passage ci-dessus est donc réel.",
    simIntro:
      "Le texte de l’arrêt est comparé aux arrêts que la Suva a choisis et résumés par le passé. La comparaison utilise BM25, une méthode de recherche courante qui valorise les termes juridiques communs et rares.",
    simScale: (raw) =>
      `L’arrêt passé le plus proche obtient ${raw}. Une forte ressemblance donne en général 20–30 ; la valeur est donc multipliée par 4 et plafonnée à 100 :`,
    totalIntro: "Le score est la somme des points de chaque étape :",
    tierRule: (h, m) =>
      `Le niveau découle de seuils fixes : très pertinent dès ${h}, moyennement pertinent dès ${m}, sinon peu pertinent.`,
    tierHere: (s, h, m, v) =>
      v >= h
        ? `Ici, ${s} est supérieur ou égal à ${h}.`
        : v >= m
          ? `Ici, ${s} est inférieur à ${h} et supérieur ou égal à ${m}.`
          : `Ici, ${s} est inférieur à ${h} et à ${m}.`,
    chosen: (h) =>
      `Les pondérations et le seuil de ${h} ont été choisis sur les 60 arrêts étiquetés par la Suva au T4 2025 et au T1 2026. Ils privilégient le fait de ne manquer aucun arrêt pertinent plutôt qu’une liste plus courte. Un·e juriste peut modifier le niveau de chaque arrêt ; la modification et sa justification sont consignées et guident les évaluations futures.`,
    confIntro:
      "La confiance indique à quel point le système est sûr du niveau, pas de la question juridique. Elle comporte deux moitiés égales :",
    agreement: "Accord.",
    agreementText: (m, r) =>
      `Apertus a donné ${m}, les règles ${r}. Plus ils sont proches, mieux c’est :`,
    agreementFixed: "Apertus n’a pas évalué cet arrêt ; l’accord est donc fixé à 40 %.",
    margin: "Marge de sécurité.",
    marginText: (d) =>
      `Le score est à ${d} points du seuil le plus proche. Dès 12 points, il est considéré comme entièrement sûr :`,
    edgeRule:
      "Un arrêt est marqué comme cas limite si la confiance est inférieure à 40, si le score est à moins de 3 points d’un seuil, si Apertus et les règles diffèrent de 50 points ou plus, si Apertus n’a pas donné de réponse exploitable ou si un·e juriste a modifié le niveau.",
  },

  flags: [
    [/^close to a cutoff \(([\d.]+) points\)$/, (m) => `proche d’un seuil (${m[1]} points)`],
    [
      /^model \((\d+)\) and rules \((\d+)\) disagree$/,
      (m) => `Apertus (${m[1]}) et les règles (${m[2]}) divergent`,
    ],
    [
      /^no usable model answer/,
      () => "pas de réponse exploitable d’Apertus (règles + similarité seulement)",
    ],
    [/^pre-filter rejected despite/, () => "préfiltre rejeté malgré des indices Suva/LAA"],
    [/^re-tiered by a lawyer$/, () => "niveau modifié par un·e juriste"],
  ],
};

export const REL_TEXT: Record<UiLanguage, RelText> = { en, de, fr };

/** Backend edge-case flags come in English; show them in the interface language when known. */
export function translateFlag(flag: string, L: RelText): string {
  for (const [pattern, render] of L.flags) {
    const m = flag.match(pattern);
    if (m) return render(m);
  }
  return flag;
}
