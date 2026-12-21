"""
Prepare swisstopo terrain for the climb page.

Run on your own computer (it needs internet):
    pip install requests rasterio numpy pillow
    python swisstopo_prep.py alti.csv image.csv

alti.csv / image.csv are the two link lists you exported from swisstopo.
The script switches every link to the 2 m version (much smaller than the
0.5 m / 0.1 m files in the lists), downloads the tiles, stitches them and
writes three small files into ./climb_terrain/ to attach in the chat:

    dem.png      16-bit greyscale height map, value = metres * 10, 5 m per pixel
    ortho.jpg    aerial photo mosaic, 2.5 m per pixel
    bounds.json  LV95 extent + pixel sizes for both
"""
import csv, io, json, os, re, sys, concurrent.futures as cf
import numpy as np, requests, rasterio
from rasterio.merge import merge
from rasterio.enums import Resampling
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
OUT, CACHE = "climb_terrain", os.path.join("climb_terrain", "tiles")
DEM_RES, ORTHO_RES = 5.0, 2.5  # output metres per pixel


def links(path):
    with open(path, newline="") as f:
        return [row[0].strip() for row in csv.reader(f) if row and row[0].startswith("http")]


def to_2m(url):
    url = re.sub(r"_0\.5_2056_5728\.tif$", "_2_2056_5728.tif", url)  # swissALTI3D
    return re.sub(r"_0\.1_2056\.tif$", "_2_2056.tif", url)            # SWISSIMAGE


def fetch(url):
    dst = os.path.join(CACHE, url.rsplit("/", 1)[1])
    if os.path.exists(dst):
        return dst
    for u in (to_2m(url), url):  # fall back to the original resolution if 2 m is missing
        r = requests.get(u, timeout=120)
        if r.ok:
            dst = os.path.join(CACHE, u.rsplit("/", 1)[1])
            with open(dst, "wb") as f:
                f.write(r.content)
            return dst
    raise RuntimeError("download failed: " + url)


def mosaic(urls, res, label):
    with cf.ThreadPoolExecutor(8) as ex:
        files = list(ex.map(fetch, urls))
    print(f"{label}: {len(files)} tiles, stitching at {res} m")
    srcs = [rasterio.open(p) for p in files]
    arr, transform = merge(srcs, res=(res, res), resampling=Resampling.average)
    for s in srcs:
        s.close()
    return arr, transform


def main(alti_csv, image_csv):
    os.makedirs(CACHE, exist_ok=True)
    dem, t_dem = mosaic(links(alti_csv), DEM_RES, "elevation")
    h = dem[0].astype(np.float32)
    h[(h < -100) | (h > 5000)] = 0  # nodata outside Switzerland
    Image.fromarray(np.clip(h * 10, 0, 65535).astype(np.uint16)).save(os.path.join(OUT, "dem.png"))

    img, t_img = mosaic(links(image_csv), ORTHO_RES, "aerial photos")
    rgb = np.moveaxis(img[:3], 0, -1).astype(np.uint8)
    Image.fromarray(rgb).save(os.path.join(OUT, "ortho.jpg"), quality=88)

    def ext(t, a):
        return {"minE": t.c, "maxN": t.f, "res": t.a, "w": a.shape[-1], "h": a.shape[-2]}
    json.dump({"crs": "EPSG:2056 (LV95)", "dem": ext(t_dem, dem), "ortho": ext(t_img, img),
               "dem_encoding": "uint16 = metres * 10"}, open(os.path.join(OUT, "bounds.json"), "w"), indent=2)
    print("Done. Attach dem.png, ortho.jpg and bounds.json from ./climb_terrain/")


if __name__ == "__main__":
    main(*sys.argv[1:3])
