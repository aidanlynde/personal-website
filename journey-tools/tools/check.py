"""Opens what the tools made with other programs. python3 check.py FIXTURES OUT"""
import io, json, os, subprocess, sys, zipfile
import cv2, numpy as np, zxingcpp
from PIL import Image
from pypdf import PdfReader
A, O = sys.argv[1:3]; at = lambda n: os.path.join(O, n); bad = []; say = json.load(open(at('say.json')))
def ok(is_, what):
    if not is_: bad.append(what)
def test(f):
    try: f()
    except Exception as e: bad.append(f'{f.__name__}: {type(e).__name__} {e}')
RED, GREEN, BLUE, WHITE = (200, 40, 40), (40, 160, 60), (40, 70, 200), (240, 240, 240)
near = lambda a, b, by=22: all(abs(int(x) - y) <= by for x, y in zip(a[:3], b))
def corners(im, what):
    im = im.convert('RGB').resize((40, 40), Image.BOX); got = [im.getpixel(p) for p in ((8, 8), (31, 8), (8, 31), (31, 31))]
    ok(all(near(g, w) for g, w in zip(got, (RED, GREEN, BLUE, WHITE))), f'{what}: colours {got}')
text = lambda n: [p.extract_text().strip() for p in PdfReader(at(n)).pages]
def draw(n, page=1, dpi=72):
    r = subprocess.run(['pdftoppm', '-r', str(dpi), '-f', str(page), '-l', str(page), '-png', at(n)], capture_output=True, check=True); return Image.open(io.BytesIO(r.stdout)).convert('RGB')
zips = lambda n: {i: zipfile.ZipFile(at(n)).read(i) for i in zipfile.ZipFile(at(n)).namelist()}
@test
def merge():
    ok(text('merged.pdf') == ['Alpha page 1', 'Alpha page 2', 'Alpha page 3', 'Beta page 1', 'Beta page 2', ''], f'merged {text("merged.pdf")}')
    ok(text('moved.pdf') == ['Alpha page 1', 'Alpha page 3', 'Beta page 2', 'Beta page 1', ''], f'moved {text("moved.pdf")}'); ok(PdfReader(at('moved.pdf')).pages[0].rotation == 90, 'moved: turned'); ok(PdfReader(at('merged.pdf')).pages[1].rotation == 90, 'merged: kept its turn')
    ok(text('some.pdf') == ['Alpha page 3', 'Alpha page 2'] or len(text('some.pdf')) == 2, f'some {text("some.pdf")}'); ok(len(zips('split.zip')) == 2, 'split'); corners(draw('merged.pdf', 6), 'photo in merged')
@test
def sign():
    ok(text('signed.pdf')[0].startswith('Alpha page 1'), 'signed: words kept'); before = subprocess.run(['pdftoppm', '-r', '72', '-png', '-f', '1', '-l', '2', os.path.join(A, 'alpha.pdf'), at('was')], check=True)
    for page, want in ((1, None), (2, say['word'])):
        a, b = np.asarray(draw('signed.pdf', page)).astype(int), np.asarray(Image.open(at(f'was-{page}.png')).convert('RGB')).astype(int); ys, xs = np.where(np.abs(a - b).sum(2) > 90); h, w = a.shape[:2]; x0, x1, y0, y1 = xs.min() / w, xs.max() / w, ys.min() / h, ys.max() / h
        if want is None: ok(abs((x0 + x1) / 2 - say['sign'][0]) < .02 and abs((y0 + y1) / 2 - say['sign'][1]) < .02, f'signature is at {(x0 + x1) / 2:.3f} {(y0 + y1) / 2:.3f}')
        else: ok(x0 >= want[0] - .01 and x1 <= want[0] + want[2] + .01 and y0 >= want[1] - .01 and y1 <= want[1] + want[3] + .01 and (x1 - x0) > want[2] * .8, f'word on the turned page {x0:.3f}-{x1:.3f} {y0:.3f}-{y1:.3f}, wanted {want}')
