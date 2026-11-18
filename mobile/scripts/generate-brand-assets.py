"""Generates ReserveMe mobile brand assets from the website logo."""
from PIL import Image, ImageDraw, ImageFilter

SRC = r"public/assets/aistudio/logo_f7b24cd0.png"
OUT = r"mobile/assets/images"

NAVY = (10, 22, 40)
BLUE = (14, 99, 176)

logo = Image.open(SRC).convert("RGBA")


def rounded_card(size: int, radius_ratio: float, padding_ratio: float) -> Image.Image:
    """Rounded card with the logo centered, transparent outside the card.

    The card fill matches the logo's own backdrop (#F3F3F3) so the mark blends
    seamlessly, with a slate hairline borrowed from the web cards.
    """
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    pad = int(size * padding_ratio)
    card_size = size - pad * 2
    radius = int(card_size * radius_ratio)

    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(shadow)
    sdraw.rounded_rectangle(
        [pad + 4, pad + 10, size - pad + 4, size - pad + 10],
        radius=radius,
        fill=(0, 0, 0, 90),
    )
    canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(size * 0.02)))

    card = Image.new("RGBA", (card_size, card_size), (0, 0, 0, 0))
    cdraw = ImageDraw.Draw(card)
    cdraw.rounded_rectangle(
        [0, 0, card_size - 1, card_size - 1],
        radius=radius,
        fill=(243, 243, 243, 255),
    )
    cdraw.rounded_rectangle(
        [0, 0, card_size - 1, card_size - 1],
        radius=radius,
        outline=(226, 232, 240, 255),
        width=max(2, size // 220),
    )

    inner = int(card_size * 0.74)
    mark = logo.resize((inner, inner), Image.LANCZOS)
    card.alpha_composite(mark, ((card_size - inner) // 2, (card_size - inner) // 2))
    canvas.alpha_composite(card, (pad, pad))
    return canvas


def vertical_gradient(size: int, top: tuple, bottom: tuple) -> Image.Image:
    img = Image.new("RGB", (1, size))
    for y in range(size):
        t = y / max(1, size - 1)
        img.putpixel(
            (0, y),
            tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)),
        )
    return img.resize((size, size), Image.BILINEAR)


# 1. App icon — navy gradient with the white logo card (mirrors the web loader).
icon_size = 1024
icon = vertical_gradient(icon_size, (12, 27, 48), NAVY).convert("RGBA")
glow = Image.new("RGBA", (icon_size, icon_size), (0, 0, 0, 0))
gdraw = ImageDraw.Draw(glow)
gdraw.ellipse(
    [icon_size * 0.06, icon_size * 0.06, icon_size * 0.94, icon_size * 0.94],
    fill=BLUE + (110,),
)
icon.alpha_composite(glow.filter(ImageFilter.GaussianBlur(icon_size * 0.09)))
icon.alpha_composite(rounded_card(icon_size, 0.26, 0.19))
icon.convert("RGB").save(rf"{OUT}/icon.png")

# 2. Android adaptive foreground — transparent, logo card inside the safe zone.
rounded_card(1024, 0.24, 0.27).save(rf"{OUT}/adaptive-icon.png")

# 3. Splash mark — transparent card used on the navy splash background.
rounded_card(768, 0.26, 0.02).save(rf"{OUT}/splash-icon.png")

# 4. In-app logo (exactly the website asset, used inside white cards).
logo.save(rf"{OUT}/logo.png")

# 5. Favicon (web preview).
rounded_card(96, 0.26, 0.06).convert("RGB").save(rf"{OUT}/favicon.png")

print("brand assets written")
