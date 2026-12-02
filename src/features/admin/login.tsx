"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FormField } from "@/components/studio/controls";
import styles from "@/components/admin/workspace.module.css";
import { adminJson, adminRequest } from "./http";

export function AdminLoginForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await adminRequest("/api/v1/auth/login", adminJson("POST", { username: form.get("username"), password: form.get("password") }));
      router.replace("/admin");
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "登录失败，请重试。");
    } finally { setBusy(false); }
  }
  return <form onSubmit={(event) => void submit(event)}>
    <FormField label="用户名" name="username" autoComplete="username" maxLength={100} required />
    <FormField label="密码" name="password" type="password" autoComplete="current-password" maxLength={256} required />
    {error && <p role="alert" className={styles.feedback} data-error="true">{error}</p>}
    <button className={styles.button} type="submit" data-kind="primary" disabled={busy}>{busy ? "正在登录…" : "登录后台"}</button>
  </form>;
}
