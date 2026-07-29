"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GameOverlay } from "@/components/game/GameOverlay";
import {
  GameResultOverlay,
  HudAnchor,
  HudLayer,
  HudSpacer,
  HudTopChrome,
} from "@/components/game/GameHud";
import { ModeSwitcher } from "@/components/game/ModeSwitcher";
import { QuizDailyResult } from "@/components/game/QuizDailyResult";
import { GameMenu } from "@/components/menu/GameMenu";
import { TriviaGlobe } from "@/components/map/TriviaGlobe";
import {
  DAILY_QUESTION_COUNT,
  getDailyQuiz,
} from "@/lib/daily-quiz";
import { isUnlimitedPlaysEnabled } from "@/lib/daily-play";
import {
  clearQuizDailyStorage,
  getQuizCompletedForDate,
  saveQuizCompletedResult,
} from "@/lib/quiz-daily-play";
import { appendGuestQuizHistory } from "@/lib/guest-history";
import { notifyRetentionUpdate, recordDailyComplete } from "@/lib/retention-events";
import { useDailyDate } from "@/lib/use-daily-date";
import { useDailyDateRollover } from "@/lib/use-daily-date-rollover";
import { useQuizGame } from "@/lib/useQuizGame";
import { useRetention } from "@/lib/use-retention";
import { unCountryById } from "@/lib/un-countries";

const FEEDBACK_MS = 900;

