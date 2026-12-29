import type { View } from '@/lib/router'
import type { RouteEnd } from '@/lib/suiCctp'
import SuiRuntime from './SuiRuntime'
import SuiBridgePanel from './SuiBridgePanel'

/** The lazily loaded Sui route: Mysten's wallet runtime around the bridge panel. Loaded only when Sui is picked. */
export default function SuiBridgeRoute(props: { initialFrom?: RouteEnd; onPickEvm: (from: number, to: number) => void; navigate?: (v: View, search?: string) => void }) {
  return (
    <SuiRuntime>
      <SuiBridgePanel {...props} />
    </SuiRuntime>
  )
}
