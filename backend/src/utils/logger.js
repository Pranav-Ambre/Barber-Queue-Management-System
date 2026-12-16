import pino from "pino";
import pinoHttp from "pino-http";

export const logger = pino({
  level:
    process.env.LOG_LEVEL ||
    (process.env.NODE_ENV === "test" ? "silent" : "info"),
  redact: [
    "req.headers.authorization",
    "req.headers.cookie",
    "req.body.password",
    "req.body.login_password",
    "req.body.code",
    "req.body.token",
  ],
});

export const httpLogger = pinoHttp({
  logger,
  autoLogging: {
    ignore: (req) =>
      (req.url === "/api/health" && process.env.NODE_ENV === "production") ||
      // The SSE stream URL carries a one-time ticket and stays open for minutes: do not log it.
      req.url.startsWith("/api/events/stream"),
  },
  customLogLevel: (_req, res, err) => {
    if (res.statusCode >= 500 || err) return "error";
    if (res.statusCode >= 400) return "warn";
    return "info";
  },
});

