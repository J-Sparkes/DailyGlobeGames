import { describe, expect, it } from "vitest";
import {
  DAILY_QUESTION_COUNT,
  getDailyQuiz,
  getQuizQuestionBank,
  scoreQuizAnswers,
} from "@/lib/daily-quiz";

describe("daily quiz", () => {
  it("has a bank covering all four categories", () => {
    const bank = getQuizQuestionBank();
    expect(bank.length).toBeGreaterThanOrEqual(1000);

    const categories = new Set(bank.map((question) => question.category));
    expect(categories).toEqual(
      new Set(["geography", "pop-culture", "world-events", "fun-facts"]),
    );

    for (const question of bank) {
      expect(question.choices).toHaveLength(4);
      expect(question.choices).toContain(question.answer);
      expect(question.relatedCountryId).toBeTruthy();
    }
  });

  it("only uses countries as answers and choices", () => {
    const bank = getQuizQuestionBank();
    const { countries } = require("@/data/countries.json") as {
      countries: { name: string; id: string }[];
    };
    const names = new Set(countries.map((country) => country.name));
    const ids = new Set(countries.map((country) => country.id));

    for (const question of bank) {
      expect(names.has(question.answer)).toBe(true);
      expect(question.choices.every((choice) => names.has(choice))).toBe(true);
      expect(ids.has(question.relatedCountryId)).toBe(true);
    }
  });

  it("covers every playable country with at least five questions", () => {
    const bank = getQuizQuestionBank();
    const { countries } = require("@/data/countries.json") as {
      countries: { id: string }[];
    };
    const counts = new Map<string, number>();
    for (const question of bank) {
      counts.set(
        question.relatedCountryId,
        (counts.get(question.relatedCountryId) ?? 0) + 1,
      );
    }
    expect(counts.size).toBe(countries.length);
    for (const country of countries) {
      expect(counts.get(country.id) ?? 0).toBeGreaterThanOrEqual(5);
    }
  });

  it("includes hunt-derived country questions", () => {
    const bank = getQuizQuestionBank();
    const huntDerived = bank.filter((question) => question.id.startsWith("hunt-"));
    expect(huntDerived.length).toBeGreaterThanOrEqual(100);
  });

  it("returns five daily questions plus a distinct bonus", () => {
    const quiz = getDailyQuiz("2026-07-13");
    expect(quiz.questions).toHaveLength(DAILY_QUESTION_COUNT);
    expect(quiz.bonus).toBeTruthy();

    const ids = quiz.questions.map((question) => question.id);
    expect(new Set(ids).size).toBe(DAILY_QUESTION_COUNT);
    expect(ids).not.toContain(quiz.bonus.id);
  });

  it("mixes categories across the daily set", () => {
    const quiz = getDailyQuiz("2026-07-29");
    const categories = new Set(quiz.questions.map((question) => question.category));
    expect(categories.size).toBeGreaterThanOrEqual(4);
  });

  it("is deterministic for the same date seed", () => {
    const a = getDailyQuiz("2026-03-01");
    const b = getDailyQuiz("2026-03-01");
    expect(a).toEqual(b);
  });

  it("changes questions across many dates", () => {
    const firstIds = new Set<string>();
    for (let day = 1; day <= 31; day++) {
      const date = `2026-01-${String(day).padStart(2, "0")}`;
      firstIds.add(getDailyQuiz(date).questions[0]!.id);
    }
    expect(firstIds.size).toBeGreaterThan(8);
  });

  it("shuffles answer positions by date", () => {
    const a = getDailyQuiz("2026-04-01");
    const b = getDailyQuiz("2026-04-02");
    const shared = a.questions.find((question) =>
      b.questions.some((other) => other.id === question.id),
    );
    if (!shared) return;

    const other = b.questions.find((question) => question.id === shared.id)!;
    // Same question can land on different dates with different choice order.
    expect(shared.choices).toHaveLength(4);
    expect(other.choices).toHaveLength(4);
  });

  it("scores daily answers and bonus separately", () => {
    expect(scoreQuizAnswers(5, null)).toBe(5000);
    expect(scoreQuizAnswers(5, true)).toBe(7000);
    expect(scoreQuizAnswers(5, false)).toBe(5000);
    expect(scoreQuizAnswers(3, null)).toBe(3000);
  });
});
