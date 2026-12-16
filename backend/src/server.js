import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import dotenv from "dotenv";
import { healthcheck, pool } from "./config/db.js";
import { runMigrations, applySchemaFile } from "./config/migrate.js";
import authRoutes from "./routes/authRoutes.js";
import shopRoutes from "./routes/shopRoutes.js";
import reviewRoutes from "./routes/reviewRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import profileRoutes from "./routes/profileRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import bookingRoutes from "./routes/bookingRoutes.js";
import complaintRoutes from "./routes/complaintRoutes.js";
import uploadRoutes from "./routes/uploadRoutes.js";
import schemeRoutes from "./routes/schemeRoutes.js";
import eventRoutes from "./routes/eventRoutes.js";
import { closeAllClients } from "./services/realtimeHub.js";
import errorHandler from "./middleware/errorHandler.js";
import { startMailWorker, stopMailWorker } from "./services/mailService.js";
import {
  startSuspensionWatcher,
  stopSuspensionWatcher,
} from "./services/suspensionService.js";
import { flushLegacyClosureOutbox } from "./services/closureService.js";
import {
  startScheduledQueueWorker,
  stopScheduledQueueWorker,
} from "./services/scheduledQueueService.js";
import { httpLogger, logger } from "./utils/logger.js";
import { validateAuthEnvironment } from "./config/authSecurity.js";
import {
  createCorsOriginCallback,
  getAllowedOrigins,
  validateCorsEnvironment,
} from "./config/httpSecurity.js";
import { apiRateLimiter } from "./middleware/rateLimit.js";

dotenv.config();

try {
  validateAuthEnvironment();
  validateCorsEnvironment();
} catch (error) {
  logger.fatal(error.message);
  process.exit(1);
}

if (!process.env.JWT_SECRET) {
  logger.fatal(
    "JWT_SECRET is missing in backend/.env. Copy .env.example to .env and set it.",
  );
  process.exit(1);
}

export const app = express();
const allowedOrigins = getAllowedOrigins();

app.use(helmet());
app.use("/api", apiRateLimiter);
app.use(
  cors({
    origin: createCorsOriginCallback(allowedOrigins),
  }),
);

app.use(httpLogger);
app.use(express.json({ limit: "10mb" }));

app.get("/api/health", async (_req, res) => {
  try {
    await healthcheck();
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, message: e.message });
  }
});

// Caching policy: everything under /api is per-user or fast-changing, so browsers and proxies must not
// keep it. The one deliberate exception is GET /api/shops, which sets its own ETag + "no-cache".
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

app.use("/api/events", eventRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/shops", shopRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/complaints", complaintRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api/schemes", schemeRoutes);

app.use(errorHandler);

let isShuttingDown = false;

export function setupGracefulShutdown(server) {
  const shutdown = async (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info(
      { signal },
      "Shutdown signal received. Starting graceful shutdown...",
    );

    const forceExitTimer = setTimeout(() => {
      logger.fatal(
        "Graceful shutdown timeout exceeded (10s). Forcing process exit.",
      );
      process.exit(1);
    }, 10000);
    forceExitTimer.unref?.();

    // Open SSE streams never end by themselves and would keep server.close() waiting.
    closeAllClients("server-shutdown");

    server.close(async (err) => {
      if (err) {
        logger.error({ err }, "Error closing HTTP server");
      } else {
        logger.info("HTTP server closed to new requests.");
      }

      try {
        logger.info("Stopping background queue workers...");
        stopMailWorker();
        stopSuspensionWatcher();
        stopScheduledQueueWorker();
        logger.info("Background queue workers stopped.");

        logger.info("Closing database connection pool...");
        await pool.end();
        logger.info("Database connection pool closed.");

        logger.info("Graceful shutdown completed successfully.");
        clearTimeout(forceExitTimer);
        process.exit(0);
      } catch (shutdownErr) {
        logger.error(
          { err: shutdownErr },
          "Error during graceful shutdown cleanup",
        );
        process.exit(1);
      }
    });
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

export async function startServer() {
  try {
    // 1. Create the database and apply database/schema.sql (safe to re-run).
    //    This must come first, so a brand-new MySQL server works without any manual SQL.
    logger.info("Preparing database (schema.sql)...");
    try {
      await applySchemaFile();
    } catch (error) {
      // Not fatal on its own: the connection check below reports a wrong password/host clearly.
      logger.error(
        { err: error },
        "Could not apply database/schema.sql. Run it manually if features fail.",
      );
    }

    // 2. DB check
    logger.info("Verifying database connection...");
    await healthcheck();
    logger.info("Database connection verified successfully.");

    // 3. Migrations
    logger.info("Running database migrations...");
    await runMigrations();
    logger.info("Database migrations applied successfully.");

    // 3. Worker start
    logger.info("Starting background queue workers...");
    await flushLegacyClosureOutbox(pool).catch((e) =>
      logger.warn(
        { err: e },
        "Could not move old closure emails to the outbox",
      ),
    );
    startMailWorker();
    startSuspensionWatcher(logger);
    startScheduledQueueWorker();
    logger.info("Background queue workers started.");

    // 4. Listen
    const port = Number(process.env.PORT || 4000);
    const server = app.listen(port, () => {
      logger.info(`Barber Queue API running on http://localhost:${port}`);
    });

    setupGracefulShutdown(server);
    return server;
  } catch (error) {
    logger.fatal({ err: error }, "Server startup failed. Exiting process.");
    process.exit(1);
  }
}

const isMainModule =
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isMainModule && process.env.NODE_ENV !== "test") {
  startServer();
}
