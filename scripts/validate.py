#!/usr/bin/env python3
"""Zero-dependency validation & test suite for OurStory.

Checks:
  1. data/bytes.json schema, unique kebab-case IDs, valid 3-pill values, plain-text cleanliness
  2. DOM ID parity between frontend/js/**/*.js getElementById() calls and frontend/index.html
  3. Frontend security checks (zero innerHTML / unsafe sinks / inline styles/handlers / CDN scripts / native dialogs)
  4. ES module import integrity & syntax check (via macOS jsc or node)
  5. In-memory HTTP security & full CRUD tests for both Bytes API and NoteMaker SQLite API
"""

from __future__ import annotations

from collections import Counter
import io
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend"
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{3,8}$")
REQUIRED_BYTE_KEYS = {"id", "question", "explanation", "period", "subPeriod", "theme"}
ALLOWED_BYTE_KEYS = REQUIRED_BYTE_KEYS | {"dateLabel"}
UNSAFE_JS_RE = re.compile(
    r"\.(?:innerHTML|outerHTML)\b"
    r"|\binsertAdjacentHTML\s*\("
    r"|\bdocument\.write\s*\("
    r"|\beval\s*\("
    r"|\bnew\s+Function\s*\("
    r"|\bwindow\.(?:alert|confirm|prompt)\s*\("
)
MACOS_JSC = Path("/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc")


