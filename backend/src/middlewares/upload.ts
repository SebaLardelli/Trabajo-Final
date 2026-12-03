import { NextFunction, Request, Response } from "express";
import multer from "multer";
import { COVER_MAX_BYTES, COVER_TYPES } from "../lib/cover-image.js";

// La imagen queda en memoria (no toca el disco del servidor): se comprime y se sube al storage.
const coverUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: COVER_MAX_BYTES, files: 1 },
  fileFilter: (_req, file, done) => {
    if (COVER_TYPES.includes(file.mimetype)) done(null, true);
    else done(new multer.MulterError("LIMIT_UNEXPECTED_FILE", "cover"));
  },
}).single("cover");

export function uploadCover(req: Request, res: Response, next: NextFunction): void {
  coverUpload(req, res, (error: unknown) => {
    if (!error) {
      next();
      return;
    }
    const message =
      error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE"
        ? "La imagen no puede superar 5 MB"
        : "Mandá una sola imagen JPG, PNG, WebP o AVIF en el campo cover";
    res.status(400).json({ success: false, error: { message } });
  });
}
