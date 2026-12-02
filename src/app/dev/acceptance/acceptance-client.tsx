"use client";

import { useState } from "react";

export function ResetAcceptanceButton({ enabled }: { enabled: boolean }) {
  const [state, setState] = useState("");
  async function reset() {
    if (!confirm("确认删除并重新创建仅限UAT命名的本地测试数据？")) return;
    setState("正在重置…");
    const response = await fetch("/api/dev/acceptance/reset", { method: "POST" });
    const body = await response.json().catch(() => null);
    setState(response.ok ? "重置完成，请在本机终端查看临时密码。" : (body?.error?.message ?? "重置失败"));
    if (response.ok) location.reload();
  }
  return (
    <div>
      <button type="button" onClick={reset} disabled={!enabled || state === "正在重置…"} className="rounded-lg bg-red-700 px-4 py-2 font-medium text-white disabled:cursor-not-allowed disabled:opacity-40">
        {state === "正在重置…" ? state : "重置本地测试数据"}
      </button>
      {state && state !== "正在重置…" && <p className="mt-2 text-sm" role="status">{state}</p>}
    </div>
  );
}
