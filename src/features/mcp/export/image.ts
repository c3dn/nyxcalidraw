// A drawing as an image file: SVG with its fonts embedded, or PNG.

import { MAX_PNG_PIXELS, rasterize } from "./png"
import {
  type ExportCrop,
  type ExportFile,
  type ExportFrameSummary,
  type ExportOptions,
  renderSvg,
} from "./svg"

export type { ExportCrop, ExportFrameSummary }
export type ImageFormat = "svg" | "png"

export type ExportedImage = {
  mimeType: "image/svg+xml" | "image/png"
  data: Buffer
  /** In pixels, scale included. */
  width: number
  height: number
  /** Top-left scene X coordinate corresponding to SVG x=0. */
  sceneOriginX: number
  /** Top-left scene Y coordinate corresponding to SVG y=0. */
  sceneOriginY: number
  /** Scene width before scale (equals the SVG viewBox width). */
  sceneWidth: number
  /** Scene height before scale (equals the SVG viewBox height). */
  sceneHeight: number
  /** Non-deleted frames in the drawing, in scene coordinates. */
  frames: ExportFrameSummary[]
}

/** Null when the drawing has nothing to draw. */
export async function exportImage(
  elements: readonly Record<string, unknown>[],
  files: Map<string, ExportFile>,
  options: Omit<ExportOptions, "target"> & { format: ImageFormat },
): Promise<ExportedImage | null> {
  const rendered = await renderSvg(elements, files, {
    ...options,
    target: options.format,
  })
  if (!rendered) return null
  const { svg, fontFiles } = rendered
  const sceneMeta = {
    sceneOriginX: rendered.sceneOriginX,
    sceneOriginY: rendered.sceneOriginY,
    sceneWidth: rendered.sceneWidth,
    sceneHeight: rendered.sceneHeight,
    frames: rendered.frames,
  }
  if (options.format === "svg") {
    return {
      mimeType: "image/svg+xml",
      data: Buffer.from(svg),
      width: Math.round(rendered.width),
      height: Math.round(rendered.height),
      ...sceneMeta,
    }
  }
  const width = Math.round(rendered.width)
  const height = Math.round(rendered.height)
  if (width * height > MAX_PNG_PIXELS) {
    throw new Error(
      `At this scale the PNG would be ${width} × ${height} pixels, more than a PNG can have (4096 × 4096). Use a smaller scale, or SVG.`,
    )
  }
  return {
    mimeType: "image/png",
    data: Buffer.from(await rasterize(svg, fontFiles)),
    width,
    height,
    ...sceneMeta,
  }
}
