/**
 * Rule-based arbiter (server copy).
 * Mirrors artifacts/ohda/src/lib/dispute-judge.ts so the API can always
 * return a recommendation, even with no AI provider configured. Keep the
 * two files in sync when the rules change.
 */

export type ArbiterDecision = "buyer" | "seller" | "review";
export type ArbiterFactor = { text: string; weight: number; favors: "buyer" | "seller" | "neutral" };

export type RulesDeal = {
  dispute_reason: string | null;
  delivery_method: string;
  live_buyer_approved: boolean | null;
  photo_paths: string[] | null;
  dispute_evidence_paths: string[] | null;
  buyer_id: string | null;
  seller_id: string | null;
};
export type RulesMessage = { sender_id: string; body: string };

export type RulesVerdict = {
  decision: ArbiterDecision;
  confidence: number; // 0..1
  score: number;
  factors: ArbiterFactor[];
  summary: string;
};

const ITEM_PROBLEM = /(مو مطابق|غير مطابق|مختلف|خربان|خراب|مكسور|كسر|ما يشتغل|مايشتغل|لا يعمل|عطلان|عطل|ناقص|مزيف|تقليد|مقلد|مضروب|خدش|خدوش|مستعمل واجد|غير الموصوف|غير اللي|ما وصل|مو واصل|فاضي)/;
const SELLER_ADMITS = /(آسف|اسف|أعتذر|اعتذر|معك حق|صج|أرجع لك|ارجع لك|نرجع|استرجاع|رجّع|رجع الفلوس|ما انتبهت|غلطتي|خطأ مني)/;
const BUYER_SATISFIED = /(تمام|سليم|ممتاز|زين|الحمدلله وصل|وصل وكله|شكرا|مشكور|يعطيك العافية)/;
const SELLER_DENIES = /(كان سليم|كان يشتغل|جربته|فحصته|قدامك|شفته|انت كسرته|مو مني|بعد الاستلام)/;

function favors(weight: number): ArbiterFactor["favors"] {
  return weight > 0 ? "buyer" : weight < 0 ? "seller" : "neutral";
}

export function rulesVerdict(deal: RulesDeal, messages: RulesMessage[]): RulesVerdict {
  const factors: ArbiterFactor[] = [];
  const add = (text: string, weight: number) => factors.push({ text, weight, favors: favors(weight) });
  const reason = (deal.dispute_reason ?? "").trim();
  const evidenceCount = deal.dispute_evidence_paths?.length ?? 0;
  const textOf = (id: string | null) => (id ? messages.filter((m) => m.sender_id === id).map((m) => m.body).join(" \n ") : "");
  const buyerText = textOf(deal.buyer_id);
  const sellerText = textOf(deal.seller_id);

  if (reason.length >= 15 && ITEM_PROBLEM.test(reason)) add("سبب النزاع يصف مشكلة واضحة في الغرض نفسه (عدم مطابقة أو عطل).", 2);
  else if (reason.length >= 15) add("سبب النزاع مكتوب بتفصيل، لكنه ما يحدد عيب واضح في الغرض.", 1);
  else add("سبب النزاع مختصر وما فيه تفاصيل كافية.", -1);

  if (evidenceCount >= 2) add(`المشتري أرفق ${evidenceCount} صور كأدلة.`, 2);
  else if (evidenceCount === 1) add("المشتري أرفق صورة وحدة كدليل.", 1);
  else add("ما في صور أدلة مرفقة مع النزاع.", -1);

  if (deal.delivery_method === "in_person" && deal.live_buyer_approved) add("المشتري فحص الغرض حضورياً ووافق عليه قدام البائع.", -2);
  else if (deal.delivery_method === "delivery") add("التسليم كان بالتوصيل، فالمشتري ما شاف الغرض قبل الدفع.", 1);

  if (deal.photo_paths?.length) add("البائع وثّق الغرض بصور وقت إنشاء الصفقة، ونقدر نقارن فيها.", -1);
  if (sellerText && SELLER_ADMITS.test(sellerText)) add("البائع أقر بالمشكلة أو عرض الاسترجاع في المحادثة.", 3);
  if (sellerText && SELLER_DENIES.test(sellerText)) add("البائع يؤكد إن الغرض كان سليم وقت التسليم.", -1);
  if (buyerText && BUYER_SATISFIED.test(buyerText) && !ITEM_PROBLEM.test(buyerText)) add("المشتري عبّر عن رضاه في المحادثة قبل فتح النزاع.", -2);
  if (!sellerText) add("البائع ما رد في محادثة الصفقة.", 1);

  const score = factors.reduce((sum, f) => sum + f.weight, 0);
  const decision: ArbiterDecision = score >= 3 ? "buyer" : score <= -2 ? "seller" : "review";
  const confidence = decision === "review" ? 0.3 : Math.abs(score) >= 5 ? 0.8 : 0.6;
  const summary = decision === "buyer"
    ? "الأدلة ترجّح إن الغرض ما وصل مطابق للاتفاق، فالأعدل إرجاع المبلغ للمشتري بعد إرجاع الغرض للبائع."
    : decision === "seller"
      ? "الأدلة ترجّح إن الغرض سُلّم مطابق للاتفاق، فالأعدل صرف المبلغ للبائع."
      : "الأدلة الحالية غير كافية للترجيح. اطلبوا صور أو توضيح إضافي من الطرفين قبل القرار.";
  return { decision, confidence, score, factors, summary };
}
