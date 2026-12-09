#!/usr/bin/env python3
"""
Cambridge A-Level Past Paper Question & Mark Scheme Parser
==========================================================
Recursively scans a directory of Cambridge International A-Level PDFs
(both pre-2010 1-digit papers like 9709_s07_qp_1.pdf and modern 2-digit
variants like 9709_s21_qp_12.pdf), crops clean PNG screenshots mirroring the
source PDF subfolder structure:
  - <out-resources>/questions/<rel_paper_dir>/q_<id>.png      (all papers)
  - <out-resources>/mark_schemes/<rel_paper_dir>/ms_<id>.png (theory papers only)
Extracts MCQ answer keys into a consolidated JSON file (data/mcq_answers.json)
without generating per-question MCQ mark-scheme PNGs, and merges everything
non-destructively into data/questions.json (preserving existing Gemini topic tags).
"""

from __future__ import annotations

import os

# Cap native C/BLAS/OpenMP worker threads before importing imaging libraries.
for _thread_env in (
    "OMP_NUM_THREADS",
    "OPENBLAS_NUM_THREADS",
    "MKL_NUM_THREADS",
    "NUMEXPR_NUM_THREADS",
    "VECLIB_MAXIMUM_THREADS",
):
    os.environ.setdefault(_thread_env, "1")

import argparse
import gc
import json
import re
import sys
import tempfile
import time
from collections import Counter
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

# Deferred heavy imports so --help and --dry-run work even before pip install.
fitz = None
Image = None
ImageDraw = None
_SHOW_MUPDF_ERRORS = False


def configure_mupdf_logging(show_errors: bool = False) -> None:
    if fitz is None:
        return
    tools = getattr(fitz, "TOOLS", None)
    if tools is None:
        return
    for fn_name in ("mupdf_display_errors", "mupdf_display_warnings"):
        fn = getattr(tools, fn_name, None)
        if callable(fn):
            try:
                fn(bool(show_errors))
            except Exception:
                pass
    reset_fn = getattr(tools, "mupdf_warnings", None)
    if callable(reset_fn):
        try:
            reset_fn(reset=True)
        except TypeError:
            try:
                reset_fn()
            except Exception:
                pass
        except Exception:
            pass


def _drain_mupdf_warnings() -> list[str]:
    if fitz is None:
        return []
    tools = getattr(fitz, "TOOLS", None)
    reset_fn = getattr(tools, "mupdf_warnings", None) if tools is not None else None
    if not callable(reset_fn):
        return []
    try:
        raw = reset_fn(reset=True)
    except TypeError:
        try:
            raw = reset_fn()
        except Exception:
            return []
    except Exception:
        return []
    if not raw:
        return []
    return [line.strip() for line in str(raw).splitlines() if line.strip()]


def _validate_pdf_file(pdf_path: Path) -> Optional[str]:
    try:
        st = pdf_path.stat()
    except OSError as exc:
        return f"Cannot stat file ({exc})"
    if st.st_size < 64:
        return f"Empty or truncated file ({st.st_size} bytes)"
    try:
        with pdf_path.open("rb") as fh:
            head = fh.read(1024)
    except OSError as exc:
        return f"Cannot read file ({exc})"
    if b"%PDF-" not in head:
        head_l = head.lstrip().lower()
        if head_l.startswith(b"<html") or head_l.startswith(b"<!doctype") or head_l.startswith(b"<"):
            return "Invalid PDF (HTML/XML response saved as .pdf)"
        return "Invalid PDF header (missing %PDF- signature)"
    return None


def ensure_imaging_deps(show_mupdf_errors: Optional[bool] = None) -> None:
    global fitz, Image, ImageDraw, _SHOW_MUPDF_ERRORS
    if show_mupdf_errors is not None:
        _SHOW_MUPDF_ERRORS = bool(show_mupdf_errors)
    if fitz is not None and Image is not None and ImageDraw is not None:
        configure_mupdf_logging(_SHOW_MUPDF_ERRORS)
        return
    try:
        import fitz as _fitz  # PyMuPDF
        from PIL import Image as _Image, ImageDraw as _ImageDraw
    except ImportError as exc:
        print(
            "\nMissing required Python packages for PDF parsing/cropping.\n"
            "Install them once with:\n"
            "  pip install -r scripts/requirements-parser.txt\n"
            f"(Original import error: {exc})\n",
            file=sys.stderr,
        )
        sys.exit(2)
    fitz = _fitz
    Image = _Image
    ImageDraw = _ImageDraw
    configure_mupdf_logging(_SHOW_MUPDF_ERRORS)


PDF_NAME_RE = re.compile(
    r"^(\d{4})_([smwy]\d{2})_(qp|ms)_(\d{1,2})(?:[_-].*)?$",
    re.IGNORECASE,
)

SESSION_NAMES = {
    "s": "Summer",
    "w": "Winter",
    "m": "Spring",
    "y": "Specimen",
}

QP_SKIP_MARKERS = (
    "BLANK PAGE",
    "ADDITIONAL PAGE",
    "MATHEMATICAL FORMULAE",
    "LIST OF FORMULAE",
    "DATA BOOKLET",
    "THE PERIODIC TABLE",
    "IMPORTANT VALUES, CONSTANTS AND STANDARDS",
)

QP_COVER_MARKERS = (
    "READ THESE INSTRUCTIONS",
    "INSTRUCTIONS",
    "THIS DOCUMENT CONSISTS OF",
    "DO NOT WRITE IN ANY BARCODES",
)

MS_COVER_ONLY_MARKERS = (
    "GENERIC MARKING PRINCIPLE",
    "MARK SCHEME ABBREVIATIONS",
    "THIS DOCUMENT CONSISTS OF",
    "PUBLISHED",
)

# Matches strict Cambridge MS question labels in the Question column:
# 1, 1(a), 1(a)(i), 1 (a) (i), 1(i), 2(b), Q1(a), 1.
MS_Q_LABEL_RE = re.compile(
    r"^(?:Q\s*)?(\d{1,2})(?:\s*(?:\([a-z0-9ivx]+\))+|\s+[ivx]+\b|\.?)$",
    re.IGNORECASE,
)

# Bare integer label for QP left margin (optionally trailing period)
QP_Q_LABEL_RE = re.compile(r"^(\d{1,2})\.?$")


@dataclass
class PaperPair:
    paper_code: str
    subject_code: str
    session_code: str
    year: int
    session: str
    paper: str
    variant: Optional[int]
    qp_path: Optional[Path] = None
    ms_path: Optional[Path] = None


@dataclass
class QuestionBoundary:
    question_no: int
    page_idx: int
    y0: float
    x0: float
    label: str = ""
    score: float = 0.0
    is_bold: bool = False


@dataclass
class SpanItem:
    text: str
    x0: float
    y0: float
    x1: float
    y1: float
    size: float
    flags: int
    font: str
    is_horizontal: bool

    @property
    def is_bold(self) -> bool:
        if self.flags & 16:
            return True
        fl = self.font.lower()
        return any(tok in fl for tok in ("bold", "black", "heavy", "demi", "-bd", "cmbx", "medi"))


@dataclass
class RowLine:
    y0: float
    y1: float
    spans: list[SpanItem] = field(default_factory=list)

    @property
    def text(self) -> str:
        return " ".join(s.text.strip() for s in self.spans if s.text.strip())


def parse_pdf_filename(path: Path) -> Optional[dict[str, Any]]:
    match = PDF_NAME_RE.match(path.stem)
    if not match:
        return None
    subject_code, sess_code_raw, doc_type_raw, comp_raw = match.groups()
    sess_code = sess_code_raw.lower()
    doc_type = doc_type_raw.lower()
    sess_char = sess_code[0]
    yy = int(sess_code[1:])
    year = (1900 + yy) if yy >= 90 else (2000 + yy)
    session = SESSION_NAMES.get(sess_char, "Summer")

    if len(comp_raw) == 2:
        paper = comp_raw[0]
        variant: Optional[int] = int(comp_raw[1])
    else:
        paper = comp_raw
        variant = None

    paper_code = f"{subject_code}_{sess_code}_{comp_raw}"
    return {
        "paper_code": paper_code,
        "subject_code": subject_code,
        "session_code": sess_code,
        "doc_type": doc_type,
        "year": year,
        "session": session,
        "paper": paper,
        "variant": variant,
    }


