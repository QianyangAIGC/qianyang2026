"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { copyText } from "@/features/browser/copy-text";
import { CourseCard, DarkActionSection, EditorialHeading, EmptyState, ErrorState, HeroCourse, LessonCard, PillFilter, ProgressLine, Skeleton } from "@/components/editorial/editorial-ui";

type DashboardData = {
  courses: { id: string; title: string }[];
  classes: { class_id: string; staff_role: string; classes: { id: string; name: string; current_lesson_id: string | null } }[];
  lessons: { id: string; title: string; course_id: string }[];
  courseware: { id: string; title: string; lesson_id: string; current_version: number }[];
};

export default function Dashboard({ displayName }: { displayName: string }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState("");
  const [shareLinks, setShareLinks] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<"all" | "ready" | "draft">("all");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const response = await fetch("/api/teacher/dashboard", { cache: "no-store" }); const body = await response.json(); if (!response.ok) throw new Error(body.error?.message ?? "工作台加载失败"); setData(body); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "工作台加载失败"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);

  const featured = useMemo(() => {
    if (!data) return null;
    const lesson = data.lessons.find((item) => data.courseware.some((cw) => cw.lesson_id === item.id)) ?? data.lessons[0];
    return { lesson, courseware: data.courseware.find((item) => item.lesson_id === lesson?.id), course: data.courses.find((item) => item.id === lesson?.course_id) };
  }, [data]);

  async function createCourse(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setBusyAction("create-course"); setMessage(""); const form = new FormData(event.currentTarget); try { const response = await fetch("/api/teacher/courses", { method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({title:form.get("title")}) }); const body=await response.json(); setMessage(response.ok?"课程已创建":body.error?.message); if(response.ok){ event.currentTarget.reset(); await load(); } } finally { setBusyAction(""); } }
  async function createLesson(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setBusyAction("create-lesson"); setMessage(""); const form=new FormData(event.currentTarget); try { const response=await fetch("/api/teacher/lessons",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({title:form.get("title"),courseId:form.get("courseId")})}); const body=await response.json(); setMessage(response.ok?"课次和初始课件已创建":body.error?.message); if(response.ok){event.currentTarget.reset();await load();} } finally {setBusyAction("");} }
  async function createShareLink(classId:string,className:string){ if(!window.confirm(`确认为“${className}”生成新的学生链接？以前生成的链接会立即失效。`))return; setBusyAction(`share-${classId}`); try{const response=await fetch(`/api/teacher/classes/${classId}/share-token`,{method:"POST"});const body=await response.json();if(!response.ok){setMessage(body.error?.message??"学生链接生成失败");return;}setShareLinks((current)=>({...current,[classId]:body.shareUrl}));setMessage(await copyText(body.shareUrl)?`“${className}”的新链接已复制。`:`“${className}”的新链接已生成，请在班级卡片中复制。`);}finally{setBusyAction("");}}
  async function rollback(classId:string,className:string){if(!window.confirm(`确认将“${className}”回滚到上一开放课次？`))return;setBusyAction(`rollback-${classId}`);try{const response=await fetch(`/api/teacher/classes/${classId}/rollback`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({idempotencyKey:crypto.randomUUID()})});const body=await response.json();setMessage(response.ok?"班级进度已回滚":body.error?.message);if(response.ok)await load();}finally{setBusyAction("");}}

  const filteredClasses = (data?.classes ?? []).filter((item) => filter === "all" || (filter === "ready" ? item.classes.current_lesson_id : !item.classes.current_lesson_id));
  return <main className="editorial-shell"><div className="editorial-page">
    <header className="editorial-topbar"><Link href="/teacher" className="editorial-brand">红喵 AIGC 教学</Link><nav><a href="#lessons">课次</a><a href="#courses">课程与班级</a><a href="#actions">发布与链接</a></nav><span className="text-xs text-[var(--secondary)]">讲师 · {displayName}</span></header>
    {error && <ErrorState title="暂时无法打开工作台" copy={error} onRetry={()=>void load()}/>} {loading && !data && <Skeleton/>}
    {data && <>
      {featured?.lesson ? <HeroCourse eyebrow="NEXT TEACHING SESSION" title={featured.lesson.title} copy={`继续准备「${featured.course?.title ?? "我的课程"}」。所有编辑、演示与发布仍使用现有权限和保存流程。`} visualLabel={featured.courseware?.title ?? featured.course?.title} meta={<ProgressLine value={featured.courseware ? 72 : 18} label={featured.courseware ? `课件版本 v${featured.courseware.current_version}` : "等待创建课件"}/>} actions={<>{featured.courseware&&<Link href={`/teacher/courseware/${featured.courseware.id}/edit`} className="button-primary">继续编辑</Link>}{featured.courseware&&<Link href={`/teacher/courseware/${featured.courseware.id}/present`} className="button-secondary">开始演示 ↗</Link>}<a href="#my-classes" className="button-secondary">查看班级</a></>}/> : <EmptyState title={`你好，${displayName}`} copy="创建第一门课程和课次后，这里会成为你的备课起点。"/>}
      {message&&<p role="status" className="my-5 border-l-2 border-[var(--warm)] bg-white p-4 text-sm">{message}</p>}
      <section id="lessons"><EditorialHeading eyebrow="LESSON RAIL" title="把下一堂课，推向课堂。" copy="课次以横向轨道组织；编辑和演示入口直接连接真实课件。"/><div className="horizontal-rail">{data.lessons.map((lesson,index)=>{const cw=data.courseware.find((item)=>item.lesson_id===lesson.id);return <LessonCard key={lesson.id} index={index+1} title={lesson.title} label={cw?`课件 v${cw.current_version}`:"尚未生成课件"} href={cw?`/teacher/courseware/${cw.id}/edit`:undefined}/>})}</div></section>
      <section id="courses"><EditorialHeading eyebrow="MY TEACHING" title="课程与班级，是同一条教学路径。" action={<div className="flex gap-2"><PillFilter active={filter==="all"} onClick={()=>setFilter("all")}>全部</PillFilter><PillFilter active={filter==="ready"} onClick={()=>setFilter("ready")}>已开放</PillFilter><PillFilter active={filter==="draft"} onClick={()=>setFilter("draft")}>未开放</PillFilter></div>}/><div className="editorial-grid">
        {data.courses.map((course,index)=><CourseCard key={course.id} index={index+1} title={course.title} meta={`${data.lessons.filter((l)=>l.course_id===course.id).length} 个课次`}>{index===0&&<form onSubmit={createLesson} className="grid gap-2 pt-5"><input type="hidden" name="courseId" value={course.id}/><input name="title" required placeholder="新课次标题" className="rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm"/><button disabled={Boolean(busyAction)} className="button-secondary">{busyAction==="create-lesson"?"创建中…":"+ 新建课次"}</button></form>}</CourseCard>)}
        {filteredClasses.map((assignment,index)=><CourseCard key={assignment.class_id} index={data.courses.length+index+1} title={assignment.classes.name} meta={`${assignment.staff_role==="lead_teacher"?"主讲师":"助教"} · ${assignment.classes.current_lesson_id?"已有开放进度":"尚未开放"}`}>{shareLinks[assignment.class_id]&&<input readOnly aria-label={`${assignment.classes.name}学生链接`} value={shareLinks[assignment.class_id]} onFocus={(event)=>event.currentTarget.select()} className="mt-5 w-full rounded-lg border border-[var(--line)] bg-[var(--soft)] p-2 text-xs"/>}<div className="mt-auto flex flex-wrap gap-2 pt-5"><button disabled={Boolean(busyAction)} onClick={()=>void createShareLink(assignment.class_id,assignment.classes.name)} className="button-secondary">{busyAction===`share-${assignment.class_id}`?"生成中…":shareLinks[assignment.class_id]?"重新生成链接":"生成学生链接"}</button>{shareLinks[assignment.class_id]&&<button onClick={()=>void copyText(shareLinks[assignment.class_id])} className="button-primary">复制链接</button>}</div></CourseCard>)}
      </div><form onSubmit={createCourse} className="mt-6 flex max-w-xl gap-2"><input name="title" required placeholder="新课程名称" className="min-w-0 flex-1 rounded-full border border-[var(--line)] bg-white px-4"/><button disabled={Boolean(busyAction)} className="button-primary">{busyAction==="create-course"?"创建中…":"新建课程"}</button></form></section>
      <div id="actions"><DarkActionSection eyebrow="READY TO TEACH" title="演示之后，记得开放。" copy="发布仍在演示最后一页完成，班级默认不全选。"><div className="grid gap-px bg-[var(--line-dark)] md:grid-cols-2">{data.classes.map((assignment)=><div key={assignment.class_id} className="bg-[var(--ink)] p-6"><p className="text-xs text-neutral-400">{assignment.classes.current_lesson_id?"当前已有开放进度":"等待首次开放"}</p><h3 className="mt-2 text-2xl">{assignment.classes.name}</h3><div className="mt-5 flex gap-2">{featured?.courseware&&<Link href={`/teacher/courseware/${featured.courseware.id}/present`} className="button-primary">演示并开放</Link>}{assignment.classes.current_lesson_id&&<button disabled={Boolean(busyAction)} onClick={()=>void rollback(assignment.class_id,assignment.classes.name)} className="button-secondary">回滚上一课次</button>}</div></div>)}</div></DarkActionSection></div>
    </>}
  </div></main>;
}
