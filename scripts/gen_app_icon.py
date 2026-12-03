"""アプリアイコン生成: src-tauri/icons/icon-source.svg から各サイズを直接レンダリングする。

実行: uv run --with cairosvg --with pillow python3 scripts/gen_app_icon.py
マークの描画範囲(x116-396, y68-432)を高さ80%（上下約10%余白。縦長マークのため左右は約19%）で収まるよう viewBox を調整する。
ラスタの拡大はせず、サイズごとに SVG から描画する。
"""
import io
import re
from pathlib import Path

import cairosvg
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "src-tauri" / "icons"
SRC = ICONS / "icon-source.svg"

# マーク bbox の高さ 364 (y68-432)、中心 (256,250)。高さを画像の80%にする
BBOX_H, CX, CY = 364.0, 256.0, 250.0
VB = BBOX_H / 0.8


def svg_text() -> str:
    s = SRC.read_text()
    vb = f"{CX - VB / 2} {CY - VB / 2} {VB} {VB}"
    return re.sub(r'viewBox="[^"]*"', f'viewBox="{vb}"', s, count=1)


def render(size: int) -> Image.Image:
    png = cairosvg.svg2png(bytestring=svg_text().encode(), output_width=size, output_height=size)
    return Image.open(io.BytesIO(png)).convert("RGBA")


def main() -> None:
    for name, size in [("icon.png", 1024), ("32x32.png", 32), ("128x128.png", 128), ("128x128@2x.png", 256)]:
        render(size).save(ICONS / name)
    ico_sizes = [16, 24, 32, 48, 64, 128, 256]
    render(256).save(ICONS / "icon.ico", format="ICO", sizes=[(s, s) for s in ico_sizes],
                     append_images=[render(s) for s in ico_sizes if s != 256])
    # ICNS: 各サイズを SVG から直接描画して格納
    icns_sizes = [16, 32, 64, 128, 256, 512, 1024]
    render(1024).save(ICONS / "icon.icns", format="ICNS", append_images=[render(s) for s in icns_sizes[:-1]])


if __name__ == "__main__":
    main()
