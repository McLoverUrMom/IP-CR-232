import csv
from base64 import b64encode
from io import BytesIO, StringIO
from threading import Lock
from uuid import uuid4
from zipfile import ZIP_STORED, ZipFile

import qrcode
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

from .schemas import ExportFile

FONT = "DejaVuSans"
_pdf_lock = Lock()


def _cell(value: str) -> str:
    if value.startswith(("\t", "\r", "\n")) or value.lstrip("\ufeff \t\r\n").lstrip().startswith(
        ("=", "+", "-", "@", "＝", "＋", "－", "＠")
    ):
        return "'" + value
    return value


def _csv(codes: list[str], name: str, barcode: str, batch: str) -> bytes:
    output = StringIO(newline="")
    writer = csv.writer(output, quoting=csv.QUOTE_ALL)
    writer.writerow(["PAS-ID", "Название продукции", "EAN-13", "Номер партии"])
    safe_name, safe_batch = _cell(name), _cell(batch)
    writer.writerows((code, safe_name, barcode, safe_batch) for code in codes)
    return output.getvalue().encode("utf-8-sig")


def _png(value: str) -> bytes:
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=12, border=4)
    qr.add_data(value, optimize=0)
    qr.make(fit=True)
    output = BytesIO()
    qr.make_image(fill_color="black", back_color="white").save(output, format="PNG")
    return output.getvalue()


def _archive(images: list[bytes]) -> bytes:
    output = BytesIO()
    with ZipFile(output, "w", compression=ZIP_STORED) as archive:
        for index, image in enumerate(images, start=1):
            archive.writestr(f"qr-{index:04d}.png", image)
    return output.getvalue()


def _lines(text: str, width: float, size: float) -> list[str]:
    lines = []
    line = ""
    for char in text:
        if line and pdfmetrics.stringWidth(line + char, FONT, size) > width:
            lines.append(line)
            line = ""
        line += char
    return [*lines, line]


def _labels(codes: list[str], images: list[bytes], name: str, barcode: str, batch: str) -> bytes:
    if FONT not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(TTFont(FONT, "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
    output = BytesIO()
    pdf = Canvas(output, pagesize=A4, pageCompression=1)
    pdf.setTitle("PAS")
    width, height = (A4[0] - 20 * mm) / 2, (A4[1] - 20 * mm) / 4
    for size in (11, 10, 9, 8, 7, 6):
        title = _lines(name, 52 * mm, size)
        lot = _lines("Партия " + batch, 52 * mm, size)
        if (len(title) + len(lot)) * size * 1.2 + 7 < 41 * mm:
            break

    for index, (code, image) in enumerate(zip(codes, images, strict=True)):
        slot = index % 8
        if index and not slot:
            pdf.showPage()
        x = 10 * mm + slot % 2 * width
        y = A4[1] - 10 * mm - (slot // 2 + 1) * height
        pdf.setLineWidth(0.4)
        pdf.setStrokeColorRGB(.68, .72, .78)
        pdf.rect(x, y, width, height)
        pdf.setFillColorRGB(.08, .18, .33)
        pdf.setFont("Helvetica-Bold", 10)
        pdf.drawString(x + 4 * mm, y + height - 6 * mm, "PAS")
        pdf.setFont("Helvetica", 9)
        pdf.drawRightString(x + width - 4 * mm, y + height - 6 * mm, "EAN-13  " + barcode)
        pdf.drawImage(ImageReader(BytesIO(image)), x + 2 * mm, y + 18 * mm, 34 * mm, 34 * mm)
        pdf.setFont(FONT, size)
        baseline = y + 52 * mm
        for group in (title, lot):
            for line in group:
                pdf.drawString(x + 38 * mm, baseline, line)
                baseline -= size * 1.2
            baseline -= 7
        pdf.setFillColorRGB(0, 0, 0)
        pdf.setFont("Courier-Bold", 10.5)
        pdf.drawCentredString(x + width / 2, y + 6 * mm, code)
    pdf.save()
    return output.getvalue()


def render(codes: list[str], name: str, barcode: str, batch: str, formats: list[str]) -> list[ExportFile]:
    images = [_png(value) for value in codes] if {"PNG", "PDF"}.intersection(formats) else []
    files = []
    prefix = f"pas-{uuid4().hex[:12]}"
    for fmt in formats:
        if fmt == "CSV":
            data, ext, mime = _csv(codes, name, barcode, batch), "csv", "text/csv"
        elif fmt == "PDF":
            with _pdf_lock:
                data = _labels(codes, images, name, barcode, batch)
            ext, mime = "pdf", "application/pdf"
        elif fmt == "PNG" and len(images) == 1:
            data, ext, mime = images[0], "png", "image/png"
        elif fmt == "PNG":
            data, ext, mime = _archive(images), "zip", "application/zip"
        else:
            raise ValueError("Unsupported export format")
        files.append(ExportFile(filename=f"{prefix}.{ext}", media_type=mime,
                                content_base64=b64encode(data).decode("ascii")))
    return files