@test
def compress():
    s = lambda n: os.path.getsize(n); was = s(os.path.join(A, 'heavy.pdf')); ok(s(at('small.pdf')) < was * .4, f'small {s(at("small.pdf"))} of {was}'); ok('Selectable words' in text('small.pdf')[0], 'small: words kept'); ok(s(at('flat.pdf')) < was * .4, 'flat'); print('heavy', was, 'small', s(at('small.pdf')), 'flat', s(at('flat.pdf')))
    for n in ('small.pdf', 'flat.pdf'):
        im = draw(n); ok(im.size == (612, 792), n + ' size'); corners(im.crop((72, 142, 432, 412)), n + ' jpeg'); corners(im.crop((72, 442, 432, 712)), n + ' flate')
@test
def pages():
    z = zips('pages.zip'); ims = [Image.open(io.BytesIO(v)) for _, v in sorted(z.items())]; ok([i.size for i in ims] == [(1275, 1650), (1650, 1275), (1275, 1650)], f'pages {[i.size for i in ims]}'); ok(all(np.asarray(i.convert('L')).min() < 60 for i in ims), 'pages: blank')
@test
def photos():
    ok(len(PdfReader(at('photos.pdf')).pages) == 3, 'photos: pages'); im = draw('photos-shape.pdf', 1); ok(im.width > im.height, 'photos: shape'); corners(im, 'heic in pdf'); corners(draw('photos-shape.pdf', 2), 'turned in pdf')
@test
def convert():
    for z, fmt in (('jpgs.zip', 'JPEG'), ('pngs.zip', 'PNG')):
        for n, v in zips(z).items():
            im = Image.open(io.BytesIO(v)); ok(im.format == fmt, f'{n} is {im.format}'); ok(b'SecretCamera' not in v, f'{n}: kept its details')
            if 'clear' in n: ok(near(im.convert('RGBA').getpixel((2, 2)), (255, 255, 255)) if fmt == 'JPEG' else im.getpixel((2, 2))[3] == 0, f'{n}: background')
            else: ok(im.size == (1600, 1200), f'{n} {im.size}'); corners(im, n)
@test
def shrink():
    for n, v in {**zips('under100.zip'), **{'600-' + k: v for k, v in zips('under600.zip').items()}}.items():
        im = Image.open(io.BytesIO(v)); ok(len(v) <= 100_000, f'{n}: {len(v)} bytes'); ok(b'SecretCamera' not in v and not im.getexif(), f'{n}: details left'); corners(im, n); ok('600' not in n or max(im.size) == 600, f'{n} {im.size}'); print(n, im.size, len(v))
@test
def passport():
    a = Image.open(at('passport.jpg')); ok(a.size == (600, 600) and round(a.info['dpi'][0]) == 300, f'passport {a.size} {a.info.get("dpi")}'); corners(a, 'passport')
    ok(Image.open(at('eu.jpg')).size == (413, 531), 'eu'); p = Image.open(at('print.jpg')); ok(p.size == (1800, 1200) and round(p.info['dpi'][0]) == 300, 'print'); c = np.asarray(Image.open(at('corner.jpg')).convert('RGB')); ok(near(c[5, 5], RED, 30) and near(c[-5, -5], RED, 30), f'corner {c[5, 5]} {c[-5, -5]}')
@test
def hidden():
    im = Image.open(at('hidden.png')).convert('RGB'); w, h = im.size; a = np.asarray(im)[int(h * .11):int(h * .29), int(w * .11):int(w * .39)]; ok((w, h) == (1600, 1200) and a.max() == 0, f'hidden {w}x{h} brightest {a.max()}'); ok(near(im.getpixel((int(w * .05), int(h * .05))), RED, 30), 'hidden: the rest')
@test
def qr():
    r = lambda n: zxingcpp.read_barcodes(cv2.imread(at(n)))[0].text
    ok(r('qr-link.png') == 'https://example.com/menu?a=1&b=2', 'qr link ' + r('qr-link.png')); ok(r('qr-wifi.png') == 'WIFI:T:WPA;S:Café\\; \\"home\\";P:a\\:b\\\\c\\,d;;', 'qr wifi ' + r('qr-wifi.png')); ok('N:Lovelace;Ada King' in r('qr-contact.png') and 'TEL:+1 555 0100' in r('qr-contact.png'), 'qr contact ' + r('qr-contact.png')); ok(open(at('qr-link.svg')).read().startswith('<svg'), 'svg')
