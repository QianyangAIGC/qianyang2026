import "server-only";
import type { ProviderConfig } from "@/features/ai-gateway/contracts";
import { AppError } from "@/server/errors";
import type { AIStreamEvent, ChatTurn, ProviderAdapter } from "../contracts";
import { providerSecret, providerTarget, sendToProvider, upstreamFailure, type ProviderTransport } from "./transport";

type JsonObject = Record<string, unknown>;
type Input = { modelKey: string; systemPrompt: string; messages: readonly ChatTurn[]; signal: AbortSignal; userId?: string };
type WireEvent = { name: string; data: string };
const object = (source: unknown): JsonObject => source && typeof source === "object" && !Array.isArray(source) ? source as JsonObject : {};
const text = (value: unknown) => typeof value === "string" ? value : "";
const first = (value: unknown) => object(Array.isArray(value) ? value[0] : undefined);
const tokenCount = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 10_000_000 ? value : null;
const countUsage = (input: unknown, output: unknown): AIStreamEvent[] => {
  const inputTokens = tokenCount(input), outputTokens = tokenCount(output);
  return inputTokens === null || outputTokens === null ? [] : [{ type: "usage", inputTokens, outputTokens }];
};
function at(source: unknown, path: string): unknown {
  return path.split(".").reduce((current, key) => {
    const node = object(current);
    return Object.hasOwn(node, key) ? node[key] : undefined;
  }, source);
}
function parse(data: string) {
  try { return JSON.parse(data) as unknown; } catch { throw upstreamFailure(); }
}
const isSse = (response: Response) => response.headers.get("content-type")?.toLowerCase().startsWith("text/event-stream");
async function* chunks(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw upstreamFailure();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let total = 0;
  let ended = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) { ended = true; yield decoder.decode(); break; }
      total += value.length;
      if (total > 524_288) throw upstreamFailure();
      yield decoder.decode(value, { stream: true });
    }
  } finally {
    if (!ended) void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

async function json(response: Response) {
  let result = "";
  for await (const chunk of chunks(response)) result += chunk;
  return object(parse(result));
}

async function* sse(response: Response): AsyncGenerator<WireEvent> {
  let hold = "", name = "message";
  let data: string[] = [];
  for await (const chunk of chunks(response)) {
    hold += chunk;
    for (let i = hold.indexOf("\n"); i >= 0; i = hold.indexOf("\n")) {
      const line = hold.slice(0, i).replace(/\r$/, "");
      hold = hold.slice(i + 1);
      if (!line) {
        if (data.length) yield { name, data: data.join("\n") };
        name = "message";
        data = [];
      } else if (line.startsWith("event:")) name = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
  }
  if (hold.startsWith("data:")) data.push(hold.slice(5).trimStart());
  if (data.length) yield { name, data: data.join("\n") };
}

function prompt(input: Input) {
  return input.messages.map(({ role, text }) => `${role === "user" ? "用户" : "助手"}：${text}`).join("\n");
}

type Protocol = (input: Input, config: ProviderConfig, send: (payload: object, path?: string) => Promise<Response>) => AsyncIterable<AIStreamEvent>;

const openai: Protocol = async function* (input, config, send) {
  const modern = config.baseUrl === "https://api.openai.com" || config.baseUrl === "https://api.openai.com/";
  const deepseek = new URL(config.baseUrl).hostname === "api.deepseek.com";
  const response = await send({
    model: input.modelKey, messages: [...(input.systemPrompt ? [{ role: "system", content: input.systemPrompt }] : []),
      ...input.messages.map(({ role, text }) => ({ role, content: text }))],
    ...(modern ? { max_completion_tokens: config.maxTokens } : { max_tokens: config.maxTokens }),
    ...(config.temperature !== 1 ? { temperature: config.temperature } : {}), stream: config.streaming,
    ...(deepseek ? { thinking: { type: "disabled" } } : {}),
    ...((modern || deepseek) && config.streaming ? { stream_options: { include_usage: true } } : {}),
  });
  if (!config.streaming) {
    const result = await json(response);
    yield { type: "text", text: text(object(first(result.choices).message).content) };
    yield* countUsage(object(result.usage).prompt_tokens, object(result.usage).completion_tokens);
    return;
  }
  if (!isSse(response)) throw upstreamFailure();
  let completed = false;
  for await (const item of sse(response)) {
    if (item.data === "[DONE]") { completed = true; break; }
    const event = object(parse(item.data));
    if (event.error || item.name === "error") throw upstreamFailure();
    const choice = first(event.choices);
    const delta = text(object(choice.delta).content);
    if (delta) yield { type: "text", text: delta };
    if (typeof choice.finish_reason === "string") completed = true;
    yield* countUsage(object(event.usage).prompt_tokens, object(event.usage).completion_tokens);
  }
  if (!completed) throw upstreamFailure();
};

const cozeBot: Protocol = async function* (input, config, send) {
  // Coze Bot's streaming protocol also provides the completed answer for clients using gateway JSON mode.
  const response = await send({ bot_id: config.botId, user_id: input.userId ?? "studio-connection-check",
    stream: true, auto_save_history: false, additional_messages: input.messages.map(({ role, text }) =>
      ({ role, content: text, content_type: "text", ...(role === "assistant" ? { type: "answer" } : {}) })) });
  if (!isSse(response)) throw upstreamFailure();
  let emitted = false, completed = false;
  for await (const event of sse(response)) {
    if (event.name === "done" || event.data === "[DONE]") break;
    if (["error", "conversation.chat.failed", "conversation.chat.requires_action", "conversation.chat.canceled"].includes(event.name)) throw upstreamFailure();
    const data = object(parse(event.data));
    if (event.name === "conversation.chat.completed") {
      completed = true;
      yield* countUsage(object(data.usage).input_count, object(data.usage).output_count);
    }
    if (data.type !== "answer" || data.role !== "assistant" || data.content_type !== "text") continue;
    if (event.name === "conversation.message.delta" || (event.name === "conversation.message.completed" && !emitted)) {
      const value = text(data.content);
      if (value) { emitted = true; yield { type: "text", text: value }; }
    }
  }
  if (!completed) throw upstreamFailure();
};

const cozeWorkflow: Protocol = async function* (input, config, send) {
  const request = { workflow_id: config.workflowId, parameters: { [config.inputField]: prompt(input) } };
  if (!config.streaming) {
    const result = await json(await send(request));
    if (result.code !== 0) throw upstreamFailure();
    const values = typeof result.data === "string" ? parse(result.data) : result.data;
    yield { type: "text", text: text(at(values, config.outputField)) };
    return;
  }
  const response = await send(request, "/v1/workflow/stream_run");
  if (!isSse(response)) throw upstreamFailure();
  for await (const event of sse(response)) {
    if (event.name === "Done") return;
    if (event.name === "Error" || event.name === "Interrupt") throw upstreamFailure();
    if (event.name === "Message") yield { type: "text", text: text(object(parse(event.data)).content) };
  }
  throw upstreamFailure();
};

const custom: Protocol = async function* (input, config, send) {
  const response = await send({ [config.inputField]: prompt(input) });
  if (!config.streaming) {
    yield { type: "text", text: text(at(await json(response), config.outputField)) };
    return;
  }
  if (!isSse(response)) throw upstreamFailure();
  for await (const event of sse(response)) {
    if (event.data === "[DONE]" || event.name === "done") return;
    if (event.name === "error") throw upstreamFailure();
    yield { type: "text", text: text(at(parse(event.data), config.outputField)) };
  }
  throw upstreamFailure();
};

const registry = { openai_compatible: openai, coze_bot: cozeBot, coze_workflow: cozeWorkflow, custom_http: custom };

export function createProvider(config: ProviderConfig, transport: ProviderTransport = sendToProvider, credential?: string): ProviderAdapter {
  const url = providerTarget(config);
  const secret = credential ?? providerSecret(config.secretRef);
  if (!secret) throw new AppError("AI_KEY_MISSING", 503, "服务端缺少此供应商的 API Key 配置。");
  const key: string = secret;
  async function* run(input: Input): AsyncGenerator<AIStreamEvent> {
    let pending = "";
    let emitted = false;
    const redact = (chunk: string, ending = false) => {
      const buffer = (pending + chunk).replaceAll(key, "[已隐藏]");
      let suffix = ending ? 0 : Math.min(key.length - 1, buffer.length);
      while (suffix > 0 && !key.startsWith(buffer.slice(-suffix))) suffix--;
      pending = suffix ? buffer.slice(-suffix) : "";
      return suffix ? buffer.slice(0, -suffix) : buffer;
    };
    const send = (body: object, path?: string) => transport(path ? new URL(path, url) : url, key, body, input.signal);
    for await (const part of registry[config.driver](input, config, send)) {
      if (part.type === "usage") { yield part; continue; }
      const safe = redact(part.text);
      if (safe) { emitted ||= !!safe.trim(); yield { type: "text", text: safe }; }
    }
    const tail = redact("", true);
    if (tail) { emitted ||= !!tail.trim(); yield { type: "text", text: tail }; }
    if (!emitted) throw upstreamFailure();
  }
  return {
    async testConnection(signal) {
      let reply = "";
      for await (const part of run({ modelKey: config.modelKey, systemPrompt: "",
        messages: [{ role: "user", text: "请用一句简短文字确认当前对话服务可以响应。" }], signal })) {
        if (part.type === "text" && reply.length < 400) reply = (reply + part.text).trimStart().slice(0, 400);
      }
      if (!reply) throw upstreamFailure();
      return reply.trimEnd();
    },
    stream: run,
  };
}
