import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { fetchTripById, deleteTrip } from '../store/slices/tripSlice';
import api from '../api/axios';
import ItineraryDndBoard from '../components/trips/ItineraryDndBoard';
import BudgetTracker from '../components/trips/BudgetTracker';
import CreateTripModal from '../components/trips/CreateTripModal';
import TripMap, { hasValidCoordinates } from '../components/trips/TripMap';
import { searchNominatim } from '../utils/geocoding';
import { 
  ArrowLeft, 
  Calendar, 
  MapPin, 
  DollarSign, 
  Users, 
  Share2, 
  Globe, 
  Lock, 
  Plus, 
  Clock, 
  CheckCircle,
  Copy,
  Layers,
  Map as MapIcon,
  PieChart,
  ListChecks,
  Pencil,
  Check,
  Trash2,
  Printer,
  Download,
  X,
  Mail,
  UserPlus,
  Utensils,
  Camera,
  Car,
  Building,
  Plane,
  ShoppingBag,
  Compass,
  Search
} from 'lucide-react';

const CATEGORY_ICONS = {
  sightseeing: Camera,
  food: Utensils,
  transport: Car,
  hotel: Building,
  flight: Plane,
  activity: Compass,
  shopping: ShoppingBag,
  other: MapPin
};

const CATEGORY_COLORS = {
  sightseeing: 'bg-amber-50 text-amber-800 border-amber-200',
  food: 'bg-orange-50 text-orange-800 border-orange-200',
  transport: 'bg-blue-50 text-blue-800 border-blue-200',
  hotel: 'bg-purple-50 text-purple-800 border-purple-200',
  flight: 'bg-sky-50 text-sky-800 border-sky-200',
  activity: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  shopping: 'bg-rose-50 text-rose-800 border-rose-200',
  other: 'bg-stone-50 text-stone-800 border-stone-200'
};

