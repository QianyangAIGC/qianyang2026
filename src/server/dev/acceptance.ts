import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { serviceClient } from "@/server/supabase";
import { login } from "@/server/auth/login";

const usernames = ["uat_admin", "uat_teacher_a", "uat_teacher_b"];
const credentialPath = resolve(".local", "acceptance-credentials.json");
const credentialTextPath = resolve(".local", "acceptance-credentials.txt");

function requireDevelopment() {
  if (process.env.NODE_ENV !== "development") throw new Error("NOT_FOUND");
}

function password() {
  return `Ua1!${randomBytes(18).toString("base64url")}`;
}

function tokenHash(raw: string) {
  const pepper = process.env.SESSION_PEPPER ?? "";
  if (pepper.length < 32) throw new Error("SESSION_PEPPER_INVALID");
  return createHash("sha256").update(`${pepper}:class:${raw}`).digest("hex");
}

function element(
  type: "text" | "image" | "feishu" | "prompt" | "assignment",
  content: Record<string, string>,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  return {
    id: randomUUID(),
    type,
    content,
    style: { fontSize: type === "text" ? 30 : 18 },
    position: { x, y, width, height },
    zIndex: 1,
  };
}

function documentSnapshot() {
  return {
    title: "AIGC 本地验收课件",
    theme: {
      primaryColor: "#7c3aed",
      backgroundColor: "#ffffff",
      fontFamily: "system-ui",
    },
    slides: [
      {
        id: randomUUID(),
        sortOrder: 0,
        background: { color: "#ffffff" },
        notes: "本地UAT测试首页",
        elements: [
          element("text", { text: "AIGC 教学平台本地验收" }, 8, 10, 84, 18),
          element("image", { url: "https://placehold.co/1200x675/png?text=AIGC+UAT", alt: "AIGC验收示意图" }, 8, 32, 38, 52),
          element("feishu", { title: "飞书测试资料", url: "https://www.feishu.cn/" }, 52, 32, 40, 18),
          element("prompt", { title: "课堂提示词", text: "请总结生成式AI在教学中的三个应用场景。" }, 52, 53, 40, 31),
        ],
      },
      {
        id: randomUUID(),
        sortOrder: 1,
        background: { color: "#fff7ed" },
        notes: "演示最后一页用于测试开放流程",
        elements: [
          element("text", { text: "课堂作业" }, 10, 10, 80, 18),
          element("assignment", { title: "完成提示词练习", description: "使用课堂提示词生成一份教学活动方案。", url: "https://example.com/" }, 15, 34, 70, 42),
        ],
      },
    ],
  };
}

async function removePreviousSeed() {
  const db = serviceClient();
  const { data: accounts } = await db
    .from("login_accounts")
    .select("auth_user_id,username_normalized")
    .in("username_normalized", usernames);
  const { data: authPage } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const taggedAuthIds = (authPage?.users ?? [])
    .filter((user) => user.user_metadata?.local_acceptance_seed === true)
    .map((user) => user.id);
  const userIds = [
    ...new Set([
      ...(accounts ?? []).map((item) => item.auth_user_id),
      ...taggedAuthIds,
    ]),
  ];
  if (!userIds.length) return;
  const { data: ownedCourses } = await db.from("courses").select("id").in("owner_teacher_id", userIds);
  const courseIds = (ownedCourses ?? []).map((item) => item.id);
  const { data: types } = courseIds.length
    ? await db.from("class_types").select("id").in("course_id", courseIds)
    : { data: [] };
  const typeIds = (types ?? []).map((item) => item.id);
  if (typeIds.length) await db.from("classes").delete().in("class_type_id", typeIds);
  if (courseIds.length) await db.from("courses").delete().in("id", courseIds);
  await db.from("teaching_actions").delete().in("teacher_user_id", userIds);
  await db.from("audit_logs").delete().in("actor_user_id", userIds);
  for (const userId of userIds) {
    const { error } = await db.auth.admin.deleteUser(userId);
    if (error && !error.message.toLowerCase().includes("not found")) {
      throw new Error(`AUTH_DELETE_FAILED:${error.status ?? "unknown"}`);
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 250));
  }
  await new Promise((resolvePromise) => setTimeout(resolvePromise, 750));
}

