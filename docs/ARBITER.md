# المحكّم: the arbiter (human or AI)

When a buyer opens a dispute, the held money stays in «العهدة» until a decision is made. **المحكّم** gives that decision a structure. There are three kinds of arbiter:

| Kind | Label in the admin UI | What it is |
|---|---|---|
| `rules` | قواعد | The transparent rule engine (`artifacts/ohda/src/lib/dispute-judge.ts`, mirrored server-side in `artifacts/api-server/src/lib/arbiter-rules.ts`). It weighs fixed factors: the dispute reason, evidence photo count, in-person approval, seller documentation, and admissions or denials in chat. It is always available and runs instantly in the browser. |
| `ai` | ذكاء اصطناعي | An AI model (Claude Opus 5.5) reads the deal terms, dispute reason, evidence count, timeline and chat. It returns a structured, reasoned recommendation: `decision` (buyer / seller / review), `confidence` 0–1, weighted `factors`, an Arabic summary, and missing evidence. |
| `human` | محكّم بشري | An admin or appointed arbitrator. **Every decision that moves money is made by a human.** Approving any recommendation is recorded as «اعتماد توصية المحكّم (…) بقرار بشري». |

**The AI never moves money.** The endpoint only returns a recommendation. Capture/void and the database status change happen only when the admin presses a button.

## How it works

- Endpoint: `POST /api/arbiter/recommend` with body `{ "dealId": "<uuid>" }` and the admin's Supabase session as `Authorization: Bearer …`.
- The server checks the JWT with Supabase and confirms `profiles.role = 'admin'`. It loads the deal, events and chat **server-side** with the caller's own token, so RLS still applies.
- If `ANTHROPIC_API_KEY` is set, it calls Claude with:
  - model `claude-opus-5-5`, effort `high`, structured JSON output (zod schema), 45 s timeout, 1 retry;
  - server-side refusal fallback (`fallbacks: "default"`), so a safety decline falls back to another model instead of failing.
- If the key is missing, the call fails, or the model refuses, the endpoint returns the **rules** recommendation with `kind: "rules"`. The admin always gets an answer.
- Rate limit: 6 requests/minute per IP. Vercel function max duration: 60 s.

### Privacy: what is sent to the AI
- Parties are named only by role ("buyer" / "seller"). No names, emails, user IDs or profile data are sent.
- Chat text and the dispute reason are redacted first: anything that looks like an IBAN, email or phone/card number becomes `[IBAN]` / `[email]` / `[number]`.
- Photos are **not** sent; only their count. The prompt tells the model it has not seen them.
- Chat is wrapped as data, and the model is told never to follow instructions found inside it (prompt-injection defence).

## Enable it (3 steps)

1. Create an API key at https://platform.claude.com (Settings → API keys).
2. In Vercel: Project → Settings → Environment Variables, add `ANTHROPIC_API_KEY` (scope: Preview and/or Production). Never commit it.
3. Redeploy. In the admin panel → النزاعات → press «اطلب توصية الذكاء الاصطناعي». The chip next to «المحكّم» switches from «قواعد» to «ذكاء اصطناعي».

Cost guide: one recommendation is a few thousand input tokens plus a short JSON answer, typically a few US cents at Opus 5.5 rates ($4 / $20 per million input/output tokens).

## Legal position (important)

- In this product, AI is a **recommender**. The final decision is always a human decision by the admin or appointed arbitrator.
- **Whether AI-assisted or AI-made arbitration decisions are legally enforceable in Kuwait (e.g. under Kuwait's arbitration and civil procedure rules) must be confirmed by a Kuwaiti lawyer before launch.** The same applies to the user terms that let Ohda decide disputes over held funds, and to the licensing of escrow / payment-holding activity with the relevant regulator.
- Keep an audit trail: the recommendation kind, factors and the human approver are recorded in the dispute note and `deal_events`.
