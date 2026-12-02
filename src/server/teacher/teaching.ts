import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { AppError } from "../errors";
import { serviceClient } from "../supabase";
import { makeDefaultDocument, signDocumentImages } from "./courseware";
import { normalizeDocumentCoordinates } from "@/features/courseware/coordinates";
import type { CoursewareDocument } from "@/features/courseware/types";

export async function getDashboard(actorId: string) {
  const db = serviceClient();
  const [courses, classes, lessons, courseware] = await Promise.all([
    db
      .from("courses")
      .select("id,title,status")
      .eq("owner_teacher_id", actorId)
      .order("created_at"),
    db
      .from("class_teacher_assignments")
      .select("staff_role,class_id,classes(id,name,status,current_lesson_id)")
      .eq("teacher_user_id", actorId),
    db
      .from("lessons")
      .select("id,title,sort_order,course_id")
      .eq("owner_teacher_id", actorId)
      .order("sort_order"),
    db
      .from("courseware")
      .select("id,title,lesson_id,current_version,status")
      .eq("owner_teacher_id", actorId),
  ]);
  if (courses.error || classes.error || lessons.error || courseware.error)
    throw new AppError("DASHBOARD_LOAD_FAILED", 500, "工作台加载失败");
  return {
    courses: courses.data ?? [],
    classes: classes.data ?? [],
    lessons: lessons.data ?? [],
    courseware: courseware.data ?? [],
  };
}
export async function createCourse(actorId: string, title: string) {
  const { data, error } = await serviceClient()
    .from("courses")
    .insert({ owner_teacher_id: actorId, title })
    .select("id,title,status")
    .single();
  if (error) throw new AppError("COURSE_CREATE_FAILED", 400, "课程创建失败");
  return data;
}
export async function createLesson(
  actorId: string,
  courseId: string,
  title: string,
) {
  const document = makeDefaultDocument(title);
  const { data, error } = await serviceClient().rpc(
    "create_lesson_with_courseware",
    {
      target_course_id: courseId,
      lesson_title: title,
      document,
      actor_id: actorId,
    },
  );
  if (error)
    throw new AppError(
      error.code === "42501" ? "FORBIDDEN" : "LESSON_CREATE_FAILED",
      error.code === "42501" ? 403 : 400,
      error.code === "42501" ? "无权访问该课程" : "课次创建失败",
    );
  return data;
}

