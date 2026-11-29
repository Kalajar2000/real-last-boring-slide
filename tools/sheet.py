import sys
from PIL import Image, ImageDraw
out = sys.argv[1]; pairs = list(zip(sys.argv[2::2], sys.argv[3::2]))
ims = [Image.open(f).convert('RGB') for f, _ in pairs]
portrait = ims[0].height > ims[0].width
cols = min(len(ims), 5 if portrait else 3); w = 300 if portrait else 640
h = int(ims[0].height * w / ims[0].width); rows = (len(ims) + cols - 1) // cols
S = Image.new('RGB', (cols * w, rows * (h + 16)), (30, 30, 30)); d = ImageDraw.Draw(S)
for i, im in enumerate(ims):
    x, y = (i % cols) * w, (i // cols) * (h + 16)
    S.paste(im.resize((w, h)), (x, y + 16)); d.text((x + 4, y + 2), pairs[i][1], fill=(255, 200, 120))
S.save(out, quality=86)
