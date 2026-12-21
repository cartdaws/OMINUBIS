"""Package a clean build from a Git checkout after npm run build and npm run standalone."""
from pathlib import Path
from subprocess import check_output, run
from zipfile import ZipFile, ZIP_DEFLATED
import os

root = Path(__file__).resolve().parent.parent
os.chdir(root)
if check_output(["git", "status", "--porcelain"]):
    raise SystemExit("Commit project changes before generating the source bundle.")
bundle = Path("release/OMINUBIS.bundle")
run(["git", "bundle", "create", str(bundle), "main"], check=True)
run(["git", "bundle", "verify", str(bundle)], check=True)
paths = [Path(p) for p in check_output(["git", "ls-files"], text=True).splitlines()]
paths.extend(p for p in Path("dist").rglob("*") if p.is_file())
paths.extend([Path("release/OMINUBIS.html"), bundle])
target = Path("release/OMINUBIS-Life.zip")
with ZipFile(target, "w", ZIP_DEFLATED, compresslevel=9) as package:
    for path in paths:
        package.write(path, "OMINUBIS/" + path.as_posix())
with ZipFile(target) as package:
    assert package.testzip() is None
    assert len(package.namelist()) == len(paths)
    assert "OMINUBIS/dist/index.html" in package.namelist()
print(f"{target} contains {len(paths)} files, {target.stat().st_size:,} bytes.")
