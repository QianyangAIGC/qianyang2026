import { AppError } from "./errors";

export type ClassAssignment = {
  teacher_user_id: string;
  staff_role: "lead_teacher" | "assistant";
};
export function assertClassAccess(
  userId: string,
  role: "admin" | "teacher",
  assignments: ClassAssignment[],
) {
  if (role === "admin") return;
  if (!assignments.some((item) => item.teacher_user_id === userId))
    throw new AppError("FORBIDDEN", 403, "无权访问该班级");
}
export function trustedOwnerId(
  currentUserId: string,
  submittedOwnerId?: string,
) {
  void submittedOwnerId;
  return currentUserId;
}
