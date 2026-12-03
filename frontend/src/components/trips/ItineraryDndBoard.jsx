import React, { useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  GripVertical,
  MapPin,
  Pencil,
  Plus,
  Trash2
} from 'lucide-react';

function DroppableDayPill({ dayNumber, count, isSelected, isViewer, onSelect }) {
  const { isOver, setNodeRef } = useDroppable({
    id: `day-pill-${dayNumber}`,
    data: { type: 'day', dayNumber },
    disabled: isViewer
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      onClick={() => onSelect(dayNumber)}
      className={`flex-shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition-all text-left flex items-center gap-2 border cursor-pointer ${
        isOver
          ? 'bg-indigo-100 border-indigo-500 text-indigo-900 ring-2 ring-indigo-300'
          : isSelected
          ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
      }`}
    >
      <span>Day {dayNumber}</span>
      <span
        className={`text-[10px] px-1.5 py-0.5 rounded-full ${
          isSelected && !isOver ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-600'
        }`}
      >
        {count}
      </span>
    </button>
  );
}

function SortableActivityCard({
  activity,
  index,
  totalInDay,
  dayNumbers,
  isViewer,
  currency,
  categoryIcons,
  categoryColors,
  onMoveStep,
  onMoveToDay,
  onEdit,
  onDelete
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({
    id: activity._id,
    data: { type: 'activity', activity },
    disabled: isViewer
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition
  };

  const Icon = categoryIcons[activity.category] || MapPin;
  const colorClass = categoryColors[activity.category] || categoryColors.other;

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-activity-id={activity._id}
      data-day={activity.dayNumber}
      {...(!isViewer ? { ...attributes, ...listeners } : {})}
      className={`p-3.5 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        isDragging
          ? 'opacity-40 border-indigo-400 bg-indigo-50/40'
          : 'border-stone-200 bg-stone-50/50 hover:bg-stone-50'
      } ${!isViewer ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      <div className="flex items-start gap-3">
        {!isViewer && (
          <span
            className="mt-1 text-stone-400 hover:text-stone-700 flex-shrink-0"
            title="Drag to reorder or move to another day"
          >
            <GripVertical className="w-4 h-4" />
          </span>
        )}

        <div className="w-12 text-center flex-shrink-0 pt-0.5">
          <span className="text-xs font-bold text-stone-700">{activity.time || '10:00'}</span>
        </div>

        <div
          className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 border ${colorClass}`}
        >
          <Icon className="w-4 h-4" />
        </div>

        <div className="space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="text-sm font-bold text-stone-900">{activity.title}</h4>
            <span
              className={`text-[10px] font-semibold px-2 py-0.5 rounded uppercase tracking-wider border ${colorClass}`}
            >
              {activity.category}
            </span>
          </div>

          {activity.location?.name && (
            <p className="text-xs text-stone-500 flex items-center gap-1">
              <MapPin className="w-3 h-3 text-stone-400" />
              <span>{activity.location.name}</span>
            </p>
          )}

          {activity.notes && (
            <p className="text-xs text-stone-600 italic bg-white/70 p-1.5 rounded border border-stone-200/60 mt-1 max-w-lg">
              {activity.notes}
            </p>
          )}
        </div>
      </div>

      <div
        className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-stone-200"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {activity.cost > 0 && (
          <span className="text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-md">
            {currency} {activity.cost}
          </span>
        )}

        {!isViewer && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onMoveStep(activity, index - 1)}
              disabled={index === 0}
              title="Move up"
              className="p-1 text-stone-500 hover:text-stone-900 disabled:opacity-30 rounded hover:bg-stone-200"
            >
              <ChevronUp className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onMoveStep(activity, index + 1)}
              disabled={index === totalInDay - 1}
              title="Move down"
              className="p-1 text-stone-500 hover:text-stone-900 disabled:opacity-30 rounded hover:bg-stone-200"
            >
              <ChevronDown className="w-4 h-4" />
            </button>

            <select
              value={activity.dayNumber}
              onChange={(e) => onMoveToDay(activity._id, Number(e.target.value))}
              title="Move to another day"
              className="text-[11px] py-1 px-1.5 rounded bg-white border border-stone-200 text-stone-700"
            >
              {dayNumbers.map((d) => (
                <option key={d} value={d}>
                  To Day {d}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => onEdit(activity)}
              title="Edit activity"
              aria-label={`Edit ${activity.title}`}
              className="p-1 text-stone-400 hover:text-indigo-600 rounded hover:bg-indigo-50"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onDelete(activity._id)}
              title="Delete activity"
              aria-label={`Delete ${activity.title}`}
              className="p-1 text-stone-400 hover:text-rose-600 rounded hover:bg-rose-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function DroppableDayCard({
  dayNumber,
  dayActivities,
  dayNumbers,
  isSelected,
  isViewer,
  currency,
  onSelectDay,
  onOpenAddModal,
  onReorder,
  onEditActivity,
  onDeleteActivity,
  categoryIcons,
  categoryColors
}) {
  const { isOver, setNodeRef } = useDroppable({
    id: `day-${dayNumber}`,
    data: { type: 'day', dayNumber },
    disabled: isViewer
  });

  const handleMoveToDay = (activityId, targetDay) => {
    onReorder(activityId, targetDay, undefined);
  };

  return (
    <div
      ref={setNodeRef}
      data-day-card={dayNumber}
      onClick={() => onSelectDay(dayNumber)}
      className={`card-aesthetic p-5 sm:p-6 bg-white space-y-4 transition-all ${
        isOver
          ? 'border-indigo-500 ring-2 ring-indigo-200 bg-indigo-50/20'
          : isSelected
          ? 'border-indigo-300 ring-1 ring-indigo-100'
          : ''
      }`}
    >
      <div className="flex items-center justify-between pb-3 border-b border-stone-100">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-heading text-lg font-bold text-stone-900">
              Day {dayNumber} Schedule
            </h3>
            {isSelected && (
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                Selected for Map
              </span>
            )}
          </div>
          <p className="text-xs text-stone-500">
            {isViewer
              ? `Read-only schedule for Day ${dayNumber}.`
              : `Drag activities to reorder within Day ${dayNumber} or drop onto another day.`}
          </p>
        </div>

        {!isViewer && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenAddModal(dayNumber);
            }}
            style={{ backgroundColor: '#4f46e5', color: '#ffffff' }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-white" />
            <span className="text-white">Add Activity</span>
          </button>
        )}
      </div>

      <SortableContext
        items={dayActivities.map((a) => a._id)}
        strategy={verticalListSortingStrategy}
      >
        {dayActivities.length > 0 ? (
          <div className="space-y-2.5">
            {dayActivities.map((act, index) => (
              <SortableActivityCard
                key={act._id}
                activity={act}
                index={index}
                totalInDay={dayActivities.length}
                dayNumbers={dayNumbers}
                isViewer={isViewer}
                currency={currency}
                categoryIcons={categoryIcons}
                categoryColors={categoryColors}
                onMoveStep={(activity, newPos) =>
                  onReorder(activity._id, activity.dayNumber, newPos)
                }
                onMoveToDay={handleMoveToDay}
                onEdit={onEditActivity}
                onDelete={onDeleteActivity}
              />
            ))}
          </div>
        ) : (
          <div
            className={`py-8 text-center border border-dashed rounded-xl space-y-2 transition-colors ${
              isOver ? 'border-indigo-400 bg-indigo-50/40' : 'border-stone-200'
            }`}
          >
            <p className="text-xs text-stone-500">
              {isViewer
                ? `No activities scheduled for Day ${dayNumber}.`
                : `No activities on Day ${dayNumber} yet. Drag an activity here or add one.`}
            </p>
            {!isViewer && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenAddModal(dayNumber);
                }}
                style={{ backgroundColor: '#4f46e5', color: '#ffffff' }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-white" />
                <span className="text-white">Add First Activity</span>
              </button>
            )}
          </div>
        )}
      </SortableContext>
    </div>
  );
}

