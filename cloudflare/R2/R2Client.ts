const MULTIPART_THRESHOLD =
  100 * 1024 * 1024;

export interface UploadOptions {
  endpoint: string;
  file: File;
  authToken?: string;
  body?: Record<string, unknown>;

  onProgress?: (
    progress: number
  ) => void;
}

export default class R2Client {
  private readonly baseUrl: string | undefined;

  constructor(baseUrl?: string) {
    this.baseUrl = baseUrl;
  }

  async upload(
    options: UploadOptions
  ) {
    const {
      endpoint,
      file,
      authToken,
      body,
      onProgress,
    } = options;

    const uploadType =
      file.size >=
        MULTIPART_THRESHOLD
        ? "multipart"
        : "single";

    const config =
      await fetch(`${this.baseUrl ?? ""}${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": authToken ?? "",
        },
        body: JSON.stringify({
          uploadType,
          fileName: file.name,
          contentType: file.type,
          fileSize: file.size,
          ...body,
        }),
      }).then(r => r.json());

    if (uploadType === "single") {
      return this.singleUpload(
        file,
        config,
        onProgress
      );
    }

    return this.multipartUpload(
      file,
      config,
      onProgress
    );
  }

  private async singleUpload(
    file: File,
    config: any,
    onProgress?: (
      progress: number
    ) => void
  ) {
    await this.uploadWithProgress(
      config.url,
      file,
      file.type,
      onProgress
    );

    return {
      key: config.key,
    };
  }

  private async multipartUpload(
    file: File,
    config: any,
    onProgress?: (
      progress: number
    ) => void
  ) {
    const progressMap =
      new Map<number, number>();

    const updateProgress = () => {
      const uploaded =
        [...progressMap.values()]
          .reduce(
            (acc, current) =>
              acc + current,
            0
          );

      const total =
        config.totalParts * 100;

      onProgress?.(
        Math.round(
          (uploaded / total) * 100
        )
      );
    };

    const parts =
      await Promise.all(
        config.partUrls.map(
          async (part: any) => {
            const start =
              (part.partNumber - 1) *
              config.partSize;

            const end =
              Math.min(
                start +
                config.partSize,
                file.size
              );

            const blob =
              file.slice(
                start,
                end
              );

            const xhr =
              await this.uploadWithProgress(
                part.url,
                blob,
                undefined,
                progress => {
                  progressMap.set(
                    part.partNumber,
                    progress
                  );

                  updateProgress();
                }
              );

            const etag =
              xhr.getResponseHeader(
                "ETag"
              );

            if (!etag) {
              throw new Error(
                `Missing ETag for part ${part.partNumber}`
              );
            }

            return {
              PartNumber:
                part.partNumber,
              ETag: etag,
            };
          }
        )
      );

    await fetch(
      `${this.baseUrl ?? ""}/r2/complete`,
      {
        method: "POST",
        headers: {
          "Content-Type":
            "application/json",
        },
        body: JSON.stringify({
          key: config.key,
          uploadId:
            config.uploadId,
          parts,
        }),
      }
    );

    onProgress?.(100);

    return {
      key: config.key,
    };
  }

  private uploadWithProgress(
    url: string,
    body: Blob,
    contentType?: string,
    onProgress?: (progress: number) => void
  ): Promise<XMLHttpRequest> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();

      xhr.open("PUT", url);

      if (contentType) {
        xhr.setRequestHeader(
          "Content-Type",
          contentType
        );
      }

      xhr.upload.onprogress = event => {
        if (
          event.lengthComputable &&
          onProgress
        ) {
          const progress = Math.round(
            (event.loaded / event.total) * 100
          );

          onProgress(progress);
        }
      };

      xhr.onload = () => {
        if (
          xhr.status >= 200 &&
          xhr.status < 300
        ) {
          resolve(xhr);
        } else {
          reject(
            new Error(
              `Upload failed (${xhr.status})`
            )
          );
        }
      };

      xhr.onerror = () => {
        reject(
          new Error("Network error")
        );
      };

      xhr.send(body);
    });
  }
}