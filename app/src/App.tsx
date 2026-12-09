import { useEffect, useMemo, useState } from 'react'
import type { FormEvent, PointerEvent, ReactNode } from 'react'
import './App.css'

type Role = 'P' | 'S' | 'C' | 'O' | 'L'
type Side = 'home' | 'away'
type SkillKey =
  | 's_ace' | 's_pos' | 's_neu' | 's_err'
  | 'r_perf' | 'r_pos' | 'r_neg' | 'r_err'
  | 'a_pto' | 'a_pos' | 'a_mur' | 'a_err'
  | 'b_pto' | 'b_pos' | 'b_err'
  | 'd_pos' | 'd_err'
type SheetId = 1 | 2 | 3 | 4 | 5 | 'total'
type ViewId = 'match' | 'players' | 'rotations' | 'history'

interface Player {
  id: string
  number: number
  name: string
  role: Role
}

type SkillCounts = Record<SkillKey, number>
type RotationId = `P${1 | 2 | 3 | 4 | 5 | 6}`
type RotationCounts = Record<RotationId, {
  pointsFor: number
  pointsAgainst: number
  stats: SkillCounts
}>

interface Substitution {
  outId: string
  inId: string
  outName: string
  inName: string
  rotation: RotationId
  subNumber: number | null
  isLiberoSwap: boolean
  time: string
}

interface SetSnapshot {
  homeScore: number
  awayScore: number
  currentRotation: RotationId
  lastPointWinner: Side
  stats: Record<string, SkillCounts>
  rotationStats: RotationCounts
  currentCourt: string[]
  liberoIds: string[]
  substitutions: Substitution[]
}

interface ScoutEvent {
  id: string
  time: string
  kind: 'skill' | 'score' | 'substitution' | 'rotation'
  description: string
  playerId?: string
  skillKey?: SkillKey
  delta?: number
  rotation: RotationId
  scoreSnapshot: string
  before: SetSnapshot
}

interface SetState extends SetSnapshot {
  startingRotation: RotationId
  startingServer: Side
  startingCourt: string[]
  startingLiberos: string[]
  history: ScoutEvent[]
}

interface MatchInfo {
  homeTeam: string
  awayTeam: string
  competition: string
  configured: boolean
  draftStarters: string[]
  draftServer: Side
}

interface AppState {
  autoRotate: boolean
  matchInfo: MatchInfo
  players: Player[]
  activeSheet: SheetId
  lastActiveSet: Exclude<SheetId, 'total'>
  sets: Record<Exclude<SheetId, 'total'>, SetState>
}

interface SkillDefinition {
  key: SkillKey
  code: string
  label: string
  group: string
  impact: -1 | 0 | 1
}

const STORAGE_KEY = 'volleyscout_react_touch_v1'
const ROTATIONS: RotationId[] = ['P1', 'P6', 'P5', 'P4', 'P3', 'P2']
const ROLES: Role[] = ['P', 'S', 'C', 'O', 'L']
const ROLE_NAMES: Record<Role, string> = {
  P: 'Palleggiatrice',
  S: 'Schiacciatrice',
  C: 'Centrale',
  O: 'Opposto',
  L: 'Libero',
}

const SKILLS: SkillDefinition[] = [
  { key: 's_ace', code: '#', label: 'Ace', group: 'Battuta', impact: 1 },
  { key: 's_pos', code: '+', label: 'Positiva', group: 'Battuta', impact: 0 },
  { key: 's_neu', code: '!', label: 'Neutra', group: 'Battuta', impact: 0 },
  { key: 's_err', code: '=', label: 'Errore', group: 'Battuta', impact: -1 },
  { key: 'r_perf', code: '#', label: 'Perfetta', group: 'Ricezione', impact: 0 },
  { key: 'r_pos', code: '+', label: 'Positiva', group: 'Ricezione', impact: 0 },
  { key: 'r_neg', code: '-', label: 'Negativa', group: 'Ricezione', impact: 0 },
  { key: 'r_err', code: '=', label: 'Errore', group: 'Ricezione', impact: -1 },
  { key: 'a_pto', code: '#', label: 'Punto', group: 'Attacco', impact: 1 },
  { key: 'a_pos', code: '+', label: 'Positivo / difeso', group: 'Attacco', impact: 0 },
  { key: 'a_mur', code: '/', label: 'Murato', group: 'Attacco', impact: -1 },
  { key: 'a_err', code: '=', label: 'Errore', group: 'Attacco', impact: -1 },
  { key: 'b_pto', code: '#', label: 'Punto', group: 'Muro', impact: 1 },
  { key: 'b_pos', code: '+', label: 'Tocco', group: 'Muro', impact: 0 },
  { key: 'b_err', code: '=', label: 'Errore', group: 'Muro', impact: -1 },
  { key: 'd_pos', code: '+', label: 'Positiva', group: 'Difesa', impact: 0 },
  { key: 'd_err', code: '=', label: 'Errore', group: 'Difesa', impact: -1 },
]

const SKILL_KEYS = SKILLS.map(({ key }) => key)

function emptyStats(): SkillCounts {
  return Object.fromEntries(SKILL_KEYS.map((key) => [key, 0])) as SkillCounts
}

function emptyRotationStats(): RotationCounts {
  return Object.fromEntries(
    ROTATIONS.map((rotation) => [rotation, { pointsFor: 0, pointsAgainst: 0, stats: emptyStats() }]),
  ) as RotationCounts
}

function makeSet(court: string[] = [], server: Side = 'home'): SetState {
  return {
    homeScore: 0,
    awayScore: 0,
    startingRotation: 'P1',
    currentRotation: 'P1',
    startingServer: server,
    lastPointWinner: server,
    startingCourt: [...court],
    startingLiberos: [],
    currentCourt: [...court],
    liberoIds: [],
    stats: {},
    rotationStats: emptyRotationStats(),
    substitutions: [],
    history: [],
  }
}

function createInitialState(): AppState {
  const sets = Object.fromEntries(
    [1, 2, 3, 4, 5].map((number) => [number, makeSet()]),
  ) as AppState['sets']

  return {
    autoRotate: true,
    matchInfo: {
      homeTeam: '',
      awayTeam: '',
      competition: '',
      configured: false,
      draftStarters: [],
      draftServer: 'home',
    },
    players: [],
    activeSheet: 1,
    lastActiveSet: 1,
    sets,
  }
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createInitialState()
    const parsed = JSON.parse(raw) as Partial<AppState>
    const initial = createInitialState()
    if (!Array.isArray(parsed.players) || !parsed.matchInfo || !parsed.sets) return initial

    const validPlayers = parsed.players.filter(
      (player): player is Player =>
        Boolean(player && typeof player.id === 'string' && typeof player.name === 'string' &&
          Number.isInteger(player.number) && ROLES.includes(player.role)),
    )
    const validIds = new Set(validPlayers.map(({ id }) => id))
    const sourceSets = parsed.sets as Partial<AppState['sets']>
    const sets = Object.fromEntries([1, 2, 3, 4, 5].map((number) => {
      const source = sourceSets[number as 1 | 2 | 3 | 4 | 5]
      if (!source) return [number, makeSet()]
      const set = { ...makeSet(), ...source }
      set.startingCourt = (set.startingCourt ?? []).filter((id) => validIds.has(id)).slice(0, 6)
      set.currentCourt = (set.currentCourt ?? []).filter((id) => validIds.has(id)).slice(0, 6)
      set.startingLiberos = (set.startingLiberos ?? []).filter((id) => validIds.has(id)).slice(0, 2)
      set.liberoIds = (set.liberoIds ?? []).filter((id) => validIds.has(id)).slice(0, 2)
      set.stats = Object.fromEntries(Object.entries(set.stats ?? {})
        .filter(([id]) => validIds.has(id))
        .map(([id, counts]) => [id, sanitizeStats(counts)]))
      set.rotationStats = sanitizeRotationStats(set.rotationStats)
      set.history = Array.isArray(set.history) ? set.history.slice(0, 500) : []
      return [number, set]
    })) as AppState['sets']

    return {
      ...initial,
      ...parsed,
      autoRotate: parsed.autoRotate ?? initial.autoRotate,
      players: validPlayers,
      matchInfo: { ...initial.matchInfo, ...parsed.matchInfo },
      sets,
    }
  } catch (error) {
    console.error('Impossibile leggere i dati VolleyScout salvati.', error)
    return createInitialState()
  }
}

function sanitizeStats(value: unknown): SkillCounts {
  const stats = emptyStats()
  if (!value || typeof value !== 'object') return stats
  for (const key of SKILL_KEYS) {
    const count = (value as Record<string, unknown>)[key]
    stats[key] = Number.isFinite(count) ? Math.max(0, Math.floor(Number(count))) : 0
  }
  return stats
}

function sanitizeRotationStats(value: unknown): RotationCounts {
  const result = emptyRotationStats()
  if (!value || typeof value !== 'object') return result
  for (const rotation of ROTATIONS) {
    const source = (value as Partial<RotationCounts>)[rotation]
    if (!source) continue
    result[rotation] = {
      pointsFor: Math.max(0, Math.floor(source.pointsFor || 0)),
      pointsAgainst: Math.max(0, Math.floor(source.pointsAgainst || 0)),
      stats: sanitizeStats(source.stats),
    }
  }
  return result
}

