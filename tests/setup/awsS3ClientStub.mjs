/**
 * Minimal @aws-sdk/client-s3 stand-in when the shared node_modules junction
 * has an empty @aws-sdk folder. Enough for journalR2Store to load in unit tests;
 * live R2 coverage stays in journal-r2-live (skipped without credentials).
 */

export class S3Client {
  constructor(config = {}) {
    this.config = config;
  }

  async send() {
    const error = new Error('R2 client stub: no network in unit tests.');
    error.name = 'NetworkingError';
    error.$metadata = { httpStatusCode: 503 };
    throw error;
  }
}

export class DeleteObjectCommand {
  constructor(input = {}) {
    this.input = input;
  }
}

export class GetObjectCommand {
  constructor(input = {}) {
    this.input = input;
  }
}

export class HeadObjectCommand {
  constructor(input = {}) {
    this.input = input;
  }
}

export class ListObjectsV2Command {
  constructor(input = {}) {
    this.input = input;
  }
}

export class PutObjectCommand {
  constructor(input = {}) {
    this.input = input;
  }
}
