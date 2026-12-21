import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  ChartColumn,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Flame,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2,
} from "lucide-react";
import { Button, IconButton } from "../ui/Button";
import Select from "../ui/Select";
import { toast } from "../../lib/toast";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";
import {
  computeStreak,
  daysBetweenKeys,
  formatDayLabel,
  isDateKey,
  localDateKey,
  parseDateKey,
} from "../../lib/dates";

const DEFAULT_TASKS = [
  { id: "warmup", text: "Warm-up & stretches", minutes: 8, done: false, category: "warmup" },
  { id: "technique", text: "Technique drill", minutes: 12, done: false, category: "technique" },
  { id: "repertoire", text: "Repertoire / song study", minutes: 20, done: false, category: "repertoire" },
  { id: "ear", text: "Ear training or sight-reading", minutes: 10, done: false, category: "ear" },
];

const CATEGORIES = [
  { id: "warmup", label: "Warm-up" },
  { id: "technique", label: "Technique" },
  { id: "repertoire", label: "Repertoire" },
  { id: "ear", label: "Ear training" },
  { id: "theory", label: "Theory" },
  { id: "improv", label: "Improv" },
  { id: "other", label: "Other" },
];

const CATEGORY_LABEL = Object.fromEntries(
  CATEGORIES.map((category) => [category.id, category.label]),
);
const CATEGORY_IDS = new Set(CATEGORIES.map((category) => category.id));
const CATEGORY_OPTIONS = CATEGORIES.map((category) => ({
  value: category.id,
  label: category.label,
}));
const CATEGORY_COLOR = {
  warmup: "var(--teal)",
  technique: "var(--butter)",
  repertoire: "var(--peach)",
  ear: "var(--lavender)",
  theory: "var(--sage)",
  improv: "var(--clay)",
  other: "var(--muted-2)",
};

const HEAT_WEEKS = 13;
const MAX_SESSIONS = 300;

const safeCategory = (value) =>
  CATEGORY_IDS.has(value) ? value : "other";

const normalizeTasks = (value) => {
  if (!Array.isArray(value)) return null;
  return value
    .filter((task) => task && typeof task.text === "string")
    .map((task, index) => ({
      id: String(task.id || `task-${index}-${Date.now().toString(36)}`),
      text: task.text.slice(0, 120),
      minutes: Math.min(240, Math.max(1, Math.round(Number(task.minutes) || 5))),
      done: Boolean(task.done),
      category: safeCategory(task.category),
    }));
};

const normalizeSessions = (value) => {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (session) =>
        session &&
        Number.isFinite(Number(session.startedAt)) &&
        Number.isFinite(Number(session.endedAt)),
    )
    .map((session, index) => {
      const startedAt = Number(session.startedAt);
      const endedAt = Math.max(startedAt, Number(session.endedAt));
      const durationSec = Math.min(
        43200,
        Math.max(1, Math.round(Number(session.durationSec) || (endedAt - startedAt) / 1000)),
      );
      const date = isDateKey(session.date)
        ? session.date
        : localDateKey(new Date(startedAt));
      return {
        id: String(session.id || `session-${startedAt}-${index}`),
        startedAt,
        endedAt,
        durationSec,
        date,
        category: safeCategory(session.category),
      };
    })
    .slice(0, MAX_SESSIONS);
};

const normalizeActive = (value) => {
  if (!value || typeof value !== "object") return null;
  const startedAt = Number(value.startedAt);
  if (!Number.isFinite(startedAt) || startedAt <= 0) return null;
  return {
    startedAt: Math.min(startedAt, Date.now() + 60000),
    category: safeCategory(value.category),
  };
};

const formatDuration = (seconds) => {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) return `${safe}s`;
  const totalMinutes = Math.floor(safe / 60);
  const remSeconds = safe % 60;
  if (totalMinutes >= 60) {
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  if (totalMinutes < 10 && remSeconds >= 30) {
    return `${totalMinutes}m ${remSeconds}s`;
  }
  return `${totalMinutes}m`;
};