function cloneSnapshot(set: SetState): SetSnapshot {
  return {
    homeScore: set.homeScore,
    awayScore: set.awayScore,
    currentRotation: set.currentRotation,
    lastPointWinner: set.lastPointWinner,
    stats: structuredClone(set.stats),
    rotationStats: structuredClone(set.rotationStats),
    currentCourt: [...set.currentCourt],
    liberoIds: [...set.liberoIds],
    substitutions: structuredClone(set.substitutions),
  }
}

function rotate(rotation: RotationId): RotationId {
  const index = ROTATIONS.indexOf(rotation)
  return ROTATIONS[(index + 1) % ROTATIONS.length]
}

function nowTime(): string {
  return new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' }).format(new Date())
}

function aggregateStats(state: AppState, setId: SheetId): Record<string, SkillCounts> {
  const sets = setId === 'total' ? Object.values(state.sets) : [state.sets[setId]]
  const aggregate: Record<string, SkillCounts> = {}
  for (const player of state.players) aggregate[player.id] = emptyStats()
  for (const set of sets) {
    for (const [playerId, counts] of Object.entries(set.stats)) {
      if (!aggregate[playerId]) continue
      for (const key of SKILL_KEYS) aggregate[playerId][key] += counts[key] || 0
    }
  }
  return aggregate
}

function formulas(counts: SkillCounts) {
  const sum = (...keys: SkillKey[]) => keys.reduce((total, key) => total + counts[key], 0)
  const percent = (numerator: number, denominator: number) =>
    denominator ? Math.round((numerator / denominator) * 100) : null
  const serveTotal = sum('s_ace', 's_pos', 's_neu', 's_err')
  const receiveTotal = sum('r_perf', 'r_pos', 'r_neg', 'r_err')
  const attackTotal = sum('a_pto', 'a_pos', 'a_mur', 'a_err')
  const blockTotal = sum('b_pto', 'b_pos', 'b_err')
  const defenseTotal = sum('d_pos', 'd_err')
  const pointsWon = sum('s_ace', 'a_pto', 'b_pto')
  const errors = sum('s_err', 'r_err', 'a_mur', 'a_err', 'b_err', 'd_err')

  return {
    serveTotal,
    serveEfficiency: percent(counts.s_ace - counts.s_err, serveTotal),
    receiveTotal,
    receivePositive: percent(counts.r_perf + counts.r_pos, receiveTotal),
    receivePerfect: percent(counts.r_perf, receiveTotal),
    attackTotal,
    attackKill: percent(counts.a_pto, attackTotal),
    attackEfficiency: percent(counts.a_pto - counts.a_mur - counts.a_err, attackTotal),
    blockTotal,
    defenseTotal,
    defensePositive: percent(counts.d_pos, defenseTotal),
    pointsWon,
    errors,
    plusMinus: pointsWon - errors,
  }
}

function percent(value: number | null) {
  return value === null ? '—' : `${value}%`
}

function excelColumn(index: number) {
  let number = index + 1
  let name = ''
  while (number > 0) {
    const remainder = (number - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    number = Math.floor((number - 1) / 26)
  }
  return name
}

function escapeXml(value: string) {
  return value.replace(/[<>&'"]/g, (character) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    "'": '&apos;',
    '"': '&quot;',
  })[character]!)
}

