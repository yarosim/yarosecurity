#!/usr/bin/env python3
"""Render the 1200x630 Open Graph images. No photos, no people."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]


def font(size, bold=False):
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    return ImageFont.truetype(f"/usr/share/fonts/truetype/dejavu/{name}", size)


def wrap(draw, text, face, width):
    lines, cur = [], ""
    for word in text.split():
        trial = (cur + " " + word).strip()
        if draw.textlength(trial, font=face) <= width:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def render(path, bg, accent, accent2, kicker, title, subtitle, foot):
    img = Image.new("RGB", (1200, 630), bg)
    draw = ImageDraw.Draw(img)
    draw.rectangle((0, 0, 18, 630), fill=accent)
    draw.rectangle((0, 600, 1200, 630), fill=accent2)
    draw.polygon([(1040, 90), (1120, 150), (1120, 270), (1040, 330), (960, 270), (960, 150)], outline=accent, width=4)
    draw.polygon([(1040, 140), (1090, 180), (1090, 250), (1040, 290), (990, 250), (990, 180)], outline=accent2, width=3)
    title_font = font(64, True)
    sub_font = font(32)
    draw.text((64, 70), kicker, font=font(28, True), fill=accent)
    y = 140
    for line in wrap(draw, title, title_font, 860):
        draw.text((64, y), line, font=title_font, fill="#e6edf7")
        y += 78
    y += 10
    for line in wrap(draw, subtitle, sub_font, 860):
        draw.text((64, y), line, font=sub_font, fill="#9fb0c7")
        y += 44
    draw.text((64, 548), foot, font=font(24), fill="#c7d6ea")
    dest = ROOT / path
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, "PNG")


if __name__ == "__main__":
    render(
        "assets/og.png",
        "#0b1220", "#38bdf8", "#34d399",
        "YARO SECURITY",
        "Security reports for small businesses",
        "Free CMMC / NIST 800-171 self-check. No system access.",
        "No guarantee of certification or audit outcome.",
    )
    render(
        "tradebpt/assets/og.png",
        "#070b12", "#3ee0b0", "#8ecbff",
        "TRADERFLO",
        "Paper trading desk",
        "Simulate trades. No real money.",
        "Educational, not financial advice.",
    )
