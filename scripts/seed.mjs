// Seeds the Firestore emulator with a test Family. "Bearer owner" bypasses security rules.
import { existsSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const PROJECT = 'demo-kraftigere'
export const MEMBERS = ['alice@example.com', 'bob@example.com']
export const OUTSIDER = 'eve@example.com'

// The emulators of `npm run dev`, or the tests' own (firebase.test.json): emulators:exec and
// playwright.config.ts set these.
export const FIRESTORE_HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'

const documents = `http://${FIRESTORE_HOST}/v1/projects/${PROJECT}/databases/(default)/documents`
const headers = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }

// Since firebase-tools 15.34 the Firestore emulator sometimes answers 409 ("Transaction
// lock timeout") while the last test's writes settle, so a conflict is retried.
async function request(url, init) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, init)
    if (res.status !== 409 || attempt === 5) return res
    await new Promise((resolve) => setTimeout(resolve, 200 * attempt))
  }
}

// Clears all Firestore data and Auth accounts in the emulators. A write from the last test
// can still land after the clear, so Firestore is cleared until it stays empty.
export async function reset() {
  for (const url of [
    `http://${FIRESTORE_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
    `http://${AUTH_HOST}/emulator/v1/projects/${PROJECT}/accounts`,
  ]) {
    const res = await request(url, { method: 'DELETE' })
    if (!res.ok) throw new Error(`reset failed: ${url} ${res.status}`)
  }
  for (let attempt = 1; !(await firestoreEmpty()); attempt++) {
    if (attempt === 10) throw new Error('reset failed: Firestore not empty')
    await new Promise((resolve) => setTimeout(resolve, 200))
    await request(`http://${FIRESTORE_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, {
      method: 'DELETE',
    })
  }
}

async function firestoreEmpty() {
  const res = await request(`${documents}:listCollectionIds`, { method: 'POST', headers, body: '{}' })
  if (!res.ok) throw new Error(`reset check failed: ${res.status}`)
  return ((await res.json()).collectionIds ?? []).length === 0
}

// Signs in to the Auth emulator with Google, creating the account the first time. The emulator
// accepts an unsigned JSON ID token. Returns its answer: localId, idToken, refreshToken, expiresIn.
export async function signInWithIdp(email) {
  const idToken = JSON.stringify({ sub: email, email, email_verified: true, name: email.split('@')[0] })
  const res = await fetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requestUri: 'http://localhost',
      postBody: `id_token=${encodeURIComponent(idToken)}&providerId=google.com`,
      returnSecureToken: true,
    }),
  })
  if (!res.ok) throw new Error(`Google sign-in failed: ${email} ${res.status} ${await res.text()}`)
  return res.json()
}

// Creates Google accounts in the Auth emulator so its sign-in popup lists them.
async function seedAccounts() {
  for (const email of [...MEMBERS, OUTSIDER]) await signInWithIdp(email)
}

export async function seed() {
  await seedAccounts()
  await setMembers(MEMBERS)
  await restoreOdaLink()
}

// In `npm run dev`, Kraft's Oda client and each Family Member's tokens, which the functions
// mirrored to ODA_LINK_FILE, come back, so a restart stays linked. A file from before Oda Links
// were personal has no `links`, so only its client comes back. The e2e emulators don't set
// ODA_LINK_FILE.
async function restoreOdaLink() {
  const file = process.env.ODA_LINK_FILE
  if (!file || !existsSync(file)) return
  const { client, links = {} } = JSON.parse(readFileSync(file, 'utf8'))
  const writes = [
    ...(client ? [['config/odaClient', client]] : []),
    ...Object.entries(links).filter(([, tokens]) => tokens).map(([email, tokens]) => [`odaLinks/${email}`, { tokens }]),
  ]
  for (const [path, data] of writes) {
    const res = await request(`${documents}/${path}`, { method: 'PATCH', headers, body: JSON.stringify({ fields: toFields(data) }) })
    if (!res.ok) throw new Error(`Oda Link restore failed: ${res.status} ${await res.text()}`)
  }
  console.log(`Restored Oda: ${client ? 'the client' : 'no client'}; links for ${Object.keys(links).join(', ') || 'nobody'}`)
}

// Plain JSON objects, strings and numbers as Firestore REST fields.
function toFields(object) {
  const value = (v) =>
    typeof v === 'string' ? { stringValue: v }
    : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
    : { mapValue: { fields: toFields(v) } }
  return Object.fromEntries(Object.entries(object).filter(([, v]) => v != null).map(([k, v]) => [k, value(v)]))
}

// Replaces the Family's members, as the Admin would in the console.
export async function setMembers(members) {
  const res = await request(`${documents}/config/family`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      fields: { members: { arrayValue: { values: members.map((m) => ({ stringValue: m })) } } },
    }),
  })
  if (!res.ok) throw new Error(`seed failed: ${res.status} ${await res.text()}`)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await seed()
  console.log(`Seeded Family: ${MEMBERS.join(', ')} (outsider: ${OUTSIDER})`)
}