function worksheetXml(rows: (string | number)[][], headerRow: number) {
  const sheetRows = rows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      if (value === '') return ''
      const reference = `${excelColumn(columnIndex)}${rowIndex + 1}`
      const style = rowIndex + 1 === headerRow ? ' s="1"' : ''
      return typeof value === 'number'
        ? `<c r="${reference}"${style}><v>${value}</v></c>`
        : `<c r="${reference}" t="inlineStr"${style}><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`
    }).join('')
    return `<row r="${rowIndex + 1}">${cells}</row>`
  }).join('')
  const pane = headerRow > 1
    ? `<pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/>`
    : ''

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><sheetData>${sheetRows}</sheetData><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>`
}

function eventText(event: ScoutEvent, players: Player[]) {
  if (event.kind !== 'skill' || !event.playerId || !event.skillKey) return event.description
  const player = players.find(({ id }) => id === event.playerId)
  const skill = SKILLS.find(({ key }) => key === event.skillKey)
  const delta = event.delta === -1 ? 'Correzione · ' : ''
  return `${delta}${skill?.group} ${skill?.code} · ${player?.number ?? ''} ${player?.name ?? event.description}`
}

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, string> = {
    match: 'M4 5h16v14H4z M8 9h8 M8 13h5',
    players: 'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75',
    rotation: 'M20 7v5h-5 M4 17v-5h5 M5.6 9A7 7 0 0 1 18 6l2 2 M4 16l2 2a7 7 0 0 0 12.4-3',
    history: 'M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5 M12 7v5l4 2',
    undo: 'M9 14 4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-2',
    download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3',
    plus: 'M12 5v14 M5 12h14',
    minus: 'M5 12h14',
    close: 'M18 6 6 18 M6 6l12 12',
    edit: 'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z',
    team: 'M3 7h18 M5 7v13h14V7 M9 7V4h6v3 M9 12h6 M9 16h6',
    court: 'M3 3h18v18H3z M12 3v18 M3 12h18 M7 3v18 M17 3v18',
  }
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name] ?? paths.match} />
    </svg>
  )
}

function Setup({ state, onChange, onStart }: {
  state: AppState
  onChange: (update: (draft: AppState) => void) => void
  onStart: () => void
}) {
  const [number, setNumber] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState<Role>('S')
  const [error, setError] = useState('')
  const starters = state.matchInfo.draftStarters

  function addPlayer(event: FormEvent) {
    event.preventDefault()
    const jersey = Number(number)
    if (!Number.isInteger(jersey) || jersey < 1 || jersey > 99) {
      setError('Inserisci un numero di maglia da 1 a 99.')
      return
    }
    if (state.players.some((player) => player.number === jersey)) {
      setError(`Il numero ${jersey} è già assegnato.`)
      return
    }
    if (!name.trim()) {
      setError('Inserisci il nome della giocatrice.')
      return
    }
    const player: Player = {
      id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      number: jersey,
      name: name.trim(),
      role,
    }
    onChange((draft) => {
      draft.players.push(player)
      if (draft.matchInfo.draftStarters.length < 6) draft.matchInfo.draftStarters.push(player.id)
    })
    setNumber('')
    setName('')
    setError('')
  }

  function toggleStarter(id: string) {
    onChange((draft) => {
      const selected = draft.matchInfo.draftStarters
      draft.matchInfo.draftStarters = selected.includes(id)
        ? selected.filter((item) => item !== id)
        : selected.length < 6 ? [...selected, id] : selected
    })
  }

  return (
    <div className="setup-shell">
      <header className="app-header setup-header">
        <div className="brand-lockup"><span className="brand-mark">V</span><span>VolleyScout</span></div>
        <span className="header-note">Scouting pallavolo</span>
      </header>
      <main className="setup-main">
        <div className="setup-intro">
          <div>
            <h1>Configura il tuo incontro</h1>
            <p className="lede">Aggiungi i dati della partita e seleziona le sei titolari. Potrai completare rosa e formazione in seguito.</p>
          </div>
          <div className="setup-progress"><span className="progress-number">{starters.length}/6</span><span>Titolari selezionate</span></div>
        </div>

        <section className="setup-match panel">
          <div className="section-title"><Icon name="team" /><div><h2>Dati della partita</h2><p>Queste informazioni restano modificabili.</p></div></div>
          <div className="match-fields">
            <label>Squadra casa<input value={state.matchInfo.homeTeam} placeholder="Es. ROSA Volley"
              onChange={(event) => onChange((draft) => { draft.matchInfo.homeTeam = event.target.value })} /></label>
            <span className="versus-label">VS</span>
            <label>Squadra ospite<input value={state.matchInfo.awayTeam} placeholder="Es. Avversari"
              onChange={(event) => onChange((draft) => { draft.matchInfo.awayTeam = event.target.value })} /></label>
            <label>Competizione<input value={state.matchInfo.competition} placeholder="Campionato"
              onChange={(event) => onChange((draft) => { draft.matchInfo.competition = event.target.value })} /></label>
          </div>
          <fieldset className="server-choice">
            <legend>Chi serve per primo?</legend>
            <label><input type="radio" name="draft-server" checked={state.matchInfo.draftServer === 'home'}
              onChange={() => onChange((draft) => { draft.matchInfo.draftServer = 'home' })} />{state.matchInfo.homeTeam || 'Squadra casa'}</label>
            <label><input type="radio" name="draft-server" checked={state.matchInfo.draftServer === 'away'}
              onChange={() => onChange((draft) => { draft.matchInfo.draftServer = 'away' })} />{state.matchInfo.awayTeam || 'Squadra ospite'}</label>
          </fieldset>
        </section>

        <section className="setup-roster panel">
          <div className="section-title"><Icon name="players" /><div><h2>Rosa e sestetto iniziale</h2><p>Scegli sei titolari. Puoi registrare il libero senza inserirlo nel sestetto.</p></div></div>
          <form className="add-player-form" onSubmit={addPlayer}>
            <label>Numero<input type="number" min="1" max="99" inputMode="numeric" value={number}
              onChange={(event) => setNumber(event.target.value)} placeholder="15" /></label>
            <label>Nome<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nome giocatrice" /></label>
            <label>Ruolo<select value={role} onChange={(event) => setRole(event.target.value as Role)}>
              {ROLES.map((item) => <option value={item} key={item}>{item} · {ROLE_NAMES[item]}</option>)}
            </select></label>
            <button className="button button-dark" type="submit"><Icon name="plus" /> Aggiungi</button>
          </form>
          {error && <p className="form-error" role="alert">{error}</p>}
          {state.players.length === 0 ? (
            <div className="empty-roster"><Icon name="players" size={26} /><p>La rosa è vuota. Aggiungi le giocatrici per iniziare.</p></div>
          ) : (
            <div className="roster-list">
              <div className="roster-list-head"><span>SESTETTO · {starters.length}/6</span><span>{state.players.length} in rosa</span></div>
              {state.players.slice().sort((a, b) => a.number - b.number).map((player) => {
                const checked = starters.includes(player.id)
                return (
                  <label className={`setup-player ${checked ? 'is-starter' : ''}`} key={player.id}>
                    <input type="checkbox" checked={checked} onChange={() => toggleStarter(player.id)}
                      aria-label={`${checked ? 'Rimuovi' : 'Aggiungi'} ${player.name} al sestetto`} />
                    <span className="jersey">{player.number}</span><span className="player-name">{player.name}</span>
                    <span className={`role-badge role-${player.role.toLowerCase()}`}>{player.role}</span>
                    {player.role === 'L' && <span className="libero-tag">LIBERO</span>}
                  </label>
                )
              })}
            </div>
          )}
          <div className="setup-footer"><span>{starters.length < 6 ? `Seleziona ancora ${6 - starters.length} titolari.` : 'Sestetto completo. Pronto a iniziare.'}</span>
            <button className="button button-primary button-large" type="button" disabled={starters.length !== 6}
              onClick={onStart}>Inizia partita <span aria-hidden="true">→</span></button>
          </div>
        </section>
      </main>
    </div>
  )
}

function Scoreboard({ set, state, activeSheet, onScore, onUndo, onRotate, onToggleAutoRotate, notice }: {
  set: SetState
  state: AppState
  activeSheet: SheetId
  onScore: (side: Side, delta: number) => void
  onUndo: () => void
  onRotate: (rotation?: RotationId) => void
  onToggleAutoRotate: () => void
  notice: string
}) {
  const canEdit = activeSheet !== 'total'
  const homeName = state.matchInfo.homeTeam || 'Squadra casa'
  const awayName = state.matchInfo.awayTeam || 'Squadra ospite'
  const setNumber = activeSheet === 'total' ? state.lastActiveSet : activeSheet
  const isWon = set.homeScore >= (setNumber === 5 ? 15 : 25) &&
    Math.abs(set.homeScore - set.awayScore) >= 2 ||
    set.awayScore >= (setNumber === 5 ? 15 : 25) &&
    Math.abs(set.homeScore - set.awayScore) >= 2
  const serverName = set.lastPointWinner === 'home' ? homeName : awayName

  return (
    <section className="scoreboard panel" aria-label="Punteggio e rotazione">
      <div className="scoreboard-heading">
        <div><h2>{homeName} <span>vs</span> {awayName}</h2></div>
        <div className="set-status">{activeSheet === 'total'
          ? <span className="status-pill">RIEPILOGO</span>
          : isWon ? <span className="status-pill">SET CONCLUSO</span> : <span className="live-pill"><i /> IN CORSO</span>}</div>
      </div>
      <div className="score-core">
        <div className="team-score">
          <span className="score-team-name">{homeName}</span>
          <strong className="score-value">{set.homeScore}</strong>
          <div className="score-actions">
            <button className="score-control score-decrement" type="button" disabled={!canEdit || set.homeScore === 0}
              aria-label={`Togli un punto a ${homeName}`} onClick={() => onScore('home', -1)}><Icon name="minus" /></button>
            <button className="score-control score-increment" type="button" disabled={!canEdit}
              aria-label={`Aggiungi un punto a ${homeName}`} onClick={() => onScore('home', 1)}><Icon name="plus" /></button>
          </div>
        </div>
        <div className="score-middle"><span className="score-separator">:</span><span>SET {activeSheet === 'total' ? 'TOT.' : activeSheet}</span>
          <div className="sets-won"><b>{state.matchInfo.homeTeam || 'Casa'} <strong>{setsWon(state, 'home')}</strong></b><i /> <b>{state.matchInfo.awayTeam || 'Ospiti'} <strong>{setsWon(state, 'away')}</strong></b></div>
        </div>
        <div className="team-score">
          <span className="score-team-name">{awayName}</span>
          <strong className="score-value">{set.awayScore}</strong>
          <div className="score-actions">
            <button className="score-control score-decrement" type="button" disabled={!canEdit || set.awayScore === 0}
              aria-label={`Togli un punto a ${awayName}`} onClick={() => onScore('away', -1)}><Icon name="minus" /></button>
            <button className="score-control score-increment" type="button" disabled={!canEdit}
              aria-label={`Aggiungi un punto a ${awayName}`} onClick={() => onScore('away', 1)}><Icon name="plus" /></button>
          </div>
        </div>
      </div>
      <div className="serve-strip">
        <div className="serve-info"><span className="serve-dot" /><span><small>AL SERVIZIO</small><strong>{serverName}</strong></span></div>
        <div className="rotation-info"><small>ROT. PALLEGGIATRICE</small><strong>{set.currentRotation}</strong></div>
        <div className="rotation-rail" aria-label={`Rotazione attuale ${set.currentRotation}`}>
          {ROTATIONS.map((rotation) => <button type="button" key={rotation} disabled={!canEdit}
            className={rotation === set.currentRotation ? 'active' : ''} onClick={() => onRotate(rotation)}>{rotation}</button>)}
          <button type="button" className="rotate-button" disabled={!canEdit} onClick={() => onRotate()} aria-label="Avanza rotazione"><Icon name="rotation" /></button>
        </div>
      </div>
      {notice && <p className="inline-notice" role="status">{notice}</p>}
      {activeSheet === 'total' && <p className="readonly-note">Il foglio Totale è in sola lettura. Seleziona un set per registrare eventi.</p>}
      <div className="scoreboard-foot"><span>Primo servizio: {set.startingServer === 'home' ? homeName : awayName}</span>
        <label className="auto-rotate-toggle"><input type="checkbox" checked={state.autoRotate} disabled={!canEdit} onChange={onToggleAutoRotate} /> Rotazione automatica</label>
        <button type="button" className="text-button undo-button" onClick={onUndo} disabled={!canEdit || set.history.length === 0}><Icon name="undo" /> Annulla ultima azione</button>
      </div>
    </section>
  )
}

function setsWon(state: AppState, side: Side): number {
  return Object.values(state.sets).filter((set, index) => {
    const target = index === 4 ? 15 : 25
    return set[side === 'home' ? 'homeScore' : 'awayScore'] >= target &&
      Math.abs(set.homeScore - set.awayScore) >= 2
  }).length
}

function App() {
  const [state, setState] = useState<AppState>(loadState)
  const [view, setView] = useState<ViewId>('match')
  const [selectedPlayerId, setSelectedPlayerId] = useState('')
  const [decrementMode, setDecrementMode] = useState(false)
  const [modal, setModal] = useState<'formation' | 'substitution' | 'match' | ''>('')
  const [notice, setNotice] = useState('')
  const [storageError, setStorageError] = useState('')

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch (error) {
      console.error('Impossibile salvare i dati VolleyScout.', error)
      // oxlint-disable-next-line react/set-state-in-effect -- Report storage failures in the interface.
      setStorageError('Salvataggio locale non riuscito. Esporta i dati prima di chiudere la pagina.')
    }
  }, [state])

  const setId = state.activeSheet === 'total' ? state.lastActiveSet : state.activeSheet
  const liveSet = state.sets[setId]
  const scoreboardSet = state.activeSheet === 'total'
    ? {
      ...liveSet,
      homeScore: Object.values(state.sets).reduce((total, set) => total + set.homeScore, 0),
      awayScore: Object.values(state.sets).reduce((total, set) => total + set.awayScore, 0),
    }
    : liveSet
  const selectedPlayer = state.players.find(({ id }) => id === selectedPlayerId) ??
    state.players.find(({ id }) => liveSet.currentCourt.includes(id)) ?? state.players[0] ?? null
  const onCourt = state.players.filter(({ id }) => liveSet.currentCourt.includes(id))
    .sort((a, b) => a.number - b.number)
  const bench = state.players.filter(({ id }) => !liveSet.currentCourt.includes(id))
    .sort((a, b) => a.number - b.number)
  const aggregated = useMemo(() => aggregateStats(state, state.activeSheet), [state])
  const selectedStats = selectedPlayer ? aggregated[selectedPlayer.id] ?? emptyStats() : emptyStats()
  const selectedFormulas = formulas(selectedStats)
  const teamStats = Object.values(aggregated).reduce((total, counts) => {
    for (const key of SKILL_KEYS) total[key] += counts[key]
    return total
  }, emptyStats())

  function changeState(update: (draft: AppState) => void) {
    setStorageError('')
    setState((previous) => {
      const draft = structuredClone(previous)
      update(draft)
      return draft
    })
  }

  function changeSet(
    description: string,
    kind: ScoutEvent['kind'],
    mutate: (set: SetState) => void,
    details: Pick<ScoutEvent, 'playerId' | 'skillKey' | 'delta'> = {},
  ) {
    if (state.activeSheet === 'total') {
      setNotice('Torna a un set per registrare o correggere eventi.')
      return
    }
    changeState((draft) => {
      const set = draft.sets[setId]
      const before = cloneSnapshot(set)
      const rotation = set.currentRotation
      mutate(set)
      const event: ScoutEvent = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        time: nowTime(),
        kind,
        description,
        rotation,
        scoreSnapshot: `${set.homeScore}-${set.awayScore}`,
        before,
        ...details,
      }
      set.history = [event, ...set.history].slice(0, 1000)
    })
    setNotice('')
  }

  function addRally(set: SetState, side: Side) {
    const servingBefore = set.lastPointWinner
    const rotation = set.currentRotation
    if (side === 'home') {
      set.homeScore += 1
      set.rotationStats[rotation].pointsFor += 1
      if (servingBefore === 'away' && state.autoRotate) set.currentRotation = rotate(rotation)
    } else {
      set.awayScore += 1
      set.rotationStats[rotation].pointsAgainst += 1
    }
    set.lastPointWinner = side
  }

  function score(side: Side, delta: number) {
    if (delta < 0 && liveSet[side === 'home' ? 'homeScore' : 'awayScore'] === 0) {
      setNotice('Il punteggio non può scendere sotto zero.')
      return
    }
    changeSet(`${side === 'home' ? state.matchInfo.homeTeam : state.matchInfo.awayTeam} ${delta > 0 ? '+1 punto' : '−1 punto'}`,
      'score',
      (set) => {
        if (delta > 0) addRally(set, side)
        else {
          set[side === 'home' ? 'homeScore' : 'awayScore'] = Math.max(0, set[side === 'home' ? 'homeScore' : 'awayScore'] - 1)
          const rotation = set.currentRotation
          if (side === 'home') set.rotationStats[rotation].pointsFor = Math.max(0, set.rotationStats[rotation].pointsFor - 1)
          else set.rotationStats[rotation].pointsAgainst = Math.max(0, set.rotationStats[rotation].pointsAgainst - 1)
        }
      })
  }

  function recordSkill(player: Player, skill: SkillDefinition, forcedDelta?: number) {
    const delta = forcedDelta ?? (decrementMode ? -1 : 1)
    const counts = liveSet.stats[player.id] ?? emptyStats()
    const side = skill.impact > 0 ? 'home' : 'away'
    if (delta < 0 && counts[skill.key] === 0) {
      setNotice(`${player.name}: il contatore ${skill.group} ${skill.code} è già a zero.`)
      return
    }
    if (delta < 0 && skill.impact !== 0 &&
      liveSet[side === 'home' ? 'homeScore' : 'awayScore'] === 0) {
      setNotice('La correzione non è possibile: il punteggio è già a zero.')
      return
    }

    changeSet(`${skill.group} ${skill.code} · ${player.name}`,
      'skill',
      (set) => {
        if (!set.stats[player.id]) set.stats[player.id] = emptyStats()
        set.stats[player.id][skill.key] = Math.max(0, set.stats[player.id][skill.key] + delta)
        set.rotationStats[set.currentRotation].stats[skill.key] =
          Math.max(0, set.rotationStats[set.currentRotation].stats[skill.key] + delta)
        if (skill.impact !== 0) {
          if (delta > 0) addRally(set, side)
          else {
            set[side === 'home' ? 'homeScore' : 'awayScore'] = Math.max(0, set[side === 'home' ? 'homeScore' : 'awayScore'] - 1)
            const rotation = set.currentRotation
            if (side === 'home') set.rotationStats[rotation].pointsFor = Math.max(0, set.rotationStats[rotation].pointsFor - 1)
            else set.rotationStats[rotation].pointsAgainst = Math.max(0, set.rotationStats[rotation].pointsAgainst - 1)
          }
        }
      },
      { playerId: player.id, skillKey: skill.key, delta })
  }

  function setRotation(rotation?: RotationId) {
    const next = rotation ?? rotate(liveSet.currentRotation)
    changeSet(`Rotazione impostata su ${next}`, 'rotation', (set) => { set.currentRotation = next })
  }

  function undo() {
    if (state.activeSheet === 'total' || liveSet.history.length === 0) return
    changeState((draft) => {
      const set = draft.sets[setId]
      const event = set.history[0]
      if (!event) return
      Object.assign(set, structuredClone(event.before))
      set.history = set.history.slice(1)
    })
    setNotice('Ultima azione annullata.')
  }

  function selectSet(sheet: SheetId) {
    changeState((draft) => {
      draft.activeSheet = sheet
      if (sheet !== 'total') draft.lastActiveSet = sheet
    })
      }

  function startMatch() {
    const starters = state.matchInfo.draftStarters
    if (starters.length !== 6 || new Set(starters).size !== 6) return
    changeState((draft) => {
      draft.matchInfo.homeTeam = draft.matchInfo.homeTeam.trim() || 'Squadra casa'
      draft.matchInfo.awayTeam = draft.matchInfo.awayTeam.trim() || 'Squadra ospite'
      draft.matchInfo.configured = true
      for (const number of [1, 2, 3, 4, 5] as const) {
        const set = makeSet(starters, draft.matchInfo.draftServer)
        draft.sets[number] = set
      }
      draft.activeSheet = 1
      draft.lastActiveSet = 1
    })
    setSelectedPlayerId(starters[0])
    setNotice('')
  }

  function updateRosterPlayer(id: string, patch: Partial<Pick<Player, 'name' | 'number' | 'role'>>) {
    if (patch.number !== undefined && (!Number.isInteger(patch.number) || patch.number < 1 || patch.number > 99)) {
      setNotice('Il numero di maglia deve essere compreso tra 1 e 99.')
      return false
    }
    if (patch.name !== undefined && !patch.name.trim()) {
      setNotice('Il nome della giocatrice non può essere vuoto.')
      return false
    }
    if (patch.number !== undefined && state.players.some((player) => player.id !== id && player.number === patch.number)) {
      setNotice(`Il numero ${patch.number} è già assegnato a un'altra giocatrice.`)
      return false
    }
    changeState((draft) => {
      const player = draft.players.find((item) => item.id === id)
      if (player) Object.assign(player, patch)
    })
    setNotice('')
    return true
  }

  function deletePlayer(player: Player) {
    const hasStats = Object.values(state.sets).some((set) =>
      Object.values(set.stats[player.id] ?? {}).some((count) => count > 0))
    const usedInMatch = Object.values(state.sets).some((set) =>
      set.currentCourt.includes(player.id) ||
      set.history.some((event) => event.playerId === player.id) ||
      set.substitutions.some((substitution) => substitution.inId === player.id || substitution.outId === player.id))
    if (hasStats || usedInMatch) {
      setNotice(`Non puoi rimuovere ${player.name}: è stata usata nella partita. Inizia una nuova partita per modificare la rosa.`)
      return
    }
    if (!window.confirm(`Rimuovere ${player.number} ${player.name} dalla rosa?`)) return
    changeState((draft) => {
      draft.players = draft.players.filter(({ id }) => id !== player.id)
      draft.matchInfo.draftStarters = draft.matchInfo.draftStarters.filter((id) => id !== player.id)
      for (const set of Object.values(draft.sets)) {
        set.startingCourt = set.startingCourt.filter((id) => id !== player.id)
        set.currentCourt = set.currentCourt.filter((id) => id !== player.id)
        set.startingLiberos = set.startingLiberos.filter((id) => id !== player.id)
        set.liberoIds = set.liberoIds.filter((id) => id !== player.id)
        delete set.stats[player.id]
      }
    })
    if (selectedPlayerId === player.id) setSelectedPlayerId('')
  }

  function addPlayerToRoster(number: number, playerName: string, role: Role) {
    if (state.players.some((player) => player.number === number)) {
      setNotice(`Il numero ${number} è già assegnato.`)
      return false
    }
    const player: Player = { id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, number, name: playerName.trim(), role }
    changeState((draft) => { draft.players.push(player) })
    setNotice('')
    return true
  }

  function saveFormation(starters: string[], liberos: string[], rotation: RotationId, server: Side) {
    const hasStarted = liveSet.homeScore + liveSet.awayScore > 0 || liveSet.history.length > 0
    if (hasStarted && !window.confirm('Il set è iniziato. Applicare la nuova formazione azzererà punteggio, statistiche e cronologia di questo set. Continuare?')) return false
    changeState((draft) => {
      const set = makeSet(starters, server)
      set.startingRotation = rotation
      set.currentRotation = rotation
      set.startingLiberos = liberos
      set.liberoIds = [...liberos]
      draft.sets[setId] = set
    })
    setSelectedPlayerId(starters[0] ?? '')
    setNotice('Formazione aggiornata.')
    setModal('')
    return true
  }

  function makeSubstitution(outId: string, inId: string) {
    const outPlayer = state.players.find(({ id }) => id === outId)
    const inPlayer = state.players.find(({ id }) => id === inId)
    if (!outPlayer || !inPlayer) return
    if (liveSet.substitutions.filter((item) => !item.isLiberoSwap).length >= 6 &&
      outPlayer.role !== 'L' && inPlayer.role !== 'L') {
      setNotice('Limite regolamentare di sei cambi raggiunto.')
      return
    }
    changeSet(`Cambio · ${outPlayer.number} ${outPlayer.name} / ${inPlayer.number} ${inPlayer.name}`,
      'substitution',
      (set) => {
        set.currentCourt = set.currentCourt.map((id) => id === outId ? inId : id)
        const liberoSwap = outPlayer.role === 'L' || inPlayer.role === 'L'
        if (outPlayer.role === 'L') set.liberoIds = set.liberoIds.filter((id) => id !== outId)
        if (inPlayer.role === 'L' && !set.liberoIds.includes(inId)) set.liberoIds = [...set.liberoIds, inId].slice(0, 2)
        const regularCount = set.substitutions.filter((item) => !item.isLiberoSwap).length
        set.substitutions.push({
          outId, inId, outName: outPlayer.name, inName: inPlayer.name,
          rotation: set.currentRotation,
          subNumber: liberoSwap ? null : regularCount + 1,
          isLiberoSwap: liberoSwap,
          time: nowTime(),
        })
      })
    setSelectedPlayerId(inId)
    setModal('')
  }

  function beginNewMatch() {
    if (!window.confirm('Iniziare una nuova partita? Puoi mantenere la rosa o ripartire da zero.')) return
    const keepPlayers = window.confirm('Vuoi mantenere le giocatrici in rosa?')
    changeState((draft) => {
      const players = keepPlayers ? draft.players : []
      const starters = keepPlayers ? draft.matchInfo.draftStarters.slice(0, 6) : []
      draft.players = players
      draft.matchInfo = {
        homeTeam: '', awayTeam: '', competition: '', configured: false,
        draftStarters: starters, draftServer: 'home',
      }
      draft.sets = Object.fromEntries([1, 2, 3, 4, 5].map((number) => [number, makeSet()])) as AppState['sets']
      draft.activeSheet = 1
      draft.lastActiveSet = 1
    })
    setView('match')
  }

  async function exportWorkbook() {
    try {
      const { strToU8, zipSync } = await import('fflate')
      const columns = [
        'N°', 'Giocatrice', 'Ruolo', 'Punti Vinti', 'Errori Diretti', 'Saldo +/-',
        'Battuta # (Ace)', 'Battuta +', 'Battuta !', 'Battuta = (Err)', 'Battuta Tot', 'Battuta Eff%',
        'Ricez # (Perf)', 'Ricez +', 'Ricez -', 'Ricez = (Err)', 'Ricez Tot', 'Ricez Pos%', 'Ricez Perf%',
        'Attacco # (Pto)', 'Attacco +', 'Attacco / (Mur)', 'Attacco = (Err)', 'Attacco Tot', 'Attacco Pto%', 'Attacco Eff%',
        'Muro # (Pto)', 'Muro +', 'Muro = (Err)', 'Muro Tot',
        'Difesa +', 'Difesa = (Err)', 'Difesa Tot', 'Difesa Pos%',
      ]
      // Stesso ordine del foglio Excel originale: PT/ERR/saldo, poi ogni fondamentale con contatori, totale e percentuali.
      const exportPercent = (value: number | null) => value === null ? '-' : `${value}%`
      const exportRow = (counts: SkillCounts, label: [string | number, string, string]) => {
        const d = formulas(counts)
        return [
          ...label, d.pointsWon, d.errors, d.plusMinus,
          counts.s_ace, counts.s_pos, counts.s_neu, counts.s_err, d.serveTotal, exportPercent(d.serveEfficiency),
          counts.r_perf, counts.r_pos, counts.r_neg, counts.r_err, d.receiveTotal, exportPercent(d.receivePositive), exportPercent(d.receivePerfect),
          counts.a_pto, counts.a_pos, counts.a_mur, counts.a_err, d.attackTotal, exportPercent(d.attackKill), exportPercent(d.attackEfficiency),
          counts.b_pto, counts.b_pos, counts.b_err, d.blockTotal,
          counts.d_pos, counts.d_err, d.defenseTotal, exportPercent(d.defensePositive),
        ]
      }
      const sheets: { name: string; rows: (string | number)[][]; headerRow: number }[] = []

      for (const sheet of ['total', 1, 2, 3, 4, 5] as SheetId[]) {
        const stats = aggregateStats(state, sheet)
        const matchLine = `Partita: ${state.matchInfo.homeTeam} vs ${state.matchInfo.awayTeam}`
        const rows: (string | number)[][] = [
          [`SCOUT PALLAVOLISTICO - ${sheet === 'total' ? 'TOTALE PARTITA' : `SET ${sheet}`}`],
          sheet === 'total'
            ? [matchLine, '', `Competizione: ${state.matchInfo.competition}`]
            : [matchLine, '', `Competizione: ${state.matchInfo.competition}`, '', `Punteggio: ${state.sets[sheet].homeScore}-${state.sets[sheet].awayScore}`],
          [],
          columns,
        ]
        const teamTotals = emptyStats()
        for (const player of state.players.slice().sort((a, b) => a.number - b.number)) {
          const counts = stats[player.id] ?? emptyStats()
          for (const key of SKILL_KEYS) teamTotals[key] += counts[key]
          rows.push(exportRow(counts, [player.number, player.name, player.role]))
        }
        rows.push(exportRow(teamTotals, ['TOT', 'TOTALE SQUADRA', '-']))
        sheets.push({ name: sheet === 'total' ? 'Totale partita' : `Set ${sheet}`, rows, headerRow: 4 })
      }

      const rotationRows: (string | number)[][] = [['Ambito', 'Rotazione', 'Punti fatti', 'Punti subiti', 'Saldo', ...SKILL_KEYS]]
      for (const [name, sets] of [
        ['Totale', Object.values(state.sets)],
        ...([1, 2, 3, 4, 5] as const).map((number) => [`Set ${number}`, [state.sets[number]]] as const),
      ] as [string, SetState[]][]) {
        for (const rotation of ROTATIONS) {
          const counts = emptyStats()
          let pointsFor = 0
          let pointsAgainst = 0
          for (const set of sets) {
            pointsFor += set.rotationStats[rotation].pointsFor
            pointsAgainst += set.rotationStats[rotation].pointsAgainst
            for (const key of SKILL_KEYS) counts[key] += set.rotationStats[rotation].stats[key]
          }
          rotationRows.push([name, rotation, pointsFor, pointsAgainst, pointsFor - pointsAgainst, ...SKILL_KEYS.map((key) => counts[key])])
        }
      }
      sheets.push({ name: 'Statistiche rotazioni', rows: rotationRows, headerRow: 1 })

      const files: Record<string, Uint8Array> = {}
      const workbookSheets = sheets.map((sheet, index) =>
        `<sheet name="${sheet.name}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')
      const sheetRelationships = sheets.map((_, index) =>
        `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('')
      const sheetContentTypes = sheets.map((_, index) =>
        `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')

      files['[Content_Types].xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheetContentTypes}</Types>`)
      files['_rels/.rels'] = strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
      files['xl/workbook.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${workbookSheets}</sheets></workbook>`)
      files['xl/_rels/workbook.xml.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheetRelationships}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)
      files['xl/styles.xml'] = strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FF172432"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')

      sheets.forEach((sheet, index) => {
        files[`xl/worksheets/sheet${index + 1}.xml`] = strToU8(worksheetXml(sheet.rows, sheet.headerRow))
      })

      const clean = (value: string) => value.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '')
      const filename = `ScoutVolley_${clean(state.matchInfo.homeTeam)}_vs_${clean(state.matchInfo.awayTeam)}_${new Date().toISOString().slice(0, 10)}.xlsx`
      const url = URL.createObjectURL(new Blob([zipSync(files)], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }))
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice('')
    } catch (error) {
      console.error('Impossibile esportare il file Excel.', error)
      setNotice('Esportazione Excel non riuscita. Riprova.')
    }
  }

  const allHistory = (Object.entries(state.sets) as [string, SetState][])
    .flatMap(([number, set]) => set.history.map((event) => ({ ...event, setNumber: number })))
    .sort((a, b) => b.id.localeCompare(a.id))
  const rotationRows = useMemo(() => ROTATIONS.map((rotation) => {
    const rows = state.activeSheet === 'total'
      ? Object.values(state.sets).map((set) => set.rotationStats[rotation])
      : [liveSet.rotationStats[rotation]]
    const result = rows.reduce((aggregate, row) => {
      aggregate.pointsFor += row.pointsFor
      aggregate.pointsAgainst += row.pointsAgainst
      for (const key of SKILL_KEYS) aggregate.stats[key] += row.stats[key]
      return aggregate
    }, { pointsFor: 0, pointsAgainst: 0, stats: emptyStats() })
    return { rotation, ...result, differential: result.pointsFor - result.pointsAgainst }
  }), [state, liveSet])

  if (!state.matchInfo.configured) {
    return <Setup state={state} onChange={changeState} onStart={startMatch} />
  }

  function renderSkillGroup(group: string) {
    return (
      <section className="skill-group" key={group}>
        <h3>{group}</h3>
        <div className="skill-list">
          {SKILLS.filter((skill) => skill.group === group).map((skill) => {
            const count = selectedStats[skill.key] ?? 0
            return (
              <div className="skill-row" key={skill.key}>
                <span className={`skill-code ${skill.impact > 0 ? 'positive' : skill.impact < 0 ? 'negative' : ''}`}>{skill.code}</span>
                <span className="skill-label">{skill.label}</span>
                <strong className="skill-count">{count}</strong>
                <button type="button" className={`skill-add ${decrementMode ? 'decrement' : ''}`}
                  disabled={!selectedPlayer || state.activeSheet === 'total'}
                  aria-label={`${decrementMode ? 'Correggi' : 'Registra'} ${skill.label} ${group}`}
                  onContextMenu={(event) => { event.preventDefault(); if (selectedPlayer) recordSkill(selectedPlayer, skill, -1) }}
                  onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
                    if (event.pointerType === 'touch') event.currentTarget.dataset.longPressed = 'false'
                  }}
                  onTouchStart={(event) => {
                    const button = event.currentTarget
                    const timer = window.setTimeout(() => {
                      button.dataset.longPressed = 'true'
                      if (selectedPlayer) recordSkill(selectedPlayer, skill, -1)
                    }, 520)
                    button.dataset.longPressTimer = String(timer)
                  }}
                    onTouchMove={(event) => {
                      const timer = Number(event.currentTarget.dataset.longPressTimer)
                      if (timer) window.clearTimeout(timer)
                    }}
                  onTouchEnd={(event) => {
                    const timer = Number(event.currentTarget.dataset.longPressTimer)
                    if (timer) window.clearTimeout(timer)
                  }}
                    onTouchCancel={(event) => {
                      const timer = Number(event.currentTarget.dataset.longPressTimer)
                      if (timer) window.clearTimeout(timer)
                    }}
                  onClick={(event) => {
                    if (event.currentTarget.dataset.longPressed === 'true') {
                      event.currentTarget.dataset.longPressed = 'false'
                      return
                    }
                    if (selectedPlayer) recordSkill(selectedPlayer, skill)
                  }}>
                  {decrementMode ? <Icon name="minus" size={18} /> : <Icon name="plus" size={18} />}
                </button>
              </div>
            )
          })}
        </div>
      </section>
    )
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-lockup"><span className="brand-mark">V</span><span>VolleyScout</span></div>
        <div className="header-match"><strong>{state.matchInfo.homeTeam}</strong><span>vs</span><strong>{state.matchInfo.awayTeam}</strong>
          <small>{state.matchInfo.competition || 'Partita'}</small></div>
        <div className="header-actions">
          <button className="header-action" type="button" onClick={() => setModal('match')} aria-label="Modifica dati partita"><Icon name="edit" /><span>Dati partita</span></button>
          <button className="header-action" type="button" onClick={exportWorkbook}><Icon name="download" /><span>Esporta Excel</span></button>
          <button className="new-match-button" type="button" onClick={beginNewMatch}>Nuova partita</button>
        </div>
      </header>

      <div className="workspace">
        <aside className="side-nav" aria-label="Navigazione principale">
          <span className="nav-section-label">SQUADRA</span>
          {([
            ['match', 'Partita', 'match'],
            ['players', 'Giocatrici', 'players'],
            ['rotations', 'Rotazioni', 'rotation'],
            ['history', 'Cronologia', 'history'],
          ] as [ViewId, string, string][]).map(([id, label, icon]) => (
            <button type="button" className={`nav-link ${view === id ? 'active' : ''}`} key={id}
              aria-label={label} aria-current={view === id ? 'page' : undefined} title={label}
              onClick={() => setView(id)}><Icon name={icon} /><span>{label}</span>
              {id === 'history' && allHistory.length > 0 && <span className="nav-count">{allHistory.length}</span>}
            </button>
          ))}
          <div className="sidebar-bottom">
            <span className="sidebar-label">STATO PARTITA</span>
            <div className="sidebar-status"><i /> {liveSet.homeScore + liveSet.awayScore > 0 ? 'Live' : 'Pronta'}</div>
            <span className="sidebar-caption">{state.players.length} giocatrici · set {setId}</span>
          </div>
        </aside>

        <main className="main-content">
          <div className="page-heading">
            <div>
              <h1>{view === 'match' ? 'Partita in corso' : view === 'players' ? 'Rosa giocatrici' : view === 'rotations' ? 'Statistiche rotazioni' : 'Cronologia partita'}</h1>
            </div>
            <div className="set-picker" aria-label="Seleziona foglio">
              <button type="button" className={state.activeSheet === 'total' ? 'active total-tab' : 'total-tab'} onClick={() => selectSet('total')}>∑ Totale</button>
              {([1, 2, 3, 4, 5] as const).map((number) => (
                <button type="button" className={state.activeSheet === number ? 'active' : ''} key={number}
                  onClick={() => selectSet(number)}>Set {number}
                  {(state.sets[number].homeScore + state.sets[number].awayScore) > 0 &&
                    <small>{state.sets[number].homeScore}-{state.sets[number].awayScore}</small>}
                </button>
              ))}
            </div>
          </div>

          {storageError && <div className="storage-warning" role="alert">{storageError}</div>}

          {view === 'match' && (
            <>
              <Scoreboard set={scoreboardSet} state={state} activeSheet={state.activeSheet} onScore={score} onUndo={undo}
                onRotate={setRotation} onToggleAutoRotate={() => changeState((draft) => { draft.autoRotate = !draft.autoRotate })}
                notice={notice} />
              <div className="live-workspace">
                <section className="players-panel panel">
                  <div className="panel-heading">
                    <div><h2>Giocatrici</h2></div>
                    <button className="button button-outline" type="button" onClick={() => setModal('formation')}><Icon name="court" /> Formazione</button>
                  </div>
                  <div className="player-list">
                    <div className="player-list-label"><span>IN CAMPO · {onCourt.length}/6</span><span>RUOLO</span></div>
                    {onCourt.map((player) => <PlayerRow key={player.id} player={player} selected={selectedPlayerId === player.id}
                      stats={aggregated[player.id] ?? emptyStats()} onSelect={() => setSelectedPlayerId(player.id)} />)}
                    {bench.length > 0 && <div className="player-list-label bench-label"><span>PANCHINA · {bench.length}</span><span>RUOLO</span></div>}
                    {bench.map((player) => <PlayerRow key={player.id} player={player} selected={selectedPlayerId === player.id}
                      stats={aggregated[player.id] ?? emptyStats()} onSelect={() => setSelectedPlayerId(player.id)} bench />)}
                  </div>
                  <div className="players-panel-footer">
                    <span>Seleziona una giocatrice per registrare i fondamentali</span>
                    <button className="text-button" type="button" onClick={() => setModal('substitution')}>Gestisci cambi <span aria-hidden="true">→</span></button>
                  </div>
                </section>

                <section className="skills-panel panel">
                  <div className="panel-heading skill-panel-heading">
                    <div><h2>{selectedPlayer ? <><span className="selected-jersey">#{selectedPlayer.number}</span> {selectedPlayer.name}</> : 'Seleziona una giocatrice'}</h2></div>
                    <button type="button" className={`mode-toggle ${decrementMode ? 'active' : ''}`}
                      onClick={() => setDecrementMode(!decrementMode)} disabled={!selectedPlayer || state.activeSheet === 'total'}
                      aria-pressed={decrementMode}>{decrementMode ? '− Correggi' : '+ Registra'}</button>
                  </div>
                  {selectedPlayer ? (
                    <>
                      <div className="player-summary">
                        <div><span>PT+</span><strong>{selectedFormulas.pointsWon}</strong></div>
                        <div><span>ERR</span><strong>{selectedFormulas.errors}</strong></div>
                        <div><span>+/−</span><strong className={selectedFormulas.plusMinus >= 0 ? 'stat-positive' : 'stat-negative'}>{selectedFormulas.plusMinus > 0 ? '+' : ''}{selectedFormulas.plusMinus}</strong></div>
                        <span className={`role-badge role-${selectedPlayer.role.toLowerCase()}`}>{ROLE_NAMES[selectedPlayer.role]}</span>
                      </div>
                      <div className="skill-groups">{['Battuta', 'Ricezione', 'Attacco', 'Muro', 'Difesa'].map(renderSkillGroup)}</div>
                      <p className="touch-hint">Tocca <strong>+</strong> per registrare. Tieni premuto per ½ secondo per correggere un tocco.</p>
                    </>
                  ) : <div className="select-player-empty"><Icon name="players" size={34} /><p>Tocca il nome di una giocatrice nel sestetto per iniziare.</p></div>}
                </section>
              </div>
              <div className="below-grid">
                <TeamStats stats={teamStats} scope={state.activeSheet === 'total' ? 'TOTALE PARTITA' : `SET ${state.activeSheet}`} />
                <RecentEvents set={liveSet} players={state.players} onUndo={undo} />
              </div>
            </>
          )}

          {view === 'players' && <RosterView state={state} stats={aggregated} notice={notice}
            onUpdate={updateRosterPlayer} onDelete={deletePlayer} onAdd={addPlayerToRoster}
            onFormation={() => setModal('formation')} />}

          {view === 'rotations' && <RotationsView rows={rotationRows} activeRotation={liveSet.currentRotation}
            scope={state.activeSheet === 'total' ? 'Totale partita' : `Set ${state.activeSheet}`} />}

          {view === 'history' && <HistoryView events={allHistory} players={state.players} />}

          <footer className="app-footer"><span>VolleyScout · Dati salvati su questo dispositivo</span><span>{state.matchInfo.competition || 'Partita in corso'}</span></footer>
        </main>
      </div>

      {modal === 'formation' && <FormationDialog state={state} set={liveSet} setId={setId} onClose={() => setModal('')}
        onSave={saveFormation} />}
      {modal === 'substitution' && <SubstitutionDialog players={state.players} court={liveSet.currentCourt}
        substitutions={liveSet.substitutions} onClose={() => setModal('')} onSave={makeSubstitution} />}
      {modal === 'match' && <MatchDialog match={state.matchInfo} onClose={() => setModal('')}
        onSave={(home, away, competition) => {
          changeState((draft) => {
            draft.matchInfo.homeTeam = home.trim() || draft.matchInfo.homeTeam
            draft.matchInfo.awayTeam = away.trim() || draft.matchInfo.awayTeam
            draft.matchInfo.competition = competition.trim()
          })
          setModal('')
        }} />}
    </div>
  )
}

