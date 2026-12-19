import { judgeDispute } from "@/lib/dispute-judge";
import { getSession, type DealMessage, type OhdaDeal, type OhdaSession } from "@/lib/ohda-data";

/**
 * المحكّم — who produced a dispute recommendation.
 * - rules: the transparent rule engine (decision support, always available)
 * - ai:    an AI model read the deal, dispute, evidence list and chat (server-side)
 * - human: an admin / appointed arbitrator decided
 * No arbiter moves money. A human approves every decision.
 */
export type ArbiterKind = "rules" | "ai" | "human";
export type ArbiterDecision = "buyer" | "seller" | "review";
export type ArbiterFactor = { text: string; weight: number; favors: "buyer" | "seller" | "neutral" };

export type ArbiterRecommendation = {
  kind: ArbiterKind;
  model?: string;
  decision: ArbiterDecision;
  confidence: number; // 0..1
  factors: ArbiterFactor[];
  summary: string;
  missingEvidence: string[];
  aiError?: string;
  aiAvailable?: boolean;
};

export const ARBITER_LABEL: Record<ArbiterKind, string> = {
  rules: "قواعد",
  ai: "ذكاء اصطناعي",
  human: "محكّم بشري",
};

export function decisionTitle(decision: ArbiterDecision): string {
  return decision === "buyer" ? "التوصية: إرجاع المبلغ للمشتري" : decision === "seller" ? "التوصية: صرف المبلغ للبائع" : "التوصية: يحتاج أدلة إضافية";
}

export function confidenceLabel(confidence: number): string {
  return confidence >= 0.75 ? "عالية" : confidence >= 0.5 ? "متوسطة" : "منخفضة";
}

/** Local rule-based recommendation (instant, no network). */
export function rulesRecommendation(deal: OhdaDeal, messages: DealMessage[], evidenceCount?: number): ArbiterRecommendation {
  const verdict = judgeDispute(deal, messages, evidenceCount);
  return {
    kind: "rules",
    decision: verdict.decision,
    confidence: verdict.decision === "review" ? 0.3 : verdict.confidence === "عالية" ? 0.8 : 0.6,
    factors: verdict.factors.map((f) => ({ ...f, favors: f.weight > 0 ? "buyer" : f.weight < 0 ? "seller" : "neutral" })),
    summary: verdict.summary,
    missingEvidence: [],
  };
}

/** Ask the server arbiter (AI when configured, otherwise rules). Admin only. */
export async function requestArbiterRecommendation(session: OhdaSession, dealId: string): Promise<ArbiterRecommendation> {
  const current = (await getSession()) ?? session;
  const response = await fetch("/api/arbiter/recommend", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${current.access_token}` },
    body: JSON.stringify({ dealId }),
  });
  const body = (await response.json().catch(() => null)) as (ArbiterRecommendation & { error?: string }) | null;
  if (!response.ok || !body) throw new Error(body?.error || "تعذر الوصول للمحكّم.");
  return body;
}
