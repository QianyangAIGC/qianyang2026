import { z } from "zod";

export const projectTypes = ["企业影片", "品牌广告", "数字艺术或虚拟制作", "其他"] as const;
export const budgetBands = ["待讨论", "5 万元以下", "5–15 万元", "15–50 万元", "50 万元以上"] as const;
const text = (limit: number) => z.string().trim().max(limit);
export const briefInput = z.strictObject({
  projectType: z.enum(projectTypes), requirement: text(1500).min(10),
  budget: z.enum(budgetBands), deliveryDate: z.iso.date().or(z.literal("")),
});
export const leadInput = briefInput.extend({
  submissionId: z.uuid(), organization: text(160).min(1), contactName: text(100).min(1),
  contact: text(160).refine((value) => z.email().safeParse(value).success || /^\+?[0-9][0-9 ()-]{6,25}$/.test(value)),
  summary: text(1500), consent: z.literal(true),
});
export const leadStatuses = ["new", "qualified", "in_progress", "closed", "spam"] as const;
export const leadStatusLabels = { new: "待跟进", qualified: "已确认", in_progress: "跟进中", closed: "已关闭", spam: "标记无效" };
