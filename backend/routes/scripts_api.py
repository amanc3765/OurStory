"""Video Scripts CRUD routes backed by SQLite (OurStory Scripts workspace)."""

from __future__ import annotations

from http import HTTPStatus
from typing import Any

from backend import config
from backend.database import db_connection
from backend.http_utils import (
    ApiError,
    RequestContext,
    Router,
    parse_optional_int,
    parse_required_text,
    require_dict,
)


def _parse_optional_text(
    value: Any, field_name: str, *, max_len: int, preserve_newlines: bool = False
) -> str:
    if value is None:
        return ""
    if not isinstance(value, str):
        raise ApiError(HTTPStatus.BAD_REQUEST, f"Field '{field_name}' must be a string")
    if "\x00" in value:
        raise ApiError(
            HTTPStatus.BAD_REQUEST, f"Field '{field_name}' contains invalid characters"
        )
    if preserve_newlines:
        cleaned = value.replace("\r\n", "\n").replace("\r", "\n")
    else:
        cleaned = " ".join(value.strip().split())
    if len(cleaned) > max_len:
        raise ApiError(
            HTTPStatus.BAD_REQUEST,
            f"Field '{field_name}' must be at most {max_len} characters",
        )
    return cleaned


def _validate_script_payload(data: dict[str, Any]) -> dict[str, Any]:
    title = parse_required_text(
        data.get("title"), "title", max_len=config.MAX_SCRIPT_TITLE_LEN
    )

    episode_number = parse_optional_int(data.get("episode_number"), "episode_number")
    if episode_number is not None and (episode_number < 0 or episode_number > 100_000):
        raise ApiError(
            HTTPStatus.BAD_REQUEST, "Field 'episode_number' must be between 0 and 100000"
        )

    raw_period = data.get("period", "ancient")
    if not isinstance(raw_period, str) or raw_period not in config.ALLOWED_SCRIPT_PERIODS:
        raise ApiError(
            HTTPStatus.BAD_REQUEST,
            "Period must be one of: ancient, medieval, modern, post-modern",
        )

    raw_status = data.get("status", "draft")
    if not isinstance(raw_status, str) or raw_status not in config.ALLOWED_SCRIPT_STATUSES:
        raise ApiError(HTTPStatus.BAD_REQUEST, "Invalid script status value")

    series = _parse_optional_text(
        data.get("series", ""), "series", max_len=config.MAX_SCRIPT_META_LEN
    )
    date_span = _parse_optional_text(
        data.get("date_span", ""), "date_span", max_len=config.MAX_SCRIPT_META_LEN
    )
    summary = _parse_optional_text(
        data.get("summary", ""), "summary", max_len=config.MAX_SCRIPT_SUMMARY_LEN
    )
    content = _parse_optional_text(
        data.get("content", ""),
        "content",
        max_len=config.MAX_SCRIPT_CONTENT_LEN,
        preserve_newlines=True,
    )

    return {
        "title": title,
        "episode_number": episode_number,
        "period": raw_period,
        "series": series,
        "status": raw_status,
        "date_span": date_span,
        "summary": summary,
        "content": content,
    }


def register_script_routes(router: Router) -> None:
    @router.route("/api/scripts", methods=("GET",))
    def list_scripts(_ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        with db_connection() as conn:
            rows = conn.execute(
                """
                SELECT * FROM scripts
                ORDER BY
                    CASE WHEN episode_number IS NULL THEN 1 ELSE 0 END ASC,
                    episode_number ASC,
                    updated_at DESC,
                    id DESC
                """
            ).fetchall()
            return HTTPStatus.OK, [dict(r) for r in rows]

    @router.route(
        "/api/scripts",
        methods=("POST",),
        max_body_bytes=config.MAX_SCRIPT_BODY_BYTES,
    )
    def create_script(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        data = require_dict(ctx.body)
        fields = _validate_script_payload(data)

        with db_connection() as conn:
            cursor = conn.execute(
                """
                INSERT INTO scripts
                    (title, episode_number, period, series, status, date_span, summary, content)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    fields["title"],
                    fields["episode_number"],
                    fields["period"],
                    fields["series"],
                    fields["status"],
                    fields["date_span"],
                    fields["summary"],
                    fields["content"],
                ),
            )
            conn.commit()
            created = conn.execute(
                "SELECT * FROM scripts WHERE id = ?", (cursor.lastrowid,)
            ).fetchone()
            return HTTPStatus.CREATED, dict(created)

    @router.route(
        "/api/scripts/<int:script_id>",
        methods=("PUT",),
        max_body_bytes=config.MAX_SCRIPT_BODY_BYTES,
    )
    def update_script(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        script_id = ctx.params["script_id"]
        data = require_dict(ctx.body)

        with db_connection() as conn:
            existing = conn.execute(
                "SELECT * FROM scripts WHERE id = ?", (script_id,)
            ).fetchone()
            if existing is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "Script not found")

            merged = {
                "title": data["title"] if "title" in data else existing["title"],
                "episode_number": (
                    data["episode_number"]
                    if "episode_number" in data
                    else existing["episode_number"]
                ),
                "period": data["period"] if "period" in data else existing["period"],
                "series": data["series"] if "series" in data else existing["series"],
                "status": data["status"] if "status" in data else existing["status"],
                "date_span": (
                    data["date_span"] if "date_span" in data else existing["date_span"]
                ),
                "summary": data["summary"] if "summary" in data else existing["summary"],
                "content": data["content"] if "content" in data else existing["content"],
            }
            fields = _validate_script_payload(merged)

            conn.execute(
                """
                UPDATE scripts
                SET title = ?,
                    episode_number = ?,
                    period = ?,
                    series = ?,
                    status = ?,
                    date_span = ?,
                    summary = ?,
                    content = ?,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (
                    fields["title"],
                    fields["episode_number"],
                    fields["period"],
                    fields["series"],
                    fields["status"],
                    fields["date_span"],
                    fields["summary"],
                    fields["content"],
                    script_id,
                ),
            )
            conn.commit()
            updated = conn.execute(
                "SELECT * FROM scripts WHERE id = ?", (script_id,)
            ).fetchone()
            return HTTPStatus.OK, dict(updated)

    @router.route("/api/scripts/<int:script_id>", methods=("DELETE",))
    def delete_script(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        script_id = ctx.params["script_id"]
        with db_connection() as conn:
            cursor = conn.execute("DELETE FROM scripts WHERE id = ?", (script_id,))
            conn.commit()
            if cursor.rowcount == 0:
                raise ApiError(HTTPStatus.NOT_FOUND, "Script not found")
            return HTTPStatus.OK, {"deleted": script_id}
