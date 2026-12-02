import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { GlbVerification } from "@/features/verification/glb";
import styles from "@/components/verification/shell.module.css";
import { verificationEnabled } from "@/server/verification/access";
export const metadata = { title: "GLB 加载验证 · AIGC Studio", robots: { index: false, follow: false } };

export default async function GlbPage() {
  await connection();
  const probes = verificationEnabled();
  if (!probes && process.env.NODE_ENV !== "development") notFound();
  return <main className={styles.shell}><div className={styles.panel}>
    {probes ? <Link href="/verification">← 基础服务验证</Link> : <Link href="/design-system">← 设计系统</Link>}<h1>最小 GLB 加载</h1>
    <p>原创八面体测试资产，通过真实 GLTFLoader 加载本地 GLB，再交由 WebGL 渲染。它仅用于技术验证，不是正式作品或首页主视觉。</p>
    <GlbVerification />
  </div></main>;
}
