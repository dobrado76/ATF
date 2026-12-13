/**
 * Minimal @aws-sdk/client-s3 stand-in (CJS) for empty shared @aws-sdk installs.
 */

class S3Client {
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

class Command {
  constructor(input = {}) {
    this.input = input;
  }
}

module.exports = {
  S3Client,
  DeleteObjectCommand: Command,
  GetObjectCommand: Command,
  HeadObjectCommand: Command,
  ListObjectsV2Command: Command,
  PutObjectCommand: Command,
};
