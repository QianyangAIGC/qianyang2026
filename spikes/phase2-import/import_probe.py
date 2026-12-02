from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import struct
import subprocess
import sys
import threading
import time
import uuid
import zipfile
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Callable

from PIL import Image, ImageStat
from pypdf import PdfReader


PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
PDF_MIME = "application/pdf"
ALLOWED_MIME = {".pptx": PPTX_MIME, ".pdf": PDF_MIME}
MAX_FILE_BYTES = 50 * 1024 * 1024
MAX_PAGES = 100
MAX_ZIP_ENTRIES = 5000
MAX_UNCOMPRESSED_BYTES = 500 * 1024 * 1024
MAX_COMPRESSION_RATIO = 100
SUSPICIOUS_PDF_MARKERS = (b"/JavaScript", b"/JS", b"/Launch", b"/EmbeddedFile", b"/RichMedia")


class ImportRejected(RuntimeError):
    pass


@dataclass
class Validation:
    extension: str
    mime: str
    size_bytes: int
    page_count: int
    sha256: str
    warnings: list[str]


@dataclass
class ConversionMetrics:
    source_to_pdf_seconds: float
    pdf_to_images_seconds: float
    total_seconds: float
    peak_converter_mb: float | None
    source_bytes: int
    pdf_bytes: int
    images_bytes: int
    page_width: int
    page_height: int
    blank_page_candidates: list[int]


def emit(stage: str, percent: int, **extra: object) -> None:
    print(json.dumps({"stage": stage, "percent": percent, **extra}, ensure_ascii=False), flush=True)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def validate_pdf(path: Path, mime: str, max_pages: int) -> Validation:
    with path.open("rb") as handle:
        header = handle.read(8)
    if not header.startswith(b"%PDF-"):
        raise ImportRejected("扩展名与文件签名不一致：不是PDF")
    raw = path.read_bytes()
    markers = [marker.decode("ascii") for marker in SUSPICIOUS_PDF_MARKERS if marker in raw]
    if markers:
        raise ImportRejected(f"PDF包含不允许的主动内容：{', '.join(markers)}")
    try:
        reader = PdfReader(str(path), strict=True)
        if reader.is_encrypted:
            raise ImportRejected("不支持加密PDF")
        page_count = len(reader.pages)
    except ImportRejected:
        raise
    except Exception as exc:
        raise ImportRejected("PDF结构损坏或无法解析") from exc
    if page_count < 1 or page_count > max_pages:
        raise ImportRejected(f"PDF页数必须在1到{max_pages}页之间")
    return Validation(".pdf", mime, path.stat().st_size, page_count, sha256_file(path), [])


def validate_pptx(path: Path, mime: str, max_pages: int) -> Validation:
    with path.open("rb") as handle:
        if handle.read(4) != b"PK\x03\x04":
            raise ImportRejected("扩展名与文件签名不一致：不是PPTX")
    warnings: list[str] = []
    try:
        with zipfile.ZipFile(path) as archive:
            entries = archive.infolist()
            names = {entry.filename for entry in entries}
            if "[Content_Types].xml" not in names or "ppt/presentation.xml" not in names:
                raise ImportRejected("ZIP内容不是有效PPTX")
            if len(entries) > MAX_ZIP_ENTRIES:
                raise ImportRejected("PPTX内部文件数量异常")
            expanded = sum(entry.file_size for entry in entries)
            compressed = max(1, sum(entry.compress_size for entry in entries))
            if expanded > MAX_UNCOMPRESSED_BYTES or expanded / compressed > MAX_COMPRESSION_RATIO:
                raise ImportRejected("PPTX疑似压缩炸弹")
            lowered = {name.lower() for name in names}
            if any(name.endswith("vbaproject.bin") for name in lowered):
                raise ImportRejected("不允许包含宏的演示文稿")
            if any(name.startswith("ppt/embeddings/") for name in lowered):
                raise ImportRejected("不允许包含嵌入式可执行对象的演示文稿")
            external_rels = 0
            for name in names:
                if name.endswith(".rels"):
                    data = archive.read(name)
                    external_rels += data.count(b'TargetMode="External"')
            if external_rels:
                warnings.append(f"检测到{external_rels}个外部关系；生产转换容器必须禁网")
            page_count = sum(
                1
                for name in names
                if name.startswith("ppt/slides/slide") and name.endswith(".xml")
                and name[len("ppt/slides/slide") : -4].isdigit()
            )
    except ImportRejected:
        raise
    except (zipfile.BadZipFile, OSError) as exc:
        raise ImportRejected("PPTX结构损坏或无法解析") from exc
    if page_count < 1 or page_count > max_pages:
        raise ImportRejected(f"PPTX页数必须在1到{max_pages}页之间")
    return Validation(".pptx", mime, path.stat().st_size, page_count, sha256_file(path), warnings)


