/** Marks data read from the Arc network right now, or a fixed setting of this app. (Saved or fetched Arc content is labelled by FeedStatus.) */
export function SourceTag({ kind }: { kind: 'live' | 'config' }) {
  if (kind === 'live') {
    return (
      <span className="pill !text-[11px]" data-source="live" title="Read from the Arc network right now">
        <span className="relative h-1.5 w-1.5 rounded-full bg-flux-green dot-live" /> Live
      </span>
    )
  }
  return (
    <span className="pill !text-[11px]" data-source="config" title="Fixed network setting used by this app">
      App setting
    </span>
  )
}
