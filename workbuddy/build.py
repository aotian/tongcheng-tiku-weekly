"""Build the teacher ZIP from a checkout of the WorkBuddy branch."""
import hashlib
import io
from pathlib import Path
import sys
import urllib.request
import zipfile

root = Path(__file__).resolve().parents[1]
node = "node-v22.23.5-win-x64"
sha256 = "4a191082e9706866830379d577d2cc8a50c776fcd9436a8d061b063ed0d9a0e3"
runtime = (Path(sys.argv[2]).read_bytes() if len(sys.argv) > 2 else
           urllib.request.urlopen(f"https://nodejs.org/dist/v22.23.5/{node}.zip", timeout=120).read())
if hashlib.sha256(runtime).hexdigest() != sha256:
    sys.exit("Node.js checksum mismatch")
with zipfile.ZipFile(io.BytesIO(runtime)) as src, zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED) as out:
    for name in ("node.exe", "LICENSE"):
        out.writestr("runtime/" + name, src.read(node + "/" + name))
    for folder in ("lib", "assets/mistakes"):
        for path in sorted((root / folder).rglob("*")):
            if path.is_file():
                out.write(path, path.relative_to(root).as_posix())
    out.write(root / "package.json", "package.json")
    for name in ("host.mjs","install.mjs","panel.mjs","panel.html","ui.css","ui.js"):
        out.write(root / "workbuddy" / name, "workbuddy/" + name)
    out.write(root / "workbuddy/Install.cmd", "Install.cmd")
    out.write(root / "workbuddy/教师使用说明.txt", "教师使用说明.txt")
