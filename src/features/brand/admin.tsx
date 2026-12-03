"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { MediaSelector } from "@/components/admin/controls";
import ui from "@/components/admin/workspace.module.css";
import { adminJson, adminRequest } from "@/features/admin/http";
import type { CategoryIcon } from "@/features/admin/contracts";
import { companyInput, defaultBrandName, followsCompanyName, siteInput, type CompanyInput, type SiteInput } from "./contracts";
import styles from "./brand-admin.module.css";

type FieldProps = { label: string; value: string; onChange: (value: string) => void; multiline?: boolean; type?: string; max?: number };
function Field({ label, value, onChange, multiline, type = "text", max }: FieldProps) {
  return <label className={ui.field}>{label}{multiline
    ? <textarea className={ui.input} rows={4} value={value} maxLength={max} onChange={(event) => onChange(event.target.value)} />
    : <input className={ui.input} type={type} value={value} maxLength={max} onChange={(event) => onChange(event.target.value)} />}</label>;
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className={`${ui.panel} ${styles.section}`}><h2>{title}</h2>{children}</section>;
}

type Line = { title: string; detail: string };
function Lines({ title, first, second, rows, onChange, limit = 24 }: {
  title: string; first: string; second: string; rows: Line[]; onChange: (rows: Line[]) => void; limit?: number;
}) {
  return <Panel title={title}>
    {rows.map((row, index) => <div className={styles.line} key={index}>
      <Field label={`${first} ${index + 1}`} value={row.title}
        onChange={(title) => onChange(rows.map((entry, i) => i === index ? { ...entry, title } : entry))} />
      <Field label={`${second} ${index + 1}`} value={row.detail}
        onChange={(detail) => onChange(rows.map((entry, i) => i === index ? { ...entry, detail } : entry))} />
      <button type="button" className={ui.button} data-kind="danger"
        onClick={() => onChange(rows.filter((_, i) => i !== index))}>移除条目</button>
    </div>)}
    <div><button type="button" className={ui.button} disabled={rows.length >= limit}
      onClick={() => onChange([...rows, { title: "", detail: "" }])}>添加{title}</button></div>
  </Panel>;
}

const emptyCompany: CompanyInput = {
  version: 0, name: "", summary: "", description: "", logoAssetId: null, featureAssetId: null,
  team: [], honors: [], milestones: [], capabilities: [], workflow: [],
};

