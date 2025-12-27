"use client";

// ... existing code ...
import * as React from "react";
import type { Session, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import type { Tables } from "@/database.types";

// ... existing code ...
type HabitRow = Tables<"habits">;
type CompletionRow = Tables<"habit_completions">;
type PrefRow = Tables<"user_preferences">;

type Weekday = "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun";
type Frequency =
  | { kind: "daily" }
  | { kind: "weekly"; days: Weekday[] };

type HabitStatus = "active" | "paused" | "archived";

type Habit = {
  id: string;
  name: string;
  notes: string;
  frequency: Frequency;
  status: HabitStatus;
  createdAt: string; // ISO (from DB created_at)
};

// ... existing code ...
type CompletionsByHabit = Record<string, Record<string, boolean>>; // habitId -> yyyy-mm-dd -> done

const WEEKDAYS: Weekday[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function weekdayToInt(d: Weekday): number {
  // 1=Mon ... 7=Sun
  return WEEKDAYS.indexOf(d) + 1;
}
function intToWeekday(n: number): Weekday {
  const idx = Math.min(Math.max(n - 1, 0), 6);
  return WEEKDAYS[idx] ?? "Mon";
}
function dayOfWeekInt(date: Date): number {
  // JS: 0=Sun..6=Sat -> 1=Mon..7=Sun
  return ((date.getDay() + 6) % 7) + 1;
}

function rowToHabit(r: HabitRow): Habit {
  const kind = r.frequency_kind === "weekly" ? "weekly" : "daily";
  const days =
    kind === "weekly"
      ? (r.frequency_days ?? []).map((n) => intToWeekday(Number(n)))
      : [];
  return {
    id: r.id,
    name: r.name,
    notes: r.notes ?? "",
    frequency: kind === "weekly" ? { kind: "weekly", days } : { kind: "daily" },
    status: (r.status as HabitStatus) ?? "active",
    createdAt: r.created_at,
  };
}

function isDueOnDate(habit: Habit, date: Date) {
  if (habit.status !== "active") return false;
  if (habit.frequency.kind === "daily") return true;

  const dow = dayOfWeekInt(date);
  const dueInts = habit.frequency.days.map(weekdayToInt);
  return dueInts.includes(dow);
}

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function parseISODate(isoDay: string) {
  const [y, m, d] = isoDay.split("-").map((x) => Number(x));
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

function computeStreaks(
  habit: Habit,
  completionByDay: Record<string, boolean> | undefined,
  today: Date
) {
  const todayDay = startOfDay(today);
  const habitStart = startOfDay(new Date(habit.createdAt));

  // Longest streak (scan forward through due-days only)
  let run = 0;
  let longest = 0;

  for (let d = new Date(habitStart); d <= todayDay; d.setDate(d.getDate() + 1)) {
    if (!isDueOnDate(habit, d)) continue;
    const key = formatISODate(d);
    if (completionByDay?.[key]) {
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 0;
    }
  }

  // Current streak (scan backward through due-days only)
  let current = 0;
  for (let d = new Date(todayDay); d >= habitStart; d.setDate(d.getDate() - 1)) {
    if (!isDueOnDate(habit, d)) continue;
    const key = formatISODate(d);
    if (completionByDay?.[key]) current += 1;
    else break;
  }

  return { current, longest };
}

// ... existing code ...
function formatISODate(d: Date) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function formatNiceDate(d: Date) {
  return d.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

function getLastNDates(base: Date, n: number) {
  const out: string[] = [];
  const d = new Date(base);
  for (let i = n - 1; i >= 0; i--) {
    const x = new Date(d);
    x.setDate(d.getDate() - i);
    out.push(formatISODate(x));
  }
  return out;
}

function isDueToday(habit: Habit, today: Date) {
  if (habit.status !== "active") return false;
  if (habit.frequency.kind === "daily") return true;

  const todayInt = dayOfWeekInt(today);
  const dueInts = habit.frequency.days.map(weekdayToInt);
  return dueInts.includes(todayInt);
}

function frequencyLabel(f: Frequency) {
  if (f.kind === "daily") return "Daily";
  return `Weekly • ${f.days.join(", ")}`;
}

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

const LS_KEY = "habit-tracker-ui:v1";

type PersistedState = {
  habits: Habit[];
  completions: CompletionsByHabit;
};

function safeParseState(raw: string | null): PersistedState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PersistedState;
    if (!parsed || !Array.isArray(parsed.habits) || typeof parsed.completions !== "object") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function buildSampleState(): { habits: Habit[]; completions: CompletionsByHabit } {
  const now = new Date().toISOString();
  const h1: Habit = {
    id: "sample-1",
    name: "10-minute walk",
    notes: "Gentle movement. Any pace counts.",
    frequency: { kind: "daily" },
    status: "active",
    createdAt: now,
  };
  const h2: Habit = {
    id: "sample-2",
    name: "Read 5 pages",
    notes: "Fiction or non-fiction.",
    frequency: { kind: "weekly", days: ["Mon", "Wed", "Fri"] },
    status: "active",
    createdAt: now,
  };
  return { habits: [h1, h2], completions: {} };
}

function Button({
  variant = "primary",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
}) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent disabled:opacity-50 disabled:cursor-not-allowed";
  const styles: Record<NonNullable<typeof variant>, string> = {
    primary:
      "bg-slate-900 text-white hover:bg-slate-800 focus-visible:ring-slate-900",
    secondary:
      "bg-white/10 text-slate-100 hover:bg-white/15 focus-visible:ring-white/40 ring-1 ring-white/15",
    ghost:
      "bg-transparent text-slate-200 hover:bg-white/10 focus-visible:ring-white/30",
    danger:
      "bg-rose-600 text-white hover:bg-rose-500 focus-visible:ring-rose-600",
  };

  return <button className={cx(base, styles[variant], className)} {...props} />;
}

function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cx(
        "w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-slate-100 ring-1 ring-white/15 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-white/30",
        className
      )}
      {...props}
    />
  );
}

