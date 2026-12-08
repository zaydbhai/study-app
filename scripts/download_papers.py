#!/usr/bin/env python3
"""
Cambridge AS & A-Level Past Paper Downloader
============================================
Resilient multi-source downloader (BestExamHelp + PapaCambridge) that
dynamically resolves subject slugs, handles missing sessions/404s gracefully,
retries with exponential backoff across mirror URLs, validates PDF/ZIP magic
bytes before saving, and organizes every file into:

  <dest>/
  └── 9700_Biology/
      └── 2006/
          ├── Summer/
          │   ├── Examiner Reports/
          │   │   └── 9700_s06_er.pdf
          │   ├── Grade Thresholds/
          │   │   └── 9700_s06_gt.pdf
          │   ├── Mark Schemes/
          │   │   └── 9700_s06_ms_1.pdf
          │   └── Question Papers/
          │       └── 9700_s06_qp_1.pdf
          └── Winter/
              └── ...

Uses pure Python standard library (zero pip dependencies required).

Examples:
  python3 scripts/download_papers.py --subjects 9708 9618 --from-year 2015 --to-year 2026 --dest ./resources/Alevel
  python3 scripts/download_papers.py --subjects 9700 --from-year 2006 --to-year 2007 --dry-run
  python3 scripts/download_papers.py --gui
"""

from __future__ import annotations

import argparse
import concurrent.futures
import http.client
import json
import os
import random
import re
import ssl
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Dict, Iterable, List, Optional, Sequence, Tuple


DEFAULT_SUBJECTS: Dict[str, str] = {
    "9700": "Biology",
    "9701": "Chemistry",
    "9702": "Physics",
    "9706": "Accounting",
    "9708": "Economics",
    "9709": "Mathematics",
    "9608": "Computer_Science",
    "9609": "Business",
    "9618": "Computer_Science",
    "9231": "Further_Mathematics",
}

SESSION_MAP: Dict[str, str] = {
    "m": "Spring",
    "s": "Summer",
    "w": "Winter",
    "y": "Specimen",
}

DOC_FOLDER_MAP: Dict[str, str] = {
    "qp": "Question Papers",
    "ms": "Mark Schemes",
    "er": "Examiner Reports",
    "gt": "Grade Thresholds",
    "in": "Inserts",
    "ci": "Confidential Instructions",
    "sf": "Source Files",
    "tn": "Teacher Notes",
    "sp": "Question Papers",
    "sm": "Mark Schemes",
    "sy": "Syllabus",
}

SUPPORTED_TYPE_FILTERS = ("qp", "ms", "er", "gt", "ci", "in", "sf", "tn", "sy", "other")

USER_AGENTS = [
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15",
]

BESTEXAMHELP_BASE = "https://bestexamhelp.com/exam/cambridge-international-a-level/"
PAPACAMBRIDGE_INDEX = "https://pastpapers.papacambridge.com/papers/caie/as-and-a-level"
PAPACAMBRIDGE_ORIGIN = "https://pastpapers.papacambridge.com"

CAIE_FILE_RE = re.compile(
    r"^(\d{4})[_-]([mswy])(\d{2})[_-]([a-z]{2,4})(?:[_-]([a-z0-9]+))?$",
    re.IGNORECASE,
)

HREF_RE = re.compile(r"""(?:href|src)\s*=\s*["']([^"']+)["']""", re.IGNORECASE)
PC_DOWNLOAD_RE = re.compile(r"""download_file\.php\?files=([^"'\s<>]+)""", re.IGNORECASE)
HTML_COMMENT_RE = re.compile(r"<!--.*?-->", re.DOTALL)


def strip_html_comments(html: str) -> str:
    return HTML_COMMENT_RE.sub("", html)


@dataclass
class PaperAsset:
    subject_code: str
    subject_name: str
    year: str
    session: str
    doc_type: str
    doc_folder: str
    filename: str
    urls: List[str] = field(default_factory=list)
    viewer_urls: List[str] = field(default_factory=list)
    sources: List[str] = field(default_factory=list)

    def relative_path(self) -> Path:
        root_folder = f"{self.subject_code}_{self.subject_name}"
        return Path(root_folder) / self.year / self.session / self.doc_folder / self.filename

    def dedup_key(self) -> Tuple[str, str]:
        return (self.subject_code, self.filename.lower())

    def merge_from(self, other: "PaperAsset") -> None:
        for u in other.urls:
            if u not in self.urls:
                self.urls.append(u)
        for v in other.viewer_urls:
            if v not in self.viewer_urls:
                self.viewer_urls.append(v)
        for s in other.sources:
            if s not in self.sources:
                self.sources.append(s)


def _ssl_context() -> ssl.SSLContext:
    ctx = ssl.create_default_context()
    return ctx


_TLS_CTX = _ssl_context()
_PRINT_LOCK = threading.Lock()


def safe_log(msg: str) -> None:
    with _PRINT_LOCK:
        print(msg, flush=True)


def sanitize_filename(name: str) -> str:
    clean = os.path.basename(urllib.parse.unquote(name.split("?")[0].split("#")[0])).strip()
    clean = re.sub(r"[^A-Za-z0-9._-]+", "_", clean)
    clean = clean.lstrip(".")
    return clean or "document.pdf"


def parse_year_short(yy: str) -> str:
    val = int(yy)
    return f"19{val:02d}" if val >= 90 else f"20{val:02d}"