export function CompanyEditor({ initial }: { initial: CompanyInput | null }) {
  const router = useRouter();
  const [data, setData] = useState(initial ?? emptyCompany);
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState({ error: false, message: "" });
  function patch(fields: Partial<CompanyInput>) { setData((previous) => ({ ...previous, ...fields })); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = companyInput.safeParse(data);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setFeedback({ error: true, message: `检查企业表单的必填项和格式（${issue.path.join(" / ")}）。` });
      return;
    }
    setWorking(true);
    try {
      await adminRequest("/api/v1/admin/brand/company", adminJson("PUT", parsed.data));
      const updated = await adminRequest<CompanyInput>("/api/v1/admin/brand/company");
      setData(updated);
      router.refresh();
      setFeedback({ error: false, message: "企业资料已保存。" });
    } catch (error) { setFeedback({ error: true, message: error instanceof Error ? error.message : "保存失败。" }); }
    finally { setWorking(false); }
  }
  return <form className={styles.form} onSubmit={(event) => void save(event)}>
    <Panel title="企业简介">
      <Field label="企业名称" value={data.name} max={120} onChange={(name) => patch({ name })} />
      <Field label="企业短介" value={data.summary} max={360} multiline onChange={(summary) => patch({ summary })} />
      <Field label="企业详细介绍" value={data.description} max={12000} multiline onChange={(description) => patch({ description })} />
      <MediaSelector label="企业标志" fieldName="company-logo" scope="site" initialId={data.logoAssetId}
        onSelect={(logoAssetId) => patch({ logoAssetId })} />
      <MediaSelector label="企业介绍主图" fieldName="company-feature" scope="site" initialId={data.featureAssetId}
        onSelect={(featureAssetId) => patch({ featureAssetId })} />
    </Panel>
    <Lines title="业务能力" rows={data.capabilities} first="能力名称" second="说明" onChange={(capabilities) => patch({ capabilities })} />
    <Lines title="制作流程" rows={data.workflow} first="流程步骤" second="步骤说明" onChange={(workflow) => patch({ workflow })} />
    <Lines title="发展历程" rows={data.milestones} first="时间或里程碑" second="事件说明" onChange={(milestones) => patch({ milestones })} />
    <Panel title="团队成员">
      {data.team.map((person, index) => {
        const update = (fields: Partial<CompanyInput["team"][number]>) =>
          patch({ team: data.team.map((entry, i) => i === index ? { ...entry, ...fields } : entry) });
        return <fieldset className={styles.record} key={person.id ?? index}>
          <legend>团队成员 {index + 1}</legend>
          <Field label="姓名" value={person.name} onChange={(name) => update({ name })} />
          <Field label="职位" value={person.jobTitle} onChange={(jobTitle) => update({ jobTitle })} />
          <Field label="个人简介" value={person.biography} multiline onChange={(biography) => update({ biography })} />
          <MediaSelector fieldName="portrait" label="成员头像" scope="site" initialId={person.portraitAssetId}
            onSelect={(portraitAssetId) => update({ portraitAssetId })} />
          <label><input type="checkbox" checked={person.visible} onChange={(event) => update({ visible: event.target.checked })} /> 对外展示团队成员</label>
          <div><button type="button" className={ui.button} data-kind="danger"
            onClick={() => patch({ team: data.team.filter((_, i) => i !== index) })}>移除成员</button></div>
        </fieldset>;
      })}
      <div><button type="button" className={ui.button} disabled={data.team.length >= 24}
        onClick={() => patch({ team: [...data.team, { name: "", jobTitle: "", biography: "", portraitAssetId: null, visible: false }] })}>添加团队成员</button></div>
    </Panel>
    <Panel title="资质与荣誉">
      {data.honors.map((honor, index) => {
        const update = (fields: Partial<CompanyInput["honors"][number]>) =>
          patch({ honors: data.honors.map((entry, i) => i === index ? { ...entry, ...fields } : entry) });
        return <fieldset className={styles.record} key={honor.id ?? index}>
          <legend>资质与荣誉 {index + 1}</legend>
          <Field label="资质或荣誉名称" value={honor.title} onChange={(title) => update({ title })} />
          <Field label="颁发机构" value={honor.issuer} onChange={(issuer) => update({ issuer })} />
          <Field label="颁发日期" type="date" value={honor.awardedAt ?? ""} onChange={(awardedAt) => update({ awardedAt: awardedAt || null })} />
          <MediaSelector fieldName="certificate" kind="all" label="证书文件" scope="site" initialId={honor.certificateAssetId}
            onSelect={(certificateAssetId) => update({ certificateAssetId })} />
          <label><input type="checkbox" checked={honor.visible} onChange={(event) => update({ visible: event.target.checked })} /> 对外展示资质或荣誉</label>
          <div><button type="button" className={ui.button} data-kind="danger"
            onClick={() => patch({ honors: data.honors.filter((_, i) => i !== index) })}>移除此项资质</button></div>
        </fieldset>;
      })}
      <div><button type="button" className={ui.button} disabled={data.honors.length >= 24}
        onClick={() => patch({ honors: [...data.honors, { title: "", issuer: "", awardedAt: null, certificateAssetId: null, visible: false }] })}>添加资质或荣誉</button></div>
    </Panel>
    <Save working={working} feedback={feedback} />
  </form>;
}

