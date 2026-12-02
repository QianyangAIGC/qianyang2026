"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: String(form.get("username") ?? "").trim(),
          password: form.get("password"),
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? "登录失败");
      const meResponse = await fetch("/api/auth/me", { cache: "no-store" });
      const me = await meResponse.json();
      if (!meResponse.ok || !me.user)
        throw new Error(me.error?.message ?? "登录状态确认失败，请重试");
      router.replace(
        me.user.mustChangePassword
          ? "/change-password"
          : me.user.role === "admin"
            ? "/teaching/admin"
            : "/teacher",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "登录失败");
    } finally {
      setLoading(false);
    }
  }
  return (
    <main className="grid min-h-screen place-items-center bg-[var(--page-background)] p-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl"
      >
        <h1 className="text-2xl font-semibold text-slate-900">红喵教学平台</h1>
        <p className="mt-2 text-sm text-slate-500">
          使用管理员分配的用户名和密码，不需要填写邮箱
        </p>
        <label className="mt-6 block text-sm">
          用户名
          <input
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            required
            className="mt-2 w-full rounded-lg border p-3"
          />
        </label>
        <label className="mt-4 block text-sm">
          密码
          <span className="mt-2 flex rounded-lg border focus-within:ring-2 focus-within:ring-red-200">
            <input
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              minLength={8}
              onKeyDown={(event) =>
                setCapsLock(event.getModifierState("CapsLock"))
              }
              onKeyUp={(event) =>
                setCapsLock(event.getModifierState("CapsLock"))
              }
              className="min-w-0 flex-1 rounded-l-lg p-3 outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="shrink-0 rounded-r-lg px-3 text-sm text-slate-600 hover:bg-slate-50"
              aria-label={showPassword ? "隐藏密码" : "显示密码"}
            >
              {showPassword ? "隐藏" : "显示"}
            </button>
          </span>
        </label>
        {capsLock && (
          <p className="mt-2 text-sm text-amber-700">大写锁定已开启</p>
        )}
        {error && (
          <p role="alert" className="mt-4 text-sm text-red-600">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={loading}
          className="ui-primary mt-6 w-full rounded-lg p-3 font-medium disabled:opacity-60"
        >
          {loading ? "登录中…" : "登录"}
        </button>
        <p className="mt-4 text-center text-xs leading-5 text-slate-500">
          首次登录会要求设置个人密码；忘记密码请联系管理员重置
        </p>
      </form>
    </main>
  );
}
