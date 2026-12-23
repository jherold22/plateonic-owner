// The app's own estimate of the most someone could lift once, carried over from Core's StrengthEstimate.swift (its
// comments say why each rule is there). A change to the rule there is a change here: tests/figures.test.ts holds this
// file to Core's own answers. One rule can't be carried over: Core leaves out a set marked "Felt pain", and those marks
// never leave the phone (the app's UploadFilter), so here such a set counts like any other.

const EPLEY = 30, WINDOW = 112, FADE_AFTER = 112, FADE_A_DAY = 0.0025, FADE_FLOOR = 0.85
const RECENCY = 42, OLDER_CAP = 1.03, REP_CAP = 30, DAY = 86_400_000

// What each working set proves, in order: null for nothing, else how many more reps were there and whether it is a
// real max or only "at least this"; `weight` is how much a real max counts: 1 when it was rated, half when read from the reps.
export function evidence(sets) {
  const top = Math.max(0, ...sets.map((s) => s.load))
  const atTop = sets.map((_, i) => i).filter((i) => Math.abs(sets[i].load - top) < 0.001)
  const falling = atTop.length >= 2 && atTop.every((i) => sets[i].rpe == null)
    && sets[atTop[0]].reps >= Math.min(...atTop.slice(1).map((i) => sets[i].reps)) + 2
  return sets.map((s, i) => {
    if (!(s.reps > 0)) return null
    if (s.rpe != null) {
      const left = Math.max(0, 10 - s.rpe)
      if (s.rpe < 7) return s.load < top - 0.001 ? null : { left, max: false }
      return { left, max: true, weight: 1 }
    }
    if (falling && i === atTop[0]) return { left: 1, max: true, weight: 0.5 }
    if (s.askReps != null && s.askLoad != null && Math.abs(s.askLoad - s.load) < 0.001 && s.reps < s.askReps) return { left: 1, max: true, weight: 0.5 }
    return { left: 0, max: false }
  })
}

const once = (load, reps) => load * (1 + reps / EPLEY)
const fade = (age) => Math.max(FADE_FLOOR, 1 - FADE_A_DAY * Math.max(0, age - FADE_AFTER))

// The estimate at `now` from sessions [{ at, items }] sorted oldest first, items as `trend` makes them. Those before
// `from` are older than the window.
function estimate(past, from, now) {
  const sessions = []
  const take = (s) => { const age = (now - s.at) / DAY; for (const it of s.items) sessions.push({ load: it.load, reps: it.reps, left: it.left, max: it.max, weight: it.weight, age }) }
  for (let i = from; i < past.length; i++) take(past[i])
  if (sessions.length === 0 && past.length > 0) take(past[past.length - 1])
  if (sessions.length === 0) return null
  const maxes = sessions.filter((it) => it.max)
  let reading = null, newest = null
  if (maxes.length > 0) {
    let sum = 0, weight = 0
    for (const m of maxes) {
      const w = m.weight * Math.exp(-m.age / RECENCY)
      sum += once(m.load, m.reps + m.left) * w
      weight += w
    }
    reading = sum / weight
    newest = maxes.reduce((n, m) => Math.min(n, m.age), Infinity)
  }
  let best = reading ?? 0
  for (const it of sessions) {
    let v = once(it.load, it.reps + it.left) * fade(it.age)
    if (reading !== null && it.age > newest && v > reading * OLDER_CAP) v = reading * OLDER_CAP
    best = Math.max(best, v)
  }
  return best > 0 ? best : null
}

// The estimate once each session counts, oldest first, null where there is nothing to estimate from.
// `body`: how much of the lifter a bodyweight exercise lifts, null for a weight.
export function trend(sessions, body = null) {
  const effective = (load) => (body !== null ? body + load : load > 0 ? load : null)
  const past = []
  let from = 0
  return sessions.map((s) => {
    const proof = evidence(s.sets)
    const items = []
    s.sets.forEach((set, i) => {
      const load = effective(set.load)
      if (proof[i] && load !== null) items.push({ load, reps: Math.min(set.reps, REP_CAP), ...proof[i] })
    })
    past.push({ at: s.at, items })
    while ((s.at - past[from].at) / DAY > WINDOW) from++
    return s.sets.some((set) => set.reps > 0 && effective(set.load) > 0) ? estimate(past, from, s.at) : null
  })
}
