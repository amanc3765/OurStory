"""Central configuration, security constants, and paths for OurStory."""

from __future__ import annotations

import os
from pathlib import Path

# Strictly bind to local loopback — never 0.0.0.0.
HOST = "127.0.0.1"
DEFAULT_PORT = 8080
CHUNK_SIZE = 65_536

# Request size limits
MAX_API_BODY_BYTES = 262_144       # 256 KiB cap for standard JSON API payloads
MAX_SCRIPT_BODY_BYTES = 524_288    # 512 KiB cap for long video script payloads
MAX_IMPORT_BODY_BYTES = 2_097_152  # 2 MiB cap for chapter text import payloads

# Text & field length limits
MAX_NAME_LEN = 200
MAX_PARAGRAPH_LEN = 50_000
MAX_BYTE_QUESTION_LEN = 300
MAX_BYTE_EXPLANATION_LEN = 5_000
MAX_BYTE_META_LEN = 80
MAX_SCRIPT_TITLE_LEN = 240
MAX_SCRIPT_META_LEN = 120
MAX_SCRIPT_SUMMARY_LEN = 1_000
MAX_SCRIPT_CONTENT_LEN = 200_000
MAX_IDEA_TEXT_LEN = 5_000
MAX_TAG_DEPTH = 4

# Directory layout
ROOT_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT_DIR / "frontend"
FRONTEND_PREFIX = str(FRONTEND_DIR.resolve()) + os.sep
DATA_DIR = ROOT_DIR / "data"
BYTES_FILE = DATA_DIR / "bytes.json"
DATABASE_FILE = DATA_DIR / "ourstory.db"
SCHEMA_FILE = Path(__file__).resolve().parent / "database" / "schema.sql"

# Allowed tag highlight colors (NoteMaker sidebar)
ALLOWED_TAG_COLORS = frozenset({"green", "blue", "purple", "amber", "red"})

# Allowed video script periods (4 historical parts) & workflow statuses
ALLOWED_SCRIPT_PERIODS = frozenset({"ancient", "medieval", "modern", "post-modern"})
ALLOWED_SCRIPT_STATUSES = frozenset({"idea", "outline", "draft", "ready", "filmed", "published"})
ALLOWED_IDEA_NODE_TYPES = frozenset({"tag", "paragraph"})

# Allowed static asset MIME types (strict allow-list; never exposes .py, .db, .md, etc.)
ALLOWED_MIME_TYPES: dict[str, str] = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
}

# TODO(security): OurStory is designed as a single-user local workspace served strictly
# over loopback (127.0.0.1). If ever deployed remotely or for multiple users:
#   1. Serve behind HTTPS/TLS (1.2+) rather than plain HTTP.
#   2. Add server-side authentication, session management (HttpOnly/Secure/SameSite cookies),
#      per-user authorization checks, and API rate limiting.
#   3. Replace local SQLite file permissions with an isolated multi-tenant DB user.
CSP_HEADER = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' https://fonts.googleapis.com; "
    "font-src 'self' https://fonts.gstatic.com; "
    "img-src 'self' data:; "
    "connect-src 'self'; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "frame-ancestors 'none'; "
    "form-action 'none'"
)
