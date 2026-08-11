import { Request, Response } from "express";
import R2Service from "../../services/r2.service";

class R2Controller {
  async completeMultipart(req: Request, res: Response): Promise<any> {
    const {
      key,
      uploadId,
      parts,
    } = req.body;

    try {
      const result =
        await R2Service.completeMultipartUpload(
          key,
          uploadId,
          parts
        );
  
      return res.json(result);
    } catch (error) {
      console.error(error);
      return res.status(500).json({
        error: "Failed to complete multipart upload",
      });
    }
  }

  async abortMultipart(req: Request, res: Response): Promise<any> {
    const {
      key,
      uploadId,
    } = req.body;

    await R2Service.abortMultipartUpload(
      key,
      uploadId
    );

    return res.json({
      success: true,
    });
  }



}

export default new R2Controller();