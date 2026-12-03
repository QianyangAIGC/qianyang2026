import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { ProviderConfig } from "@/features/ai-gateway/contracts";
import { AppError } from "@/server/errors";
import { providerSecret, providerTarget } from "./transport";

type StoredCredential = { id: string; encryptedApiKey: string | null };

function encryptionKey() {
  const value = process.env.STUDIO_AI_CREDENTIAL_KEY;
  if (!value || !/^[A-Za-z0-9+/]{43}=$/.test(value)) {
    throw new AppError("AI_CREDENTIAL_STORAGE_UNAVAILABLE", 503, "请先在服务端配置 STUDIO_AI_CREDENTIAL_KEY 以启用密钥保存。");
  }
  return Buffer.from(value, "base64");
}

function credentialScope(id: string, config: ProviderConfig) {
  return Buffer.from(JSON.stringify(["studio-ai-key-v1", id, config.driver, providerTarget(config).href]));
}

export function encryptProviderKey(id: string, config: ProviderConfig, secret: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), nonce);
  cipher.setAAD(credentialScope(id, config));
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [nonce, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64url")).join(".");
}

export function readProviderKey(config: ProviderConfig, stored?: StoredCredential) {
  if (!stored?.encryptedApiKey) return providerSecret(config.secretRef);
  const key = encryptionKey();
  const scope = credentialScope(stored.id, config);
  try {
    const [nonce, tag, ciphertext] = stored.encryptedApiKey.split(".").map((part) => Buffer.from(part, "base64url"));
    const decipher = createDecipheriv("aes-256-gcm", key, nonce, { authTagLength: 16 });
    decipher.setAAD(scope);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    throw new AppError("AI_CREDENTIAL_UNAVAILABLE", 422, "无法使用已保存的 API Key，请检查加密配置，或重新输入密钥并测试。");
  }
}

export function requireProviderKey(key: string | undefined): string {
  if (!key) throw new AppError("AI_KEY_MISSING", 503, "服务端缺少此供应商的 API Key 配置。");
  return key;
}
