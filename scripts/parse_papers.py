#!/usr/bin/env python3
"""
Cambridge A-Level Past Paper Question & Mark Scheme Parser (Standalone)
======================================================================
Strictly separated from any AI topic categorizer. Recursively scans Cambridge
A-Level QP/MS PDFs (supporting both pre-2010 1-digit and modern 2-digit
variants), detects question boundaries using the layout/clustering/region logic
from zaydbhai/data-parser with dedicated fixes for Maths (9709/9231), pre-2010
legacy mark schemes, and MCQ Question 9->10 transitions:

  - <out-resources>/questions/<rel_paper_dir>/q_<paper_code>_<q>.png
  - <out-resources>/mark_schemes/<rel_paper_dir>/ms_<paper_code>_<q>.png (theory only)
  - Consolidated MCQ answer keys in data/mcq_answers.json (never generates MS PNGs for MCQ)
  - Non-destructive merge into data/questions.json (preserves existing topic tags)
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
_SHOW_MUPDF_ERRORS = False

# ---------------------------------------------------------------------------
# Cambridge Layout Constants & Heuristics (aligned with zaydbhai/data-parser)
# ---------------------------------------------------------------------------

TOP_MARGIN_PT: float = 60.0
BOTTOM_MARGIN_PT: float = 60.0
CROP_LEFT_PT: float = 30.0
CROP_RIGHT_MARGIN_PT: float = 25.0  # Excludes right-edge "DO NOT WRITE IN THIS MARGIN"

QP_NUMBER_MAX_X_RATIO: float = 0.14
QP_X_TOLERANCE_PT: float = 8.0

FRONT_MATTER_MIN_HITS: int = 2
FRONT_MATTER_PATTERNS: tuple[str, ...] = (
    r"read these instructions first",
    r"candidate\s+name",
    r"centre\s+number",
    r"candidate\s+number",
    r"^\s*instructions\s*$",
    r"^\s*information\s*$",
    r"answer all questions",
    r"do not use staples",
    r"dark blue or black pen",
    r"do not write in any barcodes",
    r"the total mark for this paper",
)

MS_NUMBER_MAX_X_RATIO: float = 0.30
MS_X_WINDOW_PT: tuple[float, float] = (-36.0, 42.0)

MCQ_MIN_ROWS: int = 10

CROP_PAD_PT: float = 6.0
MIN_REGION_HEIGHT_PT: float = 12.0
TRIM_PAD_PX: int = 16
WHITE_THRESHOLD: int = 245

QUESTION_TOTAL_PATTERN: str = r"^\[total:\s*\d+\]$"
TOTAL_PAD_PT: float = 6.0

END_OF_CONTENT_PATTERNS: tuple[str, ...] = (
    r"\bblank page\b",
    r"permission to reproduce",
    r"cambridge (?:assessment )?international education is part of",
    r"^\s*the periodic table of elements\s*$",
    r"^\s*data sheet\s*$",
    r"^\s*additional page\s*$",
    r"if you use the following lined page",
    r"^\s*mathematical formulae\s*$",
    r"^\s*list of formulae\s*$",
)

# Subjects removed to preserve server storage (override via --subjects if needed)
EXCLUDED_SUBJECTS: set[str] = {"9990", "9093"}

# Default 10-year window for topical cropping (raw PDFs remain untouched on disk)
DEFAULT_MIN_YEAR: int = 2016

# Lab practical papers skipped from topical cropping (keeps Maths P3/P5 & CS P3)
PRACTICAL_PAPERS: dict[str, frozenset[str]] = {
    "9700": frozenset({"3", "5"}),
    "9701": frozenset({"3", "5"}),
    "9702": frozenset({"3", "5"}),
}

SUPPORTED_IMAGE_FORMATS: tuple[str, ...] = ("webp", "png-gray", "png")
DEFAULT_IMAGE_FORMAT: str = "webp"
DEFAULT_WEBP_QUALITY: int = 82

SESSION_NAMES: dict[str, str] = {
    "s": "Summer",
    "w": "Winter",
    "m": "Spring",
    "y": "Specimen",
}

PDF_NAME_RE = re.compile(
    r"^(\d{4})_([smwy]\d{2})_(qp|ms)_(\d{1,2})(?:[_-].*)?$",
    re.IGNORECASE,
)

_QP_NUMBER_RE = re.compile(r"^(\d{1,2})\.?$")
_MS_NUMBER_RE = re.compile(
    r"^(?:(?:question(?:\s+no\.?)?|qu\.?|q\.?)\s*)?(\d{1,2})(?:[a-z](?:\([a-z0-9ivx]+\))*|(?:\s*\([a-z0-9ivx]+\))+|\s+(?:i|ii|iii|iv|v|vi)\b|\.?)$",
    re.IGNORECASE,
)
_MS_INLINE_RE = re.compile(
    r"^(?P<qprefix>(?:question(?:\s+no\.?)?|qu\.?|q\.?)\s*)?(?P<num>\d{1,2})(?P<subpart>[a-z](?:\([a-z0-9ivx]+\))*|(?:\s*\([a-z0-9ivx]+\))+|\.?)(?P<sep>[\s\u00a0]+)(?P<rest>\S.*)$",
    re.IGNORECASE,
)
_MS_Q_HEADER_RE = re.compile(r"^(?:question(?:\s+no\.?)?|qu\.?|q\.?)$", re.IGNORECASE)
_MS_COL_HEADER_RE = re.compile(r"^(?:answers?|marks?|guidance|indicative|partial|notes?|comments?|scheme|solutions?)\b", re.IGNORECASE)
_MCQ_ROW_RE = re.compile(r"^(\d{1,2})\s+([A-E])\s+(\d{1,2})$", re.IGNORECASE)
_MCQ_LEGACY_PAIR_RE = re.compile(r"^(\d{1,2})\s+([A-E])(?:\s+(\d{1,2}))?$", re.IGNORECASE)

_FRONT_RES = [re.compile(p, re.IGNORECASE | re.MULTILINE) for p in FRONT_MATTER_PATTERNS]
_END_RES = [re.compile(p, re.IGNORECASE | re.MULTILINE) for p in END_OF_CONTENT_PATTERNS]
_TOTAL_RE = re.compile(QUESTION_TOTAL_PATTERN, re.IGNORECASE)
_NEXT_PAGE_NOTE_RE = re.compile(
    r"^question\s+\d{1,2}\s+(?:starts|continues)\s+on\s+the\s+next\s+page",
    re.IGNORECASE,
)

_LUT_CACHE: dict[int, list[int]] = {}


# ---------------------------------------------------------------------------
# MuPDF Logging Control & Pre-Validation
# ---------------------------------------------------------------------------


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
    global fitz, Image, _SHOW_MUPDF_ERRORS
    if show_mupdf_errors is not None:
        _SHOW_MUPDF_ERRORS = bool(show_mupdf_errors)
    if fitz is not None and Image is not None:
        configure_mupdf_logging(_SHOW_MUPDF_ERRORS)
        return
    try:
        try:
            import pymupdf as _fitz  # PyMuPDF (>=1.24)
        except ImportError:
            import fitz as _fitz  # PyMuPDF fallback
        from PIL import Image as _Image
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
    configure_mupdf_logging(_SHOW_MUPDF_ERRORS)


# ---------------------------------------------------------------------------
# Data Structures
# ---------------------------------------------------------------------------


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


@dataclass(frozen=True)
class _Span:
    x0: float
    y0: float
    x1: float
    y1: float
    text: str
    bold: bool
    is_horizontal: bool = True


@dataclass
class _PageInfo:
    width: float
    height: float
    spans: list[_Span]
    lines: list[tuple[float, float, float, str]]  # (y0, y1, x0, text)
    image_boxes: list[tuple[float, float, float, float]] = field(default_factory=list)

    @property
    def text(self) -> str:
        return "\n".join(line[3] for line in self.lines)


@dataclass(frozen=True)
class _Candidate:
    number: int
    page: int
    y: float
    x0: float
    bold: bool = False
    label: str = ""


@dataclass(frozen=True)
class Marker:
    question_no: int
    page: int
    y: float
    x0: float = 0.0
    label: str = ""


@dataclass(frozen=True)
class Region:
    page: int
    y0: float
    y1: float


# ---------------------------------------------------------------------------
# Discovery & Filename Parsing
# ---------------------------------------------------------------------------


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


def discover_paper_pairs(
    input_dir: Path,
    subjects_filter: Optional[set[str]] = None,
    min_year: int = DEFAULT_MIN_YEAR,
    skip_practicals: bool = True,
    skip_stats: Optional[dict[str, int]] = None,
) -> dict[str, PaperPair]:
    pairs: dict[str, PaperPair] = {}
    stats = skip_stats if skip_stats is not None else {}
    stats.setdefault("skipped_excluded", 0)
    stats.setdefault("skipped_old_year", 0)
    stats.setdefault("skipped_practicals", 0)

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
                stats["skipped_excluded"] += 1
                continue
            if subjects_filter and meta["subject_code"] not in subjects_filter:
                continue
            if min_year > 0 and int(meta["year"]) < min_year:
                stats["skipped_old_year"] += 1
                continue
            if skip_practicals and meta["paper"] in PRACTICAL_PAPERS.get(meta["subject_code"], ()):
                stats["skipped_practicals"] += 1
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


# ---------------------------------------------------------------------------
# PDF Page Extraction (from zaydbhai/data-parser: TEXT_MEDIABOX_CLIP, 1 pass)
# ---------------------------------------------------------------------------


def _is_span_bold(span_dict: dict[str, Any]) -> bool:
    if bool(span_dict.get("flags", 0) & 16):
        return True
    font_lower = str(span_dict.get("font", "")).lower()
    return any(tok in font_lower for tok in ("bold", "black", "heavy", "demi", "-bd", "cmbx"))


def build_page_info(page: Any) -> _PageInfo:
    """Single-pass extraction without image decoding (fast + quiet MuPDF)."""
    text_flags = getattr(fitz, "TEXT_MEDIABOX_CLIP", 0)
    try:
        data = page.get_text("dict", flags=text_flags)
    except TypeError:
        data = page.get_text("dict")

    spans: list[_Span] = []
    lines: list[tuple[float, float, float, str]] = []
    image_boxes: list[tuple[float, float, float, float]] = []

    for block in data.get("blocks", []):
        btype = block.get("type", 0)
        if btype == 1:
            bbox = block.get("bbox", (0, 0, 0, 0))
            if len(bbox) == 4:
                bx0, by0, bx1, by1 = (float(v) for v in bbox)
                if bx1 - bx0 >= 4.0 and by1 - by0 >= 4.0:
                    image_boxes.append((bx0, by0, bx1, by1))
            continue
        if btype != 0:
            continue
        for line in block.get("lines", []):
            direction = line.get("dir", (1.0, 0.0))
            is_horiz = abs(direction[0] - 1.0) < 0.15 and abs(direction[1]) < 0.15
            text = ""
            prev_x1: Optional[float] = None
            for sp in line.get("spans", []):
                raw = str(sp.get("text", ""))
                if not raw.strip():
                    continue
                x0, y0, x1, y1 = (float(v) for v in sp.get("bbox", (0, 0, 0, 0)))
                spans.append(
                    _Span(
                        x0=x0,
                        y0=y0,
                        x1=x1,
                        y1=y1,
                        text=raw,
                        bold=_is_span_bold(sp),
                        is_horizontal=is_horiz,
                    )
                )
                if prev_x1 is not None and x0 - prev_x1 > 1.0:
                    text += " "
                text += raw.strip()
                prev_x1 = x1
            if text:
                lx0, ly0, _, ly1 = (float(v) for v in line.get("bbox", (0, 0, 0, 0)))
                lines.append((ly0, ly1, lx0, text))

    lines.sort(key=lambda t: (round(t[0]), t[2]))
    return _PageInfo(
        width=float(page.rect.width),
        height=float(page.rect.height),
        spans=spans,
        lines=lines,
        image_boxes=image_boxes,
    )


def _coalesce_margin_digits(spans: list[_Span], max_x1: float) -> list[_Span]:
    """
    Rejoins split question digits in the left margin (e.g. '1' + '0' -> '10',
    or '10' + '.' -> '10.') on the same baseline so Q10..Q40 are never missed
    after Question 9 in MCQ or Maths papers.
    """
    horiz = [s for s in spans if s.is_horizontal]
    if len(horiz) < 2:
        return horiz
    horiz.sort(key=lambda s: (round(s.y0, 1), s.x0))
    merged: list[_Span] = [horiz[0]]
    for sp in horiz[1:]:
        prev = merged[-1]
        prev_t = prev.text.strip()
        cur_t = sp.text.strip()
        if (
            abs(sp.y0 - prev.y0) <= 2.8
            and prev.x1 <= max_x1
            and sp.x1 <= max_x1
            and -1.0 <= (sp.x0 - prev.x1) <= 3.5
            and re.fullmatch(r"\d{1,2}", prev_t)
            and re.fullmatch(r"(?:\d|\.)", cur_t)
            and len(prev_t + cur_t.rstrip(".")) <= 2
        ):
            merged[-1] = _Span(
                x0=prev.x0,
                y0=min(prev.y0, sp.y0),
                x1=max(prev.x1, sp.x1),
                y1=max(prev.y1, sp.y1),
                text=prev_t + cur_t,
                bold=prev.bold or sp.bold,
                is_horizontal=True,
            )
        else:
            merged.append(sp)
    return merged


def _has_text_right(
    pg_spans: list[_Span],
    span: _Span,
    *,
    y_tol: float = 9.0,
    min_gap: float = 1.8,
    guard_math_ops: bool = True,
    image_boxes: Optional[list[tuple[float, float, float, float]]] = None,
) -> bool:
    """
    True if another text span or pasted equation/diagram image block sits to
    the right of `span` within `y_tol`.
    """
    mid = (span.y0 + span.y1) / 2.0
    nearest_same_line: Optional[_Span] = None
    nearest_dx = 1e9
    found_right = False

    for other in pg_spans:
        if other is span or not other.is_horizontal:
            continue
        o_mid = (other.y0 + other.y1) / 2.0
        dy = abs(o_mid - mid)
        dx = other.x0 - span.x1
        if dy <= 4.5 and dx >= -0.5 and dx < nearest_dx:
            nearest_dx = dx
            nearest_same_line = other
        if dx >= min_gap and dy <= y_tol:
            found_right = True

    if not found_right and image_boxes:
        for bx0, by0, _, by1 in image_boxes:
            if bx0 - span.x1 >= min_gap and by0 <= mid + y_tol and by1 >= mid - y_tol:
                found_right = True
                break

    if not found_right:
        return False

    if guard_math_ops and nearest_same_line is not None:
        nxt_txt = nearest_same_line.text.strip()
        gap = nearest_same_line.x0 - span.x1
        if gap < min_gap:
            return False
        if nxt_txt and nxt_txt[0] in "/=+−-×÷^,)" and gap < 14.0:
            return False
        if gap < 6.0 and re.match(r"^(?:[a-z]\b|x\d|y\d)", nxt_txt, re.I) and not span.bold:
            return False

    return True


def _dominant_band(cands: list[_Candidate], tol: float) -> Optional[float]:
    """x-position shared by the most *distinct* question numbers (ties -> furthest left)."""
    best_key: Optional[tuple[int, float]] = None
    best_x: Optional[float] = None
    for c in cands:
        distinct = {d.number for d in cands if abs(d.x0 - c.x0) <= tol}
        key = (len(distinct), -c.x0)
        if best_key is None or key > best_key:
            best_key, best_x = key, c.x0
    return best_x


# ---------------------------------------------------------------------------
# Monotonic Chain Selection (Strict Original + Gap Recovery for Maths)
# ---------------------------------------------------------------------------


def _chain_strict(cands: list[_Candidate]) -> list[_Candidate]:
    """Original exact 1, 2, 3, ... strict sequence."""
    chain: list[_Candidate] = []
    expected = 1
    for c in sorted(cands, key=lambda c: (c.page, c.y, c.x0)):
        if c.number == expected:
            chain.append(c)
            expected += 1
    return chain


def _chain_dp(
    cands: list[_Candidate],
    anchor_x: Optional[float] = None,
    max_step: int = 3,
) -> list[_Candidate]:
    """
    Weighted DP monotonic sequence selector.
    - Gives exact same output as `_chain_strict` whenever 1..N are all present.
    - Safely recovers across 1-2 missed questions (diff <= max_step) so a missed
      Maths label never causes the preceding question to swallow the rest of the PDF.
    """
    if not cands:
        return []
    ordered = sorted(cands, key=lambda c: (c.page, round(c.y, 1), c.x0))
    n = len(ordered)
    dp_score = [0.0] * n
    dp_prev = [-1] * n

    for i in range(n):
        ci = ordered[i]
        align_bonus = (
            4.0
            if anchor_x is not None and abs(ci.x0 - anchor_x) <= QP_X_TOLERANCE_PT
            else (-5.0 if anchor_x is not None and abs(ci.x0 - anchor_x) > 16.0 else 0.0)
        )
        bold_bonus = 2.5 if ci.bold else 0.0
        start_bonus = 12.0 if ci.number == 1 else (2.0 if ci.number == 2 else -10.0)
        best_s = start_bonus + align_bonus + bold_bonus
        best_p = -1

        for j in range(i):
            cj = ordered[j]
            diff = ci.number - cj.number
            if diff <= 0 or diff > max_step:
                continue
            if ci.page == cj.page and ci.y <= cj.y + 8.0:
                continue
            step_score = 12.0 if diff == 1 else (1.5 if diff == 2 else -7.0)
            cand_s = dp_score[j] + step_score + align_bonus + bold_bonus
            if cand_s > best_s:
                best_s = cand_s
                best_p = j

        dp_score[i] = best_s
        dp_prev[i] = best_p

    end_idx = max(range(n), key=lambda k: dp_score[k])
    chain: list[_Candidate] = []
    cur = end_idx
    while cur != -1:
        chain.append(ordered[cur])
        cur = dp_prev[cur]
    chain.reverse()

    # Guard against spurious chains that start at high numbers with barely any items
    if chain and chain[0].number > 3 and len(chain) < 3:
        return []

    dedup: list[_Candidate] = []
    seen: set[int] = set()
    for c in chain:
        if c.number not in seen:
            seen.add(c.number)
            dedup.append(c)
    return dedup


def select_best_chain(cands: list[_Candidate], anchor_x: Optional[float] = None) -> list[_Candidate]:
    strict = _chain_strict(cands)
    dp = _chain_dp(cands, anchor_x=anchor_x, max_step=3)

    if not dp:
        return strict
    if not strict:
        return dp

    # If strict already captured everything cleanly, keep strict; otherwise use DP recovery
    max_strict = strict[-1].number
    later_valid = [c.number for c in cands if c.number > max_strict + 1]
    if len(dp) > len(strict) + 1 or (len(strict) <= 2 and len(dp) >= 3) or later_valid:
        if len(dp) > len(strict):
            return dp
    return strict


# ---------------------------------------------------------------------------
# PaperDocument — Core Detector + Page Image Cache + Two-Pass Trim
# ---------------------------------------------------------------------------


class PaperDocument:
    """One open PDF with single-pass text extraction and cached cropped page rasters."""

    def __init__(self, path: Path, paper_code: str, kind: str) -> None:
        self.path = path
        self.paper_code = paper_code
        self.kind = kind  # "qp" or "ms"
        self.doc = fitz.open(path)
        self._pages: dict[int, _PageInfo] = {}
        self._rendered_pages: dict[tuple[int, int], Any] = {}

    def __enter__(self) -> "PaperDocument":
        return self

    def __exit__(self, *exc: Any) -> None:
        self.close()

    def close(self) -> None:
        self._rendered_pages.clear()
        self._pages.clear()
        if self.doc is not None:
            self.doc.close()
            self.doc = None
        tools = getattr(fitz, "TOOLS", None)
        shrink = getattr(tools, "store_shrink", None) if tools is not None else None
        if callable(shrink):
            try:
                shrink(100)
            except Exception:
                pass
        gc.collect()

    @property
    def page_count(self) -> int:
        return len(self.doc)

    def page_info(self, page_no: int) -> _PageInfo:
        cached = self._pages.get(page_no)
        if cached is None:
            cached = build_page_info(self.doc[page_no])
            self._pages[page_no] = cached
        return cached

    # -- Front matter & End-of-content checks -------------------------------

    @staticmethod
    def _is_front_matter(text: str) -> bool:
        hits = sum(1 for rx in _FRONT_RES if rx.search(text))
        return hits >= FRONT_MATTER_MIN_HITS

    @staticmethod
    def _is_end_of_content_page(text: str) -> bool:
        return any(rx.search(text) for rx in _END_RES)

    @staticmethod
    def _is_skippable_spacer_page(text: str, *, is_ms: bool = False) -> bool:
        upper = text.upper()
        words = len(upper.split())
        if ("BLANK PAGE" in upper or "ADDITIONAL PAGE" in upper) and words < 45:
            return True
        if not is_ms and any(rx.search(text) for rx in _END_RES) and words < 120:
            return True
        return False

    def _qp_page_start_y(self, page_no: int) -> Optional[float]:
        """
        Returns minimum content y on a leading page, or None to skip the whole page.
        Modern cover pages return None. Pre-2010 Maths/Science papers that print
        instructions on top of Page 1 and start Q1 below return `instr_bottom`.
        """
        pg = self.page_info(page_no)
        text = pg.text
        if not self._is_front_matter(text):
            return TOP_MARGIN_PT

        instr_bottom = 0.0
        has_question_marks_below = False
        for y0, y1, _, line_txt in pg.lines:
            if y0 < TOP_MARGIN_PT or y1 > pg.height - BOTTOM_MARGIN_PT:
                continue
            lu = line_txt.upper()
            if any(
                tok in lu
                for tok in (
                    "READ THESE INSTRUCTIONS",
                    "INSTRUCTIONS",
                    "INFORMATION",
                    "ADVICE",
                    "CANDIDATE NAME",
                    "CENTRE NUMBER",
                    "DO NOT WRITE",
                    "THIS DOCUMENT CONSISTS",
                    "ANSWER ALL QUESTIONS",
                    "TOTAL MARK",
                    "ELECTRONIC CALCULATOR",
                    "NO ADDITIONAL MATERIALS",
                )
            ):
                instr_bottom = max(instr_bottom, y1)

        for y0, y1, _, line_txt in pg.lines:
            if y0 > instr_bottom + 8.0 and y1 <= pg.height - BOTTOM_MARGIN_PT:
                if re.search(r"\[\d+\]\s*$|\b[A-D]\s+\S+", line_txt):
                    has_question_marks_below = True
                    break

        if not has_question_marks_below:
            return None
        return max(TOP_MARGIN_PT, instr_bottom + 4.0)

    def _leading_qp_start(self) -> tuple[int, dict[int, float]]:
        min_y_by_page: dict[int, float] = {}
        first_active = self.page_count
        for p in range(self.page_count):
            start_y = self._qp_page_start_y(p)
            if start_y is None:
                continue
            min_y_by_page[p] = start_y
            if p < first_active:
                first_active = p
            if not self._is_front_matter(self.page_info(p).text):
                break
        return first_active, min_y_by_page

    # -- QP candidate collection & markers ----------------------------------

    def _qp_candidates(self) -> tuple[list[_Candidate], dict[int, float]]:
        first_active, min_y_map = self._leading_qp_start()
        cands: list[_Candidate] = []

        for page_no in range(first_active, self.page_count):
            pg = self.page_info(page_no)
            if page_no not in min_y_map and self._is_front_matter(pg.text) and page_no <= 2:
                sy = self._qp_page_start_y(page_no)
                if sy is None:
                    continue
                min_y_map[page_no] = sy
            if self._is_skippable_spacer_page(pg.text):
                continue

            x_limit = pg.width * QP_NUMBER_MAX_X_RATIO
            y_min = min_y_map.get(page_no, TOP_MARGIN_PT)
            y_max = pg.height - BOTTOM_MARGIN_PT
            spans = _coalesce_margin_digits(pg.spans, max_x1=pg.width * 0.175)

            for span in spans:
                if span.x0 > x_limit or not (y_min <= span.y0 <= y_max):
                    continue
                tok = span.text.strip()
                match = _QP_NUMBER_RE.match(tok)
                if match:
                    q_num = int(match.group(1))
                    if not (1 <= q_num <= 50):
                        continue
                    min_gap = 1.6 if q_num >= 10 else 3.0
                    if not _has_text_right(spans, span, y_tol=9.0, min_gap=min_gap):
                        continue
                    cands.append(_Candidate(q_num, page_no, span.y0, span.x0, span.bold, tok))
                    continue

                # Fallback for inline spans where number and stem text were glued ("10  Which...")
                inline_m = re.match(r"^(\d{1,2})\.?[\s\u00a0]+(\S.*)$", tok)
                if inline_m and span.x0 <= pg.width * 0.13:
                    q_num = int(inline_m.group(1))
                    rest = inline_m.group(2).strip()
                    if (
                        1 <= q_num <= 50
                        and rest
                        and rest[0] not in "/=+−-×÷^,)."
                        and (span.bold or re.search(r"^\d{1,2}\.?[\s\u00a0]{2,}", tok))
                        and not re.match(r"^(cm|mm|km|kg|mg|mol|dm|ms|hz|pa|kw|mw|ev)\b", rest, re.I)
                    ):
                        cands.append(_Candidate(q_num, page_no, span.y0, span.x0, span.bold, str(q_num)))

        return cands, min_y_map

    def find_qp_markers(self) -> tuple[list[Marker], dict[int, float]]:
        cands, min_y_map = self._qp_candidates()
        if not cands:
            return [], min_y_map

        # Exact 2-tier model from zaydbhai/data-parser:
        # Tier 1: bold candidates clustered around dominant column
        # Tier 2: all candidates clustered around dominant column
        tiers = [[c for c in cands if c.bold], cands]
        best: list[_Candidate] = []
        for tier in tiers:
            if not tier:
                continue
            centre = _dominant_band(tier, QP_X_TOLERANCE_PT)
            if centre is None:
                continue
            aligned = [c for c in tier if abs(c.x0 - centre) <= QP_X_TOLERANCE_PT]
            chain = select_best_chain(aligned, anchor_x=centre)
            if len(chain) > len(best):
                best = chain

        markers = [Marker(question_no=c.number, page=c.page, y=c.y, x0=c.x0, label=c.label) for c in best]
        return markers, min_y_map

    # -- MS candidate collection & markers ----------------------------------

    @staticmethod
    def _match_ms_inline(span: _Span) -> Optional[tuple[int, str]]:
        tok = span.text.strip()
        m = _MS_INLINE_RE.match(tok)
        if not m:
            return None
        q_num = int(m.group("num"))
        if not (1 <= q_num <= 30):
            return None
        qprefix = (m.group("qprefix") or "").strip()
        subpart = (m.group("subpart") or "").strip()
        sep = m.group("sep") or ""
        rest = m.group("rest").strip()
        if not rest:
            return None
        has_subpart = bool(subpart and subpart != ".")
        if not has_subpart and not qprefix:
            if rest[0] in "/=+−-×÷^,).":
                return None
            if re.match(r"^(?:marks?|points?|pts?|%)\b", rest, re.I):
                return None
            if re.match(r"^(?:cm|mm|km|kg|mg|mol|dm|ms|hz|pa|kw|mw|ev)\b", rest, re.I):
                return None
            if not (span.bold or len(sep) >= 2):
                return None
        return q_num, f"{q_num}{subpart}" if has_subpart else str(q_num)

    @staticmethod
    def _ms_header(pg: _PageInfo) -> Optional[tuple[float, float, Optional[float]]]:
        """
        (q_x0, row_bottom_y1, answer_col_x0) of the 'Question | Answer | Marks'
        table header row. Guards strictly against body prose on Generic Marking
        Principle / Notes pages that happen to contain the words 'question' & 'marks'.
        """
        for sp in pg.spans:
            if not sp.is_horizontal:
                continue
            if sp.x0 > pg.width * MS_NUMBER_MAX_X_RATIO:
                continue
            if not (TOP_MARGIN_PT <= sp.y0 <= pg.height - BOTTOM_MARGIN_PT):
                continue
            if not _MS_Q_HEADER_RE.match(sp.text.strip()):
                continue

            mid = (sp.y0 + sp.y1) / 2.0
            # Must be the leftmost token on its baseline inside the table header
            has_left_text = any(
                o is not sp
                and o.is_horizontal
                and abs((o.y0 + o.y1) / 2.0 - mid) <= 6.5
                and o.x1 <= sp.x0 + 1.0
                and o.x0 >= CROP_LEFT_PT * 0.4
                for o in pg.spans
            )
            if has_left_text:
                continue

            same_baseline = [
                o
                for o in pg.spans
                if o.is_horizontal and abs((o.y0 + o.y1) / 2.0 - mid) <= 6.5
            ]
            # Prose rows have long spans or many words on the baseline
            if any(len(o.text.strip()) > 38 for o in same_baseline):
                continue
            baseline_words = sum(len(o.text.split()) for o in same_baseline)
            if baseline_words > 12:
                continue

            # Collect column headers to the right (wider dy allows 2-line "Partial\nMarks")
            row_right = [
                o
                for o in pg.spans
                if o.is_horizontal
                and o.x0 > sp.x1 + 2.0
                and abs((o.y0 + o.y1) / 2.0 - mid) <= 14.0
                and len(o.text.strip()) <= 38
            ]
            col_hits = [o for o in row_right if _MS_COL_HEADER_RE.match(o.text.strip())]
            if not col_hits:
                continue

            answer_x0 = min(o.x0 for o in col_hits)
            row_bottom = max([sp.y1] + [o.y1 for o in col_hits])
            return sp.x0, row_bottom, answer_x0
        return None

    def _ms_candidates_modern(self) -> tuple[list[_Candidate], dict[int, float]]:
        """Header-anchored MS detector with dynamic per-page header tracking & Answer-column bound."""
        cands: list[_Candidate] = []
        min_y_map: dict[int, float] = {}
        header_x: Optional[float] = None
        answer_x0: Optional[float] = None

        for page_no in range(self.page_count):
            pg = self.page_info(page_no)
            header = self._ms_header(pg)
            if header is not None:
                header_x, y_min, answer_x0 = header
            elif header_x is None:
                continue
            else:
                y_min = TOP_MARGIN_PT

            if self._is_skippable_spacer_page(pg.text, is_ms=True):
                continue

            if header is None:
                upper = pg.text.upper()
                if (
                    "GENERIC MARKING PRINCIPLE" in upper
                    or "MARK SCHEME ABBREVIATIONS" in upper
                    or "THIS DOCUMENT CONSISTS OF" in upper
                ):
                    continue

            min_y_map[page_no] = max(TOP_MARGIN_PT, y_min)
            y_max = pg.height - BOTTOM_MARGIN_PT
            x_limit = pg.width * MS_NUMBER_MAX_X_RATIO
            col_min_x = max(pg.width * 0.015, header_x - 36.0)
            col_max_x = min(
                x_limit,
                header_x + 72.0,
                (answer_x0 - 5.0) if answer_x0 is not None else (header_x + MS_X_WINDOW_PT[1]),
            )
            if col_max_x < col_min_x + 14.0:
                col_max_x = min(x_limit, col_min_x + 48.0)

            spans = _coalesce_margin_digits(pg.spans, max_x1=min(x_limit, col_max_x + 14.0))

            for sp in spans:
                if not (col_min_x <= sp.x0 <= col_max_x) or not (y_min <= sp.y0 <= y_max):
                    continue
                tok = sp.text.strip()
                m = _MS_NUMBER_RE.match(tok)
                if m:
                    q_num = int(m.group(1))
                    if 1 <= q_num <= 30 and _has_text_right(
                        spans,
                        sp,
                        y_tol=36.0,
                        min_gap=-0.5,
                        guard_math_ops=False,
                        image_boxes=pg.image_boxes,
                    ):
                        cands.append(_Candidate(q_num, page_no, sp.y0, sp.x0, sp.bold, tok))
                    continue

                inline = self._match_ms_inline(sp)
                if inline is not None:
                    q_num, label = inline
                    cands.append(_Candidate(q_num, page_no, sp.y0, sp.x0, sp.bold, label))

        return cands, min_y_map

    def _ms_candidates_legacy(self) -> tuple[list[_Candidate], dict[int, float]]:
        """
        Fallback for un-tabled / legacy MS PDFs (e.g. 2016-2021 Maths 9709/9231
        or pre-2017 MSs without 'Question | Answer | Marks' table headers).
        Checks ONLY body text (never running top headers like 'Mark Scheme / PUBLISHED').
        """
        cands: list[_Candidate] = []
        min_y_map: dict[int, float] = {}

        for page_no in range(self.page_count):
            pg = self.page_info(page_no)
            body_lines = [ln for ln in pg.lines if TOP_MARGIN_PT <= ln[0] <= pg.height - BOTTOM_MARGIN_PT]
            body_text = "\n".join(ln[3] for ln in body_lines)
            body_upper = body_text.upper()

            has_mark_codes = bool(re.search(r"\b(?:M1|A1|B1|SC|AG|FT)\b", body_text))
            has_q_marker_in_body = any(
                re.match(
                    r"^(?:(?:question(?:\s+no\.?)?|qu\.?|q\.?)\s*)?\d{1,2}\s*(?:\([a-z0-9ivx]+\)|\.?(?:\s+|$))",
                    ln[3].strip(),
                    re.I,
                )
                for ln in body_lines
            )
            if (
                "GENERIC MARKING PRINCIPLE" in body_upper
                or "MARK SCHEME ABBREVIATIONS" in body_upper
                or "THIS DOCUMENT CONSISTS OF" in body_upper
            ) and not (has_q_marker_in_body and has_mark_codes):
                continue
            if page_no == 0 and ("SYLLABUS" in body_upper or "MAXIMUM MARK" in body_upper) and not (
                has_q_marker_in_body and has_mark_codes
            ):
                continue
            if self._is_skippable_spacer_page(pg.text, is_ms=True):
                continue

            notes_bottom = TOP_MARGIN_PT
            if page_no <= 1 and ("MARK SCHEME NOTES" in body_upper or "TYPES OF MARK" in body_upper or "SPECIAL CASE" in body_upper):
                for _, y1, _, ln_txt in body_lines:
                    if any(
                        k in ln_txt.upper()
                        for k in ("MARK SCHEME NOTES", "ABBREVIATIONS", "TYPES OF MARK", "FOLLOW THROUGH", "SPECIAL CASE", "EXAMPLE:")
                    ):
                        notes_bottom = max(notes_bottom, y1 + 4.0)
            min_y_map[page_no] = notes_bottom

            x_min = pg.width * 0.015
            x_limit = pg.width * 0.22
            y_max = pg.height - BOTTOM_MARGIN_PT
            spans = _coalesce_margin_digits(pg.spans, max_x1=pg.width * 0.25)

            for sp in spans:
                if sp.x0 < x_min or sp.x0 > x_limit or not (notes_bottom <= sp.y0 <= y_max):
                    continue
                tok = sp.text.strip()
                m = _MS_NUMBER_RE.match(tok)
                if m:
                    q_num = int(m.group(1))
                    if 1 <= q_num <= 25:
                        is_bare = tok.rstrip(".") == str(q_num)
                        guard_ops = is_bare and sp.x0 > pg.width * 0.11
                        if _has_text_right(
                            spans,
                            sp,
                            y_tol=36.0,
                            min_gap=1.5,
                            guard_math_ops=guard_ops,
                            image_boxes=pg.image_boxes,
                        ):
                            cands.append(_Candidate(q_num, page_no, sp.y0, sp.x0, sp.bold, tok))
                    continue

                inline = self._match_ms_inline(sp)
                if inline is not None and inline[0] <= 25 and sp.x0 <= pg.width * 0.16:
                    q_num, label = inline
                    cands.append(_Candidate(q_num, page_no, sp.y0, sp.x0, sp.bold, label))

        return cands, min_y_map

    @staticmethod
    def _pick_ms_chain(cands: list[_Candidate], band_tol: float) -> list[_Candidate]:
        if not cands:
            return []
        tiers = [[c for c in cands if c.bold], cands]
        best: list[_Candidate] = []
        for tier in tiers:
            if not tier:
                continue
            centre = _dominant_band(tier, band_tol)
            if centre is not None:
                aligned = [c for c in tier if abs(c.x0 - centre) <= band_tol]
                chain_aligned = select_best_chain(aligned, anchor_x=centre)
                if len(chain_aligned) > len(best):
                    best = chain_aligned
            chain_all = select_best_chain(tier, anchor_x=centre)
            if len(chain_all) > len(best):
                best = chain_all
        return best

    def find_ms_markers(self) -> tuple[list[Marker], dict[int, float], str]:
        mod_cands, mod_min_y = self._ms_candidates_modern()
        mod_chain = self._pick_ms_chain(mod_cands, band_tol=14.0)

        if len(mod_chain) >= 4:
            markers = [Marker(question_no=c.number, page=c.page, y=c.y, x0=c.x0, label=c.label) for c in mod_chain]
            return markers, mod_min_y, "theory"

        leg_cands, leg_min_y = self._ms_candidates_legacy()
        leg_chain = self._pick_ms_chain(leg_cands, band_tol=QP_X_TOLERANCE_PT * 1.5)

        if len(leg_chain) > len(mod_chain):
            markers = [Marker(question_no=c.number, page=c.page, y=c.y, x0=c.x0, label=c.label) for c in leg_chain]
            return markers, leg_min_y, "theory_legacy"

        if mod_chain:
            markers = [Marker(question_no=c.number, page=c.page, y=c.y, x0=c.x0, label=c.label) for c in mod_chain]
            return markers, mod_min_y, "theory"

        return [], {}, "theory_empty"

    # -- Region calculation (exact [Total: N] + end-of-content safety) ------

    def _last_content_page(self, start_page: int) -> int:
        last = start_page
        for page_no in range(start_page + 1, self.page_count):
            text = self.page_info(page_no).text
            if self._is_end_of_content_page(text):
                break
            last = page_no
        return last

    def _total_lines(self, first_page: int, last_page: int) -> list[tuple[int, float]]:
        found: list[tuple[int, float]] = []
        for page_no in range(first_page, last_page + 1):
            for _, y1, _, text in self.page_info(page_no).lines:
                if _TOTAL_RE.match(text.strip()):
                    found.append((page_no, y1))
        return found

    def _inline_end_marker_y(self, page_no: int, y_min: float, y_max: float) -> Optional[float]:
        """Stops a slice above footer notices like 'BLANK PAGE' or 'Question N starts on...'."""
        cut_y: Optional[float] = None
        for y0, _, _, text in self.page_info(page_no).lines:
            if y0 < y_min or y0 > y_max:
                continue
            stripped = text.strip()
            if _NEXT_PAGE_NOTE_RE.match(stripped) or any(rx.search(stripped) for rx in _END_RES):
                cut_y = y0 - CROP_PAD_PT
                break
        return cut_y

    def find_question_regions_with_mode(self) -> tuple[dict[int, list[Region]], str]:
        is_ms = self.kind != "qp"
        if not is_ms:
            markers, min_y_map = self.find_qp_markers()
            mode = "qp"
        else:
            markers, min_y_map, mode = self.find_ms_markers()

        if not markers:
            return {}, mode

        final_page = self._last_content_page(markers[-1].page)
        totals = self._total_lines(markers[0].page, final_page) if not is_ms else []
        regions: dict[int, list[Region]] = {}

        for i, current in enumerate(markers):
            nxt = markers[i + 1] if i + 1 < len(markers) else None
            start = (current.page, current.y)
            limit = (nxt.page, nxt.y) if nxt else (final_page + 1, 0.0)
            mine = [t for t in totals if start <= (t[0], t[1]) < limit]

            if mine:
                end_page, end_y = mine[-1][0], mine[-1][1] + TOTAL_PAD_PT
            elif nxt:
                end_page, end_y = nxt.page, nxt.y - CROP_PAD_PT
            else:
                end_page, end_y = final_page, None

            parts: list[Region] = []
            for page_no in range(current.page, min(end_page, self.page_count - 1) + 1):
                pg = self.page_info(page_no)
                if page_no > current.page and self._is_skippable_spacer_page(pg.text, is_ms=is_ms):
                    if nxt is None:
                        break
                    continue
                if page_no > current.page and nxt is None and self._is_end_of_content_page(pg.text):
                    break

                page_top = min_y_map.get(page_no, TOP_MARGIN_PT)
                y0 = max(page_top, current.y - CROP_PAD_PT) if page_no == current.page else page_top
                y1 = pg.height - BOTTOM_MARGIN_PT
                if page_no == end_page and end_y is not None:
                    y1 = min(y1, end_y)

                inline_cut = self._inline_end_marker_y(page_no, y0 + 8.0, y1)
                if inline_cut is not None:
                    y1 = min(y1, inline_cut)

                if y1 - y0 >= MIN_REGION_HEIGHT_PT:
                    parts.append(Region(page=page_no, y0=y0, y1=y1))

            if parts:
                regions[current.question_no] = parts

        return regions, mode

    def find_question_regions(self) -> dict[int, list[Region]]:
        regions, _ = self.find_question_regions_with_mode()
        return regions

    # -- Cached single-render-per-page rasterizer + PIL cropper -------------

    def _get_page_crop_band(self, page_no: int, dpi: int) -> Any:
        key = (page_no, dpi)
        cached = self._rendered_pages.get(key)
        if cached is not None:
            return cached

        page = self.doc[page_no]
        pg = self.page_info(page_no)
        zoom = dpi / 72.0
        clip = fitz.Rect(
            CROP_LEFT_PT,
            TOP_MARGIN_PT,
            max(CROP_LEFT_PT + 10.0, pg.width - CROP_RIGHT_MARGIN_PT),
            max(TOP_MARGIN_PT + 10.0, pg.height - BOTTOM_MARGIN_PT),
        )
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), clip=clip, alpha=False)
        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        self._rendered_pages[key] = img
        return img

    def render_question(self, parts: list[Region], dpi: int) -> Optional[Any]:
        zoom = dpi / 72.0
        pieces: list[Any] = []
        for reg in parts:
            band = self._get_page_crop_band(reg.page, dpi)
            py0 = max(0, int((reg.y0 - TOP_MARGIN_PT) * zoom))
            py1 = min(band.height, int((reg.y1 - TOP_MARGIN_PT) * zoom) + 1)
            if py1 - py0 < 6:
                continue
            sliced = band.crop((0, py0, band.width, py1))
            trimmed = _trim_whitespace(sliced, vertical_only=True)
            if trimmed is not None:
                pieces.append(trimmed)
        if not pieces:
            return None
        return _trim_whitespace(_stitch_vertically(pieces), vertical_only=False)


# ---------------------------------------------------------------------------
# Fast LUT Whitespace Trim & Vertical Stitch (matches zaydbhai/data-parser)
# ---------------------------------------------------------------------------


def _get_ink_lut(white_thresh: int) -> list[int]:
    lut = _LUT_CACHE.get(white_thresh)
    if lut is None:
        lut = [255 if p < white_thresh else 0 for p in range(256)]
        _LUT_CACHE[white_thresh] = lut
    return lut


def _trim_whitespace(img: Any, *, vertical_only: bool = False) -> Optional[Any]:
    if img is None:
        return None
    bbox = img.convert("L").point(_get_ink_lut(WHITE_THRESHOLD)).getbbox()
    if bbox is None:
        return None
    left, top, right, bottom = bbox
    if vertical_only:
        left, right = 0, img.width
    crop_box = (
        max(0, left - TRIM_PAD_PX),
        max(0, top - TRIM_PAD_PX),
        min(img.width, right + TRIM_PAD_PX),
        min(img.height, bottom + TRIM_PAD_PX),
    )
    if crop_box[3] - crop_box[1] < 8 or crop_box[2] - crop_box[0] < 8:
        return None
    return img.crop(crop_box)


def _stitch_vertically(images: list[Any]) -> Any:
    if len(images) == 1:
        return images[0]
    width = max(im.width for im in images)
    height = sum(im.height for im in images)
    canvas = Image.new("RGB", (width, height), (255, 255, 255))
    y = 0
    for im in images:
        canvas.paste(im, (0, y))
        y += im.height
    return canvas


# ---------------------------------------------------------------------------
# MCQ Answer Key Extraction (JSON-only, Zero MS PNGs)
# ---------------------------------------------------------------------------


def _group_word_rows(words: list[Any], tol: float = 3.0) -> list[str]:
    rows: list[list[Any]] = []
    for w in sorted(words, key=lambda w: (w[1], w[0])):
        if rows and abs(rows[-1][0] - w[1]) <= tol:
            rows[-1][1].append(w)
        else:
            rows.append([w[1], [w]])
    return [" ".join(str(x[4]) for x in sorted(r[1], key=lambda w: w[0])) for r in rows]


def extract_mcq_answers_from_doc(paper: PaperDocument) -> dict[int, str]:
    """
    Extracts MCQ answer keys (`Question | Answer | Marks` rows AND two-column
    legacy Cambridge MCQ key tables) purely as `{question_no: letter}` without
    rendering MS PNGs.
    """
    answers: dict[int, str] = {}
    text_flags = getattr(fitz, "TEXT_MEDIABOX_CLIP", 0)

    for page_no in range(paper.page_count):
        page = paper.doc[page_no]
        w = float(page.rect.width)
        h = float(page.rect.height)
        try:
            words = page.get_text("words", flags=text_flags)
        except TypeError:
            words = page.get_text("words")

        # 1. Exact single-column match from zaydbhai/data-parser: "12 B 1" (or "12 B")
        page_hits: dict[int, str] = {}
        for row_str in _group_word_rows(words):
            s = row_str.strip()
            m = _MCQ_ROW_RE.match(s) or _MCQ_LEGACY_PAIR_RE.match(s)
            if m:
                q_no = int(m.group(1))
                if 1 <= q_no <= 45:
                    page_hits.setdefault(q_no, m.group(2).upper())

        # 2. Split-column fallback per page for 2-column MCQ tables ("1 B 1   21 A 1" or "1 B   21 A")
        if len(page_hits) < 5:
            for band_words in (
                [wd for wd in words if wd[0] < w * 0.48 and h * 0.05 <= wd[1] <= h * 0.94],
                [wd for wd in words if wd[0] >= w * 0.48 and h * 0.05 <= wd[1] <= h * 0.94],
            ):
                for row_str in _group_word_rows(band_words):
                    m2 = _MCQ_LEGACY_PAIR_RE.match(row_str.strip())
                    if m2:
                        q_no = int(m2.group(1))
                        if 1 <= q_no <= 45:
                            page_hits.setdefault(q_no, m2.group(2).upper())

        for q_no, ans in page_hits.items():
            answers.setdefault(q_no, ans)

    return dict(sorted(answers.items())) if len(answers) >= MCQ_MIN_ROWS else {}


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
    questions/ and mark_schemes/, stripping leaf 'Question Papers' / 'Mark Schemes'.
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


def _format_extension(img_format: str) -> str:
    return "webp" if img_format == "webp" else "png"


def _save_cropped_image(
    img: Any,
    target: Path,
    img_format: str = DEFAULT_IMAGE_FORMAT,
    webp_quality: int = DEFAULT_WEBP_QUALITY,
    keep_old_format: bool = False,
) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    if img_format == "webp":
        img.save(target, format="WEBP", quality=webp_quality, method=2)
        if not keep_old_format:
            old_png = target.with_suffix(".png")
            if old_png.exists():
                try:
                    old_png.unlink()
                except OSError:
                    pass
    elif img_format == "png-gray":
        quant_method = getattr(getattr(Image, "Quantize", None), "FASTOCTREE", 2)
        dither_none = getattr(getattr(Image, "Dither", None), "NONE", 0)
        try:
            gray_q = img.convert("L").quantize(colors=16, method=quant_method, dither=dither_none)
        except Exception:
            palette_mode = getattr(getattr(Image, "Palette", None), "ADAPTIVE", 1)
            gray_q = img.convert("L").convert("P", palette=palette_mode, colors=16)
        gray_q.save(target, format="PNG", compress_level=4)
        if not keep_old_format:
            old_webp = target.with_suffix(".webp")
            if old_webp.exists():
                try:
                    old_webp.unlink()
                except OSError:
                    pass
    else:
        img.save(target, format="PNG", compress_level=2)
        if not keep_old_format:
            old_webp = target.with_suffix(".webp")
            if old_webp.exists():
                try:
                    old_webp.unlink()
                except OSError:
                    pass


def _crop_regions_to_dir(
    paper: PaperDocument,
    regions: dict[int, list[Region]],
    out_dir: Path,
    prefix: str,
    dpi: int,
    overwrite: bool,
    throttle_ratio: float,
    img_format: str = DEFAULT_IMAGE_FORMAT,
    webp_quality: int = DEFAULT_WEBP_QUALITY,
    keep_old_format: bool = False,
) -> dict[int, Path]:
    saved: dict[int, Path] = {}
    ext = _format_extension(img_format)
    for q_no, parts in regions.items():
        crop_t0 = time.monotonic()
        target = out_dir / f"{prefix}_{paper.paper_code}_{q_no}.{ext}"
        if target.exists() and not overwrite:
            if not keep_old_format:
                sibling_ext = ".png" if ext == "webp" else ".webp"
                sibling = target.with_suffix(sibling_ext)
                if sibling.exists():
                    try:
                        sibling.unlink()
                    except OSError:
                        pass
            saved[q_no] = target
            continue
        img = paper.render_question(parts, dpi)
        if img is None:
            continue
        _save_cropped_image(
            img,
            target,
            img_format=img_format,
            webp_quality=webp_quality,
            keep_old_format=keep_old_format,
        )
        saved[q_no] = target

        if throttle_ratio > 0:
            crop_elapsed = time.monotonic() - crop_t0
            micro_sleep = min(0.12, crop_elapsed * throttle_ratio)
            if micro_sleep >= 0.004:
                time.sleep(micro_sleep)
    return saved


def process_single_pair(
    pair: PaperPair,
    input_dir: Path,
    out_resources: Path,
    dpi: int,
    overwrite: bool,
    prune_mcq_images: bool = False,
    throttle_ratio: float = 0.0,
    img_format: str = DEFAULT_IMAGE_FORMAT,
    webp_quality: int = DEFAULT_WEBP_QUALITY,
    keep_old_format: bool = False,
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
                with PaperDocument(pair.qp_path, pair.paper_code, "qp") as qp_doc:
                    if qp_doc.page_count == 0:
                        errors.append(f"QP error ({pair.qp_path.name}): PDF has 0 pages")
                    else:
                        regions = qp_doc.find_question_regions()
                        qp_saved = _crop_regions_to_dir(
                            qp_doc,
                            regions,
                            q_dir,
                            "q",
                            dpi,
                            overwrite,
                            throttle_ratio,
                            img_format=img_format,
                            webp_quality=webp_quality,
                            keep_old_format=keep_old_format,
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
                with PaperDocument(pair.ms_path, pair.paper_code, "ms") as ms_doc:
                    if ms_doc.page_count == 0:
                        errors.append(f"MS error ({pair.ms_path.name}): PDF has 0 pages")
                    else:
                        mcq_answers = extract_mcq_answers_from_doc(ms_doc)
                        if mcq_answers:
                            ms_mode = "mcq"
                            if prune_mcq_images:
                                dirs_to_prune = [ms_dir]
                                if ms_root != ms_dir:
                                    dirs_to_prune.append(ms_root)
                                for p_dir in dirs_to_prune:
                                    if not p_dir.exists():
                                        continue
                                    for q_no in range(1, 46):
                                        for stale_ext in ("png", "webp", "jpg", "jpeg"):
                                            stale = p_dir / f"ms_{pair.paper_code}_{q_no}.{stale_ext}"
                                            if stale.exists():
                                                try:
                                                    stale.unlink()
                                                    pruned_mcq_count += 1
                                                except OSError:
                                                    pass
                        else:
                            regions, ms_mode = ms_doc.find_question_regions_with_mode()
                            if regions:
                                ms_saved = _crop_regions_to_dir(
                                    ms_doc,
                                    regions,
                                    ms_dir,
                                    "ms",
                                    dpi,
                                    overwrite,
                                    throttle_ratio,
                                    img_format=img_format,
                                    webp_quality=webp_quality,
                                    keep_old_format=keep_old_format,
                                )
                            else:
                                ms_mode = "theory_empty"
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
                    if str(k).isdigit() and ans in ("A", "B", "C", "D", "E"):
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
            if str(k).isdigit() and str(v).strip().upper() in ("A", "B", "C", "D", "E")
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
    kind = meta["doc_type"] if meta else "qp"
    paper_code = meta["paper_code"] if meta else pdf_path.stem

    with PaperDocument(pdf_path, paper_code, kind) as doc:
        print(f"Pages: {doc.page_count}")
        if kind == "ms":
            mcq = extract_mcq_answers_from_doc(doc)
            if mcq:
                print(f"Detected MCQ Mark Scheme ({len(mcq)} answers; JSON-only, no PNG screenshots):")
                print(" ", mcq)
                return
            markers, _, mode = doc.find_ms_markers()
            regions, _ = doc.find_question_regions_with_mode()
            print(f"Detected Theory Mark Scheme ({mode}) markers ({len(markers)}):")
            for m in markers:
                regs = regions.get(m.question_no, [])
                span_desc = ", ".join(f"p{r.page + 1}:[{r.y0:.0f}..{r.y1:.0f}]" for r in regs)
                print(f"  Q{m.question_no:>2} ({m.label}) | Page {m.page + 1} | y={m.y:.1f} x={m.x0:.1f} | {span_desc}")
            print("Per-page MS header detection:")
            for p_idx in range(doc.page_count):
                pg = doc.page_info(p_idx)
                hdr = doc._ms_header(pg)
                print(f"  Page {p_idx + 1}: header={hdr}, image_blocks={len(pg.image_boxes)}")
                if len(markers) <= 2:
                    sample_left = [
                        (round(sp.x0, 1), round(sp.y0, 1), sp.bold, sp.text.strip()[:30])
                        for sp in pg.spans
                        if sp.x0 <= pg.width * 0.35 and TOP_MARGIN_PT <= sp.y0 <= pg.height - BOTTOM_MARGIN_PT
                    ][:10]
                    if sample_left:
                        print(f"    left spans: {sample_left}")
        else:
            markers, _ = doc.find_qp_markers()
            regions = doc.find_question_regions()
            print(f"Detected QP markers ({len(markers)}):")
            for m in markers:
                regs = regions.get(m.question_no, [])
                span_desc = ", ".join(f"p{r.page + 1}:[{r.y0:.0f}..{r.y1:.0f}]" for r in regs)
                print(f"  Q{m.question_no:>2} | Page {m.page + 1} | y={m.y:.1f} x={m.x0:.1f} | {span_desc}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Standalone Cambridge A-Level QP/MS PDF parser (PNG screenshots + consolidated MCQ JSON)."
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
    parser.add_argument(
        "--min-year",
        type=int,
        default=DEFAULT_MIN_YEAR,
        help=f"Only parse papers from this year onwards (default: {DEFAULT_MIN_YEAR}; 0 = all years). Raw PDFs stay untouched.",
    )
    parser.add_argument(
        "--format",
        dest="img_format",
        choices=SUPPORTED_IMAGE_FORMATS,
        default=DEFAULT_IMAGE_FORMAT,
        help=f"Output image format (default: {DEFAULT_IMAGE_FORMAT} for ~70%% smaller disk footprint; png-gray = 16-shade PNG; png = RGB PNG).",
    )
    parser.add_argument(
        "--webp-quality",
        type=int,
        default=DEFAULT_WEBP_QUALITY,
        help=f"WebP quality 1-100 when --format=webp (default: {DEFAULT_WEBP_QUALITY}).",
    )
    parser.add_argument(
        "--include-practicals",
        action="store_true",
        help="Include science lab practical papers (9700/9701/9702 Papers 3 & 5), skipped by default.",
    )
    parser.add_argument(
        "--keep-old-format",
        action="store_true",
        help="Keep older sibling .png/.webp crops when saving in a new format (deleted by default to save disk space).",
    )
    parser.add_argument("--dpi", type=int, default=150, help="Rendering DPI (default: 150).")
    parser.add_argument(
        "--workers",
        type=int,
        default=1,
        help="Parallel worker processes (default: 1 to keep CPU temperatures low).",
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
    parser.add_argument("--overwrite", action="store_true", help="Re-render existing cropped images.")
    parser.add_argument(
        "--prune-mcq-images",
        action="store_true",
        help="Delete any previously generated ms_<paper_code>_<q>.png/.webp files for MCQ papers.",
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
    skip_stats: dict[str, int] = {}
    pairs_map = discover_paper_pairs(
        args.input,
        subjects_filter,
        min_year=max(0, int(args.min_year)),
        skip_practicals=not args.include_practicals,
        skip_stats=skip_stats,
    )
    pairs = list(pairs_map.values())
    if args.limit > 0:
        pairs = pairs[: args.limit]

    both_count = sum(1 for p in pairs if p.qp_path and p.ms_path)
    qp_only_count = sum(1 for p in pairs if p.qp_path and not p.ms_path)
    ms_only_count = sum(1 for p in pairs if p.ms_path and not p.qp_path)

    print(
        f"Discovered {len(pairs)} paper codes in {args.input} "
        f"(paired={both_count}, qp_only={qp_only_count}, ms_only={ms_only_count}; "
        f"min_year={args.min_year or 'all'}, skip_practicals={not args.include_practicals})"
    )
    if any(skip_stats.values()):
        print(
            f"Skipped PDFs (untouched on disk): "
            f"pre-{args.min_year}={skip_stats.get('skipped_old_year', 0)}, "
            f"practicals={skip_stats.get('skipped_practicals', 0)}, "
            f"excluded_subjects={skip_stats.get('skipped_excluded', 0)}"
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

    img_format = args.img_format
    webp_quality = max(1, min(100, int(args.webp_quality)))
    if img_format == "webp":
        try:
            from PIL import features as _pil_features
            if not _pil_features.check("webp"):
                print("Warning: Pillow lacks libwebp support; falling back to png-gray.", file=sys.stderr)
                img_format = "png-gray"
        except Exception:
            pass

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
        f"Parsing with {workers} worker(s) at {args.dpi} DPI, format={img_format}"
        f"{f' (q={webp_quality})' if img_format == 'webp' else ''} "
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

    def _fmt_dur(sec: float) -> str:
        s = max(0, int(round(sec)))
        h, rem = divmod(s, 3600)
        m, s_rem = divmod(rem, 60)
        if h > 0:
            return f"{h}h {m:02d}m"
        if m > 0:
            return f"{m}m {s_rem:02d}s"
        return f"{s_rem}s"

    def _print_progress(done: int, total: int, elapsed: float) -> None:
        eta_str = _fmt_dur((elapsed / done) * (total - done)) if done > 0 and total > done else "0s"
        print(
            f"  [{done}/{total}] Qs={total_qp} | MatchedMS={total_ms + total_mcq} "
            f"(TheoryMS={total_ms}, MCQ_keys={total_mcq}) | Mismatches={len(mismatches)} | "
            f"Elapsed={_fmt_dur(elapsed)} | ETA={eta_str}",
            flush=True,
        )

    run_t0 = time.monotonic()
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
                    img_format=img_format,
                    webp_quality=webp_quality,
                    keep_old_format=args.keep_old_format,
                )
            )
            if done_cnt % 20 == 0:
                gc.collect()
                if throttle_ratio > 0:
                    time.sleep(min(2.0, 0.8 * throttle_ratio))
            if done_cnt % 25 == 0 or done_cnt == len(pairs):
                _print_progress(done_cnt, len(pairs), time.monotonic() - run_t0)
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
                        img_format,
                        webp_quality,
                        args.keep_old_format,
                    )
                )

            while in_flight:
                done_set, in_flight = wait(in_flight, return_when=FIRST_COMPLETED)
                for fut in done_set:
                    done_cnt += 1
                    _consume_result(fut.result())
                    if done_cnt % 25 == 0 or done_cnt == len(pairs):
                        _print_progress(done_cnt, len(pairs), time.monotonic() - run_t0)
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
                                img_format,
                                webp_quality,
                                args.keep_old_format,
                            )
                        )

    merge_stats = merge_questions_json(args.out_json, all_records)
    mcq_merge_stats = merge_mcq_answers_json(args.out_mcq_json, mcq_papers)
    report = {
        "input_dir": str(args.input),
        "min_year": args.min_year,
        "skip_practicals": not args.include_practicals,
        "image_format": img_format,
        "skipped_pdfs": skip_stats,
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
