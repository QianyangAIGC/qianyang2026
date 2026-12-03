"use client";

import { useEffect, useState } from "react";
import { AdvisorChat } from "./chat";
import type { AdvisorAvailability } from "./contracts";

export function AdvisorWorkspace({ pagePath, compact }: { pagePath?: string; compact?: boolean }) {
  const [availability, setAvailability] = useState<AdvisorAvailability>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/v1/assistant", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("问答暂时不可用，请稍后重试。");
        const { data } = await response.json() as { data: AdvisorAvailability };
        if (!controller.signal.aborted) setAvailability(data);
      } catch {
        if (!controller.signal.aborted) setError("问答暂时不可用，请稍后重试。");
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  if (availability) return <AdvisorChat {...availability} pagePath={pagePath} compact={compact} />;
  if (error) return <div>
    <p role="alert">{error}</p>
    <button type="button" onClick={() => { setError(""); setAttempt((value) => value + 1); }}>重试</button>
  </div>;
  return <p role="status">正在加载问答…</p>;
}
