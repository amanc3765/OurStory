"""Project (chapter) CRUD routes (reused from NoteMaker, enriched with progress stats)."""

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


def register_project_routes(router: Router) -> None:
    @router.route("/api/projects", methods=("GET",))
    def get_projects(_ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        with db_connection() as conn:
            rows = conn.execute(
                """
                SELECT
                    p.*,
                    (SELECT COUNT(*) FROM paragraphs pr WHERE pr.project_id = p.id) AS paragraph_count,
                    (SELECT COUNT(DISTINCT pt.paragraph_id)
                     FROM paragraph_tags pt
                     JOIN paragraphs pr ON pr.id = pt.paragraph_id
                     WHERE pr.project_id = p.id) AS tagged_count,
                    (SELECT COUNT(*) FROM tags t WHERE t.project_id = p.id) AS tag_count
                FROM projects p
                ORDER BY p.created_at DESC
                """
            ).fetchall()
            return HTTPStatus.OK, [dict(r) for r in rows]

    @router.route("/api/projects", methods=("POST",))
    def create_project(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        data = require_dict(ctx.body)
        name = parse_required_text(data.get("name"), "name", max_len=config.MAX_NAME_LEN)
        folder_id = parse_optional_int(data.get("folder_id"), "folder_id")

        with db_connection() as conn:
            if folder_id is not None:
                folder = conn.execute(
                    "SELECT id FROM folders WHERE id = ?", (folder_id,)
                ).fetchone()
                if folder is None:
                    raise ApiError(HTTPStatus.NOT_FOUND, "Folder not found")

            cursor = conn.execute(
                "INSERT INTO projects (name, folder_id) VALUES (?, ?)",
                (name, folder_id),
            )
            conn.commit()
            return (
                HTTPStatus.CREATED,
                {
                    "id": cursor.lastrowid,
                    "name": name,
                    "folder_id": folder_id,
                    "bookmarked_paragraph_id": None,
                    "paragraph_count": 0,
                    "tagged_count": 0,
                    "tag_count": 0,
                },
            )

    @router.route("/api/projects/<int:p_id>", methods=("PUT",))
    def update_project(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        p_id = ctx.params["p_id"]
        data = require_dict(ctx.body)

        with db_connection() as conn:
            existing = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (p_id,)
            ).fetchone()
            if existing is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "Project not found")

            if "name" in data and data["name"] is not None:
                name = parse_required_text(data["name"], "name", max_len=config.MAX_NAME_LEN)
                conn.execute("UPDATE projects SET name = ? WHERE id = ?", (name, p_id))

            if "folder_id" in data:
                folder_id = parse_optional_int(data.get("folder_id"), "folder_id")
                if folder_id is not None:
                    folder = conn.execute(
                        "SELECT id FROM folders WHERE id = ?", (folder_id,)
                    ).fetchone()
                    if folder is None:
                        raise ApiError(HTTPStatus.NOT_FOUND, "Folder not found")
                conn.execute(
                    "UPDATE projects SET folder_id = ? WHERE id = ?", (folder_id, p_id)
                )

            if "bookmarked_paragraph_id" in data:
                bookmark_id = parse_optional_int(
                    data.get("bookmarked_paragraph_id"), "bookmarked_paragraph_id"
                )
                if bookmark_id is not None:
                    para = conn.execute(
                        "SELECT id FROM paragraphs WHERE id = ? AND project_id = ?",
                        (bookmark_id, p_id),
                    ).fetchone()
                    if para is None:
                        raise ApiError(
                            HTTPStatus.BAD_REQUEST,
                            "Bookmarked paragraph does not belong to this project",
                        )
                conn.execute(
                    "UPDATE projects SET bookmarked_paragraph_id = ? WHERE id = ?",
                    (bookmark_id, p_id),
                )

            conn.commit()
            updated = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (p_id,)
            ).fetchone()
            return HTTPStatus.OK, dict(updated)

    @router.route("/api/projects/<int:p_id>", methods=("DELETE",))
    def delete_project(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        p_id = ctx.params["p_id"]
        with db_connection() as conn:
            cursor = conn.execute("DELETE FROM projects WHERE id = ?", (p_id,))
            conn.commit()
            if cursor.rowcount == 0:
                raise ApiError(HTTPStatus.NOT_FOUND, "Project not found")
            return HTTPStatus.OK, {"message": "Project deleted successfully"}
