import Link from "next/link";
import { notFound } from "next/navigation";
import { ResetAcceptanceButton } from "./acceptance-client";

export const dynamic = "force-dynamic";

export default async function AcceptancePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  const { acceptanceStatus } = await import("@/server/dev/acceptance");
  const status = await acceptanceStatus();
  const ready = status.database === "connected";
  const accounts = [
    ["管理员登录", "admin", "用户名：uat_admin"],
    ["讲师A登录", "teacher-a", "用户名：uat_teacher_a"],
    ["讲师B登录", "teacher-b", "用户名：uat_teacher_b"],
  ];
  const students = [
    ["基础班学生入口", "/api/dev/acceptance/student/basic"],
    ["进阶班学生入口", "/api/dev/acceptance/student/advanced"],
  ];
  return (
    <main className="mx-auto min-h-screen max-w-5xl p-5 sm:p-10">
      <p className="text-sm font-semibold text-violet-700">仅限开发环境</p>
      <h1 className="mt-1 text-3xl font-bold">本地UAT验收台</h1>
      <p className="mt-2 text-slate-600">页面不展示密码、完整学生Token或服务端密钥。</p>

      <section className="mt-6 grid gap-3 rounded-2xl border bg-white p-5 sm:grid-cols-4">
        <div><span className="text-xs text-slate-500">应用服务</span><strong className="block">{status.service === "ready" ? "正常" : status.service}</strong></div>
        <div><span className="text-xs text-slate-500">数据库环境</span><strong className="block">{status.environment === "isolated_test" ? "独立测试库" : "未配置测试库"}</strong></div>
        <div><span className="text-xs text-slate-500">数据库状态</span><strong className="block">{status.database === "connected" ? "已连接" : status.database === "migration_required" ? "需要迁移" : "不可用"}</strong></div>
        <div><span className="text-xs text-slate-500">Auth状态</span><strong className="block">{status.auth === "connected" ? "已连接" : "不可用"}</strong></div>
        <div className="sm:col-span-4"><span className="text-xs text-slate-500">已验证迁移版本</span><p className="mt-1 text-sm">{status.migrations.length ? status.migrations.join("、") : "尚未验证"}</p></div>
      </section>

      {!ready && <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">测试数据库尚未配置。为避免误连生产库，账号入口和重置功能暂不可用于完整流程。</div>}

      <section className="mt-6 grid gap-3 sm:grid-cols-2">
        {accounts.map(([label, kind, hint]) => (
          <form key={label} action={`/api/dev/acceptance/login/${kind}`} method="post" className={`rounded-xl border bg-white p-4 ${ready ? "hover:border-violet-400" : "opacity-50"}`}>
            <strong>{label}</strong><span className="mt-1 block text-sm text-slate-500">{hint}</span>
            <button disabled={!ready} className="mt-3 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-40">使用真实Auth进入</button>
          </form>
        ))}
        {students.map(([label, href]) => (
          <Link key={label} href={ready ? href : "#"} aria-disabled={!ready} className={`rounded-xl border bg-white p-4 ${ready ? "hover:border-violet-400" : "pointer-events-none opacity-50"}`}>
            <strong>{label}</strong><span className="mt-1 block text-sm text-slate-500">通过本地重定向隐藏Token</span>
          </Link>
        ))}
      </section>

      <section className="mt-6 rounded-2xl border bg-white p-5">
        <h2 className="font-semibold">测试数据维护</h2>
        <p className="my-3 text-sm text-slate-600">重置仅清理固定UAT用户名关联的数据。临时密码写入被Git忽略的本地文件。</p>
        <ResetAcceptanceButton enabled={ready} />
        <code className="mt-3 block rounded bg-slate-950 p-3 text-sm text-white">npm run acceptance:credentials</code>
      </section>
    </main>
  );
}
