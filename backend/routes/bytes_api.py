"""Bytes JSON API routes (reused & extended from Sutra)."""

from __future__ import annotations

from http import HTTPStatus
import json
import os
from pathlib import Path
import re
import secrets
import threading
from typing import Any

from backend import config
from backend.http_utils import (
    ApiError,
    RequestContext,
    Router,
    parse_required_text,
    require_dict,
)

_BYTES_LOCK = threading.Lock()
_BYTES_FILE: Path = config.BYTES_FILE
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")

DEFAULT_META: dict[str, Any] = {
    "siteTitle": "OurStory",
    "subtitle": "Indian History · Notes & Bytes",
    "description": "Short history bytes connecting everyday Indian life back to the eras that shaped it.",
    "periods": [
        {
            "id": "ancient",
            "label": "Ancient",
            "span": "~3300 BCE – 600 CE",
            "accent": "#D49A52",
            "summary": "Indus Valley cities, Vedic traditions, Buddhism & Jainism, Mauryan & Gupta empires.",
            "groupBySubPeriod": True,
        },
        {
            "id": "medieval",
            "label": "Medieval",
            "span": "600 – 1750 CE",
            "accent": "#C86442",
            "summary": "Delhi Sultanate, Mughal Empire, regional kingdoms, Sufi & Bhakti traditions, and maritime trade.",
            "groupBySubPeriod": True,
        },
        {
            "id": "modern",
            "label": "Modern",
            "span": "1750 – 1947",
            "accent": "#7EA394",
            "summary": "Colonial encounters, social reform movements, and the freedom struggle.",
        },
        {
            "id": "post-modern",
            "label": "Post-Modern",
            "span": "1947 – Present",
            "accent": "#B38A9E",
            "summary": "Independent India, agricultural transformation, pop culture, and digital infrastructure.",
            "groupBySubPeriod": True,
        },
    ],
    "subPeriods": [],
    "subPeriodMeta": {},
    "themes": ["Culture", "Religion", "Language", "Science", "Food", "Clothing", "Politics"],
}


def get_bytes_file() -> Path:
    return _BYTES_FILE


def set_bytes_file(path: Path) -> None:
    """Allow test suites to redirect bytes.json to a temporary directory."""
    global _BYTES_FILE
    _BYTES_FILE = Path(path)


def _load_bytes_unlocked() -> dict[str, Any]:
    path = get_bytes_file()
    if not path.exists():
        return {"meta": json.loads(json.dumps(DEFAULT_META)), "bytes": []}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ApiError(HTTPStatus.INTERNAL_SERVER_ERROR, "Could not read bytes dataset") from exc
    if not isinstance(raw, dict):
        raise ApiError(HTTPStatus.INTERNAL_SERVER_ERROR, "Bytes dataset is malformed")
    meta = raw.get("meta") if isinstance(raw.get("meta"), dict) else json.loads(json.dumps(DEFAULT_META))
    items = raw.get("bytes") if isinstance(raw.get("bytes"), list) else []
    return {"meta": meta, "bytes": items}


def _save_bytes_unlocked(payload: dict[str, Any]) -> None:
    path = get_bytes_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp_path, path)


def _normalize_label(raw: str) -> str:
    return " ".join(raw.strip().split())


def _ensure_meta_entry(entries: list[str], value: str) -> str:
    cleaned = _normalize_label(value)
    for existing in entries:
        if isinstance(existing, str) and existing.lower() == cleaned.lower():
            return existing
    entries.append(cleaned)
    return cleaned


def _slugify(text: str) -> str:
    lowered = text.lower()
    slug = re.sub(r"[^a-z0-9]+", "-", lowered).strip("-")
    slug = re.sub(r"-{2,}", "-", slug)[:64].strip("-")
    return slug or f"byte-{secrets.token_hex(4)}"


def _unique_slug(base_slug: str, existing_ids: set[str]) -> str:
    if base_slug not in existing_ids:
        return base_slug
    for idx in range(2, 1000):
        candidate = f"{base_slug}-{idx}"
        if candidate not in existing_ids:
            return candidate
    return f"{base_slug}-{secrets.token_hex(3)}"


