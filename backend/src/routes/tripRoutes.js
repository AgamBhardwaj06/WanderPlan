const express = require('express');
const { body, param } = require('express-validator');
const {
  getTrips,
  createTrip,
  getTripById,
  updateTrip,
  deleteTrip,
  toggleShare,
  addActivity,
  reorderActivities,
  inviteCollaborator,
  addPackingItem,
  getPackingItems,
  updatePackingItem,
  togglePackingItem,
  deletePackingItem,
  getTripBudget,
  downloadItineraryPdf,
  uploadTripCover
} = require('../controllers/tripController');
const { uploadCoverMiddleware } = require('../utils/uploadCoverImage');
const { protect } = require('../middleware/auth');
const { checkTripAccess } = require('../middleware/checkTripAccess');
const { validateRequest } = require('../middleware/validate');

const router = express.Router();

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

const validateTripId = [
  param('id', 'Invalid trip ID').isMongoId(),
  validateRequest
];

const validatePackingItemId = [
  param('itemId', 'Invalid packing item ID').isMongoId(),
  validateRequest
];

const isValidCoverUrl = (val) => {
  if (/^\/api\/uploads\/covers\/[a-zA-Z0-9_-]+\.(jpg|png|webp|gif)$/.test(val)) {
    return true;
  }
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

// Private trip routes
router.use(protect);

router.post('/cover', uploadCoverMiddleware, uploadTripCover);

router
  .route('/')
  .get(getTrips)
  .post(
    [
      body('title', 'Trip title is required').trim().notEmpty(),
      body('destination', 'Destination is required').trim().notEmpty(),
      body('startDate', 'Valid start date is required').isISO8601(),
      body('endDate', 'Valid end date is required').isISO8601(),
      body('currency').optional().trim().isLength({ min: 1, max: 5 }).withMessage('Currency must be 1 to 5 characters'),
      body('budget').optional().isFloat({ min: 0 }).withMessage('Budget must be a non-negative number'),
      body('coverUrl')
        .optional()
        .trim()
        .custom(isValidCoverUrl)
        .withMessage('Cover URL must be a valid URL'),
      validateRequest
    ],
    createTrip
  );

router
  .route('/:id')
  .get(validateTripId, checkTripAccess('viewer'), getTripById)
  .put(
    validateTripId,
    checkTripAccess('editor'),
    [
      body('title').optional().trim().notEmpty().withMessage('Trip title cannot be empty').isLength({ max: 120 }).withMessage('Title cannot exceed 120 characters'),
      body('destination').optional().trim().notEmpty().withMessage('Destination cannot be empty'),
      body('startDate').optional().isISO8601().withMessage('Valid start date is required'),
      body('endDate').optional().isISO8601().withMessage('Valid end date is required'),
      body('currency').optional().trim().isLength({ min: 1, max: 5 }).withMessage('Currency must be 1 to 5 characters'),
      body('budget').optional().isFloat({ min: 0 }).withMessage('Budget must be a non-negative number'),
      body('coverUrl').optional().trim().custom(isValidCoverUrl).withMessage('Cover URL must be a valid URL'),
      validateRequest
    ],
    updateTrip
  )
  .delete(validateTripId, checkTripAccess('owner'), deleteTrip);

router.patch(
  '/:id/share',
  validateTripId,
  checkTripAccess('owner'),
  [
    body('isPublic').optional().isBoolean().withMessage('isPublic must be a boolean'),
    body('regenerateToken').optional().isBoolean().withMessage('regenerateToken must be a boolean'),
    validateRequest
  ],
  toggleShare
);

// Activity routes
router.post(
  '/:id/activities',
  validateTripId,
  checkTripAccess('editor'),
  [
    body('title', 'Activity title is required').trim().notEmpty(),
    body('dayNumber').optional().isInt({ min: 1 }).withMessage('dayNumber must be a positive integer'),
    body('category').optional().isIn(ACTIVITY_CATEGORIES).withMessage('Invalid activity category'),
    body('time').optional().isString().trim(),
    body('cost').optional().isFloat({ min: 0 }).withMessage('Cost must be a non-negative number'),
    body('notes').optional().isString(),
    body('location').optional().isObject().withMessage('Location must be an object'),
    body('location.lat').optional({ values: 'null' }).isFloat({ min: -90, max: 90 }).withMessage('Latitude must be between -90 and 90'),
    body('location.lng').optional({ values: 'null' }).isFloat({ min: -180, max: 180 }).withMessage('Longitude must be between -180 and 180'),
    validateRequest
  ],
  addActivity
);

router.patch(
  '/:id/activities/reorder',
  validateTripId,
  checkTripAccess('editor'),
  [
    body('activityId', 'Valid activityId is required').isMongoId(),
    body('targetDay').optional().isInt({ min: 1 }).withMessage('targetDay must be a positive integer'),
    body('newPosition').optional().isInt({ min: 0 }).withMessage('newPosition must be a non-negative integer'),
    validateRequest
  ],
  reorderActivities
);

// Invite route
router.post(
  '/:id/invites',
  validateTripId,
  checkTripAccess('owner'),
  [
    body('email', 'Please provide a valid email').isEmail().normalizeEmail(),
    body('role').optional().isIn(['editor', 'viewer']).withMessage('Role must be editor or viewer'),
    validateRequest
  ],
  inviteCollaborator
);

// Packing routes
router
  .route('/:id/packing')
  .get(validateTripId, checkTripAccess('viewer'), getPackingItems)
  .post(
    validateTripId,
    checkTripAccess('editor'),
    [
      body('label', 'Packing item label is required')
        .trim()
        .notEmpty()
        .isLength({ max: 120 })
        .withMessage('Packing item label cannot exceed 120 characters'),
      validateRequest
    ],
    addPackingItem
  );

router
  .route('/:id/packing/:itemId')
  .put(
    validateTripId,
    validatePackingItemId,
    checkTripAccess('editor'),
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
  )
  .patch(validateTripId, validatePackingItemId, checkTripAccess('editor'), togglePackingItem)
  .delete(validateTripId, validatePackingItemId, checkTripAccess('editor'), deletePackingItem);

// Budget & PDF routes
router.get('/:id/budget', validateTripId, checkTripAccess('viewer'), getTripBudget);
router.get('/:id/itinerary.pdf', validateTripId, checkTripAccess('viewer'), downloadItineraryPdf);

module.exports = router;
