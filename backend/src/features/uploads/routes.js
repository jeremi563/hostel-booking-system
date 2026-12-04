import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import express from "express";

const MAX_IMAGE_SIZE = "5mb";
const DEFAULT_UPLOAD_DIR = fileURLToPath(new URL("../../../uploads", import.meta.url));

// The file type is decided from the file's own first bytes, never from the
// name or header supplied by the browser.
function detectExtension(buffer) {
  if (buffer.length < 12) return null;
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpg";
  if (buffer.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return "png";
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
    return "webp";
  }
  return null;
}

export function createUploadRouter({
  authenticate,
  requireRole,
  protectStateChange,
  env = process.env,
}) {
  const uploadDir = env.UPLOAD_DIR ? resolve(env.UPLOAD_DIR) : DEFAULT_UPLOAD_DIR;
  const router = express.Router();

  router.use(
    "/uploads",
    express.static(uploadDir, {
      index: false,
      dotfiles: "ignore",
      maxAge: "7d",
      setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff"),
    }),
  );

  router.post(
    "/admin/uploads/hostel-images",
    authenticate,
    protectStateChange,
    requireRole("admin"),
    express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: MAX_IMAGE_SIZE }),
    async (req, res) => {
      const extension = Buffer.isBuffer(req.body) ? detectExtension(req.body) : null;
      if (!extension) {
        const error = new Error("Upload a JPG, PNG or WebP image.");
        error.statusCode = 400;
        error.code = "VALIDATION_ERROR";
        throw error;
      }
      const filename = `${randomUUID()}.${extension}`;
      await mkdir(uploadDir, { recursive: true });
      await writeFile(resolve(uploadDir, filename), req.body, { flag: "wx" });
      return res.status(201).json({ data: { url: `/api/v1/uploads/${filename}` } });
    },
  );

  return router;
}
