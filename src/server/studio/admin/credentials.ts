import "server-only";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError } from "@/server/errors";

const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password, salt, 64, options, (error, key) => error ? reject(error) : resolve(key));
});

export async function hashAdminPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt-v1:${salt.toString("hex")}:${key.toString("hex")}`;
}

export async function verifyAdminPassword(password: string, encoded: string | null | undefined) {
  const match = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(encoded ?? "");
  const candidate = await derive(password, match ? Buffer.from(match[1], "hex") : Buffer.alloc(16));
  return timingSafeEqual(candidate, match ? Buffer.from(match[2], "hex") : Buffer.alloc(64)) && !!match;
}

export function configuredProvider() {
  const provider = process.env.STUDIO_AUTH_PROVIDER ?? "postgres";
  if (provider !== "postgres" && provider !== "supabase") throw new AppError("AUTH_CONFIG", 503, "身份服务尚未配置");
  return provider;
}

export async function verifyEnterpriseSupabase(email: string, password: string) {
  const url = z.url({ protocol: /^https$/ }).safeParse(process.env.STUDIO_AUTH_SUPABASE_URL);
  const key = process.env.STUDIO_AUTH_SUPABASE_KEY;
  if (!url.success || !key) throw new AppError("AUTH_CONFIG", 503, "企业身份服务尚未配置");
  const client = createClient(url.data, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(6000) }) },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error && (!error.status || error.status >= 500)) throw new AppError("AUTH_CONFIG", 503, "企业身份服务暂不可用");
  return error ? null : data.user?.id ?? null;
}