def validate_bytes_dataset(errors: list[str], warnings: list[str]) -> None:
    data_path = ROOT / "data" / "bytes.json"
    try:
        payload = json.loads(data_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        errors.append(f"Failed to parse data/bytes.json: {exc}")
        return

    meta = payload.get("meta")
    items = payload.get("bytes")
    if not isinstance(meta, dict) or not isinstance(items, list):
        errors.append("data/bytes.json must contain 'meta' object and 'bytes' array")
        return

    valid_periods: set[str] = set()
    for period in meta.get("periods", []):
        pid = period.get("id")
        if not pid or pid in valid_periods:
            errors.append(f"Invalid or duplicate period id: {pid!r}")
        valid_periods.add(pid)
        if not HEX_COLOR_RE.match(str(period.get("accent", ""))):
            errors.append(f"Invalid hex accent for period {pid!r}")

    configured_subs = list(meta.get("subPeriods", []))
    configured_themes = list(meta.get("themes", []))
    seen_ids: set[str] = set()

    for idx, item in enumerate(items, 1):
        if not isinstance(item, dict):
            errors.append(f"Byte #{idx} is not an object")
            continue
        bid = item.get("id", "")
        if not isinstance(bid, str) or not SLUG_RE.match(bid):
            errors.append(f"Byte #{idx} invalid slug id: {bid!r}")
        elif bid in seen_ids:
            errors.append(f"Duplicate byte id: {bid!r}")
        seen_ids.add(bid)

        keys = set(item.keys())
        missing = REQUIRED_BYTE_KEYS - keys
        extra = keys - ALLOWED_BYTE_KEYS
        if missing:
            errors.append(f"{bid}: missing required keys {sorted(missing)}")
        if extra:
            errors.append(f"{bid}: unexpected keys {sorted(extra)}")
        if item.get("period") not in valid_periods:
            errors.append(f"{bid}: invalid period {item.get('period')!r}")
        if not str(item.get("subPeriod", "")).strip():
            errors.append(f"{bid}: empty subPeriod")
        elif item["subPeriod"] not in configured_subs:
            warnings.append(f"{bid}: subPeriod {item['subPeriod']!r} not in meta.subPeriods")
        if not str(item.get("theme", "")).strip():
            errors.append(f"{bid}: empty theme")
        elif item["theme"] not in configured_themes:
            warnings.append(f"{bid}: theme {item['theme']!r} not in meta.themes")

        q = str(item.get("question", "")).strip()
        exp = str(item.get("explanation", "")).strip()
        if not q or not exp:
            errors.append(f"{bid}: empty question or explanation")
        if "*" in q or "*" in exp:
            errors.append(f"{bid}: raw markdown '*' found in plain-text field")

    period_counts = dict(Counter(b.get("period") for b in items if isinstance(b, dict)))
    print(f"[bytes] {len(items)} bytes | periods={period_counts}")


def validate_frontend(errors: list[str], warnings: list[str]) -> None:
    html_path = FRONTEND / "index.html"
    html = html_path.read_text(encoding="utf-8")
    html_ids = set(re.findall(r'\bid="([^"]+)"', html))

    if re.search(r"\sstyle=", html, re.I):
        errors.append("frontend/index.html contains inline style= attribute (violates strict CSP)")
    if re.search(r"\son[a-z]+=", html, re.I):
        errors.append("frontend/index.html contains inline on*= event handler")
    if re.search(r'<script[^>]+src="https?://', html, re.I):
        errors.append("frontend/index.html loads an external remote script tag")

    css_refs = re.findall(r'<link[^>]+href="([^"]+\.css)"', html)
    for href in css_refs:
        if href.startswith(("http://", "https://")):
            continue
        if not (FRONTEND / href).is_file():
            errors.append(f"Missing stylesheet referenced in index.html: {href}")

    js_files = sorted((FRONTEND / "js").rglob("*.js"))
    if not js_files:
        errors.append("No JS modules found under frontend/js/")
        return

    referenced_ids: set[str] = set()
    for js_file in js_files:
        src = js_file.read_text(encoding="utf-8")
        rel = js_file.relative_to(ROOT)
        referenced_ids.update(re.findall(r'getElementById\("([^"]+)"\)', src))
        for match in UNSAFE_JS_RE.finditer(src):
            errors.append(f"{rel}: unsafe DOM/JS sink {match.group(0)!r}")

        for imp in re.findall(r'from\s+"(\.[^"]+)"', src):
            target = (js_file.parent / imp).resolve()
            if not target.is_file():
                errors.append(f"{rel}: broken relative import {imp!r}")

    missing_ids = sorted(referenced_ids - html_ids)
    if missing_ids:
        errors.append(f"JS references missing HTML IDs: {missing_ids}")
    else:
        print(
            f"[dom]   {len(referenced_ids)}/{len(referenced_ids)} IDs matched | "
            f"{len(js_files)} JS modules | {len(css_refs)} CSS files"
        )

    if MACOS_JSC.is_file():
        for js_file in js_files:
            cmd = [
                str(MACOS_JSC),
                "-e",
                f"checkModuleSyntax(read({json.dumps(str(js_file))}));",
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True)
            if proc.returncode != 0:
                errors.append(
                    f"JS syntax error in {js_file.relative_to(ROOT)}: {proc.stderr or proc.stdout}"
                )
        print(f"[js]    ES module syntax OK via jsc ({len(js_files)} files)")
    elif shutil.which("node"):
        for js_file in js_files:
            proc = subprocess.run(
                ["node", "--check", str(js_file)], capture_output=True, text=True
            )
            if proc.returncode != 0:
                errors.append(
                    f"JS syntax error in {js_file.relative_to(ROOT)}: {proc.stderr or proc.stdout}"
                )
        print(f"[js]    Syntax OK via node ({len(js_files)} files)")
    else:
        warnings.append("Skipped JS syntax check (neither jsc nor node found)")


def validate_backend_and_apis(errors: list[str]) -> None:
    sys.path.insert(0, str(ROOT))
    from backend import app as backend_app  # noqa: PLC0415
    from backend import config  # noqa: PLC0415
    from backend import database  # noqa: PLC0415
    from backend.routes import bytes_api  # noqa: PLC0415

    class MockSocket:
        def __init__(self, raw_request: bytes) -> None:
            self._r = io.BytesIO(raw_request)
            self._w = io.BytesIO()

        def makefile(self, mode: str, *_args: object, **_kwargs: object) -> io.BytesIO:
            return self._r if "r" in mode else self._w

        def sendall(self, data: bytes) -> None:
            self._w.write(data)

        def close(self) -> None:
            pass

    class QuietHandler(backend_app.OurStoryRequestHandler):
        def log_message(self, format: str, *args: object) -> None:  # noqa: A002
            pass

    def req(
        method: str,
        path: str,
        *,
        body: bytes | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[int, dict[str, str], bytes]:
        hdrs = {"Host": "127.0.0.1:8080"}
        if body is not None:
            hdrs["Content-Length"] = str(len(body))
        if headers:
            hdrs.update(headers)
        lines = [f"{method} {path} HTTP/1.1"] + [f"{k}: {v}" for k, v in hdrs.items()]
        raw_req = ("\r\n".join(lines) + "\r\n\r\n").encode("utf-8") + (body or b"")
        sock = MockSocket(raw_req)
        QuietHandler(sock, ("127.0.0.1", 55555), None)
        raw_resp = sock._w.getvalue()
        head, _, resp_body = raw_resp.partition(b"\r\n\r\n")
        head_lines = head.decode("utf-8", errors="replace").split("\r\n")
        parts = head_lines[0].split(" ", 2)
        code = int(parts[1]) if len(parts) >= 2 and parts[1].isdigit() else 0
        resp_hdrs: dict[str, str] = {}
        for line in head_lines[1:]:
            if ":" in line:
                k, v = line.split(":", 1)
                resp_hdrs[k.strip().lower()] = v.strip()
        return code, resp_hdrs, resp_body

    # 1. Static assets & security headers
    ok_paths = [
        "/",
        *(f"/css/{p.name}" for p in sorted((FRONTEND / "css").glob("*.css"))),
        *(
            f"/js/{p.relative_to(FRONTEND / 'js').as_posix()}"
            for p in sorted((FRONTEND / "js").rglob("*.js"))
        ),
    ]
    for path in ok_paths:
        code, hdrs, _ = req("GET", path)
        if code != 200:
            errors.append(f"GET {path} returned {code} (expected 200)")
        elif path == "/":
            if "content-security-policy" not in hdrs:
                errors.append("Missing Content-Security-Policy header on /")
            if hdrs.get("x-frame-options") != "DENY":
                errors.append("Missing X-Frame-Options: DENY header on /")
            if hdrs.get("x-content-type-options") != "nosniff":
                errors.append("Missing X-Content-Type-Options: nosniff header on /")

    blocked_paths = [
        "/server.py",
        "/backend/app.py",
        "/data/ourstory.db",
        "/data/bytes.json",
        "/README.md",
        "/.git/HEAD",
        "/../etc/passwd",
        "/../server.py",
    ]
    for path in blocked_paths:
        code, _, _ = req("GET", path)
        if code != 404:
            errors.append(f"GET {path} returned {code} (expected 404)")

    if req("GET", "/favicon.ico")[0] != 204:
        errors.append("GET /favicon.ico did not return 204")
    if req("POST", "/")[0] != 405:
        errors.append("POST / did not return 405")

    # 2. Isolated API security + Bytes CRUD + NoteMaker SQLite CRUD tests
    orig_db = database.get_database_path()
    orig_bytes = bytes_api.get_bytes_file()
    local_json = {
        "Content-Type": "application/json",
        "X-OurStory-Client": "local",
        "Origin": "http://127.0.0.1:8080",
    }
    local_mut = {"X-OurStory-Client": "local", "Origin": "http://127.0.0.1:8080"}

    try:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            database.set_database_path(tmp / "test.db")
            database.ensure_database_ready()

            test_bytes_path = tmp / "bytes.json"
            shutil.copy(orig_bytes, test_bytes_path)
            bytes_api.set_bytes_file(test_bytes_path)

            # Security guard checks
            if req("POST", "/api/folders", body=b'{"name":"X"}', headers={"Content-Type": "application/json"})[0] != 403:
                errors.append("API allowed POST without X-OurStory-Client header")
            if req("POST", "/api/folders", body=b'{"name":"X"}', headers={**local_json, "Host": "evil.example"})[0] != 403:
                errors.append("API allowed spoofed Host header")
            if req("POST", "/api/folders", body=b'{"name":"X"}', headers={**local_json, "Origin": "https://evil.example"})[0] != 403:
                errors.append("API allowed cross-origin Origin header")
            if req("POST", "/api/folders", body=b"", headers={**local_json, "Content-Length": str(config.MAX_API_BODY_BYTES + 1)})[0] != 413:
                errors.append("API did not reject oversized payload with 413")

            # Bytes API CRUD
            code, _, raw = req("GET", "/api/bytes")
            if code != 200 or len(json.loads(raw)["bytes"]) < 1:
                errors.append(f"GET /api/bytes failed: {code}")

            code, _, raw = req(
                "POST",
                "/api/bytes",
                body=json.dumps({
                    "question": "Why are stepwells called baolis in northern India?",
                    "explanation": "Stepwells stored monsoon groundwater for dry months across western and northern India.",
                    "period": "medieval",
                    "subPeriod": "Rajput",
                    "theme": "Science",
                    "dateLabel": "~11th – 16th c. CE",
                }).encode("utf-8"),
                headers=local_json,
            )
            if code != 201:
                errors.append(f"POST /api/bytes failed with {code}")
            else:
                new_id = json.loads(raw)["byte"]["id"]
                code, _, _ = req(
                    "PUT",
                    f"/api/bytes/{new_id}",
                    body=json.dumps({
                        "question": "Why were baoli stepwells built so deep?",
                        "explanation": "Updated plain-text explanation.",
                        "period": "medieval",
                        "subPeriod": "Rajput",
                        "theme": "Culture",
                    }).encode("utf-8"),
                    headers=local_json,
                )
                if code != 200:
                    errors.append(f"PUT /api/bytes/{new_id} failed with {code}")

                code, _, _ = req("DELETE", f"/api/bytes/{new_id}", headers=local_mut)
                if code != 200:
                    errors.append(f"DELETE /api/bytes/{new_id} failed with {code}")

            # NoteMaker SQLite CRUD: Folders -> Projects -> Extract -> Reorder -> Tags (depth 4) -> Notes Tree
            code, _, raw = req("POST", "/api/folders", body=b'{"name":"Ancient India"}', headers=local_json)
            if code != 201:
                errors.append(f"POST /api/folders failed: {code}")
                return
            folder_id = json.loads(raw)["id"]

            # Self-parent cycle rejection
            if req("PUT", f"/api/folders/{folder_id}", body=json.dumps({"parent_id": folder_id}).encode(), headers=local_json)[0] != 400:
                errors.append("Folder self-parent cycle was not rejected")

            code, _, raw = req("POST", "/api/projects", body=json.dumps({"name": "Vedic Age", "folder_id": folder_id}).encode(), headers=local_json)
            if code != 201:
                errors.append(f"POST /api/projects failed: {code}")
                return
            proj_id = json.loads(raw)["id"]

            # Chapter extraction (must skip # headings and assign non-null sequential order_idx)
            chapter = "# Chapter 1\n\nFirst paragraph on Rigveda.\n\nSecond paragraph on Sabha and Samiti."
            code, _, raw = req(
                "POST",
                "/api/paragraphs/extract_content",
                body=json.dumps({"project_id": proj_id, "content": chapter}).encode(),
                headers=local_json,
            )
            if code != 201 or json.loads(raw)["count"] != 2:
                errors.append(f"POST /api/paragraphs/extract_content failed: {code}")

            _, _, raw = req("GET", f"/api/paragraphs?project_id={proj_id}")
            paras = json.loads(raw)
            if len(paras) != 2 or paras[0]["order_idx"] is None or paras[1]["order_idx"] is None:
                errors.append("Extracted paragraphs missing valid order_idx")
            else:
                p1, p2 = paras[0]["id"], paras[1]["id"]
                if req("POST", "/api/paragraphs/reorder", body=json.dumps({"paragraph_id": p2, "direction": "up"}).encode(), headers=local_json)[0] != 200:
                    errors.append("POST /api/paragraphs/reorder failed")
                _, _, raw_after = req("GET", f"/api/paragraphs?project_id={proj_id}")
                if json.loads(raw_after)[0]["id"] != p2:
                    errors.append("Paragraph reorder did not swap positions")

                # Bookmark paragraph
                if req("PUT", f"/api/projects/{proj_id}", body=json.dumps({"bookmarked_paragraph_id": p1}).encode(), headers=local_json)[0] != 200:
                    errors.append("Setting project bookmark failed")

                # 4-level tag hierarchy + 5th level rejection + invalid color rejection
                parent_id = None
                tag_ids = []
                for lvl in range(1, 5):
                    c, _, r = req(
                        "POST",
                        "/api/tags",
                        body=json.dumps({"name": f"Level {lvl}", "parent_id": parent_id, "project_id": proj_id}).encode(),
                        headers=local_json,
                    )
                    if c != 201:
                        errors.append(f"Creating level {lvl} tag failed with {c}")
                        break
                    parent_id = json.loads(r)["id"]
                    tag_ids.append(parent_id)

                if len(tag_ids) == 4:
                    if req("POST", "/api/tags", body=json.dumps({"name": "Level 5", "parent_id": tag_ids[-1], "project_id": proj_id}).encode(), headers=local_json)[0] != 400:
                        errors.append("Depth 5 tag creation was not rejected")
                    if req("PUT", f"/api/tags/{tag_ids[0]}", body=b'{"color":"invalid-color"}', headers=local_json)[0] != 400:
                        errors.append("Invalid tag color was not rejected")
                    if req("PUT", f"/api/tags/{tag_ids[0]}", body=b'{"color":"green"}', headers=local_json)[0] != 200:
                        errors.append("Valid tag color update failed")

                    if req("POST", f"/api/paragraphs/{p1}/tags", body=json.dumps({"tag_ids": [tag_ids[0], tag_ids[3]]}).encode(), headers=local_json)[0] != 200:
                        errors.append("Applying tags to paragraph failed")

                    code, _, raw_tree = req("GET", f"/api/notes?project_id={proj_id}")
                    tree = json.loads(raw_tree)
                    if code != 200 or len(tree) != 1 or len(tree[0]["paragraphs"]) != 1:
                        errors.append("GET /api/notes did not return expected hierarchical tree")

                    # NoteMaker Tree Ideas CRUD + validation + node enrichment checks
                    if req("POST", "/api/ideas", body=json.dumps({"project_id": proj_id, "node_type": "bogus", "idea_text": "x"}).encode(), headers=local_json)[0] != 400:
                        errors.append("Ideas API allowed invalid node_type")
                    if req("POST", "/api/ideas", body=json.dumps({"project_id": proj_id, "node_type": "tag", "tag_id": 999999, "idea_text": "x"}).encode(), headers=local_json)[0] != 404:
                        errors.append("Ideas API allowed non-existent tag_id")

                    code, _, raw_tag_idea = req(
                        "POST",
                        "/api/ideas",
                        body=json.dumps({
                            "project_id": proj_id,
                            "node_type": "tag",
                            "tag_id": tag_ids[3],
                            "idea_text": "Highlight deep sub-tag angle in video script",
                        }).encode("utf-8"),
                        headers=local_json,
                    )
                    if code != 201:
                        errors.append(f"POST /api/ideas (tag) failed with {code}")
                    else:
                        tag_idea = json.loads(raw_tag_idea)
                        if "Level 1" not in str(tag_idea.get("tag_path", "")) or "Level 4" not in str(tag_idea.get("tag_path", "")):
                            errors.append("Tag idea missing enriched hierarchical tag_path")

                        code, _, raw_para_idea = req(
                            "POST",
                            "/api/ideas",
                            body=json.dumps({
                                "project_id": proj_id,
                                "node_type": "paragraph",
                                "paragraph_id": p1,
                                "idea_text": "Quote Rigveda excerpt as opening hook",
                            }).encode("utf-8"),
                            headers=local_json,
                        )
                        if code != 201:
                            errors.append(f"POST /api/ideas (paragraph) failed with {code}")
                        else:
                            para_idea = json.loads(raw_para_idea)
                            if para_idea.get("paragraph_id") != p1 or not para_idea.get("paragraph_number"):
                                errors.append("Paragraph idea missing enriched paragraph_number")

                            code, _, raw_list = req("GET", f"/api/ideas?project_id={proj_id}")
                            if code != 200 or len(json.loads(raw_list)) != 2:
                                errors.append("GET /api/ideas did not return both created ideas")

                            code, _, raw_upd = req(
                                "PUT",
                                f"/api/ideas/{para_idea['id']}",
                                body=json.dumps({"idea_text": "Updated hook quote"}).encode("utf-8"),
                                headers=local_json,
                            )
                            if code != 200 or json.loads(raw_upd)["idea_text"] != "Updated hook quote":
                                errors.append("PUT /api/ideas/<id> failed")

                            if req("DELETE", f"/api/ideas/{tag_idea['id']}", headers=local_mut)[0] != 200:
                                errors.append("DELETE /api/ideas/<id> failed")

            # Video Scripts SQLite API CRUD + 4-period validation checks
            if req("POST", "/api/scripts", body=b'{"title":"Bad","period":"general"}', headers=local_json)[0] != 400:
                errors.append("Scripts API allowed non-4-period value 'general'")
            if req("POST", "/api/scripts", body=b'{"title":"Bad","period":"bogus"}', headers=local_json)[0] != 400:
                errors.append("Scripts API allowed invalid period")
            if req("POST", "/api/scripts", body=b'{"title":"Bad","status":"bogus"}', headers=local_json)[0] != 400:
                errors.append("Scripts API allowed invalid status")

            code, _, raw = req(
                "POST",
                "/api/scripts",
                body=json.dumps({
                    "title": "Indus Valley Cities",
                    "episode_number": 1,
                    "period": "ancient",
                    "series": "Ancient India",
                    "status": "draft",
                    "date_span": "2500–1700 BCE",
                    "summary": "Urban planning of Mohenjo-daro.",
                    "content": "**Hook:**\nImagine walking into a planned brick city.",
                }).encode("utf-8"),
                headers=local_json,
            )
            if code != 201:
                errors.append(f"POST /api/scripts failed with {code}")
            else:
                sid = json.loads(raw)["id"]
                code, _, raw_list = req("GET", "/api/scripts")
                if code != 200 or len(json.loads(raw_list)) != 1:
                    errors.append("GET /api/scripts did not return created script")

                code, _, raw_upd = req(
                    "PUT",
                    f"/api/scripts/{sid}",
                    body=json.dumps({"status": "ready", "content": "**Hook:**\nUpdated script."}).encode("utf-8"),
                    headers=local_json,
                )
                if code != 200 or json.loads(raw_upd)["status"] != "ready":
                    errors.append(f"PUT /api/scripts/{sid} failed with {code}")

                code, _, _ = req("DELETE", f"/api/scripts/{sid}", headers=local_mut)
                if code != 200:
                    errors.append(f"DELETE /api/scripts/{sid} failed with {code}")
    finally:
        database.set_database_path(orig_db)
        bytes_api.set_bytes_file(orig_bytes)

    print(
        f"[http]  {len(ok_paths)} assets=200 | {len(blocked_paths)} sensitive=404 | "
        "CSRF/Host/size guards + Bytes + NoteMaker + Ideas + Scripts CRUD OK"
    )


def main() -> int:
    errors: list[str] = []
    warnings: list[str] = []

    validate_bytes_dataset(errors, warnings)
    validate_frontend(errors, warnings)
    validate_backend_and_apis(errors)

    for warning in warnings:
        print(f"WARN:  {warning}")
    for error in errors:
        print(f"ERROR: {error}", file=sys.stderr)

    if errors:
        print(
            f"\nValidation FAILED ({len(errors)} error(s), {len(warnings)} warning(s)).",
            file=sys.stderr,
        )
        return 1

    print(f"\nValidation PASSED (0 errors, {len(warnings)} warning(s)).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
