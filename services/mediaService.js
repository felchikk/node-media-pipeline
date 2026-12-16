const sharp = require('sharp');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const uploadsDir = path.join(__dirname, '..', 'uploads');

function escapeXml(str) {
  return String(str).replace(/[&<>'"]/g, function (ch) {
    if (ch === '&') return '&amp;';
    if (ch === '<') return '&lt;';
    if (ch === '>') return '&gt;';
    if (ch === "'") return '&apos;';
    return '&quot;';
  });
}

function makeWatermarkSvg(text, width, height) {
  const safeText = escapeXml(text);
  const svgWidth = Math.min(width, 400);
  const svgHeight = Math.min(height, 48);

  const svg =
    '<svg width="' + svgWidth + '" height="' + svgHeight + '" xmlns="http://www.w3.org/2000/svg">' +
    '<rect x="0" y="0" width="' + svgWidth + '" height="' + svgHeight + '" rx="6" fill="rgba(0,0,0,0.45)" />' +
    '<text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" ' +
    'font-family="Arial, sans-serif" font-size="18" fill="rgba(255,255,255,0.9)">' +
    safeText +
    '</text></svg>';

  return Buffer.from(svg);
}

async function processImage(buffer, options) {
  options = options || {};

  let watermarkText = (options.watermarkText || '').trim().slice(0, 30);
  let quality = Number(options.quality);
  if (!quality || quality < 30 || quality > 95) {
    quality = 80;
  }

  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const meta = await sharp(buffer).rotate().metadata();
  if (!meta.width || !meta.height) {
    throw new Error('bad image');
  }

  const id = crypto.randomUUID();
  const thumbName = id + '-thumb.webp';
  const fullName = id + '-full.webp';
  const thumbPath = path.join(uploadsDir, thumbName);
  const fullPath = path.join(uploadsDir, fullName);

  await sharp(buffer)
    .rotate()
    .resize(300, 300, { fit: 'cover' })
    .webp({ quality: 75 })
    .toFile(thumbPath);

  const resized = sharp(buffer)
    .rotate()
    .resize({ width: 1200, withoutEnlargement: true });

  const mainMeta = await sharp(buffer)
    .rotate()
    .resize({ width: 1200, withoutEnlargement: true })
    .metadata();

  const outWidth = mainMeta.width;
  const outHeight = mainMeta.height;

  if (watermarkText) {
    const svgBuf = makeWatermarkSvg(watermarkText, outWidth, outHeight);
    await resized
      .composite([{ input: svgBuf, gravity: 'southeast' }])
      .webp({ quality: quality })
      .toFile(fullPath);
  } else {
    await resized.webp({ quality: quality }).toFile(fullPath);
  }

  const fullStat = fs.statSync(fullPath);
  const compressionPercent = Math.round(
    ((buffer.length - fullStat.size) / buffer.length) * 100
  );

  return {
    id: id,
    format: options.format || 'unknown',
    originalSize: buffer.length,
    size: fullStat.size,
    compressionPercent: compressionPercent,
    width: outWidth,
    height: outHeight,
    thumbUrl: '/uploads/' + thumbName,
    fullUrl: '/uploads/' + fullName,
    watermark: watermarkText,
    quality: quality,
    createdAt: new Date().toISOString()
  };
}

module.exports = { processImage };