def build_asset_from_filename(
    subject_code: str,
    subject_name: str,
    raw_filename: str,
    fallback_year: str = "",
    fallback_session: str = "",
    urls: Optional[List[str]] = None,
    viewer_urls: Optional[List[str]] = None,
    source: str = "",
) -> Optional[PaperAsset]:
    filename = sanitize_filename(raw_filename)
    stem, ext = os.path.splitext(filename)
    ext_lower = ext.lower()
    if ext_lower not in {".pdf", ".zip", ".rar", ".txt", ".py", ".vb", ".csv", ".json", ".sql"}:
        return None

    # Normalize standard Cambridge filenames like 9708-s24-qp-11.pdf -> 9708_s24_qp_11.pdf
    m = CAIE_FILE_RE.match(stem)
    if m:
        code_in_name, sess_char, yy, doc_type_raw, rest = m.groups()
        if code_in_name != subject_code:
            subject_code = code_in_name
            subject_name = DEFAULT_SUBJECTS.get(subject_code, subject_name)
        sess_char = sess_char.lower()
        doc_type = doc_type_raw.lower()
        # Normalize special aliases (e.g. er, gt, qp, ms, in, ci, sf)
        if doc_type.startswith("qp"):
            doc_type = "qp"
        elif doc_type.startswith("ms"):
            doc_type = "ms"
        elif doc_type.startswith("er"):
            doc_type = "er"
        elif doc_type.startswith("gt"):
            doc_type = "gt"
        elif doc_type.startswith("ci"):
            doc_type = "ci"
        elif doc_type.startswith("in"):
            doc_type = "in"
        elif doc_type.startswith("sf"):
            doc_type = "sf"
        elif doc_type.startswith("sy"):
            doc_type = "sy"
        elif doc_type.startswith("sp"):
            doc_type = "sp"
        elif doc_type.startswith("sm"):
            doc_type = "sm"

        norm_stem = f"{code_in_name}_{sess_char}{yy}_{doc_type}" + (f"_{rest}" if rest else "")
        filename = f"{norm_stem}{ext_lower}"
        year = parse_year_short(yy)
        session = SESSION_MAP.get(sess_char, fallback_session or "Other")
        if doc_type == "sy":
            session = "Syllabus"
        doc_folder = DOC_FOLDER_MAP.get(doc_type, "Other Documents")
        return PaperAsset(
            subject_code=subject_code,
            subject_name=subject_name,
            year=year,
            session=session,
            doc_type="qp" if doc_type == "sp" else ("ms" if doc_type == "sm" else doc_type),
            doc_folder=doc_folder,
            filename=filename,
            urls=list(urls or []),
            viewer_urls=list(viewer_urls or []),
            sources=[source] if source else [],
        )

    # Non-standard filename fallback (e.g. syllabus guides, formula booklets, specimen papers)
    lower = filename.lower()
    year = fallback_year
    if not year:
        ym = re.search(r"\b(199\d|20[0-3]\d)\b", stem)
        year = ym.group(1) if ym else "General"
    session = fallback_session or ("Syllabus" if "sy" in lower or "syllabus" in lower else "Other")
    doc_type = "other"
    doc_folder = "Other Documents"
    if "qp" in lower or "question" in lower:
        doc_type = "qp"
        doc_folder = "Question Papers"
    elif "ms" in lower or "mark" in lower:
        doc_type = "ms"
        doc_folder = "Mark Schemes"
    elif "er" in lower or "report" in lower:
        doc_type = "er"
        doc_folder = "Examiner Reports"
    elif "gt" in lower or "threshold" in lower:
        doc_type = "gt"
        doc_folder = "Grade Thresholds"
    elif "ci" in lower or "confidential" in lower:
        doc_type = "ci"
        doc_folder = "Confidential Instructions"
    elif "in" in lower or "insert" in lower:
        doc_type = "in"
        doc_folder = "Inserts"
    elif "sf" in lower or ext_lower == ".zip":
        doc_type = "sf"
        doc_folder = "Source Files"
    elif "syllabus" in lower or "_sy" in lower:
        doc_type = "sy"
        doc_folder = "Syllabus"

    return PaperAsset(
        subject_code=subject_code,
        subject_name=subject_name,
        year=year,
        session=session,
        doc_type=doc_type,
        doc_folder=doc_folder,
        filename=filename,
        urls=list(urls or []),
        viewer_urls=list(viewer_urls or []),
        sources=[source] if source else [],
    )


def http_get_text(
    url: str,
    timeout: int = 20,
    retries: int = 3,
    allow_404: bool = False,
    referer: Optional[str] = None,
) -> Optional[str]:
    last_err: Optional[Exception] = None
    for attempt in range(retries):
        headers = {
            "User-Agent": random.choice(USER_AGENTS),
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        }
        if referer:
            headers["Referer"] = referer
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=timeout, context=_TLS_CTX) as resp:
                raw = resp.read()
                return raw.decode("utf-8", errors="ignore")
        except urllib.error.HTTPError as e:
            if e.code == 404 and allow_404:
                return None
            last_err = e
            if e.code in (403, 404, 410):
                # Do not spam retries on hard 404s; small pause on 403/429 handled below
                if e.code != 403:
                    break
        except (urllib.error.URLError, TimeoutError, http.client.HTTPException, OSError) as e:
            last_err = e
        if attempt < retries - 1:
            time.sleep((1.2 * (2 ** attempt)) + random.uniform(0.1, 0.7))
    if last_err and not allow_404:
        raise last_err
    return None


def validate_file_bytes(file_path: Path, expected_ext: str) -> bool:
    try:
        size = file_path.stat().st_size
        if size < 128:
            return False
        with file_path.open("rb") as fh:
            head = fh.read(512)
        if expected_ext == ".pdf":
            # Standard PDF magic bytes (allow leading whitespace/BOM if present)
            return b"%PDF-" in head[:64]
        if expected_ext == ".zip":
            return head.startswith(b"PK\x03\x04") or head.startswith(b"PK\x05\x06")
        # Other text/source files: reject HTML error pages
        head_lower = head.lstrip().lower()
        if head_lower.startswith(b"<!doctype html") or head_lower.startswith(b"<html"):
            return False
        return True
    except OSError:
        return False