export default function ItineraryDndBoard({
  dayNumbers,
  activities,
  selectedDay,
  onSelectDay,
  isViewer,
  currency = 'USD',
  onOpenAddModal,
  onReorder,
  onEditActivity,
  onDeleteActivity,
  categoryIcons,
  categoryColors,
  reorderError,
  onDismissReorderError
}) {
  const [activeId, setActiveId] = useState(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 }
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates
    })
  );

  const activeActivity = activeId ? activities.find((a) => a._id === activeId) : null;

  const handleDragStart = ({ active }) => {
    if (isViewer) return;
    setActiveId(active.id);
  };

  const handleDragEnd = ({ active, over }) => {
    setActiveId(null);
    if (isViewer || !over || !active) return;

    const moved = activities.find((a) => a._id === active.id);
    if (!moved) return;

    const overData = over.data?.current;
    if (overData?.type === 'day') {
      const targetDay = overData.dayNumber;
      const destSorted = activities
        .filter((a) => a.dayNumber === targetDay)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

      if (
        moved.dayNumber === targetDay &&
        destSorted[destSorted.length - 1]?._id === moved._id
      ) {
        return;
      }

      const destWithoutMoved = destSorted.filter((a) => a._id !== moved._id);
      onReorder(moved._id, targetDay, destWithoutMoved.length);
      return;
    }

    const overActivity = activities.find((a) => a._id === over.id);
    if (!overActivity || overActivity._id === moved._id) return;

    const targetDay = overActivity.dayNumber;
    if (moved.dayNumber === targetDay) {
      const daySorted = activities
        .filter((a) => a.dayNumber === targetDay)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const oldIndex = daySorted.findIndex((a) => a._id === moved._id);
      const newIndex = daySorted.findIndex((a) => a._id === overActivity._id);
      if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;
      onReorder(moved._id, targetDay, newIndex);
    } else {
      const destWithoutMoved = activities
        .filter((a) => a.dayNumber === targetDay && a._id !== moved._id)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const overIndex = destWithoutMoved.findIndex((a) => a._id === overActivity._id);
      const newPosition = overIndex >= 0 ? overIndex : destWithoutMoved.length;
      onReorder(moved._id, targetDay, newPosition);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="space-y-4">
        {/* Day Pills Bar (also drop targets for moving between days) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {dayNumbers.map((d) => (
            <DroppableDayPill
              key={d}
              dayNumber={d}
              count={activities.filter((a) => a.dayNumber === d).length}
              isSelected={selectedDay === d}
              isViewer={isViewer}
              onSelect={onSelectDay}
            />
          ))}
        </div>

        {reorderError && (
          <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-500" />
              <span>{reorderError}</span>
            </div>
            <button
              type="button"
              onClick={onDismissReorderError}
              className="text-rose-600 hover:underline font-semibold"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Day Cards */}
        <div className="space-y-4">
          {dayNumbers.map((d) => {
            const dayActs = activities
              .filter((a) => a.dayNumber === d)
              .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

            return (
              <DroppableDayCard
                key={d}
                dayNumber={d}
                dayActivities={dayActs}
                dayNumbers={dayNumbers}
                isSelected={selectedDay === d}
                isViewer={isViewer}
                currency={currency}
                onSelectDay={onSelectDay}
                onOpenAddModal={onOpenAddModal}
                onReorder={onReorder}
                onEditActivity={onEditActivity}
                onDeleteActivity={onDeleteActivity}
                categoryIcons={categoryIcons}
                categoryColors={categoryColors}
              />
            );
          })}
        </div>
      </div>

      <DragOverlay>
        {activeActivity ? (
          <div className="p-3.5 rounded-xl border-2 border-indigo-500 bg-white shadow-xl flex items-center gap-3 max-w-md">
            <GripVertical className="w-4 h-4 text-indigo-500 flex-shrink-0" />
            <span className="text-xs font-bold text-stone-700">
              {activeActivity.time || '10:00'}
            </span>
            <span className="text-sm font-bold text-stone-900 truncate">
              {activeActivity.title}
            </span>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