async function createAccount(label: string, username: string, role: "admin" | "teacher") {
  const db = serviceClient();
  const temporaryPassword = password();
  const internalEmail = `${randomUUID()}@${process.env.INTERNAL_AUTH_EMAIL_DOMAIN ?? "auth.invalid"}`;
  let data;
  let error;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    ({ data, error } = await db.auth.admin.createUser({
      email: internalEmail,
      password: temporaryPassword,
      email_confirm: true,
      user_metadata: { local_acceptance_seed: true },
    }));
    if (!error) break;
    if (error.status !== 429) break;
    await new Promise((resolvePromise) =>
      setTimeout(resolvePromise, 500 * (attempt + 1)),
    );
  }
  const createdUser = data?.user;
  if (error || !createdUser) throw new Error("AUTH_SEED_FAILED");
  const userId = createdUser.id;
  const { error: profileError } = await db.from("profiles").insert({
    auth_user_id: userId,
    display_name: label,
    role,
    must_change_password: false,
  });
  const { error: accountError } = await db.from("login_accounts").insert({
    auth_user_id: userId,
    username,
    username_normalized: username,
    internal_email: internalEmail,
  });
  if (profileError || accountError) throw new Error("PROFILE_SEED_FAILED");
  await new Promise((resolvePromise) => setTimeout(resolvePromise, 300));
  return { label, username, password: temporaryPassword, userId };
}

async function insertDocument(coursewareId: string, createdBy: string, snapshot: ReturnType<typeof documentSnapshot>) {
  const db = serviceClient();
  for (const slide of snapshot.slides) {
    await db.from("slides").insert({
      id: slide.id,
      courseware_id: coursewareId,
      sort_order: slide.sortOrder,
      background_json: slide.background,
      notes: slide.notes,
    });
    await db.from("slide_elements").insert(
      slide.elements.map((item) => ({
        id: item.id,
        slide_id: slide.id,
        type: item.type,
        content_json: item.content,
        style_json: item.style,
        position_json: item.position,
        z_index: item.zIndex,
      })),
    );
  }
  await db.from("courseware_versions").insert({
    courseware_id: coursewareId,
    version: 1,
    snapshot_json: snapshot,
    created_by: createdBy,
  });
}

export async function resetAcceptanceData() {
  requireDevelopment();
  await removePreviousSeed();
  const db = serviceClient();
  const admin = await createAccount("UAT管理员", usernames[0], "admin");
  const teacherA = await createAccount("讲师A", usernames[1], "teacher");
  const teacherB = await createAccount("讲师B", usernames[2], "teacher");

  const { data: courseA, error: courseAError } = await db.from("courses").insert({ owner_teacher_id: teacherA.userId, title: "AIGC教学测试课程" }).select("id").single();
  const { data: courseB, error: courseBError } = await db.from("courses").insert({ owner_teacher_id: teacherB.userId, title: "讲师B隔离校验课程" }).select("id").single();
  if (courseAError || courseBError || !courseA || !courseB) throw new Error("COURSE_SEED_FAILED");
  const { data: classTypes, error: typeError } = await db.from("class_types").insert([
    { course_id: courseA.id, owner_teacher_id: teacherA.userId, name: "基础班型" },
    { course_id: courseB.id, owner_teacher_id: teacherB.userId, name: "进阶班型" },
  ]).select("id,course_id");
  if (typeError || !classTypes) throw new Error("CLASS_TYPE_SEED_FAILED");
  const basicType = classTypes.find((item) => item.course_id === courseA.id)!;
  const advancedType = classTypes.find((item) => item.course_id === courseB.id)!;
  const { data: classes, error: classError } = await db.from("classes").insert([
    { class_type_id: basicType.id, teacher_user_id: teacherA.userId, name: "UAT基础班" },
    { class_type_id: advancedType.id, teacher_user_id: teacherB.userId, name: "UAT进阶班" },
  ]).select("id,name");
  if (classError || !classes) throw new Error("CLASS_SEED_FAILED");
  const basicClass = classes.find((item) => item.name === "UAT基础班")!;
  const advancedClass = classes.find((item) => item.name === "UAT进阶班")!;
  await db.from("class_teacher_assignments").insert([
    { class_id: basicClass.id, teacher_user_id: teacherA.userId, staff_role: "lead_teacher", assigned_by: admin.userId },
    { class_id: advancedClass.id, teacher_user_id: teacherB.userId, staff_role: "lead_teacher", assigned_by: admin.userId },
  ]);

  const { data: lessons, error: lessonError } = await db.from("lessons").insert([
    { course_id: courseA.id, owner_teacher_id: teacherA.userId, title: "第一课：认识生成式AI", sort_order: 0 },
    { course_id: courseA.id, owner_teacher_id: teacherA.userId, title: "第二课：提示词实践", sort_order: 1 },
  ]).select("id,title");
  if (lessonError || !lessons) throw new Error("LESSON_SEED_FAILED");
  const firstLesson = lessons.find((item) => item.title.startsWith("第一课"))!;
  const secondLesson = lessons.find((item) => item.title.startsWith("第二课"))!;
  const firstSnapshot = documentSnapshot();
  const secondSnapshot = { ...documentSnapshot(), title: "第二课：提示词实践课件" };
  const { data: coursewares, error: coursewareError } = await db.from("courseware").insert([
    { course_id: courseA.id, lesson_id: firstLesson.id, owner_teacher_id: teacherA.userId, title: firstSnapshot.title, theme_json: firstSnapshot.theme, current_version: 1 },
    { course_id: courseA.id, lesson_id: secondLesson.id, owner_teacher_id: teacherA.userId, title: secondSnapshot.title, theme_json: secondSnapshot.theme, current_version: 1 },
  ]).select("id,lesson_id");
  if (coursewareError || !coursewares) throw new Error("COURSEWARE_SEED_FAILED");
  await insertDocument(coursewares.find((item) => item.lesson_id === firstLesson.id)!.id, teacherA.userId, firstSnapshot);
  await insertDocument(coursewares.find((item) => item.lesson_id === secondLesson.id)!.id, teacherA.userId, secondSnapshot);

  await db.from("lesson_publications").insert({ lesson_id: firstLesson.id, class_id: basicClass.id, status: "published", available_at: new Date().toISOString(), published_by: teacherA.userId, published_at: new Date().toISOString(), courseware_version: 1 });
  await db.from("classes").update({ current_lesson_id: firstLesson.id }).eq("id", basicClass.id);
  const basicToken = randomBytes(32).toString("base64url");
  const advancedToken = randomBytes(32).toString("base64url");
  await db.from("class_access_tokens").insert([
    { class_id: basicClass.id, token_hash: tokenHash(basicToken), token_suffix: basicToken.slice(-6), created_by: teacherA.userId },
    { class_id: advancedClass.id, token_hash: tokenHash(advancedToken), token_suffix: advancedToken.slice(-6), created_by: teacherB.userId },
  ]);

  await mkdir(resolve(".local"), { recursive: true });
  await writeFile(credentialPath, JSON.stringify({
    generatedAt: new Date().toISOString(),
    accounts: [admin, teacherA, teacherB].map((item) => ({
      label: item.label,
      username: item.username,
      password: item.password,
    })),
    studentTokens: { basic: basicToken, advanced: advancedToken },
  }, null, 2), { encoding: "utf8", mode: 0o600 });
  await writeFile(
    credentialTextPath,
    [
      "仅供本地UAT，请勿复制到聊天、工单或Git。",
      ...[admin, teacherA, teacherB].map(
        (item) => `${item.label}\t用户名=${item.username}\t临时密码=${item.password}`,
      ),
      "学生Token不写入此文本文件，请从 /dev/acceptance 的学生入口打开。",
    ].join("\n"),
    { encoding: "utf8", mode: 0o600 },
  );
  return { accounts: 3, classes: 2, courses: 2, lessons: 2, courseware: 2, tokens: 2 };
}

