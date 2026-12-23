// Every screen, drawn from the lists copies.js makes and the choices in `st`. `set` changes a choice and draws again.

import { beside, dayText, muscleName } from "./copies.js"
import { across, byExercise, dates, dayNumber, followed, funnel, matches, NO_FILTERS, RANGES, setCount, slice, weeks } from "./figures.js"
import { h } from "./dom.js"

const ICONS = {
  down: "M7 10l5 5 5-5", x: "M7 7l10 10M17 7L7 17", tick: "M5 12.5l4.5 4.5L19 7.5", back: "M14.5 6L8.5 12l6 6",
  refresh: "M19.5 12a7.5 7.5 0 1 1-2.3-5.4M19.5 4v4h-4", out: "M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h9",
}
const icon = (name, size = 18) => h("svg", { class: "icon", width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": "true" }, h("path", { d: ICONS[name] }))
// Not Math.max(...list): a long list is more than a call can take.
const least = (a) => a.reduce((m, v) => (v < m ? v : m), Infinity)
const highest = (a) => a.reduce((m, v) => (v > m ? v : m), -Infinity)
const div = (cls, ...kids) => h("div", { class: cls }, ...kids)
const span = (cls, ...kids) => h("span", { class: cls }, ...kids)

export const whole = (v) => (v === null || v === undefined ? "–" : Math.round(v).toLocaleString("en-US"))
const exact = (v) => (Math.round(v * 10) / 10).toLocaleString("en-US")
const percent = (n, of) => (of ? `${Math.round((100 * n) / of)}%` : "–")
const count = (n, word, words = `${word}s`) => `${whole(n)} ${n === 1 ? word : words}`
const plus = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
const each = (x) => x.kind === "each"
const lb = (x) => (each(x) ? "lb each" : "lb")

function ago(day, today) {
  if (!day) return "None yet"
  const n = dayNumber(today) - dayNumber(day)
  return n <= 0 ? "Today" : n === 1 ? "Yesterday" : `${n} days ago`
}

// A person's heaviest set in words: "240 × 6", "12 reps", "35 s". A weight added to your own body says so.
function topWords(x, t) {
  if (x.kind === "time") return [`${whole(t.reps)} s`, ""]
  return t.load > 0 ? [(x.kind === "body" ? "+" : "") + exact(t.load), `× ${t.reps}`] : [whole(t.reps), "reps"]
}
const lift = (x, t) => span("block", span("num lift brass", topWords(x, t)[0]), " ", span("dim", topWords(x, t)[1]))
const change = (v) => (v === null ? ["–", "dim"] : Math.round(v) === 0 ? ["Same", "dim"] : v > 0 ? [`▲ ${whole(v)}`, "up"] : [`▼ ${whole(-v)}`, "dim"])
const sub = (x) => x.part + (each(x) ? " · lb each" : "")

export function screen({ data, st, set, phone, today, readAt, busy, failed, actions }) {
  const f = st.filters
  const go = (more) => () => set({ open: null, ...more }, true)
  const filter = (more) => set({ filters: { ...f, ...more } })
  const clear = (more) => () => set({ open: null, filters: { ...f, ...more } })
  const X = (key) => data.exercises.get(key)
  const { from, to } = dates(f, today)
  const scoresOf = (p) => p.scores.filter((s) => (!from || s.day >= from) && (!to || s.day <= to))
  const picked = data.people.filter(matches(f))
  const person = st.tab === "person" ? data.people.find((p) => p.id === st.person) : null
  const only = st.tab === "exercise" ? st.exercise : null
  const people = person ? [person] : picked
  const workouts = slice(data, f, today, people, only)
  const lifts = byExercise(workouts)
  const narrowed = only !== null || f.exs.length > 0 || f.parts.length > 0
  const toPerson = (p) => go({ tab: "person", person: p.id, part: "exercises", workout: null, all: {} })
  const toExercise = (x, who = null) => go({ tab: "exercise", exercise: x.key, all: {}, ...(who ? { filters: { ...f, who: [who.id] } } : {}) })
  const reset = () => set({ open: null, filters: NO_FILTERS })

  // ---- the pieces every screen shares
  const anyOn = JSON.stringify(f) !== JSON.stringify(NO_FILTERS)
  const nothing = (words = "Nothing here with these filters.") => div("none", h("p", null, words), anyOn && h("button", { class: "soft", onclick: reset }, "Clear filters"))
  const heading = (words, side) => div("h2", h("h2", null, words), side && span("small dim", side))
  const back = (words, tap) => h("button", { class: "back", onclick: tap }, icon("back"), words)
  const seg = (label, items, now, tap) => h("nav", { class: "seg", "aria-label": label }, items.map(([k, t]) => h("button", { "aria-current": now === k ? "true" : null, onclick: tap(k) }, t)))
  const track = (share) => div("track", h("div", { style: { width: `${share.toFixed(1)}%` } }))
  // A long list shows its first rows, and the rest on a tap.
  const some = (key, list, n) => [list.slice(0, st.all[key] ?? n), list.length > (st.all[key] ?? n)
    && h("button", { class: "soft more", onclick: () => set({ all: { ...st.all, [key]: (st.all[key] ?? n) + 100 } }) }, `Show more of ${whole(list.length)}`)]
  const sorted = (rows, key) => {
    const [by, way] = st.sort[key]
    return rows.slice().sort((a, b) => {
      const x = a.by[by], y = b.by[by]
      if (x === y) return 0
      if (x === null || x === undefined) return 1
      if (y === null || y === undefined) return -1
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * way
    })
  }
  const head = (key, columns) => h("thead", null, h("tr", null, columns.map(([by, words, width, right]) => {
    const [now, way] = st.sort[key], on = by && now === by
    return h("th", { scope: "col", class: right ? "right" : "", style: { width: `${width}%` }, "aria-sort": on ? (way < 0 ? "descending" : "ascending") : null },
      by ? h("button", { onclick: () => set({ sort: { ...st.sort, [key]: [by, on ? -way : by === "name" ? 1 : -1] } }) }, words, on && h("span", { "aria-hidden": "true" }, way < 0 ? "↓" : "↑")) : words)
  })))
  const td = (cls, ...kids) => h("td", { class: cls }, ...kids)
  const th = (...kids) => h("th", { scope: "row" }, ...kids)
  const name = (words, tap) => h("button", { class: "name", onclick: tap }, words)
  const fig = (value, words, cls = "") => div("", span(`block num big ${cls}`, value), span("tiny dim", words))
  const stat = ([value, words]) => div("", div("num", value), div("small dim", words))
  const at = (v, most) => `${Math.max(0, Math.min(100, (100 * v) / most)).toFixed(2)}%`
  const dots = (a) => {
    const most = Math.max(1, ...a.estimates) * 1.02
    return h("div", { class: "strip", role: "img", "aria-label": `Estimated max of ${count(a.estimates.length, "person", "people")}, average ${whole(a.estimate)}` },
      a.all.filter((g) => g.estimate !== null).map((g) => h("div", { class: "dot", style: { left: at(g.estimate, most) }, title: `${g.person.name} ${whole(g.estimate)}` })),
      h("div", { class: "tickmark", style: { left: at(a.estimate, most) } }))
  }

  // ---- header and filters
  const header = h("header", { class: "top" }, div("word lit", "Plateonic"),
    seg("Screens", [["overview", "Overview"], ["people", "People"], ["exercises", "Exercises"]], { person: "people", exercise: "exercises" }[st.tab] ?? st.tab, (k) => go({ tab: k, all: {} })),
    div("tools", h("span", { class: "read small dim", role: "status" }, busy ?? `Read at ${readAt}`),
      h("button", { class: "round", "aria-label": "Refresh", "aria-busy": busy ? "true" : "false", onclick: actions.refresh }, icon("refresh")),
      h("button", { class: "round", "aria-label": "Sign out", onclick: actions.signOut }, icon("out"))))

  const label = (list, none, one, many) => (list.length === 0 ? none : list.length === 1 ? one(list[0]) : `${list.length} ${many}`)
  const more = [f.plan, f.goal, f.experience, f.sex].filter((a) => a.length).length + (f.source !== "all" ? 1 : 0)
  const values = (get) => [...new Set(data.people.map(get))].filter(Boolean).sort()
  const byName = [...data.exercises.values()].sort((a, b) => a.name.localeCompare(b.name))
  const hit = (words) => words.toLowerCase().includes(st.q.trim().toLowerCase())
  const chips = (title, items) => items.length > 0 && [div("tiny dim", title), div("group", items.map(([words, on, tap]) => h("button", { class: "chip", "aria-pressed": on ? "true" : "false", onclick: tap }, words)))]
  const many = (title, key, items) => chips(title, items.map((v) => [v, f[key].includes(v), () => filter({ [key]: plus(f[key], v) })]))
  const pick = (words, side, on, tap) => h("button", { class: "pick", "aria-pressed": on ? "true" : "false", onclick: tap }, span("cut", words), side && span("tiny dim", side), span("tick", on && icon("tick", 20)))
  const search = (words) => h("input", { class: "field", type: "search", "aria-label": words, placeholder: words, value: st.q, autocomplete: "off", oninput: (e) => set({ q: e.target.value }) })
  const date = (words, value, change) => h("label", null, words, h("input", { class: "field", type: "date", value, max: today, onchange: (e) => e.target.value && change(e.target.value) }))
  const pills = [
    {
      key: "range", words: f.range === "custom" ? `${dayText(f.from, today)} to ${dayText(f.to, today)}` : RANGES.find((r) => r[0] === f.range)[1], on: f.range !== "all", off: { range: "all", from: "", to: "" }, title: "Dates",
      body: () => [div("list", RANGES.map(([k, t]) => pick(t, null, f.range === k, clear({ range: k, from: "", to: "" })))),
        div("between", date("From", from || data.first || today, (v) => filter({ range: "custom", from: v, to: (to || today) < v ? v : to || today })),
          date("To", to || today, (v) => filter({ range: "custom", from: (from || data.first || v) > v ? v : from || data.first || v, to: v })))],
    },
    !person && {
      key: "who", words: label(f.who, "Everyone", (id) => data.people.find((p) => p.id === id)?.name ?? "1 person", "people"), on: f.who.length > 0, off: { who: [] }, title: "People",
      body: () => [search("Find by email"), div("list", data.people.filter((p) => hit(p.email)).map((p) => pick(p.email, p.plan.label, f.who.includes(p.id), () => filter({ who: plus(f.who, p.id) }))))],
    },
    st.tab !== "exercise" && {
      key: "exs", words: f.parts.length && !f.exs.length ? label(f.parts, "", (m) => m, "muscles") : label(f.exs, "All exercises", (k) => X(k)?.name ?? "1 exercise", "exercises"), on: narrowed, off: { exs: [], parts: [] }, title: "Exercises",
      body: () => [search("Find an exercise"), many("Muscle", "parts", [...new Set(byName.map((x) => x.part))].sort()),
        div("list", byName.filter((x) => hit(x.name) && (!f.parts.length || f.parts.includes(x.part))).map((x) => pick(x.name, x.part, f.exs.includes(x.key), () => filter({ exs: plus(f.exs, x.key) }))))],
    },
    {
      key: "more", words: more ? `${more} more` : "More filters", on: more > 0, off: { plan: [], goal: [], experience: [], sex: [], source: "all" }, title: "More filters",
      body: () => [!person && [many("Plan", "plan", ["On a plan", "Free", data.people.some((p) => p.plan.group === "Sandbox") && "Sandbox"].filter(Boolean)), many("Goal", "goal", values((p) => p.goal)), many("Experience", "experience", values((p) => p.experience)), many("Sex, where given", "sex", values((p) => p.sex))],
        chips("Workouts", [["all", "All"], ["app", "Logged in Plateonic"], ["imported", "Imported"]].map(([k, t]) => [t, f.source === k, () => filter({ source: k })]))],
    },
  ].filter(Boolean)
  const open = pills.find((p) => p.key === st.open)
  const sheet = (p) => h("div", { class: "pop", role: "dialog", "aria-label": p.title, key: `pop ${p.key}` }, phone && div("head", p.title, h("button", { class: "do small", onclick: () => set({ open: null }) }, "Done")), p.body())
  const nPeople = new Set(workouts.map((w) => w.person)).size
  const found = st.tab === "people" ? null : `${count(nPeople, "person", "people")} · ${count(workouts.length, "workout")} · ${count(setCount(workouts), "set")}`
  const filters = (counted) => [
    h("div", { class: "filters", role: "group", "aria-label": "Filters" },
      pills.map((p, i) => div(`holder ${i === pills.length - 1 ? "last" : ""}`,
        div(`pill ${p.on ? "on" : ""}`, h("button", { class: "open", "aria-haspopup": "dialog", "aria-expanded": st.open === p.key ? "true" : "false", onclick: () => set({ open: st.open === p.key ? null : p.key, q: "" }) }, span("cut", p.words), !p.on && icon("down")),
          p.on && h("button", { class: "x", "aria-label": `Clear ${p.title.toLowerCase()}`, onclick: clear(p.off) }, icon("x", 16))),
        !phone && st.open === p.key && sheet(p))),
      anyOn && h("button", { class: "plain", onclick: reset }, "Clear all"),
      !phone && span("count dim", counted)),
    phone && div("count small dim", counted),
  ]

  // ---- overview
  function overview() {
    const n = followed(workouts), bars = weeks(workouts, today, !phone ? 12 : innerWidth < 370 ? 6 : 8), most = Math.max(1, ...bars.map((b) => b.n))
    const steps = funnel(data, people), all = [...lifts].map(([k, g]) => [X(k), across(g)])
    const records = all.filter(([, a]) => a.top.load > 0).sort((a, b) => b[1].sets - a[1].sets).slice(0, 6)
    const gains = [...lifts].flatMap(([k, g]) => [...g.values()].map((v) => [X(k), v])).filter(([, g]) => g.estimates.length > 3 && g.change >= 1).sort((a, b) => b[1].change - a[1].change).slice(0, 6)
    const row = (tap, a, b, right) => h("button", { class: "row", onclick: tap }, span("", span("block cut name", a), span("block cut small dim", b)), right)
    const or = (rows, words) => (rows.length ? div("bleed", rows) : h("p", { class: "dim" }, words))
    return div("stack",
      div("card stats", [[whole(people.length), people.length === 1 ? "Account" : "Accounts"], [whole(nPeople), "Trained"], [whole(people.filter((p) => p.plan.group === "On a plan").length), "On a plan now"], [whole(workouts.length), "Workouts"], [whole(setCount(workouts)), "Sets"]].map(stat)),
      div("side", div("card wide", heading("Workouts a week"), h("div", { class: "bars", role: "img", "aria-label": `Workouts a week, ${bars.map((b) => b.n).join(", ")}` },
        bars.map((b) => div(b.now ? "now" : "", div("num", whole(b.n)), h("div", { class: "bar", style: { height: `${Math.max(3, Math.round((b.n / most) * 150))}px` } }), b.now ? "Now" : `${+b.start.slice(5, 7)}/${+b.start.slice(8)}`)))),
        div("card", heading("From sign-up to paying"), steps.map(([t, v]) => div("meter", t, track((100 * v) / Math.max(1, steps[0][1])), span("num", whole(v)))))),
      div("card", heading("What people did beside the plan", `${whole(n.all)} sets`),
        n.all ? [div("share", ["met", "more", "less", "traded"].map((k, i) => h("div", { class: `s${i}`, style: { "flex-grow": String(n[k]), "flex-basis": "0" } }))),
          div("shares", [["met", "As planned"], ["more", "More"], ["less", "Less"], ["traded", "Traded weight for reps"]].map(([k, t], i) => div("", h("i", { class: `s${i}` }), div("", div("num", percent(n[k], n.all)), div("small dim", t)))))]
          : h("p", { class: "dim" }, "No sets with a plan here.")),
      div("side",
        div("card", heading("Most lifted", "lb"), or(records.map(([x, a]) => row(toExercise(x), x.name, `${a.top.person.name}, ${dayText(a.top.day, today)}`, lift(x, a.top))), "Nothing lifted here.")),
        div("card", heading("Biggest gains", "est. max, lb"), or(gains.map(([x, g]) => row(toExercise(x, g.person), x.name, g.person.name, span("", span("block num big up", `▲ ${whole(g.change)}`), span("small dim", `${whole(g.estimates[0].v)} to ${whole(g.estimate)}`)))), "None yet in these dates.")),
        div("card", heading("Latest workouts"), or(workouts.slice(-6).reverse().map((w) => row(go({ tab: "person", person: w.person.id, part: phone ? "workout" : "workouts", workout: w.id, all: {} }), w.person.name, `${w.title} · ${count(w.entries.length, "exercise")}`, span("small dim", ago(w.day, today)))), "No workouts here."))))
  }

  // ---- people
  function everyone() {
    const did = new Map()
    for (const w of workouts) { const o = did.get(w.person) ?? { n: 0 }; o.n++; o.last = w.day; did.set(w.person, o) }
    const shown = picked.filter((p) => p.email.toLowerCase().includes(st.find.trim().toLowerCase()) && (!narrowed || did.has(p)))
    const rows = sorted(shown.map((p) => {
      const o = did.get(p) ?? { n: 0, last: null }, score = scoresOf(p).at(-1)?.score ?? null
      return { p, o, score, last: o.last || (!from && !to) ? ago(o.last, today) : "Not in these dates", by: { name: p.email.toLowerCase(), last: o.last, n: o.n, score, plan: p.plan.label, free: p.free, signed: p.signed, way: p.way, version: p.version } }
    }), "people")
    const [list, rest] = some("people", rows, 200)
    const find = h("input", { class: "field", type: "search", "aria-label": "Find by email", placeholder: "Find by email", value: st.find, autocomplete: "off", oninput: (e) => set({ find: e.target.value }), style: { "max-width": phone ? "none" : "300px", "margin-bottom": "16px" } })
    const counted = picked.length === data.people.length && shown.length === picked.length ? count(shown.length, "person", "people") : `${whole(shown.length)} of ${count(data.people.length, "person", "people")}`
    const free = (p) => (p.free === null ? "–" : `${p.free} of 3`)
    const body = rows.length === 0 ? div("card", nothing("Nobody matches.")) : phone
      ? div("card people", list.map((r) => h("button", { class: "row", onclick: toPerson(r.p) }, span("", span("block cut name", r.p.email), span("block cut small dim", `${r.p.plan.label === "Free" ? `Free, ${free(r.p)} used` : r.p.plan.label} · ${count(r.o.n, "workout")}`)), span("small dim", r.last))), rest)
      : div("card tight scroll", h("table", null, head("people", [["name", "Account", 24], ["last", "Last workout", 12], ["n", "Workouts", 8, 1], ["score", "Strength", 8, 1], ["plan", "Plan", 14], ["free", "Free used", 9], ["signed", "Signed up", 9], ["way", "Method", 8], ["version", "Version", 8]]),
        h("tbody", null, list.map((r) => h("tr", null, th(name(r.p.email, toPerson(r.p))), td("", r.last), td("right num mid", whole(r.o.n)), td("right num mid", whole(r.score)), td(r.p.plan.active ? "" : "dim", r.p.plan.label), td("", free(r.p)), td("", dayText(r.p.signed, today)), td("", r.p.way), td("", r.p.version ?? "–"))))), rest)
    return [counted, [find, body]]
  }

  // ---- exercises, across everyone the filters leave
  function exercises() {
    const rows = sorted([...lifts].map(([k, g]) => { const x = X(k), a = across(g); return { x, a, by: { name: x.name.toLowerCase(), top: a.top.load, average: a.average, heaviest: a.heaviest, estimate: a.estimate, people: a.people, sets: a.sets } } }), "exercises")
    if (rows.length === 0) return div("card", nothing())
    const [list, rest] = some("exercises", rows, 100), by = (a) => `${a.top.person.name}, ${dayText(a.top.day, today)}`
    if (phone) return [list.map(({ x, a }) => h("button", { class: "card tile", onclick: toExercise(x) },
      div("first", span("", span("block name", x.name), span("small dim", `${sub(x)} · ${count(a.people, "person", "people")}`)), span("right", lift(x, a.top), span("block cut tiny dim", by(a)))),
      a.average !== null && div("figs", fig(whole(a.average), "Avg weight"), fig(whole(a.heaviest), "Avg heaviest"), fig(whole(a.estimate), "Avg est. max")), a.estimates.length > 0 && dots(a))), rest]
    return div("card tight scroll", h("table", null, head("exercises", [["name", "Exercise", 18], ["top", "Most lifted", 17], ["average", "Avg weight", 9, 1], ["heaviest", "Avg heaviest", 10, 1], ["estimate", "Avg est. max", 10, 1], [null, "Est. max, a dot per person", 22], ["people", "People", 6, 1], ["sets", "Sets", 8, 1]]),
      h("tbody", null, list.map(({ x, a }) => h("tr", null, th(name(x.name, toExercise(x)), div("small dim", sub(x))), td("", lift(x, a.top), div("small dim cut", by(a))), td("right num big", whole(a.average)), td("right num big", whole(a.heaviest)), td("right num big", whole(a.estimate)), td("", a.estimates.length > 0 && dots(a)), td("right", whole(a.people)), td("right", whole(a.sets)))))), rest)
  }

  // ---- one exercise, person by person
  function exercise() {
    const x = X(st.exercise), top = [back("Exercises", go({ tab: "exercises", all: {} })), h("h1", { class: "title lit" }, x.name), h("p", { class: "dim", style: { padding: "2px 0 18px" } }, x.part + (each(x) ? " · weights are one dumbbell" : x.kind === "body" ? " · est. max counts bodyweight" : ""))]
    if (!lifts.has(x.key)) return [top, div("card", nothing())]
    const a = across(lifts.get(x.key)), solo = a.people === 1, [t1, t2] = topWords(x, a.top), n = count(a.people, "person", "people")
    const four = [["Most lifted", t1, t2, `${a.top.person.name}, ${dayText(a.top.day, today)}`, "brass"], ["Average weight", whole(a.average), lb(x), solo ? count(a.sets, "set") : `${n}, ${count(a.sets, "set")}`],
      [solo ? "Heaviest" : "Average heaviest", whole(a.heaviest), lb(x), n], [solo ? "Est. max" : "Average est. max", whole(a.estimate), lb(x), a.estimates.length ? count(a.estimates.length, "person", "people") : "Nothing to estimate from"]]
    const most = Math.max(1, ...a.all.map((g) => Math.max(g.estimate ?? 0, g.top.load))) * 1.02, step = [5, 10, 25, 50, 100, 200].find((k) => most / k <= 6) ?? 400
    const strip = (g) => { const end = g.estimate ?? g.top.load, start = g.average ?? 0
      return h("div", { class: "strip", role: "img", "aria-label": `Average ${whole(g.average)}, heaviest ${topWords(x, g.top).join(" ")}, estimated max ${whole(g.estimate)}` },
        h("div", { class: "span", style: { left: at(Math.min(start, end), most), width: at(Math.abs(end - start), most) } }), h("div", { class: "avg", style: { left: at(start, most) } }), g.estimate !== null && h("div", { class: "max", style: { left: at(end, most) } }), h("div", { class: "heavy", style: { left: at(g.top.load, most) } })) }
    const loaded = a.average !== null
    const byBest = a.all.slice().sort((p, q) => (q.estimate ?? 0) - (p.estimate ?? 0) || q.top.load - p.top.load || q.top.reps - p.top.reps), [list, rest] = some("persons", byBest, 50)
    const about = (p) => [p.sex, p.experience].filter(Boolean).join(" · "), key = (cls, t) => span("key", h("span", { class: cls }), t)
    const heaviest = (g) => (g.top.load > 0 ? `${exact(g.top.load)} × ${g.top.reps}` : topWords(x, g.top).join(" ").trim())
    const persons = div("card", heading("Person by person"), loaded && div("keys", key("avg", "Average weight"), key("heavy", "Heaviest"), key("max", "Est. max")),
      phone ? list.map((g) => { const [c, cls] = change(g.change)
        return h("button", { class: "person", onclick: toPerson(g.person) }, div("", span("name cut", g.person.name), span("num big", loaded ? whole(g.estimate) : heaviest(g))), loaded && strip(g), loaded && div("small", span("dim", `avg ${whole(g.average)} · heaviest ${heaviest(g)}`), span(`${cls} num`, c))) })
        : div("scroll", h("table", { style: { "min-width": "860px" } }, h("thead", null, h("tr", null, h("th", { scope: "col", style: { width: "17%" } }, "Person"),
          h("th", { scope: "col", style: { width: "45%" } }, loaded ? h("div", { class: "strip scale", "aria-label": "Scale in lb" }, Array.from({ length: Math.floor(most / step) + 1 }, (_, k) => h("span", { style: { left: at(k * step, most) } }, String(k * step)))) : ""),
          [["Avg weight", 9], ["Heaviest", 11], ["Est. max", 9], ["Change", 9]].map(([t, w]) => h("th", { scope: "col", class: "right", style: { width: `${w}%` } }, t)))),
        h("tbody", null, list.map((g) => { const [c, cls] = change(g.change)
          return h("tr", null, th(name(g.person.name, toPerson(g.person)), div("small dim", about(g.person))), td("", loaded && strip(g)), td("right num mid", whole(g.average)), td("right num mid", heaviest(g)), td("right num big", whole(g.estimate)), td(`right ${cls}`, c)) })))), rest)
    const reps = a.all.flatMap((g) => g.sets), by = [["1–5", 1, 5], ["6–8", 6, 8], ["9–12", 9, 12], ["13 and up", 13, Infinity]].map(([t, lo, hi]) => { const s = reps.filter((r) => r.reps >= lo && r.reps <= hi).map((r) => r.load); return [t, s.length, s.length ? s.reduce((p, q) => p + q, 0) / s.length : null, s.length ? highest(s) : null] })
    const log = a.all.flatMap((g) => g.log).sort((p, q) => q.at - p.at)
    return [top, div("stack", div("card four", four.map(([t, v, u, s, cls]) => div("", div("small dim", t), div("", span(`num ${cls ?? ""}`, v), " ", span("dim", v === "–" ? "" : u)), div("small dim", s)))), persons,
      loaded && div("side", a.all.some((g) => g.estimates.length > 1) && div("card wide", heading("Est. max over time", "lb"), lines(a.all)),
        div("card", heading("By reps", "lb"), div("reps first tiny dim", span("", "Reps"), span(""), h("span", { class: "right" }, "Average"), h("span", { class: "right" }, "Heaviest")),
          by.map(([t, n2, mean, max]) => div("reps", span("name", t), div("", track((100 * n2) / reps.length), div("tiny dim", count(n2, "set"))), span("num mid right", whole(mean)), span("num mid right brass", max === null ? "–" : exact(max)))))),
      div("card", heading("Latest sets"), div("log", log.slice(0, phone ? 6 : 12).map((l) => h("button", { class: "row", onclick: go({ tab: "person", person: l.person.id, part: phone ? "workout" : "workouts", workout: l.workout, all: {} }) }, span("", span("block name cut", l.person.name), span("block sets", l.sets.map((t) => (t.load > 0 ? `${exact(t.load)} × ${t.reps}` : `${t.reps}`)).join("   "))), span("small dim", dayText(l.day, today)))))))]
  }

  // Everyone's estimate over time; past ten people only the ten strongest are named.
  function lines(all) {
    const w = phone ? 318 : 620, H = 250, series = all.filter((g) => g.estimates.length > 0)
    const days = series.flatMap((g) => g.estimates.map((e) => dayNumber(e.day))), v = series.flatMap((g) => g.estimates.map((e) => e.v))
    const d0 = least(days), d1 = Math.max(highest(days), d0 + 1), lo = least(v) * 0.94, hi = highest(v) * 1.03
    const px = (d) => 6 + ((dayNumber(d) - d0) / (d1 - d0)) * (w - 106), py = (y) => 12 + ((hi - y) / (hi - lo)) * (H - 46)
    const named = series.slice().sort((a, b) => b.estimate - a.estimate).slice(0, 10)
    let last = -99
    const place = new Map(named.map((g) => [g, (last = Math.max(py(g.estimate), last + 15))]))
    const over = Math.max(0, last - (H - 34))
    return h("svg", { class: "chart", role: "img", "aria-label": "Each person’s estimated max over time", viewBox: `0 0 ${w} ${H}` }, h("path", { class: "base", d: `M6 ${H - 26}H${w - 100}` }),
      series.map((g) => { const e = g.estimates.at(-1), who = g.person.name.split(/[.@]/)[0]
        return h("g", { class: "g" }, h("title", null, `${g.person.name}, ${whole(g.estimates[0].v)} to ${whole(g.estimate)}`), h("polyline", { class: "line", points: g.estimates.map((p) => `${px(p.day).toFixed(1)},${py(p.v).toFixed(1)}`).join(" ") }), h("circle", { class: "end", cx: px(e.day).toFixed(1), cy: py(e.v).toFixed(1), r: 4.5 }),
          place.has(g) && h("text", { class: "who", x: w - 90, y: (place.get(g) - over + 4).toFixed(1) }, `${who.length > 8 ? `${who.slice(0, 7)}…` : who} ${whole(e.v)}`)) }),
      h("text", { x: 6, y: H - 7 }, dayText(iso(d0), today)), h("text", { x: w - 100, y: H - 7, "text-anchor": "end" }, dayText(iso(d1), today)))
  }

  // ---- one person
  function onePerson() {
    const p = person, n = followed(workouts), scores = scoresOf(p)
    const span7 = workouts.length ? Math.max(1, (dayNumber(to || today) - dayNumber(workouts[0].day) + 1) / 7) : 1
    const list = workouts.slice().reverse(), chosen = list.find((w) => w.id === st.workout) ?? list[0]
    if (phone && st.part === "workout" && chosen) return [back(p.name, go({ part: "workouts" })), div("card", workout(chosen))]
    const facts = [p.plan.label, p.free !== null && `${p.free} of 3 free used`, p.signed && `Joined ${dayText(p.signed, today)} with ${p.way}`, p.goal, p.experience, p.place && p.place + (p.days ? `, ${p.days} days a week` : ""), p.version && `Version ${p.version}`, p.saved ? `Copy saved ${dayText(p.saved, today)}` : "No saved copy yet"].filter(Boolean)
    const stats = [[whole(workouts.length), "Workouts"], [(workouts.length / span7).toFixed(1), "A week"], [whole(setCount(workouts)), "Sets"], [percent(n.met + n.more, n.all), phone ? "As planned or more" : "Sets as planned or more"], [whole(scores.at(-1)?.score), "Strength score"]]
    return [back("People", go({ tab: "people", all: {} })), h("h1", { class: "title email lit" }, p.email ? [p.email.split("@")[0], h("wbr"), `@${p.email.split("@").slice(1).join("@")}`] : "No email"), div("facts dim", facts.map((t) => span("", t))),
      div("stack", div("card stats", stats.map(stat)), div("parts", seg("This person", [["exercises", "Exercises"], ["workouts", "Workouts"]], st.part === "exercises" ? "exercises" : "workouts", (k) => go({ part: k }))),
        st.part === "exercises" ? [theirLifts(), score(p, scores)] : div("side", div("card workouts", list.length === 0 ? nothing("No workouts with these filters.") : workoutList(list, chosen)), !phone && chosen && div("card oneworkout", workout(chosen))))]
  }

  function theirLifts() {
    // Beside everyone else the filters leave, whoever is picked under People.
    const all = byExercise(slice(data, { ...f, who: [] }, today, data.people.filter(matches({ ...f, who: [] })), null))
    const rows = sorted([...lifts].map(([k, g]) => {
      const x = X(k), v = g.get(person), others = all.has(k) ? across(all.get(k)).estimates : [], average = others.length > 1 ? others.reduce((a, b) => a + b, 0) / others.length : null
      const vs = v.estimate !== null && average ? Math.round(100 * (v.estimate / average - 1)) : null
      return { x, v, vs, by: { name: x.name.toLowerCase(), top: v.top.load, average: v.average, estimate: v.estimate, change: v.change, vs, sets: v.sets.length } }
    }), "lifts")
    if (rows.length === 0) return div("card", nothing(person.saved && !anyOn ? "No workouts yet." : person.saved ? undefined : "No saved copy yet."))
    const beside = (v) => (v === null ? "–" : v === 0 ? "Average" : `${v > 0 ? "+" : "−"}${Math.abs(v)}%`), [list, rest] = some("lifts", rows, 100)
    const to1 = (x) => toExercise(x, person)
    if (phone) return h("div", null, list.map(({ x, v, vs }) => { const [c, cls] = change(v.change)
      return h("button", { class: "card tile", onclick: to1(x) }, div("first", span("", span("block name", x.name), span("small dim", `${sub(x)} · ${count(v.sets.length, "set")}`)), span("right", lift(x, v.top), span("block tiny dim", dayText(v.top.day, today)))),
        v.estimate !== null && div("figs of4", fig(whole(v.average), "Avg weight"), fig(whole(v.estimate), "Est. max"), fig(c, "Change", cls), fig(beside(vs), "vs average"))) }), rest)
    const spark = (e) => { const y = e.map((p) => p.v), lo = least(y), hi = Math.max(highest(y), lo + 1), at2 = (v) => (31 - ((v - lo) / (hi - lo)) * 24).toFixed(1)
      return h("svg", { class: "chart", width: 156, height: 36, viewBox: "0 0 156 36", "aria-hidden": "true", style: { width: "156px", "max-width": "100%" } }, h("polyline", { class: "line", points: y.map((v, i) => `${(4 + (i / (y.length - 1)) * 142).toFixed(1)},${at2(v)}`).join(" ") }), h("circle", { cx: 146, cy: at2(y.at(-1)), r: 4, fill: "#F2F0EB" })) }
    return div("card tight scroll", h("table", null, head("lifts", [["name", "Exercise", 20], ["top", "Most lifted", 14], ["average", "Avg weight", 9, 1], ["estimate", "Est. max", 9, 1], ["change", "Change", 9, 1], [null, "Est. max over time", 17], ["vs", "Beside everyone’s average", 15, 1], ["sets", "Sets", 7, 1]]),
      h("tbody", null, list.map(({ x, v, vs }) => { const [c, cls] = change(v.change)
        return h("tr", null, th(name(x.name, to1(x)), div("small dim", sub(x))), td("", lift(x, v.top), div("small dim", dayText(v.top.day, today))), td("right num big", whole(v.average)), td("right num big", whole(v.estimate)), td(`right ${cls}`, c), td("", v.estimates.length > 1 && spark(v.estimates)), td("right num mid", beside(vs)), td("right", whole(v.sets.length))) }))), rest)
  }

  function score(p, scores) {
    const why = { copy: "No saved copy yet.", unread: "This person’s copy couldn’t be read.", old: "Not in this copy. It comes from an app version that didn’t keep scores yet.", body: "Not in this copy. The app sends scores only when bodyweight, sex and birth year were all typed in, not taken from Apple Health.", none: "None yet. The app keeps a score on days the Strength tab is opened." }[p.noScore]
      ?? (scores.length === 0 ? "No score in these dates." : null)
    const chart = () => {
      const w = phone ? 318 : 560, H = 190, v = scores.map((s) => s.score), lo = least(v) - 2, hi = highest(v) + 2, d0 = dayNumber(scores[0].day), d1 = dayNumber(scores.at(-1).day)
      const pts = scores.map((s) => [10 + ((dayNumber(s.day) - d0) / Math.max(1, d1 - d0)) * (w - 60), 16 + ((hi - s.score) / (hi - lo)) * (H - 56)].map((n) => n.toFixed(1))), [ex, ey] = pts.at(-1)
      return h("svg", { class: "chart", role: "img", "aria-label": `Strength score, ${v[0]} to ${v.at(-1)}`, viewBox: `0 0 ${w} ${H}` }, h("polygon", { class: "area", points: `10,${H - 28} ${pts.join(" ")} ${ex},${H - 28}` }), h("path", { class: "base", d: `M10 ${H - 28}H${ex}` }), h("polyline", { class: "line", points: pts.join(" ") }), h("circle", { class: "end", cx: ex, cy: ey, r: 6 }),
        h("text", { class: "score", x: +ex + 12, y: +ey + 6 }, String(v.at(-1))), d1 > d0 && [h("text", { x: 10, y: (+pts[0][1] - 12).toFixed(1) }, String(v[0])), h("text", { x: 10, y: H - 8 }, dayText(scores[0].day, today))], h("text", { x: ex, y: H - 8, "text-anchor": d1 > d0 ? "end" : "start" }, dayText(scores.at(-1).day, today)))
    }
    const muscles = Object.entries(scores.at(-1)?.muscles ?? {}).filter(([, v]) => Number.isFinite(v)).sort((a, b) => b[1] - a[1])
    return div("side", div("card", heading("Strength score, as the app showed it"), why ? h("p", { class: "dim", style: { "max-width": "440px" } }, why) : chart()),
      muscles.length > 0 && div("card", heading("By muscle, newest"), div("muscles", muscles.map(([m, v]) => div("meter", muscleName(m), track(Math.max(0, Math.min(100, v))), span("num", String(v)))))))
  }

  function workoutList(list, chosen) {
    const [shown, rest] = some("workouts", list, phone ? 12 : 11)
    return [shown.map((w) => { const n = followed([w])
      return h("button", { class: "row", "aria-current": !phone && w === chosen ? "true" : null, onclick: phone ? go({ part: "workout", workout: w.id }) : () => set({ workout: w.id }) },
        span("", span("block cut name", w.title), span("block cut small dim", `${count(w.entries.length, "exercise")} · ${n.all ? `${percent(n.met + n.more, n.all)} as planned or more` : w.imported ? "imported" : "no plan"}`)), span("small dim", dayText(w.day, today))) }), rest]
  }

  function workout(w) {
    const n = followed([w])
    const unit = (x) => ({ time: "seconds", band: "band and reps", body: "reps" })[x.kind] ?? lb(x)
    const words = (load, reps, band) => (reps === null ? "–" : band !== null ? `Band ${band} × ${reps}` : load ? `${exact(load)} × ${reps}` : `${reps}`)
    const verdict = { met: ["As planned", "dim"], more: ["▲ More", "up"], less: ["▼ Less", ""], traded: ["Traded", ""] }
    return [h("h2", { style: { "font-size": "26px", "line-height": "35px", "font-weight": "600" } }, w.title), div("dim", `${dayText(w.day, today)} · ${w.minutes} min`),
      div("dim", n.all ? [`${n.met} as planned`, `${n.more} more`, `${n.less} less`, n.traded && `${n.traded} traded`].filter(Boolean).join(" · ") : w.imported ? "No plan: imported" : "No plan"), w.note && h("p", { style: { "padding-top": "8px", "font-size": "16px" } }, `“${w.note}”`),
      div("did", w.entries.map((e) => { let i = 0; const x = X(e.x)
        return div("", div("head", name(x.name, toExercise(x)), span("small dim", e.skipped ? "Skipped" : unit(x))), e.note && div("small dim", `“${e.note}”`), div("set first tiny dim", ["Set", "Planned", "Did", ""].map((t) => span("", t))),
          e.sets.map((t) => { const [v, cls] = verdict[beside(t)] ?? ["", ""]
            return div("set", span("dim", t.warm ? "Warm-up" : String(++i)), span("num dim", words(t.askLoad, t.askReps, t.askBand)), span("num", t.done ? words(t.load, t.reps, t.band) : "–"), span(`small ${cls}`, t.done ? v : "Not done")) })) }))]
  }

  let counted = found, body
  if (st.tab === "people") [counted, body] = everyone()
  else body = { overview, exercises, exercise, person: onePerson }[st.tab]()
  return h("div", null, header, open && h("button", { class: "veil", "aria-label": "Close filter", tabindex: -1, onclick: () => set({ open: null }) }), filters(counted), phone && open && sheet(open),
    failed && h("div", { class: "notice", role: "alert" }, `${failed} These figures are from ${readAt}.`, h("button", { class: "soft", onclick: actions.refresh }, "Try again")),
    data.unread > 0 && h("div", { class: "notice", role: "alert" }, `${count(data.unread, "copy", "copies")} couldn’t be read, so ${data.unread === 1 ? "that person’s" : "those people’s"} training is missing here.`, h("button", { class: "soft", onclick: actions.refresh }, "Try again")),
    h("main", { key: `${st.tab} ${st.person} ${st.exercise}` }, body))
}

const iso = (n) => new Date(n * 86_400_000).toISOString().slice(0, 10)
