"use client";

import { useEffect, useRef, useState } from "react";
import { SlideRenderer } from "@/components/courseware/slide-renderer";
import type { CoursewareDocument } from "@/features/courseware/types";

type Courseware = {
  id: string;
  lessonId: string;
  document: CoursewareDocument;
};
type EligibleClass = {
  id: string;
  name: string;
  staffRole: "primary" | "assistant";
  currentLessonTitle: string | null;
};

export default function Presentation({ id }: { id: string }) {
  const [courseware, setCourseware] = useState<Courseware | null>(null);
  const [classes, setClasses] = useState<EligibleClass[]>([]);
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [loadingError, setLoadingError] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [publishedNames, setPublishedNames] = useState<string[]>([]);
  const publishKey = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch(`/api/teacher/courseware/${id}`);
        const body = await response.json();
        if (!response.ok || !body.courseware) {
          throw new Error(body.error?.message ?? "课件加载失败");
        }
        const loaded = body.courseware as Courseware;
        const classResponse = await fetch(
          `/api/teacher/lessons/${loaded.lessonId}/eligible-classes`,
        );
        const classBody = await classResponse.json();
        if (!classResponse.ok) {
          throw new Error(classBody.error?.message ?? "可开放班级加载失败");
        }
        if (!cancelled) {
          setCourseware(loaded);
          setClasses(classBody.classes ?? []);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadingError(
            error instanceof Error ? error.message : "演示加载失败，请重试",
          );
        }
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    function key(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, button, a, textarea")) return;
      if (["ArrowRight", "PageDown", " "].includes(event.key)) {
        event.preventDefault();
        setIndex((current) =>
          courseware
            ? Math.min(courseware.document.slides.length - 1, current + 1)
            : current,
        );
      }
      if (["ArrowLeft", "PageUp"].includes(event.key)) {
        event.preventDefault();
        setIndex((current) => Math.max(0, current - 1));
      }
      if (event.key === "Home") setIndex(0);
      if (event.key === "End" && courseware) {
        setIndex(courseware.document.slides.length - 1);
      }
      if (event.key.toLowerCase() === "f" && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
      if (event.key === "Escape" && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [courseware]);

  if (loadingError) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-950 p-6 text-white">
        <section className="max-w-md rounded-2xl border border-red-400/30 bg-slate-900 p-6 text-center">
          <h1 className="text-lg font-semibold">无法打开演示</h1>
          <p className="mt-2 text-sm text-slate-300">{loadingError}</p>
          <button
            onClick={() => location.reload()}
            className="mt-5 rounded-lg bg-white px-4 py-2 font-medium text-slate-900"
          >
            重新加载
          </button>
        </section>
      </main>
    );
  }
  if (!courseware) {
    return <main className="min-h-screen bg-slate-950 p-8 text-white">加载演示…</main>;
  }
  if (!courseware.document.slides.length) {
    return <main className="min-h-screen bg-slate-950 p-8 text-white">课件还没有幻灯片。</main>;
  }

  const last = index === courseware.document.slides.length - 1;
  const selectedClasses = classes.filter((item) => chosen.includes(item.id));

  function toggleClass(classId: string, checked: boolean) {
    publishKey.current = null;
    setReviewing(false);
    setPublishedNames([]);
    setMessage("");
    setChosen((current) =>
      checked
        ? [...current, classId]
        : current.filter((value) => value !== classId),
    );
  }

  async function publish() {
    if (!courseware) return;
    if (!chosen.length) {
      setMessage("请先选择一个或多个班级");
      return;
    }
    publishKey.current ??= crypto.randomUUID();
    setPublishing(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/teacher/lessons/${courseware.lessonId}/publish`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            classIds: chosen,
            idempotencyKey: publishKey.current,
          }),
        },
      );
      const body = await response.json();
      if (!response.ok) {
        setMessage(body.error?.message ?? "开放失败，请重试");
        return;
      }
      setPublishedNames(selectedClasses.map((item) => item.name));
      setReviewing(false);
      setMessage("开放成功。学生原链接刷新后即可看到，不需要重新生成链接。");
    } catch {
      setMessage("网络异常；再次点击会使用同一请求标识安全重试。");
    } finally {
      setPublishing(false);
    }
  }

  return (
    <main className="min-h-screen overflow-x-hidden bg-slate-950 p-3 text-white">
      <div className="mx-auto flex min-h-[calc(100vh-24px)] max-w-7xl flex-col justify-center">
        <SlideRenderer
          slide={courseware.document.slides[index]}
          theme={courseware.document.theme}
          interactive
        />
        <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <button
            onClick={() => setIndex((current) => Math.max(0, current - 1))}
            disabled={index === 0}
            className="justify-self-start rounded-lg border border-slate-600 px-4 py-2 disabled:opacity-40"
          >
            ← 上一页
          </button>
          <span className="text-sm text-slate-300">
            {index + 1} / {courseware.document.slides.length}
          </span>
          <div className="flex justify-self-end gap-2">
            <button
              onClick={() =>
                setIndex((current) =>
                  Math.min(courseware.document.slides.length - 1, current + 1),
                )
              }
              disabled={last}
              className="rounded-lg border border-slate-600 px-4 py-2 disabled:opacity-40"
            >
              下一页 →
            </button>
            <button
              onClick={() => document.documentElement.requestFullscreen()}
              className="hidden rounded-lg border border-slate-600 px-4 py-2 sm:block"
              title="也可以按 F 进入全屏"
            >
              全屏
            </button>
          </div>
        </div>

        {last && (
          <section className="mt-4 rounded-2xl border-2 border-amber-400 bg-white p-5 text-slate-900 shadow-2xl">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-amber-700">演示已到最后一页</p>
                <h2 className="mt-1 text-xl font-bold">最后一步：开放本节课</h2>
                <p className="mt-1 text-sm text-slate-600">
                  默认不选择任何班级。请逐个核对班级名称和当前进度。
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 text-sm font-medium ${publishedNames.length ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                {publishedNames.length ? "已开放" : "尚未开放"}
              </span>
            </div>

            {classes.length ? (
              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {classes.map((item) => (
                  <label
                    key={item.id}
                    className={`cursor-pointer rounded-xl border p-3 ${chosen.includes(item.id) ? "border-blue-600 bg-blue-50" : "border-slate-200"}`}
                  >
                    <span className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={chosen.includes(item.id)}
                        onChange={(event) => toggleClass(item.id, event.target.checked)}
                        className="mt-1 size-4"
                      />
                      <span>
                        <strong className="block">{item.name}</strong>
                        <span className="text-xs text-slate-500">
                          当前进度：{item.currentLessonTitle ?? "尚未开放课次"}
                        </span>
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-xl bg-slate-100 p-4 text-sm text-slate-700">
                当前课程没有分配给你的可开放班级，请联系管理员检查班级与课程归属。
              </div>
            )}

            {!reviewing ? (
              <button
                onClick={() => {
                  if (!chosen.length) setMessage("请先选择目标班级");
                  else {
                    setMessage("");
                    setReviewing(true);
                  }
                }}
                disabled={!chosen.length}
                className="ui-primary mt-4 rounded-lg px-5 py-2.5 font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                核对所选班级（{chosen.length}）
              </button>
            ) : (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
                <h3 className="font-semibold text-red-900">请确认开放范围</h3>
                <p className="mt-1 text-sm text-red-800">
                  本课次将开放给：{selectedClasses.map((item) => item.name).join("、")}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    onClick={publish}
                    disabled={publishing}
                    className="rounded-lg bg-red-700 px-5 py-2.5 font-semibold text-white disabled:opacity-50"
                  >
                    {publishing ? "正在开放…" : "确认开放到这些班级"}
                  </button>
                  <button
                    onClick={() => setReviewing(false)}
                    disabled={publishing}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 disabled:opacity-50"
                  >
                    返回修改
                  </button>
                </div>
              </div>
            )}
            {message && <p className="mt-3 text-sm" aria-live="polite">{message}</p>}
          </section>
        )}
      </div>
    </main>
  );
}
