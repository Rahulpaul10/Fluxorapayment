import raw from './arc-content.json'

/** What `bun run content:refresh` reads from arc.io and docs.arc.io. Each entry keeps the link to where it came from. */
export interface DocLink { title: string; summary: string; url: string }
export interface Partner { name: string; description: string; url: string; tags: string[]; /** The logo Arc's ecosystem page shows for this partner (Arc's asset CDN). Missing means no usable logo. */ logo?: string }
export interface Post { title: string; url: string; topic: string; publishedAt: string }
export interface ToolProvider { name: string; url: string; description: string }
export interface ToolCategory { id: string; group: string; title: string; url: string; providers: ToolProvider[] }
export interface RpcProvider { name: string; url: string }
export interface ArcRpcInfo { chainId: number; mainnetPrimary: string; mainnetProviders: RpcProvider[] }
export interface ArcContent {
  /** When the script that produced this data read Arc's sites */
  retrievedAt: string
  sources: { ecosystem: string; blog: string; docs: string; home: string }
  partnersListedByArc: number
  partners: Partner[]
  posts: Post[]
  docs: { overview: DocLink[]; network: DocLink[]; developer: DocLink[]; tools: DocLink[] }
  tools: ToolCategory[]
  /** From Arc's RPC endpoints page. Optional: older saved copies do not have it. */
  rpc?: ArcRpcInfo
}

/** The copy that ships inside this build. It is only the last resort when neither the live feed nor a cached copy is available. */
export const ARC_CONTENT = raw as ArcContent

export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' })

/** Ecosystem groups. Only Arc's own labels are used: its ecosystem page tags, and the tool categories in its docs. */
export const GROUPS = ['Stablecoins and tokenized assets', 'Infrastructure', 'Wallets and account abstraction', 'Analytics and data', 'Compliance'] as const
export type Group = (typeof GROUPS)[number]
const TAG_GROUP: Record<string, Group> = {
  'Stablecoin Issuers': 'Stablecoins and tokenized assets',
  'Tokenized Assets': 'Stablecoins and tokenized assets',
  'RPC Providers': 'Infrastructure',
  Validators: 'Infrastructure',
  Analytics: 'Analytics and data',
}
export interface Listing { name: string; description: string; url: string; groups: Group[]; fromPartnerPage: boolean; logo?: string }

export function buildListings(c: ArcContent = ARC_CONTENT): Listing[] {
  const map = new Map<string, Listing>()
  for (const p of c.partners) {
    const groups = [...new Set(p.tags.map((t) => TAG_GROUP[t]).filter((g): g is Group => Boolean(g)))]
    map.set(p.name.toLowerCase(), { name: p.name, description: p.description, url: p.url, groups, fromPartnerPage: true, logo: p.logo })
  }
  for (const t of c.tools) {
    const group = t.group as Group
    for (const pr of t.providers) {
      const key = pr.name.toLowerCase()
      const hit = map.get(key)
      if (hit) {
        if (!hit.groups.includes(group)) hit.groups.push(group)
        if (!hit.description) hit.description = pr.description
      } else map.set(key, { name: pr.name, description: pr.description, url: pr.url, groups: [group], fromPartnerPage: false })
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))
}
