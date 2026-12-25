const KIMI = { name: "Kimi", icon: "icons/kimi.svg", tint: false };

const PROVIDERS = {
  anthropic: { name: "Claude", icon: "icons/claude.svg", tint: false },
  "openai-codex": { name: "Codex", icon: "icons/codex.svg", tint: false },
  "opencode-go": { name: "OpenCode", icon: "icons/opencode.svg", tint: true },
  "github-copilot": { name: "Copilot", icon: "icons/copilot.svg", tint: true },
  cursor: { name: "Cursor", icon: "icons/cursor.svg", tint: true },
  "xai-oauth": { name: "Grok", icon: "icons/grok.svg", tint: true },
  "kimi-code": KIMI,
  "kimi-code-global": KIMI,
  "google-ai-ultra": { name: "Gemini", icon: "icons/gemini.svg", tint: true },
  kiro: { name: "Kiro", icon: "icons/kiro.svg", tint: false },
};

export const provider = (id) => PROVIDERS[id] ?? { name: id, icon: undefined, tint: false };
