import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { isValidEmail } from "../services/invoiceMath.js";

// Dummy hash for constant-time login response when email is not found
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("constant-time-sentinel-value", 10);

function publicUser(user) {
  return {
    id: String(user._id || user.id),
    name: user.name,
    email: user.email,
    isDemo: Boolean(user.isDemo),
    createdAt: user.createdAt,
  };
}

export function createAuthController({ store, config, logger = console }) {
  function signToken(user) {
    return jwt.sign(
      {
        sub: String(user._id || user.id),
        email: user.email,
        demo: Boolean(user.isDemo),
      },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn }
    );
  }

  return {
    async register(req, res) {
      try {
        const { name, email, password } = req.body || {};
        const cleanName = String(name || "").trim();
        const cleanEmail = String(email || "").trim().toLowerCase();
        const rawPassword = String(password || "");

        if (!cleanName || cleanName.length > 120) {
          return res.status(400).json({
            success: false,
            message: "Name is required (max 120 characters).",
          });
        }
        if (!isValidEmail(cleanEmail)) {
          return res.status(400).json({
            success: false,
            message: "A valid email address is required.",
          });
        }
        if (rawPassword.length < 8 || rawPassword.length > 128) {
          return res.status(400).json({
            success: false,
            message: "Password must be between 8 and 128 characters.",
          });
        }

        const existing = await store.findUserByEmail(cleanEmail);
        if (existing) {
          // Non-enumerating failure response (S5/S8)
          return res.status(400).json({
            success: false,
            message: "Unable to complete registration with the provided details.",
          });
        }

        const passwordHash = await bcrypt.hash(rawPassword, 10);
        const user = await store.createUser({
          name: cleanName,
          email: cleanEmail,
          passwordHash,
        });

        return res.status(201).json({
          success: true,
          token: signToken(user),
          user: publicUser(user),
        });
      } catch (err) {
        if (err && err.code === 11000) {
          return res.status(400).json({
            success: false,
            message: "Unable to complete registration with the provided details.",
          });
        }
        logger.error(
          JSON.stringify({
            event: "auth_register_error",
            requestId: req.requestId,
            message: err?.message,
          })
        );
        return res.status(500).json({
          success: false,
          message: "Unable to complete registration.",
        });
      }
    },

    async login(req, res) {
      try {
        const { email, password } = req.body || {};
        const cleanEmail = String(email || "").trim().toLowerCase();
        const rawPassword = String(password || "");

        if (!cleanEmail || !rawPassword) {
          return res.status(400).json({
            success: false,
            message: "Email and password are required.",
          });
        }

        const user = await store.findUserByEmail(cleanEmail);
        const hashToCheck = user ? user.passwordHash : DUMMY_PASSWORD_HASH;
        const ok = await bcrypt.compare(rawPassword, hashToCheck);

        if (!user || !ok) {
          return res.status(401).json({
            success: false,
            message: "Invalid email or password.",
          });
        }

        return res.status(200).json({
          success: true,
          token: signToken(user),
          user: publicUser(user),
        });
      } catch (err) {
        logger.error(
          JSON.stringify({
            event: "auth_login_error",
            requestId: req.requestId,
            message: err?.message,
          })
        );
        return res.status(500).json({
          success: false,
          message: "Unable to sign in right now.",
        });
      }
    },

    async me(req, res) {
      try {
        const user = await store.findUserById(req.userId);
        if (!user) {
          return res.status(404).json({
            success: false,
            message: "Account not found.",
          });
        }
        return res.status(200).json({
          success: true,
          user: publicUser(user),
        });
      } catch (err) {
        logger.error(
          JSON.stringify({
            event: "auth_me_error",
            requestId: req.requestId,
            message: err?.message,
          })
        );
        return res.status(500).json({
          success: false,
          message: "Unable to load account details.",
        });
      }
    },

    async demoSession(req, res) {
      if (!config.demoMode) {
        return res.status(403).json({
          success: false,
          message: "Demo mode is disabled on this server.",
        });
      }
      try {
        const demoUser = await store.getDemoUser();
        return res.status(200).json({
          success: true,
          demoMode: true,
          token: signToken(demoUser),
          user: publicUser(demoUser),
        });
      } catch (err) {
        logger.error(
          JSON.stringify({
            event: "auth_demo_error",
            requestId: req.requestId,
            message: err?.message,
          })
        );
        return res.status(500).json({
          success: false,
          message: "Unable to initialize demo session.",
        });
      }
    },

    async resetDemo(req, res) {
      if (!config.demoMode) {
        return res.status(403).json({
          success: false,
          message: "Demo mode is disabled on this server.",
        });
      }
      try {
        const result = await store.resetDemoData();
        return res.status(200).json({
          success: true,
          message: "Demo workspace restored to seeded synthetic data.",
          invoiceCount: result.invoiceCount,
        });
      } catch (err) {
        logger.error(
          JSON.stringify({
            event: "auth_reset_demo_error",
            requestId: req.requestId,
            message: err?.message,
          })
        );
        return res.status(500).json({
          success: false,
          message: "Unable to reset demo data.",
        });
      }
    },
  };
}
