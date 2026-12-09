"""Lightweight zero-dependency HTTP router, security guards, and static file resolver."""

from __future__ import annotations

from dataclasses import dataclass
from http import HTTPStatus
import json
from pathlib import Path
import re
from typing import Any, Callable
from urllib.parse import parse_qs, unquote, urlsplit

from backend import config

LOCAL_HOST_RE = re.compile(r"^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$", re.IGNORECASE)
LOCAL_ORIGIN_RE = re.compile(r"^http://(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$", re.IGNORECASE)

_PARAM_PATTERN = re.compile(r"<(?:(int|slug):)?([a-zA-Z_][a-zA-Z0-9_]*)>")


class ApiError(Exception):
    """Structured HTTP error returned cleanly as JSON without leaking internals."""

    def __init__(self, status: HTTPStatus, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


@dataclass
class RequestContext:
    method: str
    path: str
    query: dict[str, list[str]]
    params: dict[str, Any]
    body: Any = None

    def query_int(self, key: str, *, required: bool = False) -> int | None:
        values = self.query.get(key)
        if not values or values[0] == "":
            if required:
                raise ApiError(HTTPStatus.BAD_REQUEST, f"Query parameter '{key}' is required")
            return None
        try:
            return int(values[0])
        except ValueError as exc:
            raise ApiError(HTTPStatus.BAD_REQUEST, f"Query parameter '{key}' must be an integer") from exc


@dataclass
class RouteEntry:
    methods: frozenset[str]
    pattern: re.Pattern[str]
    converters: dict[str, str]
    handler: Callable[[RequestContext], tuple[HTTPStatus, Any]]
    max_body_bytes: int


class Router:
    """Minimal Flask-style route registry built purely on Python stdlib."""

    def __init__(self) -> None:
        self._routes: list[RouteEntry] = []

    def route(
        self,
        rule: str,
        *,
        methods: list[str] | tuple[str, ...] = ("GET",),
        max_body_bytes: int = config.MAX_API_BODY_BYTES,
    ) -> Callable[[Callable[[RequestContext], tuple[HTTPStatus, Any]]], Callable[[RequestContext], tuple[HTTPStatus, Any]]]:
        converters: dict[str, str] = {}

        def _replace(match: re.Match[str]) -> str:
            kind = match.group(1) or "str"
            name = match.group(2)
            converters[name] = kind
            if kind == "int":
                return f"(?P<{name}>[0-9]+)"
            if kind == "slug":
                return f"(?P<{name}>[a-z0-9]+(?:-[a-z0-9]+)*)"
            return f"(?P<{name}>[^/]+)"

        regex_str = "^" + _PARAM_PATTERN.sub(_replace, rule) + "$"
        compiled = re.compile(regex_str)

        def decorator(
            fn: Callable[[RequestContext], tuple[HTTPStatus, Any]],
        ) -> Callable[[RequestContext], tuple[HTTPStatus, Any]]:
            self._routes.append(
                RouteEntry(
                    methods=frozenset(m.upper() for m in methods),
                    pattern=compiled,
                    converters=converters,
                    handler=fn,
                    max_body_bytes=max_body_bytes,
                )
            )
            return fn

        return decorator

    def match(self, method: str, path: str) -> tuple[RouteEntry | None, dict[str, Any], list[str]]:
        """Return (entry, params, allowed_methods) for a given HTTP method and path."""
        allowed: list[str] = []
        for entry in self._routes:
            m = entry.pattern.match(path)
            if not m:
                continue
            allowed.extend(sorted(entry.methods))
            if method.upper() in entry.methods:
                params: dict[str, Any] = {}
                for k, v in m.groupdict().items():
                    if entry.converters.get(k) == "int":
                        params[k] = int(v)
                    else:
                        params[k] = unquote(v)
                return entry, params, allowed
        return None, {}, sorted(set(allowed))


def check_local_api_guard(headers: Any, *, require_mutation_header: bool) -> str | None:
    """Protect local loopback API endpoints against DNS rebinding and cross-site CSRF.

    Returns an error string if blocked, or None when allowed.
    """
    host_header = (headers.get("Host") or "").strip()
    if not LOCAL_HOST_RE.match(host_header):
        return "Forbidden host"

    origin_header = (headers.get("Origin") or "").strip()
    if origin_header and not LOCAL_ORIGIN_RE.match(origin_header):
        return "Forbidden origin"

    if require_mutation_header:
        if (headers.get("X-OurStory-Client") or "").strip() != "local":
            return "Missing local client header"

    return None


def read_json_body(headers: Any, rfile: Any, *, max_bytes: int) -> Any:
    """Strictly validate Content-Type, Content-Length, size limit, and UTF-8 JSON."""
    content_type = (headers.get("Content-Type") or "").split(";")[0].strip().lower()
    if content_type != "application/json":
        raise ApiError(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, "Expected application/json")

    raw_len = headers.get("Content-Length")
    if raw_len is None:
        raise ApiError(HTTPStatus.LENGTH_REQUIRED, "Content-Length required")

    try:
        length = int(raw_len)
    except ValueError as exc:
        raise ApiError(HTTPStatus.BAD_REQUEST, "Invalid Content-Length") from exc

    if length < 0 or length > max_bytes:
        raise ApiError(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "Payload too large")

    raw_bytes = rfile.read(length)
    try:
        return json.loads(raw_bytes.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ApiError(HTTPStatus.BAD_REQUEST, "Malformed JSON payload") from exc


def resolve_static_file(raw_target: str) -> tuple[Path, str] | None:
    """Resolve a request target to an allow-listed file strictly inside FRONTEND_DIR."""
    decoded = unquote(urlsplit(raw_target).path)
    if "\x00" in decoded or "\\" in decoded:
        return None

    if decoded in ("", "/"):
        rel_parts = ["index.html"]
    else:
        rel_parts = [part for part in decoded.split("/") if part]
        if not rel_parts:
            rel_parts = ["index.html"]

    # Reject traversal segments and dotfiles/hidden directories.
    for part in rel_parts:
        if part in (".", "..") or part.startswith("."):
            return None

    candidate = config.FRONTEND_DIR.joinpath(*rel_parts)
    try:
        resolved = candidate.resolve(strict=True)
    except OSError:
        return None

    # Enforce strict trailing-separator prefix boundary (blocks escaping symlinks & partial prefixes).
    if not str(resolved).startswith(config.FRONTEND_PREFIX):
        return None

    if not resolved.is_file():
        return None

    mime_type = config.ALLOWED_MIME_TYPES.get(resolved.suffix.lower())
    if mime_type is None:
        return None

    return resolved, mime_type


def parse_query(raw_target: str) -> tuple[str, dict[str, list[str]]]:
    parts = urlsplit(raw_target)
    return parts.path, parse_qs(parts.query, keep_blank_values=False)


def require_dict(payload: Any) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise ApiError(HTTPStatus.BAD_REQUEST, "Request body must be a JSON object")
    return payload


def parse_optional_int(value: Any, field_name: str) -> int | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        raise ApiError(HTTPStatus.BAD_REQUEST, f"Field '{field_name}' must be an integer")
    try:
        return int(value)
    except (TypeError, ValueError) as exc:
        raise ApiError(HTTPStatus.BAD_REQUEST, f"Field '{field_name}' must be an integer") from exc


def parse_required_text(value: Any, field_name: str, *, max_len: int) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ApiError(HTTPStatus.BAD_REQUEST, f"Field '{field_name}' is required")
    if "\x00" in value:
        raise ApiError(HTTPStatus.BAD_REQUEST, f"Field '{field_name}' contains invalid characters")
    cleaned = value.strip()
    if len(cleaned) > max_len:
        raise ApiError(
            HTTPStatus.BAD_REQUEST,
            f"Field '{field_name}' must be at most {max_len} characters",
        )
    return cleaned
