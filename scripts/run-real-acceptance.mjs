import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const base = process.env.ACCEPTANCE_BASE_URL ?? "http://localhost:3000";
const credentials = JSON.parse(
  await readFile(resolve(".local", "acceptance-credentials.json"), "utf8"),
);
const report = { checks: [], httpStatusCounts: {}, generatedAt: new Date().toISOString() };

function record(name, passed, detail) {
  report.checks.push({ name, passed, detail });
  if (!passed) throw new Error(`${name}: ${detail}`);
}

async function request(path, options = {}) {
  const response = await fetch(`${base}${path}`, options);
  report.httpStatusCounts[response.status] = (report.httpStatusCounts[response.status] ?? 0) + 1;
  const body = await response.json().catch(() => null);
  return { response, body };
}

async function login(username) {
  const account = credentials.accounts.find((item) => item.username === username);
  if (!account) throw new Error(`missing local credential: ${username}`);
  const { response } = await request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password: account.password }),
  });
  record(`${username}登录`, response.status === 200, `HTTP ${response.status}`);
  const cookie = response.headers.get("set-cookie")?.split(";", 1)[0];
  record(`${username}获得HttpOnly会话`, Boolean(cookie?.startsWith("hm_session=")), "会话Cookie未建立");
  return cookie;
}

const adminCookie = await login("uat_admin");
let result = await request("/api/auth/me", { headers: { cookie: adminCookie } });
record("管理员刷新后Session有效", result.response.status === 200 && result.body?.user?.role === "admin", `HTTP ${result.response.status}`);
result = await request("/api/admin/accounts", { headers: { cookie: adminCookie } });
const acceptanceUsernames = new Set(["uat_admin", "uat_teacher_a", "uat_teacher_b"]);
const acceptanceAccounts = (result.body?.accounts ?? []).filter((account) =>
  acceptanceUsernames.has(account.login_accounts?.username),
);
record("管理员看到三个真实验收账号", result.response.status === 200 && acceptanceAccounts.length === 3, `验收账号数 ${acceptanceAccounts.length}`);
record("账号接口不返回内部邮箱", !JSON.stringify(result.body).includes("internal_email") && !JSON.stringify(result.body).includes("@auth.invalid"), "检测到内部邮箱");
result = await request("/api/admin/classes", { headers: { cookie: adminCookie } });
const acceptanceClasses = (result.body?.classes ?? []).filter((item) =>
  ["UAT基础班", "UAT进阶班"].includes(item.name),
);
record("管理员看到两个测试班级", result.response.status === 200 && acceptanceClasses.length === 2, `测试班级数 ${acceptanceClasses.length}`);

const teacherACookie = await login("uat_teacher_a");
result = await request("/api/auth/me", { headers: { cookie: teacherACookie } });
record("讲师A刷新后Session有效", result.response.status === 200 && result.body?.user?.role === "teacher", `HTTP ${result.response.status}`);
const teacherADashboard = await request("/api/teacher/dashboard", { headers: { cookie: teacherACookie } });
const aClasses = teacherADashboard.body?.classes ?? [];
record("讲师A只看到基础班", teacherADashboard.response.status === 200 && aClasses.length === 1 && aClasses[0]?.classes?.name === "UAT基础班", `可见班级 ${aClasses.map((item) => item.classes?.name).join("、")}`);
const aCourseware = teacherADashboard.body?.courseware?.[0];
const aLessons = teacherADashboard.body?.lessons ?? [];
record("讲师A拥有两个课次及课件", Boolean(aCourseware) && aLessons.length === 2, `课次 ${aLessons.length}`);

const loaded = await request(`/api/teacher/courseware/${aCourseware.id}`, { headers: { cookie: teacherACookie } });
record("编辑器课件可加载", loaded.response.status === 200 && loaded.body?.courseware?.document?.slides?.length >= 2, `HTTP ${loaded.response.status}`);
const marker = `真实验收保存 ${new Date().toISOString()}`;
loaded.body.courseware.document.slides[0].notes = marker;
const saved = await request(`/api/teacher/courseware/${aCourseware.id}`, {
  method: "PUT",
  headers: { cookie: teacherACookie, "content-type": "application/json" },
  body: JSON.stringify({ expectedVersion: loaded.body.courseware.version, document: loaded.body.courseware.document }),
});
record("课件保存成功", saved.response.status === 200 && saved.body?.version === loaded.body.courseware.version + 1, `HTTP ${saved.response.status}`);
const reloaded = await request(`/api/teacher/courseware/${aCourseware.id}`, { headers: { cookie: teacherACookie } });
record("刷新后课件内容不丢失", reloaded.body?.courseware?.document?.slides?.[0]?.notes === marker, "保存标记未读回");
const presentResponse = await fetch(`${base}/teacher/courseware/${aCourseware.id}/present`, { headers: { cookie: teacherACookie }, redirect: "manual" });
report.httpStatusCounts[presentResponse.status] = (report.httpStatusCounts[presentResponse.status] ?? 0) + 1;
record("演示模式路由可访问", presentResponse.status === 200, `HTTP ${presentResponse.status}`);

