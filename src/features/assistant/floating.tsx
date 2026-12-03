"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { StudioIcon } from "@/components/studio/primitives";
import type { StudioIconName } from "@/lib/studio-icon-keys";
import { AdvisorWorkspace } from "./workspace";
import styles from "./floating.module.css";

export function FloatingAdvisor({ label, icon, href }: { label: string; icon: StudioIconName; href: string }) {
  const [opened, setOpened] = useState(false);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const path = usePathname();
  const pagePath = /^\/(?:projects|services|showroom)\/[a-z0-9-]+$/.test(path) ? path : undefined;
  const fullPage = pagePath ? `/assistant?from=${encodeURIComponent(pagePath)}` : href;
  useEffect(() => { if (open) title.current?.focus(); }, [open]);
  const restoreFocus = () => requestAnimationFrame(() => trigger.current?.focus());

  return <Dialog.Root modal={false} open={open} onOpenChange={(next) => { setOpen(next); if (next) setOpened(true); }}>
    <Dialog.Trigger ref={trigger} className={styles.trigger} type="button" aria-label={`打开${label}`}>
      <StudioIcon name={icon} size={19} /> AI 助手
    </Dialog.Trigger>
    {opened && <Dialog.Portal forceMount>
      <Dialog.Content className={`studio-theme ${styles.panel}`} aria-describedby={undefined}
        onOpenAutoFocus={(event) => event.preventDefault()} onEscapeKeyDown={() => { if (open) restoreFocus(); }}>
        <header className={styles.header}>
          <Dialog.Title ref={title} tabIndex={-1} className={styles.title}><StudioIcon name={icon} size={18} />{label}</Dialog.Title>
          <Link href={fullPage} className={styles.link} aria-label="打开完整问答"><StudioIcon name="arrowUpRight" size={18} /></Link>
          <Dialog.Close type="button" className={styles.link} aria-label="收起 AI 助手" onClick={restoreFocus}><StudioIcon name="close" size={19} /></Dialog.Close>
        </header>
        <AdvisorWorkspace key={path} pagePath={pagePath} compact />
      </Dialog.Content>
    </Dialog.Portal>}
  </Dialog.Root>;
}