def download_binary(url: str, dest_path: Path, timeout: int = 35, referer: Optional[str] = None) -> Tuple[bool, str]:
    ext = dest_path.suffix.lower()
    part_path = dest_path.with_name(dest_path.name + ".part")
    dest_path.parent.mkdir(parents=True, exist_ok=True)

    headers = {
        "User-Agent": random.choice(USER_AGENTS),
        "Accept": "application/pdf,application/octet-stream,*/*;q=0.8",
    }
    if referer:
        headers["Referer"] = referer

    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=_TLS_CTX) as resp:
            ctype = (resp.headers.get("Content-Type") or "").lower()
            if "text/html" in ctype:
                return False, f"unexpected HTML response ({ctype})"
            with part_path.open("wb") as out:
                while True:
                    chunk = resp.read(65536)
                    if not chunk:
                        break
                    out.write(chunk)
        if not validate_file_bytes(part_path, ext):
            part_path.unlink(missing_ok=True)
            return False, f"invalid {ext or 'file'} payload"
        os.replace(part_path, dest_path)
        return True, "ok"
    except urllib.error.HTTPError as e:
        part_path.unlink(missing_ok=True)
        return False, f"HTTP {e.code}"
    except Exception as e:
        part_path.unlink(missing_ok=True)
        return False, str(e)


# ---------------------------------------------------------------------------
# Source 1: BestExamHelp (fast, lightweight, 2010–present + inserts/source zips)
# ---------------------------------------------------------------------------

def discover_bestexamhelp_subjects() -> Dict[str, str]:
    html = http_get_text(BESTEXAMHELP_BASE + "index.php", timeout=20, retries=3)
    if not html:
        return {}
    html = strip_html_comments(html)
    mapping: Dict[str, str] = {}
    for href in HREF_RE.findall(html):
        m = re.search(r"([a-z0-9-]+-(\d{4}))/index\.php$", href, re.IGNORECASE)
        if m:
            slug, code = m.group(1), m.group(2)
            full_url = urllib.parse.urljoin(BESTEXAMHELP_BASE, href)
            mapping[code] = full_url
    return mapping


def _extract_beh_session_year(rel_href: str) -> Tuple[Optional[int], Optional[str]]:
    m = re.match(r"^(\d{4})/(march|summer|winter)\.php$", rel_href, re.IGNORECASE)
    if not m:
        return None, None
    yr = int(m.group(1))
    sess_word = m.group(2).lower()
    sess_name = {"march": "Spring", "summer": "Summer", "winter": "Winter"}[sess_word]
    return yr, sess_name


def scrape_bestexamhelp_subject(
    subject_code: str,
    subject_name: str,
    subject_index_url: str,
    from_year: int,
    to_year: int,
    include_others: bool = True,
    stop_event: Optional[threading.Event] = None,
) -> List[PaperAsset]:
    html = http_get_text(subject_index_url, timeout=20, retries=3, allow_404=True)
    if not html:
        return []
    html = strip_html_comments(html)

    session_urls: List[Tuple[str, str, str]] = []  # (url, year_str, session_name)
    other_urls: List[str] = []
    seen = set()

    for href in HREF_RE.findall(html):
        href_clean = href.strip()
        if href_clean.startswith("/") or href_clean.startswith(".."):
            continue
        yr, sess_name = _extract_beh_session_year(href_clean)
        if yr is not None and sess_name is not None:
            if from_year <= yr <= to_year:
                abs_url = urllib.parse.urljoin(subject_index_url, href_clean)
                if abs_url not in seen:
                    seen.add(abs_url)
                    session_urls.append((abs_url, str(yr), sess_name))
        elif include_others and href_clean.startswith("others/") and href_clean.endswith(".php"):
            abs_url = urllib.parse.urljoin(subject_index_url, href_clean)
            if abs_url not in seen:
                seen.add(abs_url)
                other_urls.append(abs_url)

    assets: List[PaperAsset] = []
    assets_lock = threading.Lock()

    def scan_session(item: Tuple[str, str, str]) -> None:
        if stop_event and stop_event.is_set():
            return
        sess_url, yr_str, sess_name = item
        sess_html = http_get_text(sess_url, timeout=15, retries=2, allow_404=True)
        if not sess_html:
            return
        sess_html = strip_html_comments(sess_html)
        local_items: List[PaperAsset] = []
        seen_local = set()
        for href in HREF_RE.findall(sess_html):
            h = href.strip()
            if not h or h.startswith("/") or h.startswith("..") or h.startswith("http"):
                if not h.lower().endswith((".pdf", ".zip")):
                    continue
            # Direct pdf/zip links
            if h.lower().endswith((".pdf", ".zip")):
                abs_file = urllib.parse.urljoin(sess_url, h)
                fname = os.path.basename(urllib.parse.urlparse(abs_file).path)
                if fname.lower() in seen_local:
                    continue
                seen_local.add(fname.lower())
                asset = build_asset_from_filename(
                    subject_code, subject_name, fname,
                    fallback_year=yr_str, fallback_session=sess_name,
                    urls=[abs_file], source="bestexamhelp",
                )
                if asset:
                    local_items.append(asset)
                continue

            # BestExamHelp viewer pages like 9708-s24-qp-11.php -> 9708_s24_qp_11.pdf (or .zip for sf)
            if re.match(r"^\d{4}-[mswy]\d{2}-[a-z0-9-]+\.php$", h, re.IGNORECASE):
                viewer_url = urllib.parse.urljoin(sess_url, h)
                stem = h[:-4].replace("-", "_")
                ext = ".zip" if "_sf_" in stem.lower() else ".pdf"
                # Note: some _sf_ files are pdf and some are zip, so add both or viewer fallback!
                candidate_urls = [urllib.parse.urljoin(sess_url, f"{stem}{ext}")]
                if ext == ".zip":
                    candidate_urls.append(urllib.parse.urljoin(sess_url, f"{stem}.pdf"))
                fname = f"{stem}{ext}"
                if fname.lower() in seen_local:
                    continue
                seen_local.add(fname.lower())
                asset = build_asset_from_filename(
                    subject_code, subject_name, fname,
                    fallback_year=yr_str, fallback_session=sess_name,
                    urls=candidate_urls, viewer_urls=[viewer_url], source="bestexamhelp",
                )
                if asset:
                    local_items.append(asset)

        if local_items:
            with assets_lock:
                assets.extend(local_items)

    def scan_other(other_url: str) -> None:
        if stop_event and stop_event.is_set():
            return
        oh = http_get_text(other_url, timeout=15, retries=2, allow_404=True)
        if not oh:
            return
        oh = strip_html_comments(oh)
        found: List[PaperAsset] = []
        seen_o = set()
        for href in HREF_RE.findall(oh):
            h = href.strip()
            if h.lower().endswith((".pdf", ".zip")):
                abs_file = urllib.parse.urljoin(other_url, h)
                fname = os.path.basename(urllib.parse.urlparse(abs_file).path)
                if fname.lower() in seen_o:
                    continue
                seen_o.add(fname.lower())
                asset = build_asset_from_filename(
                    subject_code, subject_name, fname,
                    urls=[abs_file], source="bestexamhelp",
                )
                if asset:
                    # Respect year bounds if file carries a valid year
                    if asset.year.isdigit() and not (from_year <= int(asset.year) <= to_year):
                        continue
                    found.append(asset)
        if found:
            with assets_lock:
                assets.extend(found)

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futures = [pool.submit(scan_session, it) for it in session_urls]
        futures.extend(pool.submit(scan_other, ou) for ou in other_urls)
        for fut in concurrent.futures.as_completed(futures):
            try:
                fut.result()
            except Exception:
                pass

    return assets


