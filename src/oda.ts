// The Oda Link and the Basket, through the Oda functions. See docs/adr/0005-oda-route.md.
import { useEffect, useState } from 'react'
import { type OdaProduct } from './entries'
import { callable } from './firebase'

export type Basket = { linked: false } | { linked: true; items: number; url: string }
type Linked = { linked: boolean }
type Filled = { linked: false } | { linked: true; skipped: string[]; offSale?: string[] }

const odaBasket = callable<void, Basket>('odaBasket')
const odaFill = callable<{ entries: string[]; packs: { productId: number; count: number }[] }, Filled>('odaFill')
const odaLinkStart = callable<void, { url: string }>('odaLinkStart')

// A product_search result: an Oda Product with today's price and availability.
export type OdaResult = OdaProduct & { price: number | null; available: boolean }
export type Search = { linked: false } | { linked: true; products: OdaResult[] }

const odaSearch = callable<{ query: string }, Search>('odaSearch')
const odaSuggest = callable<{ queries: string[] }, { linked: false } | { linked: true; products: OdaResult[][] }>('odaSuggest')

// A few Oda Products for each of the Ware names, in one search, per name in the order given.
export async function suggestOda(queries: string[]) {
  return (await odaSuggest({ queries })).data
}

// Up to 20 Oda Products for the words, or { linked: false } when the Family has no working Oda Link.
export async function searchOda(query: string) {
  return (await odaSearch({ query })).data
}

// oda.com redirects /no/products/<id>/ to the product's own page.
export const odaProductUrl = (id: number) => `https://oda.com/no/products/${id}/`

// A pasted link to an Oda Product, such as https://oda.com/no/products/430-tine-tine-lettmelk-1-fett/:
// its id, and the words of its name from the link to search for it with.
export function parseOdaUrl(text: string) {
  const m = text.match(/oda\.com\/\w+\/products\/(\d+)(?:-([^/?#\s]*))?/)
  return m ? { id: Number(m[1]), words: (m[2] ?? '').replaceAll('-', ' ') } : null
}

// Fills the Family Member's own Basket with these Pack Counts and checks the Entries off, which ends
// the Oda Order. Names the Entries skipped as already checked off, or, if a product turned out Off
// Sale, the Wares that lost it, in which case nothing was filled or checked off.
export async function fillBasket(entries: string[], packs: { productId: number; count: number }[]) {
  return (await odaFill({ entries, packs })).data
}

// The Family Member's Basket, read when the screen opens and again whenever `refresh` changes.
// 'error' when Oda or the function doesn't answer. What was read last shows until the next arrives.
export function useBasket(refresh?: unknown) {
  const [basket, setBasket] = useState<Basket | 'error' | null>(null)
  useEffect(() => {
    let current = true
    odaBasket().then(
      (res) => current && setBasket(res.data),
      () => current && setBasket('error'),
    )
    return () => {
      current = false
    }
  }, [refresh])
  return basket
}

const odaLinked = callable<void, Linked>('odaLinked')
const odaUnlink = callable<void, void>('odaUnlink')

// Whether the Family Member has their own Oda Link, without asking Oda whether it still works.
export async function isLinked() {
  return (await odaLinked()).data.linked
}

// Forgets the Family Member's own Oda Link.
export async function unlinkOda() {
  await odaUnlink()
}

// Goes to oda.com in this tab to sign in and approve. Oda sends the Family Member back to
// /?oda=linked, or /?oda=error.
export async function linkOda() {
  const res = await odaLinkStart()
  location.assign(res.data.url)
}

// The outcome of linking, read from the URL Oda came back to when the app loads, and then
// cleared from it.
export const linkResult = new URLSearchParams(location.search).get('oda')
if (linkResult) history.replaceState(null, '', location.pathname)
