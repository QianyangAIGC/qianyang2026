"use client";

import { useRef, useState, type FormEvent } from "react";
import { adminJson, adminRequest } from "@/features/admin/http";
import { budgetBands, briefInput, leadInput, projectTypes } from "./contracts";
import styles from "./leads.module.css";

export function ContactForm() {
  const form = useRef<HTMLFormElement>(null);
  const id = useRef<string | undefined>(undefined);
  const [summary, setSummary] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  function brief(fields: FormData) { return { projectType: fields.get("projectType"), requirement: fields.get("requirement"),
    budget: fields.get("budget"), deliveryDate: fields.get("deliveryDate") }; }

  async function generate() {
    if (!form.current) return;
    setError("");
    const input = briefInput.safeParse(brief(new FormData(form.current)));
    if (!input.success) { setError("请填写至少 10 字的项目需求再整理摘要。"); return; }
    setBusy("summary");
    try { setSummary((await adminRequest<{ summary: string }>("/api/v1/leads/summary", adminJson("POST", input.data))).summary); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "暂时无法整理摘要。"); }
    finally { setBusy(""); }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    id.current ??= crypto.randomUUID();
    const input = leadInput.safeParse({ ...brief(fields), organization: fields.get("organization"), contactName: fields.get("contactName"),
      contact: fields.get("contact"), submissionId: id.current, summary: summary ?? "", consent: fields.has("consent") });
    if (!input.success) { setError("请检查企业名称、联系人、邮箱或电话、需求描述与提交确认。"); return; }
    setError(""); setBusy("submit");
    try { await adminRequest("/api/v1/leads", adminJson("POST", input.data)); setSubmitted(true); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "暂时无法提交需求。"); }
    finally { setBusy(""); }
  }

  if (submitted) return <p className={styles.form} role="status">已收到您的商务需求。工作室将通过您填写的联系方式跟进。</p>;
  return <form ref={form} onSubmit={(event) => void send(event)} className={styles.form} aria-label="商务需求">
    <div className={styles.grid}>
      <label>企业名称<input name="organization" autoComplete="organization" required maxLength={160} /></label>
      <label>联系人<input name="contactName" autoComplete="name" required maxLength={100} /></label>
      <label>邮箱或电话<input name="contact" required maxLength={160} /></label>
      <label>项目类型<select name="projectType">{projectTypes.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>预算区间<select name="budget">{budgetBands.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>预计交付日期<input type="date" name="deliveryDate" /></label>
    </div>
    <label>需求描述<textarea name="requirement" rows={6} minLength={10} maxLength={1500} required /></label>
    <div><button className={styles.outline} type="button" disabled={!!busy} onClick={() => void generate()}>{busy === "summary" ? "整理中…" : "使用 AI 整理摘要"}</button>
      <p className={styles.note}>整理摘要会将项目简报发送给已配置的模型。请勿在描述中输入个人资料或敏感信息。</p></div>
    {summary !== null && <label>需求摘要（可编辑）<textarea rows={4} value={summary} maxLength={1500} onChange={(event) => setSummary(event.target.value)} /></label>}
    <label className={styles.consent}><input type="checkbox" name="consent" required /> 我确认提交上述信息，并同意工作室为跟进需求保存 180 天。</label>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <div><button className={styles.primary} type="submit" disabled={!!busy}>{busy === "submit" ? "提交中…" : "确认并提交需求"}</button></div>
  </form>;
}
