"""Draw the OpenFactor app icon (M over a pill-shaped O on black) as SVG, then render PNGs.

Usage: python3 openfactor-icon.py <out_dir>
"""
import asyncio
import sys
from pathlib import Path

from playwright.async_api import async_playwright


def icon_svg(scale: float = 1.0, rounded: bool = False) -> str:
    """512x512 SVG. `scale` shrinks the M/O mark (maskable icons need a safe zone)."""
    # Geometric block M (own drawing, not a font) in a 260x170 box starting at (0, 0).
    m = [(0, 170), (0, 0), (58, 0), (130, 86), (202, 0), (260, 0), (260, 170), (204, 170),
         (204, 84), (130, 172), (56, 84), (56, 170)]
    m_path = 'M' + ' L'.join(f'{x},{y}' for x, y in m) + ' Z'
    # Horizontal pill "O": outer 260x140 stadium, ring 50 thick (even-odd fill makes the hole).
    ow, oh, ring = 260, 140, 50
    iw, ih = ow - 2 * ring, oh - 2 * ring
    o_path = (
        f'M{oh/2},0 H{ow-oh/2} A{oh/2},{oh/2} 0 0 1 {ow-oh/2},{oh} H{oh/2} A{oh/2},{oh/2} 0 0 1 {oh/2},0 Z '
        f'M{ring+ih/2},{ring} H{ring+iw-ih/2} A{ih/2},{ih/2} 0 0 1 {ring+iw-ih/2},{ring+ih} '
        f'H{ring+ih/2} A{ih/2},{ih/2} 0 0 1 {ring+ih/2},{ring} Z'
    )
    block_h = 170 + 32 + oh
    tx, ty = (512 - 260) / 2, (512 - block_h) / 2
    bg = '<rect width="512" height="512" rx="112" fill="#000"/>' if rounded else '<rect width="512" height="512" fill="#000"/>'
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">'
        f'{bg}'
        f'<g transform="translate(256 256) scale({scale}) translate(-256 -256) translate({tx} {ty})" fill="#fff">'
        f'<path d="{m_path}"/>'
        f'<path d="{o_path}" transform="translate(0 {170 + 32})" fill-rule="evenodd"/>'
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
