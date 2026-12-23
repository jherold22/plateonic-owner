// What the screens show, counted from the lists copies.js makes. Everything here goes through `slice`, so every number
// on a screen follows the same filters. Each person counts once in an average, however often they train.

import { beside, isWork, localDay } from "./copies.js"

export const RANGES = [["all", "All time", null], ["7", "Last 7 days", 7], ["30", "Last 30 days", 30], ["90", "Last 90 days", 90], ["365", "Last 12 months", 365]]
export const NO_FILTERS = { range: "all", from: "", to: "", who: [], exs: [], parts: [], plan: [], goal: [], experience: [], sex: [], source: "all" }

export const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
export const dayNumber = (d) => Date.parse(`${d}T00:00:00Z`) / 86_400_000
export const dayBack = (today, n) => new Date((dayNumber(today) - n) * 86_400_000).toISOString().slice(0, 10)

export function dates(f, today) {
  if (f.range === "custom") return { from: f.from, to: f.to }
  const days = RANGES.find((r) => r[0] === f.range)?.[2]
  return { from: days ? dayBack(today, days - 1) : "", to: "" }
}

const one = (picked, value) => picked.length === 0 || picked.includes(value)
export const matches = (f) => (p) => one(f.who, p.id) && one(f.plan, p.plan.group) && one(f.goal, p.goal)
  && one(f.experience, p.experience) && one(f.sex, p.sex)

// The workouts the filters leave, each with only the exercises they leave. `only` narrows to one exercise.
export function slice(data, f, today, people, only = null) {
  const { from, to } = dates(f, today)
  const ids = new Set(people.map((p) => p.id))
  const narrowed = only !== null || f.exs.length > 0 || f.parts.length > 0
  const keep = (e) => (only !== null ? e.x === only : one(f.exs, e.x) && one(f.parts, data.exercises.get(e.x).part))
  return data.workouts
    .filter((w) => ids.has(w.person.id) && (!from || w.day >= from) && (!to || w.day <= to) && (f.source === "all" || w.imported === (f.source === "imported")))
    .map((w) => (narrowed ? { ...w, entries: w.entries.filter(keep) } : w))
    .filter((w) => !narrowed || w.entries.length > 0)
}

const heavier = (a, b) => a.load - b.load || a.reps - b.reps

// exercise → person → their sets, heaviest, estimates and log. Workouts come oldest first.
export function byExercise(workouts) {
  const out = new Map()
  for (const w of workouts) for (const e of w.entries) {
    const sets = e.sets.filter(isWork)
    if (sets.length === 0) continue
    if (!out.has(e.x)) out.set(e.x, new Map())
    const people = out.get(e.x)
    if (!people.has(w.person)) people.set(w.person, { person: w.person, sets: [], top: null, estimates: [], log: [] })
    const g = people.get(w.person)
    for (const t of sets) if (!g.top || heavier(t, g.top) > 0) g.top = { load: t.load, reps: t.reps, day: w.day, person: w.person }
    for (const t of sets) g.sets.push(t)
    if (e.est !== null) g.estimates.push({ day: w.day, v: e.est })
    g.log.push({ day: w.day, at: w.at, person: w.person, workout: w.id, sets })
  }
  for (const people of out.values()) for (const g of people.values()) {
    g.average = g.top.load > 0 ? mean(g.sets.map((t) => t.load)) : null
    g.estimate = g.estimates.at(-1)?.v ?? null
    g.change = g.estimates.length > 1 ? g.estimate - g.estimates[0].v : null
  }
  return out
}

export function across(people) {
  const all = [...people.values()]
  const tops = all.map((g) => g.top).sort((a, b) => heavier(b, a))
  const estimates = all.map((g) => g.estimate).filter((v) => v !== null)
  const loaded = tops[0].load > 0
  return {
    all, top: tops[0], people: all.length, sets: all.reduce((n, g) => n + g.sets.length, 0), estimates,
    average: loaded ? mean(all.map((g) => g.average ?? 0)) : null, heaviest: loaded ? mean(tops.map((t) => t.load)) : null, estimate: mean(estimates),
  }
}

export function followed(workouts) {
  const n = { met: 0, more: 0, less: 0, traded: 0, all: 0 }
  for (const w of workouts) for (const e of w.entries) for (const t of e.sets) {
    const v = beside(t)
    if (v) { n[v]++; n.all++ }
  }
  return n
}

export const setCount = (workouts) => workouts.reduce((n, w) => n + w.entries.reduce((m, e) => m + e.sets.filter(isWork).length, 0), 0)

// Weeks start on Monday; the last one is this week.
export function weeks(workouts, today, count) {
  const monday = (d) => { const n = dayNumber(d); return n - ((n + 3) % 7) }
  const now = monday(today), by = new Map()
  for (const w of workouts) by.set(monday(w.day), (by.get(monday(w.day)) ?? 0) + 1)
  return Array.from({ length: count }, (_, k) => {
    const start = now - 7 * (count - 1 - k)
    return { start: new Date(start * 86_400_000).toISOString().slice(0, 10), n: by.get(start) ?? 0, now: k === count - 1 }
  })
}

// From signing up to paying, whatever the dates: how far each person has come.
export function funnel(data, people) {
  const logged = new Map()
  for (const w of data.workouts) if (!w.imported) logged.set(w.person.id, (logged.get(w.person.id) ?? 0) + 1)
  const did = (n) => people.filter((p) => (logged.get(p.id) ?? 0) >= n).length
  return [["Signed up", people.length], ["Saved a copy", people.filter((p) => p.saved).length], ["First workout", did(1)], ["3 workouts", did(3)], ["Paid", people.filter((p) => p.plan.paid).length]]
}

export const today = () => localDay(Date.now())