function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cx(
        "w-full resize-none rounded-xl bg-white/10 px-3 py-2 text-sm text-slate-100 ring-1 ring-white/15 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-white/30",
        className
      )}
      {...props}
    />
  );
}

function Panel({
  title,
  subtitle,
  right,
  children,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl bg-white/5 ring-1 ring-white/10 backdrop-blur-xl">
      <div className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-white">{title}</h2>
          {subtitle ? (
            <p className="mt-1 text-sm text-slate-300">{subtitle}</p>
          ) : null}
        </div>
        {right}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Modal({
  open,
  title,
  description,
  children,
  onClose,
}: {
  open: boolean;
  title: string;
  description?: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    if (open) window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50">
      <div
        className="absolute inset-0 bg-slate-950/60"
        onMouseDown={onClose}
      />
      <div className="absolute inset-0 flex items-end justify-center p-4 sm:items-center">
        <div
          className="w-full max-w-xl rounded-3xl bg-slate-900/70 ring-1 ring-white/15 backdrop-blur-xl"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
            <div>
              <h3 className="text-base font-semibold text-white">{title}</h3>
              {description ? (
                <p className="mt-1 text-sm text-slate-300">{description}</p>
              ) : null}
            </div>
            <Button variant="ghost" onClick={onClose} aria-label="Close modal">
              Close
            </Button>
          </div>
          <div className="p-5">{children}</div>
        </div>
      </div>
    </div>
  );
}

function reminderTitle(tone: "gentle" | "neutral" | "cheerful") {
  if (tone === "cheerful") return "A quick boost ✨";
  if (tone === "neutral") return "Habit reminder";
  return "A gentle nudge";
}

function reminderBody(params: {
  tone: "gentle" | "neutral" | "cheerful";
  dueCount: number;
  doneCount: number;
}) {
  const { tone, dueCount, doneCount } = params;

  if (dueCount === 0) {
    if (tone === "cheerful") return "Nothing due right now. Enjoy the breather.";
    if (tone === "neutral") return "No habits due right now.";
    return "No habits due right now. Rest is allowed.";
  }

  const remaining = Math.max(dueCount - doneCount, 0);

  if (remaining === 0) {
    if (tone === "cheerful") return "You're all caught up for today. Nice work!";
    if (tone === "neutral") return "All due habits completed for today.";
    return "You've done what you planned for today. That counts.";
  }

  if (tone === "cheerful") return `${remaining} left today — you've got this. Tiny steps are wins.`;
  if (tone === "neutral") return `${remaining} habit${remaining === 1 ? "" : "s"} left for today.`;
  return `${remaining} left today. If energy is low, make it smaller — just start.`;
}

function msUntilNextTime(timeHHMM: string, now: Date) {
  const [hhRaw, mmRaw] = timeHHMM.split(":");
  const hh = Number(hhRaw ?? 0);
  const mm = Number(mmRaw ?? 0);

  const target = new Date(now);
  target.setHours(hh, mm, 0, 0);

  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime() - now.getTime();
}

export default function Home() {
  const [supabase, setSupabase] =
    React.useState<ReturnType<typeof createClient> | null>(null);

  const [ready, setReady] = React.useState(false);
  const [today, setToday] = React.useState<Date | null>(null);

  const [session, setSession] = React.useState<Session | null>(null);
  const [user, setUser] = React.useState<User | null>(null);

  const sample = React.useMemo(() => buildSampleState(), []);
  const [habits, setHabits] = React.useState<Habit[]>(() => sample.habits);
  const [completions, setCompletions] = React.useState<CompletionsByHabit>(() => sample.completions);

  const [prefs, setPrefs] = React.useState<{
    reminder_enabled: boolean;
    reminder_time: string; // HH:MM
    reminder_tone: "gentle" | "neutral" | "cheerful";
  } | null>(null);

  const [authEmail, setAuthEmail] = React.useState("");
  const [authMsg, setAuthMsg] = React.useState<string | null>(null);

  const [notifyPermission, setNotifyPermission] = React.useState<
    "default" | "denied" | "granted" | "unsupported"
  >("default");

  const reminderTimeoutRef = React.useRef<number | null>(null);
  const snoozeTimeoutRef = React.useRef<number | null>(null);

  const [reminderOpen, setReminderOpen] = React.useState(false);
  const [reminderText, setReminderText] = React.useState<string>("");

  React.useEffect(() => {
    setToday(new Date());
    setReady(true);
    setSupabase(createClient());
  }, []);

  React.useEffect(() => {
    if (typeof window === "undefined") return;

    if (!("Notification" in window)) {
      setNotifyPermission("unsupported");
      return;
    }
    setNotifyPermission(Notification.permission);
  }, []);

  React.useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setUser(data.session?.user ?? null);
    });

    const { data: sub } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession);
        setUser(nextSession?.user ?? null);
      }
    );

    return () => {
      sub.subscription.unsubscribe();
    };
  }, [supabase]);

  const todayKey = React.useMemo(() => (today ? formatISODate(today) : null), [today]);
  const last7 = React.useMemo(() => (today ? getLastNDates(today, 7) : []), [today]);
  const last28 = React.useMemo(
    () => (today ? getLastNDates(today, 28) : []),
    [today]
  );

  const streakByHabitId = React.useMemo(() => {
    if (!today) return {} as Record<string, { current: number; longest: number }>;
    const out: Record<string, { current: number; longest: number }> = {};
    for (const h of habits) {
      out[h.id] = computeStreaks(h, completions[h.id], today);
    }
    return out;
  }, [habits, completions, today]);

  const computeTodayStats = React.useCallback(
    (when: Date) => {
      const key = formatISODate(when);
      const due = habits.filter((h) => isDueOnDate(h, when) && h.status !== "archived");
      const done = due.reduce((acc, h) => acc + (completions[h.id]?.[key] ? 1 : 0), 0);
      return { dueCount: due.length, doneCount: done };
    },
    [habits, completions]
  );

  const loadFromDb = React.useCallback(async () => {
    if (!supabase || !user || !today) return;

    const since = new Date(today);
    since.setDate(today.getDate() - 30);
    const sinceKey = formatISODate(since);
    const untilKey = formatISODate(today);

    const [habitsRes, completionsRes, prefsRes] = await Promise.all([
      supabase
        .from("habits")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("habit_completions")
        .select("*")
        .gte("day", sinceKey)
        .lte("day", untilKey),
      supabase.from("user_preferences").select("*").maybeSingle(),
    ]);

    if (!habitsRes.error && habitsRes.data) {
      setHabits(habitsRes.data.map(rowToHabit));
    }

    if (!completionsRes.error && completionsRes.data) {
      const map: CompletionsByHabit = {};
      for (const c of completionsRes.data as CompletionRow[]) {
        const day = String(c.day); // YYYY-MM-DD
        if (!map[c.habit_id]) map[c.habit_id] = {};
        map[c.habit_id]![day] = true;
      }
      setCompletions(map);
    } else {
      setCompletions({});
    }

    if (!prefsRes.error) {
      const p = prefsRes.data as PrefRow | null;
      if (p) {
        setPrefs({
          reminder_enabled: Boolean(p.reminder_enabled),
          reminder_time: String(p.reminder_time).slice(0, 5),
          reminder_tone: (p.reminder_tone as "gentle" | "neutral" | "cheerful") ?? "gentle",
        });
      } else {
        setPrefs({
          reminder_enabled: false,
          reminder_time: "09:00",
          reminder_tone: "gentle",
        });
      }
    }
  }, [supabase, user, today]);

  React.useEffect(() => {
    if (!ready) return;
    if (!user) {
      // logged out: keep demo data, don't persist
      setHabits(sample.habits);
      setCompletions(sample.completions);
      setPrefs(null);
      return;
    }
    void loadFromDb();
  }, [ready, user, loadFromDb, sample.habits, sample.completions]);

  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);

  const editingHabit = React.useMemo(
    () => habits.find((h) => h.id === editingId) ?? null,
    [habits, editingId]
  );

  const [formName, setFormName] = React.useState("");
  const [formNotes, setFormNotes] = React.useState("");
  const [formFreqKind, setFormFreqKind] = React.useState<Frequency["kind"]>("daily");
  const [formDays, setFormDays] = React.useState<Weekday[]>(["Mon", "Wed", "Fri"]);
  const [formStatus, setFormStatus] = React.useState<HabitStatus>("active");

  React.useEffect(() => {
    if (!modalOpen) return;

    if (editingHabit) {
      setFormName(editingHabit.name);
      setFormNotes(editingHabit.notes);
      setFormFreqKind(editingHabit.frequency.kind);
      setFormDays(editingHabit.frequency.kind === "weekly" ? editingHabit.frequency.days : ["Mon", "Wed", "Fri"]);
      setFormStatus(editingHabit.status);
    } else {
      setFormName("");
      setFormNotes("");
      setFormFreqKind("daily");
      setFormDays(["Mon", "Wed", "Fri"]);
      setFormStatus("active");
    }
  }, [modalOpen, editingHabit]);

  const dueToday = React.useMemo(() => {
    if (!today) return [];
    return habits.filter((h) => isDueToday(h, today) && h.status !== "archived");
  }, [habits, today]);

  const completedTodayCount = React.useMemo(() => {
    if (!todayKey) return 0;
    return dueToday.reduce((acc, h) => {
      const done = Boolean(completions[h.id]?.[todayKey]);
      return acc + (done ? 1 : 0);
    }, 0);
  }, [dueToday, completions, todayKey]);

  function openCreate() {
    setEditingId(null);
    setModalOpen(true);
  }

  function openEdit(id: string) {
    setEditingId(id);
    setModalOpen(true);
  }

  function toggleDay(day: Weekday) {
    setFormDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  }

  async function saveHabit() {
    const name = formName.trim();
    if (!name) return;

    const freq: Frequency =
      formFreqKind === "daily"
        ? { kind: "daily" }
        : {
            kind: "weekly",
            days: [...new Set(formDays)].sort(
              (a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b)
            ),
          };

    // Local demo mode (not logged in)
    if (!user) {
      setHabits((prev) => {
        if (editingHabit) {
          return prev.map((h) =>
            h.id === editingHabit.id
              ? { ...h, name, notes: formNotes.trim(), frequency: freq, status: formStatus }
              : h
          );
        }
        const id =
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `h_${Math.random().toString(16).slice(2)}`;
        const next: Habit = {
          id,
          name,
          notes: formNotes.trim(),
          frequency: freq,
          status: formStatus,
          createdAt: new Date().toISOString(),
        };
        return [next, ...prev];
      });
      setModalOpen(false);
      return;
    }

    if (!supabase) return;

    const payload = {
      name,
      notes: formNotes.trim(),
      frequency_kind: freq.kind,
      frequency_days: freq.kind === "weekly" ? freq.days.map(weekdayToInt) : null,
      status: formStatus,
    } as const;

    if (editingHabit) {
      const { error } = await supabase.from("habits").update(payload).eq("id", editingHabit.id);
      if (!error) {
        setHabits((prev) =>
          prev.map((h) =>
            h.id === editingHabit.id
              ? { ...h, ...payload, frequency: freq } // keep UI model in sync
              : h
          )
        );
      }
    } else {
      const { data, error } = await supabase
        .from("habits")
        .insert({ user_id: user.id, ...payload })
        .select("*")
        .single();
      if (!error && data) {
        setHabits((prev) => [rowToHabit(data), ...prev]);
      }
    }

    setModalOpen(false);
  }

  async function deleteHabit(id: string) {
    if (!user) {
      setHabits((prev) => prev.filter((h) => h.id !== id));
      setCompletions((prev) => {
        const { [id]: _, ...rest } = prev;
        return rest;
      });
      return;
    }

    if (!supabase) return;

    const { error } = await supabase.from("habits").delete().eq("id", id);
    if (!error) {
      setHabits((prev) => prev.filter((h) => h.id !== id));
      setCompletions((prev) => {
        const { [id]: _, ...rest } = prev;
        return rest;
      });
    }
  }

  async function toggleCompleteToday(habitId: string) {
    if (!todayKey) return;

    // Local demo mode
    if (!user) {
      setCompletions((prev) => {
        const habitMap = prev[habitId] ?? {};
        const nextDone = !Boolean(habitMap[todayKey]);
        return { ...prev, [habitId]: { ...habitMap, [todayKey]: nextDone } };
      });
      return;
    }

    if (!supabase) return;

    const currentlyDone = Boolean(completions[habitId]?.[todayKey]);

    if (currentlyDone) {
      const { error } = await supabase
        .from("habit_completions")
        .delete()
        .eq("habit_id", habitId)
        .eq("day", todayKey);

      if (!error) {
        setCompletions((prev) => {
          const habitMap = { ...(prev[habitId] ?? {}) };
          delete habitMap[todayKey];
          return { ...prev, [habitId]: habitMap };
        });
      }
    } else {
      const { error } = await supabase.from("habit_completions").insert({
        user_id: user.id,
        habit_id: habitId,
        day: todayKey,
      });

      if (!error) {
        setCompletions((prev) => {
          const habitMap = prev[habitId] ?? {};
          return { ...prev, [habitId]: { ...habitMap, [todayKey]: true } };
        });
      }
    }
  }

  async function savePrefs(next: NonNullable<typeof prefs>) {
    if (!user || !supabase) return;

    setPrefs(next);

    await supabase.from("user_preferences").upsert({
      user_id: user.id,
      reminder_enabled: next.reminder_enabled,
      reminder_time: next.reminder_time,
      reminder_tone: next.reminder_tone,
    });
  }

  async function sendMagicLink() {
    if (!supabase) return;

    const email = authEmail.trim();
    if (!email) return;
    setAuthMsg(null);

    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    });

    setAuthMsg(
      error
        ? error.message
        : "Check your email for a sign-in link (it may take a minute)."
    );
  }

  async function continueAsGuest() {
    if (!supabase) return;

    setAuthMsg(null);
    const { error } = await supabase.auth.signInAnonymously();
    setAuthMsg(error ? error.message : null);
  }

  const fireReminder = React.useCallback(() => {
    if (!prefs) return;

    const now = new Date();
    const stats = computeTodayStats(now);
    const title = reminderTitle(prefs.reminder_tone);
    const body = reminderBody({
      tone: prefs.reminder_tone,
      dueCount: stats.dueCount,
      doneCount: stats.doneCount,
    });

    setReminderText(body);
    setReminderOpen(true);

    if (typeof window !== "undefined" && "Notification" in window) {
      if (Notification.permission === "granted") {
        try {
          // eslint-disable-next-line no-new
          new Notification(title, { body });
        } catch {
          // Ignore notification errors; in-app banner still works.
        }
      }
      setNotifyPermission(Notification.permission);
    }
  }, [prefs, computeTodayStats]);

  const clearReminderTimers = React.useCallback(() => {
    if (reminderTimeoutRef.current) {
      window.clearTimeout(reminderTimeoutRef.current);
      reminderTimeoutRef.current = null;
    }
    if (snoozeTimeoutRef.current) {
      window.clearTimeout(snoozeTimeoutRef.current);
      snoozeTimeoutRef.current = null;
    }
  }, []);

  const scheduleNextReminder = React.useCallback(() => {
    if (!prefs?.reminder_enabled) return;

    clearReminderTimers();

    const delay = msUntilNextTime(prefs.reminder_time, new Date());
    reminderTimeoutRef.current = window.setTimeout(() => {
      fireReminder();
      // after firing, schedule the next one (daily cadence)
      scheduleNextReminder();
    }, delay);
  }, [prefs, clearReminderTimers, fireReminder]);

  React.useEffect(() => {
    // Only run reminders when signed in and prefs are loaded
    if (!user || !prefs?.reminder_enabled) {
      clearReminderTimers();
      setReminderOpen(false);
      return;
    }

    scheduleNextReminder();

    return () => {
      clearReminderTimers();
    };
  }, [user, prefs?.reminder_enabled, prefs?.reminder_time, scheduleNextReminder, clearReminderTimers]);

  async function requestNotificationPermission() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotifyPermission("unsupported");
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifyPermission(result);
    } catch {
      setNotifyPermission(Notification.permission);
    }
  }

  function snooze10m() {
    clearReminderTimers();
    setReminderOpen(false);
    snoozeTimeoutRef.current = window.setTimeout(() => {
      fireReminder();
      scheduleNextReminder();
    }, 10 * 60 * 1000);
  }

  function dismissForNow() {
    setReminderOpen(false);
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(1400px_800px_at_20%_10%,rgba(99,102,241,0.28),transparent_60%),radial-gradient(1200px_700px_at_90%_20%,rgba(16,185,129,0.20),transparent_55%),radial-gradient(1000px_700px_at_50%_110%,rgba(244,114,182,0.16),transparent_60%),linear-gradient(to_bottom,rgba(2,6,23,1),rgba(2,6,23,0.94))]">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/5 px-3 py-1 text-xs text-slate-200 ring-1 ring-white/10">
              Habit tracker • gentle, not pushy
            </div>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Today
            </h1>
            <p className="mt-2 text-sm text-slate-300">
              {today ? formatNiceDate(today) : "Loading…"} •{" "}
              <span className="text-slate-200" suppressHydrationWarning>
                {today ? `${completedTodayCount}/${dueToday.length}` : "—"}
              </span>{" "}
              due habits completed
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Button variant="secondary" onClick={openCreate}>
              + New habit
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                window.localStorage.removeItem(LS_KEY);
                const sample = buildSampleState();
                setHabits(sample.habits);
                setCompletions(sample.completions);
              }}
              title="Reset the demo data stored in your browser"
              disabled={!ready}
            >
              Reset demo
            </Button>
          </div>
        </header>

        <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Panel
              title="Check-ins"
              subtitle="Tap a habit to mark it as done for today. You can always undo."
              right={
                <div className="rounded-2xl bg-white/5 px-3 py-2 text-xs text-slate-200 ring-1 ring-white/10">
                  Streaks & calendar view:{" "}
                  <span className="text-slate-300">now available</span>
                </div>
              }
            >
              <div className="space-y-3">
                {dueToday.length === 0 ? (
                  <div className="rounded-2xl bg-white/5 p-5 text-sm text-slate-300 ring-1 ring-white/10">
                    Nothing due today. If you want, add a habit or unpause one.
                  </div>
                ) : null}

                {dueToday.map((h) => {
                  const done = Boolean(todayKey ? completions[h.id]?.[todayKey] : false);
                  const streak = streakByHabitId[h.id] ?? { current: 0, longest: 0 };

                  return (
                    <div
                      key={h.id}
                      className={cx(
                        "group flex flex-col gap-3 rounded-2xl bg-white/5 p-4 ring-1 ring-white/10 transition-colors",
                        done && "bg-emerald-500/10 ring-emerald-500/20"
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <button
                          className="flex min-w-0 flex-1 items-start gap-3 text-left"
                          onClick={() => toggleCompleteToday(h.id)}
                          type="button"
                        >
                          <div
                            className={cx(
                              "mt-0.5 flex h-6 w-6 items-center justify-center rounded-xl ring-1 transition-colors",
                              done
                                ? "bg-emerald-500 text-white ring-emerald-400/30"
                                : "bg-white/5 text-transparent ring-white/20 group-hover:bg-white/10"
                            )}
                            aria-hidden="true"
                          >
                            ✓
                          </div>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <p className="truncate text-sm font-semibold text-white">
                                {h.name}
                              </p>
                              <span className="rounded-full bg-white/5 px-2 py-0.5 text-xs text-slate-300 ring-1 ring-white/10">
                                {frequencyLabel(h.frequency)}
                              </span>
                              {done ? (
                                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-200 ring-1 ring-emerald-400/20">
                                  Completed
                                </span>
                              ) : (
                                <span className="rounded-full bg-white/5 px-2 py-0.5 text-xs text-slate-300 ring-1 ring-white/10">
                                  Not yet
                                </span>
                              )}
                            </div>
                            {h.notes ? (
                              <p className="mt-1 line-clamp-2 text-sm text-slate-300">
                                {h.notes}
                              </p>
                            ) : null}
                          </div>
                        </button>

                        <div className="flex items-center gap-2">
                          <Button
                            variant="ghost"
                            className="px-3"
                            onClick={() => openEdit(h.id)}
                          >
                            Edit
                          </Button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs text-slate-300">
                          <span className="text-slate-400">Last 7 days</span>
                          <div className="flex items-center gap-1">
                            {last7.map((day) => {
                              const filled = Boolean(completions[h.id]?.[day]);
                              return (
                                <div
                                  key={day}
                                  title={day}
                                  className={cx(
                                    "h-3 w-3 rounded-full ring-1",
                                    filled
                                      ? "bg-emerald-400/80 ring-emerald-300/30"
                                      : "bg-white/5 ring-white/15"
                                  )}
                                />
                              );
                            })}
                          </div>
                        </div>

                        <div className="text-xs text-slate-300">
                          Streak:{" "}
                          <span className="text-slate-100 tabular-nums">
                            {streak.current}
                          </span>{" "}
                          <span className="text-slate-500">•</span>{" "}
                          Best:{" "}
                          <span className="text-slate-200 tabular-nums">
                            {streak.longest}
                          </span>
                        </div>
                      </div>

                      {/* History / calendar view (last 28 days) */}
                      <div className="rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
                        <div className="mb-2 flex items-center justify-between gap-3">
                          <div className="text-xs font-medium text-slate-200">
                            History (last 28 days)
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80 ring-1 ring-emerald-300/30" />
                              done
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <span className="h-2.5 w-2.5 rounded-full bg-rose-400/50 ring-1 ring-rose-300/20" />
                              missed
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <span className="h-2.5 w-2.5 rounded-full bg-white/5 ring-1 ring-white/15" />
                              not due
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-7 gap-1">
                          {last28.map((day) => {
                            const date = parseISODate(day);
                            const due = isDueOnDate(h, date);
                            const filled = Boolean(completions[h.id]?.[day]);
                            const missed = due && !filled;

                            return (
                              <div
                                key={day}
                                title={`${day}${due ? "" : " (not due)"}`}
                                className={cx(
                                  "flex h-8 items-center justify-center rounded-xl text-xs tabular-nums ring-1",
                                  filled && "bg-emerald-500/20 text-emerald-100 ring-emerald-400/20",
                                  missed && "bg-rose-500/10 text-rose-100 ring-rose-400/15",
                                  !due && "bg-white/5 text-slate-300 ring-white/10"
                                )}
                              >
                                {date.getDate()}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>
          </div>

          <div className="space-y-5">
            <Panel
              title={user ? "Account" : "Sign in to sync"}
              subtitle={
                user
                  ? "Your habits are saved to Supabase."
                  : "Use email link or continue as a guest to save habits."
              }
            >
              {user ? (
                <div className="space-y-3">
                  <div className="rounded-2xl bg-white/5 p-4 text-sm text-slate-200 ring-1 ring-white/10">
                    <div className="text-slate-300">Signed in as</div>
                    <div className="mt-1 font-medium text-white">
                      {user.email ?? user.id}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => void loadFromDb()}>
                      Refresh
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => void supabase?.auth.signOut()}
                    >
                      Sign out
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-slate-200">
                      Email
                    </label>
                    <Input
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="you@domain.com"
                      inputMode="email"
                      autoComplete="email"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      onClick={() => void sendMagicLink()}
                      disabled={!authEmail.trim()}
                    >
                      Send magic link
                    </Button>
                    <Button variant="ghost" onClick={() => void continueAsGuest()}>
                      Continue as guest
                    </Button>
                  </div>
                  {authMsg ? (
                    <div className="rounded-2xl bg-white/5 p-4 text-sm text-slate-200 ring-1 ring-white/10">
                      {authMsg}
                    </div>
                  ) : null}
                </div>
              )}
            </Panel>

            <Panel
              title="Preferences"
              subtitle="Reminders use browser notifications"
            >
              {!user ? (
                <div className="rounded-2xl bg-white/5 p-4 text-sm text-slate-300 ring-1 ring-white/10">
                  Sign in to save reminder preferences.
                </div>
              ) : !prefs ? (
                <div className="rounded-2xl bg-white/5 p-4 text-sm text-slate-300 ring-1 ring-white/10">
                  Loading preferences…
                </div>
              ) : (
                <div className="space-y-4">
                  <label className="flex items-center justify-between gap-3 rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
                    <div>
                      <div className="text-sm font-medium text-white">
                        Reminders enabled
                      </div>
                      <div className="mt-1 text-xs text-slate-300">
                        You'll configure actual notifications in a later step.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-white"
                      checked={prefs.reminder_enabled}
                      onChange={(e) =>
                        void savePrefs({
                          ...prefs,
                          reminder_enabled: e.target.checked,
                        })
                      }
                    />
                  </label>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-slate-200">
                        Time
                      </label>
                      <Input
                        type="time"
                        value={prefs.reminder_time}
                        onChange={(e) =>
                          void savePrefs({
                            ...prefs,
                            reminder_time: e.target.value,
                          })
                        }
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-medium text-slate-200">
                        Tone
                      </label>
                      <select
                        className="w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-slate-100 ring-1 ring-white/15 focus:outline-none focus:ring-2 focus:ring-white/30"
                        value={prefs.reminder_tone}
                        onChange={(e) =>
                          void savePrefs({
                            ...prefs,
                            reminder_tone: e.target.value as
                              | "gentle"
                              | "neutral"
                              | "cheerful",
                          })
                        }
                      >
                        <option value="gentle">Gentle</option>
                        <option value="neutral">Neutral</option>
                        <option value="cheerful">Cheerful</option>
                      </select>
                    </div>
                  </div>

                  {notifyPermission === "default" ? (
                    <Button
                      variant="secondary"
                      onClick={requestNotificationPermission}
                      className="w-full"
                    >
                      Enable browser notifications
                    </Button>
                  ) : notifyPermission === "denied" ? (
                    <div className="rounded-2xl bg-rose-500/10 p-4 text-sm text-rose-200 ring-1 ring-rose-400/20">
                      Browser notifications are blocked. Enable them in your browser settings to see reminders.
                    </div>
                  ) : notifyPermission === "unsupported" ? (
                    <div className="rounded-2xl bg-white/5 p-4 text-sm text-slate-300 ring-1 ring-white/10">
                      This browser doesn't support notifications. In-app reminders will still work.
                    </div>
                  ) : null}
                </div>
              )}
            </Panel>

            <Panel title="Your habits" subtitle="Create, pause, archive, and refine over time.">
              <div className="space-y-3">
                {habits.length === 0 ? (
                  <div className="rounded-2xl bg-white/5 p-5 text-sm text-slate-300 ring-1 ring-white/10">
                    No habits yet. Add one to get started.
                  </div>
                ) : null}

                {habits.map((h) => (
                  <div
                    key={h.id}
                    className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">
                          {h.name}
                        </p>
                        <p className="mt-1 text-xs text-slate-300">
                          {frequencyLabel(h.frequency)} •{" "}
                          <span
                            className={cx(
                              "font-medium",
                              h.status === "active" && "text-emerald-200",
                              h.status === "paused" && "text-amber-200",
                              h.status === "archived" && "text-slate-400"
                            )}
                          >
                            {h.status}
                          </span>
                        </p>
                      </div>
                      <Button variant="ghost" className="px-3" onClick={() => openEdit(h.id)}>
                        Edit
                      </Button>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {h.status !== "archived" ? (
                        <Button
                          variant="secondary"
                          className="px-3 py-1.5 text-xs"
                          onClick={() =>
                            setHabits((prev) =>
                              prev.map((x) =>
                                x.id === h.id
                                  ? { ...x, status: x.status === "paused" ? "active" : "paused" }
                                  : x
                              )
                            )
                          }
                        >
                          {h.status === "paused" ? "Resume" : "Pause"}
                        </Button>
                      ) : null}

                      <Button
                        variant="secondary"
                        className="px-3 py-1.5 text-xs"
                        onClick={() =>
                          setHabits((prev) =>
                            prev.map((x) =>
                              x.id === h.id ? { ...x, status: "archived" } : x
                            )
                          )
                        }
                        disabled={h.status === "archived"}
                      >
                        Archive
                      </Button>

                      <Button
                        variant="danger"
                        className="px-3 py-1.5 text-xs"
                        onClick={() => deleteHabit(h.id)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel
              title="Encouragement"
              subtitle="No shaming. Just a clear next step."
            >
              <div className="rounded-2xl bg-white/5 p-4 text-sm text-slate-200 ring-1 ring-white/10">
                {dueToday.length === 0 ? (
                  <p>
                    Looks like you're free today. If you want momentum, add a tiny habit
                    you can do in under 2 minutes.
                  </p>
                ) : completedTodayCount === dueToday.length ? (
                  <p>
                    You did what you planned for today. If that's all you do, it still counts.
                  </p>
                ) : completedTodayCount === 0 ? (
                  <p>
                    Start gentle: pick just one habit and make it ridiculously easy.
                  </p>
                ) : (
                  <p>
                    Nice progress. If energy is low, finishing just one more is a win.
                  </p>
                )}
              </div>
            </Panel>
          </div>
        </div>

        <footer className="mt-10 text-xs text-slate-400">
          {user ? "Synced with Supabase." : "Demo mode until you sign in."}
        </footer>
      </div>

      <Modal
        open={modalOpen}
        title={editingHabit ? "Edit habit" : "Create habit"}
        description="Define the habit in a way that feels kind and doable."
        onClose={() => setModalOpen(false)}
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-200">Name</label>
            <Input
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="e.g., Meditate for 2 minutes"
              maxLength={80}
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-200">Notes (optional)</label>
            <Textarea
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="Make it easier: when/where/how, or a gentle reminder to yourself."
              rows={3}
              maxLength={280}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-200">Frequency</label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={formFreqKind === "daily" ? "primary" : "secondary"}
                  className="flex-1"
                  onClick={() => setFormFreqKind("daily")}
                >
                  Daily
                </Button>
                <Button
                  type="button"
                  variant={formFreqKind === "weekly" ? "primary" : "secondary"}
                  className="flex-1"
                  onClick={() => setFormFreqKind("weekly")}
                >
                  Specific days
                </Button>
              </div>

              {formFreqKind === "weekly" ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {WEEKDAYS.map((d) => {
                    const active = formDays.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => toggleDay(d)}
                        className={cx(
                          "rounded-xl px-3 py-1.5 text-xs font-medium ring-1 transition-colors",
                          active
                            ? "bg-indigo-500/25 text-indigo-100 ring-indigo-300/25"
                            : "bg-white/5 text-slate-200 ring-white/15 hover:bg-white/10"
                        )}
                      >
                        {d}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-200">Status</label>
              <div className="grid grid-cols-3 gap-2">
                {(["active", "paused", "archived"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setFormStatus(s)}
                    className={cx(
                      "rounded-xl px-3 py-2 text-xs font-medium ring-1 transition-colors",
                      formStatus === s
                        ? "bg-white/15 text-white ring-white/25"
                        : "bg-white/5 text-slate-200 ring-white/15 hover:bg-white/10"
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-400">
                Archived habits won't show up in daily check-ins.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="ghost" type="button" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="button" onClick={saveHabit} disabled={!formName.trim()}>
              {editingHabit ? "Save changes" : "Create habit"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={reminderOpen}
        title={prefs ? reminderTitle(prefs.reminder_tone) : "Reminder"}
        description="A supportive check-in. No pressure."
        onClose={dismissForNow}
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-white/5 p-4 text-sm text-slate-200 ring-1 ring-white/10">
            {reminderText}
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" type="button" onClick={snooze10m}>
              Snooze 10m
            </Button>
            <Button variant="ghost" type="button" onClick={dismissForNow}>
              Dismiss
            </Button>
          </div>
          <div className="text-xs text-slate-400">
            Tip: notifications only work reliably while this tab is open (no push yet).
          </div>
        </div>
      </Modal>
    </div>
  );
}
// ... existing code ...
