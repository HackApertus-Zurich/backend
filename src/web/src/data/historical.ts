import records from "./records.json";

export type Language = "de" | "fr";
export type Status = "Pending" | "Agreed" | "To Study";
export type Decision = {
  id: string;
  title: string;
  sourceTitle: string | null;
  de: string[];
  fr: string[];
  url: string | null;
  decisionDate: string | null;
  publicationDate: string | null;
  score: number;
  reason: string;
};

const topics: Record<string, [string, string?]> = {
  "4A_106/2025": ["Notice period for changing occupations"],
  "8C_129/2025": ["Accident insurance coverage for cleaning work"],
  "8C_135/2025": ["Comparing earnings using statistical wage tables"],
  "8C_145/2025": ["Right to a public hearing"],
  "8C_154/2025": ["Secondary employment in pre-injury earnings"],
  "8C_172/2025": [
    "Causation after a slip and knee injury",
    "The case examines whether a meniscus tear remained attributable to the accident.",
  ],
  "8C_176/2025": ["Pay and expenses during a training placement"],
  "8C_177/2025": [
    "Sagittal band injury under accident insurance law",
    "The summary examines whether the damaged tissue falls within the statutory list of accident-like injuries.",
  ],
  "8C_178/2025": ["Insured earnings for a director and shareholder"],
  "8C_179/2025": [
    "Delayed reporting after a fall",
    "The court considered whether a knee injury reported nearly three years later was linked to the fall.",
  ],
  "8C_180/2025": ["Medical evidence and proof of an accident"],
  "8C_184/2025": ["Information duties in early disability detection"],
  "8C_185/2025": ["Extra laundry and need for assistance"],
  "8C_21/2025": ["Toluene poisoning and occupational disease"],
  "8C_223/2025": ["Hypothetical career progression after an accident"],
  "8C_224/2025": ["Hip symptoms and accident-like injury"],
  "8C_241/2025": ["Credibility of reported functional limitations"],
  "8C_275/2025": ["Ending benefits after ankle and back injuries"],
  "8C_311/2025": [
    "Causation after a motorway chain collision",
    "The court examined accident severity and adequate causation following a multi-vehicle collision.",
  ],
  "8C_313/2024": ["Comparison periods for pension revision"],
  "8C_314/2025": ["Eligibility for a helplessness allowance"],
  "8C_318/2025": ["Timing of an objection to an insurer’s decision"],
  "8C_330/2025": ["Occupational skill level in wage statistics"],
  "8C_334/2025": ["Benefits after a fall onto the shoulder"],
  "8C_348/2025": ["Assessment after two head injuries"],
  "8C_351/2025": ["Psychological symptoms and adequate causation"],
  "8C_356/2025": ["Injuries in a forklift accident"],
  "8C_366/2024": ["Injury to a reconstructed cruciate ligament"],
  "8C_368/2025": ["Reconsidering benefits after later surgery"],
  "8C_399/2025": ["Accident pension during pretrial detention"],
  "8C_44/2025": ["Standing of a social welfare authority"],
  "8C_450/2025": ["Unsigned answers in a medical assessment"],
  "8C_455/2025": ["Suspension of deadlines for interim measures"],
  "8C_458/2025": ["Standing to challenge an assigned insurance risk"],
  "8C_498/2024": ["Audio records and the weight of expert reports"],
  "8C_508/2025": [
    "Future deterioration after an e-bike collision",
    "The case examines when likely deterioration affects an integrity compensation award.",
  ],
  "8C_517/2024": ["Capacity of judgment and accident coverage"],
  "8C_525/2025": ["Pension revision after a rockfall injury"],
  "8C_531/2025": ["Evidence of helplessness in daily activities"],
  "8C_535/2024": ["Home working and earning capacity"],
  "8C_607/2024": ["Scope of review when deciding an objection"],
  "8C_613/2025": ["Waiver of repayment of accident benefits"],
  "8C_626/2024": ["Home care allowances under accident insurance"],
  "8C_62/2025": ["Later symptoms after a 2022 accident"],
  "8C_656/2024": ["Ankle injury and integrity compensation"],
  "8C_676/2024": ["Choosing wage tables after a career change"],
  "8C_687/2024": ["Reassessing benefits after a second insured accident"],
  "8C_719/2024": ["Reference wages in disability assessment"],
  "8C_720/2024": ["Dental costs within an insurer’s decision"],
  "8C_72/2025": [
    "When does a fall justify ongoing benefits?",
    "The case examines ongoing accident benefits and adequate causation after a 3.5-metre fall.",
  ],
  "8C_78/2025": [
    "Shoulder symptoms after a second fall",
    "The court examined whether either accident contributed to the shoulder injury or whether it was mainly due to wear or disease.",
  ],
  "8C_7/2025": ["Earnings assessment after two ladder falls"],
  "9C_382/2025": ["Working capacity after chronic knee symptoms"],
  "9C_581/2024": ["Interpreters in expert medical assessments"],
  "9C_65/2025": ["Delay in a disability insurance decision"],
};

const signals = [
  {
    weight: 42,
    label: "the accident insurance statute or ordinance",
    pattern: /\b(UVG|UVV|LAA|OLAA)\b/i,
  },
  {
    weight: 28,
    label: "an accident or accident-related symptoms",
    pattern: /unfall|\baccident\w*/i,
  },
  { weight: 15, label: "Suva", pattern: /\bsuva\b/i },
  {
    weight: 15,
    label: "causation, benefit entitlement or integrity compensation",
    pattern: /Kausal|Leistungspflicht|Integritätsentschädigung|causalité|indemnité pour atteinte/i,
  },
];

export const decisions: Decision[] = records.map((record) => {
  const text = [...record.de, ...record.fr].join(" ");
  const evidence = signals.filter((signal) => signal.pattern.test(text));
  const [title, specificReason] = topics[record.id] ?? [
    `Federal Supreme Court decision ${record.id}`,
  ];
  return {
    ...record,
    title,
    score: evidence.reduce((sum, signal) => sum + signal.weight, 0),
    reason:
      specificReason ??
      (evidence.length
        ? `The supplied summary refers to ${new Intl.ListFormat("en").format(evidence.map((signal) => signal.label))}.`
        : "The supplied summary contains none of the accident-insurance signals used for this demo score."),
  };
});

export const formatDate = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(
        new Date(value),
      )
    : "Unavailable";

export function isJudgmentUrl(value: string) {
  try {
    const url = new URL(value);
    const isCourt = url.hostname === "bger.ch" || url.hostname.endsWith(".bger.ch");
    return isCourt && ["https:", "http:"].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}
