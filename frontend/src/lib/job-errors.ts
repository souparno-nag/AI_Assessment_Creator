/**
 * The worker reports failures in its own terms ("OpenRouter request failed with 429").
 * This says what happened in plain words and what to do next; the raw text is kept as a
 * detail line for whoever runs Prashna.
 */
export type JobErrorDescription = {
  /** What went wrong, e.g. "The AI service is busy right now." */
  reason: string;
  /** What to do about it, e.g. "Try again in a minute." */
  advice: string;
  /** The original message, unchanged. */
  detail: string;
};

const RULES: { test: RegExp; reason: string; advice: string }[] = [
  {
    test: /\b429\b|rate.?limit|too many requests/i,
    reason: "The AI service is busy right now.",
    advice: "Try again in a minute."
  },
  {
    test: /\b402\b|credit|insufficient/i,
    reason: "The AI service account has run out of credit.",
    advice: "Whoever runs Prashna needs to add credit, then try again."
  },
  {
    test: /\b40[13]\b|api key|unauthori[sz]ed|forbidden/i,
    reason: "The AI service turned down Prashna's key.",
    advice: "Whoever runs Prashna needs to check the key in its settings."
  },
  {
    test: /\b404\b|no endpoints|model .*not (found|available)/i,
    reason: "The AI model Prashna is set to use isn't available.",
    advice: "Whoever runs Prashna needs to pick another model."
  },
  {
    test: /\b5\d\d\b/,
    reason: "The AI service had a problem on its side.",
    advice: "Try again in a few minutes."
  },
  {
    test: /fetch failed|econn|etimedout|timed? ?out|network|socket hang up/i,
    reason: "Prashna couldn't reach the AI service.",
    advice: "Try again in a minute."
  },
  {
    test: /json|sections|response was empty/i,
    reason: "The AI's answer wasn't a usable question paper.",
    advice: "Try again. A new attempt usually works."
  },
  {
    test: /assignment .* not found/i,
    reason: "The server lost this paper's brief.",
    advice: "Start a new paper with the same brief."
  }
];

export function describeJobError(raw: string | null | undefined): JobErrorDescription {
  const detail = (raw ?? "").trim();
  const rule = detail ? RULES.find((item) => item.test.test(detail)) : undefined;

  return {
    reason: rule?.reason ?? "Something went wrong while writing the paper.",
    advice: rule?.advice ?? "Try again.",
    detail
  };
}
