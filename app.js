// Signing in, reading everyone's copy once, and drawing the screen that is open. What is read stays in this page's
// memory and goes when it closes; Refresh reads it all again.

import { draw, h } from "./dom.js"
import { personOf, readCopy, tellApart } from "./copies.js"
import { NO_FILTERS, today } from "./figures.js"
import { screen } from "./views.js"
import * as server from "./server.js"

const root = document.getElementById("page")
const narrow = matchMedia("(max-width: 760px)")
const FIRST = {
  tab: "overview", person: null, exercise: null, part: "exercises", workout: null, filters: NO_FILTERS, open: null, q: "", find: "", all: {},
  sort: { exercises: ["sets", -1], people: ["last", -1], lifts: ["sets", -1] },
}
const SAYS = {
  invalid_credentials: "That email and password don’t match.", mfa_verification_failed: "That code isn’t right. Try the next one.", mfa_challenge_expired: "That took too long. Try the next code.",
  over_request_rate_limit: "Too many tries. Wait a minute.", refused: "This account can’t open the dashboard.", offline: "Couldn’t reach the server. Check the connection.",
}
const said = (e) => SAYS[e.word] ?? (e.status === 429 ? SAYS.over_request_rate_limit : "Something went wrong. Try again.")

let gate = null       // { step: "password" | "code" | "wait", factor, wrong, busy, words }
let data = null, readAt = "", busy = null, failed = null, reading = 0
let st = FIRST, trail = [FIRST], here = 0

function show() {
  // Never inside another page's frame, where taps could be stolen.
  if (window.top !== window.self) return
  if (gate) return draw(root, gateway())
  draw(root, screen({ data, st, set, phone: narrow.matches, today: today(), readAt, busy, failed, actions: { refresh, signOut } }))
}

// A move to another screen can be taken back with the browser's own Back. The address never changes and says nothing.
function set(more, move = false) {
  if (more.open) returnTo = document.activeElement
  st = { ...st, ...more }
  if (move) {
    trail = [...trail.slice(0, here + 1), st]
    here++
    history.pushState({ here }, "")
  } else trail[here] = st
  show()
  if (move) scrollTo(0, 0)
  if (more.open && !narrow.matches) root.querySelector(".pop input[type=search], .pop button")?.focus()
  if (more.open === null && returnTo?.isConnected && !move) { returnTo.focus({ preventScroll: true }); returnTo = null }
}
let returnTo = null
addEventListener("popstate", (e) => {
  if (gate || !trail[e.state?.here ?? 0]) return
  here = e.state?.here ?? 0
  st = trail[here] = { ...trail[here], open: null }
  show()
})
addEventListener("keydown", (e) => { if (e.key === "Escape" && !gate && st.open) set({ open: null }) })
narrow.addEventListener("change", show)

// ---- reading

async function each(list, atOnce, work) {
  const queue = list.slice()
  await Promise.all(Array.from({ length: atOnce }, async () => { while (queue.length) await work(queue.shift()) }))
}

// False when it was left behind, by signing out or a newer read; then its progress and its errors are nobody's either.
async function read(progress) {
  const mine = ++reading
  try { return await readAll(mine, (n, of) => { if (mine === reading) progress(n, of) }) } catch (e) { if (mine !== reading) return false; throw e }
}

async function readAll(mine, progress) {
  const now = Date.now()
  const { people: rows } = await (await server.dashboard({ ask: "people" })).json()
  const next = { people: rows.map((r) => personOf(r, now)), exercises: new Map(), workouts: [], unread: 0, first: null }
  const saved = next.people.filter((p) => p.saved)
  let done = 0
  progress(0, saved.length)
  await each(saved, 6, async (p) => {
    if (mine !== reading) return   // signed out, or read again: nothing more is asked for
    let doc = null
    // Each try is a line in the record of access, so three at most, and only when another could go better.
    for (let tries = 1; tries <= 3 && mine === reading; tries++) {
      try { doc = await server.copyOf(p.id); break } catch (e) {
        if (e.status === 401 || e.status === 403) throw e
        if (e.word === "no_copy" || e.word === "not_a_copy" || tries === 3 || mine !== reading) break
        await new Promise((r) => setTimeout(r, 500 * tries))
      }
    }
    if (mine !== reading) return
    try {
      for (const w of readCopy(p, doc, next.exercises)) next.workouts.push(Object.assign(w, { person: p }))
    } catch { next.unread++; p.noScore = "unread" }
    progress(++done, saved.length)
  })
  if (mine !== reading) return false
  next.workouts.sort((a, b) => a.at - b.at)
  next.people.sort((a, b) => a.email.localeCompare(b.email))
  next.first = next.workouts.reduce((d, w) => (!d || w.day < d ? w.day : d), null)
  tellApart(next.people)
  data = next
  readAt = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
  return true
}

async function begin() {
  gate = { step: "wait", words: "Reading…", share: 0 }
  show()
  try {
    if (!(await read((n, of) => { gate = { step: "wait", words: of ? `Reading ${n} of ${of}` : "Reading…", share: of ? n / of : 0 }; show() }))) return
    gate = null
    settle()
  } catch (e) { return stopped(e) }
  show()
}

async function refresh() {
  if (busy) return
  busy = "Reading…"
  failed = null
  show()
  try { if (!(await read((n, of) => { busy = `Reading ${n} of ${of}`; show() }))) return } catch (e) { busy = null; if (e.status === 401 || e.status === 403) return stopped(e); failed = e.word === "offline" ? "Couldn’t reach the server." : "Couldn’t refresh."; return show() }
  busy = null
  settle()
  show()
}

