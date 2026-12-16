import { v2 as cloudinary } from "cloudinary";

const required = [
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
];
const UPLOAD_TIMEOUT_MS = 120_000;

export function normalizeCloudinaryError(error) {
  const timedOut =
    error?.name === "TimeoutError" ||
    error?.http_code === 499 ||
    error?.code === "ETIMEDOUT";
  if (!timedOut && !error?.http_code) return error;

  const normalized = new Error(
    timedOut
      ? "Image storage timed out. Check the backend server's internet connection and retry."
      : `Image storage failed: ${error.message || "Cloudinary rejected the upload."}`,
    { cause: error },
  );
  normalized.status = timedOut ? 504 : 502;
  normalized.code = timedOut ? "IMAGE_UPLOAD_TIMEOUT" : "IMAGE_STORAGE_ERROR";
  return normalized;
}

function configureCloudinary() {
  const missing = required.filter(
    (name) => !String(process.env[name] || "").trim(),
  );

  if (missing.length) {
    const error = new Error(
      `Cloudinary is not configured. Missing backend environment variable(s): ${missing.join(", ")}.`,
    );
    error.status = 503;
    throw error;
  }

  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME.trim(),
    api_key: process.env.CLOUDINARY_API_KEY.trim(),
    api_secret: process.env.CLOUDINARY_API_SECRET.trim(),
    secure: true,
  });

  return cloudinary;
}

export function uploadImage(buffer, folder, publicId) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return Promise.reject(new Error("Invalid or empty image buffer."));
  }

  if (typeof folder !== "string" || !folder.trim()) {
    return Promise.reject(new Error("A valid Cloudinary folder is required."));
  }

  const client = configureCloudinary();

  return new Promise((resolve, reject) => {
    const stream = client.uploader.upload_stream(
      {
        folder: folder.trim(),
        ...(publicId
          ? { public_id: publicId, use_filename: false, unique_filename: false }
          : {}),
        resource_type: "image",
        timeout: UPLOAD_TIMEOUT_MS,
      },
      (error, result) => {
        if (error) {
          return reject(normalizeCloudinaryError(error));
        }

        if (!result) {
          return reject(new Error("Cloudinary returned no upload result."));
        }

        resolve(result);
      },
    );

    stream.on("error", (error) => reject(normalizeCloudinaryError(error)));
    stream.end(buffer);
  });
}

export async function deleteUploadedImage(publicId) {
  if (typeof publicId !== "string" || !publicId.trim()) return;
  const client = configureCloudinary();
  return client.uploader.destroy(publicId.trim(), {
    resource_type: "image",
    invalidate: true,
  });
}
