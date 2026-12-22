#!/usr/bin/env bash
# Format with CRLF, which the repository uses. "npm run format" writes LF and touches every file.
. "$(dirname "$0")/env.sh"
cd "$P" && npx prettier --write --end-of-line crlf src tests | grep -v unchanged