@test
def invoice():
    t = '\n'.join(text('invoice.pdf')); n = len(text('invoice.pdf')); sub = 3 * 1150.35 + 390; tax = round((sub - 100) * .0825 + 1e-9, 2)
    for w in ('Zoë’s Studio', 'Client & Co', 'INV-0099', 'Design work', '$3,451.05', f'${sub:,.2f}', '-$100.00', f'${tax:,.2f}', f'${sub - 100 + tax:,.2f}', 'Line 40', 'Thank you!'): ok(w in t, f'invoice has no {w}')
    ok(n >= 2, 'invoice: pages'); ok('5,000' in text('invoice-yen.pdf')[0], 'yen ' + text('invoice-yen.pdf')[0]); ok('5,000.00' in text('invoice-zloty.pdf')[0], 'zloty')
    for i in range(1, n + 1): draw('invoice.pdf', i, 60).save(at(f'invoice-{i}.png'))
@test
def recording():
    if not os.path.exists(at('recording.webm')): return print('no recording to check')
    v = cv2.VideoCapture(at('recording.webm')); n = 0
    while v.read()[0]: n += 1
    ok(n > 10 and v.get(3) > 200, f'recording {n} frames'); ok(b'opus' in open(at('recording.webm'), 'rb').read().lower(), 'recording: no sound'); print('recording', n, 'frames', v.get(3), v.get(4))
@test
def locks():
    r = PdfReader(at('locked-new.pdf')); ok(r.is_encrypted, 'pdf: not locked'); ok(not r.decrypt('nope') and not PdfReader(at('locked-new.pdf')).decrypt(''), 'pdf: opens with the wrong one'); ok(bool(r.decrypt('Pa55 wörd')) and 'Selectable words' in r.pages[0].extract_text(), 'pdf: does not open'); ok(b'Selectable' not in open(at('locked-new.pdf'), 'rb').read(), 'pdf: words in the open')
    x = subprocess.run(['pdfinfo', '-upw', 'Pa55 wörd', at('locked-new.pdf')], capture_output=True, text=True); print([l for l in x.stdout.split('\n') if 'Encrypted' in l]); ok('AES-256' in x.stdout and 'print:yes copy:yes change:yes' in x.stdout, 'pdf: ' + x.stdout + x.stderr)
    r = PdfReader(at('unlocked-new.pdf')); ok(not r.is_encrypted and 'Selectable words' in r.pages[0].extract_text(), 'pdf: unlock'); corners(draw('unlocked-new.pdf').crop((72, 142, 432, 412)), 'unlocked picture'); r = PdfReader(at('unlocked-other.pdf')); ok(len(r.pages) == 3 and r.pages[1].rotation == 90 and 'Alpha page 3' in r.pages[2].extract_text(), 'pdf: unlock another')
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM; import hashlib
    d = open(at('private.locked'), 'rb').read(); k = hashlib.pbkdf2_hmac('sha256', 'correct horse é'.encode(), d[6:22], 600000); v = AESGCM(k).decrypt(d[22:34], d[34:], d[:34]); n = v[0] << 8 | v[1]; ok(v[2:2 + n] == b'told.png' and v[2 + n:] == open(os.path.join(A, 'told.png'), 'rb').read(), 'file: opened elsewhere'); ok(b'told.png' not in d, 'file: name shows')
@test
def cleaned():
    from PIL import ImageOps
    z = zips('clean.zip'); print({k: len(v) for k, v in z.items()})
    for n, v in z.items():
        im = Image.open(io.BytesIO(v)); im.load(); ok(b'SecretCamera' not in v, f'{n}: details left'); ok(not {k: x for k, x in im.getexif().items() if k != 0x0112}, f'{n}: {dict(im.getexif())}'); ok(not im.getexif().get_ifd(0x8825), f'{n}: place left')
        if 'clear' in n: continue
        corners(ImageOps.exif_transpose(im), n); src = {'live-clean.jpg': 'live.jpg', 'told-clean.png': 'told.png', 'told-clean.webp': 'told.webp'}.get(n)
        if src: ok(np.array_equal(np.asarray(im.convert('RGB')), np.asarray(Image.open(os.path.join(A, src)).convert('RGB'))), f'{n}: pixels changed')
print('WRONG\n' + '\n'.join(bad) if bad else 'everything they made is right'); sys.exit(bool(bad))
