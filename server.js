const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');

const { detectImageFormat } = require('./utils/magicBytes');
const { processImage } = require('./services/mediaService');

const app = express();
const uploadsDir = path.join(__dirname, 'uploads');
const manifestPath = path.join(uploadsDir, 'manifest.json');

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
if (!fs.existsSync(manifestPath)) {
  fs.writeFileSync(manifestPath, '[]');
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1
  }
});

app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(uploadsDir));

function readManifest() {
  try {
    return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (e) {
    return [];
  }
}

function writeManifest(list) {
  fs.writeFileSync(manifestPath, JSON.stringify(list, null, 2));
}

app.post('/api/images', upload.single('image'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Файл не передан' });
  }

  const format = detectImageFormat(req.file.buffer);
  if (!format) {
    return res.status(400).json({ error: 'Файл не является допустимым изображением' });
  }

  try {
    const result = await processImage(req.file.buffer, {
      format: format,
      watermarkText: req.body.watermark,
      quality: req.body.quality
    });

    const list = readManifest();
    list.unshift(result);
    writeManifest(list);

    res.status(201).json(result);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: 'Не удалось обработать изображение' });
  }
});

app.get('/api/images', (req, res) => {
  res.json(readManifest());
});

app.delete('/api/images/:id', (req, res) => {
  const id = req.params.id;
  const list = readManifest();
  const index = list.findIndex(function (item) {
    return item.id === id;
  });

  if (index === -1) {
    return res.status(404).json({ error: 'not found' });
  }

  const item = list[index];
  const thumbFile = path.join(uploadsDir, path.basename(item.thumbUrl));
  const fullFile = path.join(uploadsDir, path.basename(item.fullUrl));

  if (fs.existsSync(thumbFile)) fs.unlinkSync(thumbFile);
  if (fs.existsSync(fullFile)) fs.unlinkSync(fullFile);

  list.splice(index, 1);
  writeManifest(list);

  res.json({ ok: true });
});

app.use(function (err, req, res, next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Файл превышает лимит 5 МБ' });
    }
    return res.status(400).json({ error: 'Ошибка загрузки: ' + err.code });
  }
  console.error(err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

app.listen(3000, function () {
  console.log('http://localhost:3000');
});