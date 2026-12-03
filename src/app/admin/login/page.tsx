import { readBrandName } from "@/server/studio/brand-public";
import Image from "next/image";
import { AppError } from "@/server/errors";
import { redirect } from "next/navigation";
import { requireStudioAdmin } from "@/server/studio/admin/auth";
import { AdminLoginForm } from "@/features/admin/login";
import styles from "@/components/admin/workspace.module.css";

export const metadata = { title: "企业后台登录" };

export default async function LoginPage() {
  const session = await requireStudioAdmin().catch((error: unknown) => {
    if (error instanceof AppError && [401, 403].includes(error.status)) return null;
    throw error;
  });
  if (session) redirect("/admin");
  return <main className={`studio-theme ${styles.theme} ${styles.loginFrame}`}>
    <div className={styles.login}>
      <div className={styles.brand}><span className={styles.brandMark} aria-hidden="true" /><strong>{await readBrandName()}</strong></div>
      <h1>企业后台登录</h1><p className={styles.subtle}>使用企业管理员账号访问内容工作区。</p>
      <AdminLoginForm />
    </div>
    <div className={styles.loginArt}><figure>
      <Image width={1000} height={1000} sizes="(min-width: 701px) 42vw, 1px" src="/design-preview/limestone-study.webp" alt="" />
      <figcaption>Form &amp; light · Studio 视觉样片</figcaption>
    </figure></div>
  </main>;
}
