# Recompresses the pictures in brand/COZMC-Brand-Kit.pdf as JPEG, keeping its text real: about 13 MB down to about 6.
# Run from the repository root after render-pdf.mjs: pip install pikepdf, then
# python3 brand/shrink-pdf.py brand/COZMC-Brand-Kit.pdf brand/COZMC-Brand-Kit.pdf.tmp && mv brand/COZMC-Brand-Kit.pdf.tmp brand/COZMC-Brand-Kit.pdf
import sys, io, pikepdf
from pikepdf import PdfImage, Name
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
pdf = pikepdf.open(src); n = 0; seen = set()
for page in pdf.pages:
    for name, raw in list(page.images.items()):   # (pikepdf 10: deprecated, still works)
        if raw.objgen in seen: continue
        seen.add(raw.objgen)
        if raw.get('/Filter') == Name.DCTDecode or '/SMask' in raw: continue   # keep JPEGs and anything with transparency
        try: im = PdfImage(raw).as_pil_image()
        except Exception: continue
        if im.mode not in ('RGB', 'L'): im = im.convert('RGB')
        if max(im.size) > 1600: im.thumbnail((1600, 1600))
        buf = io.BytesIO(); im.save(buf, 'JPEG', quality=84, optimize=True)
        if buf.tell() >= len(raw.read_raw_bytes()): continue
        raw.write(buf.getvalue(), filter=Name.DCTDecode)
        raw.Width, raw.Height = im.size; raw.ColorSpace = Name.DeviceRGB if im.mode == 'RGB' else Name.DeviceGray; raw.BitsPerComponent = 8
        for k in ('/DecodeParms', '/Predictor'):
            if k in raw: del raw[k]
        n += 1
pdf.save(dst, compress_streams=True, object_stream_mode=pikepdf.ObjectStreamMode.generate)
print('recompressed', n)
