"""Paragraph CRUD, ordering, and chapter extraction routes (reused & fixed from NoteMaker)."""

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


def register_paragraph_routes(router: Router) -> None:
    @router.route("/api/paragraphs", methods=("GET",))
    def get_paragraphs(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        project_id = ctx.query_int("project_id", required=True)
        with db_connection() as conn:
            rows = conn.execute(
                "SELECT * FROM paragraphs WHERE project_id = ? ORDER BY order_idx ASC, id ASC",
                (project_id,),
            ).fetchall()
            paragraphs = [dict(r) for r in rows]

            tag_rows = conn.execute(
                """
                SELECT pt.paragraph_id, t.id, t.name, t.color
                FROM paragraph_tags pt
                JOIN tags t ON t.id = pt.tag_id
                JOIN paragraphs p ON p.id = pt.paragraph_id
                WHERE p.project_id = ?
                ORDER BY t.order_idx ASC, t.id ASC
                """,
                (project_id,),
            ).fetchall()

            tags_by_para: dict[int, list[dict[str, Any]]] = {}
            for tr in tag_rows:
                tags_by_para.setdefault(tr["paragraph_id"], []).append(
                    {"id": tr["id"], "name": tr["name"], "color": tr["color"]}
                )

            for para in paragraphs:
                para["tags"] = tags_by_para.get(para["id"], [])

            return HTTPStatus.OK, paragraphs

    @router.route("/api/paragraphs", methods=("POST",))
    def add_paragraph(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        data = require_dict(ctx.body)
        content = parse_required_text(
            data.get("content"), "content", max_len=config.MAX_PARAGRAPH_LEN
        )
        project_id = parse_optional_int(data.get("project_id"), "project_id")
        if project_id is None:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Field 'project_id' is required")
        index_arg = parse_optional_int(data.get("index"), "index")

        with db_connection() as conn:
            project = conn.execute(
                "SELECT id FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if project is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "Project not found")

            if index_arg is not None:
                zero_idx = index_arg - 1
                if zero_idx < 0:
                    raise ApiError(HTTPStatus.BAD_REQUEST, "Index must be greater than 0")
                existing = conn.execute(
                    "SELECT id, order_idx FROM paragraphs WHERE project_id = ? ORDER BY order_idx ASC, id ASC",
                    (project_id,),
                ).fetchall()
                if zero_idx >= len(existing):
                    max_row = conn.execute(
                        "SELECT MAX(order_idx) AS m FROM paragraphs WHERE project_id = ?",
                        (project_id,),
                    ).fetchone()
                    new_idx = 0 if max_row["m"] is None else int(max_row["m"]) + 1
                else:
                    target_idx = int(existing[zero_idx]["order_idx"])
                    conn.execute(
                        "UPDATE paragraphs SET order_idx = order_idx + 1 WHERE project_id = ? AND order_idx >= ?",
                        (project_id, target_idx),
                    )
                    new_idx = target_idx
            else:
                max_row = conn.execute(
                    "SELECT MAX(order_idx) AS m FROM paragraphs WHERE project_id = ?",
                    (project_id,),
                ).fetchone()
                new_idx = 0 if max_row["m"] is None else int(max_row["m"]) + 1

            cursor = conn.execute(
                "INSERT INTO paragraphs (content, project_id, order_idx) VALUES (?, ?, ?)",
                (content, project_id, new_idx),
            )
            conn.commit()
            return (
                HTTPStatus.CREATED,
                {
                    "id": cursor.lastrowid,
                    "content": content,
                    "project_id": project_id,
                    "order_idx": new_idx,
                    "tags": [],
                },
            )

    @router.route("/api/paragraphs/reorder", methods=("POST",))
    def reorder_paragraphs(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        data = require_dict(ctx.body)
        paragraph_id = parse_optional_int(data.get("paragraph_id"), "paragraph_id")
        direction = data.get("direction")

        if paragraph_id is None:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Field 'paragraph_id' is required")
        if direction not in ("up", "down"):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Direction must be 'up' or 'down'")

        with db_connection() as conn:
            current = conn.execute(
                "SELECT project_id, order_idx FROM paragraphs WHERE id = ?",
                (paragraph_id,),
            ).fetchone()
            if current is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "Paragraph not found")

            project_id = current["project_id"]
            current_idx = current["order_idx"]

            if direction == "up":
                other = conn.execute(
                    "SELECT id, order_idx FROM paragraphs WHERE project_id = ? AND order_idx < ? ORDER BY order_idx DESC LIMIT 1",
                    (project_id, current_idx),
                ).fetchone()
            else:
                other = conn.execute(
                    "SELECT id, order_idx FROM paragraphs WHERE project_id = ? AND order_idx > ? ORDER BY order_idx ASC LIMIT 1",
                    (project_id, current_idx),
                ).fetchone()

            if other is None:
                return HTTPStatus.OK, {"message": "Already at the edge, no move needed"}

            conn.execute(
                "UPDATE paragraphs SET order_idx = ? WHERE id = ?",
                (other["order_idx"], paragraph_id),
            )
            conn.execute(
                "UPDATE paragraphs SET order_idx = ? WHERE id = ?",
                (current_idx, other["id"]),
            )
            conn.commit()
            return HTTPStatus.OK, {"message": "Paragraph reordered successfully"}

    @router.route(
        "/api/paragraphs/extract_content",
        methods=("POST",),
        max_body_bytes=config.MAX_IMPORT_BODY_BYTES,
    )
    def extract_paragraphs_content(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        data = require_dict(ctx.body)
        raw_content = data.get("content")
        project_id = parse_optional_int(data.get("project_id"), "project_id")

        if not isinstance(raw_content, str) or not raw_content.strip():
            raise ApiError(HTTPStatus.BAD_REQUEST, "Field 'content' is required")
        if "\x00" in raw_content:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Binary or null-byte files are not supported")
        if project_id is None:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Field 'project_id' is required")

        normalized = raw_content.replace("\r\n", "\n").replace("\r", "\n")
        paragraphs: list[str] = []
        for block in normalized.split("\n\n"):
            cleaned = block.strip()
            if not cleaned or cleaned.startswith("#"):
                continue
            if len(cleaned) > config.MAX_PARAGRAPH_LEN:
                cleaned = cleaned[: config.MAX_PARAGRAPH_LEN]
            paragraphs.append(cleaned)

        if not paragraphs:
            raise ApiError(
                HTTPStatus.BAD_REQUEST,
                "No paragraphs found (make sure paragraphs are separated by blank lines)",
            )

        with db_connection() as conn:
            project = conn.execute(
                "SELECT id FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if project is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "Project not found")

            max_row = conn.execute(
                "SELECT MAX(order_idx) AS m FROM paragraphs WHERE project_id = ?",
                (project_id,),
            ).fetchone()
            next_idx = 0 if max_row["m"] is None else int(max_row["m"]) + 1

            for para_text in paragraphs:
                conn.execute(
                    "INSERT INTO paragraphs (content, project_id, order_idx) VALUES (?, ?, ?)",
                    (para_text, project_id, next_idx),
                )
                next_idx += 1

            conn.commit()
            return (
                HTTPStatus.CREATED,
                {
                    "count": len(paragraphs),
                    "message": f"Successfully extracted {len(paragraphs)} paragraphs",
                },
            )

    @router.route("/api/paragraphs/<int:p_id>", methods=("PUT",))
    def update_paragraph(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        p_id = ctx.params["p_id"]
        data = require_dict(ctx.body)
        content = parse_required_text(
            data.get("content"), "content", max_len=config.MAX_PARAGRAPH_LEN
        )
        with db_connection() as conn:
            cursor = conn.execute(
                "UPDATE paragraphs SET content = ? WHERE id = ?", (content, p_id)
            )
            conn.commit()
            if cursor.rowcount == 0:
                raise ApiError(HTTPStatus.NOT_FOUND, "Paragraph not found")
            return HTTPStatus.OK, {"id": p_id, "content": content}

    @router.route("/api/paragraphs/<int:p_id>", methods=("DELETE",))
    def delete_paragraph(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        p_id = ctx.params["p_id"]
        with db_connection() as conn:
            cursor = conn.execute("DELETE FROM paragraphs WHERE id = ?", (p_id,))
            conn.commit()
            if cursor.rowcount == 0:
                raise ApiError(HTTPStatus.NOT_FOUND, "Paragraph not found")
            return HTTPStatus.OK, {"message": "Paragraph deleted successfully"}

    @router.route("/api/paragraphs", methods=("DELETE",))
    def delete_all_paragraphs(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        project_id = ctx.query_int("project_id", required=True)
        with db_connection() as conn:
            conn.execute(
                """
                DELETE FROM paragraph_tags
                WHERE paragraph_id IN (SELECT id FROM paragraphs WHERE project_id = ?)
                """,
                (project_id,),
            )
            conn.execute("DELETE FROM paragraphs WHERE project_id = ?", (project_id,))
            conn.commit()
            return HTTPStatus.OK, {"message": "Paragraphs deleted for project"}