export async function acceptanceStatus() {
  requireDevelopment();
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY && (process.env.SESSION_PEPPER?.length ?? 0) >= 32);
  if (!configured) return { service: "ready", database: "not_configured", auth: "not_configured", environment: "development", migrations: [] };
  try {
    const db = serviceClient();
    const [{ error }, { error: authError }] = await Promise.all([
      db.from("courseware_versions").select("id", { count: "exact", head: true }),
      db.auth.admin.listUsers({ page: 1, perPage: 1 }),
    ]);
    return {
      service: "ready",
      database: error ? "migration_required" : "connected",
      auth: authError ? "unreachable" : "connected",
      environment: process.env.ACCEPTANCE_DATABASE_ENV === "coze-dev-isolated" ? "isolated_test" : "unknown",
      migrations: error
        ? []
        : [
            "202608110001",
            "202608110002",
            "202608110003",
            "202608110004",
            "202608120005",
          ],
    };
  } catch {
    return { service: "ready", database: "unreachable", auth: "unreachable", environment: "development", migrations: [] };
  }
}

export async function studentUrl(kind: "basic" | "advanced", origin: string) {
  requireDevelopment();
  const credentials = JSON.parse(await readFile(credentialPath, "utf8"));
  const token = credentials.studentTokens?.[kind];
  if (!token) throw new Error("TOKEN_NOT_READY");
  return `${origin}/class-access#token=${encodeURIComponent(token)}`;
}

export async function loginAcceptanceAccount(kind: "admin" | "teacher-a" | "teacher-b") {
  requireDevelopment();
  const username = {
    admin: "uat_admin",
    "teacher-a": "uat_teacher_a",
    "teacher-b": "uat_teacher_b",
  }[kind];
  const credentials = JSON.parse(await readFile(credentialPath, "utf8"));
  const account = credentials.accounts?.find(
    (item: { username?: string }) => item.username === username,
  );
  if (!account?.password) throw new Error("ACCOUNT_NOT_READY");
  await login(username, account.password, "127.0.0.1");
}
