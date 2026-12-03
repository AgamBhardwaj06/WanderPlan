const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { nanoid } = require('nanoid');
const { v2: cloudinary } = require('cloudinary');

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif'
};

const LOCAL_COVERS_DIR = path.resolve(__dirname, '../../uploads/covers');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    if (!MIME_TO_EXT[file.mimetype]) {
      const err = new Error('Only JPEG, PNG, WebP, and GIF images are allowed');
      err.statusCode = 400;
      return cb(err);
    }
    cb(null, true);
  }
});

const uploadCoverMiddleware = (req, res, next) => {
  upload.single('cover')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: 'Cover image must be 5 MB or smaller'
      });
    }
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || 'Invalid image upload'
    });
  });
};

const saveCoverImage = async (file) => {
  if (!file) {
    const err = new Error('Cover image file is required');
    err.statusCode = 400;
    throw err;
  }

  if (process.env.CLOUDINARY_URL) {
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: 'wanderplan/covers', resource_type: 'image' },
        (error, uploaded) => {
          if (error) return reject(error);
          resolve(uploaded);
        }
      );
      stream.end(file.buffer);
    });

    return {
      coverUrl: result.secure_url,
      storage: 'cloudinary'
    };
  }

  if (process.env.NODE_ENV === 'production') {
    const err = new Error('CLOUDINARY_URL must be configured for cover uploads in production');
    err.statusCode = 503;
    throw err;
  }

  fs.mkdirSync(LOCAL_COVERS_DIR, { recursive: true });
  const ext = MIME_TO_EXT[file.mimetype] || 'jpg';
  const filename = `${nanoid(16)}.${ext}`;
  await fs.promises.writeFile(path.join(LOCAL_COVERS_DIR, filename), file.buffer);

  return {
    coverUrl: `/api/uploads/covers/${filename}`,
    storage: 'local',
    filename
  };
};

module.exports = {
  uploadCoverMiddleware,
  saveCoverImage,
  LOCAL_COVERS_DIR
};
