const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const mongoose = require("mongoose");
const path = require("node:path");
const sharp = require("sharp");
const zlib = require("node:zlib");
const { createCanvas } = require("@napi-rs/canvas");
process.env.FILE_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const {
  getDocumentPreviewPage,
  applyDynamicWatermark,
  buildWatermarkSvg,
  deleteDocumentPreviews,
  PREVIEW_ROOT,
} = require("../services/previewService");
const { STORAGE_DIR } = require("../services/encryptionService");

function makePdfFixture() {
  const contentStream = "BT /F1 18 Tf 30 100 Td (Original PDF fixture text) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(contentStream)} >>\nstream\n${contentStream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf);
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(entries) {
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;

  for (const [fileName, text] of Object.entries(entries)) {
    const name = Buffer.from(fileName);
    const data = Buffer.from(text);
    const compressed = zlib.deflateRawSync(data);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, name);
    localOffset += local.length + name.length + compressed.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localParts, centralDirectory, end]);
}

test("PDF preview cache is encrypted and each returned page gets a dynamic watermark", async () => {
  const document = {
    _id: new mongoose.Types.ObjectId(),
    originalName: "fixture.pdf",
    mimeType: "application/pdf",
    fileSize: 256,
    updatedAt: new Date(),
  };
  const source = makePdfFixture();
  let encryptedPagePath;

  try {
    const baseResult = await getDocumentPreviewPage({
      buffer: source,
      document,
      viewerKey: "test-viewer",
      identity: "viewer@example.test",
      pageNumber: 1,
    });
    const timestamp = "2026-12-06T12:34:56.000Z";
    const result = await applyDynamicWatermark(baseResult.buffer, "viewer@example.test", timestamp);
    const metadata = await sharp(result).metadata();

    assert.equal(baseResult.pageCount, 1);
    assert.equal(baseResult.pageNumber, 1);
    assert.equal(metadata.format, "png");
    assert.ok(result.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));
    assert.notDeepEqual(result, baseResult.buffer);
    assert.match(buildWatermarkSvg(metadata.width, metadata.height, "viewer@example.test", timestamp).toString(), /CONFIDENTIAL – TRUSTVAULT/);
    assert.match(buildWatermarkSvg(metadata.width, metadata.height, "viewer@example.test", timestamp).toString(), /viewer@example\.test/);
    assert.match(buildWatermarkSvg(metadata.width, metadata.height, "viewer@example.test", timestamp).toString(), /2026-12-06T12:34:56\.000Z/);
    const documentPreviewDirectory = path.join(PREVIEW_ROOT, String(document._id));
    const [cacheKey] = await fs.readdir(documentPreviewDirectory);
    const manifest = JSON.parse(await fs.readFile(
      path.join(documentPreviewDirectory, cacheKey, "manifest.json"),
      "utf8"
    ));
    encryptedPagePath = path.join(STORAGE_DIR, manifest.pages[0].storedName);
    const encryptedPage = await fs.readFile(encryptedPagePath);
    assert.notDeepEqual(
      encryptedPage.subarray(0, 8),
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    );
    await assert.rejects(
      getDocumentPreviewPage({ buffer: source, document, viewerKey: "test-viewer", identity: "viewer@example.test", pageNumber: 2 }),
      { statusCode: 404 }
    );
  } finally {
    await deleteDocumentPreviews(document._id);
    if (encryptedPagePath) await assert.rejects(fs.access(encryptedPagePath));
  }
});

test("DOCX previews contain rendered text rather than the source archive", async () => {
  const document = {
    _id: new mongoose.Types.ObjectId(),
    originalName: "fixture.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    fileSize: 512,
    updatedAt: new Date(),
  };
  const source = makeZip({
    "[Content_Types].xml": "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/></Types>",
    "word/document.xml": "<w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body><w:p><w:r><w:t>Office preview fixture content</w:t></w:r></w:p></w:body></w:document>",
  });

  try {
    const result = await getDocumentPreviewPage({
      buffer: source,
      document,
      viewerKey: "test-office-viewer",
      identity: "office-viewer@example.test",
      pageNumber: 1,
    });
    const metadata = await sharp(result.buffer).metadata();

    assert.equal(result.pageCount, 1);
    assert.equal(metadata.format, "png");
    assert.notDeepEqual(result.buffer, source);
  } finally {
    await deleteDocumentPreviews(document._id);
  }
});

test("image previews are transcoded and dynamically watermarked before serving", async () => {
  const document = {
    _id: new mongoose.Types.ObjectId(),
    originalName: "fixture.png",
    mimeType: "image/png",
    fileSize: 128,
    updatedAt: new Date(),
  };
  const canvas = createCanvas(400, 300);
  canvas.getContext("2d").fillStyle = "#ffffff";
  canvas.getContext("2d").fillRect(0, 0, 400, 300);
  const source = canvas.toBuffer("image/png");

  try {
    const baseResult = await getDocumentPreviewPage({
      buffer: source,
      document,
      viewerKey: "test-image-viewer",
      identity: "image-viewer@example.test",
      pageNumber: 1,
    });
    const result = await applyDynamicWatermark(baseResult.buffer, "image-viewer@example.test");
    assert.equal((await sharp(result).metadata()).format, "png");
    assert.notDeepEqual(result, baseResult.buffer);
  } finally {
    await deleteDocumentPreviews(document._id);
  }
});
