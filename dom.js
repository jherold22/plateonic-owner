// Draws the page. `h` describes an element; `draw` changes what is on the page to match, keeping each element that
// stays, so a field keeps its cursor, a date picker stays open and a list keeps its place. Text only ever goes in as
// text, and only what `h` itself made is an element: a value from someone's data that is shaped like one is words.

const SVG = new Set("svg path circle rect line polyline polygon g text title".split(" "))

const made = new WeakSet()
export function h(tag, attrs, ...kids) {
  const v = { tag, attrs: attrs ?? {}, kids: kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false && k !== "").map((k) => (typeof k === "object" && made.has(k) ? k : String(k))) }
  made.add(v)
  return v
}

const handle = (event) => event.currentTarget.on?.[event.type]?.(event)

function dress(el, attrs, old) {
  el.on ??= {}
  for (const name of Object.keys(old)) if (!(name in attrs)) {
    if (name.startsWith("on")) delete el.on[name.slice(2)]
    else if (name === "style") el.style.cssText = ""
    else el.removeAttribute(name)
  }
  for (const [name, value] of Object.entries(attrs)) {
    if (name === "key") continue
    if (name.startsWith("on")) {
      const type = name.slice(2)
      if (!(type in el.on)) el.addEventListener(type, handle)
      el.on[type] = value
    } else if (name === "style") {
      for (const p of Object.keys(old.style ?? {})) if (!(p in value)) el.style.removeProperty(p)
      for (const [p, v] of Object.entries(value)) el.style.setProperty(p, v)
    } else if (name === "value") {
      if (el.value !== value) el.value = value
    } else if (value === false || value === null || value === undefined) el.removeAttribute(name)
    else if (old[name] !== value) el.setAttribute(name, value === true ? "" : value)
  }
}

function make(v, svg) {
  if (typeof v === "string") return document.createTextNode(v)
  svg = v.tag === "svg" || (svg && SVG.has(v.tag))
  const el = svg ? document.createElementNS("http://www.w3.org/2000/svg", v.tag) : document.createElement(v.tag)
  dress(el, v.attrs, {})
  for (const k of v.kids) el.append(make(k, svg))
  return el
}

// `key` marks a part as its own: a different key is drawn afresh.
const same = (a, b) => (typeof a === "string" || typeof b === "string" ? typeof a === typeof b : a.tag === b.tag && a.attrs.key === b.attrs.key)

function patch(el, now, was) {
  if (typeof now === "string") { if (now !== was) el.data = now; return }
  dress(el, now.attrs, was.attrs)
  const svg = el.namespaceURI.endsWith("svg")
  for (let i = 0; i < now.kids.length; i++) {
    const a = now.kids[i], b = was.kids[i]
    if (b === undefined) el.append(make(a, svg))
    else if (same(a, b)) patch(el.childNodes[i], a, b)
    else el.childNodes[i].replaceWith(make(a, svg))
  }
  while (el.childNodes.length > now.kids.length) el.lastChild.remove()
}

export function draw(root, now) {
  if (root.drawn && same(now, root.drawn)) patch(root.firstChild, now, root.drawn)
  else root.replaceChildren(make(now, false))
  root.drawn = now
}
