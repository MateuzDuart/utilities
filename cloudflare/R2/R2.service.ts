import {
  S3Client,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { createReadStream } from "fs";

import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const PART_SIZE = 10 * 1024 * 1024; // 10MB

class R2Service {
  private readonly s3: S3Client;
  private readonly bucket: string;

  constructor() {
    this.s3 = new S3Client({
      region: "auto",
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
      },
    });

    this.bucket = process.env.R2_BUCKET_NAME!;
  }

  async createUploadUrl(
    key: string,
    contentType: string
  ) {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });

    const url = await getSignedUrl(
      this.s3,
      command,
      { expiresIn: 3600 }
    );

    return {
      key,
      url,
    };
  }

  async createMultipartUpload(
    key: string,
    contentType: string,
    fileSize: number
  ) {
    const result = await this.s3.send(
      new CreateMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: contentType,
      })
    );

    const uploadId = result.UploadId!;

    const totalParts = Math.ceil(
      fileSize / PART_SIZE
    );

    const partUrls = await Promise.all(
      Array.from(
        { length: totalParts },
        async (_, index) => {
          const partNumber = index + 1;

          const command =
            new UploadPartCommand({
              Bucket: this.bucket,
              Key: key,
              UploadId: uploadId,
              PartNumber: partNumber,
            });

          const url =
            await getSignedUrl(
              this.s3,
              command,
              {
                expiresIn: 3600,
              }
            );

          return {
            partNumber,
            url,
          };
        }
      )
    );

    return {
      key,
      uploadId,
      partSize: PART_SIZE,
      totalParts,
      partUrls,
    };
  }

  async completeMultipartUpload(
    key: string,
    uploadId: string,
    parts: {
      PartNumber: number;
      ETag: string;
    }[]
  ) {
    await this.s3.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: {
          Parts: [...parts].sort(
            (a, b) =>
              a.PartNumber -
              b.PartNumber
          ),
        },
      })
    );

    return { key };
  }

  async abortMultipartUpload(
    key: string,
    uploadId: string
  ) {
    await this.s3.send(
      new AbortMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
      })
    );
  }

  async getDownloadUrl(
    key: string,
    expiresIn = 3600
  ) {
    const command =
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      });

    const url =
      await getSignedUrl(
        this.s3,
        command,
        { expiresIn }
      );

    return { url };
  }

  async deleteFile(key: string) {
    await this.s3.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      })
    );

    return { deleted: key };
  }

  async uploadLocalFile(
  filePath: string,
  key: string,
  contentType = "application/octet-stream"
) {
  const stream = createReadStream(filePath);

  await this.s3.send(
    new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      Body: stream,
      ContentType: contentType,
    })
  );

  return {
    key,
  };
}
}

export default new R2Service();