# ---------------------------------------------------------------------------
# Source 2: PapaCambridge (full archive 2001–present, dynamically resolved slugs)
# ---------------------------------------------------------------------------

def _normalize_papacambridge_url(raw_href: str) -> str:
    h = raw_href.strip().split("#")[0]
    if not h:
        return ""
    lower = h.lower()
    if lower.startswith(("whatsapp:", "mailto:", "javascript:", "tel:")):
        return ""
    if lower.startswith(("http://", "https://")):
        # Fix PapaCambridge's own duplicated /papers/caie/papers/caie/ bug
        h = re.sub(r"(/papers/caie)+/papers/caie/", "/papers/caie/", h)
        return h
    h = h.lstrip("/")
    h = re.sub(r"^(?:papers/caie/)+", "papers/caie/", h)
    return f"{PAPACAMBRIDGE_ORIGIN}/{h}"


def discover_papacambridge_subjects() -> Dict[str, str]:
    html = http_get_text(PAPACAMBRIDGE_INDEX, timeout=25, retries=3)
    if not html:
        return {}
    html = strip_html_comments(html)
    mapping: Dict[str, str] = {}
    for href in HREF_RE.findall(html):
        if "as-and-a-level-" not in href:
            continue
        norm = _normalize_papacambridge_url(href)
        if not norm or "/papers/caie/as-and-a-level-" not in norm:
            continue
        matches = re.findall(r"(\d{4})(?:$|[-/])", norm)
        if matches:
            code = next((c for c in reversed(matches) if c in DEFAULT_SUBJECTS), matches[-1])
            # Prefer shortest clean subject root URL if multiple appear
            if code not in mapping or len(norm) < len(mapping[code]):
                mapping[code] = norm
    return mapping


def _extract_pc_session_info(url: str, root_slug: str = "") -> Tuple[Optional[int], str]:
    slug = urllib.parse.urlparse(url).path.lower().rstrip("/").split("/")[-1]
    if root_slug and slug.startswith(root_slug.lower() + "-"):
        slug = slug[len(root_slug) + 1 :]
    ym = re.search(r"(?:^|-)((?:199\d|20[0-3]\d))-([a-z-]+)$", slug)
    if not ym:
        return None, ""
    yr = int(ym.group(1))
    tail = ym.group(2)
    if any(k in tail for k in ("march", "mar", "feb")):
        return yr, "Spring"
    if any(k in tail for k in ("may", "june", "jun")):
        return yr, "Summer"
    if any(k in tail for k in ("oct", "nov")):
        return yr, "Winter"
    if "specimen" in tail or "spec" in tail:
        return yr, "Specimen"
    return yr, "Other"


def _extract_pc_files_from_html(
    html: str,
    page_url: str,
    subject_code: str,
    subject_name: str,
    fallback_year: str,
    fallback_session: str,
) -> List[PaperAsset]:
    found: List[PaperAsset] = []
    seen = set()

    # 1) download_file.php?files=<encoded direct url>
    for encoded in PC_DOWNLOAD_RE.findall(html):
        direct_url = urllib.parse.unquote(encoded).strip()
        if not direct_url:
            continue
        if not direct_url.startswith("http"):
            direct_url = urllib.parse.urljoin(PAPACAMBRIDGE_ORIGIN + "/", direct_url.lstrip("/"))
        wrapper_url = f"{PAPACAMBRIDGE_ORIGIN}/download_file.php?files={encoded}"
        fname = os.path.basename(urllib.parse.urlparse(direct_url).path)
        if not fname or fname.lower() in seen:
            continue
        seen.add(fname.lower())
        asset = build_asset_from_filename(
            subject_code,
            subject_name,
            fname,
            fallback_year=fallback_year,
            fallback_session=fallback_session,
            urls=[direct_url, wrapper_url],
            source="papacambridge",
        )
        if asset:
            found.append(asset)

    # 2) Direct href links to .pdf / .zip files on PapaCambridge
    for href in HREF_RE.findall(html):
        clean = href.strip()
        if clean.lower().endswith((".pdf", ".zip")):
            abs_u = _normalize_papacambridge_url(clean) if not clean.startswith("http") else clean
            fname = os.path.basename(urllib.parse.urlparse(abs_u).path)
            if not fname or fname.lower() in seen:
                continue
            seen.add(fname.lower())
            asset = build_asset_from_filename(
                subject_code,
                subject_name,
                fname,
                fallback_year=fallback_year,
                fallback_session=fallback_session,
                urls=[abs_u],
                source="papacambridge",
            )
            if asset:
                found.append(asset)

    return found