export async function listEligibleClassesForLesson(
  actorId: string,
  lessonId: string,
) {
  const db = serviceClient();
  const { data: lesson, error: lessonError } = await db
    .from("lessons")
    .select("id,title,course_id")
    .eq("id", lessonId)
    .eq("owner_teacher_id", actorId)
    .maybeSingle();
  if (lessonError)
    throw new AppError("CLASS_LIST_FAILED", 500, "无法读取可发布班级");
  if (!lesson) throw new AppError("FORBIDDEN", 403, "无权访问该课次");

  const { data: assignments, error: assignmentError } = await db
    .from("class_teacher_assignments")
    .select("class_id,staff_role")
    .eq("teacher_user_id", actorId);
  if (assignmentError)
    throw new AppError("CLASS_LIST_FAILED", 500, "无法读取可发布班级");
  const classIds = (assignments ?? []).map((item) => item.class_id);
  if (!classIds.length) return { lesson, classes: [] };

  const { data: classes, error: classError } = await db
    .from("classes")
    .select("id,name,class_type_id,current_lesson_id,status")
    .in("id", classIds)
    .eq("status", "active");
  if (classError)
    throw new AppError("CLASS_LIST_FAILED", 500, "无法读取可发布班级");
  const classTypeIds = [
    ...new Set(
      (classes ?? [])
        .map((item) => item.class_type_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const { data: classTypes, error: classTypeError } = classTypeIds.length
    ? await db
        .from("class_types")
        .select("id,course_id")
        .in("id", classTypeIds)
    : { data: [], error: null };
  if (classTypeError)
    throw new AppError("CLASS_LIST_FAILED", 500, "无法读取可发布班级");
  const eligible = (classes ?? []).filter((item) =>
    (classTypes ?? []).some(
      (type) =>
        type.id === item.class_type_id && type.course_id === lesson.course_id,
    ),
  );
  const currentLessonIds = [
    ...new Set(
      eligible
        .map((item) => item.current_lesson_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const { data: currentLessons } = currentLessonIds.length
    ? await db.from("lessons").select("id,title").in("id", currentLessonIds)
    : { data: [] };

  return {
    lesson,
    classes: eligible
      .map((item) => ({
        id: item.id,
        name: item.name,
        staffRole:
          assignments?.find((assignment) => assignment.class_id === item.id)
            ?.staff_role ?? "assistant",
        currentLessonTitle:
          currentLessons?.find(
            (currentLesson) => currentLesson.id === item.current_lesson_id,
          )?.title ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "zh-CN")),
  };
}

export async function publishLesson(
  actorId: string,
  lessonId: string,
  classIds: string[],
  idempotencyKey: string,
) {
  const { data, error } = await serviceClient().rpc(
    "publish_lesson_to_classes",
    {
      target_lesson_id: lessonId,
      target_class_ids: [...new Set(classIds)],
      actor_id: actorId,
      request_key: idempotencyKey,
    },
  );
  if (error)
    throw new AppError(
      error.code === "42501" ? "FORBIDDEN" : "PUBLISH_FAILED",
      error.code === "42501" ? 403 : 400,
      error.code === "42501" ? "目标课次或班级不属于当前讲师" : "发布失败",
    );
  return data;
}
export async function rollbackPublication(
  actorId: string,
  classId: string,
  idempotencyKey: string,
) {
  const { data, error } = await serviceClient().rpc(
    "rollback_class_publication",
    {
      target_class_id: classId,
      actor_id: actorId,
      request_key: idempotencyKey,
    },
  );
  if (error) throw new AppError("ROLLBACK_FAILED", 400, "回滚失败");
  return { currentLessonId: data };
}
function tokenHash(raw: string) {
  const pepper = process.env.SESSION_PEPPER ?? "";
  if (pepper.length < 32)
    throw new AppError("SERVER_NOT_CONFIGURED", 503, "Token 安全配置无效");
  return createHash("sha256").update(`${pepper}:class:${raw}`).digest("hex");
}
export async function createClassShareLink(
  actorId: string,
  classId: string,
  origin: string,
) {
  const db = serviceClient();
  const { data: assignment } = await db
    .from("class_teacher_assignments")
    .select("class_id")
    .eq("class_id", classId)
    .eq("teacher_user_id", actorId)
    .maybeSingle();
  if (!assignment) throw new AppError("FORBIDDEN", 403, "无权管理该班级链接");
  const raw = randomBytes(32).toString("base64url");
  await db
    .from("class_access_tokens")
    .update({ disabled_at: new Date().toISOString() })
    .eq("class_id", classId)
    .is("disabled_at", null);
  const { error } = await db.from("class_access_tokens").insert({
    class_id: classId,
    token_hash: tokenHash(raw),
    token_suffix: raw.slice(-6),
    created_by: actorId,
  });
  if (error) throw new AppError("TOKEN_CREATE_FAILED", 400, "链接生成失败");
  return {
    shareUrl: `${origin}/class-access#token=${encodeURIComponent(raw)}`,
    tokenSuffix: raw.slice(-6),
  };
}
export async function getPublicClassContent(raw: string) {
  const db = serviceClient();
  const hash = tokenHash(raw);
  const { data: token } = await db
    .from("class_access_tokens")
    .select("id,class_id,expires_at,disabled_at")
    .eq("token_hash", hash)
    .maybeSingle();
  if (
    !token ||
    token.disabled_at ||
    (token.expires_at && token.expires_at <= new Date().toISOString())
  )
    throw new AppError("INVALID_TOKEN", 404, "链接无效、已过期或已停用");
  const { data: klass } = await db
    .from("classes")
    .select("id,name,current_lesson_id,class_types(name)")
    .eq("id", token.class_id)
    .single();
  if (!klass) throw new AppError("CLASS_NOT_FOUND", 404, "班级不存在");
  if (!klass.current_lesson_id) return { class: klass, lessons: [] };
  const { data: current } = await db
    .from("lessons")
    .select("sort_order")
    .eq("id", klass.current_lesson_id)
    .single();
  if (!current) throw new AppError("LESSON_NOT_FOUND", 404, "当前课次不存在");
  const { data: publications } = await db
    .from("lesson_publications")
    .select(
      "lesson_id,courseware_version,lessons(id,title,sort_order),published_at",
    )
    .eq("class_id", token.class_id)
    .eq("status", "published");
  const visible = (publications ?? [])
    .filter(
      (p) =>
        p.lessons &&
        Number((p.lessons as unknown as { sort_order: number }).sort_order) <=
          current.sort_order,
    )
    .sort(
      (a, b) =>
        Number((a.lessons as unknown as { sort_order: number }).sort_order) -
        Number((b.lessons as unknown as { sort_order: number }).sort_order),
    );
  const lessonIds = visible.map((p) => p.lesson_id);
  const { data: coursewares } = lessonIds.length
    ? await db
        .from("courseware")
        .select("id,lesson_id")
        .in("lesson_id", lessonIds)
    : { data: [] };
  const coursewareIds = (coursewares ?? []).map((courseware) => courseware.id);
  const requestedVersions = visible
    .map((publication) => publication.courseware_version)
    .filter((version): version is number => typeof version === "number");
  const { data: versions } =
    coursewareIds.length && requestedVersions.length
      ? await db
          .from("courseware_versions")
          .select("courseware_id,version,snapshot_json")
          .in("courseware_id", coursewareIds)
          .in("version", [...new Set(requestedVersions)])
      : { data: [] };
  const publishedCourseware = (
    await Promise.all(visible.map(async (publication) => {
    const courseware = (coursewares ?? []).find(
      (candidate) => candidate.lesson_id === publication.lesson_id,
    );
    const version = (versions ?? []).find(
      (candidate) =>
        candidate.courseware_id === courseware?.id &&
        candidate.version === publication.courseware_version,
    );
    if (!courseware || !version) return null;
    const rawSnapshot = version.snapshot_json as unknown as {
      title: string;
      theme: Record<string, string>;
      slides: Array<{
        id: string;
        sortOrder: number;
        background: Record<string, string | number | boolean>;
        notes: string;
        elements: Array<{
          id: string;
          type: string;
          content: Record<string, string | number | boolean | null>;
          style: Record<string, string | number | boolean>;
          position: { x: number; y: number; width: number; height: number };
          zIndex: number;
        }>;
      }>;
    };
    const snapshot = await signDocumentImages(
      normalizeDocumentCoordinates(rawSnapshot as CoursewareDocument),
    );
    return {
        id: courseware.id,
        lesson_id: publication.lesson_id,
        title: snapshot.title,
        theme_json: snapshot.theme,
        current_version: version.version,
        slides: snapshot.slides.map((slide) => ({
          id: slide.id,
          sort_order: slide.sortOrder,
          background_json: slide.background,
          notes: slide.notes,
          slide_elements: slide.elements.map((element) => ({
            id: element.id,
            type: element.type,
            content_json: element.content,
            style_json: element.style,
            position_json: element.position,
            z_index: element.zIndex,
          })),
        })),
      };
    }))
  ).filter((item) => item !== null);
  await db
    .from("class_access_tokens")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", token.id);
  return { class: klass, lessons: visible, courseware: publishedCourseware };
}