export default function TripDetailsPage() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { currentTrip, currentTripRole, loading, error } = useSelector((state) => state.trips);
  const { user } = useSelector((state) => state.auth);

  const [activeTab, setActiveTab] = useState('itinerary'); // 'itinerary' | 'map' | 'budget' | 'packing' | 'summary'
  const [selectedDay, setSelectedDay] = useState(1);
  const [copied, setCopied] = useState(false);
  const [isPublic, setIsPublic] = useState(false);
  const [shareToken, setShareToken] = useState('');
  
  // Local state for activities, packing items, and collaborators
  const [activities, setActivities] = useState([]);
  const [packingItems, setPackingItems] = useState([]);
  
  // Modals state
  const [isActivityModalOpen, setIsActivityModalOpen] = useState(false);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [isEditTripModalOpen, setIsEditTripModalOpen] = useState(false);

  // New / Edit activity form
  const [editingActivity, setEditingActivity] = useState(null);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('sightseeing');
  const [newTime, setNewTime] = useState('10:00');
  const [newLocationName, setNewLocationName] = useState('');
  const [newLocationLat, setNewLocationLat] = useState('');
  const [newLocationLng, setNewLocationLng] = useState('');
  const [geocodeResults, setGeocodeResults] = useState([]);
  const [geocodeLoading, setGeocodeLoading] = useState(false);
  const [geocodeError, setGeocodeError] = useState('');
  const [newCost, setNewCost] = useState('0');
  const [newNotes, setNewNotes] = useState('');
  const [activityFormError, setActivityFormError] = useState('');

  // New invite form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('editor');
  const [inviteSuccess, setInviteSuccess] = useState('');
  const [inviteError, setInviteError] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);

  // New / Edit packing item form
  const [newPackingLabel, setNewPackingLabel] = useState('');
  const [editingPackingId, setEditingPackingId] = useState(null);
  const [editingPackingLabel, setEditingPackingLabel] = useState('');
  const [packingError, setPackingError] = useState('');
  const [packingFilter, setPackingFilter] = useState('all'); // 'all' | 'packed' | 'unpacked'
  const [reorderError, setReorderError] = useState('');

  // Server-aggregated budget state
  const [budgetData, setBudgetData] = useState(null);
  const [budgetLoading, setBudgetLoading] = useState(false);
  const [budgetError, setBudgetError] = useState('');
  const [pdfDownloading, setPdfDownloading] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const fetchBudget = async (tripId) => {
    if (!tripId) return;
    setBudgetLoading(true);
    setBudgetError('');
    try {
      const res = await api.get(`/trips/${tripId}/budget`);
      if (res.data?.data) {
        setBudgetData(res.data.data);
      }
    } catch (err) {
      setBudgetError(err.response?.data?.message || 'Failed to load budget summary');
    } finally {
      setBudgetLoading(false);
    }
  };

  // Fetch trip data (single GET /api/trips/:id via Redux thunk + server-aggregated budget)
  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    dispatch(fetchTripById(id))
      .unwrap()
      .then((res) => {
        if (cancelled || !res) return;
        setIsPublic(res.data?.isPublic || false);
        setShareToken(res.data?.shareToken || '');
        setActivities(res.activities || []);
        setPackingItems(res.packingItems || []);
      })
      .catch((err) => console.error(err));

    fetchBudget(id);

    return () => {
      cancelled = true;
    };
  }, [id, dispatch]);

  if (loading && !currentTrip) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-20 text-stone-500">
        <div className="w-8 h-8 border-2 border-slate-300 border-t-indigo-600 rounded-full animate-spin" />
        <p className="mt-3 text-xs">Loading trip...</p>
      </div>
    );
  }

  if (error || !currentTrip) {
    return (
      <div className="flex-1 max-w-lg mx-auto px-4 py-16 text-center space-y-3">
        <div className="card-aesthetic p-6 border-rose-200">
          <h2 className="text-base font-bold text-stone-800">Trip Not Found</h2>
          <p className="text-xs text-stone-500 mt-1">{error || 'This trip does not exist or you do not have permission to view it.'}</p>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 mt-4 text-xs font-semibold text-indigo-600 hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Return to Dashboard</span>
          </Link>
        </div>
      </div>
    );
  }

  // Calculate duration in days
  const totalDays = currentTrip.totalDays || (() => {
    if (!currentTrip.startDate || !currentTrip.endDate) return 1;
    const diff = Math.ceil(Math.abs(new Date(currentTrip.endDate) - new Date(currentTrip.startDate)) / (1000 * 60 * 60 * 24)) + 1;
    return Math.max(1, diff);
  })();

  const dayNumbers = Array.from({ length: totalDays }, (_, i) => i + 1);

  // Share handlers
  const handleCopyShareLink = () => {
    const url = `${window.location.origin}/shared/${currentTrip.shareToken || shareToken}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleTogglePublic = async () => {
    try {
      const res = await api.patch(`/trips/${currentTrip._id}/share`, {
        isPublic: !isPublic
      });
      if (res.data?.success) {
        setIsPublic(res.data.data.isPublic);
        setShareToken(res.data.data.shareToken);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDownloadPdf = async () => {
    if (!currentTrip?._id || pdfDownloading) return;
    setPdfDownloading(true);
    setPdfError('');
    try {
      const res = await api.get(`/trips/${currentTrip._id}/itinerary.pdf`, {
        responseType: 'blob'
      });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const slug =
        (currentTrip.title || 'trip')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'trip';
      link.download = `itinerary-${slug}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setPdfError('Failed to download PDF itinerary');
    } finally {
      setPdfDownloading(false);
    }
  };

  const handleDeleteTrip = async () => {
    if (window.confirm(`Are you sure you want to delete "${currentTrip.title}"? All scheduled activities and packing items will be permanently removed.`)) {
      await dispatch(deleteTrip(currentTrip._id));
      navigate('/');
    }
  };

  // Activity Handlers
  const closeActivityModal = () => {
    setIsActivityModalOpen(false);
    setEditingActivity(null);
    setActivityFormError('');
    setGeocodeResults([]);
    setGeocodeError('');
  };

  const openAddActivityModal = (dayNum) => {
    setSelectedDay(dayNum);
    setEditingActivity(null);
    setNewTitle('');
    setNewCategory('sightseeing');
    setNewTime('10:00');
    setNewLocationName('');
    setNewLocationLat('');
    setNewLocationLng('');
    setGeocodeResults([]);
    setGeocodeError('');
    setNewCost('0');
    setNewNotes('');
    setActivityFormError('');
    setIsActivityModalOpen(true);
  };

  const openEditActivityModal = (activity) => {
    setEditingActivity(activity);
    setSelectedDay(activity.dayNumber);
    setNewTitle(activity.title || '');
    setNewCategory(activity.category || 'sightseeing');
    setNewTime(activity.time || '10:00');
    setNewLocationName(activity.location?.name || '');
    setNewLocationLat(
      activity.location?.lat !== null && activity.location?.lat !== undefined
        ? String(activity.location.lat)
        : ''
    );
    setNewLocationLng(
      activity.location?.lng !== null && activity.location?.lng !== undefined
        ? String(activity.location.lng)
        : ''
    );
    setGeocodeResults([]);
    setGeocodeError('');
    setNewCost(String(activity.cost ?? 0));
    setNewNotes(activity.notes || '');
    setActivityFormError('');
    setIsActivityModalOpen(true);
  };

  const handleLookupLocation = async () => {
    const query = (newLocationName || currentTrip?.destination || '').trim();
    if (!query) {
      setGeocodeError('Enter a place name to look up coordinates.');
      return;
    }

    setGeocodeLoading(true);
    setGeocodeError('');
    setGeocodeResults([]);
    try {
      const matches = await searchNominatim(query);
      if (matches.length === 0) {
        setGeocodeError('No matching places found. Enter latitude/longitude manually or refine the search.');
      } else {
        setGeocodeResults(matches);
      }
    } catch (err) {
      setGeocodeError(err.message || 'Location lookup failed. You can enter coordinates manually.');
    } finally {
      setGeocodeLoading(false);
    }
  };

  const parseOptionalCoordinates = (latInput, lngInput) => {
    const latTrim = String(latInput ?? '').trim();
    const lngTrim = String(lngInput ?? '').trim();
    if (!latTrim && !lngTrim) {
      return { valid: true, lat: null, lng: null };
    }
    if (!latTrim || !lngTrim) {
      return {
        valid: false,
        error: 'Enter both latitude and longitude, or leave both blank.'
      };
    }
    const lat = Number(latTrim);
    const lng = Number(lngTrim);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      return { valid: false, error: 'Latitude must be a number between -90 and 90.' };
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      return { valid: false, error: 'Longitude must be a number between -180 and 180.' };
    }
    return { valid: true, lat, lng };
  };

  const handleSaveActivity = async (e) => {
    e.preventDefault();
    const trimmedTitle = newTitle.trim();
    if (!trimmedTitle) {
      setActivityFormError('Activity title is required');
      return;
    }

    const coords = parseOptionalCoordinates(newLocationLat, newLocationLng);
    if (!coords.valid) {
      setActivityFormError(coords.error);
      return;
    }

    setActivityFormError('');
    const locationPayload = {
      name: newLocationName.trim() || currentTrip.destination,
      lat: coords.lat,
      lng: coords.lng
    };

    if (editingActivity) {
      try {
        const res = await api.put(`/activities/${editingActivity._id}`, {
          title: trimmedTitle,
          category: newCategory,
          time: newTime,
          location: locationPayload,
          cost: Number(newCost) || 0,
          notes: newNotes
        });

        if (res.data?.data) {
          setActivities((prev) =>
            prev.map((a) => (a._id === editingActivity._id ? res.data.data : a))
          );
          fetchBudget(currentTrip._id);
          closeActivityModal();
        }
      } catch (err) {
        console.error('Failed to update activity', err);
        setActivityFormError(err.response?.data?.message || 'Failed to update activity');
      }
      return;
    }

    try {
      const res = await api.post(`/trips/${currentTrip._id}/activities`, {
        dayNumber: selectedDay,
        title: trimmedTitle,
        category: newCategory,
        time: newTime,
        location: locationPayload,
        cost: Number(newCost) || 0,
        notes: newNotes
      });

      if (res.data?.data) {
        setActivities([...activities, res.data.data]);
        fetchBudget(currentTrip._id);
        closeActivityModal();
      }
    } catch (err) {
      console.error('Failed to create activity', err);
      setActivityFormError(err.response?.data?.message || 'Failed to create activity');
    }
  };

  const handleDeleteActivity = async (activityId) => {
    try {
      await api.delete(`/activities/${activityId}`);
      setActivities(activities.filter((a) => a._id !== activityId));
      fetchBudget(currentTrip._id);
    } catch (err) {
      console.error(err);
    }
  };

  const applyOptimisticReorder = (allActivities, activityId, targetDay, newPosition) => {
    const moved = allActivities.find((a) => a._id === activityId);
    if (!moved) return { updated: allActivities, resolvedPosition: 0 };

    const sourceDay = moved.dayNumber;
    const destDay = targetDay !== undefined ? Number(targetDay) : sourceDay;
    const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);

    if (sourceDay === destDay) {
      const sortedDay = allActivities.filter((a) => a.dayNumber === sourceDay).sort(byOrder);
      const currentIdx = sortedDay.findIndex((a) => a._id === activityId);
      const withoutMoved = sortedDay.filter((a) => a._id !== activityId);
      const insertIdx =
        newPosition !== undefined
          ? Math.max(0, Math.min(Number(newPosition), withoutMoved.length))
          : Math.max(0, currentIdx);
      withoutMoved.splice(insertIdx, 0, { ...moved });
      const renumbered = withoutMoved.map((item, idx) => ({ ...item, order: idx }));
      const others = allActivities.filter((a) => a.dayNumber !== sourceDay);
      return { updated: [...others, ...renumbered], resolvedPosition: insertIdx };
    }

    const sourceList = allActivities
      .filter((a) => a.dayNumber === sourceDay && a._id !== activityId)
      .sort(byOrder)
      .map((item, idx) => ({ ...item, order: idx }));

    const destList = allActivities
      .filter((a) => a.dayNumber === destDay && a._id !== activityId)
      .sort(byOrder);

    const insertIdx =
      newPosition !== undefined
        ? Math.max(0, Math.min(Number(newPosition), destList.length))
        : destList.length;

    destList.splice(insertIdx, 0, { ...moved, dayNumber: destDay });
    const renumberedDest = destList.map((item, idx) => ({ ...item, order: idx }));

    const unaffected = allActivities.filter(
      (a) => a.dayNumber !== sourceDay && a.dayNumber !== destDay
    );
    return {
      updated: [...unaffected, ...sourceList, ...renumberedDest],
      resolvedPosition: insertIdx
    };
  };

  const handlePersistReorder = async (activityId, targetDay, newPosition) => {
    if (currentTripRole === 'viewer') return;
    setReorderError('');
    const previousActivities = activities;
    const { updated, resolvedPosition } = applyOptimisticReorder(
      previousActivities,
      activityId,
      targetDay,
      newPosition
    );
    setActivities(updated);

    try {
      const res = await api.patch(`/trips/${currentTrip._id}/activities/reorder`, {
        activityId,
        targetDay: Number(targetDay),
        newPosition: resolvedPosition
      });
      if (res.data?.data) {
        setActivities(res.data.data);
      }
    } catch (err) {
      setActivities(previousActivities);
      setReorderError(
        err.response?.data?.message || 'Failed to save activity order. Reverted changes.'
      );
    }
  };

  // Invite handler
  const handleInvite = async (e) => {
    e.preventDefault();
    if (!inviteEmail) return;
    setInviteError('');
    setInviteSuccess('');
    setInviteLoading(true);
    try {
      const res = await api.post(`/trips/${currentTrip._id}/invites`, {
        email: inviteEmail,
        role: inviteRole
      });
      if (res.data?.success) {
        setInviteSuccess(res.data.message || `Invited ${inviteEmail} as ${inviteRole}!`);
        setInviteEmail('');
      }
    } catch (err) {
      setInviteError(err.response?.data?.message || 'Failed to send invitation');
    } finally {
      setInviteLoading(false);
    }
  };

  // Packing list handlers
  const handleAddPackingItem = async (e) => {
    e.preventDefault();
    if (currentTripRole === 'viewer') return;
    const trimmed = newPackingLabel.trim();
    if (!trimmed) return;
    setPackingError('');
    try {
      const res = await api.post(`/trips/${currentTrip._id}/packing`, {
        label: trimmed
      });
      if (res.data?.data) {
        setPackingItems([...packingItems, res.data.data]);
        setNewPackingLabel('');
      }
    } catch (err) {
      console.error(err);
      setPackingError(err.response?.data?.message || 'Failed to add packing item');
    }
  };

  const handleTogglePacking = async (itemId) => {
    if (currentTripRole === 'viewer') return;
    setPackingError('');
    try {
      await api.patch(`/packing/${itemId}`);
      setPackingItems((prev) =>
        prev.map((item) => (item._id === itemId ? { ...item, isPacked: !item.isPacked } : item))
      );
    } catch (err) {
      console.error(err);
      setPackingError(err.response?.data?.message || 'Failed to update packing item');
    }
  };

  const startEditPacking = (item) => {
    if (currentTripRole === 'viewer') return;
    setPackingError('');
    setEditingPackingId(item._id);
    setEditingPackingLabel(item.label || '');
  };

  const cancelEditPacking = () => {
    setEditingPackingId(null);
    setEditingPackingLabel('');
  };

  const handleUpdatePackingLabel = async (e, itemId) => {
    e.preventDefault();
    if (currentTripRole === 'viewer') return;
    const trimmed = editingPackingLabel.trim();
    if (!trimmed) {
      setPackingError('Packing item label cannot be empty');
      return;
    }
    setPackingError('');
    try {
      const res = await api.put(`/packing/${itemId}`, { label: trimmed });
      if (res.data?.data) {
        setPackingItems((prev) =>
          prev.map((item) => (item._id === itemId ? res.data.data : item))
        );
        cancelEditPacking();
      }
    } catch (err) {
      console.error(err);
      setPackingError(err.response?.data?.message || 'Failed to update packing item');
    }
  };

  const handleDeletePacking = async (itemId) => {
    if (currentTripRole === 'viewer') return;
    setPackingError('');
    try {
      await api.delete(`/packing/${itemId}`);
      if (editingPackingId === itemId) cancelEditPacking();
      setPackingItems(packingItems.filter((i) => i._id !== itemId));
    } catch (err) {
      console.error(err);
      setPackingError(err.response?.data?.message || 'Failed to delete packing item');
    }
  };

  // Coordinates for selected day on Map tab
  const selectedDayMarkerCount = activities.filter(
    (a) => a.dayNumber === selectedDay && hasValidCoordinates(a)
  ).length;

  return (
    <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      
      {/* Top Nav: Back button, role, and actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to All Trips</span>
        </Link>

        <div className="flex items-center flex-wrap gap-2.5">
          {/* Role badge */}
          <span className="text-xs text-stone-500">
            Role:{' '}
            <span className="font-semibold text-stone-800 uppercase px-2 py-0.5 rounded-md bg-stone-100 text-[11px]">
              {currentTripRole || 'viewer'}
            </span>
          </span>

          {/* Edit Trip (Owner or Editor) */}
          {currentTripRole !== 'viewer' && (
            <button
              type="button"
              onClick={() => setIsEditTripModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-stone-200 text-stone-700 hover:bg-stone-100 transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5 text-indigo-600" />
              <span>Edit Trip</span>
            </button>
          )}

          {/* Invite friend button (Owner only) */}
          {currentTripRole === 'owner' && (
            <button
              onClick={() => {
                setInviteError('');
                setInviteSuccess('');
                setIsInviteModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-stone-100 hover:bg-stone-200 border border-stone-200 text-stone-700 transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5 text-stone-600" />
              <span>Invite Friend</span>
            </button>
          )}

          {/* Toggle public link */}
          {currentTripRole === 'owner' && (
            <button
              onClick={handleTogglePublic}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                isPublic
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
              }`}
            >
              {isPublic ? <Globe className="w-3.5 h-3.5 text-emerald-600" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{isPublic ? 'Publicly Shared' : 'Make Public'}</span>
            </button>
          )}

          {/* Delete Trip (Owner only) */}
          {currentTripRole === 'owner' && (
            <button
              onClick={handleDeleteTrip}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-600" />
              <span>Delete Trip</span>
            </button>
          )}

          {isPublic && (
            <button
              onClick={handleCopyShareLink}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 transition-colors"
            >
              {copied ? <CheckCircle className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Link Copied' : 'Copy Link'}</span>
            </button>
          )}

          {/* Download PDF Itinerary (all roles including viewer) */}
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={pdfDownloading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-stone-200 text-stone-700 hover:bg-stone-100 transition-colors cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5 text-indigo-600" />
            <span>{pdfDownloading ? 'Generating PDF...' : 'Download PDF'}</span>
          </button>
        </div>
      </div>

      {pdfError && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {pdfError}
        </div>
      )}

      {/* Hero Trip Cover Banner */}
      <div className="card-aesthetic overflow-hidden bg-white border border-stone-200">
        <div className="relative h-48 sm:h-64 w-full bg-stone-100">
          <img
            src={currentTrip.coverUrl || 'https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=1400&q=80'}
            alt={currentTrip.title}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-stone-900/75 via-stone-900/25 to-transparent" />

          {/* Info on banner */}
          <div className="absolute bottom-4 inset-x-4 sm:bottom-6 sm:inset-x-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3 text-white">
            <div className="space-y-1.5 max-w-xl">
              <span className="inline-flex items-center gap-1 text-xs font-semibold bg-stone-900/70 backdrop-blur-md px-2.5 py-0.5 rounded-md">
                <MapPin className="w-3.5 h-3.5 text-sky-400" />
                <span>{currentTrip.destination}</span>
                <span className="text-stone-400">•</span>
                <span>{totalDays} Days</span>
              </span>
              <h1 className="font-heading text-xl sm:text-3xl font-bold tracking-tight">
                {currentTrip.title}
              </h1>
              <div className="flex items-center gap-3 text-xs text-stone-200">
                <span className="flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-stone-300" />
                  <span>
                    {new Date(currentTrip.startDate).toLocaleDateString()} – {new Date(currentTrip.endDate).toLocaleDateString()}
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Budget: {currentTrip.currency} {currentTrip.budget?.toLocaleString() || '0'}</span>
                </span>
              </div>
            </div>

            {/* Team stack */}
            <div className="flex items-center gap-2 bg-stone-900/70 backdrop-blur-md px-3 py-1.5 rounded-xl border border-white/10 text-xs">
              <span className="text-stone-300">Travelers:</span>
              <div className="flex items-center -space-x-1.5">
                {currentTrip.ownerId?.avatarUrl && (
                  <img
                    src={currentTrip.ownerId.avatarUrl}
                    alt="Owner"
                    title={`Owner: ${currentTrip.ownerId.name}`}
                    className="w-6 h-6 rounded-full object-cover ring-2 ring-stone-900"
                  />
                )}
                {currentTrip.collaborators?.map((c, i) => (
                  <img
                    key={i}
                    src={c.userId?.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=100&q=80'}
                    alt="Member"
                    title={`${c.userId?.name} (${c.role})`}
                    className="w-6 h-6 rounded-full object-cover ring-2 ring-stone-900"
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 border-b border-stone-200 pb-2 overflow-x-auto text-xs font-semibold">
        <button
          onClick={() => setActiveTab('itinerary')}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-lg transition-colors whitespace-nowrap ${
            activeTab === 'itinerary'
              ? 'bg-stone-900 text-white'
              : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Day Itinerary</span>
        </button>

        <button
          onClick={() => setActiveTab('map')}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-lg transition-colors whitespace-nowrap ${
            activeTab === 'map'
              ? 'bg-stone-900 text-white'
              : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
          }`}
        >
          <MapIcon className="w-4 h-4 text-sky-600" />
          <span>Interactive Map</span>
        </button>

        <button
          onClick={() => {
            setActiveTab('budget');
            fetchBudget(currentTrip._id);
          }}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-lg transition-colors whitespace-nowrap ${
            activeTab === 'budget'
              ? 'bg-stone-900 text-white'
              : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
          }`}
        >
          <PieChart className="w-4 h-4 text-amber-600" />
          <span>
            Budget Tracker (
            {budgetData
              ? `${budgetData.currency} ${budgetData.total.toLocaleString()} / ${budgetData.budget.toLocaleString()}`
              : `${currentTrip.currency} ${(currentTrip.budget || 0).toLocaleString()}`}
            )
          </span>
        </button>

        <button
          onClick={() => setActiveTab('packing')}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-lg transition-colors whitespace-nowrap ${
            activeTab === 'packing'
              ? 'bg-stone-900 text-white'
              : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
          }`}
        >
          <ListChecks className="w-4 h-4 text-emerald-600" />
          <span>Packing Checklist ({packingItems.filter(i => i.isPacked).length}/{packingItems.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('summary')}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-lg transition-colors whitespace-nowrap ${
            activeTab === 'summary'
              ? 'bg-stone-900 text-white'
              : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
          }`}
        >
          <Printer className="w-4 h-4 text-stone-500" />
          <span>Print Summary</span>
        </button>
      </div>

      {/* Tab 1: Day-by-Day Itinerary with Drag & Drop */}
      {activeTab === 'itinerary' && (
        <ItineraryDndBoard
          dayNumbers={dayNumbers}
          activities={activities}
          selectedDay={selectedDay}
          onSelectDay={setSelectedDay}
          isViewer={currentTripRole === 'viewer'}
          currency={currentTrip.currency || 'USD'}
          onOpenAddModal={openAddActivityModal}
          onReorder={handlePersistReorder}
          onEditActivity={openEditActivityModal}
          onDeleteActivity={handleDeleteActivity}
          categoryIcons={CATEGORY_ICONS}
          categoryColors={CATEGORY_COLORS}
          reorderError={reorderError}
          onDismissReorderError={() => setReorderError('')}
        />
      )}

      {/* Tab 2: Leaflet Interactive Map */}
      {activeTab === 'map' && (
        <div className="card-aesthetic p-5 bg-white space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-stone-100">
            <div>
              <h3 className="font-heading text-base font-bold text-stone-900">
                Interactive Map — Day {selectedDay} Stops
              </h3>
              <p className="text-xs text-stone-500">
                Numbered markers in itinerary order using OpenStreetMap tiles.
              </p>
            </div>
            <span className="text-xs font-semibold text-stone-700 bg-stone-100 px-2.5 py-1 rounded-md self-start sm:self-auto">
              {selectedDayMarkerCount} Location Markers
            </span>
          </div>

          {/* Day switcher inside Map tab */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {dayNumbers.map((d) => {
              const pinnedCount = activities.filter(
                (a) => a.dayNumber === d && hasValidCoordinates(a)
              ).length;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelectedDay(d)}
                  className={`flex-shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors flex items-center gap-1.5 ${
                    selectedDay === d
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <span>Day {d}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                      selectedDay === d ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {pinnedCount}
                  </span>
                </button>
              );
            })}
          </div>

          <TripMap
            activities={activities}
            selectedDay={selectedDay}
            currency={currentTrip.currency || 'USD'}
            heightClass="h-[460px]"
          />
        </div>
      )}

      {/* Tab 3: Budget Tracker */}
      {activeTab === 'budget' && (
        <BudgetTracker
          budgetData={budgetData}
          loading={budgetLoading}
          error={budgetError}
          onRetry={() => fetchBudget(currentTrip._id)}
          categoryIcons={CATEGORY_ICONS}
        />
      )}

      {/* Tab 4: Packing Checklist */}
      {activeTab === 'packing' && (
        <div className="card-aesthetic p-6 bg-white space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100">
            <div>
              <h3 className="font-heading text-lg font-bold text-stone-900">
                Packing Checklist
              </h3>
              <p className="text-xs text-stone-500">
                Track essentials and check items off together with your group.
              </p>
            </div>

            {/* Filter buttons */}
            <div className="flex items-center gap-1 text-xs">
              <button
                onClick={() => setPackingFilter('all')}
                className={`px-2.5 py-1 rounded-md ${packingFilter === 'all' ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600'}`}
              >
                All ({packingItems.length})
              </button>
              <button
                onClick={() => setPackingFilter('unpacked')}
                className={`px-2.5 py-1 rounded-md ${packingFilter === 'unpacked' ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600'}`}
              >
                To Pack ({packingItems.filter(i => !i.isPacked).length})
              </button>
              <button
                onClick={() => setPackingFilter('packed')}
                className={`px-2.5 py-1 rounded-md ${packingFilter === 'packed' ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600'}`}
              >
                Packed ({packingItems.filter(i => i.isPacked).length})
              </button>
            </div>
          </div>

          {packingError && (
            <div className="p-2.5 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-700">
              {packingError}
            </div>
          )}

          {/* Add item input */}
          {currentTripRole !== 'viewer' && (
            <form onSubmit={handleAddPackingItem} className="flex gap-2">
              <input
                type="text"
                value={newPackingLabel}
                onChange={(e) => setNewPackingLabel(e.target.value)}
                placeholder="Add packing item (e.g. Travel adapter, Passport, Rain jacket)..."
                className="flex-1 px-3.5 py-2 input-aesthetic text-xs sm:text-sm"
              />
              <button
                type="submit"
                style={{ backgroundColor: '#4f46e5', color: '#ffffff' }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm cursor-pointer"
              >
                Add Item
              </button>
            </form>
          )}

          {/* Packing items list */}
          <div className="divide-y divide-stone-100">
            {packingItems
              .filter((item) => {
                if (packingFilter === 'packed') return item.isPacked;
                if (packingFilter === 'unpacked') return !item.isPacked;
                return true;
              })
              .map((item) => (
                <div key={item._id} className="py-2.5 flex items-center justify-between gap-3 group">
                  {editingPackingId === item._id && currentTripRole !== 'viewer' ? (
                    <form
                      onSubmit={(e) => handleUpdatePackingLabel(e, item._id)}
                      className="flex-1 flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={editingPackingLabel}
                        onChange={(e) => setEditingPackingLabel(e.target.value)}
                        aria-label="Edit packing item label"
                        className="flex-1 px-2.5 py-1.5 input-aesthetic text-xs sm:text-sm"
                      />
                      <button
                        type="submit"
                        title="Save item"
                        aria-label="Save packing item"
                        className="p-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={cancelEditPacking}
                        title="Cancel edit"
                        aria-label="Cancel edit"
                        className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <label
                        className={`flex items-center gap-3 ${
                          currentTripRole === 'viewer' ? 'cursor-default' : 'cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={item.isPacked}
                          disabled={currentTripRole === 'viewer'}
                          onChange={() => handleTogglePacking(item._id)}
                          className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                        <span className={`text-xs sm:text-sm ${item.isPacked ? 'line-through text-stone-400' : 'text-stone-800'}`}>
                          {item.label}
                        </span>
                      </label>

                      {currentTripRole !== 'viewer' && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditPacking(item)}
                            title="Edit item"
                            aria-label={`Edit ${item.label}`}
                            className="p-1 text-stone-400 hover:text-indigo-600 rounded hover:bg-indigo-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePacking(item._id)}
                            title="Delete item"
                            aria-label={`Delete ${item.label}`}
                            className="p-1 text-stone-400 hover:text-rose-600 rounded hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Tab 5: Summary / Printable View */}
      {activeTab === 'summary' && (
        <div className="card-aesthetic p-6 bg-white space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-stone-200">
            <div>
              <h2 className="font-heading text-xl font-bold text-stone-900">{currentTrip.title}</h2>
              <p className="text-xs text-stone-500">{currentTrip.destination} • {totalDays} Days</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={pdfDownloading}
                style={{ backgroundColor: '#4f46e5', color: '#ffffff' }}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5 text-white" />
                <span className="text-white">
                  {pdfDownloading ? 'Generating PDF...' : 'Download PDF'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-stone-900 text-white shadow-sm"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Itinerary</span>
              </button>
            </div>
          </div>

          <div className="space-y-6">
            {dayNumbers.map((d) => {
              const acts = activities.filter((a) => a.dayNumber === d).sort((a, b) => a.order - b.order);
              return (
                <div key={d} className="space-y-2">
                  <h4 className="font-heading text-sm font-bold text-stone-800 border-b border-stone-100 pb-1">
                    Day {d}
                  </h4>
                  {acts.length > 0 ? (
                    <ul className="space-y-1 text-xs">
                      {acts.map((a) => (
                        <li key={a._id} className="flex items-start gap-2 text-stone-700">
                          <span className="font-bold text-stone-900 w-12">{a.time}</span>
                          <span className="font-semibold">{a.title}</span>
                          {a.location?.name && <span className="text-stone-500">({a.location.name})</span>}
                          {a.cost > 0 && (
                            <span className="text-emerald-700 font-medium">
                              {currentTrip.currency || 'USD'} {a.cost}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-stone-400 italic">No scheduled activities.</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal: Add / Edit Activity */}
      {isActivityModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/40 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-stone-200 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <h3 className="font-heading text-base font-bold text-stone-900">
                {editingActivity
                  ? `Edit Activity — Day ${editingActivity.dayNumber}`
                  : `Add Activity for Day ${selectedDay}`}
              </h3>
              <button onClick={closeActivityModal} className="text-stone-400 hover:text-stone-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            {activityFormError && (
              <div className="p-2.5 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-700">
                {activityFormError}
              </div>
            )}

            <form onSubmit={handleSaveActivity} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Visit Meiji Shrine & Walk Yoyogi Park"
                  className="w-full px-3 py-2 input-aesthetic text-xs sm:text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full px-2.5 py-2 input-aesthetic text-xs sm:text-sm bg-white"
                  >
                    <option value="sightseeing">Sightseeing</option>
                    <option value="food">Food & Dining</option>
                    <option value="transport">Transit / Taxi</option>
                    <option value="hotel">Accommodation</option>
                    <option value="flight">Flight</option>
                    <option value="activity">Activity / Tour</option>
                    <option value="shopping">Shopping</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Time</label>
                  <input
                    type="time"
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    className="w-full px-2.5 py-2 input-aesthetic text-xs sm:text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-stone-700">
                  Location Name
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newLocationName}
                    onChange={(e) => setNewLocationName(e.target.value)}
                    placeholder="e.g. Yoyogi Park, Shibuya"
                    className="flex-1 px-3 py-2 input-aesthetic text-xs sm:text-sm"
                  />
                  <button
                    type="button"
                    onClick={handleLookupLocation}
                    disabled={geocodeLoading}
                    title="Search coordinates via OpenStreetMap Nominatim"
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold bg-stone-100 hover:bg-stone-200 text-stone-700 disabled:opacity-50"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>{geocodeLoading ? 'Searching...' : 'Lookup'}</span>
                  </button>
                </div>

                {geocodeError && (
                  <p className="text-[11px] text-amber-700">{geocodeError}</p>
                )}

                {geocodeResults.length > 0 && (
                  <div className="max-h-32 overflow-y-auto rounded-lg border border-stone-200 bg-stone-50 divide-y divide-stone-200">
                    {geocodeResults.map((place, idx) => (
                      <button
                        key={`${place.lat}-${place.lng}-${idx}`}
                        type="button"
                        onClick={() => {
                          setNewLocationName(place.shortName || place.displayName);
                          setNewLocationLat(place.lat.toFixed(6));
                          setNewLocationLng(place.lng.toFixed(6));
                          setGeocodeResults([]);
                        }}
                        className="w-full text-left px-2.5 py-1.5 text-[11px] hover:bg-indigo-50 transition-colors"
                      >
                        <p className="font-semibold text-stone-800 truncate">{place.shortName}</p>
                        <p className="text-stone-500 truncate">{place.displayName}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Latitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="-90"
                    max="90"
                    value={newLocationLat}
                    onChange={(e) => setNewLocationLat(e.target.value)}
                    placeholder="e.g. 35.6762"
                    className="w-full px-2.5 py-2 input-aesthetic text-xs sm:text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Longitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="-180"
                    max="180"
                    value={newLocationLng}
                    onChange={(e) => setNewLocationLng(e.target.value)}
                    placeholder="e.g. 139.6503"
                    className="w-full px-2.5 py-2 input-aesthetic text-xs sm:text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Estimated Cost ({currentTrip.currency || '$'})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={newCost}
                    onChange={(e) => setNewCost(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 input-aesthetic text-xs sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Notes / Instructions</label>
                <textarea
                  rows="2"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="e.g. Bring cash for shrine charms and umbrellas if rainy."
                  className="w-full px-3 py-2 input-aesthetic text-xs sm:text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={closeActivityModal}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium text-stone-600 hover:bg-stone-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ backgroundColor: '#4f46e5', color: '#ffffff' }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm cursor-pointer"
                >
                  {editingActivity ? 'Update Activity' : 'Save Activity'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Invite Collaborator */}
      {isInviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/40 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white border border-stone-200 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-indigo-600" />
                <h3 className="font-heading text-base font-bold text-stone-900">
                  Invite Trip Companion
                </h3>
              </div>
              <button onClick={() => setIsInviteModalOpen(false)} className="text-stone-400 hover:text-stone-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            {inviteError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {inviteError}
              </div>
            )}

            {inviteSuccess && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                {inviteSuccess}
              </div>
            )}

            <form onSubmit={handleInvite} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Friend's Email</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-stone-400">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="friend@traveler.io"
                    className="w-full pl-9 pr-3.5 py-2 input-aesthetic text-xs sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Permission Role</label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="w-full px-2.5 py-2 input-aesthetic text-xs sm:text-sm bg-white"
                >
                  <option value="editor">Editor (Can add/edit/reorder activities)</option>
                  <option value="viewer">Viewer (Read-only)</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setIsInviteModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium text-stone-600 hover:bg-stone-100"
                >
                  Done
                </button>
                <button
                  type="submit"
                  disabled={inviteLoading}
                  style={{ backgroundColor: '#4f46e5', color: '#ffffff' }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {inviteLoading ? 'Sending...' : 'Send Invite'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Trip */}
      <CreateTripModal
        isOpen={isEditTripModalOpen}
        onClose={() => setIsEditTripModalOpen(false)}
        tripToEdit={currentTrip}
        onUpdated={(updated) => {
          if (updated?._id) {
            fetchBudget(updated._id);
          }
        }}
      />

    </div>
  );
}
