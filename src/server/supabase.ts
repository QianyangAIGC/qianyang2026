import "server-only";
import { createClient } from "@supabase/supabase-js";
import { AppError } from "./errors";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new AppError("SERVER_NOT_CONFIGURED", 503, "服务尚未配置");
  return value;
}

export function serviceClient() {
  return createClient(
    required("NEXT_PUBLIC_SUPABASE_URL"),
    required("SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
}
