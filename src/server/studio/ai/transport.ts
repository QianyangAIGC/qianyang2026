import "server-only";
import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { Readable } from "node:stream";
import ipaddr from "ipaddr.js";
import type { ProviderConfig } from "@/features/ai-gateway/contracts";
import { AppError } from "@/server/errors";

const bindings: Readonly<Record<string, string>> = {
  STUDIO_AI_KEY_OPENAI: "api.openai.com", STUDIO_AI_KEY_COZE: "api.coze.cn",
};
const hostnamePattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const unsafeTarget = () => new AppError("AI_TARGET_BLOCKED", 422, "接口地址不符合服务器的 HTTPS 和密钥域名配置。");
export const upstreamFailure = () => new AppError("AI_PROVIDER_ERROR", 502, "供应商请求失败或返回了不受支持的内容。");

export function providerSecret(reference: string) {
  if (!/^STUDIO_AI_KEY_[A-Z][A-Z0-9_]{0,60}$/.test(reference)) return undefined;
  const value = process.env[reference];
  return value && /^[!-~]{12,512}$/.test(value) ? value : undefined;
}

export function providerTarget(config: ProviderConfig) {
  const { secretRef, driver, endpoint } = config;
  const host = bindings[secretRef] ?? (process.env.STUDIO_AI_KEY_HOSTS ?? "").split(",").map((entry) => entry.trim().split("="))
    .find(([alias]) => alias === secretRef)?.[1];
  const url = new URL(config.baseUrl);
  if (!host || url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash ||
    url.hostname !== host || !hostnamePattern.test(host) || isIP(host) || url.pathname !== "/") throw unsafeTarget();
  if (driver === "coze_bot" && (host !== "api.coze.cn" || endpoint !== "/v3/chat")) throw unsafeTarget();
  if (driver === "coze_workflow" && (host !== "api.coze.cn" || endpoint !== "/v1/workflow/run")) throw unsafeTarget();
  if (driver === "openai_compatible" && host === "api.openai.com" && endpoint !== "/v1/chat/completions") throw unsafeTarget();
  if (host === "api.coze.cn" && driver !== "coze_bot" && driver !== "coze_workflow") throw unsafeTarget();
  if (host === "api.openai.com" && driver !== "openai_compatible") throw unsafeTarget();
  return new URL(endpoint, url);
}

export function isPublicProviderAddress(address: string) {
  if (!isIP(address)) return false;
  const ip = ipaddr.parse(address);
  if (ip.range() !== "unicast") return false;
  // IPv6 destinations also need to be in global unicast allocation.
  return ip.kind() === "ipv4" || /^[23][0-9a-f]{3}:/i.test(address);
}

export type ProviderTransport = (url: URL, key: string, payload: object, signal: AbortSignal) => Promise<Response>;

export const sendToProvider: ProviderTransport = async (url, key, payload, signal) => {
  signal.throwIfAborted();
  let abortLookup: () => void = () => undefined;
  const cancelled = new Promise<never>((_resolve, reject) => {
    abortLookup = () => reject(signal.reason);
    signal.addEventListener("abort", abortLookup, { once: true });
  });
  const dns = lookup(url.hostname, { all: true }).catch(() => { throw upstreamFailure(); });
  const addresses = await Promise.race([dns, cancelled]).finally(() => signal.removeEventListener("abort", abortLookup));
  signal.throwIfAborted();
  if (!addresses.length || addresses.some(({ address }) => !isPublicProviderAddress(address))) throw unsafeTarget();
  const pinned = addresses.find(({ family }) => family === 4) ?? addresses[0];
  const body = JSON.stringify(payload);
  return new Promise<Response>((resolve, reject) => {
    const outgoing = httpsRequest(url, {
      method: "POST", signal, agent: false, family: pinned.family,
      lookup: (_host, _options, callback) => callback(null, pinned.address, pinned.family),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body),
        Accept: "text/event-stream, application/json", "Accept-Encoding": "identity" },
    }, (incoming) => {
      if (!incoming.statusCode || incoming.statusCode < 200 || incoming.statusCode >= 300) {
        incoming.destroy();
        reject(upstreamFailure());
        return;
      }
      const contentType = incoming.headers["content-type"] ?? "";
      const encoding = incoming.headers["content-encoding"];
      if ((encoding && encoding !== "identity") || !/^(?:text\/event-stream|application\/json)(?:\s*;|$)/i.test(contentType)) {
        incoming.destroy();
        reject(upstreamFailure());
        return;
      }
      resolve(new Response(Readable.toWeb(incoming) as ReadableStream<Uint8Array>, { headers: { "Content-Type": contentType } }));
    });
    outgoing.on("error", () => reject(signal.aborted ? signal.reason : upstreamFailure()));
    outgoing.end(body);
  });
};
