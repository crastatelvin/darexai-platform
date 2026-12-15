import pino from "pino";

/**
 * Structured logging with secret/PII redaction.
 * Never log message bodies, tokens, passwords, or API keys — redact paths
 * are enforced here as a second line of defence.
 */
export const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  base: { service: "darexai-platform" },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      "password",
      "token",
      "accessToken",
      "refreshToken",
      "apiKey",
      "groqApiKey",
      "*.password",
      "*.token",
      "*.secret",
      "req.headers.authorization",
      "req.headers.cookie",
    ],
    censor: "[REDACTED]",
  },
});

export default logger;
