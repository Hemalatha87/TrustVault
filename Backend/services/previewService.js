const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const WordExtractor = require("word-extractor");
const { createCanvas, DOMMatrix, ImageData, Path2D } = require("@napi-rs/canvas");
const yauzl = require("yauzl");
const {
  encryptAndSaveFile,
  readAndDecryptFile,
  deleteStoredFile,
  STORAGE_DIR,
} = require("./encryptionService");

const PREVIEW_ROOT = path.resolve(__dirname, "..", "private-previews");
const MAX_PREVIEW_PAGES = 100;
const MAX_OFFICE_TEXT_LENGTH = 250_000;
const MAX_DOCX_ENTRIES = 2_000;
const MAX_DOCX_UNCOMPRESSED_BYTES = 30 * 1024 * 1024;
const MAX_PREVIEW_PAGE_BYTES = 8 * 1024 * 1024;
const MAX_PREVIEW_TOTAL_BYTES = 40 * 1024 * 1024;
const PDF_RENDER_SCALE = 1.35;
const OFFICE_PAGE = { width: 816, height: 1056, margin: 64, fontSize: 16, lineHeight: 23 };
const RENDER_VERSION = "raster-v2";
const inFlight = new Map();

class PreviewGenerationError extends Error {
  constructor(message, statusCode = 422) {
    super(message);
    this.name = "PreviewGenerationError";
    this.statusCode = statusCode;
  }
}

function safeDocumentDirectory(documentId) {
  const id = String(documentId || "");
  if (!/^[a-f\d]{24}$/i.test(id)) {
    throw new PreviewGenerationError("Invalid document identifier.", 400);
  }
  const resolved = path.resolve(PREVIEW_ROOT, id.toLowerCase());
  if (!resolved.startsWith(PREVIEW_ROOT + path.sep)) {
    throw new PreviewGenerationError("Invalid preview storage path.", 400);
  }
  return resolved;
}

