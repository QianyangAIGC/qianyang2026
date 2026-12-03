import "server-only";
import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { Readable } from "node:stream";
import ipaddr from "ipaddr.js";
import { chatPresets } from "@/features/ai-gateway/presets";
import type { ProviderConfig } from "@/features/ai-gateway/contracts";
import { AppError } from "@/server/errors";

const bindings: Readonly<Record<string, string>> = {
  ...Object.fromEntries(chatPresets.map(({ secretRef, host }) => [secretRef, host])),
  STUDIO_AI_KEY_COZE: "api.coze.cn",
};
const hostnamePattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const unsafeTarget = (message: string) => new AppError("AI_TARGET_BLOCKED", 422, message);
const unsafeDns = () => new AppError("AI_DNS_BLOCKED", 502, "供应商域名未解析到可用的公网地址，请检查部署环境的 DNS 或代理设置。");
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
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash || url.pathname !== "/") {
    throw unsafeTarget("Base URL 只填写 HTTPS 域名，接口路径填写在 API Endpoint。");
  }
  if (!host || url.hostname !== host || !hostnamePattern.test(host) || isIP(host)) {
    throw unsafeTarget("Base URL 与密钥域名绑定不匹配。请选择对应的供应商预设，自定义域名需配置 STUDIO_AI_KEY_HOSTS。");
  }
  const invalidEndpoint = () => unsafeTarget("API Endpoint 或协议与供应商预设不匹配，请核对接口路径和协议。");
  if (driver === "coze_bot" && (host !== "api.coze.cn" || endpoint !== "/v3/chat")) throw invalidEndpoint();
  if (driver === "coze_workflow" && (host !== "api.coze.cn" || endpoint !== "/v1/workflow/run")) throw invalidEndpoint();
  const official = chatPresets.find((preset) => preset.host === host);
  if (official && (driver !== "openai_compatible" || endpoint !== official.endpoint)) throw invalidEndpoint();
  if (host === "api.coze.cn" && driver !== "coze_bot" && driver !== "coze_workflow") throw invalidEndpoint();
  return new URL(endpoint, url);
}

export function isPublicProviderAddress(address: string) {
  if (!isIP(address)) return false;
  const ip = ipaddr.parse(address);
  if (ip.range() !== "unicast") return false;
  // IPv6 destinations also need to be in global unicast allocation.
  return ip.kind() === "ipv4" || /^[23][0-9a-f]{3}:/i.test(address);
}

type ProviderAddress = { address: string; family: number };
const proxyDnsRange = ipaddr.IPv4.parse("198.18.0.0");
const officialHosts = new Set(Object.values(bindings));

function lookupOfficialPublicAddresses(host: string, signal: AbortSignal): Promise<ProviderAddress[]> {
  const query = new URLSearchParams({ name: host, type: "A" });
  return new Promise((resolve, reject) => {
    const request = httpsRequest({
      hostname: "cloudflare-dns.com", path: `/dns-query?${query}`, method: "GET",
      headers: { Accept: "application/dns-json" }, family: 4, agent: false,
      lookup: (_host, _options, callback) => callback(null, "1.1.1.1", 4),
      signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    }, (response) => {
      if (response.statusCode !== 200) {
        response.destroy();
        reject(unsafeDns());
        return;
      }
      response.setEncoding("utf8");
      let body = "";
      response.on("error", () => reject(signal.aborted ? signal.reason : unsafeDns()));
      response.on("data", (chunk: string) => {
        body += chunk;
        if (body.length > 16_384) {
          response.destroy();
          reject(unsafeDns());
        }
      });
      response.once("end", () => {
        try {
          const result = JSON.parse(body) as { Status?: number; Answer?: { type: number; data: string }[] };
          if (result.Status !== 0 || !Array.isArray(result.Answer)) throw unsafeDns();
          resolve(result.Answer.filter(({ type }) => type === 1).map(({ data }) => ({ address: data, family: 4 })));
        } catch { reject(unsafeDns()); }
      });
    });
    request.on("error", () => reject(signal.aborted ? signal.reason : unsafeDns()));
    request.end();
  });
}

export async function selectProviderAddress(host: string, addresses: ProviderAddress[], signal: AbortSignal,
  resolveOfficial = lookupOfficialPublicAddresses) {
  // Some local proxies return synthetic addresses in the benchmark network.
  // Re-resolve only built-in hosts and retain the public-address check below.
  if (officialHosts.has(host) && addresses.length && addresses.every(({ address }) =>
    isIP(address) === 4 && ipaddr.IPv4.parse(address).match(proxyDnsRange, 15))) {
    addresses = await resolveOfficial(host, signal);
  }
  signal.throwIfAborted();
  if (!addresses.length || addresses.some(({ address, family }) => isIP(address) !== family || !isPublicProviderAddress(address))) throw unsafeDns();
  return addresses.find(({ family }) => family === 4) ?? addresses[0];
}

export type ProviderTransport = (url: URL, key: string, payload: object, signal: AbortSignal) => Promise<Response>;

export const sendToProvider: ProviderTransport = async (url, key, payload, signal) => {
  signal.throwIfAborted();
  let abortLookup: () => void = () => undefined;
  const cancelled = new Promise<never>((_resolve, reject) => {
    abortLookup = () => reject(signal.reason);
    signal.addEventListener("abort", abortLookup, { once: true });
  });
  const dns = lookup(url.hostname, { all: true }).catch(() => { throw unsafeDns(); });
  const addresses = await Promise.race([dns, cancelled]).finally(() => signal.removeEventListener("abort", abortLookup));
  signal.throwIfAborted();
  const pinned = await selectProviderAddress(url.hostname, addresses, signal);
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
        reject(incoming.statusCode === 401 || incoming.statusCode === 403
          ? new AppError("AI_PROVIDER_AUTH_REJECTED", 502, "已连接供应商，但供应商拒绝了认证。请核对 API Key 和模型权限。")
          : upstreamFailure());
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
