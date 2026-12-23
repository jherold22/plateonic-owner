// Reads the server's list of people and each one's copy (the app's backup document) into the few plain lists every
// screen counts from. The rules follow scripts/owner-dashboard/analyze.py, which reads the same copies on the Mac.
// Weights come out in lb whatever the person's own unit; a weight held in each hand is one hand's.

import { trend } from "./estimate.js"

const LB = 2.2046226218
const PLANS = { "plateonic.lifetime": "Lifetime", "plateonic.annual": "Annual", "plateonic.monthly": "Monthly" }
const WAYS = { apple: "Apple", google: "Google", email: "Email" }
const GOALS = { muscle: "Build muscle", strength: "Get stronger", endurance: "Endurance", balanced: "Fitness" }
const EXPERIENCE = { new: "New to it", underYear: "Under a year", oneToThree: "1–3 years", threePlus: "3+ years" }
const PLACES = { gym: "Gym", home: "At home", bodyweight: "Bodyweight" }
const PARTS = {
  chest: "Chest", upperchest: "Chest", serratus: "Chest", frontdelts: "Shoulders", sidedelts: "Shoulders", reardelts: "Shoulders",
  lats: "Back", upperback: "Back", traps: "Back", lowerback: "Back", biceps: "Biceps", triceps: "Triceps", forearms: "Forearms",
  abs: "Core", obliques: "Core", glutes: "Glutes", quads: "Quads", hamstrings: "Hamstrings", adductors: "Adductors", calves: "Calves",
}
// Core's StrengthStandards.unscoredNames: a pull-up or dip that lifts less than all of you.
const PARTIAL = /(^|[^a-z0-9])(bench dip|assisted|negative|scap)/