function PlayerRow({ player, selected, stats, onSelect, bench = false }: {
  player: Player
  selected: boolean
  stats: SkillCounts
  onSelect: () => void
  bench?: boolean
}) {
  const points = stats.s_ace + stats.a_pto + stats.b_pto
  return (
    <button type="button" className={`player-row ${selected ? 'selected' : ''} ${bench ? 'bench-player' : ''}`}
      onClick={onSelect} aria-pressed={selected}>
      <span className="jersey">{player.number}</span><span className="player-name">{player.name}</span>
      <span className={`role-badge role-${player.role.toLowerCase()}`}>{player.role}</span>
      {player.role === 'L' && <span className="libero-tag">L</span>}
      <span className="player-points">{points}<small>PT</small></span>
    </button>
  )
}

function TeamStats({ stats, scope }: { stats: SkillCounts; scope: string }) {
  const derived = formulas(stats)
  return (
    <section className="team-stats panel">
      <div className="panel-heading"><div><h2>Totale squadra</h2></div><span className="stats-scope">{scope}</span></div>
      <div className="team-stat-grid">
        <div><span>Battuta eff.</span><strong>{percent(derived.serveEfficiency)}</strong></div>
        <div><span>Ricezione +</span><strong>{percent(derived.receivePositive)}</strong></div>
        <div><span>Attacco kill</span><strong>{percent(derived.attackKill)}</strong></div>
        <div><span>Muro punto</span><strong>{stats.b_pto}</strong></div>
        <div><span>Punti vinti</span><strong>{derived.pointsWon}</strong></div>
        <div><span>Errori diretti</span><strong>{derived.errors}</strong></div>
      </div>
    </section>
  )
}

