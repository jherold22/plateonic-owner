// Talks to Supabase: sign-in with a password and an authenticator code, and the dashboard's one function. What is
// asked for goes in the body, never in an address. The sign-in stays on this device until Sign out; nobody's data is
// ever stored.

import { PROJECT_KEY, PROJECT_URL } from "./config.js"

const PLACE = "plateonic-owner"
export class Refused extends Error { constructor(word, status = 0) { super(word); this.word = word; this.status = status } }

// The sign-in, shared by every tab of this browser through its storage; without storage, for this visit only.
let session = null, stored = false, turn = 0
try { session = JSON.parse(localStorage.getItem(PLACE)); stored = session !== null } catch { /* no storage */ }

const shaped = (next) => ({ access: next.access_token, refresh: next.refresh_token, until: Date.now() + (next.expires_in - 60) * 1000 })
function keep(next) {
  session = next
  try { next ? localStorage.setItem(PLACE, JSON.stringify(next)) : localStorage.removeItem(PLACE); stored = next !== null } catch { stored = false }
}
// Another tab may have renewed the sign-in, or ended it.
function look() {
  if (stored) try { session = JSON.parse(localStorage.getItem(PLACE)); stored = session !== null } catch { /* as it was */ }
  return session
}
export const signedIn = () => session !== null
// One renewal or sign-out at a time, over all tabs: a renewal used twice ends the sign-in.
const alone = (work) => (navigator.locks ? navigator.locks.request(PLACE, work) : work())

async function ask(path, body, token, method = "POST") {
  let r
  try {
    r = await fetch(PROJECT_URL + path, {
      method, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
      headers: { apikey: PROJECT_KEY, "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch { throw new Refused("offline") }
  if (r.ok) return r
  const said = await r.json().catch(() => ({}))
  throw new Refused(typeof said.error === "string" ? said.error : said.error_code ?? said.code ?? "try_again", r.status)
}

const renewed = async (old) => shaped(await (await ask("/auth/v1/token?grant_type=refresh_token", { refresh_token: old.refresh })).json())
let refreshing = null
async function token() {
  if (!look()) throw new Refused("signed_out", 401)
  if (Date.now() < session.until) return session.access
  // Many copies are asked for at once; the sign-in is renewed once for all of them.
  refreshing ??= alone(async () => {
    const mine = turn
    if (!look()) throw new Refused("signed_out", 401)
    if (Date.now() < session.until) return
    try {
      const next = await renewed(session)
      if (mine === turn) keep(next)
      else late = next   // signed out meanwhile: signOut ends this one
    } catch (e) {
      if (e.status >= 400 && e.status < 500 && e.status !== 429) { if (mine === turn) keep(null); throw new Refused("signed_out", 401) }
      throw e
    }
  }).finally(() => { refreshing = null })
  await refreshing
  if (!session) throw new Refused("signed_out", 401)
  return session.access
}
let late = null

export async function dashboard(question) {
  return ask("/functions/v1/owner-dashboard", question, await token())
}

// A small file can unpack into more than a phone can hold, so the bytes are counted on the way. Years of training are
// a few MB.
const MOST_BYTES = 64 * 1024 * 1024
export async function copyOf(account) {
  const r = await dashboard({ ask: "copy", account })
  const packed = new Uint8Array(await r.arrayBuffer())   // all of it first: cut off on the way is worth another try
  const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip")).getReader(), text = new TextDecoder()
  try {
    let words = "", bytes = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if ((bytes += value.length) > MOST_BYTES) throw new Error("too big")
      words += text.decode(value, { stream: true })
    }
    const doc = JSON.parse(words + text.decode())
    if (doc === null || typeof doc !== "object") throw new Error("not a copy")
    return doc
  } catch {
    reader.cancel().catch(() => {})
    throw new Refused("not_a_copy")
  }
}

export async function password(email, secret) {
  const next = shaped(await (await ask("/auth/v1/token?grant_type=password", { email, password: secret })).json())
  turn++
  keep(next)
}

// The authenticator to ask for, or a new one to set up when there is none yet.
export async function secondStep() {
  const user = await (await ask("/auth/v1/user", undefined, await token(), "GET")).json()
  const totp = (user.factors ?? []).filter((f) => f.factor_type === "totp")
  const ready = totp.find((f) => f.status === "verified")
  if (ready) return { id: ready.id }
  for (const f of totp) await ask(`/auth/v1/factors/${f.id}`, undefined, await token(), "DELETE")   // set-ups never finished
  const made = await (await ask("/auth/v1/factors", { factor_type: "totp", friendly_name: "Owner dashboard", issuer: "Plateonic owner" }, await token())).json()
  return { id: made.id, setup: { picture: made.totp.qr_code, key: made.totp.secret, link: made.totp.uri } }
}

export async function code(factor, digits) {
  const { id } = await (await ask(`/auth/v1/factors/${factor}/challenge`, {}, await token())).json()
  const mine = turn, next = shaped(await (await ask(`/auth/v1/factors/${factor}/verify`, { challenge_id: id, code: digits }, await token())).json())
  if (mine === turn) keep(next)
}

// Gone from this device at once; then the server ends the sign-in too, with a token that still works. False when the
// server couldn't be told.
export async function signOut() {
  const was = look()
  turn++
  keep(null)
  if (!was) return true
  return alone(async () => {
    let now = was
    try { now = JSON.parse(localStorage.getItem(PLACE)) ?? late ?? was } catch { now = late ?? was }   // renewed just now, here or in another tab
    late = null
    keep(null)
    try {
      if (Date.now() >= now.until) now = await renewed(now)
      await ask("/auth/v1/logout?scope=local", {}, now.access)
    } catch (e) { return e.status >= 400 && e.status < 500 && e.status !== 429 }   // refused: it had ended already
    return true
  })
}