const teacherBCookie = await login("uat_teacher_b");
const teacherBDashboard = await request("/api/teacher/dashboard", { headers: { cookie: teacherBCookie } });
const bClasses = teacherBDashboard.body?.classes ?? [];
record("讲师B只看到进阶班", teacherBDashboard.response.status === 200 && bClasses.length === 1 && bClasses[0]?.classes?.name === "UAT进阶班", `可见班级 ${bClasses.map((item) => item.classes?.name).join("、")}`);
const forbidden = await request(`/api/teacher/courseware/${aCourseware.id}`, { headers: { cookie: teacherBCookie } });
record("讲师B不能读取讲师A课件", forbidden.response.status === 403, `HTTP ${forbidden.response.status}`);

const secondLesson = [...aLessons].sort((a, b) => a.sort_order - b.sort_order)[1];
const basicClassId = aClasses[0].class_id;
const publishKey = randomUUID();
const published = await request(`/api/teacher/lessons/${secondLesson.id}/publish`, {
  method: "POST",
  headers: { cookie: teacherACookie, "content-type": "application/json" },
  body: JSON.stringify({ classIds: [basicClassId], idempotencyKey: publishKey }),
});
record("讲师A开放自己的基础班", published.response.status === 200, `HTTP ${published.response.status}`);
const repeated = await request(`/api/teacher/lessons/${secondLesson.id}/publish`, {
  method: "POST",
  headers: { cookie: teacherACookie, "content-type": "application/json" },
  body: JSON.stringify({ classIds: [basicClassId], idempotencyKey: publishKey }),
});
record("重复发布保持幂等", repeated.response.status === 200 && JSON.stringify(repeated.body).includes("already_applied"), `HTTP ${repeated.response.status}`);
const basicStudent = await request("/api/public/class-access", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ token: credentials.studentTokens.basic }),
});
record("基础班原Token看到新课次", basicStudent.response.status === 200 && basicStudent.body?.lessons?.length === 2, `课次 ${basicStudent.body?.lessons?.length ?? 0}`);
const advancedStudent = await request("/api/public/class-access", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ token: credentials.studentTokens.advanced }),
});
record("进阶班进度保持独立", advancedStudent.response.status === 200 && advancedStudent.body?.lessons?.length === 0, `课次 ${advancedStudent.body?.lessons?.length ?? 0}`);
const invalidStudent = await request("/api/public/class-access", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ token: "invalid-token-value-that-is-long-enough-000" }),
});
record("无效Token返回友好错误", invalidStudent.response.status === 404 && invalidStudent.body?.error?.code === "INVALID_TOKEN", `HTTP ${invalidStudent.response.status}`);

const rollback = await request(`/api/teacher/classes/${basicClassId}/rollback`, {
  method: "POST",
  headers: { cookie: teacherACookie, "content-type": "application/json" },
  body: JSON.stringify({ idempotencyKey: randomUUID() }),
});
record("验收后回退基础班供人工重新开放", rollback.response.status === 200, `HTTP ${rollback.response.status}`);

await request("/api/auth/logout", { method: "POST", headers: { cookie: teacherBCookie } });
const afterLogout = await request("/api/auth/me", { headers: { cookie: teacherBCookie } });
record("退出后Session立即失效", afterLogout.response.status === 401, `HTTP ${afterLogout.response.status}`);
record("真实流程没有500或502", !report.httpStatusCounts[500] && !report.httpStatusCounts[502], JSON.stringify(report.httpStatusCounts));

await writeFile(resolve(".local", "real-acceptance-report.json"), JSON.stringify(report, null, 2), { encoding: "utf8", mode: 0o600 });
console.log(JSON.stringify({ passed: report.checks.length, failed: 0, httpStatusCounts: report.httpStatusCounts }, null, 2));
