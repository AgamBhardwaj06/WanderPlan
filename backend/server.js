require('dotenv').config();

if (!process.env.JWT_SECRET) {
  console.error('[Startup Error] JWT_SECRET environment variable is required');
  process.exit(1);
}

const express = require('express');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const { body, param } = require('express-validator');
const connectDB = require('./src/config/db');
const errorHandler = require('./src/middleware/errorHandler');

// Models for direct item RBAC
const Activity = require('./src/models/Activity');
const PackingItem = require('./src/models/PackingItem');

// Route files
const authRoutes = require('./src/routes/authRoutes');
const tripRoutes = require('./src/routes/tripRoutes');
const { 
  getPublicTrip, 
  updateActivity, 
  deleteActivity, 
  updatePackingItem,
  togglePackingItem, 
  deletePackingItem,
  acceptInvite
} = require('./src/controllers/tripController');
const { protect } = require('./src/middleware/auth');
const { checkResourceTripAccess } = require('./src/middleware/checkTripAccess');
const { validateRequest } = require('./src/middleware/validate');

// Initialize DB connection
connectDB();

const app = express();

// Trust first reverse-proxy hop (Render / Railway) so rate limiting uses real client IP
app.set('trust proxy', 1);

// Security middleware
app.use(helmet());

// Enable CORS
const isProd = process.env.NODE_ENV === 'production';
const clientUrl = process.env.CLIENT_URL || (!isProd ? 'http://localhost:5173' : '');
if (isProd && !process.env.CLIENT_URL) {
  console.warn('[Startup Warning] CLIENT_URL is not set in production');
}
const allowedOrigins = isProd
  ? (clientUrl ? [clientUrl] : [])
  : [clientUrl, 'http://127.0.0.1:5173', 'http://localhost:3000'].filter(Boolean);

app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin) || !isProd) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
  })
);

// Body parser
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Logging
if (process.env.NODE_ENV !== 'production') {
  app.use(morgan('dev'));
}

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again after 15 minutes'
  }
});
app.use('/api', limiter);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'Trip Planner API'
  });
});

// Mount Routes
app.use(
  '/api/uploads',
  express.static(path.resolve(__dirname, 'uploads'), {
    setHeaders: (res) => {
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    }
  })
);
app.use('/api/auth', authRoutes);
app.use('/api/trips', tripRoutes);
app.get('/api/public/trips/:shareToken', getPublicTrip);

const validateItemId = [
  param('id', 'Invalid resource ID').isMongoId(),
  validateRequest
];

const ACTIVITY_CATEGORIES = [
  'sightseeing',
  'food',
  'transport',
  'hotel',
  'flight',
  'activity',
  'shopping',
  'other'
];

// Direct Activity & Packing Routes
app.put(
  '/api/activities/:id',
  protect,
  validateItemId,
  checkResourceTripAccess(Activity, 'Activity', 'editor'),
  [
    body('title').optional().trim().notEmpty().withMessage('Activity title cannot be empty'),
    body('dayNumber').optional().isInt({ min: 1 }).withMessage('dayNumber must be a positive integer'),
    body('order').optional().isInt({ min: 0 }).withMessage('order must be a non-negative integer'),
    body('category').optional().isIn(ACTIVITY_CATEGORIES).withMessage('Invalid activity category'),
    body('time').optional().isString().trim(),
    body('cost').optional().isFloat({ min: 0 }).withMessage('Cost must be a non-negative number'),
    body('notes').optional().isString(),
    body('location').optional().isObject().withMessage('Location must be an object'),
    body('location.lat').optional({ values: 'null' }).isFloat({ min: -90, max: 90 }).withMessage('Latitude must be between -90 and 90'),
    body('location.lng').optional({ values: 'null' }).isFloat({ min: -180, max: 180 }).withMessage('Longitude must be between -180 and 180'),
    validateRequest
  ],
  updateActivity
);
app.delete(
  '/api/activities/:id',
  protect,
  validateItemId,
  checkResourceTripAccess(Activity, 'Activity', 'editor'),
  deleteActivity
);
app.put(
  '/api/packing/:id',
  protect,
  validateItemId,
  checkResourceTripAccess(PackingItem, 'Packing item', 'editor'),
  [
    body('label')
      .optional()
      .trim()
      .notEmpty()
      .withMessage('Packing item label cannot be empty')
      .isLength({ max: 120 })
      .withMessage('Packing item label cannot exceed 120 characters'),
    body('isPacked').optional().isBoolean().withMessage('isPacked must be a boolean'),
    validateRequest
  ],
  updatePackingItem
);
app.patch(
  '/api/packing/:id',
  protect,
  validateItemId,
  checkResourceTripAccess(PackingItem, 'Packing item', 'editor'),
  togglePackingItem
);
app.delete(
  '/api/packing/:id',
  protect,
  validateItemId,
  checkResourceTripAccess(PackingItem, 'Packing item', 'editor'),
  deletePackingItem
);

// Invite Acceptance Route
app.post(
  '/api/invites/:token/accept',
  protect,
  [param('token', 'Invite token is required').trim().notEmpty(), validateRequest],
  acceptInvite
);

// 404 Handler
app.use((req, res, next) => {
  res.status(404).json({
    success: false,
    message: `Resource not found on ${req.originalUrl}`
  });
});

// Centralized Error Handler
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
  console.log(`[Server] Trip Planner backend running on port ${PORT} in ${process.env.NODE_ENV || 'development'} mode`);
});

process.on('unhandledRejection', (err) => {
  console.error(`Unhandled Rejection Error: ${err.message}`);
});

module.exports = app;
