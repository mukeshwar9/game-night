import { contrastRatio } from '../../src/lib/themeContrast.js'

// The least contrast WCAG AA asks of small text.
export const AA_TEXT = 4.5

// WCAG contrast of an element's ink on the ground drawn behind it. The ground is
// the commonest colour in a picture of it with the ink hidden, so a scene that
// shows through counts.
export async function contrast(locator) {
  const channels = (css) => css.match(/[\d.]+/g).slice(0, 3).map(Number)
  const ink = channels(await locator.evaluate(el => getComputedStyle(el).color))
  const png = (await locator.screenshot({
    animations: 'disabled',
    style: '* { color: transparent !important; text-shadow: none !important }',
  })).toString('base64')
  const ground = await locator.page().evaluate(async (png) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))]))
    const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')
    canvas.drawImage(image, 0, 0)
    const { data } = canvas.getImageData(0, 0, image.width, image.height)
    const seen = new Map()
    for (let i = 0; i < data.length; i += 4) {
      const rgb = data.slice(i, i + 3).join()
      seen.set(rgb, (seen.get(rgb) ?? 0) + 1)
    }
    return [...seen].sort((a, b) => b[1] - a[1])[0][0]
  }, png)
  return contrastRatio(ink, channels(ground))
}
