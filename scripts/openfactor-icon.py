"""Draw the OpenFactor app icon (pill-shaped O over F on black) as SVG, then render PNGs.

Usage: python3 openfactor-icon.py <out_dir>
"""
import asyncio
import sys
from pathlib import Path

from playwright.async_api import async_playwright


def icon_svg(scale: float = 1.0, rounded: bool = False) -> str:
    """512x512 SVG: horizontal pill-shaped O on top of a plain geometric F, white on black.

    `scale` shrinks the mark (maskable icons need a safe zone). Letterforms are drawn here,
    not taken from any font or logo.
    """
    w = 252          # mark width
    stroke = 42      # line weight for both letters
    gap = 34
    # O: horizontal stadium ring (even-odd fill makes the hole).
    oh = 124
    ih, iw = oh - 2 * stroke, w - 2 * stroke
    o_path = (
        f'M{oh/2},0 H{w-oh/2} A{oh/2},{oh/2} 0 0 1 {w-oh/2},{oh} H{oh/2} A{oh/2},{oh/2} 0 0 1 {oh/2},0 Z '
        f'M{stroke+ih/2},{stroke} H{stroke+iw-ih/2} A{ih/2},{ih/2} 0 0 1 {stroke+iw-ih/2},{stroke+ih} '
        f'H{stroke+ih/2} A{ih/2},{ih/2} 0 0 1 {stroke+ih/2},{stroke} Z'
    )
    # F: square-cornered stem, full-width top bar, shorter middle bar.
    fh = 176
    mid_y = 76
    mid_w = 186
    f_pts = [(0, 0), (w, 0), (w, stroke), (stroke, stroke), (stroke, mid_y), (mid_w, mid_y),
             (mid_w, mid_y + stroke), (stroke, mid_y + stroke), (stroke, fh), (0, fh)]
    f_path = 'M' + ' L'.join(f'{x},{y}' for x, y in f_pts) + ' Z'

    block_h = oh + gap + fh
    tx, ty = (512 - w) / 2, (512 - block_h) / 2
    bg = '<rect width="512" height="512" rx="112" fill="#000"/>' if rounded else '<rect width="512" height="512" fill="#000"/>'
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">'
        f'{bg}'
        f'<g transform="translate(256 256) scale({scale}) translate(-256 -256) translate({tx} {ty})" fill="#fff">'
        f'<path d="{o_path}" fill-rule="evenodd"/>'
        f'<path d="{f_path}" transform="translate(0 {oh + gap})"/>'
        '</g></svg>'
    )


async def render(svg: str, size: int, out: Path, page):
    html = f'<html><body style="margin:0;background:transparent">{svg.replace("width=\"512\" height=\"512\"", f"width=\"{size}\" height=\"{size}\"", 1)}</body></html>'
    await page.set_viewport_size({'width': size, 'height': size})
    await page.set_content(html)
    await page.locator('svg').screenshot(path=str(out), omit_background=True)


async def main(out_dir: Path):
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / 'icon.svg').write_text(icon_svg(rounded=True))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        page = await b.new_page()
        await render(icon_svg(), 512, out_dir / 'icon-512.png', page)
        await render(icon_svg(), 192, out_dir / 'icon-192.png', page)
        await render(icon_svg(), 180, out_dir / 'apple-touch-icon.png', page)
        await render(icon_svg(scale=0.78), 512, out_dir / 'icon-maskable-512.png', page)
        await render(icon_svg(scale=0.78), 192, out_dir / 'icon-maskable-192.png', page)
        for s in (16, 32, 48):
            await render(icon_svg(rounded=True), s, out_dir / f'favicon-{s}.png', page)
        await b.close()


if __name__ == '__main__':
    asyncio.run(main(Path(sys.argv[1] if len(sys.argv) > 1 else 'out')))
