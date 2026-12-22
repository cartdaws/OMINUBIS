# Shared paths. P is the repository. W is a working copy outside OneDrive, where tests and the
# test server run, so editing files never disturbs a run in progress.
P="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -W 2>/dev/null || pwd)"
W="$(cygpath -m "$LOCALAPPDATA")/ominubis-check"
export CHROMIUM_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe" GAME_URL=http://127.0.0.1:4190/
