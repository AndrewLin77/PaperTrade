// The real type of an image, read from its first bytes (its "magic number"), never from its name or
// from what the browser claimed. Only these three types are ever stored and shown to other users.

/** How many bytes sniffImageType needs. */
export const SNIFF_BYTES = 12;

/** PNG, JPEG or WebP from the magic bytes, or null. */
export function sniffImageType(b: Buffer): string | null {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