EXCLUDED_SUBJECTS = {"9990", "9093"}


def discover_paper_pairs(
    input_dir: Path, subjects_filter: Optional[set[str]] = None
) -> dict[str, PaperPair]:
    pairs: dict[str, PaperPair] = {}
    for root, dirs, files in os.walk(input_dir):
        dirs[:] = sorted(d for d in dirs if not d.startswith("."))
        for fname in sorted(files):
            if not fname.lower().endswith(".pdf"):
                continue
            fpath = Path(root) / fname
            meta = parse_pdf_filename(fpath)
            if not meta:
                continue
            if meta["subject_code"] in EXCLUDED_SUBJECTS and (
                not subjects_filter or meta["subject_code"] not in subjects_filter
            ):
                continue
            if subjects_filter and meta["subject_code"] not in subjects_filter:
                continue

            code = meta["paper_code"]
            if code not in pairs:
                pairs[code] = PaperPair(
                    paper_code=code,
                    subject_code=meta["subject_code"],
                    session_code=meta["session_code"],
                    year=meta["year"],
                    session=meta["session"],
                    paper=meta["paper"],
                    variant=meta["variant"],
                )
            if meta["doc_type"] == "qp":
                pairs[code].qp_path = fpath
            elif meta["doc_type"] == "ms":
                pairs[code].ms_path = fpath
    return dict(sorted(pairs.items()))


def extract_page_spans(page: Any) -> list[SpanItem]:
    text_flags = (
        getattr(fitz, "TEXT_PRESERVE_LIGATURES", 1)
        | getattr(fitz, "TEXT_PRESERVE_WHITESPACE", 2)
    )
    try:
        raw = page.get_text("dict", flags=text_flags)
    except TypeError:
        raw = page.get_text("dict")
    items: list[SpanItem] = []
    for block in raw.get("blocks", []):
        if block.get("type", 0) != 0:
            continue
        for line in block.get("lines", []):
            direction = line.get("dir", (1.0, 0.0))
            is_horiz = abs(direction[0] - 1.0) < 0.15 and abs(direction[1]) < 0.15
            for span in line.get("spans", []):
                txt = span.get("text", "")
                if not txt or not txt.strip():
                    continue
                x0, y0, x1, y1 = span.get("bbox", (0, 0, 0, 0))
                items.append(
                    SpanItem(
                        text=txt,
                        x0=float(x0),
                        y0=float(y0),
                        x1=float(x1),
                        y1=float(y1),
                        size=float(span.get("size", 10.0)),
                        flags=int(span.get("flags", 0)),
                        font=str(span.get("font", "")),
                        is_horizontal=is_horiz,
                    )
                )
    return items


def group_spans_into_rows(spans: list[SpanItem], y_tol: float = 3.2) -> list[RowLine]:
    horiz = [s for s in spans if s.is_horizontal]
    if not horiz:
        return []
    horiz.sort(key=lambda s: (s.y0, s.x0))
    rows: list[RowLine] = []
    for sp in horiz:
        if rows and abs(sp.y0 - rows[-1].y0) <= y_tol:
            rows[-1].spans.append(sp)
            rows[-1].y1 = max(rows[-1].y1, sp.y1)
        else:
            rows.append(RowLine(y0=sp.y0, y1=sp.y1, spans=[sp]))
    for r in rows:
        r.spans.sort(key=lambda s: s.x0)
    return rows


def coalesce_left_gutter_digits(spans: list[SpanItem], max_x1: float) -> list[SpanItem]:
    """
    Combines split consecutive digit/period spans in the left question-number gutter
    (e.g. '1' + '0' -> '10', or '10' + '.' -> '10.') so two-digit question numbers
    like Q10..Q40 never fail matching as '1' followed closely by '0'.
    """
    if len(spans) < 2:
        return spans
    merged: list[SpanItem] = [spans[0]]
    for sp in spans[1:]:
        prev = merged[-1]
        prev_t = prev.text.strip()
        cur_t = sp.text.strip()
        gap = sp.x0 - prev.x1
        if (
            prev.x1 <= max_x1
            and sp.x1 <= max_x1
            and gap <= 3.5
            and re.fullmatch(r"\d{1,2}", prev_t)
            and re.fullmatch(r"(?:\d|\.)", cur_t)
            and len(prev_t + cur_t.rstrip(".")) <= 2
        ):
            merged[-1] = SpanItem(
                text=prev_t + cur_t,
                x0=prev.x0,
                y0=min(prev.y0, sp.y0),
                x1=max(prev.x1, sp.x1),
                y1=max(prev.y1, sp.y1),
                size=max(prev.size, sp.size),
                flags=prev.flags | sp.flags,
                font=prev.font or sp.font,
                is_horizontal=True,
            )
        else:
            merged.append(sp)
    return merged


def compute_mask_rects_for_page(page: Any, spans: list[SpanItem]) -> list[tuple[float, float, float, float]]:
    """
    Returns PDF-coordinate rectangles to white-out before cropping:
    - Outer-margin rotated text (e.g. 'DO NOT WRITE IN THIS MARGIN' / barcodes)
    - Top running header and bottom running footer ('© UCLES', '[Turn over', page numbers)
    Note: Rotated graph axis labels inside the main page body are preserved!
    """
    rect = page.rect
    w, h = float(rect.width), float(rect.height)
    masks: list[tuple[float, float, float, float]] = [
        (0.0, 0.0, w, h * 0.052),
        (0.0, h * 0.938, w, h),
    ]
    for sp in spans:
        if not sp.is_horizontal and (sp.x0 < w * 0.048 or sp.x1 > w * 0.952):
            masks.append((max(0.0, sp.x0 - 2), max(0.0, sp.y0 - 2), min(w, sp.x1 + 2), min(h, sp.y1 + 2)))
    return masks


def render_masked_page_image(
    page: Any,
    dpi: int,
    masks: list[tuple[float, float, float, float]],
) -> Any:
    """
    Rasterizes a PDF page once at the requested DPI and paints white-out masks
    onto it, so multiple question slices on the same page can be cropped via PIL
    without re-invoking MuPDF per question.
    """
    zoom = dpi / 72.0
    mat = fitz.Matrix(zoom, zoom)
    pix = page.get_pixmap(matrix=mat, alpha=False)
    img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)

    if masks:
        draw = ImageDraw.Draw(img)
        for mx0, my0, mx1, my1 in masks:
            px0 = max(0, int(mx0 * zoom))
            py0 = max(0, int(my0 * zoom))
            px1 = min(img.width, int(mx1 * zoom) + 1)
            py1 = min(img.height, int(my1 * zoom) + 1)
            if px1 > px0 and py1 > py0:
                draw.rectangle([px0, py0, px1, py1], fill=(255, 255, 255))
    return img


def slice_masked_page_image(
    page_img: Any,
    crop_rect: tuple[float, float, float, float],
    dpi: int,
) -> Any:
    if page_img is None:
        return None
    x0, y0, x1, y1 = crop_rect
    if (x1 - x0) < 10 or (y1 - y0) < 6:
        return None
    zoom = dpi / 72.0
    px0 = max(0, int(x0 * zoom))
    py0 = max(0, int(y0 * zoom))
    px1 = min(page_img.width, int(x1 * zoom) + 1)
    py1 = min(page_img.height, int(y1 * zoom) + 1)
    if (px1 - px0) < 8 or (py1 - py0) < 6:
        return None
    return page_img.crop((px0, py0, px1, py1))


_LUT_CACHE: dict[int, list[int]] = {}


def _get_ink_lut(white_thresh: int) -> list[int]:
    lut = _LUT_CACHE.get(white_thresh)
    if lut is None:
        lut = [255 if v < white_thresh else 0 for v in range(256)]
        _LUT_CACHE[white_thresh] = lut
    return lut


def trim_vertical_whitespace(img: Any, pad_px: int = 12, white_thresh: int = 247) -> Optional[Any]:
    if img is None:
        return None
    gray = img.convert("L")
    w, h = gray.size
    if w == 0 or h == 0:
        return None

    # C-level LUT threshold + bounding box scan (avoids pure-Python pixel loops)
    bbox = gray.point(_get_ink_lut(white_thresh)).getbbox()
    if bbox is None:
        return None
    _, top, _, bottom_excl = bbox

    crop_top = max(0, top - pad_px)
    crop_bottom = min(h, bottom_excl + pad_px)
    if crop_bottom - crop_top < 8:
        return None
    return img.crop((0, crop_top, w, crop_bottom))