def validate_upload(
    path: Path,
    declared_mime: str,
    max_bytes: int = MAX_FILE_BYTES,
    max_pages: int = MAX_PAGES,
) -> Validation:
    extension = path.suffix.lower()
    if extension not in ALLOWED_MIME:
        raise ImportRejected("仅支持PPTX或PDF")
    if declared_mime != ALLOWED_MIME[extension]:
        raise ImportRejected("扩展名与MIME类型不一致")
    size = path.stat().st_size
    if size < 1 or size > max_bytes:
        raise ImportRejected(f"文件大小必须在1字节到{max_bytes}字节之间")
    if extension == ".pdf":
        return validate_pdf(path, declared_mime, max_pages)
    return validate_pptx(path, declared_mime, max_pages)


def storage_prefix(teacher_id: str, courseware_id: str, import_id: str) -> str:
    for label, value in (("teacher", teacher_id), ("courseware", courseware_id), ("import", import_id)):
        try:
            uuid.UUID(value)
        except ValueError as exc:
            raise ImportRejected(f"{label}标识无效") from exc
    return f"teachers/{teacher_id}/courseware/{courseware_id}/imports/{import_id}"


def assert_owner(actor_teacher_id: str, owner_teacher_id: str) -> None:
    if actor_teacher_id != owner_teacher_id:
        raise ImportRejected("无权读取其他讲师的导入文件")


