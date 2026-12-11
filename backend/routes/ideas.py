"""NoteMaker Tree Ideas routes — links script ideas to any tag or paragraph node."""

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


def _load_project_context(conn: sqlite3.Connection, project_id: int) -> dict[str, Any]:
    """Build lookup maps for tag paths, subtree paragraph counts, and paragraph positions."""
    tag_rows = conn.execute(
        "SELECT id, name, parent_id FROM tags WHERE project_id = ? ORDER BY order_idx ASC, id ASC",
        (project_id,),
    ).fetchall()
    tags_by_id: dict[int, dict[str, Any]] = {int(r["id"]): dict(r) for r in tag_rows}
    children_by_parent: dict[int | None, list[int]] = {}
    for tid, t in tags_by_id.items():
        children_by_parent.setdefault(t["parent_id"], []).append(tid)

    para_rows = conn.execute(
        "SELECT id, content FROM paragraphs WHERE project_id = ? ORDER BY order_idx ASC, id ASC",
        (project_id,),
    ).fetchall()
    para_info: dict[int, dict[str, Any]] = {}
    for idx, r in enumerate(para_rows, start=1):
        snippet = " ".join(str(r["content"]).split())
        if len(snippet) > 120:
            snippet = snippet[:120].rstrip() + "..."
        para_info[int(r["id"])] = {"number": idx, "preview": snippet}

    assoc_rows = conn.execute(
        """
        SELECT pt.tag_id, pt.paragraph_id
        FROM paragraph_tags pt
        JOIN paragraphs p ON p.id = pt.paragraph_id
        WHERE p.project_id = ?
        """,
        (project_id,),
    ).fetchall()
    direct_paras_by_tag: dict[int, set[int]] = {}
    for r in assoc_rows:
        direct_paras_by_tag.setdefault(int(r["tag_id"]), set()).add(int(r["paragraph_id"]))

    def tag_path(tag_id: int) -> str:
        parts: list[str] = []
        curr: int | None = tag_id
        seen: set[int] = set()
        while curr is not None and curr not in seen:
            seen.add(curr)
            node = tags_by_id.get(curr)
            if node is None:
                break
            parts.append(str(node["name"]))
            curr = node["parent_id"]
        parts.reverse()
        return " \u203a ".join(parts)

    def subtree_para_ids(tag_id: int, seen: set[int] | None = None) -> set[int]:
        if seen is None:
            seen = set()
        if tag_id in seen:
            return set()
        seen.add(tag_id)
        result = set(direct_paras_by_tag.get(tag_id, set()))
        for child_id in children_by_parent.get(tag_id, []):
            result.update(subtree_para_ids(child_id, seen))
        return result

    return {
        "tags_by_id": tags_by_id,
        "para_info": para_info,
        "tag_path": tag_path,
        "subtree_para_ids": subtree_para_ids,
    }


def _enrich_idea(row: sqlite3.Row, ctx_maps: dict[str, Any]) -> dict[str, Any]:
    item = dict(row)
    if item["node_type"] == "tag" and item["tag_id"] is not None:
        tid = int(item["tag_id"])
        tag = ctx_maps["tags_by_id"].get(tid)
        item["tag_name"] = tag["name"] if tag else f"Tag #{tid}"
        item["tag_path"] = ctx_maps["tag_path"](tid) if tag else f"Tag #{tid}"
        item["subtree_paragraph_count"] = len(ctx_maps["subtree_para_ids"](tid))
        item["paragraph_number"] = None
        item["paragraph_preview"] = ""
    elif item["node_type"] == "paragraph" and item["paragraph_id"] is not None:
        pid = int(item["paragraph_id"])
        pinfo = ctx_maps["para_info"].get(pid)
        item["tag_name"] = None
        item["tag_path"] = None
        item["subtree_paragraph_count"] = 1
        item["paragraph_number"] = pinfo["number"] if pinfo else None
        item["paragraph_preview"] = pinfo["preview"] if pinfo else ""
    else:
        item["tag_name"] = None
        item["tag_path"] = None
        item["subtree_paragraph_count"] = 0
        item["paragraph_number"] = None
        item["paragraph_preview"] = ""
    return item


