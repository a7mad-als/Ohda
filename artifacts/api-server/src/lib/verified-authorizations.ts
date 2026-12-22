/**
 * Security fix H1: the database only lets a deal become «funded» when the
 * server has recorded a provider-verified authorization for it. The record is
 * written with the service-role key, which never leaves the server.
 */
type Logger = { warn: (obj: object, msg: string) => void; error: (obj: object, msg: string) => void };

function clean(value: string | undefined): string {
  return (value ?? "").trim().replace(/^(['"])(.*)\1$/, "$2");
}

export async function recordVerifiedAuthorization(
  log: Logger,
  input: { provider: "tap" | "stripe"; reference: string; dealId: string; amountKwd: number },
): Promise<boolean> {
  const url = clean(process.env.SUPABASE_URL);
  const serviceKey = clean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!url || !serviceKey) {
    log.warn({ provider: input.provider }, "SUPABASE_SERVICE_ROLE_KEY is not set; verified authorization not recorded");
    return false;
  }
  try {
    const response = await fetch(`${new URL(url).origin}/rest/v1/rpc/ohda_record_verified_authorization`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_provider: input.provider,
        p_reference: input.reference,
        p_deal_id: input.dealId,
        p_amount_kwd: Math.round(input.amountKwd * 1000) / 1000,
      }),
      signal: AbortSignal.timeout(5_000),
    });
    if (response.status === 404) {
      // Migration 20261222120000 not applied yet; the old flow still works.
      log.warn({ provider: input.provider }, "ohda_record_verified_authorization not found");
      return false;
    }
    if (!response.ok) {
      log.error({ statusCode: response.status, provider: input.provider }, "Recording verified authorization failed");
      return false;
    }
    return true;
  } catch {
    log.error({ provider: input.provider }, "Recording verified authorization failed");
    return false;
  }
}
