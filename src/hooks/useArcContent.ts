import { useQuery, useQueryClient } from '@tanstack/react-query'
import { feedUrls, initialState, loadArcFeed, FEED_TTL_MS, type FeedState } from '@/lib/arcFeed'
import { initialReleases, loadReleases, RELEASES_TTL_MS, type ReleasesState } from '@/lib/arcReleases'

const store = (): Storage | undefined => {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined // blocked storage (private mode, strict settings)
  }
}
/** Optional: where the feed is published, if it is not the project's own repository. */
const override = () => (import.meta.env.VITE_ARC_CONTENT_URL as string | undefined) || undefined

/**
 * Arc's ecosystem, docs, RPC and blog content. It paints instantly from the cached or built-in copy, then asks the
 * live feed in the background (at most every 5 minutes per device) and replaces what is shown when a valid feed arrives.
 */
export function useArcContent() {
  const client = useQueryClient()
  const query = useQuery<FeedState>({
    queryKey: ['arc-feed'],
    queryFn: () => loadArcFeed({ urls: feedUrls(override()), store: store() }),
    initialData: () => initialState(store()),
    initialDataUpdatedAt: 0, // whatever is painted first is treated as stale, so opening the page always checks the feed
    staleTime: FEED_TTL_MS,
    gcTime: 24 * 3_600_000,
    retry: false,
    refetchOnWindowFocus: false,
  })
  return {
    state: query.data,
    refreshing: query.isFetching,
    /** Asks the feed again right now (the Retry button); the 5-minute spacing does not apply to a person's own request */
    refresh: () => void loadArcFeed({ urls: feedUrls(override()), store: store(), force: true }).then((next) => client.setQueryData(['arc-feed'], next)),
  }
}

/** The newest releases of Arc's open-source tools, from GitHub. */
export function useArcReleases() {
  const query = useQuery<ReleasesState>({
    queryKey: ['arc-releases'],
    queryFn: () => loadReleases({ store: store() }),
    initialData: () => initialReleases(store()),
    initialDataUpdatedAt: 0,
    staleTime: RELEASES_TTL_MS,
    gcTime: 24 * 3_600_000,
    retry: false,
    refetchOnWindowFocus: false,
  })
  return { state: query.data, refreshing: query.isFetching }
}
