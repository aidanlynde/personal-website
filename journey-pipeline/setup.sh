#!/usr/bin/env bash
# Stage 0: create the pipeline venv and verify tools. Re-runnable.
set -euo pipefail
cd "$(dirname "$0")"
command -v uv >/dev/null || { echo "need uv (https://docs.astral.sh/uv/)"; exit 1; }
[ -d .venv ] || uv venv -p python3.13 .venv
uv pip install -p .venv/bin/python -r requirements.txt
.venv/bin/python - <<'PY'
import bpy, rasterio, pyproj, _cycles
print("Blender", bpy.app.version_string, "| GDAL", rasterio.__gdal_version__, "| pyproj", pyproj.__version__)
for t in ("CPU","CUDA","OPTIX","METAL","HIP","ONEAPI"):
    try: print(t, "->", [d[0] for d in _cycles.available_devices(t) if d[1] == t] or "none")
    except Exception: pass
PY
ffmpeg -version | head -1
node -v
