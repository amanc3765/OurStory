"""SQLite database access, initialization, and idempotent migrations for NoteMaker."""

from __future__ import annotations

from contextlib import contextmanager
from pathlib import Path
import sqlite3
from typing import Iterator

from backend import config

_DB_PATH: Path = config.DATABASE_FILE


def get_database_path() -> Path:
    return _DB_PATH


def set_database_path(path: Path) -> None:
    """Allow tests/validators to isolate SQLite operations in a temp directory."""
    global _DB_PATH
    _DB_PATH = Path(path)


@contextmanager
def db_connection() -> Iterator[sqlite3.Connection]:
    """Yield a configured SQLite connection with foreign keys enabled."""
    db_path = get_database_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
    finally:
        conn.close()


def init_db() -> None:
    """Create database tables from schema.sql if not yet initialized."""
    schema_sql = config.SCHEMA_FILE.read_text(encoding="utf-8")
    with db_connection() as conn:
        conn.executescript(schema_sql)
        conn.execute("INSERT INTO projects (name) VALUES (?)", ("Default Project",))
        conn.commit()


def ensure_database_ready() -> None:
    """Initialize DB if absent, then run idempotent schema & data migrations."""
    if not get_database_path().exists():
        init_db()
    run_migrations()


def run_migrations() -> None:
    """Idempotently migrate older NoteMaker SQLite databases to the current schema."""
    with db_connection() as conn:
        # 1. Ensure folders table exists
        row = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='folders'"
        ).fetchone()
        if row is None:
            conn.execute(
                """
                CREATE TABLE folders (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    parent_id INTEGER,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (parent_id) REFERENCES folders(id) ON DELETE CASCADE
                )
                """
            )
            conn.commit()

        # 2. Ensure projects.folder_id exists
        proj_cols = {
            r["name"] for r in conn.execute("PRAGMA table_info(projects)").fetchall()
        }
        if "folder_id" not in proj_cols:
            conn.execute(
                "ALTER TABLE projects ADD COLUMN folder_id INTEGER REFERENCES folders(id) ON DELETE CASCADE"
            )
            conn.commit()

        # 3. Ensure projects.bookmarked_paragraph_id exists
        if "bookmarked_paragraph_id" not in proj_cols:
            conn.execute(
                "ALTER TABLE projects ADD COLUMN bookmarked_paragraph_id INTEGER REFERENCES paragraphs(id) ON DELETE SET NULL"
            )
            conn.commit()

        # 4. Ensure paragraphs.order_idx exists and backfill any NULL order_idx rows
        para_cols = {
            r["name"] for r in conn.execute("PRAGMA table_info(paragraphs)").fetchall()
        }
        if "order_idx" not in para_cols:
            conn.execute("ALTER TABLE paragraphs ADD COLUMN order_idx INTEGER")
            conn.commit()

        null_projects = conn.execute(
            "SELECT DISTINCT project_id FROM paragraphs WHERE order_idx IS NULL"
        ).fetchall()
        for proj_row in null_projects:
            pid = proj_row["project_id"]
            max_idx_row = conn.execute(
                "SELECT MAX(order_idx) AS m FROM paragraphs WHERE project_id = ? AND order_idx IS NOT NULL",
                (pid,),
            ).fetchone()
            next_idx = 0 if max_idx_row["m"] is None else int(max_idx_row["m"]) + 1
            null_rows = conn.execute(
                "SELECT id FROM paragraphs WHERE project_id = ? AND order_idx IS NULL ORDER BY id ASC",
                (pid,),
            ).fetchall()
            for r in null_rows:
                conn.execute(
                    "UPDATE paragraphs SET order_idx = ? WHERE id = ?",
                    (next_idx, r["id"]),
                )
                next_idx += 1
        if null_projects:
            conn.commit()

        # 5. Ensure tags.order_idx exists and backfill NULLs
        tag_cols = {
            r["name"] for r in conn.execute("PRAGMA table_info(tags)").fetchall()
        }
        if "order_idx" not in tag_cols:
            conn.execute("ALTER TABLE tags ADD COLUMN order_idx INTEGER")
            conn.commit()

        null_tag_groups = conn.execute(
            "SELECT DISTINCT project_id, parent_id FROM tags WHERE order_idx IS NULL"
        ).fetchall()
        for grp in null_tag_groups:
            pid = grp["project_id"]
            parent_id = grp["parent_id"]
            if parent_id is None:
                rows = conn.execute(
                    "SELECT id FROM tags WHERE project_id = ? AND parent_id IS NULL ORDER BY id ASC",
                    (pid,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT id FROM tags WHERE project_id = ? AND parent_id = ? ORDER BY id ASC",
                    (pid, parent_id),
                ).fetchall()
            for idx, r in enumerate(rows):
                conn.execute(
                    "UPDATE tags SET order_idx = ? WHERE id = ?", (idx, r["id"])
                )
        if null_tag_groups:
            conn.commit()

        # 6. Ensure tags.color exists
        if "color" not in tag_cols:
            conn.execute("ALTER TABLE tags ADD COLUMN color TEXT")
            conn.commit()

        # 7. Ensure scripts table exists (Video Scripts workspace)
        scripts_tbl = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='scripts'"
        ).fetchone()
        if scripts_tbl is None:
            conn.execute(
                """
                CREATE TABLE scripts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    episode_number INTEGER,
                    period TEXT NOT NULL DEFAULT 'ancient',
                    series TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'draft',
                    date_span TEXT NOT NULL DEFAULT '',
                    summary TEXT NOT NULL DEFAULT '',
                    content TEXT NOT NULL DEFAULT '',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.commit()
        else:
            conn.execute(
                "UPDATE scripts SET period = 'ancient' WHERE period NOT IN ('ancient', 'medieval', 'modern', 'post-modern')"
            )
            conn.commit()

        # 8. Ensure note_ideas table exists (NoteMaker Tree -> Video Script Ideas)
        ideas_tbl = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='note_ideas'"
        ).fetchone()
        if ideas_tbl is None:
            conn.execute(
                """
                CREATE TABLE note_ideas (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    project_id INTEGER NOT NULL,
                    node_type TEXT NOT NULL CHECK (node_type IN ('tag', 'paragraph')),
                    tag_id INTEGER,
                    paragraph_id INTEGER,
                    idea_text TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
                    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE,
                    FOREIGN KEY (paragraph_id) REFERENCES paragraphs(id) ON DELETE CASCADE
                )
                """
            )
            conn.commit()
