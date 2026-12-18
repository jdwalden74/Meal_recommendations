import { put } from "@vercel/blob";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/session";

// The stored extension comes from the checked MIME type, never the client's file
// name: Vercel Blob serves files with a content type inferred from the extension.
const EXTENSION_BY_TYPE = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/heic", "heic"],
  ["image/heif", "heif"],
]);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

// POST /api/cookbook/upload
// Expects multipart form data with a "file" field.
// Returns { url } — the Vercel Blob CDN URL to store in the recipe document.
export async function POST(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let formData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Body must be multipart form data" }, { status: 400 });
  }
  const file = formData.get("file");

  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  const ext = EXTENSION_BY_TYPE.get(file.type);
  if (!ext) {
    return NextResponse.json({ error: "File must be an image (jpeg, png, webp, heic)" }, { status: 400 });
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "File must be under 10 MB" }, { status: 400 });
  }

  const filename = `cookbook/${userId}/${Date.now()}.${ext}`;
  const blob = await put(filename, file, { access: "public" });

  return NextResponse.json({ url: blob.url }, { status: 201 });
}
