export type RelayAttachmentCategory =
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'document';

export interface RelayPreparedAttachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  category: RelayAttachmentCategory;
  kind: 'inline' | 'text' | 'upload';
  data: string; // base64 for 'inline', UTF-8 text for 'text', '' for 'upload' until uploaded
  rawFile?: File;
  uploadedUri?: string;
  uploadedName?: string;
  previewUrl?: string;
}

export const MAX_ATTACHMENTS_PER_MESSAGE = 4;
export const MAX_ATTACHMENT_BYTES = 100 * 1024 * 1024; // 100 MB
const INLINE_THRESHOLD_BYTES = 3.5 * 1024 * 1024; // <= 3.5 MB inline, > 3.5 MB resumable upload

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'xml',
  'html',
  'htm',
  'css',
  'js',
  'jsx',
  'ts',
  'tsx',
  'py',
  'sql',
  'yaml',
  'yml',
  'log',
  'env',
  'ini',
  'rtf',
]);

function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function resolveMimeType(file: File): string {
  if (file.type) {
    return file.type.toLowerCase();
  }
  const ext = getExtension(file.name);
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'md' || ext === 'markdown') return 'text/markdown';
  if (ext === 'csv') return 'text/csv';
  if (ext === 'json') return 'application/json';
  if (TEXT_EXTENSIONS.has(ext)) return 'text/plain';
  return 'application/octet-stream';
}

function isTextReadable(mimeType: string, filename: string): boolean {
  const ext = getExtension(filename);
  return (
    mimeType.startsWith('text/') ||
    mimeType === 'application/json' ||
    mimeType === 'application/xml' ||
    mimeType === 'application/javascript' ||
    TEXT_EXTENSIONS.has(ext)
  );
}

function resolveCategory(
  mimeType: string,
  isText: boolean,
): RelayAttachmentCategory | null {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType === 'application/pdf') return 'pdf';
  if (isText) return 'document';
  return null;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function prepareRelayAttachment(
  file: File,
): Promise<{ attachment?: RelayPreparedAttachment; error?: string }> {
  if (file.size === 0) {
    return { error: `"${file.name}" is empty.` };
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return {
      error: `"${file.name}" is ${formatFileSize(file.size)}. Maximum file size is 100 MB.`,
    };
  }

  const mimeType = resolveMimeType(file);
  const textReadable = isTextReadable(mimeType, file.name);
  const category = resolveCategory(mimeType, textReadable);

  if (!category) {
    return {
      error: `"${file.name}" (${mimeType}) is not supported. Supported formats: images, videos, audio, PDFs, and text/CSV/JSON/code files.`,
    };
  }

  const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (textReadable && file.size <= INLINE_THRESHOLD_BYTES) {
    const textContent = await file.text();
    return {
      attachment: {
        id,
        name: file.name,
        mimeType: mimeType === 'application/octet-stream' ? 'text/plain' : mimeType,
        sizeBytes: file.size,
        category: 'document',
        kind: 'text',
        data: textContent.slice(0, 120_000),
      },
    };
  }

  if (file.size <= INLINE_THRESHOLD_BYTES) {
    const buffer = await file.arrayBuffer();
    const base64 = arrayBufferToBase64(buffer);
    const previewUrl =
      category === 'image' || category === 'video'
        ? `data:${mimeType};base64,${base64}`
        : undefined;

    return {
      attachment: {
        id,
        name: file.name,
        mimeType,
        sizeBytes: file.size,
        category,
        kind: 'inline',
        data: base64,
        previewUrl,
      },
    };
  }

  // Large files (> 3.5 MB up to 100 MB) use direct resumable upload without base64 bloat.
  const previewUrl =
    (category === 'image' || category === 'video') &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(file)
      : undefined;

  return {
    attachment: {
      id,
      name: file.name,
      mimeType,
      sizeBytes: file.size,
      category,
      kind: 'upload',
      data: '',
      rawFile: file,
      previewUrl,
    },
  };
}