def stitch_vertical_images(slices: list[Any], gap_px: int = 10) -> Optional[Any]:
    cleaned: list[Any] = []
    for idx, sl in enumerate(slices):
        trimmed = trim_vertical_whitespace(sl, pad_px=10 if idx > 0 else 12)
        if trimmed is not None and trimmed.height >= 10:
            cleaned.append(trimmed)
    if not cleaned:
        return None
    if len(cleaned) == 1:
        return trim_vertical_whitespace(cleaned[0], pad_px=14)

    max_w = max(im.width for im in cleaned)
    total_h = sum(im.height for im in cleaned) + gap_px * (len(cleaned) - 1)
    canvas = Image.new("RGB", (max_w, total_h), (255, 255, 255))
    y_cursor = 0
    for im in cleaned:
        canvas.paste(im, (0, y_cursor))
        y_cursor += im.height + gap_px
    return trim_vertical_whitespace(canvas, pad_px=14)


# ---------------------------------------------------------------------------
# Question Paper (QP) Detection — Hardened against Maths (9709 / 9231) Errors
# ---------------------------------------------------------------------------


def classify_qp_page(page_idx: int, page: Any, rows: list[RowLine]) -> dict[str, Any]:
    h = float(page.rect.height)
    body_rows = [r for r in rows if h * 0.052 <= r.y0 <= h * 0.938]
    full_upper = " ".join(r.text for r in body_rows).upper()

    word_count = len(full_upper.split())
    for marker in QP_SKIP_MARKERS:
        if marker in full_upper:
            if marker in ("BLANK PAGE", "ADDITIONAL PAGE") and word_count < 45:
                return {"skip": True, "reason": marker.lower(), "min_y": h * 0.055}
            if marker not in ("BLANK PAGE", "ADDITIONAL PAGE"):
                return {"skip": True, "reason": marker.lower(), "min_y": h * 0.055}

    # Detect cover / instructions block (common on Page 1 of every QP)
    if page_idx == 0 and any(m in full_upper for m in QP_COVER_MARKERS):
        instr_bottom = 0.0
        has_question_marks_below = False
        for r in body_rows:
            ru = r.text.upper()
            if any(
                k in ru
                for k in (
                    "INSTRUCTIONS",
                    "INFORMATION",
                    "ADVICE",
                    "DO NOT WRITE",
                    "THIS DOCUMENT CONSISTS",
                    "ANSWER ALL QUESTIONS",
                    "ELECTRONIC CALCULATOR",
                    "TOTAL MARK",
                    "NO ADDITIONAL MATERIALS",
                )
            ):
                instr_bottom = max(instr_bottom, r.y1)
        # Check if there are actual mark brackets like [3] or MCQ options below instr_bottom
        for r in body_rows:
            if r.y0 > instr_bottom + 8 and re.search(r"\[\d+\]\s*$|\b[ABCD]\s+", r.text):
                has_question_marks_below = True
                break
        if not has_question_marks_below:
            return {"skip": True, "reason": "cover_page", "min_y": h}
        return {"skip": False, "reason": "cover+q1", "min_y": max(h * 0.055, instr_bottom + 6)}

    return {"skip": False, "reason": "normal", "min_y": h * 0.055}


def extract_qp_candidates(doc: Any) -> tuple[list[QuestionBoundary], dict[int, dict[str, Any]]]:
    """
    Scans all QP pages and collects candidate left-gutter question start markers,
    then picks the cleanest monotonically increasing sequence aligned with the
    question-number column.
    """
    page_info: dict[int, dict[str, Any]] = {}
    all_candidates: list[QuestionBoundary] = []

    for page_idx in range(len(doc)):
        page = doc[page_idx]
        w = float(page.rect.width)
        h = float(page.rect.height)
        spans = extract_page_spans(page)
        rows = group_spans_into_rows(spans)
        cls = classify_qp_page(page_idx, page, rows)
        page_info[page_idx] = {
            "skip": cls["skip"],
            "reason": cls["reason"],
            "min_y": cls["min_y"],
            "max_y": h * 0.935,
            "width": w,
            "height": h,
            "masks": compute_mask_rects_for_page(page, spans),
        }
        if cls["skip"]:
            continue

        min_y = cls["min_y"]
        max_y = h * 0.935

        for row in rows:
            if row.y0 < min_y or row.y1 > max_y or not row.spans:
                continue

            row_spans = coalesce_left_gutter_digits(row.spans, max_x1=w * 0.175)
            first = row_spans[0]
            # Must be in the left question-number gutter
            if not (w * 0.035 <= first.x0 <= w * 0.145):
                continue
            if not (8.2 <= first.size <= 16.5):
                continue

            tok = first.text.strip()
            m = QP_Q_LABEL_RE.match(tok)
            nxt_span = row_spans[1] if len(row_spans) > 1 else None
            inline_stem_txt = ""

            if not m:
                # Handle PDFs where Q10..Q40 and leading stem text share one span (e.g. '10  Which...')
                inline_m = re.match(r"^(\d{1,2})\.?[\s\u00a0]+(\S.*)$", tok)
                if inline_m and first.x0 <= w * 0.13:
                    candidate_q = int(inline_m.group(1))
                    rest = inline_m.group(2).strip()
                    if 1 <= candidate_q <= 50 and rest and rest[0] not in "/=+−-×÷^,)." and (
                        first.is_bold or re.search(r"^\d{1,2}\.?[\s\u00a0]{2,}", tok)
                    ):
                        if not re.match(r"^(cm|mm|km|kg|mg|mol|dm|ms|hz|pa|kw|mw|ev)\b", rest, re.I):
                            m = inline_m
                            inline_stem_txt = rest
                if not m:
                    continue
            elif first.x1 > w * 0.175:
                continue

            q_num = int(m.group(1))
            if not (1 <= q_num <= 50):
                continue

            # Horizontal separation from stem text (rejects equations like '1/x', '1 + y', '1x')
            # Note: two-digit labels ('10'..'40') are ~6pt wider than '1'..'9', which shrinks
            # nxt.x0 - first.x1 even when the stem starts in the exact same left column!
            if nxt_span is not None and not inline_stem_txt:
                gap = nxt_span.x0 - first.x1
                start_offset = nxt_span.x0 - first.x0
                nxt_txt = nxt_span.text.strip()
                if nxt_txt and nxt_txt[0] in "/=+−-×÷^,)":
                    continue
                min_gap = 2.0 if q_num >= 10 else 4.2
                if gap < min_gap:
                    continue
                if start_offset < (11.5 if q_num >= 10 else 9.0) and gap < 6.0:
                    continue
                # Guard against body equations indented near margin
                if nxt_span.x0 < w * 0.095 and gap < 5.0:
                    continue

            if not first.is_bold and not (w * 0.042 <= first.x0 <= w * 0.125):
                continue

            all_candidates.append(
                QuestionBoundary(
                    question_no=q_num,
                    page_idx=page_idx,
                    y0=first.y0,
                    x0=first.x0,
                    label=tok if len(tok) <= 8 else str(q_num),
                    is_bold=first.is_bold,
                )
            )

    selected = select_monotonic_sequence(all_candidates, max_step=3)
    return selected, page_info


