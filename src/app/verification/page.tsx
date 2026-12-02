import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { VerificationPanel } from "@/features/verification/panel";
import styles from "@/components/verification/shell.module.css";
import { verificationEnabled } from "@/server/verification/access";
export const metadata = { title: "基础服务验证 · AIGC Studio", robots: { index: false, follow: false } };

export default async function VerificationPage() {
  await connection();
  if (!verificationEnabled()) notFound();
  return <main className={styles.shell}><div className={styles.panel}>
    <Link href="/">← 工作室首页</Link><h1>基础服务验证</h1>
    <p>仅在隔离环境启用。令牌由本机或 Coze 环境变量配置，输入后仅驻留当前页面内存。数据库与存储测试会写入随机测试记录，读取并清理。</p>
    <VerificationPanel />
    <div className={styles.actions}><Link className={styles.secondary} href="/verification/glb">GLB 加载测试</Link></div>
  </div></main>;
}
