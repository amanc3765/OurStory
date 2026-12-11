"""Route registration hub for all OurStory backend API modules."""

from __future__ import annotations

from backend.http_utils import Router
from backend.routes.bytes_api import register_bytes_routes
from backend.routes.folders import register_folder_routes
from backend.routes.ideas import register_idea_routes
from backend.routes.notes import register_notes_routes
from backend.routes.paragraphs import register_paragraph_routes
from backend.routes.projects import register_project_routes
from backend.routes.scripts_api import register_script_routes
from backend.routes.tags import register_tag_routes


def create_router() -> Router:
    router = Router()
    register_bytes_routes(router)
    register_folder_routes(router)
    register_project_routes(router)
    register_paragraph_routes(router)
    register_tag_routes(router)
    register_notes_routes(router)
    register_idea_routes(router)
    register_script_routes(router)
    return router
