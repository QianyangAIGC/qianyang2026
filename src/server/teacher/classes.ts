import "server-only";
import { AppError } from "../errors";
import { serviceClient } from "../supabase";

export async function listTeacherClasses(teacherUserId: string) {
  const { data: assignments, error } = await serviceClient()
    .from("class_teacher_assignments")
    .select(
      "staff_role,class_id,classes(id,name,status,current_lesson_id,class_type_id)",
    )
    .eq("teacher_user_id", teacherUserId);
  if (error) throw new AppError("CLASS_LIST_FAILED", 500, "无法读取班级列表");
  return assignments ?? [];
}
