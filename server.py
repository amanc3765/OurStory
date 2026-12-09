#!/usr/bin/env python3
"""OurStory local web server — zero third-party dependencies (Python 3 stdlib only).

Serves the unified frontend (NoteMaker + History Bytes) and local REST APIs
strictly on http://127.0.0.1:8080 (or --port / $PORT).
"""

from __future__ import annotations

import argparse
import os
import sys

from backend import config
from backend.app import OurStoryRequestHandler, ReusableThreadingHTTPServer
from backend.database import ensure_database_ready


def parse_port(raw_value: str) -> int:
    try:
        port = int(raw_value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError(f"Invalid port: {raw_value!r}") from exc
    if not (1 <= port <= 65535):
        raise argparse.ArgumentTypeError("Port must be between 1 and 65535")
    return port


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Run the local OurStory server (NoteMaker + History Bytes)."
    )
    parser.add_argument(
        "-p",
        "--port",
        type=parse_port,
        default=None,
        help=f"Local TCP port to listen on (default: $PORT or {config.DEFAULT_PORT}).",
    )
    args = parser.parse_args()

    if args.port is None:
        raw_env_port = os.environ.get("PORT", str(config.DEFAULT_PORT))
        try:
            port = parse_port(raw_env_port)
        except argparse.ArgumentTypeError as exc:
            parser.error(f"Invalid PORT environment variable: {exc}")
    else:
        port = args.port

    ensure_database_ready()

    try:
        server = ReusableThreadingHTTPServer(
            (config.HOST, port), OurStoryRequestHandler
        )
    except OSError as exc:
        print(
            f"Could not start server on http://{config.HOST}:{port} — {exc}",
            file=sys.stderr,
        )
        return 1

    print(f"Serving OurStory at http://{config.HOST}:{port} (press Ctrl+C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping OurStory server...")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
