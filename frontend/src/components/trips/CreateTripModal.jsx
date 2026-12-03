import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useForm } from 'react-hook-form';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';
import { format } from 'date-fns';
import {
  X,
  MapPin,
  Calendar,
  DollarSign,
  Check,
  Plane,
  Upload
} from 'lucide-react';
import { createTrip, updateTrip } from '../../store/slices/tripSlice';
import api from '../../api/axios';

const COVER_PRESETS = [
  { name: 'Tokyo, Japan', url: 'https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=1200&q=80' },
  { name: 'Amalfi Coast, Italy', url: 'https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=1200&q=80' },
  { name: 'Swiss Alps', url: 'https://images.unsplash.com/photo-1502784444187-359ac186c5bb?auto=format&fit=crop&w=1200&q=80' },
  { name: 'Paris, France', url: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&w=1200&q=80' },
  { name: 'Bali, Indonesia', url: 'https://images.unsplash.com/photo-1537996194471-e657df975ab4?auto=format&fit=crop&w=1200&q=80' },
  { name: 'Santorini, Greece', url: 'https://images.unsplash.com/photo-1570077188670-e3a8d69ac5ff?auto=format&fit=crop&w=1200&q=80' }
];

const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'INR', 'CHF'];

const toIsoDate = (date) => (date ? format(date, 'yyyy-MM-dd') : '');

const parseIsoDate = (value) => {
  if (!value) return undefined;
  const iso = String(value).slice(0, 10);
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return undefined;
  return new Date(parts[0], parts[1] - 1, parts[2]);
};

