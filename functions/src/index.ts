import { randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { GoogleGenAI, ThinkingLevel } from '@google/genai'
import { applicationDefault, initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { logger, setGlobalOptions } from 'firebase-functions/v2'
import { HttpsError, onCall, onRequest, type CallableRequest } from 'firebase-functions/v2/https'
import { onMessagePublished } from 'firebase-functions/v2/pubsub'
import { overBudget, removeBilling } from './killSwitch.js'
import {
  OdaAuthError,
  addOperations,
  callbackUrl,
  fillEntries,
  odaClient,
  onePackEach,
  packChanges,
  packRequest,
  pkce,
  removeOperations,
  resultsPerQuery,
  searchResults,
  substituteEntries,
  summarizeCart,
  unavailableProducts,
  undoChange,
  waitingLine,
  type BasketLine,
  type Registration,
  type Tokens,
} from './oda.js'

const REGION = 'europe-west1'
const emulator = process.env.FUNCTIONS_EMULATOR === 'true'

// Close to the Family, and capped so a bug or a flood can't run up a bill. Callables need an
// App Check token, except in the emulator; odaCallback can't have one, as oda.com's redirect
// can't carry it, and its state check guards it instead.
setGlobalOptions({ region: REGION, maxInstances: 2, enforceAppCheck: !emulator })

initializeApp()
const db = getFirestore()

// Tests point this at a fake Oda.
const oda = odaClient(process.env.ODA_BASE_URL ?? 'https://oda.com')

// Kraft's registration with Oda, shared by every Oda Link. The rules deny it to every client.
type OdaClient = Registration & { redirectUri: string }
const clientRef = db.doc('config/odaClient')

// A Family Member's Oda Link: a sign-in under way, and the tokens. By email, as Family Members
// are identified by it. The rules deny it to every client; only these functions read and write it.
type OdaLink = {
  pending?: { state: string; verifier: string; returnTo: string; startedAt: number }
  tokens?: Tokens
  refreshingUntil?: number
}
const linkRef = (email: string) => db.collection('odaLinks').doc(email)

async function readClient() {
  return (await clientRef.get()).data() as OdaClient | undefined
}

async function readLink(email: string) {
  return ((await linkRef(email).get()).data() ?? {}) as OdaLink
}

// In `npm run dev` only, the client and every Family Member's tokens are mirrored to a gitignored
// file that scripts/seed.mjs restores, so restarting the emulators keeps the links and doesn't
// register a new client on oda.com.
async function mirrorLinks() {
  const file = process.env.ODA_LINK_FILE
  if (!file || !emulator) return
  const links = Object.fromEntries((await db.collection('odaLinks').get()).docs.map((d) => [d.id, d.get('tokens')]))
  await writeFile(file, JSON.stringify({ client: await readClient(), links }, null, 2) + '\n', { mode: 0o600 })
}

// A sign-in left this long is abandoned.
const PENDING_MS = 10 * 60 * 1000

// Only Family Members may use Oda and Gemini. Returns the caller's email.
async function requireFamily(req: CallableRequest) {
  const email = req.auth?.token.email
  if (!email) throw new HttpsError('unauthenticated', 'Not signed in')
  const members = ((await db.doc('config/family').get()).data()?.members ?? []) as string[]
  if (!members.includes(email)) throw new HttpsError('permission-denied', 'Not a Family Member')
  return email
}

// Starts linking the caller's own Oda account: returns the oda.com URL where they sign in and
// approve. The state names them, so the callback knows whose link it is.
export const odaLinkStart = onCall(async (req) => {
  const email = await requireFamily(req)
  const origin = req.rawRequest.headers.origin
  if (!origin || !/^https?:\/\/[^/]+$/.test(origin)) throw new HttpsError('invalid-argument', 'No origin to return to')
  const redirectUri = callbackUrl(process.env.GCLOUD_PROJECT!, REGION, emulator ? req.rawRequest.headers.host : undefined)

  const saved = await readClient()
  // Registered once; again only if the callback moved, as when the emulator's port changes.
  const client = saved?.redirectUri === redirectUri ? saved : { ...(await oda.register(redirectUri)), redirectUri }
  if (client !== saved) await clientRef.set(client satisfies OdaClient)
  const { verifier, challenge } = pkce()
  const state = `${randomBytes(16).toString('base64url')}.${Buffer.from(email).toString('base64url')}`
  await linkRef(email).set(
    { pending: { state, verifier, returnTo: `${origin}/`, startedAt: Date.now() } } satisfies OdaLink,
    { merge: true },
  )
  await mirrorLinks()
  return { url: oda.authorizeUrl(client.clientId, redirectUri, challenge, state) }
})

// The redirect URI: exchanges the code for the Family Member's tokens and sends them back to Kraft.
export const odaCallback = onRequest(async (req, res) => {
  const state = typeof req.query.state === 'string' ? req.query.state : ''
  const email = Buffer.from(state.split('.')[1] ?? '', 'base64url').toString()
  const client = await readClient()
  const { pending } = email ? await readLink(email) : {}
  if (!client || !pending || state !== pending.state || Date.now() - pending.startedAt > PENDING_MS) {
    res.status(400).send('Ugyldig eller utløpt Oda-innlogging. Prøv "Koble til Oda" igjen.')
    return
  }
  const code = req.query.code
  if (typeof code !== 'string') {
    // Declined on oda.com, or Oda answered with an error.
    await linkRef(email).update({ pending: FieldValue.delete() })
    res.redirect(`${pending.returnTo}?oda=error`)
    return
  }
  try {
    const tokens = await oda.exchangeCode(client.clientId, client.redirectUri, code, pending.verifier)
    await linkRef(email).update({ tokens, pending: FieldValue.delete() })
    await mirrorLinks()
    res.redirect(`${pending.returnTo}?oda=linked`)
  } catch (e) {
    logger.error('Oda code exchange failed', e)
    await linkRef(email).update({ pending: FieldValue.delete() })
    res.redirect(`${pending.returnTo}?oda=error`)
  }
})

// Whether the caller has an Oda Link, without asking Oda whether it still works.
export const odaLinked = onCall(async (req) => {
  const email = await requireFamily(req)
  return { linked: !!(await readLink(email)).tokens }
})

// Forgets the caller's Oda Link. Their approval on oda.com stays, as the MCP server can't revoke it.
export const odaUnlink = onCall(async (req) => {
  const email = await requireFamily(req)
  await linkRef(email).delete()
  await mirrorLinks()
})

// Refresh a minute early, so the token doesn't expire on the way to Oda.
const EXPIRY_MARGIN_MS = 60 * 1000

// How long one call may hold the refresh before another may take it over.
const REFRESH_LEASE_MS = 10 * 1000

// Refresh tokens rotate, so every refresh saves the new pair. Calls that arrive together
// (the Oda tab open on two devices) mustn't spend the same refresh token twice, so one call takes
// a short lease on the refresh and the others wait for the pair it saves. The transaction
// only claims the lease: it can be retried, and a retried refresh would spend the token twice.
async function refreshOnce(email: string, clientId: string, refreshToken: string): Promise<Tokens> {
  const ref = linkRef(email)
  for (;;) {
    const claim = await db.runTransaction(async (tx) => {
      const { tokens, refreshingUntil } = ((await tx.get(ref)).data() ?? {}) as OdaLink
      if (!tokens) throw new OdaAuthError('not linked')
      if (tokens.refreshToken !== refreshToken) return tokens
      if ((refreshingUntil ?? 0) > Date.now()) return 'wait'
      tx.update(ref, { refreshingUntil: Date.now() + REFRESH_LEASE_MS })
      return 'mine'
    })
    if (claim === 'wait') {
      await new Promise((resolve) => setTimeout(resolve, 250))
      continue
    }
    if (claim !== 'mine') return claim
    try {
      const fresh = await oda.refresh(clientId, refreshToken)
      await ref.update({ tokens: fresh, refreshingUntil: FieldValue.delete() })
      await mirrorLinks()
      return fresh
    } catch (e) {
      await ref.update({ refreshingUntil: FieldValue.delete() })
      throw e
    }
  }
}

// Calls an Oda tool through the Family Member's own Oda Link, with a fresh access token. A token
// Oda refuses before it should expire gets one refresh and one retry.
async function callOda(email: string, name: string, args?: object) {
  const client = await readClient()
  const { tokens } = await readLink(email)
  if (!client || !tokens) throw new OdaAuthError('not linked')
  if (tokens.expiresAt - EXPIRY_MARGIN_MS > Date.now()) {
    try {
      return await oda.callTool(tokens.accessToken, name, args)
    } catch (e) {
      if (!(e instanceof OdaAuthError)) throw e
    }
  }
  return oda.callTool((await refreshOnce(email, client.clientId, tokens.refreshToken)).accessToken, name, args)
}

// The In Basket Entries. An Oda Order lasts as long as there are any.
const inBasket = () => db.collection('entries').where('basket', '!=', null)

// The Basket for Shop. Not linked, or a link Oda no longer accepts, both mean "Koble til Oda".
export const odaBasket = onCall(async (req) => {
  const email = await requireFamily(req)
  try {
    const cart = await callOda(email, 'get_cart')
    if (emulator) logger.info('get_cart', JSON.stringify(cart).slice(0, 2000))
    return { linked: true, ...summarizeCart(cart) }
  } catch (e) {
    if (e instanceof OdaAuthError) return { linked: false }
    logger.error('Oda get_cart failed', e)
    throw new HttpsError('unavailable', 'Oda svarer ikke')
  }
})

// Oda Products for a Ware: one product_search, up to 20 results.
export const odaSearch = onCall(async (req: CallableRequest<{ query?: unknown }>) => {
  const email = await requireFamily(req)
  const query = typeof req.data?.query === 'string' ? req.data.query.trim().slice(0, 200) : ''
  if (!query) throw new HttpsError('invalid-argument', 'No query')
  try {
    const answer = await callOda(email, 'product_search', { queries: [query], size: 20 })
    if (emulator) logger.info('product_search', JSON.stringify(answer).slice(0, 2000))
    return { linked: true, products: searchResults(answer) }
  } catch (e) {
    if (e instanceof OdaAuthError) return { linked: false }
    logger.error('Oda product_search failed', e)
    throw new HttpsError('unavailable', 'Oda svarer ikke')
  }
})

// product_search takes at most 10 queries (checked on oda.com 2026-11-01).
const QUERIES_PER_SEARCH = 10

// Suggestions for Wares without an Oda Product when the Oda Order's choosing opens: a few
// products per Ware name, in as few product_searches as Oda allows.
export const odaSuggest = onCall(async (req: CallableRequest<{ queries?: unknown }>) => {
  const email = await requireFamily(req)
  const raw = req.data?.queries
  const queries = Array.isArray(raw) ? raw.filter((q): q is string => typeof q === 'string').map((q) => q.trim().slice(0, 200)) : []
  if (queries.length === 0 || queries.length > 100 || queries.some((q) => !q)) throw new HttpsError('invalid-argument', 'No queries')
  try {
    const batches = Array.from({ length: Math.ceil(queries.length / QUERIES_PER_SEARCH) }, (_, i) =>
      queries.slice(i * QUERIES_PER_SEARCH, (i + 1) * QUERIES_PER_SEARCH),
    )
    const answers = await Promise.all(batches.map((batch) => callOda(email, 'product_search', { queries: batch, size: 5 })))
    return { linked: true, products: batches.flatMap((batch, i) => resultsPerQuery(answers[i], batch)) }
  } catch (e) {
    if (e instanceof OdaAuthError) return { linked: false }
    logger.error('Oda product_search failed', e)
    throw new HttpsError('unavailable', 'Oda svarer ikke')
  }
})

// Fills the Basket with one pack of each Oda Product, which starts an Oda Order. The Order Summary
// sets the counts afterwards. The Entries are claimed In Basket first, in a transaction that refuses if an Oda Order is already under
// way, and released if Oda doesn't take them: a transaction can be retried, and a retried
// manipulate_cart would add twice. Oda takes unavailable products too, and only its answer says
// so, so those packs come straight back out, to wait for a Substitute.
export const odaFill = onCall(async (req: CallableRequest<{ entries?: unknown }>) => {
  const email = await requireFamily(req)
  const chosen = fillEntries(req.data?.entries)
  if (!chosen) throw new HttpsError('invalid-argument', 'No Entries')
  const refs = chosen.map((id) => db.collection('entries').doc(id))
  const { lines, wareRefs } = await db.runTransaction(async (tx) => {
    if (!(await tx.get(inBasket().limit(1))).empty) throw new HttpsError('failed-precondition', 'Odabestilling pågår')
    const entries = await tx.getAll(...refs)
    if (entries.some((e) => !e.exists || e.get('checked'))) throw new HttpsError('failed-precondition', 'An Entry is gone or checked off')
    const wares = await tx.getAll(...entries.map((e) => db.collection('wares').doc(e.get('ware'))))
    if (wares.some((w) => w.get('neverOda') || typeof w.get('oda.id') !== 'number')) {
      throw new HttpsError('failed-precondition', 'Alle varer må ha et Oda-produkt')
    }
    // Quantities are deltas, added to whatever the Basket holds.
    const lines = onePackEach(wares.map((w) => ({ productId: w.get('oda.id'), name: w.get('oda.name'), packText: w.get('oda.packText') })))
    entries.forEach((e, i) => tx.update(e.ref, { basket: lines[i] }))
    return { lines, wareRefs: wares.map((w) => w.ref) }
  })
  let cart: unknown
  try {
    cart = await callOda(email, 'manipulate_cart', { operations: addOperations(lines) })
  } catch (e) {
    const batch = db.batch()
    for (const ref of refs) batch.update(ref, { basket: FieldValue.delete() })
    await batch.commit()
    if (e instanceof OdaAuthError) return { linked: false }
    logger.error('Oda manipulate_cart failed', e)
    throw new HttpsError('unavailable', 'Oda svarer ikke')
  }
  const unavailable = unavailableProducts(cart, lines.map((l) => l.productId))
  if (unavailable.size === 0) return { linked: true }
  // If they can't come out they stay In Basket, and Oda says what to remove before paying.
  try {
    await callOda(email, 'manipulate_cart', { operations: removeOperations(lines.filter((l) => unavailable.has(l.productId))) })
    const batch = db.batch()
    lines.forEach((line, i) => {
      const found = unavailable.get(line.productId)
      if (!found) return
      batch.update(refs[i], { basket: waitingLine(line, found.gone) })
      // An Off Sale product is gone for good, and its Pack Size with it.
      if (found.gone) batch.update(wareRefs[i], { oda: FieldValue.delete() })
    })
    await batch.commit()
    return { linked: true, unavailable: refs.filter((_, i) => unavailable.has(lines[i].productId)).map((ref) => ref.id) }
  } catch (e) {
    logger.error('Taking unavailable products out failed', e)
  }
  return { linked: true }
})

// Ends the step after filling: the Substitutes go in the Basket, and every other Entry waiting for
// one is Left Out. Claimed first and released if Oda doesn't take them, as in odaFill.
export const odaSubstitute = onCall(async (req: CallableRequest<{ entries?: unknown }>) => {
  const email = await requireFamily(req)
  const picks = substituteEntries(req.data?.entries)
  if (!picks) throw new HttpsError('invalid-argument', 'No Entries')
  const { waiting, lines } = await db.runTransaction(async (tx) => {
    const waiting = (await tx.get(inBasket())).docs.filter((d) => {
      const line = d.get('basket') as BasketLine
      return line.quantity === 0 && !line.left && !line.shared
    })
    if (picks.some((p) => !waiting.some((d) => d.id === p.id))) throw new HttpsError('failed-precondition', 'An Entry is no longer waiting')
    const picked = waiting.filter((d) => picks.some((p) => p.id === d.id))
    const lines = onePackEach(
      picked.map((d) => {
        const { id: productId, name, packText } = picks.find((p) => p.id === d.id)!.product
        return { productId, name, packText }
      }),
    )
    picked.forEach((d, i) => tx.update(d.ref, { basket: lines[i] }))
    for (const d of waiting) if (!picked.includes(d)) tx.update(d.ref, { basket: { ...d.get('basket'), left: true } })
    return { waiting, lines }
  })
  if (lines.length === 0) return { linked: true }
  try {
    await callOda(email, 'manipulate_cart', { operations: addOperations(lines) })
    return { linked: true }
  } catch (e) {
    const batch = db.batch()
    for (const d of waiting) batch.update(d.ref, { basket: d.get('basket') })
    await batch.commit()
    if (e instanceof OdaAuthError) return { linked: false }
    logger.error('Oda manipulate_cart failed', e)
    throw new HttpsError('unavailable', 'Oda svarer ikke')
  }
})

// Sets Pack Counts on the Order Summary, by product: its starting counts, once, or one a Family
// Member sets. It takes counts rather than differences, so two devices agree. The lines change
// first and Oda after, as in odaFill, and if Oda doesn't take it only this call's differences come
// back, never old values, which could lose another device's change or put a line back on an Entry
// whose Oda Order has ended.
export const odaSetPacks = onCall(async (req: CallableRequest<{ products?: unknown; starting?: unknown }>) => {
  const email = await requireFamily(req)
  const request = packRequest(req.data)
  if (!request) throw new HttpsError('invalid-argument', 'No Pack Counts')
  const entryLines = (docs: FirebaseFirestore.QueryDocumentSnapshot[]) => docs.map((d) => ({ id: d.id, line: d.get('basket') as BasketLine }))
  const write = (tx: FirebaseFirestore.Transaction, lines: { id: string; line: BasketLine }[]) => {
    for (const { id, line } of lines) tx.update(db.collection('entries').doc(id), { basket: line })
  }
  const changes = await db.runTransaction(async (tx) => {
    const plan = packChanges(entryLines((await tx.get(inBasket())).docs), request.products, request.starting)
    if (!plan) throw new HttpsError('invalid-argument', 'Too many packs')
    write(tx, plan.writes)
    return plan.changes
  })
  if (changes.length === 0) return { linked: true }
  try {
    await callOda(email, 'manipulate_cart', { operations: changes.map(({ productId, quantity }) => ({ productId, quantity })) })
    return { linked: true }
  } catch (e) {
    await db.runTransaction(async (tx) => {
      const lines = entryLines((await tx.get(inBasket())).docs)
      for (const change of changes) write(tx, undoChange(lines, change))
    })
    if (e instanceof OdaAuthError) return { linked: false }
    logger.error('Oda manipulate_cart failed', e)
    throw new HttpsError('unavailable', 'Oda svarer ikke')
  }
})

// Ordered: the Family Member placed the order in Oda, so the In Basket Entries are checked off.
// Oda's order history isn't checked. Left Out Entries stay unchecked, for buying in a store.
export const odaOrdered = onCall(async (req) => {
  await requireFamily(req)
  const batch = db.batch()
  for (const d of (await inBasket().get()).docs) {
    const line = d.get('basket') as BasketLine
    if (line.quantity > 0 || line.shared) {
      batch.update(d.ref, { checked: true, checkedAt: FieldValue.serverTimestamp(), basket: FieldValue.delete() })
    } else batch.update(d.ref, { basket: FieldValue.delete() })
  }
  await batch.commit()
})

// Cancelled: takes out of the Basket exactly what the In Basket Entries added, and leaves them
// unchecked. Anything else in the Basket stays.
export const odaCancel = onCall(async (req) => {
  const email = await requireFamily(req)
  const docs = (await inBasket().get()).docs
  try {
    const operations = removeOperations(docs.map((d) => d.get('basket') as BasketLine))
    if (operations.length > 0) await callOda(email, 'manipulate_cart', { operations })
  } catch (e) {
    if (e instanceof OdaAuthError) return { linked: false }
    logger.error('Oda cancel failed', e)
    throw new HttpsError('unavailable', 'Oda svarer ikke')
  }
  const batch = db.batch()
  for (const d of docs) batch.update(d.ref, { basket: FieldValue.delete() })
  await batch.commit()
  return { linked: true }
})

// Flash-Lite, fast and cheap. On 2026-10-23, 3.8 Flash hung past a minute at LOW once, and
// 3.5 Flash was fast.
const MODEL = 'gemini-3.5-flash-lite'

// Gemini through Vertex AI, as the functions' service account, so there's no key. The emulator
// answers { stub: true } and src/ai.ts stubs the task, unless functions/.env.local names a real
// project in GEMINI_PROJECT (with ADC from `gcloud auth application-default login`). e2e sets
// AI_STUBS, as .env.local wins over the emulator's own environment.
function geminiProject() {
  if (!emulator) return process.env.GCLOUD_PROJECT
  if (process.env.AI_STUBS) return undefined
  return process.env.GEMINI_PROJECT
}
let genai: GoogleGenAI | undefined

// Gemini's JSON answer to the prompt, shaped by the JSON schema. maxTokens caps thinking and
// answer together, so a model stuck repeating itself stops early. Only Family Members may
// spend on it; the prompts are built in the client.
export const generate = onCall(
  { timeoutSeconds: 120 },
  async (req: CallableRequest<{ prompt?: unknown; schema?: unknown; maxTokens?: unknown }>) => {
    await requireFamily(req)
    const { prompt, schema } = req.data ?? {}
    const maxTokens = req.data?.maxTokens
    if (typeof prompt !== 'string' || !prompt || prompt.length > 50_000) throw new HttpsError('invalid-argument', 'No prompt, or too long')
    if (!schema || typeof schema !== 'object') throw new HttpsError('invalid-argument', 'No schema')
    if (typeof maxTokens !== 'number' || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 16_000) {
      throw new HttpsError('invalid-argument', 'Bad token cap')
    }
    const project = geminiProject()
    if (!project) return { stub: true }
    // Gemini 3 isn't in europe-west1 on Vertex (404, 2026-11-09), only global, as AI Logic was.
    genai ??= new GoogleGenAI({ vertexai: true, project, location: 'global' })
    const start = Date.now()
    const response = await genai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseJsonSchema: schema,
        maxOutputTokens: maxTokens,
        // Gemini 3 thinks by default. Planning dinners needs a little, not much.
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      },
    })
    const finish = response.candidates?.[0]?.finishReason
    const usage = response.usageMetadata
    logger.info(
      `Gemini ${MODEL}: done after ${Date.now() - start} ms, finished ${finish}, ` +
        `${usage?.thoughtsTokenCount ?? 0} thinking and ${usage?.candidatesTokenCount ?? 0} answer tokens`,
    )
    if (finish === 'MAX_TOKENS') {
      logger.warn('Gemini answer, cut off:', response.text?.slice(0, 1000))
      throw new HttpsError('resource-exhausted', `Gemini ran past ${maxTokens} tokens`)
    }
    return { json: JSON.parse(response.text ?? '') as unknown }
  },
)

// The kill switch. The budget's id comes from functions/.env.kraftigere, so the emulator has
// none and never acts. It runs as its own service account, the only one allowed to remove
// billing, and its topic takes messages only from the budget and the project's owners.
export const killSwitch = onMessagePublished(
  { topic: 'kill-switch', serviceAccount: 'kill-switch@', maxInstances: 1 },
  async (event) => {
    const { attributes, json } = event.data.message
    const budgetId = process.env.KILL_SWITCH_BUDGET_ID
    if (!budgetId) logger.error('KILL_SWITCH_BUDGET_ID is not set, so the kill switch can never act')
    if (!overBudget(attributes, json, budgetId)) return
    logger.warn('Kill switch budget overspent, removing billing', json)
    const { access_token } = await applicationDefault().getAccessToken()
    await removeBilling(process.env.GCLOUD_PROJECT!, access_token)
    logger.warn('Billing removed')
  },
)
