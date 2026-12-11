# OurStory — Indian History Notes & Bytes

A unified, modular, zero-dependency local web application consolidating:

1. **NoteMaker** (from `Indian-History/NoteMaker`): Hierarchical chapter note-taking — organize chapters inside nested folders, import `.txt`/`.md` chapters or paste text to split into paragraphs, build a 4-level drag-and-drop tag hierarchy with status colors, assort paragraphs in list or Focus View, browse collapsible hierarchical notes, and export clean H1–H4 Markdown.
2. **Bytes** (from `Sutra`, without the raw Notes tab): Everyday history bytes — browse, search (`/`), filter by Time Period / Sub-Period / Theme, sort & group (`Chronological`, `Group by Theme`, `A → Z`, `Z → A`), open the Focus Reader (`#byte/<id>`), pull a random thread, and add/edit/re-sort/delete bytes directly in `data/bytes.json`.
3. **Scripts**: Dedicated video script library & writing studio — store a separate script per video across eras and series, track workflow status (`Idea` -> `Outline` -> `Draft` -> `Ready` -> `Filmed` -> `Published`), switch between Cards and Compact List views for large libraries, write with Split/Write/Preview teleprompter modes, track live word count & estimated spoken runtime, and batch-import or export `.md` scripts.

Built with a simple, scalable stack: **Python 3 standard library** (`http.server` + `sqlite3` + `json`) and **vanilla HTML, modular CSS, and native ES modules** — zero build step and zero third-party packages.

---

## Project Structure

```text
OurStory/
├── server.py                      # Local HTTP server CLI (127.0.0.1:8080)
├── backend/
│   ├── config.py                  # Paths, CSP, MIME allow-list, size limits
│   ├── http_utils.py              # Lightweight router, static resolver, CSRF/Host guards
│   ├── app.py                     # Request handler wiring static assets & REST routes
│   ├── database/
│   │   ├── __init__.py            # SQLite connection manager, init & idempotent migrations
│   │   └── schema.sql             # Folders, projects, paragraphs, tags, paragraph_tags
│   └── routes/
│       ├── __init__.py            # Route registry
│       ├── bytes_api.py           # /api/bytes (GET/POST/PUT/DELETE -> data/bytes.json)
│       ├── folders.py             # /api/folders
│       ├── projects.py            # /api/projects
│       ├── paragraphs.py          # /api/paragraphs (+ reorder & extract_content)
│       ├── tags.py                # /api/tags (+ depth-4 / cycle checks & paragraph tagging)
│       ├── notes.py               # /api/notes (hierarchical tree builder)
│       ├── ideas.py               # /api/ideas (script ideas linked to tree tags/paragraphs)
│       └── scripts_api.py         # /api/scripts (video scripts CRUD)
├── data/
│   ├── bytes.json                 # History bytes dataset & period/sub-period/theme metadata
│   └── ourstory.db                # NoteMaker SQLite database
├── frontend/
│   ├── index.html                 # Unified two-tab shell & accessible modals
│   ├── css/
│   │   ├── tokens.css             # Shared warm archival dark design tokens
│   │   ├── base.css               # Header, tabs, buttons, modals, toasts, footer
│   │   ├── bytes-controls.css     # Timeline strip, filter pills, sort & status bar
│   │   ├── bytes-cards.css        # Byte cards, grouped sections, dividers
│   │   ├── bytes-reader.css       # Byte focus reader & byte editor modal
│   │   ├── notemaker-layout.css   # Explorer breadcrumbs, folder grid, workspace layout
│   │   ├── notemaker-tree.css     # Sidebar drag-and-drop tag tree & notes tree
│   │   ├── notemaker-views.css    # Paragraph cards, dropdowns, focus view, import modal
│   │   └── scripts.css            # Video scripts library (cards/list) & writing studio
│   └── js/
│       ├── main.js                # App shell entrypoint, tab switcher & hash routing
│       ├── shared/                # Reusable DOM helpers, inline SVG icons, API client, modals
│       ├── bytes/                 # Bytes feature modules (state, api, filters, grid, reader, editor)
│       ├── notemaker/             # NoteMaker feature modules (state, api, explorer, tags, paragraphs, focus, notesTree)
│       └── scripts/               # Video scripts modules (state, api, library, editor, index)
└── scripts/
    └── validate.py                # Zero-dependency schema, DOM, security & API test suite
```

---

## Running Locally

```bash
python3 server.py
# Open http://127.0.0.1:8080
```

Custom port:

```bash
python3 server.py --port 8081
```

## Validating & Testing

```bash
python3 scripts/validate.py
```

Runs schema validation on `data/bytes.json`, HTML/JS DOM ID parity, strict XSS/CSP static checks, ES-module syntax checks, static asset security tests, and full isolated API CRUD tests for both Bytes and NoteMaker.