def scrape_papacambridge_subject(
    subject_code: str,
    subject_name: str,
    subject_url: str,
    from_year: int,
    to_year: int,
    include_others: bool = True,
    stop_event: Optional[threading.Event] = None,
) -> List[PaperAsset]:
    html = http_get_text(subject_url, timeout=25, retries=3, allow_404=True)
    if not html:
        return []

    root_slug = urllib.parse.urlparse(subject_url).path.rstrip("/").split("/")[-1]
    assets: List[PaperAsset] = []
    assets.extend(
        _extract_pc_files_from_html(html, subject_url, subject_code, subject_name, "", "")
    )

    subpages: List[Tuple[str, str, str]] = []
    seen_urls = {subject_url}
    skip_markers = ("solved-past-papers", "topical-past-papers", "/product/")

    for href in HREF_RE.findall(html):
        if "as-and-a-level-" not in href:
            continue
        if any(sk in href.lower() for sk in skip_markers):
            continue
        norm = _normalize_papacambridge_url(href)
        if not norm or norm in seen_urls:
            continue
        norm_slug = urllib.parse.urlparse(norm).path.rstrip("/").split("/")[-1]
        if not norm_slug.startswith(root_slug + "-"):
            continue
        yr, sess_name = _extract_pc_session_info(norm, root_slug=root_slug)
        if yr is not None:
            if not (from_year <= yr <= to_year):
                continue
            seen_urls.add(norm)
            subpages.append((norm, str(yr), sess_name))
        elif include_others and any(k in norm_slug for k in ("other", "specimen", "syllabus", "resource")):
            seen_urls.add(norm)
            subpages.append((norm, "", "Other"))

    assets_lock = threading.Lock()

    def scan_pc_page(item: Tuple[str, str, str]) -> None:
        if stop_event and stop_event.is_set():
            return
        page_url, yr_str, sess_name = item
        try:
            ph = http_get_text(page_url, timeout=25, retries=3, allow_404=True, referer=subject_url)
        except Exception:
            return
        if not ph:
            return
        extracted = _extract_pc_files_from_html(
            ph, page_url, subject_code, subject_name, yr_str, sess_name
        )
        if extracted:
            with assets_lock:
                assets.extend(extracted)

    # Keep PapaCambridge discovery polite (2 threads) to avoid rate-limit timeouts
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(scan_pc_page, sp) for sp in subpages]
        for fut in concurrent.futures.as_completed(futures):
            try:
                fut.result()
            except Exception:
                pass

    return assets


# ---------------------------------------------------------------------------
# Unified Orchestrator
# ---------------------------------------------------------------------------

def resolve_viewer_urls_if_needed(asset: PaperAsset) -> List[str]:
    """If direct URLs fail, scrape BestExamHelp viewer pages to find exact .pdf/.zip link."""
    discovered: List[str] = []
    for v_url in asset.viewer_urls:
        try:
            vh = http_get_text(v_url, timeout=15, retries=2, allow_404=True)
        except Exception:
            vh = None
        if not vh:
            continue
        for href in HREF_RE.findall(vh):
            if href.lower().endswith((".pdf", ".zip")):
                abs_f = urllib.parse.urljoin(v_url, href)
                if abs_f not in discovered and abs_f not in asset.urls:
                    discovered.append(abs_f)
    return discovered


def download_single_asset(
    asset: PaperAsset,
    dest_root: Path,
    overwrite: bool = False,
    retries_per_url: int = 2,
) -> Tuple[str, Path, str]:
    """Returns ('skipped'|'saved'|'failed', dest_path, message)."""
    rel = asset.relative_path()
    target = (dest_root / rel).resolve()
    root_resolved = dest_root.resolve()
    if root_resolved not in target.parents:
        return "failed", target, "blocked unsafe path traversal"

    ext = target.suffix.lower()
    if not overwrite and target.is_file() and validate_file_bytes(target, ext):
        return "skipped", target, "already exists"

    candidate_urls = list(asset.urls)
    tried = set()

    def attempt_urls(urls_to_try: Sequence[str]) -> Optional[Tuple[bool, str]]:
        last_reason = "no URLs available"
        for url in urls_to_try:
            if url in tried:
                continue
            tried.add(url)
            for attempt in range(retries_per_url):
                ok, reason = download_binary(url, target)
                if ok:
                    return True, url
                last_reason = reason
                if reason == "HTTP 404":
                    break
                if attempt < retries_per_url - 1:
                    time.sleep(0.8 * (attempt + 1) + random.uniform(0.05, 0.35))
        return False, last_reason

    ok_res = attempt_urls(candidate_urls)
    if ok_res and ok_res[0]:
        return "saved", target, ok_res[1]

    # Fallback: resolve BestExamHelp viewer pages if direct guess failed (e.g. .zip vs .pdf)
    if asset.viewer_urls:
        extra_urls = resolve_viewer_urls_if_needed(asset)
        if extra_urls:
            # Update target filename extension if viewer pointed to a different extension (.zip vs .pdf)
            first_ext = os.path.splitext(urllib.parse.urlparse(extra_urls[0]).path)[1].lower()
            if first_ext and first_ext != target.suffix.lower():
                target = target.with_suffix(first_ext)
                if not overwrite and target.is_file() and validate_file_bytes(target, first_ext):
                    return "skipped", target, "already exists"
            ok_res2 = attempt_urls(extra_urls)
            if ok_res2 and ok_res2[0]:
                return "saved", target, ok_res2[1]
            return "failed", target, ok_res2[1] if ok_res2 else "viewer resolution failed"

    return "failed", target, ok_res[1] if ok_res else "download failed"