export default function CreateTripModal({ isOpen, onClose, tripToEdit = null, onUpdated = null }) {
  const dispatch = useDispatch();
  const { loading } = useSelector((state) => state.trips);
  const fileInputRef = useRef(null);

  const isEditMode = Boolean(tripToEdit?._id);

  const [errorMsg, setErrorMsg] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [dateRange, setDateRange] = useState({
    from: parseIsoDate('2026-11-15'),
    to: parseIsoDate('2026-11-22')
  });

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting }
  } = useForm({
    defaultValues: {
      destination: '',
      title: '',
      startDate: '2026-11-15',
      endDate: '2026-11-22',
      currency: 'USD',
      budget: '2500',
      coverUrl: COVER_PRESETS[0].url
    }
  });

  const watchTitle = watch('title');
  const watchCurrency = watch('currency');
  const watchCoverUrl = watch('coverUrl');
  const watchStartDate = watch('startDate');
  const watchEndDate = watch('endDate');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setUploadError('');
    setShowCalendar(false);

    if (tripToEdit) {
      const startIso = toIsoDate(parseIsoDate(tripToEdit.startDate)) || '2026-11-15';
      const endIso = toIsoDate(parseIsoDate(tripToEdit.endDate)) || startIso;
      reset({
        destination: tripToEdit.destination || '',
        title: tripToEdit.title || '',
        startDate: startIso,
        endDate: endIso,
        currency: tripToEdit.currency || 'USD',
        budget: String(tripToEdit.budget ?? 0),
        coverUrl: tripToEdit.coverUrl || COVER_PRESETS[0].url
      });
      setDateRange({
        from: parseIsoDate(startIso),
        to: parseIsoDate(endIso)
      });
    } else {
      reset({
        destination: '',
        title: '',
        startDate: '2026-11-15',
        endDate: '2026-11-22',
        currency: 'USD',
        budget: '2500',
        coverUrl: COVER_PRESETS[0].url
      });
      setDateRange({
        from: parseIsoDate('2026-11-15'),
        to: parseIsoDate('2026-11-22')
      });
    }
  }, [isOpen, tripToEdit, reset]);

  if (!isOpen) return null;

  const calculateDays = () => {
    if (!watchStartDate || !watchEndDate) return 0;
    const s = parseIsoDate(watchStartDate);
    const e = parseIsoDate(watchEndDate);
    if (!s || !e || e < s) return 0;
    return Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
  };

  const totalDays = calculateDays();

  const handleRangeSelect = (range) => {
    setDateRange(range || { from: undefined, to: undefined });
    setValue('startDate', toIsoDate(range?.from), { shouldValidate: true });
    setValue('endDate', toIsoDate(range?.to), { shouldValidate: true });
  };

  const handleDestinationSelect = (destName, presetCover) => {
    setValue('destination', destName, { shouldValidate: true });
    if (!watchTitle || watchTitle.includes('Trip') || watchTitle.includes('Getaway')) {
      setValue('title', `${destName} Trip`, { shouldValidate: true });
    }
    if (presetCover) {
      setValue('coverUrl', presetCover, { shouldValidate: true });
    }
  };

  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError('');
    setUploadingCover(true);
    try {
      const formData = new FormData();
      formData.append('cover', file);
      const res = await api.post('/trips/cover', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      if (res.data?.data?.coverUrl) {
        setValue('coverUrl', res.data.data.coverUrl, { shouldValidate: true });
      }
    } catch (err) {
      setUploadError(
        err.response?.data?.message || 'Cover upload failed. You can pick a preset photo below.'
      );
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  };

  const onSubmit = async (values) => {
    setErrorMsg('');

    if (!values.startDate || !values.endDate || totalDays <= 0) {
      setErrorMsg('Please select a valid start and end date range');
      return;
    }

    const payload = {
      title: values.title.trim(),
      destination: values.destination.trim(),
      startDate: values.startDate,
      endDate: values.endDate,
      currency: values.currency,
      budget: Number(values.budget) || 0,
      coverUrl: values.coverUrl
    };

    try {
      if (isEditMode) {
        const resultAction = await dispatch(
          updateTrip({ tripId: tripToEdit._id, tripData: payload })
        );
        if (updateTrip.fulfilled.match(resultAction)) {
          onUpdated?.(resultAction.payload);
          onClose();
        } else {
          setErrorMsg(resultAction.payload || 'Failed to update trip');
        }
      } else {
        const resultAction = await dispatch(createTrip(payload));
        if (createTrip.fulfilled.match(resultAction)) {
          onClose();
        } else {
          setErrorMsg(resultAction.payload || 'Failed to create trip');
        }
      }
    } catch {
      setErrorMsg('An unexpected error occurred');
    }
  };

  const isBusy = loading || isSubmitting || uploadingCover;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-indigo-100 p-6 sm:p-7 shadow-xl z-10 my-4">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-sm shadow-indigo-500/25">
              <Plane className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-heading text-lg font-bold text-slate-900">
                {isEditMode ? 'Edit Trip Details' : 'Plan a New Trip'}
              </h3>
              <p className="text-xs text-slate-500">
                Day cards are generated automatically from your travel dates
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="mt-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {errorMsg}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit(onSubmit)} className="mt-4 space-y-4">
          {/* Quick Destination Suggestions */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">Destination</label>
              <span className="text-[11px] text-slate-400">Popular ideas:</span>
            </div>

            {!isEditMode && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {COVER_PRESETS.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => handleDestinationSelect(item.name, item.url)}
                    className="text-xs px-2.5 py-1 rounded-md bg-sky-50/80 hover:bg-sky-100 border border-sky-200/80 text-sky-800 transition-colors font-medium"
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            )}

            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <MapPin className="w-4 h-4" />
              </div>
              <input
                id="trip-destination-input"
                type="text"
                placeholder="e.g. Kyoto, Japan or Florence, Italy"
                className="w-full pl-9 pr-3.5 py-2 input-aesthetic text-xs sm:text-sm"
                {...register('destination', {
                  required: 'Destination is required',
                  onChange: (e) => {
                    if (!isEditMode && !watchTitle) {
                      setValue('title', `${e.target.value} Trip`);
                    }
                  }
                })}
              />
            </div>
            {errors.destination && (
              <p className="mt-1 text-[11px] text-rose-600">{errors.destination.message}</p>
            )}
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Trip Title</label>
            <input
              id="trip-title-input"
              type="text"
              placeholder="e.g. Autumn Culinary & Temple Tour"
              className="w-full px-3.5 py-2 input-aesthetic text-xs sm:text-sm"
              {...register('title', {
                required: 'Trip title is required',
                maxLength: { value: 120, message: 'Title cannot exceed 120 characters' }
              })}
            />
            {errors.title && (
              <p className="mt-1 text-[11px] text-rose-600">{errors.title.message}</p>
            )}
          </div>

          {/* Travel Dates via react-day-picker */}
          <div className="space-y-2">
            <input type="hidden" {...register('startDate', { required: 'Start date is required' })} />
            <input type="hidden" {...register('endDate', { required: 'End date is required' })} />

            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700">Travel Date Range</label>
              <button
                type="button"
                onClick={() => setShowCalendar((prev) => !prev)}
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                {showCalendar ? 'Hide Calendar' : 'Change Dates'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowCalendar((prev) => !prev)}
              className="w-full flex items-center justify-between p-2.5 rounded-lg bg-sky-50/80 border border-sky-100 text-xs hover:border-indigo-300 transition-colors"
            >
              <span className="text-slate-700 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-sky-600" />
                <span>
                  {watchStartDate || 'Select start'} → {watchEndDate || 'Select end'}
                </span>
              </span>
              <span className="font-semibold text-indigo-800">
                {totalDays > 0
                  ? `${totalDays} Days (${Math.max(0, totalDays - 1)} Nights)`
                  : 'Select Range'}
              </span>
            </button>

            {showCalendar && (
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex justify-center overflow-x-auto">
                <DayPicker
                  mode="range"
                  selected={dateRange}
                  onSelect={handleRangeSelect}
                  defaultMonth={dateRange?.from || new Date(2026, 10, 1)}
                />
              </div>
            )}
          </div>

          {/* Budget & Currency */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Currency</label>
              <select
                className="w-full px-2.5 py-2 input-aesthetic text-xs sm:text-sm bg-white"
                {...register('currency')}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Budget Target ({watchCurrency})
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <DollarSign className="w-4 h-4" />
                </div>
                <input
                  id="trip-budget-input"
                  type="number"
                  min="0"
                  step="50"
                  placeholder="2500"
                  className="w-full pl-8 pr-3.5 py-2 input-aesthetic text-xs sm:text-sm"
                  {...register('budget', {
                    min: { value: 0, message: 'Budget must be non-negative' }
                  })}
                />
              </div>
              {errors.budget && (
                <p className="mt-1 text-[11px] text-rose-600">{errors.budget.message}</p>
              )}
            </div>
          </div>

          {/* Cover Photo: Upload + Preset Fallback */}
          <div className="space-y-2">
            <input type="hidden" {...register('coverUrl')} />

            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700">
                Cover Photo (Upload or Choose Preset)
              </label>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingCover}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-stone-100 hover:bg-stone-200 text-stone-700 disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5 text-indigo-600" />
                <span>{uploadingCover ? 'Uploading...' : 'Upload Image'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleCoverUpload}
                className="hidden"
              />
            </div>

            {uploadError && (
              <p className="text-[11px] text-rose-600">{uploadError}</p>
            )}

            {watchCoverUrl && (
              <div className="h-24 w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src={watchCoverUrl}
                  alt="Selected trip cover preview"
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="grid grid-cols-6 gap-2">
              {COVER_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => setValue('coverUrl', preset.url, { shouldValidate: true })}
                  className={`relative aspect-[4/3] rounded-lg overflow-hidden border-2 transition-all ${
                    watchCoverUrl === preset.url
                      ? 'border-indigo-600 scale-102 ring-2 ring-indigo-200'
                      : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img
                    src={preset.url}
                    alt={preset.name}
                    className="w-full h-full object-cover"
                  />
                  {watchCoverUrl === preset.url && (
                    <div className="absolute top-1 right-1 w-3.5 h-3.5 rounded-full bg-indigo-600 text-white flex items-center justify-center">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors"
            >
              Cancel
            </button>
            <button
              id="submit-create-trip-btn"
              type="submit"
              disabled={isBusy || totalDays <= 0}
              style={{ backgroundColor: '#4f46e5', color: '#ffffff' }}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-500/25 transition-all disabled:opacity-50 cursor-pointer"
            >
              {isEditMode
                ? isBusy
                  ? 'Saving...'
                  : 'Save Changes'
                : isBusy
                ? 'Creating...'
                : 'Create Trip'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
