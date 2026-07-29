"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DAILY_QUESTION_COUNT,
  scoreQuizAnswers,
} from "@/lib/daily-quiz";
import { getDateSeed } from "@/lib/daily-seed";
import { isUnlimitedPlaysEnabled } from "@/lib/daily-play";
import {
  getQuizCompletedForDate,
  getQuizProgressForDate,
  saveQuizProgress,
  type QuizAnswerRecord,
} from "@/lib/quiz-daily-play";

export type QuizGameState = "playing" | "won" | "lost";

type QuizState = {
  score: number;
  currentQuestionIndex: number;
  answers: QuizAnswerRecord[];
  gameMode: "daily" | "bonus";
  dailyCorrect: number;
  bonusCorrect: boolean | null;
  gameState: QuizGameState;
};

const DEFAULT_STATE: QuizState = {
  score: 0,
  currentQuestionIndex: 0,
  answers: [],
  gameMode: "daily",
  dailyCorrect: 0,
  bonusCorrect: null,
  gameState: "playing",
};

function readStoredState(): QuizState {
  if (typeof window === "undefined") return DEFAULT_STATE;

  const date = getDateSeed();

  if (!isUnlimitedPlaysEnabled()) {
    const completed = getQuizCompletedForDate(date);
    if (completed) {
      return {
        score: completed.score,
        currentQuestionIndex: completed.answers.length,
        answers: [...completed.answers],
        gameMode: "daily",
        dailyCorrect: completed.dailyCorrect,
        bonusCorrect: completed.bonusCorrect,
        gameState: completed.won ? "won" : "lost",
      };
    }

    const progress = getQuizProgressForDate(date);
    if (progress) {
      return {
        score: progress.score,
        currentQuestionIndex: progress.currentQuestionIndex,
        answers: [...progress.answers],
        gameMode: progress.gameMode,
        dailyCorrect: progress.dailyCorrect,
        bonusCorrect: null,
        gameState: "playing",
      };
    }
  }

  return DEFAULT_STATE;
}

export function useQuizGame() {
  const [state, setState] = useState(readStoredState);
  const [locked, setLocked] = useState(() => {
    if (typeof window === "undefined" || isUnlimitedPlaysEnabled()) return false;
    return Boolean(getQuizCompletedForDate(getDateSeed()));
  });

  useEffect(() => {
    if (locked || state.gameState !== "playing" || isUnlimitedPlaysEnabled()) {
      return;
    }

    saveQuizProgress({
      date: getDateSeed(),
      score: state.score,
      currentQuestionIndex: state.currentQuestionIndex,
      answers: state.answers,
      gameMode: state.gameMode,
      dailyCorrect: state.dailyCorrect,
    });
  }, [locked, state]);

  const answerQuestion = useCallback(
    (questionId: string, choiceIndex: number, isCorrect: boolean) => {
      if (locked) return;

      setState((previous) => {
        if (previous.gameState !== "playing") return previous;
        if (previous.answers.some((answer) => answer.questionId === questionId)) {
          return previous;
        }

        const nextAnswers: QuizAnswerRecord[] = [
          ...previous.answers,
          { questionId, choiceIndex, correct: isCorrect },
        ];

        if (previous.gameMode === "daily") {
          const dailyCorrect = previous.dailyCorrect + (isCorrect ? 1 : 0);
          const answeredCount = nextAnswers.length;
          const dailyComplete = answeredCount >= DAILY_QUESTION_COUNT;

          if (!dailyComplete) {
            return {
              ...previous,
              answers: nextAnswers,
              dailyCorrect,
              currentQuestionIndex: answeredCount,
              score: scoreQuizAnswers(dailyCorrect, null),
            };
          }

          const perfect = dailyCorrect === DAILY_QUESTION_COUNT;
          if (perfect) {
            return {
              ...previous,
              answers: nextAnswers,
              dailyCorrect,
              currentQuestionIndex: 0,
              gameMode: "bonus",
              score: scoreQuizAnswers(dailyCorrect, null),
            };
          }

          return {
            ...previous,
            answers: nextAnswers,
            dailyCorrect,
            currentQuestionIndex: answeredCount,
            score: scoreQuizAnswers(dailyCorrect, null),
            gameState: "lost",
          };
        }

        const bonusCorrect = isCorrect;
        return {
          ...previous,
          answers: nextAnswers,
          bonusCorrect,
          score: scoreQuizAnswers(previous.dailyCorrect, bonusCorrect),
          gameState: "won",
        };
      });
    },
    [locked],
  );

  const resetForUnlimitedReplay = useCallback(() => {
    setLocked(false);
    setState(DEFAULT_STATE);
  }, []);

  return {
    score: state.score,
    currentQuestionIndex: state.currentQuestionIndex,
    answers: state.answers,
    gameMode: state.gameMode,
    dailyCorrect: state.dailyCorrect,
    bonusCorrect: state.bonusCorrect,
    gameState: state.gameState,
    locked,
    answerQuestion,
    resetForUnlimitedReplay,
  };
}

/** @deprecated Prefer useQuizGame */
export const useGeographyGame = useQuizGame;
