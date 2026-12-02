import "server-only";
import { AppError } from "../errors";
import { serviceClient } from "../supabase";

export async function assignClassStaff(
  actorId: string,
  classId: string,
  leadTeacherId: string,
  assistantIds: string[],
) {
  const uniqueAssistants = [...new Set(assistantIds)].filter(
    (id) => id !== leadTeacherId,
  );
  const { error } = await serviceClient().rpc("assign_class_staff", {
    target_class_id: classId,
    lead_teacher_id: leadTeacherId,
    assistant_ids: uniqueAssistants,
    actor_id: actorId,
  });
  if (error) throw new AppError("CLASS_ASSIGNMENT_FAILED", 400, "班级分配失败");
}

export async function listClasses() {
  const { data, error } = await serviceClient()
    .from("classes")
    .select("id,name,status,teacher_user_id,current_lesson_id,class_type_id")
    .order("created_at");
  if (error) throw new AppError("CLASS_LIST_FAILED", 500, "无法读取班级");
  return data ?? [];
}

export async function createClass(
  actorId: string,
  input: { name: string; classTypeId?: string },
) {
  const { data, error } = await serviceClient()
    .from("classes")
    .insert({ name: input.name, class_type_id: input.classTypeId ?? null })
    .select("id,name,status")
    .single();
  if (error) throw new AppError("CLASS_CREATE_FAILED", 400, "无法创建班级");
  const { audit } = await import("../audit");
  await audit(actorId, "admin.class.create", "success", { classId: data.id });
  return data;
}