def _validate_byte_fields(payload: dict[str, Any], meta: dict[str, Any]) -> dict[str, str]:
    question = parse_required_text(
        payload.get("question"), "question", max_len=config.MAX_BYTE_QUESTION_LEN
    )
    explanation = parse_required_text(
        payload.get("explanation"), "explanation", max_len=config.MAX_BYTE_EXPLANATION_LEN
    )
    if "*" in question or "*" in explanation:
        raise ApiError(
            HTTPStatus.BAD_REQUEST,
            "Plain text only: remove raw markdown '*' characters from question and explanation",
        )

    valid_periods = {
        p.get("id") for p in meta.get("periods", []) if isinstance(p, dict) and p.get("id")
    }
    period = payload.get("period")
    if not isinstance(period, str) or period not in valid_periods:
        raise ApiError(HTTPStatus.BAD_REQUEST, "Invalid time period")

    raw_sub = parse_required_text(
        payload.get("subPeriod"), "subPeriod", max_len=config.MAX_BYTE_META_LEN
    )
    raw_theme = parse_required_text(
        payload.get("theme"), "theme", max_len=config.MAX_BYTE_META_LEN
    )

    sub_list = meta.setdefault("subPeriods", [])
    theme_list = meta.setdefault("themes", [])
    sub_period = _ensure_meta_entry(sub_list, raw_sub)
    theme = _ensure_meta_entry(theme_list, raw_theme)

    raw_date = payload.get("dateLabel", "")
    if raw_date is None:
        raw_date = ""
    if not isinstance(raw_date, str) or "\x00" in raw_date:
        raise ApiError(HTTPStatus.BAD_REQUEST, "Field 'dateLabel' must be a string")
    date_label = _normalize_label(raw_date)
    if len(date_label) > config.MAX_BYTE_META_LEN:
        raise ApiError(
            HTTPStatus.BAD_REQUEST,
            f"Field 'dateLabel' must be at most {config.MAX_BYTE_META_LEN} characters",
        )

    result = {
        "question": question,
        "explanation": explanation,
        "period": period,
        "subPeriod": sub_period,
        "theme": theme,
    }
    if date_label:
        result["dateLabel"] = date_label
    return result


def register_bytes_routes(router: Router) -> None:
    @router.route("/api/bytes", methods=("GET",))
    def get_bytes(_ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        with _BYTES_LOCK:
            data = _load_bytes_unlocked()
        return HTTPStatus.OK, data

    @router.route("/api/bytes", methods=("POST",))
    def create_byte(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        payload = require_dict(ctx.body)
        with _BYTES_LOCK:
            data = _load_bytes_unlocked()
            meta = data["meta"]
            fields = _validate_byte_fields(payload, meta)
            existing_ids = {
                str(b.get("id")) for b in data["bytes"] if isinstance(b, dict) and b.get("id")
            }

            raw_id = payload.get("id")
            if raw_id is not None and str(raw_id).strip():
                candidate = str(raw_id).strip().lower()
                if not SLUG_RE.match(candidate) or len(candidate) > 80:
                    raise ApiError(
                        HTTPStatus.BAD_REQUEST,
                        "Byte id must be lowercase kebab-case (a-z, 0-9, hyphens)",
                    )
                if candidate in existing_ids:
                    raise ApiError(HTTPStatus.CONFLICT, "A byte with that ID already exists")
                byte_id = candidate
            else:
                byte_id = _unique_slug(_slugify(fields["question"]), existing_ids)

            new_byte: dict[str, Any] = {"id": byte_id, **fields}
            data["bytes"].append(new_byte)
            try:
                _save_bytes_unlocked(data)
            except OSError as exc:
                raise ApiError(HTTPStatus.INTERNAL_SERVER_ERROR, "Failed to save byte") from exc
        return HTTPStatus.CREATED, {"byte": new_byte, "meta": data["meta"]}

    @router.route("/api/bytes/<slug:byte_id>", methods=("PUT",))
    def update_byte(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        byte_id = ctx.params["byte_id"]
        payload = require_dict(ctx.body)
        with _BYTES_LOCK:
            data = _load_bytes_unlocked()
            idx = next(
                (i for i, b in enumerate(data["bytes"]) if isinstance(b, dict) and b.get("id") == byte_id),
                None,
            )
            if idx is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "Byte not found")

            fields = _validate_byte_fields(payload, data["meta"])
            updated: dict[str, Any] = {"id": byte_id, **fields}
            data["bytes"][idx] = updated
            try:
                _save_bytes_unlocked(data)
            except OSError as exc:
                raise ApiError(HTTPStatus.INTERNAL_SERVER_ERROR, "Failed to update byte") from exc
        return HTTPStatus.OK, {"byte": updated, "meta": data["meta"]}

    @router.route("/api/bytes/<slug:byte_id>", methods=("DELETE",))
    def delete_byte(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        byte_id = ctx.params["byte_id"]
        with _BYTES_LOCK:
            data = _load_bytes_unlocked()
            before = len(data["bytes"])
            data["bytes"] = [
                b for b in data["bytes"] if not (isinstance(b, dict) and b.get("id") == byte_id)
            ]
            if len(data["bytes"]) == before:
                raise ApiError(HTTPStatus.NOT_FOUND, "Byte not found")
            try:
                _save_bytes_unlocked(data)
            except OSError as exc:
                raise ApiError(HTTPStatus.INTERNAL_SERVER_ERROR, "Failed to delete byte") from exc
        return HTTPStatus.OK, {"deleted": byte_id}