function RecentEvents({ set, players, onUndo }: { set: SetState; players: Player[]; onUndo: () => void }) {
  return (
    <section className="recent-events panel">
      <div className="panel-heading"><div><h2>Ultimi eventi</h2></div>
        <button type="button" className="text-button" onClick={onUndo} disabled={!set.history.length}><Icon name="undo" /> Annulla</button></div>
      {set.history.length === 0 ? <p className="subtle-empty">Gli eventi registrati appariranno qui.</p> :
        <ol className="event-list">{set.history.slice(0, 5).map((event) => (
          <li key={event.id}><time>{event.time}</time><span className={`event-marker ${event.kind}`} />
            <span className="event-description">{eventText(event, players)}</span>
            <strong className="event-score">{event.scoreSnapshot}</strong></li>
        ))}</ol>}
    </section>
  )
}

function RosterView({ state, stats, notice, onUpdate, onDelete, onAdd, onFormation }: {
  state: AppState
  stats: Record<string, SkillCounts>
  notice: string
  onUpdate: (id: string, patch: Partial<Pick<Player, 'name' | 'number' | 'role'>>) => boolean
  onDelete: (player: Player) => void
  onAdd: (number: number, name: string, role: Role) => boolean
  onFormation: () => void
}) {
  const [number, setNumber] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState<Role>('S')
  const [formError, setFormError] = useState('')
  function submit(event: FormEvent) {
    event.preventDefault()
    const jersey = Number(number)
    if (!Number.isInteger(jersey) || jersey < 1 || jersey > 99 || !name.trim()) {
      setFormError('Inserisci un nome e un numero di maglia da 1 a 99.')
      return
    }
    if (onAdd(jersey, name, role)) {
      setNumber('')
      setName('')
      setFormError('')
    }
  }

  return (
    <section className="roster-page panel">
      <div className="panel-heading"><div><h2>{state.players.length} giocatrici</h2></div>
        <button className="button button-outline" type="button" onClick={onFormation}>
          <Icon name="court" /> Formazione set {state.activeSheet === 'total' ? state.lastActiveSet : state.activeSheet}
        </button></div>
      {notice && <p className="form-error" role="alert">{notice}</p>}
      <div className="roster-table-wrap"><table className="roster-table">
        <thead><tr><th>MAGLIA</th><th>NOME</th><th>RUOLO</th><th>PT+</th><th>ERR</th><th>+/−</th><th><span className="visually-hidden">Azioni</span></th></tr></thead>
        <tbody>{state.players.slice().sort((a, b) => a.number - b.number).map((player) => {
          const derived = formulas(stats[player.id] ?? emptyStats())
          return <tr key={player.id}>
            <td><input aria-label={`Numero maglia di ${player.name}`} className="jersey-input" type="number" min="1" max="99"
              defaultValue={player.number} onBlur={(event) => {
                if (!onUpdate(player.id, { number: Number(event.target.value) })) event.currentTarget.value = String(player.number)
              }} /></td>
            <td><input aria-label={`Nome di ${player.number}`} className="name-input" defaultValue={player.name}
              onBlur={(event) => {
                if (!onUpdate(player.id, { name: event.target.value.trim() })) event.currentTarget.value = player.name
              }} /></td>
            <td><select aria-label={`Ruolo di ${player.name}`} value={player.role}
              onChange={(event) => onUpdate(player.id, { role: event.target.value as Role })}>
              {ROLES.map((item) => <option key={item} value={item}>{item} · {ROLE_NAMES[item]}</option>)}
            </select></td>
            <td>{derived.pointsWon}</td><td>{derived.errors}</td><td className={derived.plusMinus >= 0 ? 'stat-positive' : 'stat-negative'}>{derived.plusMinus > 0 ? '+' : ''}{derived.plusMinus}</td>
            <td><button className="icon-button danger-icon" type="button" aria-label={`Rimuovi ${player.name}`} onClick={() => onDelete(player)}><Icon name="close" /></button></td>
          </tr>
        })}</tbody>
      </table></div>
      <form className="add-player-form roster-add-form" onSubmit={submit}>
        <label>Numero<input type="number" min="1" max="99" value={number} onChange={(event) => setNumber(event.target.value)} placeholder="24" /></label>
        <label>Nome<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nome giocatrice" /></label>
        <label>Ruolo<select value={role} onChange={(event) => setRole(event.target.value as Role)}>{ROLES.map((item) => <option key={item} value={item}>{item} · {ROLE_NAMES[item]}</option>)}</select></label>
        <button className="button button-dark" type="submit"><Icon name="plus" /> Aggiungi giocatrice</button>
      </form>
      {formError && <p className="form-error" role="alert">{formError}</p>}
      <p className="helper-text">Le giocatrici con statistiche registrate non possono essere eliminate. Le modifiche si salvano automaticamente.</p>
    </section>
  )
}

