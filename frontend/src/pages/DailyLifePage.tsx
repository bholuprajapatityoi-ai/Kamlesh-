import React, { useState } from 'react';
import {
  AlarmClock,
  CalendarDays,
  CheckSquare,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { useGolu } from '../context/GoluContext';

type DailySubTab = 'tasks' | 'reminders' | 'timetable' | 'notes';

function formatCountdown(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const DailyLifePage: React.FC = () => {
  const {
    tasks,
    addTask,
    toggleTask,
    deleteTask,
    reminders,
    addReminder,
    toggleReminder,
    deleteReminder,
    timetable,
    addTimetableEntry,
    deleteTimetableEntry,
    localNotes,
    addLocalNote,
    deleteLocalNote,
    timerRemainingSec,
    timerRunning,
    startTimer,
    pauseTimer,
    resetTimer,
  } = useGolu();

  const [subTab, setSubTab] = useState<DailySubTab>('tasks');

  // Task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');

  // Reminder form
  const [remTitle, setRemTitle] = useState('');
  const [remWhen, setRemWhen] = useState(() => {
    const dt = new Date(Date.now() + 3600_000);
    return dt.toISOString().slice(0, 16);
  });

  // Timetable form
  const [ttDay, setTtDay] = useState('Monday');
  const [ttStart, setTtStart] = useState('09:00');
  const [ttEnd, setTtEnd] = useState('10:00');
  const [ttSubject, setTtSubject] = useState('');
  const [ttLocation, setTtLocation] = useState('');

  // Local Note + Timer form
  const [noteInput, setNoteInput] = useState('');
  const [customMinutes, setCustomMinutes] = useState('5');

  return (
    <div className="space-y-4 pb-24">
      <div>
        <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
          Daily Life Assistant
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Manage tasks, reminders, timetable, local notes, and offline timers.
        </p>
      </div>

      {/* Sub-tabs */}
      <div className="grid grid-cols-4 gap-1.5 p-1 rounded-2xl bg-slate-200/70 dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800">
        {(
          [
            { id: 'tasks', label: 'Tasks' },
            { id: 'reminders', label: 'Remind' },
            { id: 'timetable', label: 'Schedule' },
            { id: 'notes', label: 'Notes/Timer' },
          ] as Array<{ id: DailySubTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`min-h-[40px] rounded-xl text-[11px] font-bold transition ${
              subTab === tab.id
                ? 'bg-white dark:bg-cyan-500 text-slate-900 dark:text-slate-950 shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TASKS */}
      {subTab === 'tasks' && (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!taskTitle.trim()) return;
              void addTask(taskTitle, taskPriority);
              setTaskTitle('');
            }}
            className="rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
          >
            <input
              type="text"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Add a new task..."
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            />
            <div className="flex items-center gap-2">
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH')}
                className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                <option value="LOW">Low Priority</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High Priority</option>
              </select>
              <button
                type="submit"
                className="flex-1 min-h-[42px] rounded-xl bg-blue-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Add Task
              </button>
            </div>
          </form>

          {tasks.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 text-center">
              No tasks yet. Add your first task above.
            </div>
          ) : (
            <div className="space-y-2">
              {tasks.map((task) => (
                <div
                  key={task.id}
                  className="rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex items-center gap-3"
                >
                  <button
                    type="button"
                    onClick={() => void toggleTask(task.id)}
                    aria-label="Toggle task complete"
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-cyan-500"
                  >
                    {task.is_completed ? (
                      <CheckSquare className="w-5 h-5 text-emerald-500" />
                    ) : (
                      <Square className="w-5 h-5" />
                    )}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div
                      className={`text-sm font-semibold truncate ${
                        task.is_completed
                          ? 'line-through text-slate-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {task.title}
                    </div>
                    <span className="text-[10px] font-bold uppercase text-amber-500">
                      {task.priority}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteTask(task.id)}
                    aria-label="Delete task"
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-rose-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* REMINDERS */}
      {subTab === 'reminders' && (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!remTitle.trim() || !remWhen) return;
              void addReminder(remTitle, remWhen);
              setRemTitle('');
            }}
            className="rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
          >
            <input
              type="text"
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              placeholder="Reminder title (e.g. Take medicine)"
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            />
            <input
              type="datetime-local"
              value={remWhen}
              onChange={(e) => setRemWhen(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-cyan-500 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Save Reminder
            </button>
          </form>

          {reminders.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 text-center">
              No reminders saved.
            </div>
          ) : (
            <div className="space-y-2">
              {reminders.map((rem) => (
                <div
                  key={rem.id}
                  className="rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex items-center gap-3"
                >
                  <button
                    type="button"
                    onClick={() => void toggleReminder(rem.id)}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-cyan-500"
                  >
                    {rem.is_completed ? (
                      <CheckSquare className="w-5 h-5 text-emerald-500" />
                    ) : (
                      <Square className="w-5 h-5" />
                    )}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div
                      className={`text-sm font-semibold truncate ${
                        rem.is_completed
                          ? 'line-through text-slate-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {rem.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {new Date(rem.remind_at).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteReminder(rem.id)}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-rose-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TIMETABLE */}
      {subTab === 'timetable' && (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!ttSubject.trim()) return;
              void addTimetableEntry({
                day_of_week: ttDay,
                start_time: ttStart,
                end_time: ttEnd,
                subject_or_activity: ttSubject.trim(),
                location: ttLocation.trim(),
              });
              setTtSubject('');
              setTtLocation('');
            }}
            className="rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
          >
            <div className="grid grid-cols-3 gap-2">
              <select
                value={ttDay}
                onChange={(e) => setTtDay(e.target.value)}
                className="min-h-[42px] px-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              >
                {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(
                  (d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  )
                )}
              </select>
              <input
                type="time"
                value={ttStart}
                onChange={(e) => setTtStart(e.target.value)}
                className="min-h-[42px] px-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
              <input
                type="time"
                value={ttEnd}
                onChange={(e) => setTtEnd(e.target.value)}
                className="min-h-[42px] px-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <input
              type="text"
              value={ttSubject}
              onChange={(e) => setTtSubject(e.target.value)}
              placeholder="Activity or class name"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={ttLocation}
              onChange={(e) => setTtLocation(e.target.value)}
              placeholder="Location (optional)"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-indigo-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <CalendarDays className="w-4 h-4" />
              Add Schedule Slot
            </button>
          </form>

          {timetable.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 text-center">
              Timetable is empty.
            </div>
          ) : (
            <div className="space-y-2">
              {timetable.map((slot) => (
                <div
                  key={slot.id}
                  className="rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-bold text-cyan-500">
                      {slot.day_of_week} • {slot.start_time} - {slot.end_time}
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {slot.subject_or_activity}
                    </div>
                    {slot.location && (
                      <div className="text-[11px] text-slate-500">{slot.location}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteTimetableEntry(slot.id)}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-rose-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* LOCAL NOTES & TIMER */}
      {subTab === 'notes' && (
        <div className="space-y-4">
          {/* Countdown Timer */}
          <section className="rounded-3xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <AlarmClock className="w-4 h-4 text-amber-400" />
                Offline Countdown Timer
              </div>
              <span className="text-2xl font-black font-mono text-cyan-500">
                {formatCountdown(timerRemainingSec)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={180}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(e.target.value)}
                className="w-20 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-center text-slate-900 dark:text-white"
              />
              <span className="text-xs text-slate-500">min</span>
              <button
                type="button"
                onClick={() => startTimer(Math.max(1, Number(customMinutes) || 1) * 60)}
                className="flex-1 min-h-[42px] rounded-xl bg-amber-500 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1"
              >
                <Play className="w-3.5 h-3.5" />
                Start
              </button>
              {timerRemainingSec > 0 && (
                <>
                  <button
                    type="button"
                    onClick={pauseTimer}
                    aria-label="Pause or resume timer"
                    className="w-10 h-10 rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200"
                  >
                    {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={resetTimer}
                    aria-label="Reset timer"
                    className="w-10 h-10 rounded-xl border border-rose-500/30 flex items-center justify-center text-rose-500"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </section>

          {/* Local Notes */}
          <section className="rounded-3xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <StickyNote className="w-4 h-4 text-pink-400" />
              Local Offline Notes
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!noteInput.trim()) return;
                void addLocalNote(noteInput);
                setNoteInput('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Write a quick offline note..."
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-pink-600 text-white text-xs font-bold"
              >
                Save
              </button>
            </form>

            {localNotes.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-2">No local notes yet.</p>
            ) : (
              <div className="space-y-2">
                {localNotes.map((note) => (
                  <div
                    key={note.id}
                    className="rounded-xl bg-slate-50 dark:bg-slate-900/70 px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="text-xs text-slate-800 dark:text-slate-100 break-words flex-1">
                      {note.content}
                    </span>
                    <button
                      type="button"
                      onClick={() => void deleteLocalNote(note.id)}
                      className="text-rose-500 p-1.5"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
