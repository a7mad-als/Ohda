import { useState } from "react";
import { LoaderCircle, Sparkles } from "lucide-react";
import { ARBITER_LABEL, confidenceLabel, decisionTitle, requestArbiterRecommendation, rulesRecommendation, type ArbiterRecommendation } from "@/lib/arbiter";
import type { DealMessage, OhdaDeal, OhdaSession } from "@/lib/ohda-data";

type Props = {
  deal: OhdaDeal;
  messages: DealMessage[];
  evidenceCount: number;
  session: OhdaSession;
  busy: boolean;
  onApprove: (decision: "buyer" | "seller", recommendation: ArbiterRecommendation) => void;
};

/**
 * Decision support for an admin. Shows which arbiter produced the
 * recommendation; approving it is always a human action.
 */
export function ArbiterPanel({ deal, messages, evidenceCount, session, busy, onApprove }: Props) {
  const [remote, setRemote] = useState<ArbiterRecommendation | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const rec = remote ?? rulesRecommendation(deal, messages, evidenceCount);

  async function ask() {
    setAsking(true); setError("");
    try { setRemote(await requestArbiterRecommendation(session, deal.id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "تعذر الوصول للمحكّم."); }
    finally { setAsking(false); }
  }

  return <div className={`judge-panel judge-${rec.decision}`} aria-live="polite">
    <div className="judge-head">
      <span className="judge-badge">المحكّم</span>
      <span className={`arbiter-kind kind-${rec.kind}`}>{ARBITER_LABEL[rec.kind]}</span>
      <strong>{decisionTitle(rec.decision)}</strong>
      <small className="arbiter-confidence">درجة الثقة: {confidenceLabel(rec.confidence)} ({Math.round(rec.confidence * 100)}٪)</small>
    </div>
    <p>{rec.summary}</p>
    <ul>{rec.factors.map((factor) => <li key={factor.text} className={factor.favors === "buyer" ? "pro-buyer" : factor.favors === "seller" ? "pro-seller" : ""}>
      <span>{factor.favors === "buyer" ? "لصالح المشتري" : factor.favors === "seller" ? "لصالح البائع" : "محايد"}</span>
      <em className="sr-only">الوزن</em>{factor.text}<b className="arbiter-weight" dir="ltr">{factor.weight > 0 ? `+${factor.weight}` : factor.weight}</b>
    </li>)}</ul>
    {rec.missingEvidence.length > 0 && <p className="arbiter-note">أدلة تساعد على القرار: {rec.missingEvidence.join("، ")}</p>}
    {rec.aiError && <p className="arbiter-note">{rec.aiError}</p>}
    {remote && remote.kind === "rules" && remote.aiAvailable === false && <p className="arbiter-note">الذكاء الاصطناعي غير مفعّل على الخادم، فهذه توصية القواعد.</p>}
    {error && <p className="arbiter-note" role="alert">{error}</p>}
    <div className="arbiter-actions">
      {rec.kind !== "ai" && <button type="button" className="button button-secondary" disabled={asking || busy} onClick={() => void ask()}>{asking ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />} اطلب توصية الذكاء الاصطناعي</button>}
      {rec.decision !== "review" && <button type="button" className="button button-primary" disabled={busy || asking} onClick={() => onApprove(rec.decision as "buyer" | "seller", rec)}>اعتماد التوصية (قرار بشري)</button>}
    </div>
    <p className="arbiter-note">التوصية للمساعدة فقط. القرار النهائي وتحريك المبلغ يعتمده المحكّم البشري.</p>
  </div>;
}
