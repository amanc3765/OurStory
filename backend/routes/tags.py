"""Hierarchical tag CRUD, drag/reorder, status colors, and paragraph tagging (reused from NoteMaker)."""

from __future__ import annotations

from http import HTTPStatus
import sqlite3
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


def _get_tag_depth(conn: sqlite3.Connection, tag_id: int) -> int:
    depth = 0
    current_id: int | None = tag_id
    visited: set[int] = set()
    while current_id is not None:
        if current_id in visited:
            break
        visited.add(current_id)
        depth += 1
        row = conn.execute(
            "SELECT parent_id FROM tags WHERE id = ?", (current_id,)
        ).fetchone()
        if row is None:
            break
        current_id = row["parent_id"]
    return depth


def _get_subtree_height(conn: sqlite3.Connection, tag_id: int) -> int:
    children = conn.execute(
        "SELECT id FROM tags WHERE parent_id = ?", (tag_id,)
    ).fetchall()
    if not children:
        return 1
    return 1 + max(_get_subtree_height(conn, child["id"]) for child in children)


def register_tag_routes(router: Router) -> None:
    @router.route("/api/tags", methods=("GET",))
    def get_tags(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        project_id = ctx.query_int("project_id", required=True)
        with db_connection() as conn:
            rows = conn.execute(
                "SELECT * FROM tags WHERE project_id = ? ORDER BY order_idx ASC, id ASC",
                (project_id,),
            ).fetchall()
            return HTTPStatus.OK, [dict(r) for r in rows]

    @router.route("/api/tags", methods=("POST",))
    def create_tag(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        data = require_dict(ctx.body)
        name = parse_required_text(data.get("name"), "name", max_len=config.MAX_NAME_LEN)
        project_id = parse_optional_int(data.get("project_id"), "project_id")
        parent_id = parse_optional_int(data.get("parent_id"), "parent_id")

        if project_id is None:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Field 'project_id' is required")

        with db_connection() as conn:
            project = conn.execute(
                "SELECT id FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if project is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "Project not found")

            if parent_id is not None:
                parent_row = conn.execute(
                    "SELECT id FROM tags WHERE id = ? AND project_id = ?",
                    (parent_id, project_id),
                ).fetchone()
                if parent_row is None:
                    raise ApiError(HTTPStatus.NOT_FOUND, "Parent tag not found")
                if _get_tag_depth(conn, parent_id) >= config.MAX_TAG_DEPTH:
                    raise ApiError(
                        HTTPStatus.BAD_REQUEST,
                        f"Maximum hierarchy depth of {config.MAX_TAG_DEPTH} reached",
                    )
                max_row = conn.execute(
                    "SELECT MAX(order_idx) AS m FROM tags WHERE project_id = ? AND parent_id = ?",
                    (project_id, parent_id),
                ).fetchone()
            else:
                max_row = conn.execute(
                    "SELECT MAX(order_idx) AS m FROM tags WHERE project_id = ? AND parent_id IS NULL",
                    (project_id,),
                ).fetchone()

            new_idx = 0 if max_row["m"] is None else int(max_row["m"]) + 1
            cursor = conn.execute(
                "INSERT INTO tags (name, parent_id, project_id, order_idx) VALUES (?, ?, ?, ?)",
                (name, parent_id, project_id, new_idx),
            )
            conn.commit()
            return (
                HTTPStatus.CREATED,
                {
                    "id": cursor.lastrowid,
                    "name": name,
                    "parent_id": parent_id,
                    "project_id": project_id,
                    "order_idx": new_idx,
                    "color": None,
                },
            )

    @router.route("/api/tags/<int:tag_id>", methods=("PUT",))
    def update_tag(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        tag_id = ctx.params["tag_id"]
        data = require_dict(ctx.body)

        with db_connection() as conn:
            tag = conn.execute(
                "SELECT * FROM tags WHERE id = ?", (tag_id,)
            ).fetchone()
            if tag is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "Tag not found")

            project_id = tag["project_id"]
            has_parent = "parent_id" in data
            parent_id = parse_optional_int(data.get("parent_id"), "parent_id") if has_parent else tag["parent_id"]
            target_sibling_id = parse_optional_int(data.get("target_sibling_id"), "target_sibling_id")
            position = data.get("position")

            if has_parent and parent_id is not None:
                if parent_id == tag_id:
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A tag cannot be its own parent")

                parent_row = conn.execute(
                    "SELECT id FROM tags WHERE id = ? AND project_id = ?",
                    (parent_id, project_id),
                ).fetchone()
                if parent_row is None:
                    raise ApiError(HTTPStatus.NOT_FOUND, "Target parent tag not found")

                curr: int | None = parent_id
                while curr is not None:
                    row = conn.execute(
                        "SELECT parent_id FROM tags WHERE id = ?", (curr,)
                    ).fetchone()
                    if row is None:
                        break
                    if row["parent_id"] == tag_id:
                        raise ApiError(
                            HTTPStatus.BAD_REQUEST, "Circular hierarchy is not allowed"
                        )
                    curr = row["parent_id"]

                subtree_height = _get_subtree_height(conn, tag_id)
                parent_depth = _get_tag_depth(conn, parent_id)
                if parent_depth + subtree_height > config.MAX_TAG_DEPTH:
                    raise ApiError(
                        HTTPStatus.BAD_REQUEST,
                        f"Maximum hierarchy depth of {config.MAX_TAG_DEPTH} reached",
                    )

            if "name" in data and data["name"] is not None:
                new_name = parse_required_text(
                    data["name"], "name", max_len=config.MAX_NAME_LEN
                )
                conn.execute("UPDATE tags SET name = ? WHERE id = ?", (new_name, tag_id))

            if "color" in data:
                raw_color = data.get("color")
                if raw_color in (None, ""):
                    color_val: str | None = None
                elif isinstance(raw_color, str) and raw_color in config.ALLOWED_TAG_COLORS:
                    color_val = raw_color
                else:
                    raise ApiError(HTTPStatus.BAD_REQUEST, "Invalid tag color value")
                conn.execute("UPDATE tags SET color = ? WHERE id = ?", (color_val, tag_id))

            if has_parent or target_sibling_id is not None:
                if position is not None and position not in ("before", "after"):
                    raise ApiError(HTTPStatus.BAD_REQUEST, "Position must be 'before' or 'after'")

                if parent_id is not None:
                    sib_rows = conn.execute(
                        "SELECT id FROM tags WHERE project_id = ? AND parent_id = ? AND id != ? ORDER BY order_idx ASC, id ASC",
                        (project_id, parent_id, tag_id),
                    ).fetchall()
                else:
                    sib_rows = conn.execute(
                        "SELECT id FROM tags WHERE project_id = ? AND parent_id IS NULL AND id != ? ORDER BY order_idx ASC, id ASC",
                        (project_id, tag_id),
                    ).fetchall()

                siblings = [int(r["id"]) for r in sib_rows]
                if target_sibling_id is not None and target_sibling_id in siblings:
                    target_idx = siblings.index(target_sibling_id)
                    insert_at = target_idx if position == "before" else target_idx + 1
                    siblings.insert(insert_at, tag_id)
                else:
                    siblings.append(tag_id)

                for idx, sib_id in enumerate(siblings):
                    if sib_id == tag_id:
                        conn.execute(
                            "UPDATE tags SET parent_id = ?, order_idx = ? WHERE id = ?",
                            (parent_id, idx, tag_id),
                        )
                    else:
                        conn.execute(
                            "UPDATE tags SET order_idx = ? WHERE id = ?", (idx, sib_id)
                        )

            conn.commit()
            return HTTPStatus.OK, {"message": "Tag updated successfully"}

    @router.route("/api/tags/<int:tag_id>", methods=("DELETE",))
    def delete_tag(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        tag_id = ctx.params["tag_id"]
        with db_connection() as conn:
            cursor = conn.execute("DELETE FROM tags WHERE id = ?", (tag_id,))
            conn.commit()
            if cursor.rowcount == 0:
                raise ApiError(HTTPStatus.NOT_FOUND, "Tag not found")
            return HTTPStatus.OK, {"message": "Tag deleted successfully"}

    @router.route("/api/paragraphs/<int:p_id>/tags", methods=("POST",))
    def tag_paragraph(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        p_id = ctx.params["p_id"]
        data = require_dict(ctx.body)
        raw_tag_ids = data.get("tag_ids", [])
        if not isinstance(raw_tag_ids, list):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Field 'tag_ids' must be a list")

        tag_ids: list[int] = []
        seen: set[int] = set()
        for item in raw_tag_ids:
            tid = parse_optional_int(item, "tag_ids")
            if tid is None:
                raise ApiError(HTTPStatus.BAD_REQUEST, "Each tag id must be an integer")
            if tid not in seen:
                seen.add(tid)
                tag_ids.append(tid)

        with db_connection() as conn:
            para = conn.execute(
                "SELECT project_id FROM paragraphs WHERE id = ?", (p_id,)
            ).fetchone()
            if para is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "Paragraph not found")
            project_id = para["project_id"]

            if tag_ids:
                project_tag_ids = {
                    int(r["id"])
                    for r in conn.execute(
                        "SELECT id FROM tags WHERE project_id = ?",
                        (project_id,),
                    ).fetchall()
                }
                if not set(tag_ids).issubset(project_tag_ids):
                    raise ApiError(
                        HTTPStatus.BAD_REQUEST,
                        "One or more tag IDs do not belong to this project",
                    )

            conn.execute("DELETE FROM paragraph_tags WHERE paragraph_id = ?", (p_id,))
            for tid in tag_ids:
                conn.execute(
                    "INSERT INTO paragraph_tags (paragraph_id, tag_id) VALUES (?, ?)",
                    (p_id, tid),
                )
            conn.commit()
            return HTTPStatus.OK, {"message": "Tags updated successfully"}
