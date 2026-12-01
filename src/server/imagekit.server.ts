import ImageKit from '@imagekit/nodejs';

const allowed = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
export const imageLimit = () => {
  const value = Number(process.env.IMAGEKIT_MAX_UPLOAD_BYTES ?? 5 * 1024 * 1024);
  return Number.isSafeInteger(value) && value > 0 ? Math.min(value, 25 * 1024 * 1024) : 5 * 1024 * 1024;
};

export function imagekit() {
  const key = process.env.IMAGEKIT_PRIVATE_KEY;
  if (!key) throw new Error('ImageKit is unavailable');
  return new ImageKit({ privateKey: key, timeout: 25_000, maxRetries: 0 });
}

async function extension(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const ascii = new TextDecoder().decode(bytes);
  if (file.type === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpg';
  if (file.type === 'image/png' && bytes[0] === 137 && ascii.slice(1, 4) === 'PNG') return 'png';
  if (file.type === 'image/webp' && ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return 'webp';
  throw new Error('Choose a JPEG, PNG, or WebP image');
}

export async function verifyImage(fileId: string, expectedPath: string, maxBytes = imageLimit()) {
  const asset = await imagekit().files.get(fileId);
  if (
    asset.fileId !== fileId || asset.filePath !== expectedPath || asset.fileType !== 'image' ||
    !asset.url || new URL(asset.url).hostname !== 'ik.imagekit.io' || !asset.name ||
    !asset.mime || !(asset.mime in allowed) || !asset.width || !asset.height ||
    !asset.size || asset.size > maxBytes || asset.isPrivateFile
  ) throw new Error('ImageKit did not return a valid image');
  return {
    providerFileId: fileId, filePath: asset.filePath, url: asset.url, fileName: asset.name,
    mimeType: asset.mime, size: asset.size, width: asset.width, height: asset.height,
  };
}

export async function uploadImage(file: File, token: string, signal: AbortSignal) {
  if (!file.size || file.size > imageLimit()) throw new Error('Image exceeds the upload limit');
  const ext = await extension(file);
  const fileName = token + '.' + ext;
  const result = await imagekit().files.upload({
    file, fileName, folder: '/bigtradingjp/uploads',
    useUniqueFileName: false, overwriteFile: false,
  }, { signal });
  if (!result.fileId) throw new Error('ImageKit did not return an image identifier');
  try {
    return await verifyImage(result.fileId, '/bigtradingjp/uploads/' + fileName);
  } catch (error) {
    await deleteImage(result.fileId).catch(() => undefined);
    throw error;
  }
}

export async function deleteImage(id: string) {
  try {
    await imagekit().files.delete(id);
  } catch (error) {
    if (!(error instanceof ImageKit.NotFoundError)) throw error;
  }
}