def discover_all_assets(
    subject_codes: Sequence[str],
    from_year: int,
    to_year: int,
    allowed_types: Optional[set[str]],
    sources: Sequence[str],
    log_cb: Callable[[str], None] = safe_log,
    stop_event: Optional[threading.Event] = None,
) -> List[PaperAsset]:
    use_beh = "bestexamhelp" in sources
    use_pc = "papacambridge" in sources

    beh_map: Dict[str, str] = {}
    pc_map: Dict[str, str] = {}

    if use_beh:
        log_cb("[*] Indexing subjects on BestExamHelp...")
        try:
            beh_map = discover_bestexamhelp_subjects()
            log_cb(f"    Found {len(beh_map)} A-Level subjects on BestExamHelp.")
        except Exception as e:
            log_cb(f"[!] BestExamHelp subject index warning: {e}")

    if use_pc:
        log_cb("[*] Indexing subjects on PapaCambridge...")
        try:
            pc_map = discover_papacambridge_subjects()
            log_cb(f"    Found {len(pc_map)} A-Level subjects on PapaCambridge.")
        except Exception as e:
            log_cb(f"[!] PapaCambridge subject index warning: {e}")

    merged: Dict[Tuple[str, str], PaperAsset] = {}

    for code in subject_codes:
        if stop_event and stop_event.is_set():
            break
        subj_name = DEFAULT_SUBJECTS.get(code, f"Subject_{code}")
        per_subj: Dict[Tuple[str, str], PaperAsset] = {}

        if use_beh and code in beh_map:
            log_cb(f"[*] Scanning {code} {subj_name} on BestExamHelp ({from_year}-{to_year})...")
            beh_assets = scrape_bestexamhelp_subject(
                code, subj_name, beh_map[code], from_year, to_year, stop_event=stop_event
            )
            for a in beh_assets:
                k = a.dedup_key()
                if k in per_subj:
                    per_subj[k].merge_from(a)
                else:
                    per_subj[k] = a
            log_cb(f"    BestExamHelp matched {len(per_subj)} files for {code}.")

        # Always check PapaCambridge too when enabled so pre-2010 & any missing files are included
        if use_pc and code in pc_map:
            if stop_event and stop_event.is_set():
                break
            log_cb(f"[*] Scanning {code} {subj_name} on PapaCambridge ({from_year}-{to_year})...")
            pc_assets = scrape_papacambridge_subject(
                code, subj_name, pc_map[code], from_year, to_year, stop_event=stop_event
            )
            added_new = 0
            added_mirrors = 0
            for a in pc_assets:
                k = a.dedup_key()
                if k in per_subj:
                    per_subj[k].merge_from(a)
                    added_mirrors += 1
                else:
                    per_subj[k] = a
                    added_new += 1
            log_cb(
                f"    PapaCambridge added {added_new} additional files and {added_mirrors} mirror backups for {code}."
            )
        elif use_pc and code not in pc_map and code not in beh_map:
            log_cb(f"[!] Subject {code} was not found on either source.")

        for k, asset in per_subj.items():
            if allowed_types is not None and "all" not in allowed_types:
                if asset.doc_type not in allowed_types:
                    continue
            if asset.year.isdigit() and not (from_year <= int(asset.year) <= to_year):
                continue
            if k in merged:
                merged[k].merge_from(asset)
            else:
                merged[k] = asset

    results = sorted(
        merged.values(),
        key=lambda a: (a.subject_code, a.year, a.session, a.doc_folder, a.filename),
    )
    return results


def run_download_job(
    subject_codes: Sequence[str],
    dest_dir: Path,
    from_year: int = 2006,
    to_year: int = 2026,
    allowed_types: Optional[set[str]] = None,
    sources: Sequence[str] = ("bestexamhelp", "papacambridge"),
    workers: int = 8,
    overwrite: bool = False,
    dry_run: bool = False,
    log_cb: Callable[[str], None] = safe_log,
    progress_cb: Optional[Callable[[int, int, int, int, int], None]] = None,
    stop_event: Optional[threading.Event] = None,
) -> Dict[str, object]:
    start_ts = time.time()
    assets = discover_all_assets(
        subject_codes=subject_codes,
        from_year=from_year,
        to_year=to_year,
        allowed_types=allowed_types,
        sources=sources,
        log_cb=log_cb,
        stop_event=stop_event,
    )

    total = len(assets)
    log_cb(f"\n[+] Discovered {total} unique files across {len(subject_codes)} subject(s).")
    if total == 0 or (stop_event and stop_event.is_set()):
        return {
            "total": total,
            "saved": 0,
            "skipped": 0,
            "failed": 0,
            "failures": [],
            "elapsed_sec": round(time.time() - start_ts, 2),
        }

    if dry_run:
        log_cb("\n[DRY RUN] Sample destination tree (first 35 paths):")
        for a in assets[:35]:
            log_cb(f"  {dest_dir / a.relative_path()}  <-- [{', '.join(a.sources)}]")
        if total > 35:
            log_cb(f"  ... and {total - 35} more files.")
        return {
            "total": total,
            "saved": 0,
            "skipped": 0,
            "failed": 0,
            "failures": [],
            "elapsed_sec": round(time.time() - start_ts, 2),
        }

    dest_dir.mkdir(parents=True, exist_ok=True)
    saved = 0
    skipped = 0
    failed = 0
    done = 0
    failures: List[Dict[str, object]] = []
    stats_lock = threading.Lock()

    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        future_map = {}
        for a in assets:
            if stop_event and stop_event.is_set():
                break
            fut = pool.submit(download_single_asset, a, dest_dir, overwrite)
            future_map[fut] = a

        for fut in concurrent.futures.as_completed(future_map):
            asset = future_map[fut]
            try:
                status, path_out, detail = fut.result()
            except Exception as exc:
                status, path_out, detail = "failed", dest_dir / asset.relative_path(), str(exc)

            with stats_lock:
                done += 1
                if status == "saved":
                    saved += 1
                    log_cb(f"[+] Saved: {asset.relative_path()}")
                elif status == "skipped":
                    skipped += 1
                else:
                    failed += 1
                    failures.append(
                        {
                            "file": str(asset.relative_path()),
                            "urls": asset.urls,
                            "error": detail,
                        }
                    )
                    log_cb(f"[!] Failed: {asset.relative_path()} ({detail})")

                if progress_cb:
                    progress_cb(done, total, saved, skipped, failed)

            if stop_event and stop_event.is_set():
                for pending in future_map:
                    pending.cancel()
                break

    if failures:
        report_path = dest_dir / "download_failures.json"
        try:
            report_path.write_text(json.dumps(failures, indent=2), encoding="utf-8")
            log_cb(f"\n[!] Wrote {len(failures)} failure details to {report_path}")
        except OSError:
            pass

    elapsed = round(time.time() - start_ts, 2)
    log_cb(
        f"\n[=] Done in {elapsed}s | Total: {total} | Saved: {saved} | Skipped existing: {skipped} | Failed: {failed}"
    )
    return {
        "total": total,
        "saved": saved,
        "skipped": skipped,
        "failed": failed,
        "failures": failures,
        "elapsed_sec": elapsed,
    }