const two = (n) => String(n).padStart(2, "0")
export const localDay = (t) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` }
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")
// "Dec 18", with its year once that isn't this one.
export const dayText = (d, today) => (d ? `${MONTHS[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}${d.slice(0, 4) === today.slice(0, 4) ? "" : `, ${d.slice(0, 4)}`}` : "None yet")
const plain = (m) => String(m).replace(/_/g, "").toLowerCase()

// ---- What a copy may hold. It comes from someone's phone, or from anyone who can sign in: every value is checked
// here, once, and the screens can trust it. One that couldn't be a person's training makes the whole copy unread,
// which the page says, so nothing wrong is counted quietly. The limits are far past what anyone logs.
const MOST = { load: 10_000, reps: 100_000, workouts: 10_000, inAWindow: 500, sets: 200_000, inAWorkout: 1_000, exercises: 20_000, scores: 20_000 }
const number = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null)
const within = (v, most) => { const n = number(v); if (n !== null && Math.abs(n) > most) throw new Error("not a person's"); return n }
const few = (a, most) => { if (a.length > most) throw new Error("too many"); return a }
const list = (v) => (Array.isArray(v) ? v : [])
const words = (v, most = 200) => (typeof v === "string" ? v.slice(0, most) : "")
const known = (names, v) => (typeof v === "string" && Object.hasOwn(names, v) ? names[v] : null)
const START = Date.UTC(1970, 0, 1), END = Date.UTC(2100, 0, 1)
const instant = (v) => { const t = typeof v === "string" ? Date.parse(v) : NaN; return t >= START && t < END ? t : null }
const isDay = (d) => {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false
  const t = Date.parse(`${d}T00:00:00Z`)
  return t >= START && t < END && new Date(t).toISOString().slice(0, 10) === d
}

export function muscleName(m) {
  const words = String(m).replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

// Active lifetime first, then an active subscription, then what the newest purchase became.
export function planOf(purchases, now) {
  const rows = list(purchases).slice().sort((a, b) => Date.parse(a.purchased_at) - Date.parse(b.purchased_at))
  if (rows.length === 0) return { label: "Free", active: false, group: "Free", paid: false }
  const real = (p) => p.environment !== "Sandbox"   // TestFlight and App Review: nobody paid
  const live = rows.filter((p) => !p.revoked_at && (!p.expires_at || Date.parse(p.expires_at) > now))
  const lifetime = live.filter((p) => !p.expires_at)
  const pick = (lifetime.length ? lifetime : live).at(-1) ?? rows.at(-1)
  const name = PLANS[pick.product] ?? String(pick.product)
  const state = live.length ? "" : pick.revoked_at ? ", refunded" : ", expired"
  return {
    label: name + state + (pick.environment === "Sandbox" ? " (Sandbox)" : ""),
    active: live.length > 0,
    group: live.some(real) ? "On a plan" : live.length ? "Sandbox" : "Free",
    paid: rows.some((p) => !p.revoked_at && real(p)),
  }
}

export function personOf(row, now) {
  const email = String(row.email ?? "")
  return {
    id: row.id, email, name: email.split("@")[0] || "No email", way: WAYS[row.provider] ?? (row.provider || "Not known"),
    signed: row.signed_up ? localDay(row.signed_up) : null, plan: planOf(row.purchases, now), free: number(row.free_used),
    version: row.app_version ?? null, saved: row.copy ? localDay(row.copy.saved_at) : null,
    goal: null, experience: null, place: null, days: null, sex: null, scores: [], noScore: row.copy ? "unread" : "copy",
  }
}

// Two people with the same name before the @ go by their whole address.
export function tellApart(people) {
  const count = new Map()
  for (const p of people) count.set(p.name, (count.get(p.name) ?? 0) + 1)
  for (const p of people) if (count.get(p.name) > 1) p.name = p.email
}

function kindOf(x) {
  if (x.measure === "time") return "time"
  return known({ perHand: "each", band: "band", bodyweight: "body" }, x.loadStyle) ?? "weight"
}

// How much of the lifter the exercise lifts, for its estimate; null for a weight, undefined for no estimate.
function bodyLifted(x, bodyweight) {
  const kind = kindOf(x)
  if (kind === "time" || kind === "band") return undefined
  if (kind !== "body") return null
  if (!(bodyweight > 0)) return undefined
  const whole = (x.substitutionGroup === "vertical_pull" || x.substitutionGroup === "dip") && !PARTIAL.test(words(x.name).toLowerCase().replace(/_/g, " "))
  return bodyweight * (whole ? 1 : within(x.bodyweightFraction, 10) ?? 1)
}

// Fills the person in from their copy and returns their workouts, oldest first. `exercises` (key → exercise) is
// shared by everyone: the same catalog exercise is one exercise across people. A copy that can't be read throws and
// changes neither.
export function readCopy(person, doc, exercises) {
  if (doc === null || typeof doc !== "object" || Array.isArray(doc)) throw new Error("not a copy")
  const s = doc.settings ?? {}
  const named = (names, v) => known(names, v) ?? (words(v, 40) || null)
  const typed = ["bodyweight", "sex", "birthYear"].every((f) => s.bodySources?.[f] === "typed")
  const scores = few(list(doc.activity).filter((e) => e?.kind === "strength"), MOST.scores)
    .map((e) => ({ day: e.day, at: instant(e.at), score: e.overall, muscles: Object.fromEntries(Object.entries(e.muscles ?? {}).slice(0, 40).filter(([, v]) => number(v) !== null && Math.abs(v) <= 1000)) }))
    .filter((e) => e.at !== null && Number.isInteger(e.score) && Math.abs(e.score) <= 1000)
    .map((e) => ({ ...e, day: isDay(e.day) ? e.day : localDay(e.at) }))
    .sort((a, b) => a.at - b.at)
  const about = {
    goal: named(GOALS, s.autoBase?.goal ?? s.autoOptions?.goal), experience: named(EXPERIENCE, s.experience), place: named(PLACES, s.place),
    days: number(s.daysPerWeek), sex: known({ male: "Men", female: "Women" }, s.sex), scores,
    noScore: scores.length ? null : !Array.isArray(doc.activity) ? "old" : !typed ? "body" : "none",
  }

  const toLb = s.unit === "kg" ? LB : 1
  const weight = (v) => { const n = within(v, MOST.load); return n === null ? null : n * toLb }
  const bodyweight = within(s.bodyweight, 2_000)
  const byId = new Map(), mine = new Map()
  for (const x of few(list(doc.exercises), MOST.exercises)) {
    const kind = kindOf(x), name = words(x.name).replace(/\s+/g, " ").trim() || "No name"
    const key = `${words(x.catalogKey) || name.toLowerCase()} ${kind}`
    if (!mine.has(key)) mine.set(key, { name, part: known(PARTS, plain(words(x.primaryMuscles?.[0]))) ?? "Other", kind })
    byId.set(x.id, { key, kind, body: bodyLifted(x, bodyweight), own: x.id })
  }

  const history = new Map()
  const workouts = []
  const sessions = few(list(doc.sessions), MOST.workouts).map((w) => ({ w, at: instant(w.startedAt), end: instant(w.endedAt) }))
    .filter((d) => d.at !== null && d.end !== null).sort((a, b) => a.at - b.at)
  // An estimate looks back over 16 weeks, so a flood in one stretch would hold the page up.
  const flood = (a) => a.some((d, i) => i >= MOST.inAWindow && d.at - a[i - MOST.inAWindow].at < 112 * 86_400_000)
  if (flood(sessions)) throw new Error("too many")
  let total = 0
  for (const { w, at, end } of sessions) {
    const out = {
      id: words(w.id), at, day: isDay(w.day) ? w.day : localDay(at), title: words(w.title) || "Workout",
      minutes: Math.max(0, Math.round((end - at) / 60_000)), imported: (w.source ?? "app") !== "app",
      note: words(w.notes, 2_000), entries: [],
    }
    const before = total
    for (const e of list(w.exercises).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
      const x = byId.get(e.exerciseID)
      if (!x) continue
      const counted = x.kind !== "time" && x.kind !== "band"   // a band's "weight" is which band
      const raw = list(e.sets).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      total += raw.length
      if (total > MOST.sets || total - before > MOST.inAWorkout) throw new Error("too many")
      const sets = raw.map((t) => ({
        load: counted ? weight(t.load) ?? 0 : 0, reps: within(t.reps, MOST.reps) ?? 0,
        askLoad: counted ? weight(t.targetLoad) : number(t.targetLoad) === null ? null : 0, askReps: within(t.targetReps, MOST.reps),
        band: x.kind === "band" ? number(t.load) : null, askBand: x.kind === "band" ? number(t.targetLoad) : null,
        warm: !!t.isWarmup, done: !!t.completedAt && number(t.reps) !== null, rpe: t.rpe >= 0 && t.rpe <= 10 ? number(t.rpe) : null,
      }))
      const entry = { x: x.key, sets, note: words(e.notes, 2_000), skipped: !!e.skipped, est: null }
      out.entries.push(entry)
      const worked = sets.filter(isWork)
      if (worked.length > 0 && x.body !== undefined) {
        if (!history.has(x.own)) history.set(x.own, { body: x.body, sessions: [] })
        history.get(x.own).sessions.push({ at, entry, sets: worked })
      }
    }
    workouts.push(out)
  }
  for (const { body, sessions: did } of history.values()) {
    if (flood(did)) throw new Error("too many")   // one exercise over and over in a workout
    trend(did, body === null ? null : body * toLb).forEach((v, i) => { did[i].entry.est = v })
  }
  Object.assign(person, about)
  for (const [key, x] of mine) {
    if (!exercises.has(key)) exercises.set(key, { key, ...x, called: new Map() })
    const shared = exercises.get(key), as = `${x.name}\n${x.part}`
    // Someone may have renamed a shared exercise: it goes by what most people's copies call it.
    shared.called.set(as, (shared.called.get(as) ?? 0) + 1)
    const [most] = [...shared.called].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
    [shared.name, shared.part] = most.split("\n")
  }
  return workouts
}

// A set that counts: logged, not a warm-up, with something done.
export const isWork = (t) => t.done && !t.warm && t.reps > 0

// Against what was recommended: "met", "more" (nothing under, something over), "less" (nothing over, something
// under), "traded" (one of each); null for a warm-up, an unlogged set or one with no recommendation.
export function beside(t) {
  if (!t.done || t.warm || t.askLoad === null || t.askReps === null) return null
  const sign = (a, b) => (Math.abs(a - b) <= 0.01 * LB ? 0 : a > b ? 1 : -1)
  const w = t.band !== null && t.askBand !== null ? sign(t.band, t.askBand) : sign(t.load, t.askLoad), r = sign(t.reps, t.askReps)
  if (w === 0 && r === 0) return "met"
  return w >= 0 && r >= 0 ? "more" : w <= 0 && r <= 0 ? "less" : "traded"
}