def select_monotonic_sequence(
    candidates: list[QuestionBoundary], max_step: int = 3
) -> list[QuestionBoundary]:
    """
    Dynamic programming sequence selector favoring:
    1. Longest chain of +1 increments starting at Q1
    2. Alignment with the modal x0 question-number column
    3. Bold question-number typography (while never discarding non-bold matches)
    """
    if not candidates:
        return []

    # Sort reading order
    ordered = sorted(candidates, key=lambda c: (c.page_idx, round(c.y0, 1), c.x0))

    # Estimate modal left-column x0 across candidates (prefer bold low questions when present)
    bold_samples = [round(c.x0) for c in ordered if c.is_bold and c.question_no <= 15]
    x_samples = bold_samples or [round(c.x0) for c in ordered if c.question_no <= 15]
    anchor_x = Counter(x_samples).most_common(1)[0][0] if x_samples else ordered[0].x0

    n = len(ordered)
    dp_score = [0.0] * n
    dp_prev = [-1] * n

    for i in range(n):
        ci = ordered[i]
        align_bonus = 3.0 if abs(ci.x0 - anchor_x) <= 8.0 else (-4.0 if abs(ci.x0 - anchor_x) > 16.0 else 0.0)
        bold_bonus = 2.5 if ci.is_bold else 0.0
        start_bonus = 6.0 if ci.question_no == 1 else (1.0 if ci.question_no <= 3 else -4.0)
        best_s = start_bonus + align_bonus + bold_bonus
        best_p = -1

        for j in range(i):
            cj = ordered[j]
            diff = ci.question_no - cj.question_no
            if diff <= 0 or diff > max_step:
                continue
            # Must advance in document reading order
            if ci.page_idx == cj.page_idx and ci.y0 <= cj.y0 + 10.0:
                continue
            step_score = 5.0 if diff == 1 else (1.0 if diff == 2 else -3.5)
            cand_s = dp_score[j] + step_score + align_bonus + bold_bonus
            if cand_s > best_s:
                best_s = cand_s
                best_p = j

        dp_score[i] = best_s
        dp_prev[i] = best_p

    end_idx = max(range(n), key=lambda k: dp_score[k])
    chain: list[QuestionBoundary] = []
    cur = end_idx
    while cur != -1:
        chain.append(ordered[cur])
        cur = dp_prev[cur]
    chain.reverse()

    # Deduplicate if somehow same q_no appears twice
    dedup: list[QuestionBoundary] = []
    seen: set[int] = set()
    for b in chain:
        if b.question_no not in seen:
            seen.add(b.question_no)
            dedup.append(b)
    return dedup


def crop_questions_from_qp(
    doc: Any,
    boundaries: list[QuestionBoundary],
    page_info: dict[int, dict[str, Any]],
    paper_code: str,
    out_dir: Path,
    dpi: int,
    overwrite: bool,
    throttle_ratio: float = 0.0,
) -> dict[int, Path]:
    if not boundaries:
        return {}

    last_valid_page = max((idx for idx, info in page_info.items() if not info["skip"]), default=len(doc) - 1)
    saved: dict[int, Path] = {}
    page_img_cache: dict[int, Any] = {}

    try:
        for idx, b in enumerate(boundaries):
            crop_t0 = time.monotonic()
            out_path = out_dir / f"q_{paper_code}_{b.question_no}.png"
            if out_path.exists() and not overwrite:
                saved[b.question_no] = out_path
                continue

            if idx + 1 < len(boundaries):
                nxt = boundaries[idx + 1]
                end_page = nxt.page_idx
                end_y = nxt.y0 - 6.0
            else:
                end_page = last_valid_page
                end_y = page_info[end_page]["max_y"]

            slices: list[Any] = []
            for p in range(b.page_idx, end_page + 1):
                info = page_info[p]
                if info["skip"]:
                    continue
                w = info["width"]
                clip_x0 = w * 0.032
                clip_x1 = w * 0.968
                y_start = max(info["min_y"], b.y0 - 6.0) if p == b.page_idx else info["min_y"]
                y_stop = min(info["max_y"], end_y) if p == end_page else info["max_y"]
                if y_stop - y_start < 12.0:
                    continue
                if p not in page_img_cache:
                    page_img_cache[p] = render_masked_page_image(doc[p], dpi, info["masks"])
                im = slice_masked_page_image(page_img_cache[p], (clip_x0, y_start, clip_x1, y_stop), dpi)
                if im is not None:
                    slices.append(im)

            final_img = stitch_vertical_images(slices)
            if final_img is not None:
                out_path.parent.mkdir(parents=True, exist_ok=True)
                final_img.save(out_path, format="PNG", compress_level=2)
                saved[b.question_no] = out_path

            if throttle_ratio > 0:
                crop_elapsed = time.monotonic() - crop_t0
                micro_sleep = min(0.12, crop_elapsed * throttle_ratio)
                if micro_sleep >= 0.004:
                    time.sleep(micro_sleep)
    finally:
        page_img_cache.clear()

    return saved


# ---------------------------------------------------------------------------
# Mark Scheme (MS) Detection — MCQ Tables + Legacy & Modern Theory Tables
# ---------------------------------------------------------------------------


def detect_mcq_mark_scheme(doc: Any) -> dict[int, dict[str, Any]]:
    """
    Detects MCQ Answer Key tables across pages.
    Returns {q_no: {"answer": "A"|"B"|"C"|"D", "page_idx": int, "crop": (x0, y0, x1, y1)}}
    only when confident (>= 15 unique MCQ rows and overwhelmingly single-letter answers).
    """
    extracted: dict[int, dict[str, Any]] = {}

    for page_idx in range(len(doc)):
        page = doc[page_idx]
        w = float(page.rect.width)
        h = float(page.rect.height)
        spans = extract_page_spans(page)
        rows = group_spans_into_rows(spans)
        body_text = " ".join(r.text.upper() for r in rows if r.y0 > h * 0.05)

        if "GENERIC MARKING PRINCIPLE" in body_text and "QUESTION" not in body_text:
            continue

        # Find column pairs from headers containing "Question" + ("Answer" or "Key")
        col_pairs: list[tuple[float, float]] = []
        for row in rows:
            if row.y0 < h * 0.05 or row.y1 > h * 0.90:
                continue
            q_xs = [s.x0 for s in row.spans if s.text.strip().lower().startswith("question")]
            a_xs = [
                s.x0
                for s in row.spans
                if s.text.strip().lower() in ("answer", "key")
            ]
            if q_xs and a_xs:
                for qx in q_xs:
                    # Closest answer header to the right of qx
                    right_as = [ax for ax in a_xs if 20.0 <= ax - qx <= 185.0]
                    if right_as:
                        col_pairs.append((qx, min(right_as)))

        for row in rows:
            if row.y0 < h * 0.07 or row.y1 > h * 0.94:
                continue
            sp = coalesce_left_gutter_digits(row.spans, max_x1=w * 0.90)
            for i, s_q in enumerate(sp):
                m_q = re.match(r"^(\d{1,2})\.?$", s_q.text.strip())
                if not m_q:
                    continue
                q_no = int(m_q.group(1))
                if not (1 <= q_no <= 40):
                    continue
                if col_pairs and not any(abs(s_q.x0 - qx) <= 45.0 for qx, _ in col_pairs):
                    continue

                # Search nearby right span for A/B/C/D
                for j in range(i + 1, len(sp)):
                    s_a = sp[j]
                    dx = s_a.x0 - s_q.x0
                    if dx < 18.0:
                        continue
                    if dx > 195.0:
                        break
                    ans_txt = s_a.text.strip().upper()
                    if ans_txt in ("A", "B", "C", "D"):
                        # Avoid grabbing table's Marks "1" if there's an answer already
                        if q_no not in extracted:
                            crop_x0 = max(w * 0.03, s_q.x0 - 28.0)
                            crop_x1 = min(w * 0.97, s_a.x1 + 95.0)
                            extracted[q_no] = {
                                "answer": ans_txt,
                                "page_idx": page_idx,
                                "crop": (crop_x0, max(h * 0.05, s_q.y0 - 7.0), crop_x1, min(h * 0.94, s_q.y1 + 7.0)),
                            }
                        break

    if len(extracted) >= 15:
        return dict(sorted(extracted.items()))
    return {}