# ---------------------------------------------------------------------------
# Optional Tkinter Desktop GUI (--gui)
# ---------------------------------------------------------------------------

def launch_gui(default_dest: str) -> None:
    try:
        import tkinter as tk
        from tkinter import filedialog, messagebox, scrolledtext, ttk
    except ImportError as exc:
        print(
            f"Tkinter is not available in this Python environment ({exc}). Run CLI mode instead.",
            file=sys.stderr,
        )
        sys.exit(2)

    root = tk.Tk()
    root.title("A-Level Past Paper Downloader")
    root.geometry("920x680")
    root.configure(bg="#14171D")

    stop_event = threading.Event()
    worker_thread: Optional[threading.Thread] = None

    style = ttk.Style()
    style.theme_use("clam")

    top_frame = tk.Frame(root, bg="#14171D", padx=16, pady=12)
    top_frame.pack(fill="x")
    tk.Label(
        top_frame,
        text="A-Level Past Paper Downloader",
        font=("Segoe UI", 16, "bold"),
        fg="#F5F5F4",
        bg="#14171D",
    ).pack(anchor="w")
    tk.Label(
        top_frame,
        text="MULTI-SOURCE ENGINE (BESTEXAMHELP + PAPACAMBRIDGE)",
        font=("Segoe UI", 9, "bold"),
        fg="#34D399",
        bg="#14171D",
    ).pack(anchor="w")

    main = tk.Frame(root, bg="#14171D", padx=16, pady=6)
    main.pack(fill="both", expand=True)
    main.columnconfigure(0, weight=1)
    main.columnconfigure(1, weight=1)

    # Subjects panel
    left = tk.LabelFrame(main, text="Select Subjects", fg="#E7E5E4", bg="#1C2028", padx=10, pady=10)
    left.grid(row=0, column=0, sticky="nsew", padx=(0, 8))

    subj_vars: Dict[str, tk.BooleanVar] = {}
    for code, name in DEFAULT_SUBJECTS.items():
        var = tk.BooleanVar(value=True)
        subj_vars[code] = var
        cb = tk.Checkbutton(
            left,
            text=f"{code}  {name.replace('_', ' ')}",
            variable=var,
            fg="#F5F5F4",
            bg="#1C2028",
            selectcolor="#0D1015",
            activebackground="#1C2028",
            activeforeground="#FFFFFF",
            anchor="w",
        )
        cb.pack(fill="x", pady=2)

    # Config panel
    right = tk.LabelFrame(main, text="Download Configuration", fg="#E7E5E4", bg="#1C2028", padx=10, pady=10)
    right.grid(row=0, column=1, sticky="nsew", padx=(8, 0))

    yr_row = tk.Frame(right, bg="#1C2028")
    yr_row.pack(fill="x", pady=(0, 10))
    tk.Label(yr_row, text="From:", fg="#D6D3D1", bg="#1C2028").pack(side="left")
    from_var = tk.StringVar(value="2006")
    tk.Spinbox(yr_row, from_=2001, to=2027, textvariable=from_var, width=6).pack(side="left", padx=(4, 14))
    tk.Label(yr_row, text="To:", fg="#D6D3D1", bg="#1C2028").pack(side="left")
    to_var = tk.StringVar(value="2026")
    tk.Spinbox(yr_row, from_=2001, to=2027, textvariable=to_var, width=6).pack(side="left", padx=4)

    doc_types_meta = [
        ("qp", "Question Papers (qp)"),
        ("ms", "Mark Schemes (ms)"),
        ("er", "Examiner Reports (er)"),
        ("gt", "Grade Thresholds (gt)"),
        ("ci", "Confidential Instructions (ci)"),
        ("in", "Inserts (in)"),
        ("sf", "Source Files (sf)"),
        ("sy", "Syllabuses (sy)"),
    ]
    type_vars: Dict[str, tk.BooleanVar] = {}
    for key, label in doc_types_meta:
        v = tk.BooleanVar(value=True)
        type_vars[key] = v
        tk.Checkbutton(
            right,
            text=label,
            variable=v,
            fg="#F5F5F4",
            bg="#1C2028",
            selectcolor="#0D1015",
            activebackground="#1C2028",
            activeforeground="#FFFFFF",
            anchor="w",
        ).pack(fill="x", pady=1)

    tk.Label(right, text="Save Destination:", fg="#D6D3D1", bg="#1C2028").pack(anchor="w", pady=(10, 2))
    dest_row = tk.Frame(right, bg="#1C2028")
    dest_row.pack(fill="x")
    dest_var = tk.StringVar(value=default_dest)
    tk.Entry(dest_row, textvariable=dest_var).pack(side="left", fill="x", expand=True)

    def browse_dest() -> None:
        picked = filedialog.askdirectory(initialdir=dest_var.get() or ".")
        if picked:
            dest_var.set(picked)

    tk.Button(dest_row, text="Browse", command=browse_dest).pack(side="left", padx=(6, 0))

    # Controls + counters
    ctrl = tk.Frame(root, bg="#14171D", padx=16, pady=8)
    ctrl.pack(fill="x")

    start_btn = tk.Button(ctrl, text="START DOWNLOAD", bg="#10B981", fg="#052E16", font=("Segoe UI", 10, "bold"), padx=14, pady=6)
    stop_btn = tk.Button(ctrl, text="STOP", bg="#EF4444", fg="#FFFFFF", font=("Segoe UI", 10, "bold"), padx=14, pady=6, state="disabled")
    start_btn.pack(side="left")
    stop_btn.pack(side="left", padx=(8, 0))

    status_var = tk.StringVar(value="Saved: 0   Skipped: 0   Failed: 0   Queued: 0")
    tk.Label(ctrl, textvariable=status_var, fg="#E7E5E4", bg="#14171D", font=("Consolas", 10)).pack(side="right")

    pbar = ttk.Progressbar(root, mode="determinate")
    pbar.pack(fill="x", padx=16, pady=(0, 8))

    log_box = scrolledtext.ScrolledText(root, height=13, bg="#0D1015", fg="#34D399", font=("Consolas", 9))
    log_box.pack(fill="both", expand=True, padx=16, pady=(0, 14))

    def append_log(line: str) -> None:
        root.after(0, lambda: (log_box.insert("end", line + "\n"), log_box.see("end")))

    def on_progress(done: int, total: int, saved: int, skipped: int, failed: int) -> None:
        def _upd() -> None:
            pbar["maximum"] = max(1, total)
            pbar["value"] = done
            queued = max(0, total - done)
            status_var.set(f"Saved: {saved}   Skipped: {skipped}   Failed: {failed}   Queued: {queued}")

        root.after(0, _upd)

    def start_job() -> None:
        nonlocal worker_thread
        selected_codes = [c for c, v in subj_vars.items() if v.get()]
        if not selected_codes:
            messagebox.showwarning("No subjects", "Select at least one subject.")
            return
        selected_types = {k for k, v in type_vars.items() if v.get()}
        if not selected_types:
            messagebox.showwarning("No document types", "Select at least one document type.")
            return
        try:
            fy = int(from_var.get())
            ty = int(to_var.get())
        except ValueError:
            messagebox.showerror("Invalid years", "Enter valid numeric start and end years.")
            return

        stop_event.clear()
        pbar["value"] = 0
        log_box.delete("1.0", "end")
        start_btn.config(state="disabled")
        stop_btn.config(state="normal")

        def worker() -> None:
            try:
                run_download_job(
                    subject_codes=selected_codes,
                    dest_dir=Path(dest_var.get()),
                    from_year=min(fy, ty),
                    to_year=max(fy, ty),
                    allowed_types=selected_types,
                    log_cb=append_log,
                    progress_cb=on_progress,
                    stop_event=stop_event,
                )
            finally:
                root.after(0, lambda: (start_btn.config(state="normal"), stop_btn.config(state="disabled")))

        worker_thread = threading.Thread(target=worker, daemon=True)
        worker_thread.start()

    def stop_job() -> None:
        stop_event.set()
        append_log("[!] Stopping download...")

    start_btn.config(command=start_job)
    stop_btn.config(command=stop_job)
    root.mainloop()


