"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function ChangePasswordPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void fetch("/api/auth/me").then((response) => {
      if (!response.ok) router.replace("/login");
    });
  }, [router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get("newPassword") ?? "");
    const confirmation = String(form.get("confirmation") ?? "");
    if (newPassword !== confirmation) {
      setError("两次输入的密码不一致");
      setLoading(false);
      return;
    }
    try {
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ newPassword }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? "密码修改失败");
      router.replace("/login?passwordChanged=1");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "密码修改失败");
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
        <h1 className="text-2xl font-semibold">请设置新密码</h1>
        <p className="mt-2 text-sm text-slate-500">
          首次登录或管理员重置密码后，必须先设置个人密码。
        </p>
        <input
          name="newPassword"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
          placeholder="至少12位，包含大小写字母和数字"
          className="mt-6 w-full rounded-lg border p-3"
        />
        <input
          name="confirmation"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
          placeholder="再次输入新密码"
          className="mt-3 w-full rounded-lg border p-3"
        />
        {error && (
          <p role="alert" className="mt-4 text-sm text-red-600">
            {error}
          </p>
        )}
        <button
          disabled={loading}
          className="ui-primary mt-6 w-full rounded-lg p-3 font-medium disabled:opacity-60"
        >
          {loading ? "提交中…" : "修改密码并重新登录"}
        </button>
      </form>
    </main>
  );
}
