import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from "express";
import type { CorsOptions } from "cors";

/**
 * Origins allowed to call the API from a browser.
 * - same-origin requests carry no Origin header (or the API's own host) → allowed
 * - production: ohdakw.vercel.app, plus APP_ORIGIN if set
 * - previews: this deployment's own Vercel URLs (VERCEL_URL / VERCEL_BRANCH_URL).
 *   A wildcard like *.vercel.app is deliberately NOT allowed: anyone can create
 *   a Vercel project with a look-alike name.
 * - development: localhost / 127.0.0.1 on any port
 */
const STATIC_ORIGINS = new Set(["https://ohdakw.vercel.app"]);
const LOCAL_PATTERN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/i;

export function isAllowedOrigin(origin: string, requestHost?: string): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  const normalized = url.origin;
  if (requestHost && url.host === requestHost) return true;
  if (STATIC_ORIGINS.has(normalized)) return true;
  const configured = [
    process.env.APP_ORIGIN,
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ];
  for (const value of configured) {
    const candidate = value?.trim();
    if (!candidate) continue;
    try {
      if (new URL(candidate.startsWith("http") ? candidate : `https://${candidate}`).origin === normalized) return true;
    } catch {
      /* ignore malformed values */
    }
  }
  if (process.env.NODE_ENV !== "production" && LOCAL_PATTERN.test(normalized)) return true;
  return false;
}

/** cors() options built per request so the API's own host is always allowed. */
export function corsOptionsDelegate(
  req: Request,
  callback: (err: Error | null, options?: CorsOptions) => void,
): void {
  const origin = req.header("origin");
  const allowed = !origin || isAllowedOrigin(origin, req.header("host") ?? undefined);
  callback(null, {
    origin: allowed ? (origin ?? false) : false,
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
    credentials: false,
  });
}

/** Block cross-site browser writes outright (CORS alone does not stop simple POSTs). */
export const rejectForeignOrigin: RequestHandler = (req, res, next) => {
  const origin = req.header("origin");
  if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS" && origin) {
    if (!isAllowedOrigin(origin, req.header("host") ?? undefined)) {
      res.status(403).json({ error: "طلب غير مسموح." });
      return;
    }
  }
  next();
};

/** helmet-equivalent headers for JSON API responses. */
export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  res.setHeader("Cache-Control", "no-store");
  next();
};

type Bucket = { count: number; resetAt: number };

/**
 * Small fixed-window in-memory limiter. On Vercel each warm function instance
 * keeps its own map, so this is a per-instance brake against bursts/abuse,
 * not a global quota. Pair with Vercel Firewall rules for hard limits.
 */
export function rateLimit({ windowMs, max, name }: { windowMs: number; max: number; name: string }): RequestHandler {
  const buckets = new Map<string, Bucket>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (buckets.size > 5_000) {
      for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
    }
    const key = `${name}:${clientIp(req)}`;
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, max - bucket.count)));
    if (bucket.count > max) {
      res.setHeader("Retry-After", String(Math.ceil((bucket.resetAt - now) / 1000)));
      res.status(429).json({ error: "طلبات كثيرة خلال وقت قصير. انتظر شوي وحاول مرة ثانية." });
      return;
    }
    next();
  };
}

function clientIp(req: Request): string {
  const forwarded = req.header("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || req.header("x-real-ip") || req.socket.remoteAddress || "unknown";
}

/** Unknown /api routes → JSON 404 (no framework fingerprint). */
export const apiNotFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "المسار غير موجود." });
};

/** Final error handler: log server-side, never send stacks or internals. */
export const safeErrorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const status = typeof err?.status === "number" && err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) req.log?.error({ err: { name: err?.name, message: err?.message } }, "Unhandled API error");
  if (res.headersSent) return;
  const message =
    status === 413 ? "حجم الطلب أكبر من المسموح."
    : status === 400 ? "صيغة الطلب غير صحيحة."
    : status < 500 ? "تعذر تنفيذ الطلب."
    : "صار خطأ في الخادم. جرّب بعد شوي.";
  res.status(status).json({ error: message });
};
