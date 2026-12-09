"""HTTP request handler and server factory for OurStory."""

from __future__ import annotations

from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import logging
import sqlite3

from backend import config
from backend.http_utils import (
    ApiError,
    RequestContext,
    check_local_api_guard,
    parse_query,
    read_json_body,
    resolve_static_file,
)
from backend.routes import create_router

logger = logging.getLogger("ourstory")
ROUTER = create_router()


class ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True


class OurStoryRequestHandler(BaseHTTPRequestHandler):
    server_version = "OurStoryLocal"
    sys_version = ""

    def _send_security_headers(self, *, is_api: bool = False) -> None:
        self.send_header("Content-Security-Policy", config.CSP_HEADER)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        self.send_header("Cache-Control", "no-store" if is_api else "no-cache")

    def _send_plain_status(
        self,
        status: HTTPStatus,
        message: str,
        *,
        extra_headers: dict[str, str] | None = None,
        include_body: bool = True,
    ) -> None:
        body = f"{status.value} {message}\n".encode("utf-8")
        self.send_response(status)
        self._send_security_headers(is_api=False)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if extra_headers:
            for key, value in extra_headers.items():
                self.send_header(key, value)
        self.end_headers()
        if include_body:
            self.wfile.write(body)

    def _send_json(
        self,
        status: HTTPStatus,
        payload: object,
        *,
        extra_headers: dict[str, str] | None = None,
        include_body: bool = True,
    ) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._send_security_headers(is_api=True)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if extra_headers:
            for key, value in extra_headers.items():
                self.send_header(key, value)
        self.end_headers()
        if include_body:
            self.wfile.write(body)

    def _dispatch_api(self, method: str, *, include_body: bool = True) -> None:
        is_mutation = method in ("POST", "PUT", "DELETE")
        guard_error = check_local_api_guard(
            self.headers, require_mutation_header=is_mutation
        )
        if guard_error is not None:
            self._send_json(HTTPStatus.FORBIDDEN, {"error": guard_error}, include_body=include_body)
            return

        clean_path, query = parse_query(self.path)
        entry, params, allowed = ROUTER.match(method, clean_path)
        if entry is None:
            if allowed:
                self._send_json(
                    HTTPStatus.METHOD_NOT_ALLOWED,
                    {"error": "Method not allowed"},
                    extra_headers={"Allow": ", ".join(allowed)},
                    include_body=include_body,
                )
            else:
                self._send_json(
                    HTTPStatus.NOT_FOUND,
                    {"error": "Unknown API endpoint"},
                    include_body=include_body,
                )
            return

        body_data = None
        if method in ("POST", "PUT"):
            try:
                body_data = read_json_body(
                    self.headers, self.rfile, max_bytes=entry.max_body_bytes
                )
            except ApiError as exc:
                self._send_json(exc.status, {"error": exc.message}, include_body=include_body)
                return

        ctx = RequestContext(
            method=method,
            path=clean_path,
            query=query,
            params=params,
            body=body_data,
        )
        try:
            status, payload = entry.handler(ctx)
        except ApiError as exc:
            self._send_json(exc.status, {"error": exc.message}, include_body=include_body)
            return
        except sqlite3.Error:
            logger.exception("Database error during %s %s", method, clean_path)
            self._send_json(
                HTTPStatus.INTERNAL_SERVER_ERROR,
                {"error": "Database error occurred"},
                include_body=include_body,
            )
            return
        except Exception:
            logger.exception("Unexpected error during %s %s", method, clean_path)
            self._send_json(
                HTTPStatus.INTERNAL_SERVER_ERROR,
                {"error": "Internal server error"},
                include_body=include_body,
            )
            return

        self._send_json(status, payload, include_body=include_body)

    def _handle_read(self, *, include_body: bool) -> None:
        clean_path, _ = parse_query(self.path)
        if clean_path.startswith("/api/"):
            self._dispatch_api("GET", include_body=include_body)
            return

        result = resolve_static_file(self.path)
        if result is None:
            if clean_path == "/favicon.ico":
                self.send_response(HTTPStatus.NO_CONTENT)
                self._send_security_headers(is_api=False)
                self.end_headers()
                return
            self._send_plain_status(HTTPStatus.NOT_FOUND, "Not Found", include_body=include_body)
            return

        file_path, mime_type = result
        headers_sent = False
        try:
            file_size = file_path.stat().st_size
            with file_path.open("rb") as handle:
                self.send_response(HTTPStatus.OK)
                self._send_security_headers(is_api=False)
                self.send_header("Content-Type", mime_type)
                self.send_header("Content-Length", str(file_size))
                self.end_headers()
                headers_sent = True
                if include_body:
                    while True:
                        chunk = handle.read(config.CHUNK_SIZE)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
        except BrokenPipeError:
            pass
        except OSError:
            if not headers_sent:
                self._send_plain_status(
                    HTTPStatus.INTERNAL_SERVER_ERROR,
                    "Internal Server Error",
                    include_body=include_body,
                )

    # TODO(security): PUT and DELETE are enabled strictly for localhost /api/* CRUD
    # (guarded by Host/Origin + X-OurStory-Client checks). Static routes reject mutations with 405.
    def do_GET(self) -> None:  # noqa: N802
        self._handle_read(include_body=True)

    def do_HEAD(self) -> None:  # noqa: N802
        self._handle_read(include_body=False)

    def do_POST(self) -> None:  # noqa: N802
        clean_path, _ = parse_query(self.path)
        if clean_path.startswith("/api/"):
            self._dispatch_api("POST")
            return
        self._method_not_allowed()

    def do_PUT(self) -> None:  # noqa: N802
        clean_path, _ = parse_query(self.path)
        if clean_path.startswith("/api/"):
            self._dispatch_api("PUT")
            return
        self._method_not_allowed()

    def do_DELETE(self) -> None:  # noqa: N802
        clean_path, _ = parse_query(self.path)
        if clean_path.startswith("/api/"):
            self._dispatch_api("DELETE")
            return
        self._method_not_allowed()

    def _method_not_allowed(self) -> None:
        self._send_plain_status(
            HTTPStatus.METHOD_NOT_ALLOWED,
            "Method Not Allowed",
            extra_headers={"Allow": "GET, HEAD"},
        )

    do_PATCH = _method_not_allowed  # noqa: N815
    do_OPTIONS = _method_not_allowed  # noqa: N815
    do_TRACE = _method_not_allowed  # noqa: N815
    do_CONNECT = _method_not_allowed  # noqa: N815
