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

// Order matters: the specific 429 causes come before the general one, and status codes are
// matched as "failed with NNN" so numbers elsewhere in a message ("position 513") don't count.
const RULES: { test: RegExp; reason: string; advice: string }[] = [
  {
    test: /free-models-per-day/i,
    reason: "Today's free AI requests are used up.",
    advice: "They reset at midnight UTC. Adding credit on OpenRouter raises the daily limit."
  },
  {
    test: /free-models-per-min/i,
    reason: "Too many papers were sent in the last minute.",
    advice: "Try again in a minute."
  },
  {
    test: /failed with 429\b.*(upstream|provider|capacity)/i,
    reason: "The AI model is overloaded at its provider right now.",
    advice: "Try again in a few minutes, or whoever runs Prashna can switch to another model."
  },
  {
    test: /failed with 429\b|rate.?limit|too many requests/i,
    reason: "The AI service is busy right now.",
    advice: "Try again in a minute."
  },
  {
    test: /failed with 402\b|insufficient credit|out of credit/i,
    reason: "The AI service account has run out of credit.",
    advice: "Whoever runs Prashna needs to add credit, then try again."
  },
  {
    test: /failed with 40[13]\b|api key|unauthori[sz]ed|forbidden/i,
    reason: "The AI service turned down Prashna's key.",
    advice: "Whoever runs Prashna needs to check the key in its settings."
  },
  {
    test: /failed with 404\b|no endpoints|model .*not (found|available)/i,
    reason: "The AI model Prashna is set to use isn't available.",
    advice: "Whoever runs Prashna needs to pick another model."
  },
  {
    test: /failed with 5\d\d\b/,
    reason: "The AI service had a problem on its side.",
    advice: "Try again in a few minutes."
  },
  {
    test: /could not reach|fetch failed|econn|etimedout|timed? ?out|network|socket hang up/i,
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