def is_ms_front_matter_page(page_idx: int, rows: list[RowLine], page_h: float) -> dict[str, Any]:
    body_rows = [r for r in rows if page_h * 0.05 <= r.y0 <= page_h * 0.938]
    upper_text = " ".join(r.text.upper() for r in body_rows)

    has_table_header = False
    table_header_bottom = page_h * 0.055
    answer_header_x: Optional[float] = None

    for r in body_rows:
        lower_tokens = [s.text.strip().lower() for s in r.spans]
        joined = " ".join(lower_tokens)
        if "question" in joined and any(k in joined for k in ("answer", "marks", "guidance", "key")):
            has_table_header = True
            table_header_bottom = max(table_header_bottom, r.y1)
            for s in r.spans:
                st = s.text.strip().lower()
                if st in ("answer", "guidance", "marks") and s.x0 > 60.0:
                    if st == "answer":
                        answer_header_x = s.x0
                    elif answer_header_x is None:
                        answer_header_x = s.x0

    if page_idx == 0 and not has_table_header:
        if any(m in upper_text for m in MS_COVER_ONLY_MARKERS) or "MARK SCHEME" in upper_text:
            return {
                "skip": True,
                "reason": "ms_cover",
                "min_y": page_h,
                "table_header_bottom": table_header_bottom,
                "answer_header_x": answer_header_x,
            }

    if (
        "GENERIC MARKING PRINCIPLE" in upper_text
        or "MARK SCHEME ABBREVIATIONS" in upper_text
        or "ANNOTATIONS" in upper_text
    ) and not has_table_header:
        # Check if there's an explicit Q1(a) row on this page anyway
        has_q_sub = any(re.match(r"^1\s*\([a-z]\)", r.spans[0].text.strip(), re.I) for r in body_rows if r.spans)
        if not has_q_sub:
            return {
                "skip": True,
                "reason": "ms_notes_page",
                "min_y": page_h,
                "table_header_bottom": table_header_bottom,
                "answer_header_x": answer_header_x,
            }

    # Handle legacy pages that have "Mark Scheme Notes" on the top half and Q1 below
    notes_bottom = page_h * 0.055
    if "MARK SCHEME NOTES" in upper_text or "SPECIAL CASE" in upper_text:
        for r in body_rows:
            if any(
                k in r.text.upper()
                for k in ("MARK SCHEME NOTES", "ABBREVIATIONS", "TYPES OF MARK", "FOLLOW THROUGH")
            ):
                notes_bottom = max(notes_bottom, r.y1 + 4)

    return {
        "skip": False,
        "reason": "ms_table" if has_table_header else "ms_legacy",
        "min_y": max(page_h * 0.055, table_header_bottom + 2 if has_table_header else notes_bottom),
        "table_header_bottom": table_header_bottom,
        "has_table_header": has_table_header,
        "answer_header_x": answer_header_x,
    }


def extract_ms_theory_boundaries(doc: Any) -> tuple[list[QuestionBoundary], dict[int, dict[str, Any]]]:
    """
    Extracts top-level question start boundaries for both Legacy (2006–2016)
    and Modern (2017–2026) Cambridge Theory/Maths Mark Schemes.
    Multiple sub-parts under the same top-level question (e.g. 1(a), 1(b), 1(c))
    stay grouped under Question 1.
    """
    page_info: dict[int, dict[str, Any]] = {}
    raw_markers: list[QuestionBoundary] = []

    for page_idx in range(len(doc)):
        page = doc[page_idx]
        w = float(page.rect.width)
        h = float(page.rect.height)
        spans = extract_page_spans(page)
        rows = group_spans_into_rows(spans)
        cls = is_ms_front_matter_page(page_idx, rows, h)
        masks = compute_mask_rects_for_page(page, spans)

        # Fallback Question column limit: dynamic from "Answer" header if found
        default_q_max_x = w * (0.145 if w > h else 0.185)
        q_col_max_x = (cls["answer_header_x"] - 8.0) if cls["answer_header_x"] else default_q_max_x

        page_info[page_idx] = {
            "skip": cls["skip"],
            "reason": cls["reason"],
            "min_y": cls["min_y"],
            "max_y": h * 0.935,
            "width": w,
            "height": h,
            "masks": masks,
            "q_col_max_x": q_col_max_x,
        }
        if cls["skip"]:
            continue

        min_y = cls["min_y"]
        max_y = h * 0.935

        for row in rows:
            if row.y0 < min_y or row.y1 > max_y:
                continue

            # Gather tokens in the Question column only, stopping at big horizontal gaps
            q_spans: list[SpanItem] = []
            for sp in row.spans:
                if sp.x0 > q_col_max_x:
                    break
                if sp.x0 < w * 0.028:
                    continue
                if q_spans and (sp.x0 - q_spans[-1].x1) > 14.0:
                    break
                q_spans.append(sp)

            if not q_spans:
                continue

            label_text = "".join(
                (" " + s.text.strip() if idx > 0 and (s.x0 - q_spans[idx - 1].x1) > 2.5 else s.text.strip())
                for idx, s in enumerate(q_spans)
            ).strip()

            m = MS_Q_LABEL_RE.match(label_text)
            if not m:
                continue

            q_num = int(m.group(1))
            if not (1 <= q_num <= 25):
                continue

            # Extra check on bare numbers without sub-part parens when no table header was seen:
            # ensure there's reasonable separation or bold/column alignment so answer numbers don't leak in.
            is_bare = label_text.rstrip(".") == str(q_num)
            if is_bare and not cls.get("has_table_header"):
                first_sp = q_spans[0]
                if len(row.spans) > len(q_spans):
                    next_sp = row.spans[len(q_spans)]
                    if (next_sp.x0 - first_sp.x1) < 8.0 and not first_sp.is_bold:
                        continue

            raw_markers.append(
                QuestionBoundary(
                    question_no=q_num,
                    page_idx=page_idx,
                    y0=q_spans[0].y0,
                    x0=q_spans[0].x0,
                    label=label_text,
                )
            )

    # Collapse consecutive sub-parts with the same q_num (keep only the FIRST occurrence
    # of each top-level question when following monotonic ascending order)
    grouped: list[QuestionBoundary] = []
    current_q = 0
    for m in sorted(raw_markers, key=lambda c: (c.page_idx, round(c.y0, 1), c.x0)):
        if current_q == 0:
            if 1 <= m.question_no <= 2:
                grouped.append(m)
                current_q = m.question_no
        elif m.question_no == current_q:
            # Sub-part like 1(b), 1(c) -> still inside current_q
            continue
        elif current_q < m.question_no <= current_q + 2:
            grouped.append(m)
            current_q = m.question_no

    return grouped, page_info


def crop_ms_from_doc(
    doc: Any,
    paper_code: str,
    out_dir: Path,
    dpi: int,
    overwrite: bool,
    prune_mcq_images: bool = False,
    legacy_flat_dir: Optional[Path] = None,
    throttle_ratio: float = 0.0,
) -> tuple[dict[int, Path], dict[int, str], list[QuestionBoundary], str, int]:
    """
    Processes a Mark Scheme PDF (auto-detecting MCQ vs Theory).
    For MCQ mark schemes, ONLY text answer keys are extracted (no per-question
    PNG screenshots are rendered or saved).
    Returns: (saved_paths_by_q, mcq_answers_by_q, boundaries, mode, pruned_mcq_count)
    """
    mcq_map = detect_mcq_mark_scheme(doc)
    if mcq_map:
        answers: dict[int, str] = {q_no: info["answer"] for q_no, info in mcq_map.items()}
        pruned_count = 0
        if prune_mcq_images:
            dirs_to_prune = [out_dir]
            if legacy_flat_dir and legacy_flat_dir != out_dir:
                dirs_to_prune.append(legacy_flat_dir)
            for p_dir in dirs_to_prune:
                if not p_dir.exists():
                    continue
                for q_no in range(1, 46):
                    stale_png = p_dir / f"ms_{paper_code}_{q_no}.png"
                    if stale_png.exists():
                        try:
                            stale_png.unlink()
                            pruned_count += 1
                        except OSError:
                            pass
        return {}, answers, [], "mcq", pruned_count

    boundaries, page_info = extract_ms_theory_boundaries(doc)
    if not boundaries:
        return {}, {}, [], "theory_empty", 0

    last_valid_page = max((idx for idx, info in page_info.items() if not info["skip"]), default=len(doc) - 1)
    saved = {}
    page_img_cache: dict[int, Any] = {}

    try:
        for idx, b in enumerate(boundaries):
            crop_t0 = time.monotonic()
            out_path = out_dir / f"ms_{paper_code}_{b.question_no}.png"
            if out_path.exists() and not overwrite:
                saved[b.question_no] = out_path
                continue

            if idx + 1 < len(boundaries):
                nxt = boundaries[idx + 1]
                end_page = nxt.page_idx
                end_y = nxt.y0 - 5.0
            else:
                end_page = last_valid_page
                end_y = page_info[end_page]["max_y"]

            slices: list[Any] = []
            for p in range(b.page_idx, end_page + 1):
                info = page_info[p]
                if info["skip"]:
                    continue
                w = info["width"]
                clip_x0 = w * 0.028
                clip_x1 = w * 0.972
                y_start = max(info["min_y"], b.y0 - 6.0) if p == b.page_idx else info["min_y"]
                y_stop = min(info["max_y"], end_y) if p == end_page else info["max_y"]
                if y_stop - y_start < 12.0:
                    continue
                if p not in page_img_cache:
                    page_img_cache[p] = render_masked_page_image(doc[p], dpi, info["masks"])
                im = slice_masked_page_image(page_img_cache[p], (clip_x0, y_start, clip_x1, y_stop), dpi)
                if im is not None:
                    slices.append(im)

            final_img = stitch_vertical_images(slices)
            if final_img is not None:
                out_path.parent.mkdir(parents=True, exist_ok=True)
                final_img.save(out_path, format="PNG", compress_level=2)
                saved[b.question_no] = out_path

            if throttle_ratio > 0:
                crop_elapsed = time.monotonic() - crop_t0
                micro_sleep = min(0.12, crop_elapsed * throttle_ratio)
                if micro_sleep >= 0.004:
                    time.sleep(micro_sleep)
    finally:
        page_img_cache.clear()

    return saved, {}, boundaries, "theory", 0


