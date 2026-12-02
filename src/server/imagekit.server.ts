import ImageKit from '@imagekit/nodejs';
import { AdminProblem } from './admin-http.server';

const allowed = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
const uploadFolder = '/bigtradingjp/uploads';
export const multipartOverhead = 32_768;

export function imageLimit() {
  const fallback = 5 * 1024 * 1024;
  const configured = Number(process.env.IMAGEKIT_MAX_UPLOAD_BYTES ?? fallback);
  const cap = Number.isSafeInteger(configured) && configured > 0 ? Math.min(configured, 25 * 1024 * 1024) : fallback;
  // Vercel's normal ingress ceiling is 4.5 MB including multipart overhead.
  return process.env.VERCEL === '1' || process.env.VERCEL_ENV ? Math.min(cap, 4_400_000) : cap;
}

export function imagekit() {
  const key = process.env.IMAGEKIT_PRIVATE_KEY;
  if (!key) throw new AdminProblem('PROVIDER_UNAVAILABLE');
  return new ImageKit({ privateKey: key, timeout: 25_000, maxRetries: 0 });
}

function fileExtension(file: File, bytes: Uint8Array) {
  if (file.type === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpg';
  const png = [137, 80, 78, 71, 13, 10, 26, 10];
  if (file.type === 'image/png' && png.every((byte, index) => bytes[index] === byte)) return 'png';
  const prefix = new TextDecoder().decode(bytes.subarray(0, 12));
  if (file.type === 'image/webp' && prefix.startsWith('RIFF') && prefix.slice(8, 12) === 'WEBP') return 'webp';
  throw new AdminProblem('UPLOAD_INVALID_FILE');
}

export async function prepareImage(file: File, token: string) {
  if (!file.size) throw new AdminProblem('UPLOAD_INVALID_FILE');
  if (file.size > imageLimit()) throw new AdminProblem('PAYLOAD_TOO_LARGE');
  const buffer = await file.arrayBuffer();
  const mimeExtension = fileExtension(file, new Uint8Array(buffer));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
  return {
    path: uploadFolder + '/' + token + '.' + mimeExtension,
    size: file.size,
    digest: [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join(''),
  };
}

export class ImageVerificationError extends Error {
  constructor(readonly ownedFileId: string | null) {
    super('Image verification failed');
  }
}

function verifiedUrl(value: string | undefined) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'ik.imagekit.io' && !url.username && !url.password;
  } catch {
    return false;
  }
}

export async function verifyImage(fileId: string, expectedPath: string, maxBytes = imageLimit(), expectedSize?: number) {
  const asset = await imagekit().files.get(fileId);
  const owned = asset.fileId === fileId && asset.filePath === expectedPath;
  if (
    !owned || asset.fileType !== 'image' || !asset.url || !verifiedUrl(asset.url) || !asset.name ||
    !asset.mime || !Object.prototype.hasOwnProperty.call(allowed, asset.mime) ||
    !asset.width || !asset.height || !asset.size || asset.size > maxBytes || asset.isPrivateFile ||
    (expectedSize !== undefined && (asset.size !== expectedSize || allowed[asset.mime as keyof typeof allowed] !== expectedPath.slice(expectedPath.lastIndexOf('.') + 1)))
  ) throw new ImageVerificationError(owned ? fileId : null);
  return {
    providerFileId: fileId, filePath: asset.filePath, url: asset.url, fileName: asset.name,
    mimeType: asset.mime, size: asset.size, width: asset.width, height: asset.height,
  };
}

export async function findImageFile(expectedPath: string) {
  const split = expectedPath.lastIndexOf('/');
  const folder = expectedPath.slice(0, split);
  const name = expectedPath.slice(split + 1);
  if (!/^\/[a-zA-Z0-9/_-]+$/.test(folder) || !/^[a-zA-Z0-9_.-]+$/.test(name)) throw new Error('Invalid provider path');
  const candidates = await imagekit().assets.list({
    path: folder, searchQuery: 'name = "' + name + '" AND type = "file"', limit: 2,
  });
  if (!candidates.length) return null;
  // A response that does not prove uniqueness and exact ownership is ambiguous.
  const [item] = candidates;
  if (candidates.length !== 1 || !('fileId' in item) || !item.fileId || item.filePath !== expectedPath) {
    throw new Error('Ambiguous provider path lookup');
  }
  return item.fileId;
}

export async function uploadImage(file: File, expectedPath: string, signal: AbortSignal) {
  const result = await imagekit().files.upload({
    file, fileName: expectedPath.slice(uploadFolder.length + 1), folder: uploadFolder,
    useUniqueFileName: false, overwriteFile: false,
  }, { signal });
  if (!result.fileId) throw new Error('Provider did not return a file identifier');
  return verifyImage(result.fileId, expectedPath, file.size, file.size);
}

export async function deleteImage(id: string) {
  try {
    await imagekit().files.delete(id);
  } catch (error) {
    if (!(error instanceof ImageKit.NotFoundError)) throw error;
  }
}
