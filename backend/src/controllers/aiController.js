import { generateInvoiceDraft } from "../services/aiParser.js";

const MAX_PROMPT_LENGTH = 4000;

export function createAiController({ store, config, logger = console }) {
  return {
    async generate(req, res) {
      try {
        const rawPrompt = req.body?.prompt;
        const promptText =
          typeof rawPrompt === "string" ? rawPrompt.trim() : "";

        if (!promptText) {
          return res.status(400).json({
            success: false,
            message: "Prompt text is required.",
          });
        }
        if (promptText.length > MAX_PROMPT_LENGTH) {
          return res.status(400).json({
            success: false,
            message: "Prompt text exceeds the 4000 character limit.",
          });
        }

        const profile = await store.getProfileByOwner(req.userId);
        const result = await generateInvoiceDraft(promptText, {
          config,
          profile,
          logger,
        });

        return res.status(200).json({
          success: true,
          mode: result.mode,
          model: result.model,
          data: result.data,
        });
      } catch (err) {
        const status = err?.statusCode || 500;
        logger.error(
          JSON.stringify({
            event: "ai_generate_error",
            requestId: req.requestId,
            message: err?.message,
          })
        );
        // Never leak provider internals or err.message to clients (S2/S8)
        return res.status(status).json({
          success: false,
          message:
            status === 400
              ? err.message
              : "Unable to generate invoice draft right now.",
        });
      }
    },
  };
}