export default function App() {
  const {
    score,
    currentQuestionIndex,
    answers,
    gameMode,
    dailyCorrect,
    bonusCorrect,
    gameState,
    locked,
    answerQuestion,
    resetForUnlimitedReplay,
  } = useQuizGame();

  const dateSeed = useDailyDate();
  const { calendarStreak } = useRetention();
  const dateStale = useDailyDateRollover(dateSeed);
  const unlimited = isUnlimitedPlaysEnabled();

  const [cameraTarget, setCameraTarget] = useState(null);
  const [successCountryId, setSuccessCountryId] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [resultsDismissed, setResultsDismissed] = useState(false);
  const [completedResult, setCompletedResult] = useState(null);
  const [freshComplete, setFreshComplete] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [awaitingAdvance, setAwaitingAdvance] = useState(false);
  const savedResultRef = useRef(false);
  const advanceTimerRef = useRef(null);

  const quiz = useMemo(() => getDailyQuiz(dateSeed), [dateSeed]);

  const currentQuestion = useMemo(() => {
    if (gameMode === "bonus") return quiz.bonus;
    return quiz.questions[currentQuestionIndex] ?? null;
  }, [currentQuestionIndex, gameMode, quiz]);

  const isPlaying =
    gameState === "playing" && !locked && !completedResult && !awaitingAdvance;
  const showResultOverlay = Boolean(completedResult) && !resultsDismissed;

  const quizPrompt = useMemo(() => {
    if (!isPlaying && !awaitingAdvance) return undefined;
    if (gameMode === "bonus") return "Perfect run — bonus question.";
    return "Five questions. Nail them all for a bonus.";
  }, [awaitingAdvance, gameMode, isPlaying]);

  const questionMeta = useMemo(() => {
    if ((!isPlaying && !awaitingAdvance) || !currentQuestion) return undefined;
    if (gameMode === "bonus") return "Bonus question";
    return `Question ${Math.min(currentQuestionIndex + 1, DAILY_QUESTION_COUNT)} of ${DAILY_QUESTION_COUNT}`;
  }, [
    awaitingAdvance,
    currentQuestion,
    currentQuestionIndex,
    gameMode,
    isPlaying,
  ]);

  useEffect(() => {
    savedResultRef.current = false;
    setResultsDismissed(false);
    setFreshComplete(false);
    setAwaitingAdvance(false);
    setSuccessCountryId(null);
    setCameraTarget(null);

    const completed = getQuizCompletedForDate(dateSeed);
    setCompletedResult(completed);
    setInitialized(true);
  }, [dateSeed]);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current) {
        window.clearTimeout(advanceTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!initialized || locked || savedResultRef.current) return;
    if (gameState !== "won" && gameState !== "lost") return;

    const result = {
      date: dateSeed,
      score,
      won: gameState === "won" || dailyCorrect === DAILY_QUESTION_COUNT,
      dailyCorrect,
      bonusCorrect,
      answers,
    };

    savedResultRef.current = true;
    saveQuizCompletedResult(result);
    appendGuestQuizHistory(dateSeed, score);
    recordDailyComplete("quiz", score);
    notifyRetentionUpdate();
    setCompletedResult(result);
    setFreshComplete(true);
    setResultsDismissed(false);
    setAwaitingAdvance(false);
  }, [
    answers,
    bonusCorrect,
    dailyCorrect,
    dateSeed,
    gameState,
    initialized,
    locked,
    score,
  ]);

  const focusCountry = useCallback((countryId) => {
    if (!countryId) return;
    const un = unCountryById.get(countryId);
    if (!un) return;

    setSuccessCountryId(countryId);
    setCameraTarget({
      lat: un.lat,
      lng: un.lng,
      token: Date.now(),
      durationMs: 1200,
    });
  }, []);

  const handlePlayAgain = useCallback(() => {
    clearQuizDailyStorage();
    savedResultRef.current = false;
    setCompletedResult(null);
    setFreshComplete(false);
    setResultsDismissed(false);
    setAwaitingAdvance(false);
    setSuccessCountryId(null);
    resetForUnlimitedReplay();
  }, [resetForUnlimitedReplay]);

  const onAnswer = useCallback(
    (choiceIndex, isCorrect) => {
      if (!currentQuestion || awaitingAdvance) return;

      const question = currentQuestion;
      setAwaitingAdvance(true);

      if (isCorrect && question.relatedCountryId) {
        focusCountry(question.relatedCountryId);
      }

      if (advanceTimerRef.current) {
        window.clearTimeout(advanceTimerRef.current);
      }
      // Keep the answered question on screen for feedback, then commit.
      advanceTimerRef.current = window.setTimeout(() => {
        answerQuestion(question.id, choiceIndex, isCorrect);
        setAwaitingAdvance(false);
      }, FEEDBACK_MS);
    },
    [answerQuestion, awaitingAdvance, currentQuestion, focusCountry],
  );

  return (
    <div className="relative h-full w-full pointer-events-none">
      <TriviaGlobe
        pins={[]}
        cameraTarget={cameraTarget}
        successCountryId={successCountryId}
        interactive
        isActive
      />

      <GameMenu open={menuOpen} onClose={() => setMenuOpen(false)} />

      <HudLayer>
        <HudAnchor position="top">
          <HudTopChrome
            onMenuOpen={() => setMenuOpen(true)}
            date={initialized ? dateSeed : undefined}
            stat={{
              label: "Score",
              value: completedResult?.score ?? score,
            }}
            secondaryStat={{
              label: "Day streak",
              value: calendarStreak.current,
            }}
            prompt={
              completedResult
                ? "You've played today's quiz."
                : quizPrompt
            }
            meta={questionMeta}
            dateStale={dateStale}
            onDateRefresh={() => window.location.reload()}
            modeSwitcher={<ModeSwitcher />}
          />
        </HudAnchor>

        <HudSpacer />

        {(isPlaying || awaitingAdvance) && currentQuestion && (
          <GameOverlay
            question={currentQuestion}
            questionLabel={
              gameMode === "bonus"
                ? "Bonus"
                : `Question ${currentQuestionIndex + 1} of ${DAILY_QUESTION_COUNT}`
            }
            score={score}
            correctCount={dailyCorrect}
            totalDaily={DAILY_QUESTION_COUNT}
            disabled={awaitingAdvance}
            onAnswer={onAnswer}
          />
        )}

        {showResultOverlay && completedResult && (
          <GameResultOverlay
            label="Quiz results"
            onClose={() => setResultsDismissed(true)}
          >
            <QuizDailyResult
              result={completedResult}
              variant={freshComplete ? "complete" : "already-played"}
              layout="overlay"
              onPlayAgain={unlimited ? handlePlayAgain : undefined}
            />
          </GameResultOverlay>
        )}
      </HudLayer>
    </div>
  );
}