def tasklist_memory_mb(image_name: str) -> float | None:
    if os.name != "nt":
        return None
    result = subprocess.run(
        ["tasklist", "/FI", f"IMAGENAME eq {image_name}", "/FO", "CSV", "/NH"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="ignore",
        check=False,
    )
    peak = 0.0
    for line in result.stdout.splitlines():
        if not line.startswith('"') or "No tasks" in line:
            continue
        parts = [part.strip('" ') for part in line.split('","')]
        if len(parts) < 5:
            continue
        digits = "".join(char for char in parts[4] if char.isdigit())
        if digits:
            peak = max(peak, int(digits) / 1024)
    return peak or None


def run_and_measure(command: list[str], image_name: str | None = None) -> tuple[float, float | None]:
    started = time.perf_counter()
    process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    peak = 0.0
    stop = threading.Event()

    def sample() -> None:
        nonlocal peak
        while not stop.wait(0.15):
            value = tasklist_memory_mb(image_name) if image_name else None
            if value is not None:
                peak = max(peak, value)

    sampler = threading.Thread(target=sample, daemon=True)
    sampler.start()
    stdout, stderr = process.communicate()
    stop.set()
    sampler.join(timeout=1)
    elapsed = time.perf_counter() - started
    if process.returncode:
        raise RuntimeError((stderr or stdout or "转换程序失败").strip())
    return elapsed, peak or None


def find_pdftoppm() -> str:
    executable = shutil.which("pdftoppm")
    if not executable:
        raise RuntimeError("未找到pdftoppm")
    wrapper = Path(executable)
    if os.name == "nt" and wrapper.suffix.lower() in {".cmd", ".bat"}:
        bundled = wrapper.parents[2] / "native" / "poppler" / "Library" / "bin" / "pdftoppm.exe"
        if bundled.exists():
            return str(bundled)
    return executable


def executable_command(executable: str, arguments: list[str]) -> list[str]:
    if os.name == "nt" and executable.lower().endswith((".cmd", ".bat")):
        return [os.environ.get("COMSPEC", "cmd.exe"), "/d", "/c", executable, *arguments]
    return [executable, *arguments]


def find_powershell_exporter() -> Path:
    path = Path(__file__).with_name("export-pptx.ps1")
    if not path.exists():
        raise RuntimeError("未找到PowerPoint导出脚本")
    return path


def image_quality(page_paths: list[Path]) -> tuple[int, int, list[int]]:
    width = height = 0
    blank_candidates: list[int] = []
    for index, page_path in enumerate(page_paths, start=1):
        with Image.open(page_path) as image:
            width, height = image.size
            grayscale = image.convert("L").resize((160, 90))
            if ImageStat.Stat(grayscale).var[0] < 2.0:
                blank_candidates.append(index)
    return width, height, blank_candidates


def convert(
    source: Path,
    declared_mime: str,
    output_root: Path,
    teacher_id: str,
    courseware_id: str,
    import_id: str,
    dpi: int,
    fail_after_validation: bool = False,
) -> dict[str, object]:
    total_started = time.perf_counter()
    emit("validating", 5)
    validation = validate_upload(source, declared_mime)
    prefix = storage_prefix(teacher_id, courseware_id, import_id)
    object_root = output_root.joinpath(*prefix.split("/"))
    pages_dir = object_root / "pages"
    object_root.mkdir(parents=True, exist_ok=True)
    pages_dir.mkdir(exist_ok=True)
    state_path = object_root / "state.json"
    attempt = 1
    if state_path.exists():
        attempt = int(json.loads(state_path.read_text("utf-8")).get("attempt", 0)) + 1
    state_path.write_text(json.dumps({"status": "processing", "attempt": attempt}), "utf-8")
    if fail_after_validation:
        state_path.write_text(json.dumps({"status": "failed", "attempt": attempt}), "utf-8")
        raise RuntimeError("模拟转换失败")

    original_name = f"original{validation.extension}"
    original_path = object_root / original_name
    shutil.copyfile(source, original_path)
    pdf_path = object_root / "rendered.pdf"
    source_to_pdf_seconds = 0.0
    peak_converter_mb = None
    engine = "pdf-direct"
    if validation.extension == ".pdf":
        shutil.copyfile(source, pdf_path)
    else:
        emit("rendering-pptx", 20)
        exporter = find_powershell_exporter()
        source_to_pdf_seconds, peak_converter_mb = run_and_measure(
            [
                "powershell",
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                str(exporter),
                "-InputPath",
                str(source.resolve()),
                "-OutputPath",
                str(pdf_path.resolve()),
            ],
            "POWERPNT.EXE",
        )
        engine = "microsoft-powerpoint-com-baseline"

    for stale in pages_dir.glob("page-*.png"):
        stale.unlink()
    emit("rendering-pages", 55)
    pdftoppm = find_pdftoppm()
    prefix_path = pages_dir / "page"
    pdf_to_images_seconds, pdf_peak = run_and_measure(
        executable_command(
            pdftoppm,
            ["-png", "-r", str(dpi), str(pdf_path), str(prefix_path)],
        ),
        "pdftoppm.exe",
    )
    if pdf_peak is not None:
        peak_converter_mb = max(peak_converter_mb or 0, pdf_peak)
    generated = sorted(pages_dir.glob("page-*.png"))
    if len(generated) != validation.page_count:
        raise RuntimeError("输出页数与源文件不一致")
    normalized: list[Path] = []
    for index, current in enumerate(generated, start=1):
        target = pages_dir / f"page-{index:04d}.png"
        if current != target:
            current.replace(target)
        normalized.append(target)
    width, height, blank_candidates = image_quality(normalized)
    total_seconds = time.perf_counter() - total_started
    metrics = ConversionMetrics(
        source_to_pdf_seconds=round(source_to_pdf_seconds, 3),
        pdf_to_images_seconds=round(pdf_to_images_seconds, 3),
        total_seconds=round(total_seconds, 3),
        peak_converter_mb=round(peak_converter_mb, 1) if peak_converter_mb else None,
        source_bytes=source.stat().st_size,
        pdf_bytes=pdf_path.stat().st_size,
        images_bytes=sum(path.stat().st_size for path in normalized),
        page_width=width,
        page_height=height,
        blank_page_candidates=blank_candidates,
    )
    manifest = {
        "status": "completed",
        "attempt": attempt,
        "engine": engine,
        "validation": asdict(validation),
        "original": {"storageKey": f"{prefix}/{original_name}", "downloadName": source.name},
        "pages": [
            {"pageNumber": index, "storageKey": f"{prefix}/pages/{path.name}", "editable": False}
            for index, path in enumerate(normalized, start=1)
        ],
        "metrics": asdict(metrics),
    }
    (object_root / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), "utf-8")
    state_path.write_text(json.dumps({"status": "completed", "attempt": attempt}), "utf-8")
    emit("completed", 100, pageCount=len(normalized), attempt=attempt)
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description="Phase 2 PPTX/PDF import probe")
    parser.add_argument("source", type=Path)
    parser.add_argument("--mime", required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--teacher-id", required=True)
    parser.add_argument("--courseware-id", required=True)
    parser.add_argument("--import-id", default=str(uuid.uuid4()))
    parser.add_argument("--dpi", type=int, default=144)
    parser.add_argument("--fail-after-validation", action="store_true")
    args = parser.parse_args()
    try:
        result = convert(
            args.source,
            args.mime,
            args.output,
            args.teacher_id,
            args.courseware_id,
            args.import_id,
            args.dpi,
            args.fail_after_validation,
        )
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except ImportRejected as exc:
        emit("rejected", 0, error=str(exc))
        return 2
    except Exception as exc:
        emit("failed", 0, error=str(exc))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
