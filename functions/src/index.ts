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
  fillRequest,
  odaClient,
  pkce,
  removeOperations,
  resultsPerQuery,
  searchResults,
  summarizeCart,
  offSaleProducts,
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

// Fills the caller's Basket with the Pack Counts of these Entries' Oda Products and checks the
// Entries off, which ends the Oda Order: Kraft doesn't follow the Basket after that. Entries
// already checked off, or gone, are skipped and named. A count of 0 puts nothing in, and its
// Entries are still checked off. Filling is all or nothing: if Oda's answer, which is the full
// cart, says a product is Off Sale, exactly what this call added comes back out, nothing is
// checked off, and the Wares being filled with that product lose it. What's unavailable for now
// is left to Oda. See docs/adr/0008-oda-order-ends-at-filling.md.
export const odaFill = onCall(async (req: CallableRequest<{ entries?: unknown; packs?: unknown }>) => {
  const email = await requireFamily(req)
  const request = fillRequest(req.data)
  if (!request) throw new HttpsError('invalid-argument', 'No Entries')
  const entries = await db.getAll(...request.entries.map((id) => db.collection('entries').doc(id)))
  // Only Groceries have a Ware to fill; a Task never goes in an Oda Order. An Entry from before
  // kinds is Groceries until the migration has run.
  if (entries.some((e) => e.exists && (e.get('kind') ?? 'groceries') !== 'groceries')) throw new HttpsError('invalid-argument', 'Not Groceries')
  const waiting = entries.filter((e) => e.exists && !e.get('checked'))
  const skipped = entries.filter((e) => e.exists && e.get('checked')).map((e) => e.get('text') as string)
  if (waiting.length === 0) return { linked: true, skipped }

  const wares = await db.getAll(...waiting.map((e) => db.collection('wares').doc(e.get('ware'))))
  if (wares.some((w) => w.get('neverOda') || typeof w.get('oda.id') !== 'number')) {
    throw new HttpsError('failed-precondition', 'Alle varer må ha et Oda-produkt')
  }
  const productIds = new Set(wares.map((w) => w.get('oda.id') as number))
  if ([...productIds].some((id) => !request.packs.some((p) => p.productId === id))) {
    throw new HttpsError('invalid-argument', 'No Pack Count')
  }
  const operations = addOperations(request.packs.filter((p) => productIds.has(p.productId)))

  if (operations.length > 0) {
    let cart: unknown
    try {
      cart = await callOda(email, 'manipulate_cart', { operations })
    } catch (e) {
      if (e instanceof OdaAuthError) return { linked: false }
      logger.error('Oda manipulate_cart failed', e)
      throw new HttpsError('unavailable', 'Oda svarer ikke')
    }
    const gone = offSaleProducts(cart, operations.map((o) => o.productId))
    if (gone.length > 0) {
      const lost = wares.filter((w) => gone.includes(w.get('oda.id')))
      const batch = db.batch()
      for (const w of lost) batch.update(w.ref, { oda: FieldValue.delete() })
      await batch.commit()
      try {
        await callOda(email, 'manipulate_cart', { operations: removeOperations(operations) })
      } catch (e) {
        logger.error('Undoing a fill with an Off Sale product failed', e)
        throw new HttpsError('unavailable', 'Sjekk handlekurven på oda.com')
      }
      return { linked: true, skipped, offSale: [...new Set(lost.map((w) => w.get('name') as string))] }
    }
  }

  const batch = db.batch()
  for (const e of waiting) batch.update(e.ref, { checked: true, checkedAt: FieldValue.serverTimestamp() })
  await batch.commit()
  return { linked: true, skipped }
})

// The model for each task the client may name. Flash-Lite, fast and cheap, unless the task
// names another. On 2026-10-23, 3.8 Flash hung past a minute at LOW once, and 3.5 Flash was
// fast. Recipes were weak on Flash-Lite, so they use Hydrogen, at about 3–5 times the price.
const MODELS = { default: 'gemini-3.5-flash-lite', recipe: 'gemini-4-hydrogen' } as const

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
// spend on it; the prompts are built in the client, which names the task but not the model.
export const generate = onCall(
  // Hydrogen Recipes take 20–40 s, and slow down when a week's run at once (2026-12-09), so a
  // long one gets room to reach its token cap instead of the timeout.
  { timeoutSeconds: 300 },
  async (req: CallableRequest<{ prompt?: unknown; schema?: unknown; maxTokens?: unknown; task?: unknown }>) => {
    await requireFamily(req)
    const { prompt, schema, task = 'default' } = req.data ?? {}
    const maxTokens = req.data?.maxTokens
    if (task !== 'default' && task !== 'recipe') throw new HttpsError('invalid-argument', 'Unknown task')
    const model = MODELS[task]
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
      model,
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
      `Gemini ${model}: done after ${Date.now() - start} ms, finished ${finish}, ${usage?.promptTokenCount ?? 0} prompt, ` +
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
