"use client";
import { ErrorState } from "@/components/studio/primitives";
import styles from "@/components/admin/workspace.module.css";

export default function AdminError({ reset }: { error: Error; reset: () => void }) {
  return <main className={`studio-theme ${styles.theme} ${styles.main}`}><ErrorState
    title="后台暂不可用" description="请确认数据库和后台配置后重试。"
    action={<button type="button" className={styles.button} onClick={reset}>重试</button>} />
  </main>;
}
