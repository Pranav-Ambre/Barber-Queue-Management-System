import { logger } from "../utils/logger.js";

/**
 * Runs `handler(req, body, params)` once the response has been fully sent, and only for a
 * successful (<400) response. Controllers commit their transaction before they reply,
 * so by the time this runs the new data is visible to the queries the browser will make.
 * `body` is the JSON the controller returned (handy for ids that only exist after creation) and
 * `params` are the route params, captured up front because Express may reset `req.params` later.
 * Errors are logged and never reach the client.
 */
export function emitAfter(handler) {
  return (req, res, next) => {
    let body;
    const params = { ...req.params };
    const json = res.json.bind(res);
    res.json = (payload) => {
      body = payload;
      return json(payload);
    };
    res.once("finish", () => {
      if (res.statusCode >= 400) return;
      Promise.resolve()
        .then(() => handler(req, body, params))
        .catch((error) => logger.warn({ err: error }, "Could not publish realtime event"));
    });
    next();
  };
}