function RotationsView({ rows, activeRotation, scope }: {
  rows: { rotation: RotationId; pointsFor: number; pointsAgainst: number; differential: number; stats: SkillCounts }[]
  activeRotation: RotationId
  scope: string
}) {
  const eligible = rows.filter((row) => row.pointsFor + row.pointsAgainst > 0 ||
    SKILL_KEYS.some((key) => row.stats[key] > 0))
  const top = eligible.slice().sort((a, b) => b.differential - a.differential || b.pointsFor - a.pointsFor)[0]
  const critical = eligible.slice().sort((a, b) => a.differential - b.differential || b.pointsAgainst - a.pointsAgainst)[0]
  return (
    <section className="rotation-page">
      <div className="rotation-summary">
        <div className="rotation-callout"><span>PIÙ PRODUTTIVA</span><strong>{top ? top.rotation : '—'}</strong><small>{top ? `Saldo +${top.differential}` : 'Ancora nessun dato'}</small></div>
        <div className="rotation-callout"><span>PIÙ CRITICA</span><strong>{critical ? critical.rotation : '—'}</strong><small>{critical ? `Saldo ${critical.differential}` : 'Ancora nessun dato'}</small></div>
        <div className="rotation-callout current"><span>ROT. ATTUALE</span><strong>{activeRotation}</strong><small>{scope}</small></div>
      </div>
      <div className="rotation-table-panel panel">
        <div className="panel-heading"><div><h2>Rendimento per rotazione</h2></div>
          <span className="stats-scope">Saldo = punti fatti − subiti</span></div>
        <div className="roster-table-wrap"><table className="rotation-table">
          <thead><tr><th>ROT.</th><th>PF</th><th>PS</th><th>SALDO</th><th>RIC. TOT</th><th>RIC. +</th><th>ATT. TOT</th><th>KILL%</th><th>SERV. ACE</th><th>ERR. SERV.</th><th>MURO #</th><th>DIFESA +</th></tr></thead>
          <tbody>{rows.map((row) => {
            const derived = formulas(row.stats)
            return <tr key={row.rotation} className={row.rotation === activeRotation ? 'current-row' : ''}>
              <th>{row.rotation}{row.rotation === activeRotation && <span className="current-tag">ORA</span>}</th>
              <td>{row.pointsFor}</td><td>{row.pointsAgainst}</td><td className={row.differential > 0 ? 'stat-positive' : row.differential < 0 ? 'stat-negative' : ''}>{row.differential > 0 ? '+' : ''}{row.differential}</td>
              <td>{derived.receiveTotal}</td><td>{percent(derived.receivePositive)}</td><td>{derived.attackTotal}</td><td>{percent(derived.attackKill)}</td>
              <td>{row.stats.s_ace}</td><td>{row.stats.s_err}</td><td>{row.stats.b_pto}</td><td>{row.stats.d_pos}</td>
            </tr>
          })}</tbody>
        </table></div>
        <p className="helper-text">PF e PS includono i punti del segnapunti e quelli nati da un fondamentale. Side-out e break point sono gruppi descrittivi, non percentuali.</p>
      </div>
    </section>
  )
}

