"""Start the app.

    python -m backend.run dev    API and frontend with live reload, http://localhost:5173
    python -m backend.run prod   build the frontend, then serve everything on one port
"""
import argparse
import os
import shutil
import subprocess
import sys
import time

from .config import DB_PATH, ROOT

FRONTEND = ROOT / "frontend"


def npm(*args: str) -> list[str]:
    program = shutil.which("npm")
    if not program:
        sys.exit("npm was not found. Install Node.js 22 or newer first.")
    return [program, *args]


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m backend.run")
    parser.add_argument("mode", choices=["dev", "prod"])
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", 8000)),
                        help="port for prod (default 8000)")
    parser.add_argument("--host", default="127.0.0.1",
                        help="address for prod; use 0.0.0.0 to allow other devices")
    args = parser.parse_args()

    if not DB_PATH.exists():
        subprocess.run([sys.executable, "-m", "backend.import_data"], cwd=ROOT, check=True)
    if not (FRONTEND / "node_modules").exists():
        subprocess.run(npm("ci"), cwd=FRONTEND, check=True)

    server = [sys.executable, "-m", "uvicorn", "backend.main:app"]
    if args.mode == "prod":
        subprocess.run(npm("run", "build"), cwd=FRONTEND, check=True)
        try:
            return subprocess.run([*server, "--host", args.host, "--port", str(args.port)],
                                  cwd=ROOT).returncode
        except KeyboardInterrupt:
            return 0

    node = shutil.which("node")
    if not node:
        sys.exit("node was not found. Install Node.js 22 or newer first.")
    # The frontend's dev server expects the API on port 8000.
    processes = [
        subprocess.Popen([*server, "--port", "8000", "--reload", "--reload-dir", "backend"],
                         cwd=ROOT),
        # Vite is started directly because npm can leave it running when stopped.
        subprocess.Popen([node, "node_modules/vite/bin/vite.js"], cwd=FRONTEND),
    ]
    try:
        while all(p.poll() is None for p in processes):
            time.sleep(0.5)
        return 1
    except KeyboardInterrupt:
        return 0
    finally:
        for process in processes:
            process.terminate()


if __name__ == "__main__":
    try:
        sys.exit(main())
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)
