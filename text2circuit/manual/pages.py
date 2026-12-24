"""python pages.py file.pdf -> /tmp/pages/pNN.png and contact sheets (for visual inspection)."""
import sys
from pathlib import Path

import pypdfium2 as pdfium
from PIL import Image

out = Path("/tmp/pages")
out.mkdir(exist_ok=True)
pdf = pdfium.PdfDocument(sys.argv[1])
imgs = [pdf[i].render(scale=1.3).to_pil() for i in range(len(pdf))]
for i, im in enumerate(imgs):
    im.save(out / f"p{i + 1:02}.png")
for s in range(0, len(imgs), 6):
    group = imgs[s:s + 6]
    sheet = Image.new("RGB", (1100 * 3, 1100 * 2), "#888")
    for j, im in enumerate(group):
        im = im.copy()
        im.thumbnail((1090, 1090))
        sheet.paste(im, (j % 3 * 1100 + 5, j // 3 * 1100 + 5))
    sheet.save(out / f"contact{s // 6}.png")
print(len(imgs))
