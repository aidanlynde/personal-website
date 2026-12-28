"""Real files for the tools test: python3 fixtures.py DIR (needs pillow, pillow-heif, reportlab, pypdf; check.py also needs opencv, zxing-cpp, cryptography and poppler)"""
import io, os, sys
import numpy as np
from PIL import Image, ImageDraw
import pillow_heif
from pypdf import PdfReader, PdfWriter
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

out = sys.argv[1]; os.makedirs(out, exist_ok=True); at = lambda n: os.path.join(out, n)
# four colours, so that a turned or mirrored picture gives itself away: red, green / blue, white
W, H = 1600, 1200
im = Image.new('RGB', (W, H)); d = ImageDraw.Draw(im)
for (x, y), c in {(0, 0): (200, 40, 40), (1, 0): (40, 160, 60), (0, 1): (40, 70, 200), (1, 1): (240, 240, 240)}.items(): d.rectangle([x * W // 2, y * H // 2, (x + 1) * W // 2, (y + 1) * H // 2], fill=c)
rng = np.random.default_rng(1); im = Image.fromarray(np.clip(np.asarray(im).astype(int) + rng.integers(-12, 13, (H, W, 3)), 0, 255).astype('uint8'))
pillow_heif.from_pillow(im).save(at('iphone.heic'), quality=85)
ex = Image.Exif(); ex[0x0112] = 6; ex[0x010F] = 'SecretCamera'; ex.get_ifd(0x8825).update({1: 'N', 2: (46.0, 1.0, 9.0), 3: 'E', 4: (7.0, 44.0, 9.0)})
im.rotate(90, expand=True).save(at('turned.jpg'), quality=95, exif=ex)
im.save(at('big.jpg'), quality=98)
clear = Image.new('RGBA', (400, 300), (0, 0, 0, 0)); ImageDraw.Draw(clear).ellipse([100, 50, 300, 250], fill=(200, 40, 40, 255)); clear.save(at('clear.png'))

def pdf(name, pages):
    b = io.BytesIO(); c = canvas.Canvas(b, pagesize=(612, 792))
    for p in pages: p(c); c.showPage()
    c.save(); open(at(name), 'wb').write(b.getvalue())
def words(t):
    def f(c): c.setFont('Helvetica', 28); c.drawString(72, 700, t)
    return f
pdf('alpha.pdf', [words(f'Alpha page {n}') for n in (1, 2, 3)])
w = PdfWriter(clone_from=at('alpha.pdf')); w.pages[1].rotate(90); w.write(at('alpha.pdf'))
pdf('beta.pdf', [words(f'Beta page {n}') for n in (1, 2)])
noisy = Image.fromarray(np.clip(np.asarray(im.resize((900, 675))).astype(int), 0, 255).astype('uint8'))
def photos(c):
    words('Selectable words')(c); c.drawImage(at('big.jpg'), 72, 380, 360, 270); c.drawImage(ImageReader(noisy), 72, 80, 360, 270)
pdf('heavy.pdf', [photos])
w = PdfWriter(clone_from=at('alpha.pdf')); w.encrypt('secret'); w.write(at('locked.pdf'))
open(at('broken.pdf'), 'wb').write(b'%PDF-1.4\nthis is not really a PDF')
open(at('broken.jpg'), 'wb').write(b'\xff\xd8\xff not a picture')

from PIL.PngImagePlugin import PngInfo
gps = ex.tobytes(); t = PngInfo(); t.add_text('Comment', 'SecretCamera was here')
im.rotate(90, expand=True).save(at('live.jpg'), quality=95, exif=gps, progressive=True, comment=b'SecretCamera'); open(at('live.jpg'), 'ab').write(b'SecretCamera video after the end')
im.save(at('told.png'), pnginfo=t); im.save(at('told.webp'), exif=gps, quality=90)
pillow_heif.from_pillow(im.rotate(90, expand=True)).save(at('told.heic'), exif=gps)
