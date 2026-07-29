import quizQuestions from "@/data/quiz-questions.json";

export type QuizCategory =
  | "geography"
  | "pop-culture"
  | "world-events"
  | "fun-facts";

export type QuizQuestionSource = {
  id: string;
  category: QuizCategory;
  prompt: string;
  choices: string[];
  answer: string;
  relatedCountryId?: string;
};

export type QuizQuestion = {
  id: string;
  category: QuizCategory;
  prompt: string;
  choices: string[];
  answerIndex: number;
  relatedCountryId?: string;
};

export type DailyQuiz = {
  questions: QuizQuestion[];
  bonus: QuizQuestion;
};

export const DAILY_QUESTION_COUNT = 5;
export const POINTS_PER_CORRECT = 1000;
export const BONUS_POINTS = 2000;

const CATEGORIES: QuizCategory[] = [
  "geography",
  "pop-culture",
  "world-events",
  "fun-facts",
];

const BANK = quizQuestions as QuizQuestionSource[];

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

function prepareQuestion(
  source: QuizQuestionSource,
  dateSeed: string,
): QuizQuestion {
  const rng = mulberry32(hashSeed(`${dateSeed}:quiz-shuffle:${source.id}`));
  const choices = shuffleInPlace([...source.choices], rng);
  const answerIndex = choices.indexOf(source.answer);
  if (answerIndex < 0) {
    throw new Error(`Quiz answer missing from choices for ${source.id}`);
  }

  return {
    id: source.id,
    category: source.category,
    prompt: source.prompt,
    choices,
    answerIndex,
    relatedCountryId: source.relatedCountryId,
  };
}

function byCategory(category: QuizCategory): QuizQuestionSource[] {
  return BANK.filter((question) => question.category === category);
}

function takeUnique(
  pool: QuizQuestionSource[],
  count: number,
  rng: () => number,
  usedIds: Set<string>,
): QuizQuestionSource[] {
  const available = pool.filter((question) => !usedIds.has(question.id));
  shuffleInPlace(available, rng);
  const picked = available.slice(0, count);
  for (const question of picked) {
    usedIds.add(question.id);
  }
  return picked;
}

/** Full question bank used for daily quiz generation. */
export function getQuizQuestionBank(): QuizQuestionSource[] {
  return BANK;
}

/**
 * Deterministic daily quiz: 5 mixed-category questions + 1 bonus.
 * Bonus unlocks only when all five daily answers are correct.
 */
export function getDailyQuiz(dateSeed: string): DailyQuiz {
  if (BANK.length < DAILY_QUESTION_COUNT + 1) {
    throw new Error("Quiz question bank is too small");
  }

  for (const category of CATEGORIES) {
    if (byCategory(category).length === 0) {
      throw new Error(`Quiz bank missing category: ${category}`);
    }
  }

  const rng = mulberry32(hashSeed(`${dateSeed}:quiz-daily`));
  const usedIds = new Set<string>();
  const picked: QuizQuestionSource[] = [];

  // One from each category, then one extra from a rotating category.
  for (const category of CATEGORIES) {
    const [question] = takeUnique(byCategory(category), 1, rng, usedIds);
    if (!question) {
      throw new Error(`Not enough questions in category: ${category}`);
    }
    picked.push(question);
  }

  const extraCategory =
    CATEGORIES[Math.floor(rng() * CATEGORIES.length)] ?? "geography";
  let [extra] = takeUnique(byCategory(extraCategory), 1, rng, usedIds);
  if (!extra) {
    [extra] = takeUnique(BANK, 1, rng, usedIds);
  }
  if (!extra) {
    throw new Error("Unable to pick fifth daily quiz question");
  }
  picked.push(extra);

  shuffleInPlace(picked, rng);

  const [bonusSource] = takeUnique(BANK, 1, rng, usedIds);
  if (!bonusSource) {
    throw new Error("Unable to pick bonus quiz question");
  }

  return {
    questions: picked.map((question) => prepareQuestion(question, dateSeed)),
    bonus: prepareQuestion(bonusSource, dateSeed),
  };
}

export function scoreQuizAnswers(
  dailyCorrect: number,
  bonusCorrect: boolean | null,
): number {
  const dailyScore = Math.min(dailyCorrect, DAILY_QUESTION_COUNT) * POINTS_PER_CORRECT;
  const bonusScore = bonusCorrect ? BONUS_POINTS : 0;
  return dailyScore + bonusScore;
}

export function categoryLabel(category: QuizCategory): string {
  switch (category) {
    case "geography":
      return "Geography";
    case "pop-culture":
      return "Pop culture";
    case "world-events":
      return "World events";
    case "fun-facts":
      return "Fun fact";
    default:
      return "Quiz";
  }
}
