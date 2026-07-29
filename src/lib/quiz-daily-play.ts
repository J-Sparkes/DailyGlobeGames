import { getDateSeed } from "@/lib/daily-seed";
import { isUnlimitedPlaysEnabled } from "@/lib/daily-play";

const STORAGE_KEY = "geography-game-quiz-daily-v1";

export type QuizAnswerRecord = {
  questionId: string;
  choiceIndex: number;
  correct: boolean;
};

export interface QuizDailyProgress {
  date: string;
  score: number;
  currentQuestionIndex: number;
  answers: QuizAnswerRecord[];
  gameMode: "daily" | "bonus";
  dailyCorrect: number;
}

export interface CompletedQuizResult {
  date: string;
  score: number;
  won: boolean;
  dailyCorrect: number;
  bonusCorrect: boolean | null;
  answers: QuizAnswerRecord[];
}

interface QuizStorage {
  progress?: QuizDailyProgress;
  completed?: CompletedQuizResult;
}

function readStorage(): QuizStorage {
  if (typeof window === "undefined") return {};

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as QuizStorage;
  } catch {
    return {};
  }
}

function writeStorage(data: QuizStorage): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function isModernProgress(
  progress: QuizDailyProgress | Record<string, unknown>,
): progress is QuizDailyProgress {
  return Array.isArray((progress as QuizDailyProgress).answers);
}

function isModernCompleted(
  completed: CompletedQuizResult | Record<string, unknown>,
): completed is CompletedQuizResult {
  return typeof (completed as CompletedQuizResult).dailyCorrect === "number";
}

export function getQuizCompletedForDate(
  date: string = getDateSeed(),
): CompletedQuizResult | null {
  if (isUnlimitedPlaysEnabled()) return null;

  const { completed } = readStorage();
  if (!completed || completed.date !== date) return null;
  if (!isModernCompleted(completed)) return null;
  return completed;
}

export function getQuizCompletedForToday(): CompletedQuizResult | null {
  return getQuizCompletedForDate(getDateSeed());
}

export function getQuizProgressForDate(
  date: string = getDateSeed(),
): QuizDailyProgress | null {
  if (isUnlimitedPlaysEnabled()) return null;

  const { progress } = readStorage();
  if (!progress || progress.date !== date) return null;
  if (!isModernProgress(progress)) return null;
  return progress;
}

export function getQuizProgressForToday(): QuizDailyProgress | null {
  return getQuizProgressForDate(getDateSeed());
}

export function saveQuizProgress(progress: QuizDailyProgress): void {
  if (isUnlimitedPlaysEnabled()) return;

  const storage = readStorage();
  if (storage.completed?.date === progress.date) return;

  writeStorage({
    ...storage,
    progress,
  });
}

export function saveQuizCompletedResult(result: CompletedQuizResult): void {
  if (isUnlimitedPlaysEnabled()) return;

  writeStorage({
    completed: result,
    progress: undefined,
  });
}

export function clearQuizDailyStorage(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
}

/** @deprecated Use saveQuizCompletedResult */
export function saveQuizCompleted(score: number, date: string = getDateSeed()): void {
  saveQuizCompletedResult({
    date,
    score,
    won: true,
    dailyCorrect: 5,
    bonusCorrect: null,
    answers: [],
  });
}
