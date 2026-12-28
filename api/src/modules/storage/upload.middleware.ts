import { MAX_IMAGE_UPLOAD_BYTES, MAX_STORED_FILE_BYTES } from '@ismou-workspace/contracts';
import { limitUploadSize as limitTo } from '@ismou-workspace/server-kit';
import { z } from 'zod';

/** Refuses oversized pictures (avatars) before reading them; the file itself is checked after. */
export const limitUploadSize = limitTo(MAX_IMAGE_UPLOAD_BYTES);

/** Refuses uploads larger than the storage keeps before reading them (apps' uploads). */
export const limitStorageUploadSize = limitTo(MAX_STORED_FILE_BYTES);

/** The `file` part of a multipart upload. */
export const UploadedFileSchema = z.instanceof(File, { message: 'A file is required.' });