# ---------------------------------------------------------------------------
# CLI Entry Point
# ---------------------------------------------------------------------------

def parse_args(argv: Optional[Sequence[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Download Cambridge AS & A-Level past papers into <Subject>/<Year>/<Session>/<Type>/",
    )
    parser.add_argument(
        "--subjects",
        nargs="+",
        default=list(DEFAULT_SUBJECTS.keys()),
        help="4-digit CAIE syllabus codes (default: all 10 active subjects)",
    )
    parser.add_argument(
        "--from-year",
        type=int,
        default=2006,
        help="Earliest exam year to fetch (default: 2006)",
    )
    parser.add_argument(
        "--to-year",
        type=int,
        default=2026,
        help="Latest exam year to fetch (default: 2026)",
    )
    parser.add_argument(
        "--types",
        nargs="+",
        default=["all"],
        help=f"Document types to download: all or subset of {', '.join(SUPPORTED_TYPE_FILTERS)} (default: all)",
    )
    parser.add_argument(
        "--sources",
        nargs="+",
        choices=["bestexamhelp", "papacambridge"],
        default=["bestexamhelp", "papacambridge"],
        help="Sources to scrape and mirror-fallback across (default: bestexamhelp papacambridge)",
    )
    parser.add_argument(
        "--dest",
        default="resources/Alevel",
        help="Destination root directory (default: resources/Alevel)",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=8,
        help="Concurrent file download workers (default: 8)",
    )
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Re-download files even if valid copies already exist locally",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Discover papers and print planned directory tree without downloading files",
    )
    parser.add_argument(
        "--gui",
        action="store_true",
        help="Launch optional desktop GUI",
    )
    return parser.parse_args(argv)


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = parse_args(argv)
    if args.gui:
        launch_gui(args.dest)
        return 0

    raw_codes: List[str] = []
    for item in args.subjects:
        for part in item.split(","):
            code = part.strip()
            if code:
                raw_codes.append(code)
    subject_codes = list(dict.fromkeys(raw_codes))

    raw_types = {t.strip().lower() for item in args.types for t in item.split(",") if t.strip()}
    allowed_types = None if "all" in raw_types or not raw_types else raw_types

    from_y = min(args.from_year, args.to_year)
    to_y = max(args.from_year, args.to_year)

    res = run_download_job(
        subject_codes=subject_codes,
        dest_dir=Path(args.dest),
        from_year=from_y,
        to_year=to_y,
        allowed_types=allowed_types,
        sources=args.sources,
        workers=args.workers,
        overwrite=args.overwrite,
        dry_run=args.dry_run,
    )
    return 0 if int(res["failed"]) == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
