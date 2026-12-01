import { createHash } from 'node:crypto'
import { describe, expect, test } from 'vitest'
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
} from '../../functions/src/oda'

const BASE = 'https://oda.test'

type Call = { url: string; headers: Record<string, string>; body: string }

// A fake fetch that records each request and answers from a list, in order.
function fakeFetch(...responses: Response[]) {
  const calls: Call[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: init.body as string })
    const res = responses.shift()
    if (!res) throw new Error(`unexpected request: ${url}`)
    return res
  }) as typeof fetch
  return { calls, client: odaClient(BASE, impl) }
}

const json = (body: object, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { ...init, headers: { 'Content-Type': 'application/json', ...init.headers } })

describe('pkce', () => {
  test('the challenge is the S256 hash of the verifier', () => {
    const { verifier, challenge } = pkce()
    expect(verifier).toMatch(/^[\w-]{43}$/)
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'))
  })
})

describe('callbackUrl', () => {
  test('is the deployed odaCallback outside the emulator', () => {
    expect(callbackUrl('kraftigere', 'europe-west1')).toBe('https://europe-west1-kraftigere.cloudfunctions.net/odaCallback')
  })

  test("is odaCallback on the emulator's host in the emulator", () => {
    expect(callbackUrl('demo-kraftigere', 'europe-west1', '127.0.0.1:5001')).toBe(
      'http://127.0.0.1:5001/demo-kraftigere/europe-west1/odaCallback',
    )
  })
})

describe('odaClient', () => {
  test('register sends a public client and returns its management handles', async () => {
    const { calls, client } = fakeFetch(
      json({ client_id: 'c1', registration_access_token: 'rat', registration_client_uri: `${BASE}/o/register/c1` }, { status: 201 }),
    )
    expect(await client.register('http://127.0.0.1/cb')).toEqual({
      clientId: 'c1',
      registrationAccessToken: 'rat',
      registrationClientUri: `${BASE}/o/register/c1`,
    })
    expect(calls[0].url).toBe(`${BASE}/o/register/`)
    expect(JSON.parse(calls[0].body)).toMatchObject({ redirect_uris: ['http://127.0.0.1/cb'], token_endpoint_auth_method: 'none' })
  })

  test('authorizeUrl asks for scope mcp on the MCP resource with PKCE', () => {
    const url = new URL(fakeFetch().client.authorizeUrl('c1', 'http://127.0.0.1/cb', 'chal', 'st'))
    expect(url.origin + url.pathname).toBe(`${BASE}/o/authorize/`)
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code',
      client_id: 'c1',
      redirect_uri: 'http://127.0.0.1/cb',
      code_challenge: 'chal',
      code_challenge_method: 'S256',
      resource: `${BASE}/mcp`,
      scope: 'mcp',
      state: 'st',
    })
  })

  test('exchangeCode posts the code and verifier and returns when the token expires', async () => {
    const { calls, client } = fakeFetch(json({ access_token: 'a', refresh_token: 'r', expires_in: 3600 }))
    const before = Date.now()
    const tokens = await client.exchangeCode('c1', 'http://127.0.0.1/cb', 'code', 'ver')
    expect(tokens).toMatchObject({ accessToken: 'a', refreshToken: 'r' })
    expect(tokens.expiresAt).toBeGreaterThanOrEqual(before + 3600_000)
    expect(calls[0].url).toBe(`${BASE}/o/token/`)
    expect(Object.fromEntries(new URLSearchParams(calls[0].body))).toEqual({
      grant_type: 'authorization_code',
      client_id: 'c1',
      redirect_uri: 'http://127.0.0.1/cb',
      code: 'code',
      code_verifier: 'ver',
      resource: `${BASE}/mcp`,
    })
  })

  test('refresh returns the rotated pair', async () => {
    const { calls, client } = fakeFetch(json({ access_token: 'a2', refresh_token: 'r2', expires_in: 3600 }))
    expect(await client.refresh('c1', 'r1')).toMatchObject({ accessToken: 'a2', refreshToken: 'r2' })
    expect(new URLSearchParams(calls[0].body).get('grant_type')).toBe('refresh_token')
    expect(new URLSearchParams(calls[0].body).get('refresh_token')).toBe('r1')
  })

  test('a refused refresh is an OdaAuthError', async () => {
    const { client } = fakeFetch(json({ error: 'invalid_grant' }, { status: 400 }))
    await expect(client.refresh('c1', 'old')).rejects.toBeInstanceOf(OdaAuthError)
  })

  test('callTool opens a session and returns the tool result', async () => {
    const { calls, client } = fakeFetch(
      json({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-06-18' } }, { headers: { 'Mcp-Session-Id': 's1' } }),
      new Response(null, { status: 202 }),
      // Streamable HTTP may answer with server-sent events.
      new Response(
        `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 2, result: { content: [{ type: 'text', text: '{"items":[]}' }] } })}\n\n`,
        { headers: { 'Content-Type': 'text/event-stream' } },
      ),
    )
    expect(await client.callTool('tok', 'get_cart')).toEqual({ items: [] })
    expect(calls.map((c) => JSON.parse(c.body).method)).toEqual(['initialize', 'notifications/initialized', 'tools/call'])
    expect(calls[2].headers).toMatchObject({ Authorization: 'Bearer tok', 'Mcp-Session-Id': 's1' })
    expect(JSON.parse(calls[2].body).params).toEqual({ name: 'get_cart', arguments: {} })
  })

  test('callTool prefers structured content', async () => {
    const { client } = fakeFetch(
      json({ jsonrpc: '2.0', id: 1, result: {} }),
      new Response(null, { status: 202 }),
      json({ jsonrpc: '2.0', id: 2, result: { content: [{ type: 'text', text: 'not json' }], structuredContent: { n: 1 } } }),
    )
    expect(await client.callTool('tok', 'get_cart')).toEqual({ n: 1 })
  })

  test('a tool error throws', async () => {
    const { client } = fakeFetch(
      json({ jsonrpc: '2.0', id: 1, result: {} }),
      new Response(null, { status: 202 }),
      json({ jsonrpc: '2.0', id: 2, result: { isError: true, content: [{ type: 'text', text: 'nope' }] } }),
    )
    await expect(client.callTool('tok', 'get_cart')).rejects.toThrow('get_cart: nope')
  })

  test('an expired access token is an OdaAuthError', async () => {
    const { client } = fakeFetch(new Response(null, { status: 401 }))
    await expect(client.callTool('old', 'get_cart')).rejects.toBeInstanceOf(OdaAuthError)
  })
})