# ---------------------------------------------------------------------------
# Worker & Orchestration
# ---------------------------------------------------------------------------


def _init_worker(nice_level: int, show_mupdf_errors: bool = False) -> None:
    if nice_level > 0 and hasattr(os, "nice"):
        try:
            os.nice(nice_level)
        except OSError:
            pass
    ensure_imaging_deps(show_mupdf_errors=show_mupdf_errors)


def resolve_mirrored_output_dir(
    pdf_path: Optional[Path],
    input_dir: Path,
    base_bucket_dir: Path,
    pair: PaperPair,
    strip_leaf_names: tuple[str, ...],
) -> Path:
    """
    Mirrors the input directory structure (e.g. 9700_Biology/2006/Summer) inside
    questions/ and mark_schemes/ instead of dumping tens of thousands of PNGs flat.
    Strips redundant leaf names ('Question Papers' / 'Mark Schemes') when present.
    """
    if pdf_path is not None:
        try:
            rel_parent = pdf_path.parent.relative_to(input_dir)
            parts = list(rel_parent.parts)
            if parts and parts[-1].strip().lower() in strip_leaf_names:
                parts = parts[:-1]
            if parts:
                return base_bucket_dir.joinpath(*parts)
        except ValueError:
            pass
    return base_bucket_dir / pair.subject_code / str(pair.year) / pair.session


def process_single_pair(
    pair: PaperPair,
    input_dir: Path,
    out_resources: Path,
    dpi: int,
    overwrite: bool,
    prune_mcq_images: bool = False,
    throttle_ratio: float = 0.0,
) -> dict[str, Any]:
    ensure_imaging_deps()
    t0 = time.monotonic()
    q_root = out_resources / "questions"
    ms_root = out_resources / "mark_schemes"
    q_dir = resolve_mirrored_output_dir(
        pair.qp_path or pair.ms_path,
        input_dir,
        q_root,
        pair,
        ("question papers", "question_papers", "mark schemes", "mark_schemes"),
    )
    ms_dir = resolve_mirrored_output_dir(
        pair.ms_path or pair.qp_path,
        input_dir,
        ms_root,
        pair,
        ("mark schemes", "mark_schemes", "question papers", "question_papers"),
    )

    qp_saved: dict[int, Path] = {}
    ms_saved: dict[int, Path] = {}
    mcq_answers: dict[int, str] = {}
    ms_mode = "none"
    pruned_mcq_count = 0
    errors: list[str] = []
    mupdf_warning_count = 0

    if pair.qp_path and pair.qp_path.exists():
        invalid_reason = _validate_pdf_file(pair.qp_path)
        if invalid_reason:
            errors.append(f"QP skipped ({pair.qp_path.name}): {invalid_reason}")
        else:
            _drain_mupdf_warnings()
            try:
                with fitz.open(pair.qp_path) as doc:
                    if len(doc) == 0:
                        errors.append(f"QP error ({pair.qp_path.name}): PDF has 0 pages")
                    else:
                        bounds, p_info = extract_qp_candidates(doc)
                        qp_saved = crop_questions_from_qp(
                            doc,
                            bounds,
                            p_info,
                            pair.paper_code,
                            q_dir,
                            dpi,
                            overwrite,
                            throttle_ratio=throttle_ratio,
                        )
            except Exception as exc:
                errors.append(f"QP error ({pair.qp_path.name}): {exc}")
            finally:
                if _drain_mupdf_warnings():
                    mupdf_warning_count += 1

    if pair.ms_path and pair.ms_path.exists():
        invalid_reason = _validate_pdf_file(pair.ms_path)
        if invalid_reason:
            errors.append(f"MS skipped ({pair.ms_path.name}): {invalid_reason}")
        else:
            _drain_mupdf_warnings()
            try:
                with fitz.open(pair.ms_path) as doc:
                    if len(doc) == 0:
                        errors.append(f"MS error ({pair.ms_path.name}): PDF has 0 pages")
                    else:
                        ms_saved, mcq_answers, _, ms_mode, pruned_mcq_count = crop_ms_from_doc(
                            doc,
                            pair.paper_code,
                            ms_dir,
                            dpi,
                            overwrite,
                            prune_mcq_images=prune_mcq_images,
                            legacy_flat_dir=ms_root,
                            throttle_ratio=throttle_ratio,
                        )
            except Exception as exc:
                errors.append(f"MS error ({pair.ms_path.name}): {exc}")
            finally:
                if _drain_mupdf_warnings():
                    mupdf_warning_count += 1

    all_qs = sorted(set(qp_saved.keys()) | set(ms_saved.keys()) | set(mcq_answers.keys()))
    records: list[dict[str, Any]] = []
    for q_no in all_qs:
        qid = f"{pair.paper_code}_{q_no}"
        rec: dict[str, Any] = {
            "id": qid,
            "subject_code": pair.subject_code,
            "paper": pair.paper,
            "paper_no": pair.paper,
            "paper_code": pair.paper_code,
            "year": pair.year,
            "session": pair.session,
            "question_no": q_no,
            "topic": "Unclassified",
            "tag_source": "parser",
        }
        if pair.variant is not None:
            rec["variant"] = pair.variant
        if q_no in qp_saved:
            rel_q = qp_saved[q_no].relative_to(out_resources).as_posix()
            rec["q_image_path"] = f"resources/Alevel/{rel_q}"
        if q_no in ms_saved and ms_mode != "mcq":
            rel_ms = ms_saved[q_no].relative_to(out_resources).as_posix()
            rec["ms_image_path"] = f"resources/Alevel/{rel_ms}"
        if q_no in mcq_answers:
            rec["answer"] = mcq_answers[q_no]
            rec["answer_status"] = "verified"
        records.append(rec)

    qp_set = set(qp_saved.keys())
    ms_set = set(ms_saved.keys()) | set(mcq_answers.keys())
    mismatch = None
    if pair.qp_path and pair.ms_path and qp_set != ms_set:
        mismatch = {
            "paper_code": pair.paper_code,
            "qp_only": sorted(qp_set - ms_set),
            "ms_only": sorted(ms_set - qp_set),
            "ms_mode": ms_mode,
        }

    # Thermal duty-cycle breather between papers so CPU package temps stay cool
    if throttle_ratio > 0:
        elapsed = time.monotonic() - t0
        sleep_sec = min(2.5, elapsed * throttle_ratio)
        if sleep_sec >= 0.01:
            time.sleep(sleep_sec)

    mcq_paper_answers = (
        {str(q_no): ans for q_no, ans in sorted(mcq_answers.items())}
        if mcq_answers
        else {}
    )

    return {
        "paper_code": pair.paper_code,
        "qp_count": len(qp_saved),
        "ms_count": len(ms_saved),
        "mcq_count": len(mcq_answers),
        "pruned_mcq_count": pruned_mcq_count,
        "ms_mode": ms_mode,
        "mcq_paper_answers": mcq_paper_answers,
        "records": records,
        "mismatch": mismatch,
        "errors": errors,
        "mupdf_warning_count": mupdf_warning_count,
    }


