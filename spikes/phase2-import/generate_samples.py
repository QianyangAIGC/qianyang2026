from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfgen import canvas


RED = RGBColor(180, 35, 47)
INK = RGBColor(23, 32, 51)
MUTED = RGBColor(102, 112, 133)


def add_text(slide, text: str, x: float, y: float, w: float, h: float, size: int, color: RGBColor, bold: bool = False):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    paragraph = box.text_frame.paragraphs[0]
    paragraph.text = text
    paragraph.font.name = "Microsoft YaHei"
    paragraph.font.size = Pt(size)
    paragraph.font.bold = bold
    paragraph.font.color.rgb = color
    return box


def make_pptx(path: Path, pages: int) -> None:
    deck = Presentation()
    deck.slide_width = Inches(13.333)
    deck.slide_height = Inches(7.5)
    blank = deck.slide_layouts[6]
    for index in range(1, pages + 1):
        slide = deck.slides.add_slide(blank)
        background = slide.background.fill
        background.solid()
        background.fore_color.rgb = RGBColor(249, 250, 251)
        band = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, Inches(0.22), deck.slide_height)
        band.fill.solid(); band.fill.fore_color.rgb = RED; band.line.fill.background()
        add_text(slide, "红喵 AIGC 学堂", .65, .45, 4, .35, 13, RED, True)
        add_text(slide, f"结构化提示词 · 验证页 {index}", .65, 1.25, 11.5, .75, 30, INK, True)
        add_text(slide, "角色 + 任务 + 上下文 + 输出格式", .65, 2.15, 10.5, .5, 18, MUTED)
        for bar_index, value in enumerate((78, 61, 88, 70)):
            y = 3.0 + bar_index * .62
            add_text(slide, f"维度 {bar_index + 1}", .75, y, 1.2, .3, 12, MUTED)
            base = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(2), Inches(y), Inches(8.8), Inches(.26))
            base.fill.solid(); base.fill.fore_color.rgb = RGBColor(228, 231, 236); base.line.fill.background()
            active = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(2), Inches(y), Inches(8.8 * value / 100), Inches(.26))
            active.fill.solid(); active.fill.fore_color.rgb = RED; active.line.fill.background()
            add_text(slide, f"{value}%", 11.05, y - .02, .7, .3, 12, INK, True)
        footer = add_text(slide, "中英文、形状、线条与颜色保真验证  /  AIGC course import", .65, 6.88, 11.8, .3, 10, MUTED)
        footer.text_frame.paragraphs[0].alignment = PP_ALIGN.RIGHT
    deck.save(path)


def make_pdf(path: Path, pages: int) -> None:
    pdfmetrics.registerFont(UnicodeCIDFont("STSong-Light"))
    width, height = landscape((720, 405))
    doc = canvas.Canvas(str(path), pagesize=(width, height))
    for index in range(1, pages + 1):
        doc.setFillColor(HexColor("#F9FAFB")); doc.rect(0, 0, width, height, fill=1, stroke=0)
        doc.setFillColor(HexColor("#B4232F")); doc.rect(0, 0, 12, height, fill=1, stroke=0)
        doc.setFont("STSong-Light", 12); doc.drawString(38, 365, "红喵 AIGC 学堂")
        doc.setFillColor(HexColor("#172033")); doc.setFont("STSong-Light", 28); doc.drawString(38, 310, f"PDF逐页渲染 · 验证页 {index}")
        doc.setFillColor(HexColor("#667085")); doc.setFont("STSong-Light", 15); doc.drawString(38, 275, "文字、矢量图形、细线和页面比例验证")
        for row, value in enumerate((82, 56, 91, 73)):
            y = 220 - row * 38
            doc.setFillColor(HexColor("#667085")); doc.setFont("STSong-Light", 10); doc.drawString(45, y, f"指标 {row + 1}")
            doc.setFillColor(HexColor("#E4E7EC")); doc.roundRect(115, y - 3, 440, 13, 6, fill=1, stroke=0)
            doc.setFillColor(HexColor("#B4232F")); doc.roundRect(115, y - 3, 440 * value / 100, 13, 6, fill=1, stroke=0)
        doc.setFillColor(HexColor("#667085")); doc.setFont("Helvetica", 9); doc.drawRightString(680, 24, "AIGC course import quality probe")
        doc.showPage()
    doc.save()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--pages", type=int, default=8)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    make_pptx(args.output / "quality-sample.pptx", args.pages)
    make_pdf(args.output / "quality-sample.pdf", args.pages)
    image = Image.new("RGB", (64, 64), "white")
    ImageDraw.Draw(image).rectangle((8, 8, 56, 56), fill="#b4232f")
    image.save(args.output / "not-a-pdf.pdf", format="PNG")


if __name__ == "__main__":
    main()