function safePreviewDirectory(documentId, cacheKey) {
  if (!/^[a-f\d]{64}$/.test(cacheKey)) {
    throw new PreviewGenerationError("Invalid preview cache key.", 400);
  }
  const documentDirectory = safeDocumentDirectory(documentId);
  const resolved = path.resolve(documentDirectory, cacheKey);
  if (!resolved.startsWith(documentDirectory + path.sep)) {
    throw new PreviewGenerationError("Invalid preview storage path.", 400);
  }
  return resolved;
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildWatermarkSvg(width, height, identity, timestamp) {
  const safeIdentity = escapeXml(String(identity || "Authorized viewer").slice(0, 160));
  const safeTimestamp = escapeXml(String(timestamp || new Date().toISOString()).slice(0, 64));
  const fontSize = Math.max(12, Math.min(19, Math.round(width / 65)));
  return Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="watermark" width="440" height="190" patternUnits="userSpaceOnUse" patternTransform="rotate(-30)"><g fill="#111827" fill-opacity="0.22" font-family="sans-serif" font-size="${fontSize}" font-weight="700" text-anchor="middle"><text x="220" y="55">CONFIDENTIAL – TRUSTVAULT</text><text x="220" y="84">${safeIdentity}</text><text x="220" y="113">${safeTimestamp}</text></g></pattern></defs><rect width="100%" height="100%" fill="url(#watermark)"/></svg>`
  );
}

async function applyDynamicWatermark(pngBuffer, identity, timestamp = new Date().toISOString()) {
  const { width, height, format } = await sharp(pngBuffer, {
    limitInputPixels: 25_000_000,
    failOn: "error",
  }).metadata();
  if (format !== "png" || !width || !height) {
    throw new PreviewGenerationError("Invalid generated preview image.");
  }
  const watermarked = await sharp(pngBuffer)
    .composite([{ input: buildWatermarkSvg(width, height, identity, timestamp), blend: "over" }])
    .png()
    .toBuffer();
  if (watermarked.length > MAX_PREVIEW_PAGE_BYTES) {
    throw new PreviewGenerationError("This preview page is too large to serve safely.");
  }
  return watermarked;
}

async function renderPdf(buffer, identity) {
  globalThis.DOMMatrix ||= DOMMatrix;
  globalThis.ImageData ||= ImageData;
  globalThis.Path2D ||= Path2D;

  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    isEvalSupported: false,
    maxImageSize: 25_000_000,
  });
  const pdf = await loadingTask.promise;

  if (!pdf.numPages || pdf.numPages > MAX_PREVIEW_PAGES) {
    await loadingTask.destroy();
    throw new PreviewGenerationError(`Preview is limited to ${MAX_PREVIEW_PAGES} pages.`);
  }

  const pages = [];
  let totalBytes = 0;
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(
        PDF_RENDER_SCALE,
        1600 / baseViewport.width,
        2000 / baseViewport.height
      );
      const viewport = page.getViewport({ scale });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      const renderedPage = canvas.toBuffer("image/png");
      totalBytes += renderedPage.length;
      if (renderedPage.length > MAX_PREVIEW_PAGE_BYTES || totalBytes > MAX_PREVIEW_TOTAL_BYTES) {
        throw new PreviewGenerationError("This document is too large to preview safely.");
      }
      pages.push(renderedPage);
      page.cleanup();
    }
  } finally {
    await loadingTask.destroy();
  }
  return pages;
}

async function renderOfficeDocument(buffer, identity) {
  let text;
  try {
    if (buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
      await validateDocxArchive(buffer);
    }
    const extracted = await new WordExtractor().extract(buffer);
    text = extracted.getBody();
  } catch {
    throw new PreviewGenerationError("This Office document could not be previewed.");
  }

  if (typeof text !== "string" || !text.trim()) {
    throw new PreviewGenerationError("This Office document contains no previewable text.");
  }
  if (text.length > MAX_OFFICE_TEXT_LENGTH) {
    throw new PreviewGenerationError("This Office document is too large to preview safely.");
  }

  const { width, height, margin, fontSize, lineHeight } = OFFICE_PAGE;
  const pages = [];
  let totalBytes = 0;
  let canvas;
  let context;
  let y;
  const createPage = () => {
    canvas = createCanvas(width, height);
    context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#111827";
    context.font = `${fontSize}px sans-serif`;
    y = margin;
  };
  const savePage = () => {
    const renderedPage = canvas.toBuffer("image/png");
    totalBytes += renderedPage.length;
    if (renderedPage.length > MAX_PREVIEW_PAGE_BYTES || totalBytes > MAX_PREVIEW_TOTAL_BYTES) {
      throw new PreviewGenerationError("This document is too large to preview safely.");
    }
    pages.push(renderedPage);
  };
  const writeLine = (line) => {
    if (y + lineHeight > height - margin) {
      savePage();
      createPage();
    }
    context.fillText(line, margin, y, width - margin * 2);
    y += lineHeight;
  };

  createPage();
  const maxWidth = width - margin * 2;
  for (const paragraph of text.replace(/\r/g, "").split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && context.measureText(candidate).width > maxWidth) {
        writeLine(line);
        line = word;
      } else {
        line = candidate;
      }
      while (context.measureText(line).width > maxWidth && line.length > 1) {
        let splitAt = line.length - 1;
        while (splitAt > 1 && context.measureText(line.slice(0, splitAt)).width > maxWidth) {
          splitAt -= 1;
        }
        writeLine(line.slice(0, splitAt));
        line = line.slice(splitAt);
      }
    }
    if (line) writeLine(line);
    y += lineHeight * 0.45;
  }
  savePage();

  if (pages.length > MAX_PREVIEW_PAGES) {
    throw new PreviewGenerationError(`Preview is limited to ${MAX_PREVIEW_PAGES} pages.`);
  }
  return pages;
}

function validateDocxArchive(buffer) {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true }, (openError, zipFile) => {
      if (openError) return reject(new PreviewGenerationError("This Office document archive is invalid."));

      let entryCount = 0;
      let uncompressedBytes = 0;
      let settled = false;
      const fail = (error) => {
        if (settled) return;
        settled = true;
        zipFile.close();
        reject(error);
      };

      zipFile.on("error", (error) => fail(new PreviewGenerationError("This Office document archive is invalid.")));
      zipFile.on("entry", (entry) => {
        entryCount += 1;
        uncompressedBytes += entry.uncompressedSize;
        if (entryCount > MAX_DOCX_ENTRIES || uncompressedBytes > MAX_DOCX_UNCOMPRESSED_BYTES) {
          fail(new PreviewGenerationError("This Office document is too large to preview safely."));
          return;
        }
        zipFile.readEntry();
      });
      zipFile.on("end", () => {
        if (settled) return;
        settled = true;
        resolve();
      });
      zipFile.readEntry();
    });
  });
}

async function renderImage(buffer) {
  try {
    const png = await sharp(buffer, { limitInputPixels: 25_000_000, failOn: "error" })
      .rotate()
      .resize({ width: 1600, height: 2000, fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    if (png.length > MAX_PREVIEW_PAGE_BYTES) {
      throw new PreviewGenerationError("This image is too large to preview safely.");
    }
    return [png];
  } catch {
    throw new PreviewGenerationError("This image could not be previewed safely.");
  }
}

async function renderDocument(buffer, document, identity) {
  const extension = path.extname(document.originalName || "").toLowerCase();
  if (document.mimeType === "application/pdf" || extension === ".pdf") {
    return renderPdf(buffer, identity);
  }
  if (extension === ".doc" || extension === ".docx" || document.mimeType.includes("word")) {
    return renderOfficeDocument(buffer, identity);
  }
  if (document.mimeType === "image/png" || document.mimeType === "image/jpeg") {
    return renderImage(buffer, identity);
  }
  throw new PreviewGenerationError("This document type does not support preview.", 415);
}

async function generatePreviewDirectory(buffer, document, identity, previewDirectory) {
  const documentDirectory = safeDocumentDirectory(document._id);
  await fs.promises.mkdir(documentDirectory, { recursive: true, mode: 0o700 });
  const temporaryDirectory = path.join(documentDirectory, `.tmp-${crypto.randomUUID()}`);
  if (path.dirname(temporaryDirectory) !== documentDirectory) {
    throw new PreviewGenerationError("Invalid temporary preview path.", 400);
  }

  await fs.promises.mkdir(temporaryDirectory, { mode: 0o700 });
  const encryptedPages = [];
  let cacheInstalled = false;
  try {
    let pages;
    try {
      pages = await renderDocument(buffer, document, identity);
    } catch (error) {
      if (error instanceof PreviewGenerationError) throw error;
      throw new PreviewGenerationError("This document could not be rendered for preview.");
    }
    for (let index = 0; index < pages.length; index += 1) {
      const prefix = `preview-${String(document._id).toLowerCase()}-${path.basename(previewDirectory)}-p${String(index + 1).padStart(4, "0")}-`;
      encryptedPages.push(await encryptAndSaveFile(pages[index], { storedNamePrefix: prefix }));
    }
    await fs.promises.writeFile(
      path.join(temporaryDirectory, "manifest.json"),
      JSON.stringify({ pages: encryptedPages }),
      { mode: 0o600, flag: "wx" }
    );

    try {
      await fs.promises.rename(temporaryDirectory, previewDirectory);
      cacheInstalled = true;
    } catch (error) {
      if (!["EEXIST", "ENOTEMPTY"].includes(error.code)) throw error;
    }
  } catch (error) {
    throw error;
  } finally {
    if (!cacheInstalled) {
      await Promise.all(encryptedPages.map((page) => deleteStoredFile(page.storedName).catch(() => {})));
      await fs.promises.rm(temporaryDirectory, { recursive: true, force: true });
    }
  }
}

async function cleanupPreviewDirectory(previewDirectory) {
  const documentId = path.basename(path.dirname(previewDirectory));
  const cacheKey = path.basename(previewDirectory);
  if (!/^[a-f\d]{24}$/.test(documentId) || !/^[a-f\d]{64}$/.test(cacheKey)) return;
  let manifest;
  try {
    manifest = JSON.parse(await fs.promises.readFile(path.join(previewDirectory, "manifest.json"), "utf8"));
  } catch {
    return;
  }
  if (!Array.isArray(manifest.pages)) return;
  await Promise.all(
    manifest.pages
      .filter((page, index) => {
        const expectedPrefix = `preview-${documentId}-${cacheKey}-p${String(index + 1).padStart(4, "0")}-`;
        return page && typeof page.storedName === "string" &&
          page.storedName.startsWith(expectedPrefix) &&
          /^[a-f\d-]{36}\.enc$/.test(page.storedName.slice(expectedPrefix.length));
      })
      .map((page) => deleteStoredFile(page.storedName))
  );
}

function getManifestPageCount(manifest) {
  if (!Array.isArray(manifest.pages) || manifest.pages.length < 1 || manifest.pages.length > MAX_PREVIEW_PAGES) {
    throw new Error("Invalid preview manifest.");
  }
  return manifest.pages.length;
}

async function getDocumentPreviewPage({
  buffer,
  loadBuffer,
  document,
  viewerKey,
  identity,
  pageNumber = 1,
}) {
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > MAX_PREVIEW_PAGES) {
    throw new PreviewGenerationError("Invalid preview page number.", 400);
  }

  const documentId = String(document._id);
  safeDocumentDirectory(documentId);
  const cacheKey = crypto
    .createHash("sha256")
    .update(`${RENDER_VERSION}|${viewerKey}|${document.updatedAt?.toISOString?.() || ""}|${document.fileSize}|${document.originalName}`)
    .digest("hex");
  const previewDirectory = safePreviewDirectory(documentId, cacheKey);

  let generation = inFlight.get(previewDirectory);
  if (!generation) {
    generation = (async () => {
      try {
        const manifestPath = path.join(previewDirectory, "manifest.json");
        const manifest = JSON.parse(await fs.promises.readFile(manifestPath, "utf8"));
        return getManifestPageCount(manifest);
      } catch {
        await cleanupPreviewDirectory(previewDirectory).catch(() => {});
        await fs.promises.rm(previewDirectory, { recursive: true, force: true });
        const sourceBuffer = loadBuffer ? await loadBuffer() : buffer;
        await generatePreviewDirectory(sourceBuffer, document, identity, previewDirectory);
        const manifest = JSON.parse(
          await fs.promises.readFile(path.join(previewDirectory, "manifest.json"), "utf8")
        );
        return getManifestPageCount(manifest);
      }
    })();
    inFlight.set(previewDirectory, generation);
  }

  let pageCount;
  try {
    pageCount = await generation;
  } finally {
    if (inFlight.get(previewDirectory) === generation) inFlight.delete(previewDirectory);
  }

  if (pageNumber > pageCount) {
    throw new PreviewGenerationError("Preview page does not exist.", 404);
  }
  const manifest = JSON.parse(
    await fs.promises.readFile(path.join(previewDirectory, "manifest.json"), "utf8")
  );
  const pageMetadata = manifest.pages[pageNumber - 1];
  const pageBuffer = await readAndDecryptFile(pageMetadata);
  return { buffer: pageBuffer, pageCount, pageNumber };
}

async function deleteDocumentPreviews(documentId) {
  const safeId = String(documentId || "").toLowerCase();
  const directory = safeDocumentDirectory(safeId);
  let entries = [];
  try {
    entries = await fs.promises.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^[a-f\d]{64}$/.test(entry.name)) continue;
    await cleanupPreviewDirectory(path.join(directory, entry.name));
  }
  let storedFiles = [];
  try {
    storedFiles = await fs.promises.readdir(STORAGE_DIR);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const previewFilePattern = new RegExp(
    `^preview-${safeId}-[a-f\\d]{64}-p\\d{4}-[a-f\\d-]{36}\\.enc$`
  );
  for (const storedName of storedFiles) {
    if (previewFilePattern.test(storedName)) {
      await deleteStoredFile(storedName);
    }
  }
  await fs.promises.rm(directory, { recursive: true, force: true });
}

module.exports = {
  PREVIEW_ROOT,
  PreviewGenerationError,
  getDocumentPreviewPage,
  applyDynamicWatermark,
  buildWatermarkSvg,
  deleteDocumentPreviews,
};
