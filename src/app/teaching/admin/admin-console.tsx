"use client";
import { FormEvent, useEffect, useState } from "react";
type Account = {
  auth_user_id: string;
  display_name: string;
  role: string;
  status: string;
  login_accounts: { username: string } | null;
};
type ClassItem = {
  id: string;
  name: string;
  status: string;
  teacher_user_id: string | null;
};
export default function AdminConsole({ displayName }: { displayName: string }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [message, setMessage] = useState("");
  async function load() {
    const [a, c] = await Promise.all([
      fetch("/api/admin/accounts").then((r) => r.json()),
      fetch("/api/admin/classes").then((r) => r.json()),
    ]);
    setAccounts(a.accounts ?? []);
    setClasses(c.classes ?? []);
  }
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  async function createTeacher(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const r = await fetch("/api/admin/accounts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        username: f.get("username"),
        displayName: f.get("displayName"),
        initialPassword: f.get("initialPassword"),
      }),
    });
    const b = await r.json();
    setMessage(r.ok ? "讲师已创建；密码未被返回或记录。" : b.error?.message);
    if (r.ok) {
      e.currentTarget.reset();
      await load();
    }
  }
  async function createClass(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const r = await fetch("/api/admin/classes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: f.get("name") }),
    });
    setMessage(r.ok ? "班级已创建" : (await r.json()).error?.message);
    if (r.ok) {
      e.currentTarget.reset();
      await load();
    }
  }
  async function disableAccount(userId: string) {
    if (!window.confirm("确认停用该讲师？其现有 Session 将立即失效。")) return;
    const response = await fetch(`/api/admin/accounts/${userId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "disable" }),
    });
    const body = await response.json();
    setMessage(response.ok ? "讲师账号已停用" : body.error?.message);
    if (response.ok) await load();
  }
  async function resetPassword(
    event: FormEvent<HTMLFormElement>,
    userId: string,
  ) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const response = await fetch(`/api/admin/accounts/${userId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "reset_password",
        newPassword: form.get("newPassword"),
      }),
    });
    const body = await response.json();
    setMessage(
      response.ok
        ? "临时密码已重置；该讲师的 Session 已失效，下次登录必须修改密码。"
        : body.error?.message,
    );
    if (response.ok) event.currentTarget.reset();
  }
  async function assignClass(
    event: FormEvent<HTMLFormElement>,
    classId: string,
  ) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const response = await fetch(`/api/admin/classes/${classId}/assign`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        leadTeacherId: form.get("leadTeacherId"),
        assistantIds: form.getAll("assistantIds"),
      }),
    });
    const body = await response.json();
    setMessage(response.ok ? "班级讲师绑定已更新" : body.error?.message);
    if (response.ok) await load();
  }
  const teachers = accounts.filter((account) => account.role === "teacher");
  return (
    <main className="mx-auto max-w-5xl p-8">
      <h1 className="text-3xl font-semibold">管理员工作台</h1>
      <p className="mt-1 text-slate-500">你好，{displayName}</p>
      {message && (
        <div className="mt-5 rounded-lg bg-amber-50 p-4 text-sm">{message}</div>
      )}
      <div className="mt-8 grid gap-8 md:grid-cols-2">
        <section className="rounded-xl border p-5">
          <h2 className="text-xl font-medium">创建讲师</h2>
          <form onSubmit={createTeacher} className="mt-4 grid gap-3">
            <input
              name="username"
              placeholder="用户名"
              required
              className="rounded border p-2"
            />
            <input
              name="displayName"
              placeholder="显示名称"
              required
              className="rounded border p-2"
            />
            <input
              name="initialPassword"
              type="password"
              minLength={12}
              placeholder="独立初始密码（至少12位，含大小写和数字）"
              required
              className="rounded border p-2"
            />
            <button className="ui-primary rounded p-2">
              创建账号
            </button>
          </form>
          <ul className="mt-5 space-y-2">
            {accounts.map((a) => (
              <li
                key={a.auth_user_id}
                className="rounded bg-slate-50 p-3 text-sm"
              >
                <p>
                  {a.display_name} · {a.login_accounts?.username} · {a.role} ·{" "}
                  {a.status}
                </p>
                {a.role === "teacher" && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={a.status === "disabled"}
                      onClick={() => void disableAccount(a.auth_user_id)}
                      className="rounded border border-red-300 px-3 py-1 text-red-700 disabled:opacity-40"
                    >
                      停用
                    </button>
                    <form
                      onSubmit={(event) =>
                        void resetPassword(event, a.auth_user_id)
                      }
                      className="flex flex-1 gap-2"
                    >
                      <input
                        name="newPassword"
                        type="password"
                        minLength={12}
                        required
                        placeholder="新临时密码"
                        className="min-w-0 flex-1 rounded border px-2 py-1"
                      />
                      <button className="rounded border px-3 py-1">重置</button>
                    </form>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-xl border p-5">
          <h2 className="text-xl font-medium">班级</h2>
          <form onSubmit={createClass} className="mt-4 flex gap-2">
            <input
              name="name"
              placeholder="班级名称"
              required
              className="min-w-0 flex-1 rounded border p-2"
            />
            <button className="ui-primary rounded px-4">
              创建
            </button>
          </form>
          <ul className="mt-5 space-y-2">
            {classes.map((c) => (
              <li key={c.id} className="rounded bg-slate-50 p-3 text-sm">
                <p>
                  {c.name} · {c.teacher_user_id ? "已分配主讲师" : "未分配"}
                </p>
                <form
                  onSubmit={(event) => void assignClass(event, c.id)}
                  className="mt-3 grid gap-2"
                >
                  <select
                    name="leadTeacherId"
                    required
                    defaultValue={c.teacher_user_id ?? ""}
                    className="rounded border p-2"
                  >
                    <option value="" disabled>
                      选择主讲师
                    </option>
                    {teachers
                      .filter((teacher) => teacher.status === "active")
                      .map((teacher) => (
                        <option
                          key={teacher.auth_user_id}
                          value={teacher.auth_user_id}
                        >
                          {teacher.display_name}（
                          {teacher.login_accounts?.username}）
                        </option>
                      ))}
                  </select>
                  <label className="text-xs text-slate-600">
                    助教（可多选）
                    <select
                      name="assistantIds"
                      multiple
                      className="mt-1 h-24 w-full rounded border p-2"
                    >
                      {teachers
                        .filter((teacher) => teacher.status === "active")
                        .map((teacher) => (
                          <option
                            key={teacher.auth_user_id}
                            value={teacher.auth_user_id}
                          >
                            {teacher.display_name}（
                            {teacher.login_accounts?.username}）
                          </option>
                        ))}
                    </select>
                  </label>
                  <button className="ui-primary rounded p-2">
                    保存绑定
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
