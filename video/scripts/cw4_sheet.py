"""拼关键帧对照图: python scripts/cw4_sheet.py <dir> <out.jpg>"""
import glob, sys
from PIL import Image, ImageDraw, ImageFont
d, out = sys.argv[1], sys.argv[2]
fs = sorted(glob.glob(f"{d}/f*.png"))
W, H = 960, 540
font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 28)
rows = (len(fs) + 1) // 2
s = Image.new("RGB", (W * 2, H * rows), "black")
for i, f in enumerate(fs):
    im = Image.open(f).convert("RGB").resize((W, H))
    dr = ImageDraw.Draw(im); dr.rectangle([0, 0, 90, 34], fill="black"); dr.text((6, 2), f[-8:-4], fill="yellow", font=font)
    s.paste(im, ((i % 2) * W, (i // 2) * H))
s.save(out, quality=85)
