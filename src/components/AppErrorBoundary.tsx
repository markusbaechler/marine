// v52 · Robuste React-ErrorBoundary für App, Screens und Karten.
// Verhindert zuverlässig einen leeren/schwarzen Bildschirm nach Laufzeitfehlern.
import { Component, type ReactNode } from 'react'
import { resetAppData } from '../lib/appReset'
import type { Lang } from '../lib/i18n'

export interface AppErrorBoundaryProps {
  children: ReactNode
  scope: 'app' | 'screen' | 'map'
  lang?: Lang
  title?: string
  resetKey?: string | number
  onGoHome?: () => void
  onFallbackToList?: () => void
}

interface State {
  error: Error | null
  resetting: boolean
}

function detectLang(propLang?: Lang): Lang {
  if (propLang) return propLang
  try {
    return localStorage.getItem('marine:lang') === 'en' ? 'en' : 'de'
  } catch {
    return 'de'
  }
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, State> {
  state: State = { error: null, resetting: false }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    const err = error instanceof Error ? error : new Error(String(error || 'Unbekannter Fehler'))
    return { error: err }
  }

  componentDidUpdate(prevProps: AppErrorBoundaryProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null, resetting: false })
    }
  }

  componentDidCatch(error: Error) {
    // Fehler in der Konsole belassen, damit Diagnose-Tools ihn sehen
    console.error('[Marine ErrorBoundary/' + this.props.scope + ']', error)
  }

  private handleReload = () => {
    if (typeof window !== 'undefined') window.location.reload()
  }

  private handleResetData = () => {
    this.setState({ resetting: true })
    void resetAppData({ reload: true })
  }

  private handleGoHome = () => {
    this.setState({ error: null, resetting: false })
    if (this.props.onGoHome) {
      this.props.onGoHome()
    } else if (typeof window !== 'undefined') {
      window.location.assign('/')
    }
  }

  private handleFallbackList = () => {
    this.setState({ error: null, resetting: false })
    this.props.onFallbackToList?.()
  }

  render() {
    const { error, resetting } = this.state
    if (!error) return this.props.children

    const de = detectLang(this.props.lang) === 'de'
    const isMap = this.props.scope === 'map'
    const heading =
      this.props.title ??
      (isMap
        ? de
          ? 'Karte konnte nicht geladen werden'
          : 'Map could not be loaded'
        : this.props.scope === 'screen'
          ? de
            ? 'Ansicht konnte nicht geladen werden'
            : 'View could not be loaded'
          : de
            ? 'Die App ist auf einen Fehler gestossen'
            : 'The app encountered an error')

    const subtitle = isMap
      ? de
        ? 'Alle anderen Ansichten (Liste, Briefing, Logbuch) bleiben funktionsfähig.'
        : 'All other views (list, briefing, logbook) remain functional.'
      : de
        ? 'Bitte lade die App neu oder setze die zwischengespeicherten App-Daten zurück.'
        : 'Please reload the app or reset cached app data.'

    const wrapperClass =
      this.props.scope === 'app'
        ? 'flex min-h-dvh w-full items-center justify-center bg-app p-4 text-ink'
        : 'flex h-full min-h-[260px] w-full items-center justify-center bg-app p-4 text-ink'

    return (
      <div className={wrapperClass} role="alert" data-testid={'error-boundary-' + this.props.scope}>
        <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-lg">
          <p className="text-base font-bold text-ink">{heading}</p>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">{subtitle}</p>
          {error.message && (
            <pre className="mt-3 max-h-28 overflow-auto rounded-xl border border-line bg-surface-2 p-2.5 font-mono text-[11px] leading-snug text-muted whitespace-pre-wrap break-words">
              {error.message}
            </pre>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg"
            >
              {de ? 'Neu laden' : 'Reload'}
            </button>
            {this.props.onFallbackToList && (
              <button
                type="button"
                onClick={this.handleFallbackList}
                className="rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-xs font-semibold text-ink"
              >
                {de ? 'Zur Liste' : 'Open list'}
              </button>
            )}
            <button
              type="button"
              onClick={this.handleGoHome}
              className="rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-xs font-semibold text-ink"
            >
              {de ? 'Zurück zum Start' : 'Back to start'}
            </button>
            <button
              type="button"
              disabled={resetting}
              onClick={this.handleResetData}
              className="rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-muted disabled:opacity-60"
            >
              {resetting
                ? de
                  ? 'Setze zurück…'
                  : 'Resetting…'
                : de
                  ? 'App-Daten zurücksetzen'
                  : 'Reset app data'}
            </button>
          </div>
          <p className="mt-2.5 text-[11px] text-muted">
            {de
              ? '«App-Daten zurücksetzen» löscht Cache und alte Stände; Logbuch und Favoriten bleiben erhalten.'
              : '"Reset app data" clears caches and stale state; logbook and favourites are preserved.'}
          </p>
        </div>
      </div>
    )
  }
}
