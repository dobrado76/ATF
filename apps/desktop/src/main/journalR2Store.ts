import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import { JournalStoreError, MAX_MEDIA_BYTES, type BucketStore, type PutOptions } from '@mmg/domain';

export function createR2ObjectStore(options: {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}): BucketStore {
  const config: S3ClientConfig = {
    region: 'auto',
    endpoint: options.endpoint,
    forcePathStyle: true,
    // R2 answers 404 for an existing object when the SDK's default checksum headers are sent.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
    },
  };
  return new R2ObjectStore(new S3Client(config), options.bucket);
}

class R2ObjectStore implements BucketStore {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}

  async get(key: string) {
    try {
      const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (result.ContentLength && result.ContentLength > MAX_MEDIA_BYTES) {
        throw new JournalStoreError('network', 'Refusing to download an object larger than 32 MiB.');
      }
      const bytes = result.Body ? await result.Body.transformToByteArray() : new Uint8Array();
      if (bytes.byteLength > MAX_MEDIA_BYTES) {
        throw new JournalStoreError('network', 'Refusing to download an object larger than 32 MiB.');
      }
      return {
        bytes: new Uint8Array(bytes),
        etag: result.ETag ?? '',
        contentType: result.ContentType,
        cacheControl: result.CacheControl,
      };
    } catch (error) {
      if (isMissing(error)) return null;
      throw mapS3Error(error);
    }
  }

  async head(key: string) {
    try {
      const result = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return {
        etag: result.ETag ?? '',
        contentLength: result.ContentLength,
        contentType: result.ContentType,
      };
    } catch (error) {
      if (isMissing(error)) return null;
      throw mapS3Error(error);
    }
  }

  async put(key: string, bytes: Uint8Array, options: PutOptions) {
    try {
      const result = await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: bytes,
          ContentType: options.contentType,
          CacheControl: options.cacheControl,
          ...(options.ifMatch ? { IfMatch: options.ifMatch } : {}),
          ...(options.ifNoneMatch ? { IfNoneMatch: options.ifNoneMatch } : {}),
        }),
      );
      return { etag: result.ETag ?? '' };
    } catch (error) {
      throw mapS3Error(error);
    }
  }

  async list(prefix: string, options?: { continuationToken?: string; maxKeys?: number }) {
    try {
      const result = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          MaxKeys: options?.maxKeys ?? 60,
          ContinuationToken: options?.continuationToken,
        }),
      );
      return {
        objects: (result.Contents ?? [])
          .filter((item: { Key?: string }) => item.Key?.startsWith(prefix))
          .map((item: { Key?: string; Size?: number; LastModified?: Date }) => ({
            key: item.Key ?? '',
            size: item.Size ?? 0,
            lastModified: item.LastModified?.toISOString(),
          })),
        ...(result.NextContinuationToken ? { nextToken: result.NextContinuationToken } : {}),
      };
    } catch (error) {
      throw mapS3Error(error);
    }
  }

  async delete(key: string) {
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch (error) {
      throw mapS3Error(error);
    }
  }
}

function isMissing(error: unknown): boolean {
  const name = errorName(error);
  const status = errorStatus(error);
  return status === 404 || name === 'NotFound' || name === 'NoSuchKey';
}

function mapS3Error(error: unknown): JournalStoreError {
  if (error instanceof JournalStoreError) return error;
  const name = errorName(error);
  const status = errorStatus(error);
  if (status === 403 || name === 'AccessDenied' || name === 'Forbidden') {
    return new JournalStoreError('access_denied', 'Access to the configured R2 bucket was denied.');
  }
  if (status === 412 || name === 'PreconditionFailed') {
    return new JournalStoreError('precondition_failed', 'The remote object did not match the expected revision.');
  }
  if (status === 409 || name === 'ConditionalRequestConflict') {
    return new JournalStoreError('conflict', 'The remote object changed during the write.');
  }
  if (status === 404 || name === 'NotFound' || name === 'NoSuchKey') {
    return new JournalStoreError('not_found', 'The remote object was not found.');
  }
  if (name === 'TimeoutError' || name === 'RequestTimeout' || status === 408) {
    return new JournalStoreError('timeout', 'The R2 request timed out.');
  }
  return new JournalStoreError('network', `R2 request failed (${name}${status ? ` ${status}` : ''}).`);
}

function errorName(error: unknown): string {
  if (error && typeof error === 'object' && 'name' in error && typeof error.name === 'string') return error.name;
  return 'Error';
}

function errorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object' || !('$metadata' in error)) return undefined;
  const metadata = (error as { $metadata?: { httpStatusCode?: number } }).$metadata;
  return metadata?.httpStatusCode;
}