def merge_questions_json(out_json: Path, new_records: list[dict[str, Any]]) -> dict[str, int]:
    existing: list[dict[str, Any]] = []
    if out_json.exists():
        try:
            loaded = json.loads(out_json.read_text(encoding="utf-8"))
            if isinstance(loaded, list):
                existing = loaded
            elif isinstance(loaded, dict) and isinstance(loaded.get("questions"), list):
                existing = loaded["questions"]
        except Exception:
            existing = []

    by_id: dict[str, dict[str, Any]] = {}
    order: list[str] = []
    for item in existing:
        if not isinstance(item, dict) or not item.get("id"):
            continue
        qid = str(item["id"])
        by_id[qid] = item
        order.append(qid)

    added = 0
    updated = 0
    for rec in new_records:
        qid = str(rec["id"])
        if qid in by_id:
            cur = by_id[qid]
            # Preserve existing classification / topic / tag_source (e.g. Gemini)
            existing_topic = str(cur.get("topic") or "").strip()
            existing_source = str(cur.get("tag_source") or "").strip()
            preserved_topic = (
                existing_topic
                if existing_topic and existing_topic.lower() != "unclassified"
                else rec.get("topic", "Unclassified")
            )
            preserved_source = (
                existing_source
                if existing_source and existing_source != "parser"
                else rec.get("tag_source", "parser")
            )

            merged = {**cur, **rec}
            # MCQ items no longer use per-question MS PNGs
            if rec.get("answer") and "ms_image_path" not in rec:
                merged.pop("ms_image_path", None)
            merged["topic"] = preserved_topic
            merged["tag_source"] = preserved_source
            by_id[qid] = merged
            updated += 1
        else:
            by_id[qid] = rec
            order.append(qid)
            added += 1

    final_list = [by_id[qid] for qid in order]
    out_json.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".questions_", suffix=".json", dir=str(out_json.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(final_list, fh, indent=2, ensure_ascii=False)
        os.replace(tmp_name, out_json)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise

    return {"total": len(final_list), "added": added, "updated": updated}


def merge_mcq_answers_json(
    out_mcq_json: Path,
    new_mcq_papers: dict[str, dict[str, str]],
) -> dict[str, int]:
    """
    Merges MCQ paper answer keys into a consolidated JSON file:
    {
      "version": 1,
      "updatedAt": "...",
      "paperCount": N,
      "answerCount": M,
      "papers": {
        "9701_s24_11": { "1": "C", "2": "C", ... }
      }
    }
    """
    papers: dict[str, dict[str, str]] = {}
    if out_mcq_json.exists():
        try:
            loaded = json.loads(out_mcq_json.read_text(encoding="utf-8"))
            raw_papers = (
                loaded.get("papers")
                if isinstance(loaded, dict) and isinstance(loaded.get("papers"), dict)
                else loaded
                if isinstance(loaded, dict)
                else {}
            )
            for p_code, p_map in raw_papers.items():
                if not isinstance(p_code, str) or not isinstance(p_map, dict):
                    continue
                clean_map: dict[str, str] = {}
                for k, v in p_map.items():
                    ans = str(v).strip().upper()
                    if str(k).isdigit() and ans in ("A", "B", "C", "D"):
                        clean_map[str(int(str(k)))] = ans
                if clean_map:
                    papers[p_code] = clean_map
        except Exception:
            papers = {}

    added_papers = 0
    updated_papers = 0
    for paper_code, ans_map in sorted(new_mcq_papers.items()):
        if not ans_map:
            continue
        clean_new = {
            str(int(k)): str(v).strip().upper()
            for k, v in ans_map.items()
            if str(k).isdigit() and str(v).strip().upper() in ("A", "B", "C", "D")
        }
        if not clean_new:
            continue
        if paper_code in papers:
            merged_p = {**papers[paper_code], **clean_new}
            papers[paper_code] = dict(sorted(merged_p.items(), key=lambda kv: int(kv[0])))
            updated_papers += 1
        else:
            papers[paper_code] = dict(sorted(clean_new.items(), key=lambda kv: int(kv[0])))
            added_papers += 1

    ordered_papers = {
        p_code: dict(sorted(p_map.items(), key=lambda kv: int(kv[0])))
        for p_code, p_map in sorted(papers.items())
    }
    total_answers = sum(len(v) for v in ordered_papers.values())

    payload = {
        "version": 1,
        "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "paperCount": len(ordered_papers),
        "answerCount": total_answers,
        "papers": ordered_papers,
    }

    out_mcq_json.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".mcq_answers_", suffix=".json", dir=str(out_mcq_json.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, indent=2, ensure_ascii=False)
        os.replace(tmp_name, out_mcq_json)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise

    return {
        "papers": len(ordered_papers),
        "answers": total_answers,
        "papers_added": added_papers,
        "papers_updated": updated_papers,
    }


def inspect_pdf(pdf_path: Path, show_mupdf_errors: bool = False) -> None:
    ensure_imaging_deps(show_mupdf_errors=show_mupdf_errors)
    invalid_reason = _validate_pdf_file(pdf_path)
    if invalid_reason:
        print(f"Cannot inspect {pdf_path}: {invalid_reason}", file=sys.stderr)
        sys.exit(1)
    meta = parse_pdf_filename(pdf_path)
    print(f"Inspecting: {pdf_path}")
    print(f"Parsed filename metadata: {meta}")
    with fitz.open(pdf_path) as doc:
        print(f"Pages: {len(doc)}")
        if meta and meta["doc_type"] == "ms":
            mcq = detect_mcq_mark_scheme(doc)
            if mcq:
                print(f"Detected MCQ Mark Scheme ({len(mcq)} answers; JSON-only, no PNG screenshots):")
                print(" ", {k: v["answer"] for k, v in mcq.items()})
                return
            bounds, p_info = extract_ms_theory_boundaries(doc)
            print("Detected Theory Mark Scheme pages:")
            for p_idx, info in sorted(p_info.items()):
                print(
                    f"  Page {p_idx + 1}: skip={info['skip']} ({info['reason']}) "
                    f"min_y={info['min_y']:.1f} q_col_max_x={info['q_col_max_x']:.1f}"
                )
            print(f"Detected MS Question Boundaries ({len(bounds)}):")
            for b in bounds:
                print(
                    f"  Q{b.question_no:>2} | Page {b.page_idx + 1} | y={b.y0:.1f} x={b.x0:.1f} | label={b.label!r}"
                )
        else:
            bounds, p_info = extract_qp_candidates(doc)
            print("Detected Question Paper pages:")
            for p_idx, info in sorted(p_info.items()):
                print(
                    f"  Page {p_idx + 1}: skip={info['skip']} ({info['reason']}) min_y={info['min_y']:.1f}"
                )
            print(f"Detected QP Question Boundaries ({len(bounds)}):")
            for b in bounds:
                print(
                    f"  Q{b.question_no:>2} | Page {b.page_idx + 1} | y={b.y0:.1f} x={b.x0:.1f} | label={b.label!r}"
                )


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Parse Cambridge A-Level QP and MS PDFs into question/MS PNGs and data/questions.json."
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=Path("/run/media/zaydbhai/movies/coding/github/ppdown/downloaded_papers"),
        help="Root folder containing downloaded past paper PDFs.",
    )
    parser.add_argument(
        "--out-resources",
        type=Path,
        default=Path("resources/Alevel"),
        help="Output base directory for questions/ and mark_schemes/ PNGs.",
    )
    parser.add_argument(
        "--out-json",
        type=Path,
        default=Path("data/questions.json"),
        help="Target questions.json path (merged non-destructively).",
    )
    parser.add_argument(
        "--out-mcq-json",
        type=Path,
        default=Path("data/mcq_answers.json"),
        help="Consolidated MCQ answer key JSON output path (merged non-destructively).",
    )
    parser.add_argument(
        "--report",
        type=Path,
        default=Path("data/parse-report.json"),
        help="Diagnostic report JSON output path.",
    )
    parser.add_argument(
        "--subjects",
        type=str,
        default="",
        help="Optional comma-separated subject codes (e.g. 9709,9702,9701,9618).",
    )
    parser.add_argument("--dpi", type=int, default=150, help="Rendering DPI (default: 150).")
    parser.add_argument(
        "--workers",
        type=int,
        default=1,
        help="Parallel worker processes (default: 1 to keep CPU temperatures low; raise to 2-3 if desired).",
    )
    parser.add_argument(
        "--throttle",
        type=float,
        default=0.5,
        help="Thermal cooldown ratio (default: 0.50; adds per-crop & per-paper breathers; 0 disables).",
    )
    parser.add_argument(
        "--nice",
        type=int,
        default=15,
        help="OS scheduling niceness for workers on Unix (default: 15).",
    )
    parser.add_argument("--limit", type=int, default=0, help="Process at most N paper pairs (0 = all).")
    parser.add_argument("--overwrite", action="store_true", help="Re-render existing PNGs.")
    parser.add_argument(
        "--prune-mcq-images",
        action="store_true",
        help="Delete any previously generated ms_<paper_code>_<q>.png screenshots for MCQ papers.",
    )
    parser.add_argument("--dry-run", action="store_true", help="Scan & report PDF pairs without rendering.")
    parser.add_argument("--inspect", type=Path, default=None, help="Inspect boundaries of one PDF and exit.")
    parser.add_argument(
        "--show-mupdf-errors",
        action="store_true",
        help="Show non-fatal MuPDF C-library syntax warnings on stderr (silenced by default).",
    )
    args = parser.parse_args()

    if args.inspect is not None:
        if not args.inspect.exists():
            print(f"File not found: {args.inspect}", file=sys.stderr)
            sys.exit(1)
        inspect_pdf(args.inspect, show_mupdf_errors=args.show_mupdf_errors)
        return

    if not args.input.exists():
        print(f"Input directory does not exist: {args.input}", file=sys.stderr)
        sys.exit(1)

    subjects_filter = (
        {s.strip() for s in args.subjects.split(",") if s.strip()} if args.subjects.strip() else None
    )
    pairs_map = discover_paper_pairs(args.input, subjects_filter)
    pairs = list(pairs_map.values())
    if args.limit > 0:
        pairs = pairs[: args.limit]

    both_count = sum(1 for p in pairs if p.qp_path and p.ms_path)
    qp_only_count = sum(1 for p in pairs if p.qp_path and not p.ms_path)
    ms_only_count = sum(1 for p in pairs if p.ms_path and not p.qp_path)

    print(
        f"Discovered {len(pairs)} paper codes in {args.input} "
        f"(paired={both_count}, qp_only={qp_only_count}, ms_only={ms_only_count})"
    )

    if args.dry_run:
        by_subj = Counter(p.subject_code for p in pairs)
        for subj, cnt in sorted(by_subj.items()):
            print(f"  {subj}: {cnt} paper codes")
        return

    ensure_imaging_deps(show_mupdf_errors=args.show_mupdf_errors)
    if not pairs:
        print("Nothing to parse.")
        return

    all_records: list[dict[str, Any]] = []
    mcq_papers: dict[str, dict[str, str]] = {}
    mismatches: list[dict[str, Any]] = []
    all_errors: list[str] = []
    total_qp = 0
    total_ms = 0
    total_mcq = 0
    total_pruned_mcq = 0
    total_mupdf_warn_pdfs = 0

    workers = max(1, min(args.workers, len(pairs)))
    throttle_ratio = max(0.0, float(args.throttle))
    nice_level = max(0, int(args.nice))
    print(
        f"Parsing with {workers} worker(s) at {args.dpi} DPI "
        f"(nice={nice_level}, throttle={throttle_ratio:.2f}; MCQ -> {args.out_mcq_json})..."
    )

    def _consume_result(res: dict[str, Any]) -> None:
        nonlocal total_qp, total_ms, total_mcq, total_pruned_mcq, total_mupdf_warn_pdfs
        total_qp += res["qp_count"]
        total_ms += res["ms_count"]
        total_mcq += res["mcq_count"]
        total_pruned_mcq += res.get("pruned_mcq_count", 0)
        total_mupdf_warn_pdfs += res.get("mupdf_warning_count", 0)
        all_records.extend(res["records"])
        if res.get("mcq_paper_answers"):
            mcq_papers[res["paper_code"]] = res["mcq_paper_answers"]
        if res["mismatch"]:
            mismatches.append(res["mismatch"])
        all_errors.extend(res["errors"])

    done_cnt = 0
    if workers == 1:
        _init_worker(nice_level, args.show_mupdf_errors)
        for pair in pairs:
            done_cnt += 1
            _consume_result(
                process_single_pair(
                    pair,
                    args.input,
                    args.out_resources,
                    args.dpi,
                    args.overwrite,
                    prune_mcq_images=args.prune_mcq_images,
                    throttle_ratio=throttle_ratio,
                )
            )
            if done_cnt % 20 == 0:
                gc.collect()
                if throttle_ratio > 0:
                    time.sleep(min(2.0, 0.8 * throttle_ratio))
            if done_cnt % 25 == 0 or done_cnt == len(pairs):
                print(
                    f"  [{done_cnt}/{len(pairs)}] Qs={total_qp} TheoryMS={total_ms} MCQ_keys={total_mcq}",
                    flush=True,
                )
    else:
        max_in_flight = max(workers * 3, 6)
        pair_iter = iter(pairs)
        in_flight = set()
        with ProcessPoolExecutor(
            max_workers=workers,
            initializer=_init_worker,
            initargs=(nice_level, args.show_mupdf_errors),
        ) as pool:
            for _ in range(max_in_flight):
                nxt_pair = next(pair_iter, None)
                if nxt_pair is None:
                    break
                in_flight.add(
                    pool.submit(
                        process_single_pair,
                        nxt_pair,
                        args.input,
                        args.out_resources,
                        args.dpi,
                        args.overwrite,
                        args.prune_mcq_images,
                        throttle_ratio,
                    )
                )

            while in_flight:
                done_set, in_flight = wait(in_flight, return_when=FIRST_COMPLETED)
                for fut in done_set:
                    done_cnt += 1
                    _consume_result(fut.result())
                    if done_cnt % 25 == 0 or done_cnt == len(pairs):
                        print(
                            f"  [{done_cnt}/{len(pairs)}] Qs={total_qp} TheoryMS={total_ms} MCQ_keys={total_mcq}",
                            flush=True,
                        )
                    nxt_pair = next(pair_iter, None)
                    if nxt_pair is not None:
                        in_flight.add(
                            pool.submit(
                                process_single_pair,
                                nxt_pair,
                                args.input,
                                args.out_resources,
                                args.dpi,
                                args.overwrite,
                                args.prune_mcq_images,
                                throttle_ratio,
                            )
                        )

    merge_stats = merge_questions_json(args.out_json, all_records)
    mcq_merge_stats = merge_mcq_answers_json(args.out_mcq_json, mcq_papers)
    report = {
        "input_dir": str(args.input),
        "paper_codes_total": len(pairs),
        "paired": both_count,
        "qp_only": qp_only_count,
        "ms_only": ms_only_count,
        "qp_images": total_qp,
        "ms_images": total_ms,
        "mcq_keys": total_mcq,
        "pruned_mcq_images": total_pruned_mcq,
        "json_merge": merge_stats,
        "mcq_json_merge": mcq_merge_stats,
        "mismatches_count": len(mismatches),
        "mismatches": mismatches[:200],
        "errors_count": len(all_errors),
        "errors": all_errors[:100],
        "mupdf_warning_pdfs": total_mupdf_warn_pdfs,
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(
        f"\nDone! Questions={total_qp}, TheoryMarkSchemes={total_ms}, MCQ Keys={total_mcq}\n"
        f"Merged {args.out_json}: total={merge_stats['total']} (added={merge_stats['added']}, updated={merge_stats['updated']})\n"
        f"Merged {args.out_mcq_json}: papers={mcq_merge_stats['papers']}, answers={mcq_merge_stats['answers']} "
        f"(added={mcq_merge_stats['papers_added']}, updated={mcq_merge_stats['papers_updated']})\n"
        f"Mismatches={len(mismatches)}, Errors={len(all_errors)}, NonFatalMuPdfWarnPDFs={total_mupdf_warn_pdfs} (see {args.report})"
    )


if __name__ == "__main__":
    main()
