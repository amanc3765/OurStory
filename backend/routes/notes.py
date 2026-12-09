"""Hierarchical Notes tree aggregation route (reused from NoteMaker)."""

from __future__ import annotations

from http import HTTPStatus
from typing import Any

from backend.database import db_connection
from backend.http_utils import RequestContext, Router


def _build_tree(
    tags: list[dict[str, Any]], paragraphs_by_tag: dict[int, list[dict[str, Any]]]
) -> list[dict[str, Any]]:
    tag_dict: dict[int, dict[str, Any]] = {
        int(t["id"]): {
            **t,
            "children": [],
            "paragraphs": paragraphs_by_tag.get(int(t["id"]), []),
        }
        for t in tags
    }
    root_nodes: list[dict[str, Any]] = []

    for t in tags:
        node = tag_dict[int(t["id"])]
        parent_id = t["parent_id"]
        if parent_id is None:
            root_nodes.append(node)
        else:
            parent = tag_dict.get(int(parent_id))
            if parent is not None:
                parent["children"].append(node)

    return root_nodes


def register_notes_routes(router: Router) -> None:
    @router.route("/api/notes", methods=("GET",))
    def get_notes(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        project_id = ctx.query_int("project_id", required=True)
        with db_connection() as conn:
            tag_rows = conn.execute(
                "SELECT * FROM tags WHERE project_id = ? ORDER BY order_idx ASC, id ASC",
                (project_id,),
            ).fetchall()
            tags = [dict(r) for r in tag_rows]

            assoc_rows = conn.execute(
                """
                SELECT pt.tag_id, p.id, p.content, p.created_at
                FROM paragraph_tags pt
                JOIN paragraphs p ON pt.paragraph_id = p.id
                WHERE p.project_id = ?
                ORDER BY p.order_idx ASC, p.id ASC
                """,
                (project_id,),
            ).fetchall()

            paragraphs_by_tag: dict[int, list[dict[str, Any]]] = {}
            for row in assoc_rows:
                paragraphs_by_tag.setdefault(int(row["tag_id"]), []).append(
                    {
                        "id": row["id"],
                        "content": row["content"],
                        "created_at": row["created_at"],
                    }
                )

            return HTTPStatus.OK, _build_tree(tags, paragraphs_by_tag)
