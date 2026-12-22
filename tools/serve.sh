#!/usr/bin/env bash
# The test server, on port 4190. Run it in the background. Stopping the task can leave the
# server alive on Windows, so an "already in use" error usually means it is still running.
. "$(dirname "$0")/env.sh"; cd "$W" && npx vite --port 4190 --strictPort --host 127.0.0.1
