import crypto from "node:crypto";

export function createRequestIdMiddleware(logger = console) {
  return function requestIdMiddleware(req, res, next) {
    const incoming = req.headers["x-request-id"];
    const requestId =
      typeof incoming === "string" && /^[a-zA-Z0-9._-]{8,64}$/.test(incoming)
        ? incoming
        : crypto.randomUUID();

    req.requestId = requestId;
    res.setHeader("X-Request-Id", requestId);

    const start = Date.now();
    res.on("finish", () => {
      if (process.env.NODE_ENV === "test") return;
      logger.info(
        JSON.stringify({
          event: "http_request",
          requestId,
          method: req.method,
          path: req.originalUrl,
          status: res.statusCode,
          durationMs: Date.now() - start,
          ts: new Date().toISOString(),
        })
      );
    });

    next();
  };
}
