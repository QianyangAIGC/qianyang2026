export type ChatPreset = {
  name: string;
  host: string;
  endpoint: string;
  secretRef: string;
  models: readonly string[];
};

// Public connection metadata only. Credentials are resolved by the server.
export const chatPresets: readonly ChatPreset[] = [
  { name: "Google Gemini", host: "generativelanguage.googleapis.com", endpoint: "/v1beta/openai/chat/completions",
    secretRef: "STUDIO_AI_KEY_GEMINI", models: ["gemini-4-hydrogen", "gemini-4-neon"] },
  { name: "通义千问（北京）", host: "dashscope.aliyuncs.com", endpoint: "/compatible-mode/v1/chat/completions",
    secretRef: "STUDIO_AI_KEY_QWEN", models: ["qwen-plus", "qwen-flash"] },
  { name: "Mistral AI", host: "api.mistral.ai", endpoint: "/v1/chat/completions",
    secretRef: "STUDIO_AI_KEY_MISTRAL", models: ["mistral-small-latest", "mistral-large-latest"] },
  { name: "DeepSeek", host: "api.deepseek.com", endpoint: "/chat/completions",
    secretRef: "STUDIO_AI_KEY_DEEPSEEK", models: ["deepseek-flash", "deepseek-v4-pro"] },
  { name: "OpenAI", host: "api.openai.com", endpoint: "/v1/chat/completions",
    secretRef: "STUDIO_AI_KEY_OPENAI", models: ["gpt-5-mini", "gpt-4.1-mini"] },
];
