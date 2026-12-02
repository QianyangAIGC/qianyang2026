"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CoursewareDocument,
  SlideElement,
} from "@/features/courseware/types";
import { SlideRenderer } from "@/components/courseware/slide-renderer";
import { EditableSlideCanvas } from "@/components/courseware/editable-slide-canvas";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  clampPosition,
  normalizeDocumentCoordinates,
  type LogicalPosition,
} from "@/features/courseware/coordinates";
import {
  uploadImageWithProgress,
  validateImageFile,
} from "@/features/courseware/image-upload";
import { safeHttpsUrl } from "@/features/browser/safe-url";
import {
  createSlideFromTemplate,
  type SlideTemplate,
} from "@/features/courseware/templates";
import Link from "next/link";
import Image from "next/image";
import {
  EditorToolbar,
  PropertyPanel,
  SlideThumbnail,
} from "@/components/editorial/editorial-ui";
type Loaded = {
  id: string;
  lessonId: string;
  lessonTitle: string;
  version: number;
  document: CoursewareDocument;
};
const clone = <T,>(v: T): T => structuredClone(v);

export default function Editor({ id }: { id: string }) {
  const [data, setData] = useState<Loaded | null>(null),
    [selected, setSelected] = useState(0),
    [status, setStatus] = useState("加载中"),
    [lessonStatus, setLessonStatus] = useState(""),
    [linkWarning, setLinkWarning] = useState(""),
    [history, setHistory] = useState<CoursewareDocument[]>([]),
    [future, setFuture] = useState<CoursewareDocument[]>([]),
    [preview, setPreview] = useState(false),
    [dragging, setDragging] = useState<number | null>(null),
    [uploading, setUploading] = useState(false),
    [uploadProgress, setUploadProgress] = useState(0),
    [uploadError, setUploadError] = useState(""),
    [pendingImage, setPendingImage] = useState<File | null>(null),
    [pendingImageUrl, setPendingImageUrl] = useState(""),
    [replaceElementId, setReplaceElementId] = useState<string | null>(null),
    [selectedElementIds, setSelectedElementIds] = useState<string[]>([]),
    [gestureActive, setGestureActive] = useState(false),
    [canvasZoom, setCanvasZoom] = useState(1);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveInFlight = useRef(false);
  const revision = useRef(0);
  const gestureStartDocument = useRef<CoursewareDocument | null>(null);
  useEffect(() => {
    fetch(`/api/teacher/courseware/${id}`)
      .then((r) => r.json())
      .then((b) => {
        const loaded = b.courseware as Loaded;
        const normalized = normalizeDocumentCoordinates(loaded.document);
        setData({ ...loaded, document: normalized });
        if (normalized !== loaded.document) {
          revision.current += 1;
          setStatus("未保存");
        } else setStatus("已保存");
      });
  }, [id]);
  const commit = useCallback((mutate: (d: CoursewareDocument) => void) => {
    setData((old) => {
      if (!old) return old;
      const next = clone(old);
      setHistory((h) => [...h.slice(-49), clone(old.document)]);
      setFuture([]);
      mutate(next.document);
      next.document.slides.forEach((s, i) => (s.sortOrder = i));
      revision.current += 1;
      setStatus("未保存");
      return next;
    });
  }, []);
  const updateLocalPositions = useCallback(
    (updates: Record<string, LogicalPosition>) => {
      setData((old) => {
        if (!old) return old;
        const next = clone(old);
        const currentSlide = next.document.slides[selected];
        for (const element of currentSlide.elements) {
          if (updates[element.id]) element.position = updates[element.id];
        }
        return next;
      });
    },
    [selected],
  );
  useEffect(() => {
    if (!data || status !== "未保存" || gestureActive) return;
    if (saveInFlight.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      const savingRevision = revision.current;
      saveInFlight.current = true;
      setStatus("保存中");
      try {
        const response = await fetch(`/api/teacher/courseware/${id}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            expectedVersion: data.version,
            document: data.document,
          }),
        });
        const body = await response.json();
        if (!response.ok) {
          saveInFlight.current = false;
          setStatus(
            body.error?.code === "VERSION_CONFLICT"
              ? "版本冲突，请刷新"
              : "保存失败",
          );
          return;
        }
        saveInFlight.current = false;
        setData((current) =>
          current ? { ...current, version: body.version } : current,
        );
        setStatus(revision.current === savingRevision ? "已保存" : "未保存");
      } catch {
        saveInFlight.current = false;
        setStatus("保存失败");
      }
    }, 800);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [data, gestureActive, id, status]);
  function addSlideFromTemplate(template: SlideTemplate) {
    const nextIndex = data!.document.slides.length;
    commit((document) =>
      document.slides.push(createSlideFromTemplate(template, nextIndex)),
    );
    setSelected(nextIndex);
  }
  function reorderSlides(from: number, to: number) {
    if (from === to) return;
    commit((document) => {
      const [moved] = document.slides.splice(from, 1);
      document.slides.splice(to, 0, moved);
    });
    setSelected(to);
    setDragging(null);
  }
  async function saveLessonTitle() {
    const title = data!.lessonTitle.trim();
    if (!title) return setLessonStatus("课次标题不能为空");
    setLessonStatus("保存中");
    try {
      const response = await fetch(`/api/teacher/lessons/${data!.lessonId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title }),
      });
      setLessonStatus(response.ok ? "已保存" : "保存失败");
    } catch {
      setLessonStatus("保存失败");
    }
  }
  function chooseImage(file: File, replacementId: string | null = null) {
    const validation = validateImageFile(file);
    setUploadError(validation ?? "");
    if (validation) return;
    if (pendingImageUrl) URL.revokeObjectURL(pendingImageUrl);
    setPendingImage(file);
    setPendingImageUrl(URL.createObjectURL(file));
    setReplaceElementId(replacementId);
    setUploadProgress(0);
  }
  async function uploadImage(file = pendingImage) {
    if (!file || uploading) return;
    setUploading(true);
    setUploadError("");
    setUploadProgress(0);
    try {
      const body = await uploadImageWithProgress(
        `/api/teacher/courseware/${id}/assets`,
        file,
        setUploadProgress,
      );
      commit((document) => {
        const current = document.slides[selected];
        const replacement = current.elements.find(
          (element) => element.id === replaceElementId && element.type === "image",
        );
        if (replacement) {
          replacement.content = {
            ...replacement.content,
            url: body.url,
            storagePath: body.path,
            alt: file.name,
          };
          return;
        }
        current.elements.push({
          id: crypto.randomUUID(),
          type: "image",
          content: { url: body.url, storagePath: body.path, alt: file.name },
          style: { preserveAspectRatio: true },
          position: { x: 240, y: 135, width: 800, height: 450 },
          zIndex: current.elements.length + 1,
        });
      });
      setPendingImage(null);
      if (pendingImageUrl) URL.revokeObjectURL(pendingImageUrl);
      setPendingImageUrl("");
      setReplaceElementId(null);
      setUploadProgress(100);
    } catch (caught) {
      setUploadError(caught instanceof Error ? caught.message : "图片上传失败，请重试");
    } finally {
      setUploading(false);
    }
  }
  function addElement(type: SlideElement["type"]) {
    commit((d) => {
      const s = d.slides[selected];
      s.elements.push({
        id: crypto.randomUUID(),
        type,
        content:
          type === "text"
            ? { text: "双击此处编辑" }
            : type === "image"
              ? { url: "", alt: "" }
              : type === "feishu"
                ? { title: "飞书资料", url: "" }
                : type === "prompt"
                  ? { title: "提示词", text: "在这里输入提示词" }
                  : {
                      title: "课后作业",
                      description: "作业要求",
                      url: "",
                    },
        style: { fontSize: 20 },
        position: { x: 160, y: 90, width: 640, height: 225 },
        zIndex: s.elements.length + 1,
      });
    });
  }
  function undo() {
    const prev = history.at(-1);
    if (!prev || !data) return;
    setFuture((f) => [clone(data.document), ...f]);
    setHistory((h) => h.slice(0, -1));
    setData({ ...data, document: prev });
    revision.current += 1;
    setStatus("未保存");
  }
  function redo() {
    const next = future[0];
    if (!next || !data) return;
    setHistory((h) => [...h, clone(data.document)]);
    setFuture((f) => f.slice(1));
    setData({ ...data, document: next });
    revision.current += 1;
    setStatus("未保存");
  }
  const deleteElements = useCallback(
    (ids: string[]) => {
      if (!ids.length) return;
      let deleted = false;
      const currentElements = data?.document.slides[selected]?.elements ?? [];
      const firstIndex = currentElements.findIndex((element) => ids.includes(element.id));
      const remaining = currentElements.filter(
        (element) => !ids.includes(element.id) || element.style.locked === true,
      );
      const adjacentId = remaining[Math.min(Math.max(0, firstIndex), remaining.length - 1)]?.id;
      commit((document) => {
        const elements = document.slides[selected].elements;
        const deletable = new Set(
          ids.filter(
            (id) => elements.find((element) => element.id === id)?.style.locked !== true,
          ),
        );
        if (!deletable.size) return;
        deleted = true;
        document.slides[selected].elements = elements.filter(
          (element) => !deletable.has(element.id),
        );
      });
      if (deleted) setSelectedElementIds(adjacentId ? [adjacentId] : []);
    },
    [commit, data, selected],
  );
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=true]")) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && selectedElementIds.length) {
        event.preventDefault();
        deleteElements(selectedElementIds);
        return;
      }
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      if (!selectedElementIds.length) return;
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
      const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
      commit((document) => {
        for (const element of document.slides[selected].elements) {
          if (!selectedElementIds.includes(element.id) || element.style.locked === true) continue;
          element.position = clampPosition({
            ...element.position,
            x: element.position.x + dx,
            y: element.position.y + dy,
          });
        }
      });
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  });
  if (!data) return <main className="p-8">正在加载课件…</main>;
  const slide = data.document.slides[selected] ?? data.document.slides[0];
  if (preview)
    return (
      <main className="min-h-screen bg-slate-950 p-6">
        <div className="mx-auto max-w-6xl">
          <div className="mb-4 flex items-center justify-between text-white">
            <button
              onClick={() => setPreview(false)}
              className="rounded bg-white px-4 py-2 text-slate-900"
            >
              返回编辑
            </button>
            <div className="flex items-center gap-4">
              <button
                disabled={selected === 0}
                onClick={() => setSelected((index) => Math.max(0, index - 1))}
              >
                ← 上一页
              </button>
              <span>
                {selected + 1} / {data.document.slides.length}
              </span>
              <button
                disabled={selected === data.document.slides.length - 1}
                onClick={() =>
                  setSelected((index) =>
                    Math.min(data.document.slides.length - 1, index + 1),
                  )
                }
              >
                下一页 →
              </button>
            </div>
          </div>
          <SlideRenderer
            slide={slide}
            theme={data.document.theme}
            interactive
          />
        </div>
      </main>
    );
  return (
    <main className="editor-shell flex min-h-screen flex-col">
      <header className="editor-topbar">
        <Link href="/teacher" className="editor-tool">
          ← 工作台
        </Link>
        <label className="min-w-48 flex-1 text-xs text-neutral-400">
          课件标题
          <input
            value={data.document.title}
            onChange={(e) =>
              commit((d) => {
                d.title = e.target.value;
              })
            }
            className="editor-title-input"
          />
        </label>
        <label className="hidden min-w-48 flex-1 text-xs text-neutral-400 lg:block">
          课次标题
          <input
            value={data.lessonTitle}
            onChange={(event) => {
              setData({ ...data, lessonTitle: event.target.value });
              setLessonStatus("未保存");
            }}
            onBlur={() => void saveLessonTitle()}
            className="editor-title-input"
          />
        </label>
        <EditorToolbar><span
          aria-live="polite"
          className={`editor-tool ${
            status === "已保存"
              ? "bg-emerald-50 text-emerald-700"
              : status === "保存中" || status === "未保存"
                ? "bg-amber-50 text-amber-700"
                : "bg-red-50 text-red-700"
          }`}
        >
          自动保存：{status}
        </span>
        {status === "保存失败" && (
          <button
            onClick={() => setStatus("未保存")}
            className="editor-tool"
          >
            重试保存
          </button>
        )}
        {lessonStatus && (
          <span className="text-xs text-neutral-400">
            课次标题：{lessonStatus}
          </span>
        )}
        <button
          onClick={undo}
          disabled={!history.length}
          className="editor-tool"
        >
          撤销
        </button>
        <button
          onClick={redo}
          disabled={!future.length}
          className="editor-tool"
        >
          重做
        </button>
        <button
          onClick={() => setPreview(true)}
          className="editor-tool"
        >
          预览
        </button>
        <Link
          href={`/teacher/courseware/${id}/present`}
          className="editor-tool editor-tool--accent"
        >
          演示
        </Link></EditorToolbar>
      </header>
      <div className="editor-workspace min-w-0 flex-1">
        <aside className="editor-sidebar space-y-2">
          {data.document.slides.map((s, i) => (
            <button
              key={s.id}
              draggable
              onDragStart={() => setDragging(i)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => {
                if (dragging !== null) reorderSlides(dragging, i);
              }}
              onDragEnd={() => setDragging(null)}
              onClick={() => setSelected(i)}
              className={`block w-full cursor-grab text-left active:cursor-grabbing ${i === dragging ? "opacity-50" : ""}`}
            >
              <SlideThumbnail index={i + 1} title={String(s.elements.find((element) => element.type === "text")?.content.text ?? `第 ${i + 1} 页`)} active={i === selected} />
            </button>
          ))}
          <div className="rounded border p-2">
            <p className="mb-2 text-xs font-medium">页面模板</p>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  ["blank", "空白"],
                  ["title", "标题"],
                  ["content", "标题正文"],
                  ["two-column", "双栏"],
                ] as const
              ).map(([template, label]) => (
                <button
                  key={template}
                  onClick={() => addSlideFromTemplate(template)}
                  className="ui-primary rounded p-2 text-xs"
                >
                  + {label}
                </button>
              ))}
            </div>
          </div>
          <button
            onClick={() =>
              commit((d) =>
                d.slides.splice(selected + 1, 0, {
                  ...clone(slide),
                  id: crypto.randomUUID(),
                  elements: slide.elements.map((e) => ({
                    ...clone(e),
                    id: crypto.randomUUID(),
                  })),
                }),
              )
            }
            className="w-full rounded border p-2"
          >
            复制当前页
          </button>
          <button
            disabled={data.document.slides.length === 1}
            onClick={() => {
              commit((d) => d.slides.splice(selected, 1));
              setSelected(Math.max(0, selected - 1));
            }}
            className="w-full rounded border p-2 text-red-600"
          >
            删除当前页
          </button>
          <div className="flex gap-2">
            <button
              disabled={selected === 0}
              onClick={() => {
                commit((d) => {
                  [d.slides[selected - 1], d.slides[selected]] = [
                    d.slides[selected],
                    d.slides[selected - 1],
                  ];
                });
                setSelected(selected - 1);
              }}
              className="flex-1 rounded border p-2"
            >
              ↑
            </button>
            <button
              disabled={selected === data.document.slides.length - 1}
              onClick={() => {
                commit((d) => {
                  [d.slides[selected + 1], d.slides[selected]] = [
                    d.slides[selected],
                    d.slides[selected + 1],
                  ];
                });
                setSelected(selected + 1);
              }}
              className="flex-1 rounded border p-2"
            >
              ↓
            </button>
          </div>
        </aside>
        <section className="editor-canvas-zone">
          <div className="editor-canvas-frame" style={{ width: `${canvasZoom * 100}%` }}>
            <EditableSlideCanvas
              slide={slide}
              theme={data.document.theme}
              selectedIds={selectedElementIds}
              onSelectionChange={setSelectedElementIds}
              onGestureStart={() => {
                gestureStartDocument.current = clone(data.document);
                setGestureActive(true);
              }}
              onPositionsChange={updateLocalPositions}
              onGestureEnd={() => {
                if (gestureStartDocument.current) {
                  setHistory((items) => [
                    ...items.slice(-49),
                    gestureStartDocument.current!,
                  ]);
                  setFuture([]);
                  gestureStartDocument.current = null;
                }
                revision.current += 1;
                setGestureActive(false);
                setStatus("未保存");
              }}
              onDeleteRequest={deleteElements}
            />
            <p className="mt-2 text-center text-xs text-[var(--secondary)]">
              逻辑画布 {CANVAS_WIDTH} × {CANVAS_HEIGHT} · 拖动或使用方向键微调，Shift + 方向键移动 10px
            </p>
          </div>
        </section>
        <PropertyPanel title={selectedElementIds.length ? `${selectedElementIds.length} 个选中组件` : "页面组件"}>
          <h2 className="mt-5 font-semibold">添加组件</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {(["text", "image", "feishu", "prompt", "assignment"] as const).map(
              (t) => (
                <button
                  key={t}
                  onClick={() => addElement(t)}
                  className="rounded border p-2 text-sm"
                >
                  {
                    {
                      text: "文本",
                      image: "图片",
                      feishu: "飞书资料",
                      prompt: "提示词",
                      assignment: "作业",
                    }[t]
                  }
                </button>
              ),
            )}
          </div>
          <label
            className="mt-2 block cursor-pointer rounded-lg border border-dashed border-neutral-400 bg-[var(--soft)] p-5 text-center text-sm"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const file = event.dataTransfer.files?.[0];
              if (file) chooseImage(file);
            }}
          >
            选择本机图片
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/jpeg,image/png,image/webp"
              disabled={uploading}
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) chooseImage(file);
                event.target.value = "";
              }}
            />
          </label>
          <p className="mt-1 text-xs text-slate-500">支持 PNG、JPG、JPEG、WebP，最大 10MB</p>
          {pendingImageUrl && pendingImage && (
            <div className="mt-3 rounded-lg border bg-slate-50 p-3">
              <div className="relative h-36 w-full">
                <Image
                  src={pendingImageUrl}
                  alt="待上传图片预览"
                  fill
                  unoptimized
                  className="rounded object-contain"
                />
              </div>
              <p className="mt-2 truncate text-xs text-slate-600">{pendingImage.name}</p>
              {uploading && (
                <div className="mt-2" aria-label={`上传进度 ${uploadProgress}%`}>
                  <div className="h-2 overflow-hidden rounded bg-slate-200">
                    <div className="h-full bg-blue-600" style={{ width: `${uploadProgress}%` }} />
                  </div>
                  <p className="mt-1 text-xs">正在上传 {uploadProgress}%</p>
                </div>
              )}
              <button
                type="button"
                disabled={uploading}
                onClick={() => void uploadImage()}
                className="mt-2 w-full rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {uploading ? "上传中…" : replaceElementId ? "确认替换图片" : "上传并添加到页面"}
              </button>
            </div>
          )}
          {uploadError && (
            <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <p>{uploadError}</p>
              {pendingImage && !uploading && (
                <button type="button" onClick={() => void uploadImage()} className="mt-2 rounded border border-red-300 bg-white px-3 py-1.5">
                  重试上传
                </button>
              )}
            </div>
          )}
          <h2 className="mt-6 font-semibold">页面元素</h2>
          <div className="mt-2 space-y-3">
            {slide.elements.map((e, ei) => (
              <div
                key={e.id}
                onClick={() => setSelectedElementIds([e.id])}
                className={`rounded border p-2 ${selectedElementIds.includes(e.id) ? "border-blue-500 bg-blue-50" : ""}`}
              >
                <div className="flex justify-between text-xs font-medium">
                  <span>{e.type}</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        commit((document) => {
                          const element = document.slides[selected].elements[ei];
                          element.style.locked = element.style.locked !== true;
                        });
                      }}
                      className="text-slate-700"
                    >
                      {e.style.locked === true ? "解锁" : "锁定"}
                    </button>
                    <button
                      type="button"
                      disabled={e.style.locked === true}
                      onClick={(event) => {
                        event.stopPropagation();
                        deleteElements([e.id]);
                      }}
                      className="text-red-600 disabled:cursor-not-allowed disabled:text-slate-400"
                    >
                      🗑 删除
                    </button>
                  </div>
                </div>
                {(e.type === "feishu" ||
                  e.type === "prompt" ||
                  e.type === "assignment") && (
                  <input
                    value={String(e.content.title ?? "")}
                    onChange={(event) =>
                      commit((document) => {
                        document.slides[selected].elements[ei].content.title =
                          event.target.value;
                      })
                    }
                    placeholder="卡片标题"
                    className="mt-2 w-full rounded border p-1 text-xs"
                  />
                )}
                {(e.type === "text" ||
                  e.type === "prompt" ||
                  e.type === "assignment") && (
                  <textarea
                    value={String(
                      e.content.text ?? e.content.description ?? "",
                    )}
                    onChange={(x) =>
                      commit((d) => {
                        const c = d.slides[selected].elements[ei].content;
                        if (e.type === "assignment")
                          c.description = x.target.value;
                        else c.text = x.target.value;
                      })
                    }
                    className="mt-2 w-full rounded border p-1 text-xs"
                  />
                )}
                {(e.type === "image" ||
                  e.type === "feishu" ||
                  e.type === "assignment") && (
                  <input
                    type="url"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={String(e.content.url ?? "")}
                    onChange={(x) =>
                      (setLinkWarning(""), commit((d) => {
                        d.slides[selected].elements[ei].content.url =
                          x.target.value;
                      }))
                    }
                    onBlur={(event) => {
                      const value = event.target.value.trim();
                      if (value && !safeHttpsUrl(value)) {
                        setLinkWarning("链接必须是完整的 https:// 地址；请从飞书浏览器地址栏复制链接。");
                      }
                    }}
                    placeholder="https://"
                    className="mt-2 w-full rounded border p-1 text-xs"
                  />
                )}
                {e.type === "feishu" && (
                  <p className="mt-1 text-xs text-slate-500">请粘贴飞书浏览器地址栏中的完整 https:// 链接。</p>
                )}
                {e.type === "image" && (
                  <div>
                    <input
                      value={String(e.content.alt ?? "")}
                      onChange={(event) =>
                        commit((document) => {
                          document.slides[selected].elements[ei].content.alt = event.target.value;
                        })
                      }
                      placeholder="图片说明"
                      className="mt-2 w-full rounded border p-1 text-xs"
                    />
                    <label className="mt-2 block cursor-pointer rounded border px-2 py-1 text-center text-xs">
                      替换图片
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) chooseImage(file, e.id);
                          event.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                )}
                <div className="mt-2 grid grid-cols-2 gap-1">
                  {(["x", "y", "width", "height"] as const).map((k) => (
                    <label key={k} className="text-[10px]">
                      {k}
                      <input
                        type="number"
                        value={Math.round(e.position[k])}
                        onChange={(x) =>
                          commit((d) => {
                            const position = d.slides[selected].elements[ei].position;
                            d.slides[selected].elements[ei].position = clampPosition({
                              ...position,
                              [k]: Number(x.target.value),
                            });
                          })
                        }
                        className="w-full rounded border p-1"
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
            {linkWarning && <p className="mt-2 text-xs text-red-700" role="alert">{linkWarning}</p>}
          </div>
          <h2 className="mt-6 font-semibold">主题</h2>
          <label className="mt-2 block text-xs">
            主色
            <input
              type="color"
              value={data.document.theme.primaryColor}
              onChange={(e) =>
                commit((d) => {
                  d.theme.primaryColor = e.target.value;
                })
              }
              className="ml-2"
            />
          </label>
          <label className="mt-3 block text-xs">
            页面背景
            <input
              type="color"
              value={data.document.theme.backgroundColor}
              onChange={(event) =>
                commit((document) => {
                  document.theme.backgroundColor = event.target.value;
                })
              }
              className="ml-2"
            />
          </label>
          <label className="mt-3 block text-xs">
            字体
            <select
              value={data.document.theme.fontFamily}
              onChange={(event) =>
                commit((document) => {
                  document.theme.fontFamily = event.target.value;
                })
              }
              className="mt-1 w-full rounded border p-2"
            >
              <option value="system-ui">系统默认</option>
              <option value="Arial, sans-serif">Arial</option>
              <option value="'Microsoft YaHei', sans-serif">微软雅黑</option>
              <option value="Georgia, serif">Georgia</option>
            </select>
          </label>
        </PropertyPanel>
      </div>
      <div className="editor-bottom-bar"><span className="px-2 py-2 text-xs text-[var(--secondary)]">第 {selected + 1} / {data.document.slides.length} 页</span>{([0.5,0.75,1] as const).map((zoom)=><button type="button" key={zoom} onClick={()=>setCanvasZoom(zoom)} className={`editorial-pill ${canvasZoom===zoom?"is-active":""}`}>{Math.round(zoom*100)}%</button>)}</div>
    </main>
  );
}
