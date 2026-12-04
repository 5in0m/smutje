// Cost of AI calls in whole micro-dollars and the monthly budget check; never sums floating point (ADR-005, ADR-029).

/** Price per token in dollars as text (`'0.0000001'`) → micro-dollars per million tokens (`100000`). */
export function priceToMicroPerMTok(usdPerToken: string): number | undefined {
  if (usdPerToken.trim() === '') return undefined;
  const value = Number(usdPerToken);
  if (!Number.isFinite(value) || value < 0) return undefined;
  return Math.round(value * 1e12);
}

export function costFromTokens(
  inputTokens: number,
  outputTokens: number,
  model: { inputMicroUsdPerMTok: number; outputMicroUsdPerMTok: number },
): number {
  return Math.round(
    (inputTokens * model.inputMicroUsdPerMTok + outputTokens * model.outputMicroUsdPerMTok) /
      1_000_000,
  );
}

export function usdToMicro(usd: number): number {
  return Math.round(usd * 1e6);
}

/** 1 $ counts as 1 €; a budget of 0 means the AI is off. */
export function budgetReached(spentMicroUsd: number, budgetEur: number): boolean {
  return budgetEur === 0 || spentMicroUsd >= Math.round(budgetEur * 1_000_000);
}

/** `2026-11-21T…` → `2026-11`. */
export function monthOf(nowIso: string): string {
  return nowIso.slice(0, 7);
}
