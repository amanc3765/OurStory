"""Nested folder CRUD routes (reused from NoteMaker)."""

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


def register_folder_routes(router: Router) -> None:
    @router.route("/api/folders", methods=("GET",))
    def get_folders(_ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        with db_connection() as conn:
            rows = conn.execute("SELECT * FROM folders ORDER BY name ASC").fetchall()
            return HTTPStatus.OK, [dict(r) for r in rows]

    @router.route("/api/folders", methods=("POST",))
    def create_folder(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        data = require_dict(ctx.body)
        name = parse_required_text(data.get("name"), "name", max_len=config.MAX_NAME_LEN)
        parent_id = parse_optional_int(data.get("parent_id"), "parent_id")

        with db_connection() as conn:
            if parent_id is not None:
                exists = conn.execute(
                    "SELECT id FROM folders WHERE id = ?", (parent_id,)
                ).fetchone()
                if exists is None:
                    raise ApiError(HTTPStatus.NOT_FOUND, "Parent folder not found")

            cursor = conn.execute(
                "INSERT INTO folders (name, parent_id) VALUES (?, ?)",
                (name, parent_id),
            )
            conn.commit()
            return (
                HTTPStatus.CREATED,
                {"id": cursor.lastrowid, "name": name, "parent_id": parent_id},
            )

    @router.route("/api/folders/<int:f_id>", methods=("PUT",))
    def update_folder(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        f_id = ctx.params["f_id"]
        data = require_dict(ctx.body)

        with db_connection() as conn:
            existing = conn.execute(
                "SELECT * FROM folders WHERE id = ?", (f_id,)
            ).fetchone()
            if existing is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "Folder not found")

            if "name" in data and data["name"] is not None:
                name = parse_required_text(data["name"], "name", max_len=config.MAX_NAME_LEN)
                conn.execute("UPDATE folders SET name = ? WHERE id = ?", (name, f_id))

            if "parent_id" in data:
                parent_id = parse_optional_int(data.get("parent_id"), "parent_id")
                if parent_id == f_id:
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A folder cannot be its own parent")
                if parent_id is not None:
                    target = conn.execute(
                        "SELECT id FROM folders WHERE id = ?", (parent_id,)
                    ).fetchone()
                    if target is None:
                        raise ApiError(HTTPStatus.NOT_FOUND, "Target parent folder not found")

                    # Prevent circular hierarchy
                    curr = parent_id
                    while curr is not None:
                        row = conn.execute(
                            "SELECT parent_id FROM folders WHERE id = ?", (curr,)
                        ).fetchone()
                        if row is None:
                            break
                        if row["parent_id"] == f_id:
                            raise ApiError(
                                HTTPStatus.BAD_REQUEST, "Circular hierarchy is not allowed"
                            )
                        curr = row["parent_id"]

                conn.execute(
                    "UPDATE folders SET parent_id = ? WHERE id = ?", (parent_id, f_id)
                )

            conn.commit()
            updated = conn.execute(
                "SELECT * FROM folders WHERE id = ?", (f_id,)
            ).fetchone()
            return HTTPStatus.OK, dict(updated)

    @router.route("/api/folders/<int:f_id>", methods=("DELETE",))
    def delete_folder(ctx: RequestContext) -> tuple[HTTPStatus, Any]:
        f_id = ctx.params["f_id"]
        with db_connection() as conn:
            cursor = conn.execute("DELETE FROM folders WHERE id = ?", (f_id,))
            conn.commit()
            if cursor.rowcount == 0:
                raise ApiError(HTTPStatus.NOT_FOUND, "Folder not found")
            return HTTPStatus.OK, {"message": "Folder deleted successfully"}
