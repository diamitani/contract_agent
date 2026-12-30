/**
 * Gemini's free tier may use input to train and let people read it, and its terms say not to send
 * personal or confidential information. Contract text and uploads are both, so they are held back
 * unless AI_FREE_TIER_HOLD=off. https://ai.google.dev/gemini-api/terms
 */
export const aiHeld = () => process.env.AI_FREE_TIER_HOLD !== "off"

export const AI_HELD_MESSAGE =
  "AI help is turned off for now to keep your contract details private. Templates still work."
