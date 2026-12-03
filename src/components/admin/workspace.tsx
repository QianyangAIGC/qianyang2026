"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Dialog } from "@/components/studio/controls";
import { StudioIcon } from "@/components/studio/primitives";
import { adminEntries, adminGroups, adminHref } from "@/features/admin/navigation";
import { adminRequest, AdminRequestError } from "@/features/admin/http";
import styles from "./workspace.module.css";

export function AdminSidebar({ close }: { close?: () => void }) {
  const pathname = usePathname();
  return <nav aria-label="后台菜单">
    {adminGroups.map((group) => <div key={group.title} className={styles.navGroup}>
      <p className={styles.navTitle}>{group.title}</p>
      <ul>{group.entries.map((entry) => {
        const href = adminHref(entry.path);
        return <li key={href}><Link href={href} onClick={close} className={styles.navLink}
          aria-current={pathname === href ? "page" : undefined}><StudioIcon name={entry.icon} size={17} />{entry.title}</Link></li>;
      })}</ul>
    </div>)}
  </nav>;
}

export function AdminHeader({ displayName }: { displayName: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function logout() {
    setBusy(true);
    setError("");
    try {
      await adminRequest("/api/v1/auth/logout", { method: "POST" });
      router.replace("/admin/login");
      router.refresh();
    } catch (failure) {
      if (failure instanceof AdminRequestError && failure.status === 401) {
        router.replace("/admin/login");
        router.refresh();
      } else setError(failure instanceof Error ? failure.message : "退出失败，请重试。");
    } finally { setBusy(false); }
  }
  const current = adminEntries.find((item) => adminHref(item.path) === pathname);
  return <header className={styles.header}>
    <div className={styles.headerTrail}>
      <div className={styles.mobileNav}><Dialog open={navigationOpen} onOpenChange={setNavigationOpen}
        trigger={<button className={styles.button} type="button"><StudioIcon name="menu" size={16} /> 菜单</button>}
        title="后台菜单" description="选择要打开的管理页面。"><AdminSidebar close={() => setNavigationOpen(false)} /></Dialog></div>
      <span>Studio 后台</span><span aria-hidden="true">/</span><strong>{current?.title ?? "企业管理"}</strong>
    </div>
    <div className={styles.actions}><span className={styles.identity}>{displayName}</span>
      <button className={styles.button} type="button" disabled={busy} onClick={() => void logout()}>{busy ? "退出中…" : "退出登录"}</button>
    </div>
    {error && <p role="alert" className={styles.feedback} data-error="true">{error}</p>}
  </header>;
}

export function AdminLayout({ displayName, brandName, children }: { displayName: string; brandName: string; children: ReactNode }) {
  return <div className={`studio-theme ${styles.theme} ${styles.shell}`}>
    <aside className={styles.sidebar}><div className={styles.sideInner}>
      <Link className={styles.brand} href="/admin"><span className={styles.brandMark} aria-hidden="true" />
        <span><strong>{brandName}</strong><small>企业管理后台</small></span></Link>
      <AdminSidebar />
    </div></aside>
    <div><AdminHeader displayName={displayName} /><main className={styles.main}>{children}</main></div>
  </div>;
}
