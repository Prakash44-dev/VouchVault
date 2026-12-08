import crypto from 'node:crypto';
import path from 'node:path';
import { Readable } from 'node:stream';
import mongoose from 'mongoose';

const BUCKET_NAME = 'vault_files';

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.txt',
  '.md',
  '.csv',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
]);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/csv',
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

const BLOCKED_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.svg',
  '.js',
  '.mjs',
  '.cjs',
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.php',
  '.ps1',
]);

export function getGridFsBucket() {
  if (!mongoose.connection?.db) {
    throw new Error('MongoDB connection is not ready for GridFS.');
  }
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: BUCKET_NAME,
  });
}

export function sanitizeFilename(filename) {
  const base = path.basename(filename || 'document');
  const cleaned = base.replace(/[\r\n"\\/:*?<>|\x00-\x1f]/g, '_').trim();
  return cleaned.slice(0, 200) || 'document';
}

function verifyMagicBytes(ext, buffer) {
  if (!buffer || buffer.length === 0) return false;
  if (ext === '.pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (ext === '.png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === '.webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (ext === '.docx' || ext === '.xlsx' || ext === '.pptx') {
    return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  }
  return true;
}

export function validateUploadedFile(file) {
  if (!file || !file.buffer || file.buffer.length === 0) {
    const err = new Error('A non-empty file is required');
    err.status = 400;
    throw err;
  }

  const safeName = sanitizeFilename(file.originalname);
  const ext = path.extname(safeName).toLowerCase();

  if (BLOCKED_EXTENSIONS.has(ext) || !ALLOWED_EXTENSIONS.has(ext)) {
    const err = new Error(`Unsupported or unsafe file extension: ${ext || 'none'}`);
    err.status = 400;
    throw err;
  }

  const mimeType = (file.mimetype || '').toLowerCase().split(';')[0].trim();
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    const err = new Error(`Unsupported file MIME type: ${mimeType || 'unknown'}`);
    err.status = 400;
    throw err;
  }

  if (!verifyMagicBytes(ext, file.buffer)) {
    const err = new Error('File contents do not match the declared file type');
    err.status = 400;
    throw err;
  }

  const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');

  return {
    safeName,
    mimeType,
    sizeBytes: file.buffer.length,
    sha256,
  };
}

export async function saveBufferToGridFs({ buffer, filename, mimeType, metadata = {} }) {
  const bucket = getGridFsBucket();
  return new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(filename, {
      contentType: mimeType,
      metadata,
    });

    uploadStream.on('error', reject);
    uploadStream.on('finish', () => resolve(uploadStream.id));

    Readable.from(buffer).pipe(uploadStream);
  });
}

export function openGridFsDownloadStream(fileId) {
  const bucket = getGridFsBucket();
  return bucket.openDownloadStream(fileId);
}

export async function deleteGridFsFile(fileId) {
  const bucket = getGridFsBucket();
  try {
    await bucket.delete(fileId);
  } catch (err) {
    if (!/FileNotFound/i.test(err?.message || '')) {
      throw err;
    }
  }
}
