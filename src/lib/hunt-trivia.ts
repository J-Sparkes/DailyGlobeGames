import countryData from "@/data/countries.json";
import curatedFacts from "@/data/hunt-country-facts.json";
import { countryById } from "@/lib/game-data";
import { getLandBorderIds } from "@/lib/country-links";
import { MAX_HUNT_GUESSES } from "@/lib/hunt-scoring";
import type { CountryDataset } from "@/types/country";

/** Same category set as daily Quiz. */
export type HuntFactCategory =
  | "geography"
  | "pop-culture"
  | "world-events"
  | "fun-facts";

export type HuntCuratedFact = {
  category: HuntFactCategory;
  text: string;
};

type CuratedEntry = string | HuntCuratedFact;

const dataset = countryData as CountryDataset;
const CURATED = curatedFacts as Record<string, CuratedEntry[]>;

const CATEGORY_ORDER: HuntFactCategory[] = [
  "geography",
  "pop-culture",
  "world-events",
  "fun-facts",
];

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
  return items;
}

function normalizeCuratedEntry(entry: CuratedEntry): HuntCuratedFact {
  if (typeof entry === "string") {
    return { category: "fun-facts", text: entry };
  }
  return entry;
}

function dedupeFacts(facts: HuntCuratedFact[]): HuntCuratedFact[] {
  const seen = new Set<string>();
  const unique: HuntCuratedFact[] = [];
  for (const fact of facts) {
    const trimmed = fact.text.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push({ category: fact.category, text: trimmed });
  }
  return unique;
}

function buildFallbackFacts(countryId: string): HuntCuratedFact[] {
  const country =
    countryById.get(countryId) ?? dataset.countries.find((c) => c.id === countryId);
  if (!country) {
    return [
      {
        category: "fun-facts",
        text: "Today's hidden nation is one of dozens of sovereign states on the globe.",
      },
      {
        category: "geography",
        text: "Every incorrect guess still narrows the search — distance is your compass.",
      },
      {
        category: "geography",
        text: "The target country has a unique shape on the map if you know where to look.",
      },
      {
        category: "geography",
        text: "Think about climate bands: tropical, temperate, or polar can rule out whole regions.",
      },
      {
        category: "geography",
        text: "Border geometry often matters more than famous cities when you're hunting blind.",
      },
    ];
  }

  const landBorders = getLandBorderIds(country);
  const name = country.name;
  const letters = name.replace(/[^a-z]/gi, "");
  const facts: HuntCuratedFact[] = [];

  if (landBorders.length === 0) {
    facts.push({
      category: "geography",
      text: "Today's mystery nation has no land borders — every edge meets the sea.",
    });
  } else if (landBorders.length === 1) {
    facts.push({
      category: "geography",
      text: "Only one other country shares a land border with the nation you're hunting.",
    });
  } else {
    facts.push({
      category: "geography",
      text: `The hidden country shares land borders with exactly ${landBorders.length} other nations.`,
    });
  }

  const wordCount = name.trim().split(/\s+/).length;
  facts.push({
    category: "fun-facts",
    text:
      wordCount === 1
        ? "Its English name is a single word."
        : `Its English name is written as ${wordCount} words in English.`,
  });

  facts.push({
    category: "fun-facts",
    text:
      letters.length <= 6
        ? "The English name is relatively short — six letters or fewer."
        : letters.length >= 12
          ? "The English name is a long one — twelve letters or more."
          : "The English name is a medium-length one — between seven and eleven letters.",
  });

  const firstChar = letters[0]?.toUpperCase() ?? "A";
  facts.push({
    category: "fun-facts",
    text:
      firstChar <= "M"
        ? "The English name starts with a letter from A through M."
        : "The English name starts with a letter from N through Z.",
  });

  const vowels = (letters.match(/[aeiou]/gi) ?? []).length;
  facts.push({
    category: "fun-facts",
    text: `The English name contains ${vowels} vowel${vowels === 1 ? "" : "s"} — no spaces counted.`,
  });

  facts.push({
    category: "geography",
    text:
      landBorders.length >= 4
        ? "It's a crossroads nation — four or more countries touch its borders."
        : "It isn't one of the world's most crowded border zones — fewer than four land neighbors.",
  });

  return dedupeFacts(facts);
}

export function getHuntCuratedFactsForCountry(
  countryId: string,
): HuntCuratedFact[] {
  const curated = (CURATED[countryId] ?? []).map(normalizeCuratedEntry);
  const merged = dedupeFacts([...curated, ...buildFallbackFacts(countryId)]);

  while (merged.length < MAX_HUNT_GUESSES) {
    merged.push({
      category: "fun-facts",
      text: "Keep using distance and direction — each guess reveals more than the miles alone.",
    });
  }

  return merged;
}

/** Plain text facts for Hunt UI / reveal copy. */
export function getHuntTriviaFactsForCountry(countryId: string): string[] {
  return getHuntCuratedFactsForCountry(countryId).map((fact) => fact.text);
}

/**
 * Prefer a mixed category order (same buckets as Quiz), then fill remaining slots.
 */
function orderFactsForDay(
  facts: HuntCuratedFact[],
  countryId: string,
  date: string,
): HuntCuratedFact[] {
  const rng = mulberry32(hashSeed(`${date}-hunt-trivia-${countryId}`));
  const remaining = [...facts];
  const picked: HuntCuratedFact[] = [];
  const usedText = new Set<string>();

  const rotatedCategories = [...CATEGORY_ORDER];
  shuffleInPlace(rotatedCategories, rng);

  for (const category of rotatedCategories) {
    if (picked.length >= MAX_HUNT_GUESSES) break;
    const matches = remaining.filter(
      (fact) => fact.category === category && !usedText.has(fact.text),
    );
    if (matches.length === 0) continue;
    shuffleInPlace(matches, rng);
    const chosen = matches[0]!;
    picked.push(chosen);
    usedText.add(chosen.text);
  }

  const leftovers = remaining.filter((fact) => !usedText.has(fact.text));
  shuffleInPlace(leftovers, rng);
  for (const fact of leftovers) {
    if (picked.length >= MAX_HUNT_GUESSES) break;
    picked.push(fact);
    usedText.add(fact.text);
  }

  while (picked.length < MAX_HUNT_GUESSES && facts[0]) {
    picked.push(facts[0]);
  }

  return picked.slice(0, MAX_HUNT_GUESSES);
}

export function getHuntTriviaFact(
  countryId: string,
  date: string,
  wrongGuessIndex: number,
): string {
  const facts = getHuntCuratedFactsForCountry(countryId);
  const ordered = orderFactsForDay(facts, countryId, date);
  const safeIndex = Math.max(0, Math.min(wrongGuessIndex, MAX_HUNT_GUESSES - 1));
  return ordered[safeIndex]?.text ?? facts[0]!.text;
}

export function getHuntCountryRevealFact(
  countryId: string,
  displayName: string,
): string {
  const facts = getHuntTriviaFactsForCountry(countryId);
  return (
    facts[0] ??
    `Today's country was ${displayName}. Every guess measured your distance from its center.`
  );
}
