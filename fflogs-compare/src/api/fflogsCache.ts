// What FF Logs answered, kept in this browser (IndexedDB) so it outlives a reload. Only what the app's own public client
// may see gets here, and no tokens. Every failure (storage off, full, broken) just means it isn't kept: it's then only in
// memory until the page closes.

const DB_NAME = 'fflogs-cache'
const STORE = 'entries'
// Raise it when what's kept changes shape: everything older is dropped
const VERSION = 1
const MAX_SIZE = 60_000_000 // characters of JSON, all entries together
const MAX_UNUSED_MS = 30 * 24 * 60 * 60 * 1000
const MAX_IN_MEMORY = 300

export interface Kept<T> {
  value: T
  at: number // when FF Logs gave it
}
export interface Entry {
  key: string
  code?: string // the report it's from, to drop all of one together
  value: unknown
}
// size and used are indexed, so making room doesn't have to read the entries themselves
type Row = { key: string; code?: string; at: number; used: number; size: number; json: string }

const memory = new Map<string, Row>()
let opened: Promise<IDBDatabase | undefined> | undefined
// Raised by clearCache, so an answer that was still on its way then isn't kept
let era = 0
export const cacheEra = () => era

function open() {
  opened ??= new Promise<IDBDatabase | undefined>((resolve) => {
    const request = indexedDB.open(DB_NAME, VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (db.objectStoreNames.contains(STORE)) db.deleteObjectStore(STORE)
      const store = db.createObjectStore(STORE, { keyPath: 'key' })
      store.createIndex('code', 'code')
      store.createIndex('used', ['used', 'size'])
    }
    request.onsuccess = () => {
      const db = request.result
      // Another tab has a newer version of the app
      db.onversionchange = () => db.close()
      resolve(db)
    }
    request.onerror = request.onblocked = () => resolve(undefined)
  }).catch(() => undefined)
  return opened
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = tx.onabort = () => reject(tx.error)
  })

// Runs work on the store. Whether it worked out.
async function withStore(mode: IDBTransactionMode, work: (store: IDBObjectStore) => void): Promise<boolean> {
  try {
    const db = await open()
    if (!db) return false
    const tx = db.transaction(STORE, mode)
    work(tx.objectStore(STORE))
    await done(tx)
    return true
  } catch {
    return false
  }
}

function parse<T>(row: Row | undefined): Kept<T> | undefined {
  if (!row) return undefined
  try {
    return { value: JSON.parse(row.json) as T, at: row.at }
  } catch {
    return undefined
  }
}

export async function readCache<T>(keys: string[]): Promise<(Kept<T> | undefined)[]> {
  const rows = new Map<string, Row>()
  await withStore('readonly', (store) => {
    for (const key of keys) {
      const request = store.get(key)
      request.onsuccess = () => request.result && rows.set(key, request.result as Row)
    }
  })
  // Once a day is enough to know what's still in use
  const now = Date.now()
  const touched = [...rows.values()].filter((row) => now - row.used > 24 * 60 * 60 * 1000)
  if (touched.length) void withStore('readwrite', (store) => touched.forEach((row) => store.put({ ...row, used: now })))
  return keys.map((key) => parse<T>(memory.get(key) ?? rows.get(key)))
}

// since: cacheEra() from before FF Logs was asked
export async function writeCache(entries: Entry[], since: number) {
  if (since !== era || !entries.length) return
  const now = Date.now()
  const rows = entries.map(({ key, code, value }): Row => {
    const json = JSON.stringify(value)
    return { key, ...(code && { code }), at: now, used: now, size: json.length, json }
  })
  const put = () => withStore('readwrite', (store) => rows.forEach((row) => store.put(row)))
  // It can be full: make room once
  if ((await put()) || ((await makeRoom(MAX_SIZE / 2)) && (await put()))) {
    for (const { key } of rows) memory.delete(key)
    if (since !== era) await removeFromCache(rows.map((row) => row.key))
    else scheduleTidy()
    return
  }
  if (since !== era) return
  for (const row of rows) memory.set(row.key, row)
  for (const key of [...memory.keys()].slice(0, Math.max(0, memory.size - MAX_IN_MEMORY))) memory.delete(key)
}

export async function removeFromCache(keys: string[]) {
  for (const key of keys) memory.delete(key)
  if (keys.length) await withStore('readwrite', (store) => keys.forEach((key) => store.delete(key)))
}

// Everything from these reports
export async function removeReports(codes: string[]) {
  for (const row of memory.values()) if (row.code && codes.includes(row.code)) memory.delete(row.key)
  if (!codes.length) return
  await withStore('readwrite', (store) => {
    for (const code of codes) {
      const request = store.index('code').getAllKeys(code)
      request.onsuccess = () => request.result.forEach((key) => store.delete(key))
    }
  })
}

export async function clearCache() {
  era++
  memory.clear()
  await withStore('readwrite', (store) => store.clear())
}

// Drops what hasn't been used for long, and then the longest unused until the rest is at most this big
function makeRoom(size: number) {
  return withStore('readwrite', (store) => {
    let total = 0
    const oldest = Date.now() - MAX_UNUSED_MS
    const request = store.index('used').openKeyCursor(null, 'prev')
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) return
      const [used, entrySize] = cursor.key as [number, number]
      total += entrySize
      if (total > size || used < oldest) store.delete(cursor.primaryKey)
      cursor.continue()
    }
  })
}

let tidying: ReturnType<typeof setTimeout> | undefined
function scheduleTidy() {
  clearTimeout(tidying)
  tidying = setTimeout(() => makeRoom(MAX_SIZE), 5000)
}