function HistoryView({ events, players }: { events: (ScoutEvent & { setNumber: string })[]; players: Player[] }) {
  if (events.length === 0) return <div className="empty-state panel"><Icon name="history" size={36} /><h2>Nessun evento registrato</h2><p>Segna un punto o un fondamentale: la cronologia apparirà qui.</p></div>
  return (
    <section className="history-page panel">
      <div className="panel-heading"><div><h2>{events.length} eventi</h2></div><span className="stats-scope">Più recenti in alto</span></div>
      <ol className="full-event-list">{events.map((event) => <li key={`${event.setNumber}-${event.id}`}>
        <span className="history-set">S{event.setNumber}</span><time>{event.time}</time>
        <span className={`event-marker ${event.kind}`} /><span className="event-description">{eventText(event, players)}</span>
        <span className="history-rotation">{event.rotation}</span><strong className="event-score">{event.scoreSnapshot}</strong>
      </li>)}</ol>
    </section>
  )
}

function DialogFrame({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="dialog-panel" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
      <div className="dialog-heading"><h2 id="dialog-title">{title}</h2><button className="icon-button" type="button" onClick={onClose} aria-label="Chiudi"><Icon name="close" /></button></div>
      {children}
    </section>
  </div>
}

function FormationDialog({ state, set, setId, onClose, onSave }: {
  state: AppState
  set: SetState
  setId: Exclude<SheetId, 'total'>
  onClose: () => void
  onSave: (starters: string[], liberos: string[], rotation: RotationId, server: Side) => boolean
}) {
  const [starters, setStarters] = useState([...set.currentCourt])
  const [liberos, setLiberos] = useState([...set.liberoIds])
  const [rotation, setRotation] = useState(set.startingRotation)
  const [server, setServer] = useState(set.startingServer)
  const [error, setError] = useState('')
  const toggle = (id: string) => {
    setStarters((selected) => selected.includes(id) ? selected.filter((item) => item !== id)
      : selected.length < 6 ? [...selected, id] : selected)
  }
  const toggleLibero = (id: string) => setLiberos((selected) => selected.includes(id)
    ? selected.filter((item) => item !== id)
    : selected.length < 2 ? [...selected, id] : selected)
  const availableLiberos = state.players.filter(({ role }) => role === 'L')
  return <DialogFrame title={`Formazione Set ${setId}`} onClose={onClose}>
    <div className="dialog-content">
      <p className="dialog-copy">Seleziona sei giocatrici in campo. I liberi registrati restano disponibili per i cambi.</p>
      <div className="dialog-player-list">{state.players.slice().sort((a, b) => a.number - b.number).map((player) => (
        <label className="dialog-player" key={player.id}><input type="checkbox" checked={starters.includes(player.id)}
          onChange={() => toggle(player.id)} /><span className="jersey">{player.number}</span><span className="player-name">{player.name}</span><span className={`role-badge role-${player.role.toLowerCase()}`}>{player.role}</span></label>
      ))}</div>
      <div className="dialog-two-col">
        <label>Rotazione iniziale<select value={rotation} onChange={(event) => setRotation(event.target.value as RotationId)}>
          {ROTATIONS.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        <fieldset className="server-choice"><legend>Primo servizio</legend>
          <label><input type="radio" name="set-server" checked={server === 'home'} onChange={() => setServer('home')} />{state.matchInfo.homeTeam}</label>
          <label><input type="radio" name="set-server" checked={server === 'away'} onChange={() => setServer('away')} />{state.matchInfo.awayTeam}</label>
        </fieldset>
      </div>
      {availableLiberos.length > 0 && <fieldset className="libero-select"><legend>Libero/i in rosa (max 2)</legend>
        {availableLiberos.map((player) => <label key={player.id}><input type="checkbox" checked={liberos.includes(player.id)} onChange={() => toggleLibero(player.id)} />#{player.number} {player.name}</label>)}
      </fieldset>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="button button-outline" onClick={onClose}>Annulla</button>
        <button type="button" className="button button-primary" onClick={() => {
          if (starters.length !== 6) { setError('Seleziona esattamente sei titolari.'); return }
          onSave(starters, liberos, rotation, server)
        }}>Applica formazione</button></div>
    </div>
  </DialogFrame>
}

function SubstitutionDialog({ players, court, substitutions, onClose, onSave }: {
  players: Player[]
  court: string[]
  substitutions: Substitution[]
  onClose: () => void
  onSave: (outId: string, inId: string) => void
}) {
  const [outId, setOutId] = useState(court[0] ?? '')
  const [inId, setInId] = useState('')
  const [error, setError] = useState('')
  const outgoing = players.find(({ id }) => id === outId)
  const incoming = players.find(({ id }) => id === inId)
  const regularCount = substitutions.filter(({ isLiberoSwap }) => !isLiberoSwap).length
  const isLiberoSwap = outgoing?.role === 'L' || incoming?.role === 'L'
  const bench = players.filter(({ id }) => !court.includes(id))
  return <DialogFrame title="Sostituzione" onClose={onClose}>
    <div className="dialog-content">
      <p className="dialog-copy">Seleziona chi esce e chi entra. I cambi libero non rientrano nel limite dei sei.</p>
      <div className="sub-progress"><span>Cambi regolari</span><strong>{regularCount}/6</strong></div>
      {regularCount >= 6 && <p className="form-error" role="status">Limite di sei cambi raggiunto. Puoi comunque registrare un altro cambio.</p>}
      <label className="dialog-field">Esce<select value={outId} onChange={(event) => setOutId(event.target.value)}>
        {players.filter(({ id }) => court.includes(id)).map((player) => <option value={player.id} key={player.id}>#{player.number} {player.name} · {player.role}</option>)}
      </select></label>
      <label className="dialog-field">Entra<select value={inId} onChange={(event) => setInId(event.target.value)}>
        <option value="">Seleziona dalla panchina</option>
        {bench.map((player) => <option value={player.id} key={player.id}>#{player.number} {player.name} · {player.role}</option>)}
      </select></label>
      {isLiberoSwap && <p className="libero-note">Scambio libero: non conteggiato nel limite dei cambi.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="button button-outline" onClick={onClose}>Annulla</button>
        <button type="button" className="button button-primary" disabled={!inId} onClick={() => {
          if (!outId || !inId || !bench.some(({ id }) => id === inId)) { setError('Seleziona una giocatrice in campo e una in panchina.'); return }
          onSave(outId, inId)
        }}>Conferma cambio</button></div>
    </div>
  </DialogFrame>
}

function MatchDialog({ match, onClose, onSave }: {
  match: MatchInfo
  onClose: () => void
  onSave: (home: string, away: string, competition: string) => void
}) {
  const [home, setHome] = useState(match.homeTeam)
  const [away, setAway] = useState(match.awayTeam)
  const [competition, setCompetition] = useState(match.competition)
  return <DialogFrame title="Dati partita" onClose={onClose}>
    <form className="dialog-content" onSubmit={(event) => { event.preventDefault(); onSave(home, away, competition) }}>
      <label className="dialog-field">Squadra casa<input value={home} onChange={(event) => setHome(event.target.value)} /></label>
      <label className="dialog-field">Squadra ospite<input value={away} onChange={(event) => setAway(event.target.value)} /></label>
      <label className="dialog-field">Competizione<input value={competition} onChange={(event) => setCompetition(event.target.value)} /></label>
      <div className="dialog-actions"><button type="button" className="button button-outline" onClick={onClose}>Annulla</button><button type="submit" className="button button-primary">Salva dati</button></div>
    </form>
  </DialogFrame>
}

export default App
