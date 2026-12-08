/** Club wallpapers: a few presets ('p:<id>') or an uploaded image (data URL). */
export const WALL_PRESETS: { id: string; label: string; css: string }[] = [
  { id: 'dusk', label: 'Dusk', css: 'linear-gradient(135deg, #2b1a4a 0%, #7a3b69 50%, #f08a5d 100%)' },
  { id: 'ocean', label: 'Ocean', css: 'linear-gradient(135deg, #0b2545 0%, #13315c 45%, #2a9d8f 100%)' },
  { id: 'forest', label: 'Forest', css: 'linear-gradient(135deg, #10291c 0%, #2d6a4f 55%, #95d5b2 100%)' },
  { id: 'sand', label: 'Sand', css: 'linear-gradient(135deg, #f4ebe2 0%, #e2c9a6 50%, #a0704a 100%)' },
  { id: 'ember', label: 'Ember', css: 'radial-gradient(circle at 20% 20%, #ffb347 0%, #c0392b 45%, #2c0f0f 100%)' },
  { id: 'aurora', label: 'Aurora', css: 'linear-gradient(120deg, #0a182f 0%, #1f6f78 40%, #8ee4af 70%, #a78bfa 100%)' },
  { id: 'grid', label: 'Blueprint', css: 'linear-gradient(rgba(255,255,255,.08) 1px, transparent 1px) 0 0/28px 28px, linear-gradient(90deg, rgba(255,255,255,.08) 1px, transparent 1px) 0 0/28px 28px, linear-gradient(160deg, #0f2a4a, #1c4f82)' },
]

/** CSS background for a wallpaper value. Falls back to a soft wash of the club colour. */
export function wallpaperCss(w: string | null | undefined, color: string): string {
  if (w?.startsWith('p:')) return WALL_PRESETS.find((p) => 'p:' + p.id === w)?.css ?? fallback(color)
  if (w?.startsWith('data:image/') || w?.startsWith('https://') || w?.startsWith('http://')) return `center / cover no-repeat url("${w.replace(/"/g, '%22')}")`
  return fallback(color)
}
const fallback = (color: string) => `linear-gradient(135deg, color-mix(in srgb, ${color} 55%, transparent), color-mix(in srgb, ${color} 12%, transparent))`

/** Reads an image file, scales it down and returns a JPEG/PNG data URL small enough to keep in local storage. */
export function shrinkImage(file: File, max: number, square = false): Promise<string> {
  return new Promise((res, rej) => {
    if (!file.type.startsWith('image/')) return rej(new Error('Pick an image file'))
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      let sx = 0, sy = 0, sw = img.width, sh = img.height
      if (square) { const m = Math.min(sw, sh); sx = (sw - m) / 2; sy = (sh - m) / 2; sw = sh = m }
      const k = Math.min(1, max / Math.max(sw, sh))
      const cv = document.createElement('canvas')
      cv.width = Math.round(sw * k); cv.height = Math.round(sh * k)
      cv.getContext('2d')!.drawImage(img, sx, sy, sw, sh, 0, 0, cv.width, cv.height)
      URL.revokeObjectURL(url)
      res(cv.toDataURL(square ? 'image/png' : 'image/jpeg', 0.82))
    }
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Could not read that image')) }
    img.src = url
  })
}
