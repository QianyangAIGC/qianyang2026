from __future__ import annotations

import json
import tempfile
import unittest
import uuid
import zipfile
from pathlib import Path
from unittest.mock import patch

from pypdf import PdfWriter

from import_probe import (
    PDF_MIME,
    PPTX_MIME,
    ImportRejected,
    assert_owner,
    storage_prefix,
    validate_upload,
)


class ImportSecurityTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)

    def tearDown(self) -> None:
        self.temp.cleanup()

    def make_pdf(self, name: str = "sample.pdf", pages: int = 1) -> Path:
        path = self.root / name
        writer = PdfWriter()
        for _ in range(pages):
            writer.add_blank_page(width=720, height=405)
        with path.open("wb") as handle:
            writer.write(handle)
        return path

    def test_rejects_extension_and_mime_mismatch(self) -> None:
        path = self.make_pdf()
        with self.assertRaisesRegex(ImportRejected, "MIME"):
            validate_upload(path, PPTX_MIME)

    def test_rejects_signature_mismatch(self) -> None:
        path = self.root / "fake.pdf"
        path.write_bytes(b"not a pdf")
        with self.assertRaisesRegex(ImportRejected, "文件签名"):
            validate_upload(path, PDF_MIME)

    def test_rejects_active_pdf_content(self) -> None:
        path = self.make_pdf()
        path.write_bytes(path.read_bytes() + b"\n/JavaScript\n")
        with self.assertRaisesRegex(ImportRejected, "主动内容"):
            validate_upload(path, PDF_MIME)

    def test_enforces_page_limit(self) -> None:
        path = self.make_pdf(pages=2)
        with self.assertRaisesRegex(ImportRejected, "页数"):
            validate_upload(path, PDF_MIME, max_pages=1)

    def test_enforces_size_limit(self) -> None:
        path = self.make_pdf()
        with self.assertRaisesRegex(ImportRejected, "文件大小"):
            validate_upload(path, PDF_MIME, max_bytes=16)

    def test_storage_key_never_uses_original_filename(self) -> None:
        teacher = str(uuid.uuid4())
        courseware = str(uuid.uuid4())
        import_id = str(uuid.uuid4())
        prefix = storage_prefix(teacher, courseware, import_id)
        self.assertEqual(prefix, f"teachers/{teacher}/courseware/{courseware}/imports/{import_id}")
        self.assertNotIn("sample", prefix)

    def test_cross_teacher_access_is_denied(self) -> None:
        with self.assertRaisesRegex(ImportRejected, "其他讲师"):
            assert_owner(str(uuid.uuid4()), str(uuid.uuid4()))

    def test_owner_access_is_allowed(self) -> None:
        teacher = str(uuid.uuid4())
        self.assertIsNone(assert_owner(teacher, teacher))

    def make_pptx_archive(
        self,
        name: str = "sample.pptx",
        macro: bool = False,
        embedded: bool = False,
        compression_bomb: bool = False,
    ) -> Path:
        path = self.root / name
        with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("[Content_Types].xml", "<Types />")
            archive.writestr("ppt/presentation.xml", "<presentation />")
            archive.writestr("ppt/slides/slide1.xml", "<slide />")
            if macro:
                archive.writestr("ppt/vbaProject.bin", b"macro")
            if embedded:
                archive.writestr("ppt/embeddings/object1.bin", b"object")
            if compression_bomb:
                archive.writestr("ppt/media/zeros.bin", b"0" * 1024 * 1024)
        return path

    def test_accepts_minimal_pptx_structure(self) -> None:
        result = validate_upload(self.make_pptx_archive(), PPTX_MIME)
        self.assertEqual(result.page_count, 1)

    def test_rejects_pptx_macro(self) -> None:
        with self.assertRaisesRegex(ImportRejected, "宏"):
            validate_upload(self.make_pptx_archive(macro=True), PPTX_MIME)

    def test_rejects_embedded_object(self) -> None:
        with self.assertRaisesRegex(ImportRejected, "嵌入式"):
            validate_upload(self.make_pptx_archive(embedded=True), PPTX_MIME)

    def test_rejects_archive_compression_bomb(self) -> None:
        with self.assertRaisesRegex(ImportRejected, "压缩炸弹"):
            validate_upload(self.make_pptx_archive(compression_bomb=True), PPTX_MIME)

    def test_rejects_non_uuid_storage_scope(self) -> None:
        with self.assertRaisesRegex(ImportRejected, "标识无效"):
            storage_prefix("../teacher-a", str(uuid.uuid4()), str(uuid.uuid4()))


if __name__ == "__main__":
    unittest.main()
