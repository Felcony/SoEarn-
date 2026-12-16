import { boot } from "@/lib/bounded"

export const MAX_W = 2000

/** Resize to at most 2000px wide (never enlarge) and re-encode as JPEG. */
export async function resizeImage(file: Blob, maxW = MAX_W): Promise<File> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("That file is not an image.")); i.src = url })
    const scale = Math.min(1, maxW / img.naturalWidth)
    const c = document.createElement("canvas")
    c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale))
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height)
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.82))
    if (!blob) throw new Error("Could not process that image.")
    return new File([blob], "image.jpg", { type: "image/jpeg" })
  } finally { URL.revokeObjectURL(url) }
}

export type Uploaded = { path: string; url: string }

/** Upload to the app's own public file storage. Only the signed-in owner can write to their folder. */
export async function uploadImage(file: Blob, uid: string): Promise<Uploaded> {
  const sdk = await boot()
  const small = await resizeImage(file)
  const r = await sdk.setFile(`postImages/${uid}/files`, small)
  if (r.status !== "uploaded" || !r.url) throw new Error("Upload did not finish. Please try again.")
  return { path: r.path, url: r.url }
}

/** Legacy posts kept one image as base64 chunks in img0..img3. */
export function dataUriToBlob(uri: string): Blob {
  const [head, b64] = uri.split(",")
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: /data:([^;]+)/.exec(head)?.[1] ?? "image/jpeg" })
}

/** The image URLs (or one data URI) a post should show. */
export function postImages(p: { img0?: string; img1?: string; img2?: string; img3?: string }): string[] {
  const parts = [p.img0, p.img1, p.img2, p.img3].filter(Boolean) as string[]
  if (!parts.length) return []
  return parts[0].startsWith("data:") ? [parts.join("")] : parts
}