type SettingsWorkspace = Awaited<ReturnType<typeof import("@/server/studio/brand-settings").readSettingsWorkspace>>;
export function SiteEditor({ initial, icons }: { initial: SettingsWorkspace; icons: CategoryIcon[] }) {
  const router = useRouter();
  const [workspace, setWorkspace] = useState(initial);
  const [data, setData] = useState(initial.draft?.data ?? initial.live);
  const [draftId, setDraftId] = useState<string | null>(initial.draft?.id ?? null);
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState({ error: false, message: "" });
  function patch(fields: Partial<SiteInput>) { setDraftId(null); setData((previous) => ({ ...previous, ...fields })); }
  const presentation = data.presentation;
  function display(fields: Partial<SiteInput["presentation"]>) { patch({ presentation: { ...presentation, ...fields } }); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = siteInput.safeParse(data);
    if (!result.success) {
      const issue = result.error.issues[0];
      setFeedback({ error: true, message: `${issue.message}（${issue.path.join(" / ")}）` });
      return;
    }
    setWorking(true);
    try {
      const draft = await adminRequest<{ id: string }>("/api/v1/admin/site-revisions", adminJson("POST", result.data));
      setDraftId(draft.id);
      setFeedback({ error: false, message: "网站草稿已保存。" });
    } catch (error) { setFeedback({ error: true, message: error instanceof Error ? error.message : "网站设置暂无法保存。" }); }
    finally { setWorking(false); }
  }

  async function apply(id: string, action: "publish" | "restore") {
    setWorking(true);
    try {
      await adminRequest("/api/v1/admin/site-revisions", adminJson("PATCH", { id, action, expectedVersion: workspace.live.version }));
      const latest = await adminRequest<SettingsWorkspace>("/api/v1/admin/site-revisions");
      router.refresh();
      setWorkspace(latest); setData(latest.live); setDraftId(null);
      setFeedback({ error: false, message: action === "publish" ? "网站设置已发布。" : "网站配置已恢复。" });
    } catch (error) { setFeedback({ error: true, message: error instanceof Error ? error.message : "更新网站设置失败。" }); }
    finally { setWorking(false); }
  }

  return <form key={data.version} className={styles.form} onSubmit={(event) => void save(event)}>
    <Panel title="品牌首页">
      <Field label="企业品牌名称" value={followsCompanyName(data.siteTitle, presentation.brandNameMode) ? "" : data.siteTitle}
        max={120} onChange={(siteTitle) => patch({ siteTitle: siteTitle || defaultBrandName,
          presentation: { ...presentation, brandNameMode: siteTitle ? "custom" : "company" } })} />
      <p className={ui.subtle}>留空时，页首、页脚和后台跟随「企业信息」中的名称。填写独立品牌名后，发布网站设置即可生效。</p>
      <Field label="首页大标题（每行一段）" value={data.heroTitle} max={150} multiline onChange={(heroTitle) => patch({ heroTitle })} />
      <Field label="首页简介" value={data.defaultDescription} max={500} multiline onChange={(defaultDescription) => patch({ defaultDescription })} />
      <Field label="首页副标题" value={presentation.heroSubtitle} max={500} multiline onChange={(heroSubtitle) => display({ heroSubtitle })} />
      <Field label="首页企业介绍" value={presentation.homeIntro} max={1800} multiline onChange={(homeIntro) => display({ homeIntro })} />
      <Field label="品牌强调色（HEX）" value={presentation.accent} max={7} onChange={(accent) => display({ accent })} />
      <MediaSelector label="企业 Logo" fieldName="brandLogo" scope="site" initialId={data.logoAssetId} onSelect={(logoAssetId) => patch({ logoAssetId })} />
      <MediaSelector label="网站图标" fieldName="siteIcon" scope="site" initialId={data.faviconAssetId} onSelect={(faviconAssetId) => patch({ faviconAssetId })} />
      <MediaSelector label="首页主视觉" fieldName="hero" kind="hero" scope="site" initialId={data.heroAssetId}
        onSelect={(heroAssetId) => patch({ heroAssetId })} />
      <MediaSelector label="宣传片视频" fieldName="reel" kind="video" scope="site" initialId={data.showreelAssetId}
        onSelect={(showreelAssetId) => patch({ showreelAssetId })} />
      <Field label="宣传片外链或 iframe" value={data.showreelUrl} multiline max={8000}
        onChange={(showreelUrl) => patch({ showreelUrl })} />
      <p className={ui.subtle}>设置本地视频素材时优先播放该素材。</p>
    </Panel>
    <Panel title="Hero 轮播">
      {presentation.heroSlides.map((id, index) => <div key={`${id}-${index}`} className={ui.actions}>
        <MediaSelector label={`轮播图片 ${index + 1}`} fieldName={`slide-${index}`} scope="site" initialId={id || null}
          onSelect={(value) => display({ heroSlides: presentation.heroSlides.map((item, i) => i === index ? value ?? "" : item) })} />
        <button className={ui.button} type="button" onClick={() => display({ heroSlides: presentation.heroSlides.filter((_, i) => i !== index) })}>移除轮播图片</button>
      </div>)}
      <button className={ui.button} type="button" disabled={presentation.heroSlides.length >= 5}
        onClick={() => display({ heroSlides: [...presentation.heroSlides, ""] })}>添加轮播图片</button>
    </Panel>
    <Panel title="核心业务入口">
      {presentation.focus.map((item, index) => {
        const edit = (fields: Partial<typeof item>) => display({ focus: presentation.focus.map((row, i) => i === index ? { ...row, ...fields } : row) });
        return <div className={styles.record} key={index}>
          <Field label="业务入口名称" value={item.title} onChange={(title) => edit({ title })} />
          <Field label="入口简介" value={item.detail} onChange={(detail) => edit({ detail })} />
          <Field label="入口地址" value={item.href} onChange={(href) => edit({ href })} />
          <label className={ui.field}>入口图标<select className={ui.select} value={item.iconId ?? ""} onChange={(e) => edit({ iconId: e.target.value || null })}>
            <option value="">默认图标</option>{icons.map((icon) => <option key={icon.id} value={icon.id}>{icon.label}</option>)}
          </select></label>
          <button className={ui.button} type="button" onClick={() => display({ focus: presentation.focus.filter((_, i) => i !== index) })}>移除入口</button>
        </div>;
      })}
      <button className={ui.button} type="button" disabled={presentation.focus.length >= 4}
        onClick={() => display({ focus: [...presentation.focus, { title: "", detail: "", href: "/services", iconId: null }] })}>添加核心业务入口</button>
    </Panel>
    <Panel title="首页内容区块">
      {presentation.blocks.map((item, index) => {
        const edit = (fields: Partial<typeof item>) => display({ blocks: presentation.blocks.map((row, i) => i === index ? { ...row, ...fields } : row) });
        return <div key={index} className={styles.record}>
          <Field label="区块标题" value={item.title} onChange={(title) => edit({ title })} />
          <Field label="区块内容" value={item.detail} multiline onChange={(detail) => edit({ detail })} />
          <Field label="区块链接（可选）" value={item.href} onChange={(href) => edit({ href })} />
          <button className={ui.button} type="button" onClick={() => display({ blocks: presentation.blocks.filter((_, i) => i !== index) })}>移除区块</button>
        </div>;
      })}
      <button className={ui.button} type="button" disabled={presentation.blocks.length >= 12}
        onClick={() => display({ blocks: [...presentation.blocks, { title: "", detail: "", href: "" }] })}>添加内容区块</button>
    </Panel>
    <Panel title="首页精选作品">
      <label><input type="checkbox" checked={presentation.featuredIds !== null}
        onChange={(e) => display({ featuredIds: e.target.checked ? [] : null })} /> 手动指定精选作品</label>
      {presentation.featuredIds !== null && <div className={ui.actions}>{workspace.candidates.map(({ id, title }) => <label key={id}>
        <input type="checkbox" checked={presentation.featuredIds?.includes(id)} disabled={(presentation.featuredIds?.length ?? 0) >= 3 && !presentation.featuredIds?.includes(id)}
          onChange={(event) => display({ featuredIds: event.target.checked ? [...presentation.featuredIds ?? [], id] : presentation.featuredIds?.filter((item) => item !== id) ?? [] })} /> {title}
      </label>)}</div>}
    </Panel>
    <Panel title="商务联系">
      <Field label="公开商务邮箱" type="email" value={data.email} onChange={(email) => patch({ email })} />
      <Field label="公开联系电话" value={presentation.phone} onChange={(phone) => display({ phone })} />
      <Field label="公开地址" value={presentation.address} onChange={(address) => display({ address })} />
      <Field label="商务合作标题" value={presentation.businessTitle} onChange={(businessTitle) => display({ businessTitle })} />
      <Field label="商务合作说明" value={presentation.businessText} multiline onChange={(businessText) => display({ businessText })} />
      <Field label="页脚内容" value={presentation.footerText} multiline onChange={(footerText) => display({ footerText })} />
    </Panel>
    <Lines title="社交链接" first="平台名称" second="HTTPS 地址" limit={12}
      rows={data.socialLinks.map(({ label, href }) => ({ title: label, detail: href }))}
      onChange={(rows) => patch({ socialLinks: rows.map(({ title, detail }) => ({ label: title, href: detail })) })} />
    <Panel title="站点导航">
      {data.navigation.map((item) => {
        const update = (fields: Partial<SiteInput["navigation"][number]>) =>
          patch({ navigation: data.navigation.map((entry) => entry.id === item.id ? { ...entry, ...fields } : entry) });
        return <details key={item.id} className={styles.record}>
          <summary>{item.area === "header" ? "页首" : "页脚"} · {item.label || item.href}</summary>
          <Field label="导航名称" value={item.label} onChange={(label) => update({ label })} />
          <Field label="导航地址" value={item.href} onChange={(href) => update({ href })} />
          <label className={ui.field}>导航图标<select className={ui.select} value={item.iconId ?? ""}
            onChange={(event) => update({ iconId: event.target.value || null })}>
            <option value="">无图标</option>{icons.map((icon) => <option key={icon.id} value={icon.id}>{icon.label}</option>)}
          </select></label>
          <Field label="导航排序" type="number" value={String(item.position)} onChange={(position) => update({ position: Number(position) })} />
          <label><input type="checkbox" checked={item.enabled} onChange={(event) => update({ enabled: event.target.checked })} /> 显示导航项</label>
        </details>;
      })}
    </Panel>
    <Panel title="SEO 配置">
      <Field label="SEO 标题" value={presentation.seoTitle} onChange={(seoTitle) => display({ seoTitle })} />
      <Field label="SEO 摘要" value={presentation.seoDescription} multiline onChange={(seoDescription) => display({ seoDescription })} />
      <MediaSelector label="社交分享图" fieldName="og" scope="site" initialId={data.ogAssetId} onSelect={(ogAssetId) => patch({ ogAssetId })} />
      <label><input type="checkbox" checked={presentation.robotsIndex} onChange={(e) => display({ robotsIndex: e.target.checked })} /> 允许索引首页</label>
    </Panel>
    <div className={ui.actions}>
      <button className={ui.button} type="submit" disabled={working}>保存网站草稿</button>
      {draftId && <a href={`/admin/settings/preview?revision=${draftId}`} className={ui.button} target="_blank" rel="noopener">预览草稿</a>}
      <button type="button" className={ui.button} data-kind="primary" disabled={working || !draftId} onClick={() => { if (draftId) void apply(draftId, "publish"); }}>发布网站设置</button>
      <p role={feedback.error ? "alert" : "status"} className={ui.feedback}>{feedback.message}</p>
    </div>
    {!!workspace.history.length && <Panel title="已发布的历史配置">
      {workspace.history.map((entry) => <div className={ui.actions} key={entry.id}>
        <span>版本 {entry.version} · {entry.createdAt.slice(0, 10)}</span>
        <a href={`/admin/settings/preview?revision=${entry.id}`} className={ui.button} target="_blank" rel="noopener">预览版本 {entry.version}</a>
        <button className={ui.button} type="button" disabled={working} onClick={() => {
          if (window.confirm(`恢复版本 ${entry.version} 并立即发布？`)) void apply(entry.id, "restore");
        }}>恢复版本 {entry.version}</button>
      </div>)}
    </Panel>}
  </form>;
}

function Save({ working, feedback }: { working: boolean; feedback: { message: string; error: boolean } }) {
  return <div className={ui.actions}>
    <button className={ui.button} data-kind="primary" type="submit" disabled={working}>{working ? "保存中…" : "保存设置"}</button>
    <p role={feedback.error ? "alert" : "status"} className={ui.feedback} data-error={feedback.error}>{feedback.message}</p>
  </div>;
}
