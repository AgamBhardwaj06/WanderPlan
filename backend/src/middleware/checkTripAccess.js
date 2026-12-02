const Trip = require('../models/Trip');

const ROLE_RANK = { viewer: 1, editor: 2, owner: 3 };

/**
 * Resolves the caller's effective role ('owner' | 'editor' | 'viewer' | null) on a trip.
 */
const getEffectiveRole = (trip, userId) => {
  const currentUserId = userId.toString();
  const ownerId = trip.ownerId?._id ? trip.ownerId._id.toString() : trip.ownerId.toString();
  if (ownerId === currentUserId) {
    return 'owner';
  }

  const collab = trip.collaborators.find((c) => {
    if (!c.userId) return false;
    const cid = c.userId._id ? c.userId._id.toString() : c.userId.toString();
    return cid === currentUserId;
  });

  return collab ? collab.role : null;
};

/**
 * Verifies the caller meets minRole on trip, returning an error payload or null if authorized.
 */
const authorizeTripRole = (trip, userId, minRole) => {
  const effectiveRole = getEffectiveRole(trip, userId);

  if (!effectiveRole) {
    return {
      status: 403,
      body: {
        success: false,
        message: 'Access denied: You are not authorized to view or edit this trip'
      }
    };
  }

  if (ROLE_RANK[effectiveRole] < ROLE_RANK[minRole]) {
    return {
      status: 403,
      body: {
        success: false,
        message: `Forbidden: This action requires at least '${minRole}' role, your role is '${effectiveRole}'`
      }
    };
  }

  return { role: effectiveRole };
};

/**
 * Middleware factory to authorize access to trips and enforce collaboration roles
 * @param {'viewer' | 'editor' | 'owner'} minRole - Minimum role required
 */
const checkTripAccess = (minRole = 'viewer') => {
  return async (req, res, next) => {
    try {
      const tripId = req.params.id || req.params.tripId;
      if (!tripId) {
        return res.status(400).json({ success: false, message: 'Trip ID is required' });
      }

      const trip = await Trip.findById(tripId).populate('collaborators.userId', 'name email avatarUrl');
      if (!trip) {
        return res.status(404).json({ success: false, message: 'Trip not found' });
      }

      const authResult = authorizeTripRole(trip, req.user._id, minRole);
      if (authResult.status) {
        return res.status(authResult.status).json(authResult.body);
      }

      req.trip = trip;
      req.userRole = authResult.role;
      next();
    } catch (error) {
      next(error);
    }
  };
};

/**
 * Middleware factory for direct child resources (Activity, PackingItem) that
 * resolves the item's parent trip and verifies the caller's role on that trip.
 */
const checkResourceTripAccess = (Model, resourceName = 'Resource', minRole = 'editor') => {
  return async (req, res, next) => {
    try {
      const resource = await Model.findById(req.params.id);
      if (!resource) {
        return res.status(404).json({ success: false, message: `${resourceName} not found` });
      }

      const trip = await Trip.findById(resource.tripId);
      if (!trip) {
        return res.status(404).json({ success: false, message: 'Parent trip not found' });
      }

      const authResult = authorizeTripRole(trip, req.user._id, minRole);
      if (authResult.status) {
        return res.status(authResult.status).json(authResult.body);
      }

      req.resource = resource;
      req.trip = trip;
      req.userRole = authResult.role;
      next();
    } catch (error) {
      next(error);
    }
  };
};

module.exports = { checkTripAccess, checkResourceTripAccess };
