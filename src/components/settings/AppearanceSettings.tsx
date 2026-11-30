import { useThemeMode, type ThemeMode } from '@/hooks/useThemeMode'
import { Card, Segmented } from '@/components/ui'

/** How the app looks. Remembered on this device. */
export function AppearanceSettings() {
  const { mode, setMode } = useThemeMode()
  return (
    <Card className="space-y-5">
      <div>
        <p className="label">Preferences</p>
        <h2 className="mt-1 font-display text-xl font-semibold text-white">Appearance</h2>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold text-white">Theme</p>
        <Segmented<ThemeMode>
          value={mode}
          onChange={setMode}
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
          ]}
        />
        <p className="text-xs text-slate-500">The sun and moon button in the top bar changes the same setting.</p>
      </div>
    </Card>
  )
}
