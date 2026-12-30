"""python3 opaque.py picture.png : drops the (full) alpha channel, in place. Last step for a final cover."""
import sys
from PIL import Image
for f in sys.argv[1:]: Image.open(f).convert('RGB').save(f, optimize=True); a = Image.open(f); print(f, a.size, a.mode)