// Who or what was open may be gone after a refresh, on this screen or on one that Back leads to: its list opens instead.
function settle() {
  trail = trail.map((s) => {
    const f = s.filters, kept = { ...s, filters: { ...f, who: f.who.filter((id) => data.people.some((p) => p.id === id)), exs: f.exs.filter((k) => data.exercises.has(k)) } }
    if (s.tab === "person" && !data.people.some((p) => p.id === s.person)) return { ...kept, tab: "people", person: null, workout: null }
    if (s.tab === "exercise" && !data.exercises.has(s.exercise)) return { ...kept, tab: "exercises", exercise: null }
    return kept
  })
  st = trail[here]
}

function forget() {
  reading++
  data = null; busy = null; failed = null; st = FIRST; trail = [FIRST]; here = 0
}

async function stopped(e) {
  const gone = e.status === 401 || e.status === 403
  if (!gone) { gate = { step: "again", wrong: said(e) }; return show() }
  forget()
  await server.signOut()   // nothing to say when it can't be told: the server ended this sign-in itself
  gate = { step: "password", wrong: e.word === "refused" ? SAYS.refused : e.word === "second_step" ? "It’s been a week. Sign in again." : "You were signed out." }
  show()
}

async function signOut() {
  forget()
  gate = { step: "password", busy: true }
  show()
  const told = await server.signOut()
  gate = { step: "password", wrong: told ? null : "Signed out on this device, but the server couldn’t be reached. That sign-in stops working within a week." }
  show()
}

// ---- signing in

async function tryPassword(form) {
  gate = { ...gate, busy: true, wrong: null }
  show()
  try {
    await server.password(form.elements.email.value.trim(), form.elements.password.value)
    // Asked before any authenticator is set up, so an ordinary account that lands here is turned away untouched.
    try { await server.dashboard({ ask: "people" }) } catch (e) { if (e.word !== "second_step") throw e }
    gate = { step: "code", factor: await server.secondStep() }
  } catch (e) {
    await server.signOut()
    gate = { step: "password", wrong: said(e) }
  }
  show()
  root.querySelector(gate.wrong ? "[name=password]" : "[name=code]")?.focus()
}

async function tryCode(form) {
  gate = { ...gate, busy: true, wrong: null }
  show()
  try {
    await server.code(gate.factor.id, form.elements.code.value.replace(/\D/g, ""))
    return begin()
  } catch (e) {
    if (e.word === "signed_out") return stopped(e)
    form.elements.code.value = ""
    gate = { ...gate, busy: false, wrong: said(e) }
    show()
    form.elements.code.focus()
  }
}

function gateway() {
  const wrong = gate.wrong && h("p", { class: "wrong", role: "alert" }, gate.wrong)
  const send = (work) => (e) => { e.preventDefault(); if (!gate.busy) work(e.target) }
  const go = (words) => h("button", { class: "do", type: "submit", disabled: !!gate.busy }, words)
  if (gate.step === "wait") return h("div", { key: "wait" }, h("div", { class: "gate", role: "status" }, h("h1", null, "Plateonic"), h("p", { class: "dim", style: { "padding-bottom": "14px" } }, gate.words), h("div", { class: "track" }, h("div", { style: { width: `${Math.round(gate.share * 100)}%` } }))))
  if (gate.step === "again") return h("div", { key: "again" }, h("div", { class: "gate" }, h("h1", null, "Plateonic"), h("form", { onsubmit: send(begin) }, wrong, go("Try again")), h("button", { class: "plain", onclick: signOut }, "Sign out")))
  if (gate.step === "code") {
    const s = gate.factor.setup
    return h("div", { key: "code" }, h("div", { class: "gate", style: s ? { "padding-top": "72px" } : {} }, h("h1", null, s ? "Set up your authenticator" : "Authenticator code"),
      s && h("div", { class: "setup" }, h("p", { class: "dim" }, "Scan this with your authenticator app."), h("img", { src: s.picture.startsWith("data:") ? s.picture : `data:image/svg+xml;utf8,${encodeURIComponent(s.picture)}`, alt: "Code to scan with an authenticator app" }),
        h("p", { class: "dim" }, "On this phone? ", h("a", { href: s.link }, "Open it in your app"), ", or type this key in:"), h("p", { class: "secret" }, s.key)),
      h("form", { onsubmit: send(tryCode) }, h("label", null, "6 digits from your authenticator app", h("input", { class: "field code", name: "code", type: "text", inputmode: "numeric", autocomplete: "one-time-code", maxlength: 7, required: true })), wrong, go("Sign in")),
      h("button", { class: "plain", onclick: signOut, style: { "margin-top": "10px" } }, "Start over")))
  }
  return h("div", { key: "password" }, h("div", { class: "gate" }, h("h1", null, "Plateonic"), h("form", { onsubmit: send(tryPassword) },
    h("label", null, "Email", h("input", { class: "field", name: "email", type: "email", autocomplete: "username", required: true })), h("label", null, "Password", h("input", { class: "field", name: "password", type: "password", autocomplete: "current-password", required: true })), wrong, go("Continue"))))
}

history.replaceState({ here: 0 }, "")
if (server.signedIn()) begin()
else { gate = { step: "password" }; show() }