describe('summarizeCart', () => {
  test('counts the quantity of every line, in every group', () => {
    const cart = {
      groups: [
        { source: 'search', items: [{ product: { id: 430, price: 21.9 }, quantity: 2 }, { product: { id: 7 }, quantity: 1 }] },
        { source: 'recipe', items: [{ product: { id: 9 }, quantity: 1 }] },
      ],
      totals: { total: 99 },
      url: 'https://oda.com/no/cart/',
    }
    expect(summarizeCart(cart)).toEqual({ items: 4, url: 'https://oda.com/no/cart/' })
  })

  test('an empty cart has no items and falls back to the cart link', () => {
    expect(summarizeCart({ groups: [] })).toEqual({ items: 0, url: 'https://oda.com/no/cart/' })
  })
})

describe('searchResults', () => {
  const product = (id: number, extra: object = {}) => ({
    id,
    name: `Produkt ${id}`,
    description: '1 l',
    price: 21.9,
    brand: 'Tine',
    availability: { isAvailable: true, code: 'available' },
    ...extra,
  })

  // The shape oda.com answered with on 2026-10-28, prices as strings.
  test('maps products from every query, once each', () => {
    const answer = {
      result: [
        { query: 'melk', hasMore: true, products: [product(430), product(7, { price: '21.90' })] },
        { query: 'lettmelk', hasMore: false, products: [product(430)] },
      ],
    }
    expect(searchResults(answer)).toEqual([
      { id: 430, name: 'Produkt 430', packText: '1 l', price: 21.9, available: true },
      { id: 7, name: 'Produkt 7', packText: '1 l', price: 21.9, available: true },
    ])
  })

  test('marks unavailable products and tolerates missing fields', () => {
    expect(searchResults([product(1, { availability: { isAvailable: false } }), { id: 2, name: 'Bare navn' }])).toEqual([
      { id: 1, name: 'Produkt 1', packText: '1 l', price: 21.9, available: false },
      { id: 2, name: 'Bare navn', packText: '', price: null, available: true },
    ])
  })

  test('resultsPerQuery keeps the products of each query apart, in the order asked', () => {
    const answer = {
      result: [
        { query: 'smør', hasMore: false, products: [product(125)] },
        { query: 'melk', hasMore: true, products: [product(430), product(7)] },
      ],
    }
    expect(resultsPerQuery(answer, ['melk', 'smør', 'sokker']).map((ps) => ps.map((p) => p.id))).toEqual([[430, 7], [125], []])
  })

  test('keeps at most 20', () => {
    expect(searchResults({ products: Array.from({ length: 25 }, (_, i) => product(i + 1)) })).toHaveLength(20)
  })
})

