const crypto = require('crypto');
const { validationResult } = require('express-validator');
const Trip = require('../models/Trip');
const Activity = require('../models/Activity');
const PackingItem = require('../models/PackingItem');
const Invite = require('../models/Invite');
const User = require('../models/User');
const { nanoid } = require('nanoid');
const { sendInviteEmail } = require('../utils/sendInviteEmail');
const { streamItineraryPdf } = require('../utils/generateItineraryPdf');
const { saveCoverImage } = require('../utils/uploadCoverImage');

// @desc    Get all trips owned or shared with the user
// @route   GET /api/trips
// @access  Private
const getTrips = async (req, res, next) => {
  try {
    const userId = req.user._id;

    const trips = await Trip.find({
      $or: [{ ownerId: userId }, { 'collaborators.userId': userId }]
    })
      .populate('ownerId', 'name email avatarUrl')
      .populate('collaborators.userId', 'name email avatarUrl')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      count: trips.length,
      data: trips
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a new trip
// @route   POST /api/trips
// @access  Private
const createTrip = async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: errors.array()[0].msg,
        errors: errors.array()
      });
    }

    const { title, destination, startDate, endDate, currency, budget, coverUrl } = req.body;

    if (new Date(startDate) > new Date(endDate)) {
      return res.status(400).json({
        success: false,
        message: 'End date must be on or after start date'
      });
    }

    const trip = await Trip.create({
      ownerId: req.user._id,
      title,
      destination,
      startDate,
      endDate,
      currency: currency || 'USD',
      budget: budget || 0,
      coverUrl: coverUrl || undefined,
      collaborators: []
    });

    const populated = await Trip.findById(trip._id).populate('ownerId', 'name email avatarUrl');

    res.status(201).json({
      success: true,
      data: populated
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get trip by ID with activities & packing items
// @route   GET /api/trips/:id
// @access  Private (Owner, Editor, or Viewer)
const getTripById = async (req, res, next) => {
  try {
    const trip = req.trip;
    await trip.populate('ownerId', 'name email avatarUrl');

    // Fetch activities and packing items
    const activities = await Activity.find({ tripId: trip._id }).sort({ dayNumber: 1, order: 1 });
    const packingItems = await PackingItem.find({ tripId: trip._id }).sort({ createdAt: 1 });

    res.json({
      success: true,
      data: trip,
      activities,
      packingItems,
      userRole: req.userRole
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update trip
// @route   PUT /api/trips/:id
// @access  Private (Owner or Editor)
const updateTrip = async (req, res, next) => {
  try {
    const trip = req.trip;
    const { title, destination, startDate, endDate, currency, budget, coverUrl } = req.body;

    const effectiveStartDate = startDate !== undefined ? new Date(startDate) : trip.startDate;
    const effectiveEndDate = endDate !== undefined ? new Date(endDate) : trip.endDate;
    if (effectiveStartDate > effectiveEndDate) {
      return res.status(400).json({
        success: false,
        message: 'End date must be on or after start date'
      });
    }

    if (title !== undefined) trip.title = title;
    if (destination !== undefined) trip.destination = destination;
    if (startDate !== undefined) trip.startDate = startDate;
    if (endDate !== undefined) trip.endDate = endDate;
    if (currency !== undefined) trip.currency = currency;
    if (budget !== undefined) trip.budget = budget;
    if (coverUrl !== undefined) trip.coverUrl = coverUrl;

    await trip.save();

    const updated = await Trip.findById(trip._id)
      .populate('ownerId', 'name email avatarUrl')
      .populate('collaborators.userId', 'name email avatarUrl');

    res.json({
      success: true,
      data: updated
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete trip
// @route   DELETE /api/trips/:id
// @access  Private (Owner only)
const deleteTrip = async (req, res, next) => {
  try {
    const deleted = await Trip.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Trip not found' });
    }

    await Activity.deleteMany({ tripId: req.params.id });
    await PackingItem.deleteMany({ tripId: req.params.id });
    await Invite.deleteMany({ tripId: req.params.id });

    res.json({
      success: true,
      message: 'Trip deleted successfully'
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Add activity to trip
// @route   POST /api/trips/:id/activities
// @access  Private (Owner or Editor)
const addActivity = async (req, res, next) => {
  try {
    const { dayNumber, title, category, time, location, cost, notes } = req.body;
    const targetDay = Number(dayNumber) || 1;

    const count = await Activity.countDocuments({ tripId: req.params.id, dayNumber: targetDay });

    const activity = await Activity.create({
      tripId: req.params.id,
      dayNumber: targetDay,
      order: count,
      title,
      category: category || 'sightseeing',
      time: time || '10:00',
      location: location || { name: '', lat: null, lng: null },
      cost: Number(cost) || 0,
      notes: notes || ''
    });

    res.status(201).json({
      success: true,
      data: activity
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update activity
// @route   PUT /api/activities/:id
// @access  Private (Owner or Editor)
const updateActivity = async (req, res, next) => {
  try {
    const { title, category, time, location, cost, notes, dayNumber, order } = req.body;
    const updates = {};

    if (title !== undefined) updates.title = title;
    if (category !== undefined) updates.category = category;
    if (time !== undefined) updates.time = time;
    if (cost !== undefined) updates.cost = cost;
    if (notes !== undefined) updates.notes = notes;
    if (dayNumber !== undefined) updates.dayNumber = dayNumber;
    if (order !== undefined) updates.order = order;
    if (location !== undefined && typeof location === 'object' && location !== null) {
      updates.location = {
        name: location.name !== undefined ? location.name : (req.resource.location?.name ?? ''),
        lat: location.lat !== undefined ? location.lat : (req.resource.location?.lat ?? null),
        lng: location.lng !== undefined ? location.lng : (req.resource.location?.lng ?? null)
      };
    }

    const activity = await Activity.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true
    });
    if (!activity) {
      return res.status(404).json({ success: false, message: 'Activity not found' });
    }
    res.json({ success: true, data: activity });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete activity
// @route   DELETE /api/activities/:id
// @access  Private (Owner or Editor)
const deleteActivity = async (req, res, next) => {
  try {
    const deleted = await Activity.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Activity not found' });
    }
    res.json({ success: true, message: 'Activity deleted' });
  } catch (error) {
    next(error);
  }
};

// @desc    Reorder / Move activities
// @route   PATCH /api/trips/:id/activities/reorder
// @access  Private (Owner or Editor)
const reorderActivities = async (req, res, next) => {
  try {
    const { activityId, targetDay, newPosition } = req.body;
    const activity = await Activity.findById(activityId);
    if (!activity || activity.tripId.toString() !== req.params.id) {
      return res.status(404).json({ success: false, message: 'Activity not found in this trip' });
    }

    const sourceDay = activity.dayNumber;
    const destDay = targetDay !== undefined ? Number(targetDay) : sourceDay;
    const maxDays = req.trip.totalDays || 1;

    if (destDay < 1 || destDay > maxDays) {
      return res.status(400).json({
        success: false,
        message: `targetDay must be between 1 and ${maxDays}`
      });
    }

    const affectedDays = sourceDay === destDay ? [sourceDay] : [sourceDay, destDay];
    const affectedActivities = await Activity.find({
      tripId: req.params.id,
      dayNumber: { $in: affectedDays }
    }).sort({ order: 1, createdAt: 1, _id: 1 });

    const bulkOps = [];

    if (sourceDay === destDay) {
      const currentIndex = affectedActivities.findIndex((a) => a._id.toString() === activityId);
      const withoutMoved = affectedActivities.filter((a) => a._id.toString() !== activityId);
      const insertIndex =
        newPosition !== undefined
          ? Math.max(0, Math.min(Number(newPosition), withoutMoved.length))
          : Math.max(0, currentIndex);

      withoutMoved.splice(insertIndex, 0, activity);

      withoutMoved.forEach((item, idx) => {
        if (item.order !== idx) {
          bulkOps.push({
            updateOne: {
              filter: { _id: item._id, tripId: req.params.id },
              update: { $set: { order: idx } }
            }
          });
        }
      });
    } else {
      const sourceList = affectedActivities.filter(
        (a) => a.dayNumber === sourceDay && a._id.toString() !== activityId
      );
      const destList = affectedActivities.filter(
        (a) => a.dayNumber === destDay && a._id.toString() !== activityId
      );
      const insertIndex =
        newPosition !== undefined
          ? Math.max(0, Math.min(Number(newPosition), destList.length))
          : destList.length;

      destList.splice(insertIndex, 0, activity);

      sourceList.forEach((item, idx) => {
        if (item.order !== idx) {
          bulkOps.push({
            updateOne: {
              filter: { _id: item._id, tripId: req.params.id },
              update: { $set: { order: idx } }
            }
          });
        }
      });

      destList.forEach((item, idx) => {
        if (item._id.toString() === activityId) {
          bulkOps.push({
            updateOne: {
              filter: { _id: item._id, tripId: req.params.id },
              update: { $set: { dayNumber: destDay, order: idx } }
            }
          });
        } else if (item.order !== idx) {
          bulkOps.push({
            updateOne: {
              filter: { _id: item._id, tripId: req.params.id },
              update: { $set: { order: idx } }
            }
          });
        }
      });
    }

    if (bulkOps.length > 0) {
      await Activity.bulkWrite(bulkOps, { ordered: true });
    }

    const allActivities = await Activity.find({ tripId: req.params.id }).sort({ dayNumber: 1, order: 1 });
    res.json({ success: true, data: allActivities });
  } catch (error) {
    next(error);
  }
};

// @desc    Invite collaborator
// @route   POST /api/trips/:id/invites
// @access  Private (Owner only)
const inviteCollaborator = async (req, res, next) => {
  try {
    const trip = req.trip;
    const normalizedEmail = req.body.email.toLowerCase();
    const role = req.body.role || 'viewer';

    if (normalizedEmail === req.user.email.toLowerCase()) {
      return res.status(400).json({
        success: false,
        message: 'You cannot invite the trip owner'
      });
    }

    const existingUser = await User.findOne({ email: normalizedEmail }).select('_id');
    if (existingUser) {
      const alreadyCollab = trip.collaborators.some((c) => {
        const cid = c.userId?._id ? c.userId._id.toString() : c.userId.toString();
        return cid === existingUser._id.toString();
      });
      if (alreadyCollab) {
        return res.status(409).json({
          success: false,
          message: 'This user is already a collaborator on this trip'
        });
      }
    }

    const existingPending = await Invite.findOne({
      tripId: trip._id,
      email: normalizedEmail,
      status: 'pending',
      expiresAt: { $gt: new Date() }
    });
    if (existingPending) {
      return res.status(409).json({
        success: false,
        message: 'A pending invite already exists for this email on this trip'
      });
    }

    const invite = await Invite.create({
      tripId: trip._id,
      email: normalizedEmail,
      role,
      token: crypto.randomBytes(32).toString('hex'),
      status: 'pending',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    });

    try {
      await sendInviteEmail({
        toEmail: normalizedEmail,
        inviterName: req.user.name,
        tripTitle: trip.title,
        role,
        token: invite.token
      });
    } catch (emailError) {
      await Invite.findByIdAndDelete(invite._id);
      return next(emailError);
    }

    res.status(201).json({
      success: true,
      message: `Invitation sent to ${normalizedEmail} as ${role}`,
      data: {
        _id: invite._id,
        tripId: invite.tripId,
        email: invite.email,
        role: invite.role,
        status: invite.status,
        expiresAt: invite.expiresAt
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Accept a trip invitation by token
// @route   POST /api/invites/:token/accept
// @access  Private (Logged-in user matching invited email)
const acceptInvite = async (req, res, next) => {
  try {
    const invite = await Invite.findOne({ token: req.params.token });
    if (!invite) {
      return res.status(404).json({
        success: false,
        message: 'Invite not found or has expired'
      });
    }

    if (invite.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: 'This invite has already been accepted'
      });
    }

    if (new Date(invite.expiresAt) <= new Date()) {
      return res.status(410).json({
        success: false,
        message: 'This invite has expired'
      });
    }

    if (req.user.email.toLowerCase() !== invite.email.toLowerCase()) {
      return res.status(403).json({
        success: false,
        message: `This invite was sent to ${invite.email}. Sign in with that account to accept.`
      });
    }

    const trip = await Trip.findById(invite.tripId);
    if (!trip) {
      return res.status(404).json({
        success: false,
        message: 'The trip for this invite no longer exists'
      });
    }

    if (trip.ownerId.toString() !== req.user._id.toString()) {
      const existingCollab = trip.collaborators.find(
        (c) => c.userId.toString() === req.user._id.toString()
      );
      if (!existingCollab) {
        trip.collaborators.push({
          userId: req.user._id,
          role: invite.role
        });
      } else {
        existingCollab.role = invite.role;
      }
      await trip.save();
    }

    invite.status = 'accepted';
    await invite.save();

    res.json({
      success: true,
      message: `Joined "${trip.title}" as ${invite.role}`,
      data: {
        tripId: trip._id,
        tripTitle: trip.title,
        role: invite.role
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Toggle share token
// @route   PATCH /api/trips/:id/share
// @access  Private (Owner only)
const toggleShare = async (req, res, next) => {
  try {
    const trip = req.trip;
    const { isPublic, regenerateToken } = req.body;

    if (typeof isPublic === 'boolean') {
      trip.isPublic = isPublic;
    }
    if (regenerateToken || !trip.shareToken) {
      trip.shareToken = nanoid(12);
    }

    await trip.save();

    const clientUrl =
      process.env.CLIENT_URL ||
      (process.env.NODE_ENV !== 'production' ? 'http://localhost:5173' : '');
    const baseUrl = clientUrl ? clientUrl.replace(/\/$/, '') : '';

    res.json({
      success: true,
      data: {
        isPublic: trip.isPublic,
        shareToken: trip.shareToken,
        shareUrl: `${baseUrl}/shared/${trip.shareToken}`
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get trip by public share token
// @route   GET /api/public/trips/:shareToken
// @access  Public
const getPublicTrip = async (req, res, next) => {
  try {
    const trip = await Trip.findOne({
      shareToken: req.params.shareToken,
      isPublic: true
    }).populate('ownerId', 'name avatarUrl');

    if (!trip) {
      return res.status(404).json({
        success: false,
        message: 'Public trip not found or link has been disabled'
      });
    }

    const activities = await Activity.find({ tripId: trip._id })
      .select('_id tripId dayNumber order title category time location cost notes')
      .sort({ dayNumber: 1, order: 1 });

    const safeTrip = {
      _id: trip._id,
      title: trip.title,
      destination: trip.destination,
      startDate: trip.startDate,
      endDate: trip.endDate,
      totalDays: trip.totalDays,
      currency: trip.currency,
      budget: trip.budget,
      coverUrl: trip.coverUrl,
      isPublic: trip.isPublic,
      ownerId: trip.ownerId
        ? { name: trip.ownerId.name, avatarUrl: trip.ownerId.avatarUrl }
        : null
    };

    res.json({
      success: true,
      data: {
        trip: safeTrip,
        activities
      }
    });
  } catch (error) {
    next(error);
  }
};

// Packing Item Handlers
const getPackingItems = async (req, res, next) => {
  try {
    const items = await PackingItem.find({ tripId: req.params.id }).sort({ createdAt: 1, _id: 1 });
    res.json({ success: true, count: items.length, data: items });
  } catch (error) {
    next(error);
  }
};

const addPackingItem = async (req, res, next) => {
  try {
    const item = await PackingItem.create({
      tripId: req.params.id,
      label: req.body.label,
      isPacked: false
    });
    res.status(201).json({ success: true, data: item });
  } catch (error) {
    next(error);
  }
};

const resolvePackingItem = async (req) => {
  if (req.params.itemId) {
    return PackingItem.findOne({ _id: req.params.itemId, tripId: req.params.id });
  }
  return req.resource;
};

const updatePackingItem = async (req, res, next) => {
  try {
    const item = await resolvePackingItem(req);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Packing item not found' });
    }

    const { label, isPacked } = req.body;
    if (label === undefined && isPacked === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Provide at least label or isPacked to update'
      });
    }

    if (label !== undefined) item.label = label;
    if (isPacked !== undefined) item.isPacked = Boolean(isPacked);
    await item.save();

    res.json({ success: true, data: item });
  } catch (error) {
    next(error);
  }
};

const togglePackingItem = async (req, res, next) => {
  try {
    const item = await resolvePackingItem(req);
    if (!item) return res.status(404).json({ success: false, message: 'Packing item not found' });
    item.isPacked = !item.isPacked;
    await item.save();
    res.json({ success: true, data: item });
  } catch (error) {
    next(error);
  }
};

const deletePackingItem = async (req, res, next) => {
  try {
    const item = await resolvePackingItem(req);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Packing item not found' });
    }
    const deleted = await PackingItem.findByIdAndDelete(item._id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Packing item not found' });
    }
    res.json({ success: true, message: 'Item deleted' });
  } catch (error) {
    next(error);
  }
};

/**
 * Computes a trip's planned spending breakdown via MongoDB aggregation.
 */
const computeTripBudget = async (trip) => {
  const allCategories = Activity.schema.path('category').enumValues || [
    'sightseeing',
    'food',
    'transport',
    'hotel',
    'flight',
    'activity',
    'shopping',
    'other'
  ];

  const [aggResult] = await Activity.aggregate([
    { $match: { tripId: trip._id } },
    {
      $group: {
        _id: { $ifNull: ['$category', 'other'] },
        total: { $sum: { $ifNull: ['$cost', 0] } },
        count: { $sum: 1 }
      }
    },
    {
      $group: {
        _id: null,
        totalPlanned: { $sum: '$total' },
        byCategory: {
          $push: {
            category: '$_id',
            total: '$total',
            count: '$count'
          }
        }
      }
    },
    {
      $project: {
        _id: 0,
        totalPlanned: 1,
        byCategory: 1
      }
    }
  ]);

  const total = aggResult?.totalPlanned || 0;
  const budget = Number(trip.budget) || 0;
  const remaining = budget - total;
  const overBudget = Math.max(0, total - budget);
  const percentUsed = budget > 0 ? Math.round((total / budget) * 100) : 0;

  const rawByCategory = (aggResult?.byCategory || []).map((row) => ({
    category: row.category,
    total: row.total,
    count: row.count,
    percentage: total > 0 ? Math.round((row.total / total) * 100) : 0
  }));

  const categoryMap = new Map(rawByCategory.map((r) => [r.category, r]));
  const categories = allCategories.map(
    (cat) =>
      categoryMap.get(cat) || {
        category: cat,
        total: 0,
        count: 0,
        percentage: 0
      }
  );

  const byCategory = rawByCategory
    .filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));

  return {
    tripId: trip._id,
    currency: trip.currency || 'USD',
    budget,
    total,
    remaining,
    overBudget,
    percentUsed,
    byCategory,
    categories
  };
};

// @desc    Get trip budget breakdown using MongoDB aggregation
// @route   GET /api/trips/:id/budget
// @access  Private (Owner, Editor, or Viewer)
const getTripBudget = async (req, res, next) => {
  try {
    const budgetData = await computeTripBudget(req.trip);
    res.json({
      success: true,
      data: budgetData
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Download trip itinerary as PDF
// @route   GET /api/trips/:id/itinerary.pdf
// @access  Private (Owner, Editor, or Viewer)
const downloadItineraryPdf = async (req, res, next) => {
  try {
    const trip = req.trip;
    const activities = await Activity.find({ tripId: trip._id }).sort({
      dayNumber: 1,
      order: 1
    });
    const budgetSummary = await computeTripBudget(trip);

    streamItineraryPdf(res, { trip, activities, budgetSummary });
  } catch (error) {
    next(error);
  }
};

// @desc    Upload cover image via multer + Cloudinary (or dev local fallback)
// @route   POST /api/trips/cover
// @access  Private
const uploadTripCover = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Cover image file is required' });
    }
    const result = await saveCoverImage(req.file);
    res.status(201).json({
      success: true,
      data: result
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    next(error);
  }
};

module.exports = {
  getTrips,
  createTrip,
  getTripById,
  updateTrip,
  deleteTrip,
  uploadTripCover,
  addActivity,
  updateActivity,
  deleteActivity,
  reorderActivities,
  inviteCollaborator,
  acceptInvite,
  toggleShare,
  getPublicTrip,
  getPackingItems,
  addPackingItem,
  updatePackingItem,
  togglePackingItem,
  deletePackingItem,
  getTripBudget,
  downloadItineraryPdf
};
