"use client";

import { useEffect, useState } from "react";
import { categoryLabel } from "@/lib/daily-quiz";

export function GameOverlay({
  question,
  questionLabel,
  score,
  correctCount,
  totalDaily,
  disabled = false,
  onAnswer,
}) {
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    setFeedback(null);
  }, [question?.id]);

  if (!question) return null;

  const current = question;
  const category = current.category;

  const handleChoice = (choiceIndex) => {
    if (disabled || feedback) return;

    const correct = choiceIndex === current.answerIndex;
    setFeedback({ choiceIndex, correct });
    onAnswer?.(choiceIndex, correct);
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      <div className="pointer-events-auto fixed inset-x-0 bottom-0 z-20 px-3 pb-[max(0.75rem,var(--safe-bottom))] pl-[max(0.75rem,var(--safe-left))] pr-[max(0.75rem,var(--safe-right))] md:absolute md:inset-x-auto md:bottom-auto md:right-3 md:top-1/2 md:w-[min(100%,24rem)] md:-translate-y-1/2 md:px-0 md:pb-0">
        <div className="rounded-2xl border border-white/10 bg-[rgba(8,12,18,0.72)] p-4 shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl md:rounded-3xl md:p-5">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ui-text-muted)]">
                Score
              </p>
              <p className="font-stat text-2xl font-semibold leading-none text-[var(--ui-text-primary)]">
                {score.toLocaleString()}
              </p>
            </div>
            <div className="text-right">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ui-text-muted)]">
                Correct
              </p>
              <p className="font-stat text-lg font-semibold tabular-nums text-[var(--ui-text-primary)]">
                {correctCount}/{totalDaily}
              </p>
            </div>
          </div>

          <div className="mb-4 rounded-xl border border-white/8 bg-white/5 px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ui-accent-warm)]">
              {questionLabel}
              <span className="text-[var(--ui-text-muted)]">
                {" "}
                · {categoryLabel(category)}
              </span>
            </p>
            <p className="mt-2 text-base leading-relaxed text-[var(--ui-text-primary)] md:text-[1.05rem]">
              {current.prompt}
            </p>
          </div>

          <div
            className="flex flex-col gap-2"
            role="group"
            aria-label="Answer choices"
          >
            {current.choices.map((choice, index) => {
              const isSelected = feedback?.choiceIndex === index;
              const isAnswer = index === current.answerIndex;
              let style =
                "border-white/10 bg-[rgba(255,255,255,0.04)] text-[var(--ui-text-primary)] hover:bg-white/8";

              if (feedback) {
                if (isAnswer) {
                  style =
                    "border-emerald-400/45 bg-emerald-500/20 text-emerald-50";
                } else if (isSelected) {
                  style = "border-red-400/40 bg-red-500/15 text-red-100";
                } else {
                  style =
                    "border-white/5 bg-white/[0.02] text-[var(--ui-text-muted)] opacity-70";
                }
              }

              return (
                <button
                  key={`${current.id}-${choice}`}
                  type="button"
                  disabled={disabled || Boolean(feedback)}
                  onClick={() => handleChoice(index)}
                  className={`touch-target w-full rounded-xl border px-4 py-3 text-left text-sm font-medium transition disabled:cursor-default ${style}`}
                  aria-pressed={isSelected}
                >
                  {choice}
                </button>
              );
            })}
          </div>

          {feedback && (
            <p
              className="mt-3 text-center text-xs font-medium text-[var(--ui-text-muted)]"
              role="status"
              aria-live="polite"
            >
              {feedback.correct ? "Correct." : "Not this time."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
