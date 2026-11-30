// Reading a client list from CSV text, for ImportClientsSheet. Kept apart from the sheet so
// the rules can be checked on their own (node src/coach/importClients.test.mjs).

export const MAX_ROWS = 300

// Splits CSV text into rows of cells: commas or semicolons, quoted cells with commas,
// line breaks or doubled quotes inside them.
export function parseCsv(text) {
  const clean = text.replace(/^\uFEFF/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ','
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++ } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === sep) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim()))
}

const norm = (h) => h.toLowerCase().replace(/[^a-z]/g, '')
const FIND = {
  full: ['name', 'fullname', 'clientname', 'client', 'contactname', 'displayname'],
  first: ['firstname', 'first', 'givenname', 'forename'],
  last: ['lastname', 'last', 'surname', 'familyname'],
  email: ['email', 'emailaddress', 'clientemail', 'mail', 'emailid'],
  phone: ['phone', 'mobile', 'phonenumber', 'mobilenumber', 'cell', 'cellphone', 'contactnumber', 'mobilephone', 'telephone'],
  goal: ['goal', 'goals', 'primarygoal', 'fitnessgoal', 'objective'],
}

// Which column holds what, from the header row. null when not found.
export function mapColumns(header) {
  const keys = header.map(norm)
  const at = (names) => {
    const i = keys.findIndex((k) => names.includes(k))
    return i >= 0 ? i : null
  }
  return { full: at(FIND.full), first: at(FIND.first), last: at(FIND.last), email: at(FIND.email), phone: at(FIND.phone), goal: at(FIND.goal) }
}

// Rows of { full_name, email, phone, goal, problem } ready to show and save.
export function readClients(text, existing = []) {
  const rows = parseCsv(text)
  if (rows.length < 2) return { error: "That file doesn't have a header row and at least one client." }
  const cols = mapColumns(rows[0])
  if (cols.full === null && cols.first === null) return { error: "Couldn't find a name column. Add a column called Name (or First name and Last name) and try again." }
  const get = (r, i) => (i === null ? '' : (r[i] ?? '').trim())
  const known = new Set(existing.map((c) => (c.email ?? '').toLowerCase()).filter(Boolean))
  const seen = new Set()
  const out = rows.slice(1, MAX_ROWS + 1).map((r) => {
    const full_name = (get(r, cols.full) || [get(r, cols.first), get(r, cols.last)].filter(Boolean).join(' ')).replace(/\s+/g, ' ')
    const email = get(r, cols.email).toLowerCase()
    let problem = null
    if (!full_name) problem = 'No name'
    else if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) problem = "Email doesn't look right"
    else if (email && known.has(email)) problem = 'Already one of your clients'
    else if (email && seen.has(email)) problem = 'Listed twice'
    if (email) seen.add(email)
    return { full_name, email: email || null, phone: get(r, cols.phone) || null, goal: get(r, cols.goal) || null, problem }
  }).filter((r) => r.full_name || r.email)
  return { rows: out, more: rows.length - 1 > MAX_ROWS }
}