def register_idea_routes(router: Router) -> None:
    @router.route("/api/ideas", methods=("GET",))
    def get_ideas(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        project_id = ctx.query_int("project_id", required=True)
        with db_connection() as conn:
            ctx_maps = _load_project_context(conn, project_id)
            rows = conn.execute(
                "SELECT * FROM note_ideas WHERE project_id = ? ORDER BY created_at ASC, id ASC",
                (project_id,),
            ).fetchall()
            return HTTPStatus.OK, [_enrich_idea(r, ctx_maps) for r in rows]

    @router.route("/api/ideas", methods=("POST",))
    def create_idea(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        data = require_dict(ctx.body)
        project_id = parse_optional_int(data.get("project_id"), "project_id")
        if project_id is None:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Field 'project_id' is required")

        node_type = data.get("node_type")
        if not isinstance(node_type, str) or node_type not in config.ALLOWED_IDEA_NODE_TYPES:
            raise ApiError(
                HTTPStatus.BAD_REQUEST,
                "Field 'node_type' must be 'tag' or 'paragraph'",
            )

        idea_text = parse_required_text(
            data.get("idea_text"), "idea_text", max_len=config.MAX_IDEA_TEXT_LEN
        )
        tag_id = parse_optional_int(data.get("tag_id"), "tag_id")
        paragraph_id = parse_optional_int(data.get("paragraph_id"), "paragraph_id")

        with db_connection() as conn:
            proj = conn.execute(
                "SELECT id FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if proj is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "Project not found")

            if node_type == "tag":
                if tag_id is None:
                    raise ApiError(
                        HTTPStatus.BAD_REQUEST,
                        "Field 'tag_id' is required when node_type is 'tag'",
                    )
                tag_row = conn.execute(
                    "SELECT id FROM tags WHERE id = ? AND project_id = ?",
                    (tag_id, project_id),
                ).fetchone()
                if tag_row is None:
                    raise ApiError(
                        HTTPStatus.NOT_FOUND,
                        "Tag does not exist in this project",
                    )
                paragraph_id = None
            else:
                if paragraph_id is None:
                    raise ApiError(
                        HTTPStatus.BAD_REQUEST,
                        "Field 'paragraph_id' is required when node_type is 'paragraph'",
                    )
                para_row = conn.execute(
                    "SELECT id FROM paragraphs WHERE id = ? AND project_id = ?",
                    (paragraph_id, project_id),
                ).fetchone()
                if para_row is None:
                    raise ApiError(
                        HTTPStatus.NOT_FOUND,
                        "Paragraph does not exist in this project",
                    )
                tag_id = None

            cursor = conn.execute(
                """
                INSERT INTO note_ideas (project_id, node_type, tag_id, paragraph_id, idea_text)
                VALUES (?, ?, ?, ?, ?)
                """,
                (project_id, node_type, tag_id, paragraph_id, idea_text),
            )
            conn.commit()

            created = conn.execute(
                "SELECT * FROM note_ideas WHERE id = ?", (cursor.lastrowid,)
            ).fetchone()
            ctx_maps = _load_project_context(conn, project_id)
            return HTTPStatus.CREATED, _enrich_idea(created, ctx_maps)

    @router.route("/api/ideas/<int:idea_id>", methods=("PUT",))
    def update_idea(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        idea_id = ctx.params["idea_id"]
        data = require_dict(ctx.body)
        idea_text = parse_required_text(
            data.get("idea_text"), "idea_text", max_len=config.MAX_IDEA_TEXT_LEN
        )

        with db_connection() as conn:
            existing = conn.execute(
                "SELECT * FROM note_ideas WHERE id = ?", (idea_id,)
            ).fetchone()
            if existing is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "Idea not found")

            conn.execute(
                """
                UPDATE note_ideas
                SET idea_text = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (idea_text, idea_id),
            )
            conn.commit()
            updated = conn.execute(
                "SELECT * FROM note_ideas WHERE id = ?", (idea_id,)
            ).fetchone()
            ctx_maps = _load_project_context(conn, int(existing["project_id"]))
            return HTTPStatus.OK, _enrich_idea(updated, ctx_maps)

    @router.route("/api/ideas/<int:idea_id>", methods=("DELETE",))
    def delete_idea(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        idea_id = ctx.params["idea_id"]
        with db_connection() as conn:
            cursor = conn.execute("DELETE FROM note_ideas WHERE id = ?", (idea_id,))
            conn.commit()
            if cursor.rowcount == 0:
                raise ApiError(HTTPStatus.NOT_FOUND, "Idea not found")
            return HTTPStatus.OK, {"deleted": idea_id}
