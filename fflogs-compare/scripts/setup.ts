// Gets a fresh clone ready to log in to: makes the local account "admin" and claims a character for it, which is then the
// one My logs shows.
//   npm run setup                            claims Ki To (Moogle)
//   npm run setup -- <Lodestone link or id>  claims another character
//   npm run setup -- --reset-password        also gives an existing admin account a new password
// ADMIN_PASSWORD in the environment or .env is the password to set; without it, one is made up and shown once.
// Safe to run again, also while the dev server is up: it only adds what's missing.
//
// For development only. It skips the proof that a character is yours (the code in its Lodestone profile), so it refuses to
// touch a production database.
import { randomBytes } from 'node:crypto'
import { isAbsolute, relative, resolve } from 'node:path'

const USERNAME = 'admin'
const KI_TO = 'https://eu.finalfantasyxiv.com/lodestone/character/16487377/'
const MIN_PASSWORD = 8 // as registering asks for

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

const args = process.argv.slice(2)
const resetPassword = args.includes('--reset-password')
const [link = KI_TO, ...extra] = args.filter((arg) => arg !== '--reset-password')
if (extra.length || link.startsWith('-')) fail('Usage: npm run setup -- [Lodestone link or id] [--reset-password]')

// Before server/db.ts is imported: that opens the database and migrates it
const project = resolve(import.meta.dirname, '..')
const fromProject = relative(project, resolve(process.env.DB_PATH ?? './data/app.db'))
if (process.env.NODE_ENV === 'production' || fromProject.startsWith('..') || isAbsolute(fromProject)) {
  fail('This is for local development only: NODE_ENV is production, or DB_PATH is outside this project.')
}

const { db, transaction } = await import('../server/db.ts')
const { hashPassword } = await import('../server/auth.ts')
const { parseLodestoneId, readLodestone } = await import('../server/characters.ts')

const lodestoneId = parseLodestoneId(link)
if (!lodestoneId) fail(`Not a Lodestone character link or id: ${link}`)

// --- The account ---

async function newPassword() {
  const wanted = process.env.ADMIN_PASSWORD
  if (wanted && wanted.length < MIN_PASSWORD) fail(`ADMIN_PASSWORD must be at least ${MIN_PASSWORD} characters`)
  const password = wanted || randomBytes(12).toString('base64url')
  return { hash: await hashPassword(password), shown: wanted ? 'the one in ADMIN_PASSWORD' : `${password}   (not shown again)` }
}

const findUser = () => db.prepare('SELECT id FROM users WHERE username = ?').get(USERNAME) as { id: number } | undefined
let user = findUser()
if (!user) {
  const { hash, shown } = await newPassword()
  db.prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)').run(USERNAME, hash, Date.now())
  user = findUser()!
  console.log(`Made the account "${USERNAME}". Password: ${shown}`)
} else if (resetPassword) {
  const { hash, shown } = await newPassword()
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id)
  console.log(`Gave the account "${USERNAME}" a new password: ${shown}`)
} else {
  console.log(`The account "${USERNAME}" exists already; its password is unchanged (--reset-password gives it a new one).`)
}
const userId = user.id

// --- The character ---

const claim = db.prepare('SELECT user_id, name, world FROM character_claims WHERE lodestone_id = ?').get(lodestoneId) as
  | { user_id: number; name: string; world: string }
  | undefined
if (claim && claim.user_id !== userId) fail(`${claim.name} (${claim.world}) is claimed by another account in this database; left as it is.`)

if (claim) {
  console.log(`${claim.name} (${claim.world}) is claimed already.`)
} else {
  const { character } = await readLodestone(lodestoneId).catch((err: unknown) =>
    fail(`${err instanceof Error ? err.message : err}\nThe account is ready, but this character was not added: run this again to add it.`),
  )
  // As when claiming it on the site: the FF Logs character, unless the account has picked one
  const isFFLogs = transaction(() => {
    const hasFFLogs = db.prepare('SELECT 1 FROM character_claims WHERE user_id = ? AND fflogs = 1').get(userId)
    db.prepare(
      `INSERT INTO character_claims (lodestone_id, user_id, name, world, data_center, avatar, verified_at, fflogs) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(lodestoneId, userId, character.name, character.world, character.dataCenter ?? null, character.avatar ?? null, Date.now(), hasFFLogs ? 0 : 1)
    return !hasFFLogs
  })
  console.log(`Claimed ${character.name} (${character.world})${isFFLogs ? ', now the FF Logs character' : ''}.`)
}

console.log('\nStart the app with "npm run dev" and log in at http://localhost:5173/login')
if (!process.env.VITE_FFLOGS_CLIENT_ID || !process.env.VITE_FFLOGS_CLIENT_SECRET) {
  console.log('The log comparison also needs FF Logs credentials in .env: see Requirements in the README.')
}