const formatClock = (seconds) => {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

const formatTotal = (minutes) => {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
};

const heatLevel = (seconds) => {
  if (seconds <= 0) return 0;
  if (seconds < 600) return 1;
  if (seconds < 1500) return 2;
  if (seconds < 2700) return 3;
  return 4;
};

const dayTitle = (key, seconds) => {
  const date = parseDateKey(key);
  if (!date) return key;
  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  const label = `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
  return seconds > 0
    ? `${label} — ${formatDuration(seconds)} logged`
    : `${label} — no practice logged`;
};

const formatStartTime = (timestamp) => {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};

const computeBestStreak = (dateKeys) => {
  const sorted = [...new Set((dateKeys || []).filter(isDateKey))].sort();
  let best = 0;
  let run = 0;
  let previous = null;
  for (const key of sorted) {
    if (previous && daysBetweenKeys(key, previous) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > best) best = run;
    previous = key;
  }
  return best;
};

export default function PracticePlanner({
  tasks: tasksProp,
  goalMinutes: goalProp,
  sessions: sessionsProp,
  activeSession: activeProp,
  onUpdateWidgetProps,
}) {
  const [tasks, setTasks] = useState(() => normalizeTasks(tasksProp) ?? DEFAULT_TASKS);
  const [goalMinutes, setGoalMinutes] = useState(() => {
    const value = Number(goalProp);
    return Number.isFinite(value) ? Math.min(600, Math.max(10, Math.round(value))) : 45;
  });
  const [sessions, setSessions] = useState(() => normalizeSessions(sessionsProp));
  const [activeSession, setActiveSession] = useState(() => normalizeActive(activeProp));
  const [sessionCategory, setSessionCategory] = useState(
    () => normalizeActive(activeProp)?.category || "technique",
  );
  const [now, setNow] = useState(() => Date.now());
  const [selectedDay, setSelectedDay] = useState(null);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftMinutes, setDraftMinutes] = useState(10);
  const [draftCategory, setDraftCategory] = useState("technique");
  const [filter, setFilter] = useState("all");
  const idRef = useRef(0);

  useEffect(() => {
    onUpdateWidgetProps?.({ tasks, goalMinutes, sessions, activeSession });
  }, [tasks, goalMinutes, sessions, activeSession, onUpdateWidgetProps]);

  useEffect(() => {
    if (!activeSession) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [activeSession]);

  const timerRunning = Boolean(activeSession);
  useWidgetActivity({ running: timerRunning, sound: false });

  const totalMinutes = useMemo(
    () => tasks.reduce((sum, task) => sum + task.minutes, 0),
    [tasks],
  );
  const doneMinutes = useMemo(
    () => tasks.reduce((sum, task) => sum + (task.done ? task.minutes : 0), 0),
    [tasks],
  );
  const doneCount = tasks.filter((task) => task.done).length;
  const goalPct = Math.min(100, Math.round((doneMinutes / Math.max(1, goalMinutes)) * 100));
  const visibleTasks = tasks.filter((task) => {
    if (filter === "active") return !task.done;
    if (filter === "done") return task.done;
    return true;
  });

  const todayKey = localDateKey();
  const elapsedSec = activeSession
    ? Math.max(0, Math.floor((now - activeSession.startedAt) / 1000))
    : 0;

  const sessionsByDate = useMemo(() => {
    const map = new Map();
    sessions.forEach((session) => {
      const existing = map.get(session.date) || {
        seconds: 0,
        count: 0,
        byCategory: {},
      };
      existing.seconds += session.durationSec;
      existing.count += 1;
      existing.byCategory[session.category] =
        (existing.byCategory[session.category] || 0) + session.durationSec;
      map.set(session.date, existing);
    });
    return map;
  }, [sessions]);

  const todaySeconds = sessionsByDate.get(todayKey)?.seconds || 0;
  const sessionDates = useMemo(() => [...sessionsByDate.keys()], [sessionsByDate]);
  const streak = useMemo(
    () => computeStreak(sessionDates, todayKey),
    [sessionDates, todayKey],
  );
  const bestStreak = useMemo(() => computeBestStreak(sessionDates), [sessionDates]);

  const heatmapWeeks = useMemo(() => {
    const today = parseDateKey(todayKey) || new Date();
    const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const endOfWeek = new Date(end);
    endOfWeek.setDate(end.getDate() + (6 - end.getDay()));
    const start = new Date(endOfWeek);
    start.setDate(endOfWeek.getDate() - (HEAT_WEEKS * 7 - 1));
    const weeks = [];
    const cursor = new Date(start);
    for (let week = 0; week < HEAT_WEEKS; week += 1) {
      const days = [];
      for (let day = 0; day < 7; day += 1) {
        const key = localDateKey(cursor);
        const entry = sessionsByDate.get(key);
        days.push({
          key,
          dayNumber: cursor.getDate(),
          seconds: entry?.seconds || 0,
          count: entry?.count || 0,
          level: heatLevel(entry?.seconds || 0),
          future: cursor.getTime() > end.getTime(),
          today: key === todayKey,
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push(days);
    }
    return weeks;
  }, [sessionsByDate, todayKey]);

  const categoryTotals = useMemo(() => {
    const totals = {};
    let grandTotal = 0;
    sessions.forEach((session) => {
      totals[session.category] = (totals[session.category] || 0) + session.durationSec;
      grandTotal += session.durationSec;
    });
    return {
      total: grandTotal,
      rows: CATEGORIES.map((category) => {
        const seconds = totals[category.id] || 0;
        return {
          ...category,
          seconds,
          pct: grandTotal > 0 ? Math.round((seconds / grandTotal) * 100) : 0,
        };
      })
        .filter((row) => row.seconds > 0)
        .sort((a, b) => b.seconds - a.seconds),
    };
  }, [sessions]);

  const sortedSessions = useMemo(
    () => [...sessions].sort((a, b) => b.startedAt - a.startedAt),
    [sessions],
  );
  const filteredSessions = useMemo(
    () =>
      selectedDay
        ? sortedSessions.filter((session) => session.date === selectedDay)
        : sortedSessions,
    [sortedSessions, selectedDay],
  );
  const visibleSessions = historyExpanded
    ? filteredSessions
    : filteredSessions.slice(0, 6);

  const addTask = (event) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    idRef.current += 1;
    setTasks((prev) => [
      ...prev,
      {
        id: `task-${Date.now().toString(36)}-${idRef.current}`,
        text,
        minutes: Math.min(240, Math.max(1, Math.round(Number(draftMinutes) || 5))),
        done: false,
        category: draftCategory,
      },
    ]);
    setDraft("");
    setDraftMinutes(10);
  };

  const toggleTask = (id) => {
    setTasks((prev) =>
      prev.map((task) => (task.id === id ? { ...task, done: !task.done } : task)),
    );
  };

  const removeTask = (id) => {
    setTasks((prev) => prev.filter((task) => task.id !== id));
  };

  const resetChecks = () => {
    setTasks((prev) => prev.map((task) => ({ ...task, done: false })));
    toast("Checklist reset for a new session");
  };

  const clearDone = () => {
    setTasks((prev) => prev.filter((task) => !task.done));
  };

  const startSession = () => {
    if (activeSession) return;
    const startedAt = Date.now();
    setActiveSession({ startedAt, category: sessionCategory });
    setNow(startedAt);
    toast(`Focus timer started · ${CATEGORY_LABEL[sessionCategory]}`);
  };

  const stopSession = () => {
    if (!activeSession) return;
    const endedAt = Date.now();
    const durationSec = Math.min(
      43200,
      Math.max(1, Math.round((endedAt - activeSession.startedAt) / 1000)),
    );
    const session = {
      id: `session-${endedAt.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      startedAt: activeSession.startedAt,
      endedAt,
      durationSec,
      date: localDateKey(new Date(activeSession.startedAt)),
      category: activeSession.category,
    };
    setSessions((prev) => [session, ...prev].slice(0, MAX_SESSIONS));
    setSessionCategory(activeSession.category);
    setActiveSession(null);
    setSelectedDay(null);
    toast(`Logged ${formatDuration(durationSec)} · ${CATEGORY_LABEL[session.category]}`);
  };

  const discardSession = () => {
    setActiveSession(null);
    toast("Focus session discarded");
  };

  const removeSession = (id) => {
    setSessions((prev) => prev.filter((session) => session.id !== id));
    toast("Practice session removed");
  };

  return (
    <div className="w-body plan-wrap">
      <div className="plan-hero">
        <div className="w-between">
          <span className="plan-kicker">Session goal</span>
          <span className="plan-pct">{goalPct}%</span>
        </div>
        <div className="plan-hero-row">
          <strong>{formatTotal(doneMinutes)}</strong>
          <span>of {formatTotal(goalMinutes)} goal</span>
        </div>
        <div className="plan-bar" aria-hidden="true">
          <div style={{ width: `${goalPct}%` }} />
        </div>
        <div className="plan-meta">
          <span>
            <CheckCircle2 size={12} /> {doneCount}/{tasks.length} done
          </span>
          <span>Planned: {formatTotal(totalMinutes)}</span>
          <span>
            <Clock size={12} /> {formatDuration(todaySeconds)} today
          </span>
        </div>
      </div>

      <div className="w-between" style={{ gap: 6 }}>
        <span className="mpl-label" style={{ marginBottom: 0 }}>
          Daily goal
        </span>
        <div className="w-row" style={{ gap: 4, flexWrap: "wrap" }}>
          {[30, 45, 60, 90].map((value) => (
            <button
              key={value}
              type="button"
              className={`w-chip sm ${goalMinutes === value ? "on" : ""}`}
              onClick={() => setGoalMinutes(value)}
              aria-pressed={goalMinutes === value}
            >
              {value}m
            </button>
          ))}
        </div>
      </div>

      <div className={`plan-timer ${timerRunning ? "running" : ""}`}>
        {activeSession ? (
          <>
            <div className="plan-timer-top">
              <span className="plan-timer-kicker">
                <span className="plan-live-dot" aria-hidden="true" />
                Recording · {CATEGORY_LABEL[activeSession.category]}
              </span>
              <span className="w-badge">Started {formatStartTime(activeSession.startedAt)}</span>
            </div>
            <div className="plan-timer-display" aria-live="off">
              {formatClock(elapsedSec)}
            </div>
            <div className="plan-timer-actions">
              <Button variant="primary" size="sm" grow onClick={stopSession}>
                <Square size={13} />
                Stop &amp; log
              </Button>
              <IconButton
                xs
                variant="ghost danger"
                label="Discard session"
                onClick={discardSession}
              >
                <Trash2 size={14} />
              </IconButton>
            </div>
          </>
        ) : (
          <>
            <div className="plan-timer-top">
              <span className="plan-timer-kicker">
                <Clock size={12} /> Focus timer
              </span>
              <span className="w-badge">{formatDuration(todaySeconds)} logged today</span>
            </div>
            <div className="plan-timer-setup">
              <div className="mpl-field plan-timer-field">
                <span className="mpl-label">Category</span>
                <Select
                  value={sessionCategory}
                  onChange={setSessionCategory}
                  options={CATEGORY_OPTIONS}
                  ariaLabel="Session category"
                  size="sm"
                />
              </div>
              <Button variant="primary" size="sm" onClick={startSession}>
                <Play size={13} />
                Start session
              </Button>
            </div>
          </>
        )}
      </div>

      <form className="plan-add" onSubmit={addTask}>
        <input
          className="mpl-input"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Add a focus for this session…"
          aria-label="New practice task"
          maxLength={120}
        />
        <div className="plan-add-row">
          <label className="plan-minutes">
            <input
              className="mpl-input"
              type="number"
              min={1}
              max={240}
              value={draftMinutes}
              onChange={(event) => setDraftMinutes(Number(event.target.value) || 1)}
              aria-label="Task minutes"
            />
            <span>min</span>
          </label>
          <div className="plan-task-cat">
            <Select
              value={draftCategory}
              onChange={setDraftCategory}
              options={CATEGORY_OPTIONS}
              ariaLabel="Task category"
              size="sm"
            />
          </div>
          <Button type="submit" variant="primary" size="sm" disabled={!draft.trim()}>
            <Plus size={15} />
            Add
          </Button>
        </div>
      </form>

      <div className="w-between" style={{ gap: 6, flexWrap: "wrap" }}>
        <div className="mpl-seg sm plan-filter" role="group" aria-label="Filter tasks">
          {[
            ["all", "All"],
            ["active", "To do"],
            ["done", "Done"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={filter === value ? "on" : ""}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="w-row" style={{ gap: 5 }}>
          <button type="button" className="w-chip sm" onClick={resetChecks} disabled={doneCount === 0}>
            <RotateCcw size={12} />
            Reset
          </button>
          {doneCount > 0 ? (
            <button type="button" className="w-chip sm" onClick={clearDone}>
              <Trash2 size={12} />
              Clear done
            </button>
          ) : null}
        </div>
      </div>

      {visibleTasks.length === 0 ? (
        <div className="w-empty">
          {tasks.length === 0 ? "Add your first practice focus above." : "Nothing here yet."}
        </div>
      ) : (
        <div className="plan-list">
          {visibleTasks.map((task) => (
            <div key={task.id} className={`plan-item ${task.done ? "done" : ""}`}>
              <button
                type="button"
                className="plan-check"
                aria-label={task.done ? `Mark ${task.text} as not done` : `Mark ${task.text} as done`}
                aria-pressed={task.done}
                onClick={() => toggleTask(task.id)}
              >
                {task.done ? <Check size={14} strokeWidth={3} /> : <Circle size={4} strokeWidth={0} />}
              </button>
              <button type="button" className="plan-text" onClick={() => toggleTask(task.id)}>
                {task.text}
              </button>
              <span
                className="plan-task-cat-dot"
                style={{ background: CATEGORY_COLOR[task.category] || CATEGORY_COLOR.other }}
                title={CATEGORY_LABEL[task.category] || "Other"}
              />
              <span className="plan-task-min">{task.minutes}m</span>
              <IconButton
                xs
                variant="ghost danger"
                label={`Remove ${task.text}`}
                onClick={() => removeTask(task.id)}
              >
                <Trash2 size={13} />
              </IconButton>
            </div>
          ))}
        </div>
      )}

      <div className="plan-panel plan-cal-panel">
        <div className="plan-panel-head">
          <span className="w-panel-title">
            <CalendarDays size={13} /> Practice calendar
          </span>
          <span className="plan-streak-chip" title="Consecutive days with a logged session">
            <Flame size={12} />
            {streak}d
            {bestStreak > streak ? <em>best {bestStreak}d</em> : null}
          </span>
        </div>
        <div className="plan-heat-wrap">
          <div className="plan-heat-days" aria-hidden="true">
            {["S", "M", "T", "W", "T", "F", "S"].map((label, index) => (
              <span key={`${label}-${index}`}>{label}</span>
            ))}
          </div>
          <div className="plan-heat-grid" role="group" aria-label="Practice heatmap, last 13 weeks">
            {heatmapWeeks.map((week, weekIndex) =>
              week.map((day, dayIndex) => {
                if (day.future) {
                  return (
                    <span
                      key={day.key}
                      className="plan-heat-cell empty"
                      aria-hidden="true"
                    />
                  );
                }
                const selected = selectedDay === day.key;
                return (
                  <button
                    key={day.key}
                    type="button"
                    className={[
                      "plan-heat-cell",
                      `level-${day.level}`,
                      day.today ? "today" : "",
                      selected ? "selected" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    title={dayTitle(day.key, day.seconds)}
                    aria-label={dayTitle(day.key, day.seconds)}
                    aria-pressed={selected}
                    onClick={() =>
                      setSelectedDay((prev) => (prev === day.key ? null : day.key))
                    }
                    data-week={weekIndex}
                    data-day={dayIndex}
                  />
                );
              }),
            )}
          </div>
        </div>
        <div className="plan-heat-legend">
          <span>Last 13 weeks</span>
          <span className="plan-heat-scale" aria-hidden="true">
            Less
            <i className="level-0" />
            <i className="level-1" />
            <i className="level-2" />
            <i className="level-3" />
            <i className="level-4" />
            More
          </span>
        </div>
      </div>

      <div className="plan-panel plan-cat-panel">
        <div className="plan-panel-head">
          <span className="w-panel-title">
            <ChartColumn size={13} /> Time by category
          </span>
          <span className="w-badge">
            {categoryTotals.total > 0 ? formatDuration(categoryTotals.total) : "0m"} total
          </span>
        </div>
        {categoryTotals.rows.length === 0 ? (
          <div className="w-help">
            Start a focus session to see how your practice time splits across categories.
          </div>
        ) : (
          <div className="plan-cat-list">
            {categoryTotals.rows.map((row) => (
              <div key={row.id} className="plan-cat-row">
                <div className="plan-cat-head">
                  <span className="plan-cat-label">
                    <i style={{ background: CATEGORY_COLOR[row.id] }} />
                    {row.label}
                  </span>
                  <span className="plan-cat-value">
                    {formatDuration(row.seconds)} · {row.pct}%
                  </span>
                </div>
                <div className="plan-cat-track" aria-hidden="true">
                  <div
                    style={{
                      width: `${Math.max(4, row.pct)}%`,
                      background: CATEGORY_COLOR[row.id],
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="plan-panel plan-history-panel">
        <div className="plan-panel-head">
          <span className="w-panel-title">
            <Clock size={13} /> Session history
          </span>
          <div className="w-row" style={{ gap: 5 }}>
            {selectedDay ? (
              <button
                type="button"
                className="w-chip sm on"
                onClick={() => setSelectedDay(null)}
                title="Clear day filter"
              >
                {formatDayLabel(selectedDay, todayKey)}
              </button>
            ) : (
              <span className="w-badge">{sessions.length} logged</span>
            )}
          </div>
        </div>
        {visibleSessions.length === 0 ? (
          <div className="w-empty">
            {selectedDay
              ? "No sessions logged on this day."
              : "No sessions yet — run the focus timer to log your first practice."}
          </div>
        ) : (
          <div className="plan-history-list">
            {visibleSessions.map((session) => (
              <div key={session.id} className="plan-history-item">
                <span
                  className="plan-history-dot"
                  style={{ background: CATEGORY_COLOR[session.category] || CATEGORY_COLOR.other }}
                  aria-hidden="true"
                />
                <div className="plan-history-main">
                  <span className="plan-history-cat">
                    {CATEGORY_LABEL[session.category] || "Other"}
                  </span>
                  <span className="plan-history-when">
                    {formatDayLabel(session.date, todayKey)} · {formatStartTime(session.startedAt)}
                  </span>
                </div>
                <span className="plan-history-dur">{formatDuration(session.durationSec)}</span>
                <IconButton
                  xs
                  variant="ghost danger"
                  label={`Remove ${CATEGORY_LABEL[session.category] || "practice"} session`}
                  onClick={() => removeSession(session.id)}
                >
                  <Trash2 size={13} />
                </IconButton>
              </div>
            ))}
          </div>
        )}
        {filteredSessions.length > 6 ? (
          <button
            type="button"
            className="w-chip sm plan-history-toggle"
            onClick={() => setHistoryExpanded((prev) => !prev)}
          >
            {historyExpanded
              ? "Show recent only"
              : `Show all ${filteredSessions.length} sessions`}
          </button>
        ) : null}
      </div>
    </div>
  );
}
