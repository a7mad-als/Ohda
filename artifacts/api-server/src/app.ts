import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import {
  apiNotFound,
  corsOptionsDelegate,
  rateLimit,
  rejectForeignOrigin,
  safeErrorHandler,
  securityHeaders,
} from "./lib/security";

const app: Express = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(securityHeaders);
app.use(cors(corsOptionsDelegate));
app.use(rejectForeignOrigin);
app.use(express.json({ limit: "32kb" }));
app.use(express.urlencoded({ extended: false, limit: "16kb" }));

// Payment and auth-adjacent endpoints get a per-instance burst limit.
const paymentLimiter = rateLimit({ name: "payments", windowMs: 60_000, max: 20 });
const arbiterLimiter = rateLimit({ name: "arbiter", windowMs: 60_000, max: 6 });
const configLimiter = rateLimit({ name: "config", windowMs: 60_000, max: 60 });
app.use(["/api/tap", "/api/stripe"], paymentLimiter);
app.use("/api/arbiter", arbiterLimiter);
app.use("/api/supabase", configLimiter);

app.use("/api", router);
app.use("/api", apiNotFound);
app.use(safeErrorHandler);

export default app;
