import { useCallback, useEffect, useMemo, useState } from 'react'
import { applyTheme, readTheme, type Theme } from './lib/theme'
import { loadOrgData, loadOrgFromWorkbook } from './lib/load-org'
import {
  flattenSearchIndex,
  formatPeople,
  getNodeAtPath,
  getTrail,
  parentPath,
  parseHashPath,
  hasProjectChildren,
  leadershipOffset,
  rollupHeadcount,
  toHash,
} from './lib/org-tree'
import type { OrgNode, OrgPath } from './types/org'
import { Breadcrumbs } from './components/Breadcrumbs'
import { OrgChart } from './components/OrgChart'
import { ManagerProjectList } from './components/ManagerProjectList'
import { PersonIdentity } from './components/PersonIdentity'
import { ReportsGrid } from './components/ReportsGrid'
import { SearchBox } from './components/SearchBox'
import { ThemeToggle } from './components/ThemeToggle'

type ViewMode = 'chart' | 'directory'

export default function App() {
  const [root, setRoot] = useState<OrgNode | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [sourceLabel, setSourceLabel] = useState<string>('')
  const [path, setPath] = useState<OrgPath>([])
  const [view, setView] = useState<ViewMode>('chart')
  const [theme, setTheme] = useState<Theme>(() => readTheme())

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  useEffect(() => {
    let cancelled = false
    loadOrgData()
      .then((data) => {
        if (!cancelled) {
          setRoot(data.root)
          setWarnings(data.warnings || [])
          setSourceLabel(data.source)
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : 'Failed to load organisation data.')
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const onWorkbookPick = useCallback(async (file: File | null) => {
    if (!file) return
    try {
      const buffer = await file.arrayBuffer()
      const data = loadOrgFromWorkbook(buffer)
      setRoot(data.root)
      setWarnings(data.warnings || [])
      setSourceLabel(`${data.source} (uploaded)`)
      setError(null)
      setPath([])
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not read that workbook.')
    }
  }, [])

  const navigate = useCallback((next: OrgPath) => {
    setPath(next)
    const hash = toHash(next)
    if (window.location.hash !== hash) {
      window.history.pushState(null, '', hash)
    }
  }, [])

  useEffect(() => {
    if (!root) {
      return
    }

    const tree = root

    function applyHash() {
      const parsed = parseHashPath(window.location.hash)
      if (!parsed) {
        navigate([])
        return
      }
      if (getNodeAtPath(tree, parsed)) {
        setPath(parsed)
        return
      }
      navigate([])
    }

    if (window.location.hash && window.location.hash !== '#/' && window.location.hash !== '#') {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/`)
    }
    setPath([])

    window.addEventListener('popstate', applyHash)
    window.addEventListener('hashchange', applyHash)
    return () => {
      window.removeEventListener('popstate', applyHash)
      window.removeEventListener('hashchange', applyHash)
    }
  }, [root, navigate])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      // The profile popup handles Escape first and marks it, so closing the
      // popup does not also step up a level.
      if (event.key !== 'Escape' || event.defaultPrevented) {
        return
      }
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return
      }
      if (path.length > 0) {
        navigate(parentPath(path))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [path, navigate])

  const current = root ? getNodeAtPath(root, path) : null
  const trail = root && current ? getTrail(root, path) : []
  const searchIndex = useMemo(() => (root ? flattenSearchIndex(root) : []), [root])

  if (error) {
    return (
      <main className="shell">
        <div className="status-panel">
          <h1>Please ask the development team to add or update the required data.</h1>
          <p>{error}</p>
          <p>
            Place a valid workbook at <code>public/Org Chart Data V2.xlsx</code> and refresh.
          </p>
        </div>
      </main>
    )
  }

  if (!root || !current) {
    return (
      <main className="shell">
        <div className="status-panel">
          <p>Loading organisation chart…</p>
        </div>
      </main>
    )
  }

  const rolled = rollupHeadcount(current)
  const level1Depth = leadershipOffset(root) + 1
  const currentIsLevel1 = path.length === level1Depth

  return (
    <div className={`app ${view === 'chart' ? 'app--chart' : ''}`}>
      {warnings.length || sourceLabel ? (
        <p className="status-panel" style={{ margin: 0, padding: '0.4rem 1rem', fontSize: '0.85rem' }} role="status">
          {sourceLabel ? <strong>Source: {sourceLabel}. </strong> : null}
          {warnings.join(' · ')}
        </p>
      ) : null}
      <header className="app-bar">
        <div className="app-bar-start">
          <h1 className="app-title">
            <img className="app-mark" src="/icon2.webp" alt="Great Place To Work Certified" />
            <img className="app-logo" src="/icon1.png" alt="IM" />
          </h1>
        </div>
        <div className="app-bar-end">
          <label className="view-switch" style={{ gap: '0.35rem', padding: '0.2rem 0.55rem' }}>
            <span className="sr-only">Upload Excel</span>
            <input
              type="file"
              accept=".xlsx,.xlsm"
              onChange={(event) => void onWorkbookPick(event.target.files?.[0] || null)}
              style={{ maxWidth: '11rem', fontSize: '0.75rem' }}
            />
          </label>
          <SearchBox index={searchIndex} onJump={navigate} />
          <div className="view-switch" role="tablist" aria-label="View">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'chart'}
              className={view === 'chart' ? 'is-active' : undefined}
              onClick={() => setView('chart')}
            >
              Chart
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'directory'}
              className={view === 'directory' ? 'is-active' : undefined}
              onClick={() => setView('directory')}
            >
              List
            </button>
          </div>
          <ThemeToggle theme={theme} onChange={setTheme} />
        </div>
      </header>

      <main className="stage">
        {view === 'chart' ? (
          <OrgChart root={root} selectedPath={path} showRollup onSelect={navigate} />
        ) : (
          <>
            <section className="current" aria-live="polite">
              <p className="current-kicker">{path.length === 0 ? 'Group leadership' : 'Current leader'}</p>
              <PersonIdentity
                node={current}
                showRollup
                countScope={currentIsLevel1 ? 'direct' : 'rollup'}
                size="hero"
              />
              {rolled > 0 ? (
                <p className="current-note">
                  This branch covers {formatPeople(rolled)} when descendant counts are included.
                </p>
              ) : null}
              {hasProjectChildren(current) ? (
                <section className="current-projects" aria-label={`Projects under ${current.name}`}>
                  <h2 className="current-projects-title">Projects</h2>
                  <ManagerProjectList projects={current.children} variant="card" />
                </section>
              ) : null}
            </section>
            <ReportsGrid
              parent={current}
              parentPath={path}
              showRollup
              countScope={path.length === level1Depth - 1 ? 'direct' : 'rollup'}
              onOpen={navigate}
            />
          </>
        )}
      </main>

      <div className="path-dock">
        {path.length > 0 ? (
          <button
            type="button"
            className="up-button"
            onClick={() => navigate(parentPath(path))}
            aria-label="Go up one level"
            title="Go up one level"
          >
            ↑
          </button>
        ) : null}
        <Breadcrumbs trail={trail} onNavigate={navigate} />
      </div>
    </div>
  )
}