describe('fillRequest', () => {
  const packs = [{ productId: 430, count: 2 }, { productId: 7, count: 0 }]

  test('takes the Entries and a Pack Count per Oda Product, 0 included', () => {
    expect(fillRequest({ entries: ['a', 'b'], packs, x: 1 })).toEqual({ entries: ['a', 'b'], packs })
    expect(fillRequest({ entries: ['a'], packs: [{ productId: 430, count: 20, name: 'x' }] })).toEqual({
      entries: ['a'],
      packs: [{ productId: 430, count: 20 }],
    })
  })

  test('refuses Entries that make no sense', () => {
    for (const id of ['', 'a/b', 7, 'x'.repeat(101), null]) expect(fillRequest({ entries: [id], packs })).toBeNull()
    expect(fillRequest({ entries: ['a', 'a'], packs })).toBeNull()
    expect(fillRequest({ entries: [], packs })).toBeNull()
    expect(fillRequest({ packs })).toBeNull()
    expect(fillRequest(undefined)).toBeNull()
    expect(fillRequest({ entries: Array.from({ length: 201 }, (_, i) => `e${i}`), packs })).toBeNull()
  })

  test('refuses Pack Counts that make no sense', () => {
    for (const p of [{ productId: 0, count: 1 }, { productId: 1.5, count: 1 }, { productId: 1, count: -1 }, { productId: 1, count: 21 }, { productId: 1, count: 1.5 }, null]) {
      expect(fillRequest({ entries: ['a'], packs: [p] })).toBeNull()
    }
    expect(fillRequest({ entries: ['a'], packs: [{ productId: 1, count: 1 }, { productId: 1, count: 2 }] })).toBeNull()
    expect(fillRequest({ entries: ['a'] })).toBeNull()
  })
})

describe('Basket operations', () => {
  test('adding puts in each count, and nothing for a count of 0', () => {
    expect(addOperations([{ productId: 430, count: 2 }, { productId: 7, count: 0 }, { productId: 8, count: 1 }])).toEqual([
      { productId: 430, quantity: 2 },
      { productId: 8, quantity: 1 },
    ])
  })

  test('removing takes out exactly what was added', () => {
    expect(removeOperations([{ productId: 430, quantity: 2 }, { productId: 8, quantity: 1 }])).toEqual([
      { productId: 430, quantity: -2 },
      { productId: 8, quantity: -1 },
    ])
  })
})

describe('offSaleProducts', () => {
  const line = (id: number, availability: object) => ({ product: { id, availability }, quantity: 1 })
  // As oda.com answered on 2026-11-04.
  const offSale = { isAvailable: false, description: 'Ikke lenger tilgjengelig', code: 'not_for_sale' }
  const available = { isAvailable: true, description: '', code: 'available' }

  test('finds the Off Sale products, in every group, and leaves what is unavailable for now to Oda', () => {
    const cart = { groups: [{ items: [line(1, available), line(2, offSale)] }, { items: [line(3, { isAvailable: false, code: 'sold_out' }), line(4, offSale)] }] }
    expect(offSaleProducts(cart, [1, 2, 3, 4])).toEqual([2, 4])
  })

  test('looks only at the products asked about', () => {
    expect(offSaleProducts({ groups: [{ items: [line(1, available), line(2, offSale)] }] }, [1])).toEqual([])
  })

  test('reads nothing from an answer with no groups, or a product the cart does not hold', () => {
    expect(offSaleProducts({ url: 'x' }, [1])).toEqual([])
    expect(offSaleProducts(null, [1])).toEqual([])
    expect(offSaleProducts({ groups: [] }, [1])).toEqual([])
  })
})
