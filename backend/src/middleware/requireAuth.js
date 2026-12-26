import jwt from "jsonwebtoken";

export function createRequireAuth(config) {
  return function requireAuth(req, res, next) {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : null;

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    try {
      const payload = jwt.verify(token, config.jwtSecret);
      if (!payload || !payload.sub) {
        return res.status(401).json({
          success: false,
          message: "Invalid or expired authentication token.",
        });
      }
      req.userId = String(payload.sub);
      req.userEmail = payload.email ? String(payload.email) : "";
      req.isDemoSession = Boolean(payload.demo);
      return next();
    } catch {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired authentication token.",
      });
    }
  };
}
