"""Renders the abstract 'shard' backdrop used by the mobile login/splash screens.

Produces a transparent PNG with soft, colourful 3D-ish shapes in the top and
bottom corners, in the ReserveMe navy/blue/teal palette plus a violet accent.
"""
import math
import random

from PIL import Image, ImageDraw, ImageFilter

OUT = r"mobile/assets/images"

random.seed(7)


def linear_gradient(size: int, stops: list[tuple[float, tuple[int, int, int]]]) -> Image.Image:
    """Vertical multi-stop gradient used to fill each shard."""
    img = Image.new("RGBA", (1, size))
    pixels = img.load()
    for y in range(size):
        t = y / max(1, size - 1)
        for i in range(len(stops) - 1):
            p0, c0 = stops[i]
            p1, c1 = stops[i + 1]
            if p0 <= t <= p1:
                local = (t - p0) / max(1e-6, p1 - p0)
                pixels[0, y] = tuple(int(c0[k] + (c1[k] - c0[k]) * local) for k in range(3)) + (255,)
                break
        else:
            pixels[0, y] = stops[-1][1] + (255,)
    return img.resize((size, size), Image.BILINEAR)


PALETTES = [
    [(0.0, (34, 211, 238)), (0.5, (59, 130, 246)), (1.0, (109, 40, 217))],
    [(0.0, (56, 189, 248)), (0.6, (37, 99, 235)), (1.0, (30, 64, 175))],
    [(0.0, (45, 212, 191)), (0.55, (14, 116, 144)), (1.0, (79, 70, 229))],
]


def rotated_shard(size: int, angle: float, box: tuple[float, float, float, float], palette) -> Image.Image:
    """A gradient rectangle rotated inside a square canvas (with padding)."""
    canvas = size * 2
    shard = linear_gradient(int(canvas * 0.9), palette).rotate(angle, expand=True, resample=Image.BICUBIC)
    layer = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    x = int(box[0] * canvas)
    y = int(box[1] * canvas)
    layer.alpha_composite(shard, (x, y))
    mask = Image.new("L", layer.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [x, y, x + shard.width, y + shard.height], radius=int(shard.width * 0.28), fill=255
    )
    layer.putalpha(Image.composite(layer.getchannel("A"), Image.new("L", layer.size, 0), mask))
    return layer


def build(width: int, height: int) -> Image.Image:
    canvas = Image.new("RGBA", (width, height), (0, 0, 0, 0))

    def corner(cx: float, cy: float, scale: float, flip: int) -> Image.Image:
        size = int(width * scale)
        layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        specs = [
            (-0.15, -0.05, 1.0, 18),
            (0.35, -0.35, 0.72, -24),
            (-0.30, 0.45, 0.6, 42),
        ]
        for i, (ox, oy, s, angle) in enumerate(specs):
            sizei = int(size * s)
            shard = linear_gradient(sizei, PALETTES[i % len(PALETTES)])
            shard = shard.rotate(angle * flip, expand=True, resample=Image.BICUBIC)
            mask = Image.new("L", shard.size, 0)
            ImageDraw.Draw(mask).rounded_rectangle(
                [0, 0, shard.width - 1, shard.height - 1],
                radius=int(shard.width * 0.3),
                fill=255,
            )
            shard.putalpha(Image.composite(shard.getchannel("A"), Image.new("L", shard.size, 0), mask))
            x = int(cx + ox * width)
            y = int(cy + oy * height)
            layer.alpha_composite(shard, (max(0, x), max(0, y)))
        return layer.filter(ImageFilter.GaussianBlur(width * 0.012))

    canvas.alpha_composite(corner(-width * 0.06, -height * 0.02, 0.55, 1))
    canvas.alpha_composite(corner(width * 0.72, height * 0.80, 0.5, -1))

    # Soft ambient glow so the shapes melt into the navy background.
    glow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(glow)
    draw.ellipse(
        [-width * 0.35, -height * 0.18, width * 0.55, height * 0.22],
        fill=(37, 99, 235, 90),
    )
    draw.ellipse(
        [width * 0.45, height * 0.66, width * 1.35, height * 1.1],
        fill=(14, 116, 144, 80),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(width * 0.12))
    canvas.alpha_composite(glow)
    canvas.alpha_composite(canvas.copy().filter(ImageFilter.GaussianBlur(width * 0.004)))

    # Reduce overall intensity so white text stays readable on top.
    alpha = canvas.getchannel("A").point(lambda v: int(v * 0.85))
    canvas.putalpha(alpha)
    return canvas


build(1080, 1920).save(rf"{OUT}/auth-shards.png")
print("wrote auth-shards.png")
