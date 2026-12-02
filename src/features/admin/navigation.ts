import type { StudioIconName } from "@/lib/studio-icon-keys";

type Entry = { path: string; title: string; description: string; icon: StudioIconName; state?: "active" };
export const adminGroups: readonly { title: string; entries: readonly Entry[] }[] = [
  { title: "概览", entries: [
    { path: "", title: "企业控制台", description: "作品、素材和知识服务的当前状态。", icon: "scan", state: "active" },
  ] },
  { title: "内容管理", entries: [
    { path: "company", title: "企业信息", description: "管理品牌资料、团队与企业荣誉。", icon: "layers", state: "active" },
    { path: "projects", title: "作品管理", description: "新增作品、管理封面和发布状态。", icon: "film", state: "active" },
    { path: "categories", title: "作品分类", description: "管理分类、排序与分类图标。", icon: "layers", state: "active" },
    { path: "services", title: "企业服务", description: "管理服务内容、案例关联和交付说明。", icon: "layers", state: "active" },
    { path: "technology", title: "技术能力", description: "管理技术能力、案例资料和制作流程。", icon: "scan", state: "active" },
    { path: "lab", title: "互动体验", description: "管理 Experience Lab 的体验组件和公开状态。", icon: "box", state: "active" },
    { path: "models", title: "3D 资产", description: "管理展厅模型、查看器配置与工程附件。", icon: "box", state: "active" },
    { path: "assets", title: "素材资源库", description: "管理数字素材与第三方嵌入。", icon: "image", state: "active" },
  ] },
  { title: "企业顾问", entries: [
    { path: "knowledge", title: "企业知识库", description: "管理知识文档、授权和索引任务。", icon: "layers", state: "active" },
    { path: "ai-profiles", title: "AI 回答范式", description: "管理范式版本和知识范围。", icon: "scan", state: "active" },
    { path: "api-providers", title: "API 配置", description: "管理模型、供应商及接入状态。", icon: "box", state: "active" },
  ] },
  { title: "站点与运营", entries: [
    { path: "leads", title: "商务需求", description: "查看与跟进企业需求。", icon: "arrowUpRight", state: "active" },
    { path: "icons", title: "图标管理", description: "管理注册图标与使用关系。", icon: "image" },
    { path: "settings", title: "网站设置", description: "设置网站导航、首屏与商务联系方式。", icon: "layers", state: "active" },
    { path: "logs", title: "操作日志", description: "浏览和筛选脱敏审计记录。", icon: "search" },
  ] },
];
export const adminEntries = adminGroups.flatMap((group) => group.entries);
export const adminHref = (path: string) => path ? `/admin/${path}` : "/admin";
