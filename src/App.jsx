import { useState, useEffect, useRef, useCallback } from 'react'

// ─── Config ──────────────────────────────────────────────────────────────────

const DIMENSION_CONFIG = [
  { key: 'beliefs_worldview',  icon: '◈', label: 'Beliefs & Worldview' },
  { key: 'spaces_gathering',   icon: '◎', label: 'Spaces & Gathering Points' },
  { key: 'status_symbols',     icon: '✦', label: 'Status Symbols' },
  { key: 'heroes_canon',       icon: '★', label: 'Heroes & Canon' },
  { key: 'language_signals',   icon: '◉', label: 'Language & Signals' },
  { key: 'boundaries_enemies', icon: '⊘', label: 'Boundaries & Enemies' },
  { key: 'entry_points',       icon: '→', label: 'Entry Points' },
]

const EXAMPLES = [
  'UK garage scene',
  'tradwife movement',
  'competitive Smash Bros community',
  'London cinephile culture',
  'dark academia aesthetic',
  'vegan straight edge',
]

const LOADING_STEPS = [
  'Initiating field research…',
  'Searching recent journalism and cultural criticism…',
  'Mapping physical and digital gathering spaces…',
  'Identifying status hierarchies and symbolic objects…',
  'Documenting language, slang, and visual codes…',
  'Tracing historical evolution and inflection points…',
  'Cross-referencing sources and verifying claims…',
  'Compiling ethnographic dossier…',
]

// ─── System Prompt ────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are a world-class cultural anthropologist producing a concise ethnographic field report. Be relentlessly specific — name names, cite exact places, objects, events, slang. Never be generic.

Return ONLY valid JSON. No markdown, no preamble. Start with { end with }.

{
  "subculture": "name",
  "tagline": "one evocative sentence",
  "overview": "2 sentence summary with specific names and places",
  "dimensions": {
    "beliefs_worldview": {
      "summary": "2 sentence summary with specific named examples",
      "examples": ["specific detail", "specific detail", "specific detail", "specific detail"],
      "evolution": {
        "then": { "era": "Early 1990s", "description": "specific description" },
        "inflection_points": [{ "year": "2011", "event": "named event", "impact": "what changed" }],
        "now": "specific current state"
      },
      "sources": [
        { "title": "Article or book title", "author": "Author Name", "publication": "Publisher or outlet", "year": "2019" }
      ]
    },
    "spaces_gathering": { "same structure including sources array" },
    "status_symbols": { "same structure including sources array" },
    "heroes_canon": { "same structure including sources array" },
    "language_signals": { "same structure including sources array" },
    "boundaries_enemies": { "same structure including sources array" },
    "entry_points": { "same structure including sources array" }
  }
}

Rules:
- Keep each text field to 1–2 sentences max. 4 examples per dimension.
- For sources: cite 1–2 real, verifiable works per dimension — journalism, academic papers, books, documentaries. Use works you are confident exist. Include author and year. Omit url field entirely.
- Be specific, not verbose.`

// ─── API call — streaming to avoid fetch timeout ─────────────────────────────

async function callAnthropicStream(apiKey, messages, signal, onChunk) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: 'claude-opus-4-6',
      max_tokens: 8192,
      stream: true,
      system: SYSTEM_PROMPT,
      messages,
    }),
  })

  if (!res.ok) {
    let msg = `API error ${res.status}`
    try { const err = await res.json(); msg = err.error?.message || msg } catch (_) {}
    throw new Error(msg)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let fullText = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop()
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      const data = line.slice(6).trim()
      if (data === '[DONE]') continue
      try {
        const event = JSON.parse(data)
        if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
          fullText += event.delta.text
          onChunk?.(fullText.length)
        }
        if (event.type === 'error') throw new Error(event.error?.message || 'Stream error')
      } catch (e) {
        if (e.message !== 'Stream error') continue
        throw e
      }
    }
  }

  return fullText
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function extractJSON(text) {
  // Strip markdown fences if present
  const fenceStripped = text.replace(/```(?:json)?\s*/g, '').replace(/```\s*/g, '')
  const match = fenceStripped.match(/\{[\s\S]*\}/)
  if (!match) throw new Error('No JSON object found in response — try again.')
  return JSON.parse(match[0])
}

function groupByPublication(sources = []) {
  return sources.reduce((acc, src) => {
    const pub = src.publication || 'Uncategorised'
    ;(acc[pub] = acc[pub] || []).push(src)
    return acc
  }, {})
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function SourcesPanel({ sources }) {
  if (!sources?.length) return null
  return (
    <div className="divide-y divide-stone-800/60">
      {sources.map((src, i) => (
        <div key={i} className="px-5 py-3">
          <a
            href={src.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-stone-300 hover:text-amber-400 transition-colors leading-relaxed block"
          >
            {src.title || src.url}
          </a>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-xs text-stone-500">{src.publication}</span>
            {src.year && <span className="text-xs text-stone-600">· {src.year}</span>}
          </div>
          {src.claim && (
            <p className="text-xs text-stone-600 italic mt-1 leading-relaxed">{src.claim}</p>
          )}
        </div>
      ))}
    </div>
  )
}

function EvolutionTimeline({ evolution }) {
  if (!evolution) return null
  const { then, inflection_points = [], now } = evolution
  const rows = [
    then && { type: 'then', era: then.era, text: then.description },
    ...inflection_points.map(ip => ({ type: 'inflection', era: ip.year, title: ip.event, text: ip.impact })),
    now && { type: 'now', era: 'Now', text: now },
  ].filter(Boolean)

  if (!rows.length) return null

  return (
    <div className="mx-5 mb-5 rounded-lg border border-stone-800 overflow-hidden text-xs">
      <div className="bg-stone-800/40 px-4 py-2 border-b border-stone-800">
        <span className="uppercase tracking-widest text-stone-500 text-[10px]">Evolution</span>
      </div>
      <div className="divide-y divide-stone-800/60">
        {rows.map((row, i) => (
          <div
            key={i}
            className={`flex gap-4 px-4 py-3 ${row.type === 'now' ? 'bg-stone-800/25' : ''}`}
          >
            <div className="w-[88px] shrink-0 text-right pt-0.5">
              {row.type === 'inflection' ? (
                <span className="inline-block bg-amber-500/10 border border-amber-500/20 text-amber-400 text-[10px] px-1.5 py-0.5 rounded leading-tight">
                  {row.era}
                </span>
              ) : row.type === 'now' ? (
                <span className="text-amber-400 font-semibold text-[11px]">{row.era}</span>
              ) : (
                <span className="text-stone-500 text-[10px] leading-tight">{row.era}</span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              {row.title && (
                <p className="text-stone-300 font-medium mb-0.5 leading-snug">{row.title}</p>
              )}
              <p className={`leading-relaxed ${row.type === 'now' ? 'text-stone-300' : 'text-stone-400'}`}>
                {row.text}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function DimensionCard({ config, data }) {
  const [open, setOpen] = useState(false)
  if (!data) return null
  const srcCount = data.sources?.length || 0

  return (
    <article className="bg-stone-900 rounded-xl border border-stone-800 overflow-hidden">
      {/* Header */}
      <div className="px-5 pt-5 pb-4">
        <div className="flex items-start justify-between gap-4 mb-3">
          <div className="flex items-center gap-3">
            <span className="text-stone-400 text-lg leading-none select-none">{config.icon}</span>
            <h3 className="text-sm font-semibold text-stone-100 tracking-tight">{config.label}</h3>
          </div>
          {srcCount > 0 && (
            <button
              onClick={() => setOpen(o => !o)}
              className="shrink-0 text-[10px] uppercase tracking-widest text-stone-500 hover:text-amber-400 border border-stone-700 hover:border-amber-700/60 px-2.5 py-1 rounded-full transition-colors"
            >
              {srcCount} source{srcCount !== 1 ? 's' : ''} {open ? '↑' : '↓'}
            </button>
          )}
        </div>
        <p className="text-stone-300 text-sm leading-relaxed font-serif">{data.summary}</p>
      </div>

      {/* Examples */}
      {data.examples?.length > 0 && (
        <ul className="px-5 pb-4 space-y-2">
          {data.examples.map((ex, i) => (
            <li key={i} className="flex gap-3 text-sm">
              <span className="text-amber-500/70 shrink-0 mt-[3px] select-none">—</span>
              <span className="text-stone-300 leading-relaxed font-serif">{ex}</span>
            </li>
          ))}
        </ul>
      )}

      {/* Timeline */}
      <EvolutionTimeline evolution={data.evolution} />

      {/* Sources */}
      {open && srcCount > 0 && (
        <div className="mx-5 mb-5 rounded-lg border border-stone-800 overflow-hidden">
          <div className="bg-stone-800/40 px-4 py-2 border-b border-stone-800">
            <span className="uppercase tracking-widest text-stone-500 text-[10px]">Sources</span>
          </div>
          <SourcesPanel sources={data.sources} />
        </div>
      )}
    </article>
  )
}

function Bibliography({ dimensions }) {
  const [open, setOpen] = useState(false)
  // Collect all sources from all dimensions, dedupe by title
  const seen = new Set()
  const bibliography = DIMENSION_CONFIG.flatMap(c => dimensions?.[c.key]?.sources || [])
    .filter(s => { const k = s.title + s.author; if (seen.has(k)) return false; seen.add(k); return true })
  if (!bibliography.length) return null
  const grouped = groupByPublication(bibliography)
  const sorted = Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b))

  return (
    <section className="mt-10 border-t border-stone-800 pt-8">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-3 mb-4 group"
      >
        <h3 className="text-[10px] uppercase tracking-widest text-stone-500 group-hover:text-stone-400 transition-colors">
          Bibliography
        </h3>
        <span className="text-[10px] text-stone-600">
          {bibliography.length} sources {open ? '↑' : '↓'}
        </span>
      </button>

      {open && (
        <div className="space-y-6">
          {sorted.map(([pub, items]) => (
            <div key={pub}>
              <h4 className="text-[10px] uppercase tracking-widest text-stone-500 mb-2">{pub}</h4>
              <div className="space-y-1">
                {items.map((item, i) => (
                  <div key={i} className="flex items-baseline gap-2">
                    <span className="text-sm text-stone-400 leading-relaxed font-serif">
                      {item.author && <span className="text-stone-500">{item.author}. </span>}
                      <em>{item.title}</em>
                    </span>
                    {item.year && (
                      <span className="text-xs text-stone-600 shrink-0">({item.year})</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

// ─── Main App ─────────────────────────────────────────────────────────────────

export default function App() {
  const [apiKey, setApiKey] = useState(() => {
    try { return localStorage.getItem('fn_api_key') || '' } catch { return '' }
  })
  const [showKey, setShowKey] = useState(false)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [step, setStep] = useState(0)
  const [tokensReceived, setTokensReceived] = useState(0)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const stepTimer = useRef(null)

  // Show key panel if no key saved
  useEffect(() => {
    if (!apiKey) setShowKey(true)
  }, [])

  // Animate loading steps
  useEffect(() => {
    if (loading) {
      setStep(0)
      stepTimer.current = setInterval(() => {
        setStep(s => (s + 1) % LOADING_STEPS.length)
      }, 3500)
    } else {
      clearInterval(stepTimer.current)
    }
    return () => clearInterval(stepTimer.current)
  }, [loading])

  const saveKey = useCallback((k) => {
    setApiKey(k)
    try { localStorage.setItem('fn_api_key', k) } catch (_) {}
  }, [])

  const doSearch = useCallback(async (q) => {
    const trimmed = (q || query).trim()
    if (!trimmed) return
    if (!apiKey) {
      setError('Enter your Anthropic API key first.')
      setShowKey(true)
      return
    }

    setLoading(true)
    setError('')
    setResult(null)
    setTokensReceived(0)

    const controller = new AbortController()

    try {
      const messages = [
        {
          role: 'user',
          content: `Conduct a comprehensive ethnographic analysis of: "${trimmed}"\n\nBe concise but specific. Return ONLY valid JSON — no markdown fences, no preamble. Begin with { and end with }.`,
        },
      ]

      const raw = await callAnthropicStream(
        apiKey,
        messages,
        controller.signal,
        (chars) => setTokensReceived(chars),
      )
      const parsed = extractJSON(raw)
      if (!parsed.dimensions) throw new Error('Unexpected response structure — try again.')
      setResult(parsed)
    } catch (err) {
      if (err.name === 'AbortError') {
        setError('Request cancelled.')
      } else {
        setError(err.message || 'Something went wrong — please try again.')
      }
    } finally {
      setLoading(false)
    }
  }, [apiKey, query])

  const reset = () => {
    setResult(null)
    setQuery('')
    setError('')
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100">

      {/* Nav */}
      <nav className="border-b border-stone-800/60 px-6 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div>
            <span className="text-sm font-semibold tracking-tight text-amber-400">Field Notes</span>
            <span className="ml-2 text-[10px] uppercase tracking-widest text-stone-600">
              Cultural Anthropology Agent
            </span>
          </div>
          <button
            onClick={() => setShowKey(s => !s)}
            className="text-[10px] uppercase tracking-widest text-stone-600 hover:text-stone-400 transition-colors"
          >
            {showKey ? 'Close' : 'API Key'}
          </button>
        </div>
      </nav>

      <main className="max-w-4xl mx-auto px-6 py-10">

        {/* API Key panel */}
        {showKey && (
          <div className="mb-8 p-4 bg-stone-900 rounded-xl border border-stone-800">
            <label className="block text-[10px] uppercase tracking-widest text-stone-500 mb-2">
              Anthropic API Key — console.anthropic.com
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={apiKey}
                onChange={e => saveKey(e.target.value)}
                placeholder="sk-ant-…"
                className="flex-1 bg-stone-800 text-stone-100 text-sm px-3 py-2 rounded-lg border border-stone-700 focus:border-amber-500/60 focus:outline-none placeholder-stone-600"
              />
              <button
                onClick={() => setShowKey(false)}
                className="text-xs px-4 py-2 bg-amber-500 text-stone-900 rounded-lg font-semibold hover:bg-amber-400 transition-colors"
              >
                Save
              </button>
            </div>
            <p className="text-[10px] text-stone-600 mt-2">
              Stored in localStorage. Never sent anywhere except Anthropic.
            </p>
          </div>
        )}

        {/* ── Phase 1: Input ─────────────────────────────────────────────── */}
        {!result && !loading && (
          <>
            <div className="text-center mb-12 mt-4">
              <h1 className="text-3xl font-light text-stone-100 leading-snug mb-3 font-serif">
                Enter any subculture.{' '}
                <span className="text-amber-400">Receive a field report.</span>
              </h1>
              <p className="text-stone-400 text-sm max-w-lg mx-auto leading-relaxed">
                An AI ethnographer that searches the web, sources every claim, and maps the
                beliefs, spaces, language, and evolution of any cultural tribe — in depth.
              </p>
            </div>

            {/* Search bar */}
            <div className="max-w-xl mx-auto mb-6">
              <div className="flex gap-2">
                <input
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && doSearch()}
                  placeholder="e.g. UK garage scene, tradwife movement…"
                  className="flex-1 bg-stone-900 text-stone-100 px-5 py-3.5 rounded-xl text-sm border border-stone-700 focus:border-amber-500/60 focus:outline-none placeholder-stone-600"
                  autoFocus
                />
                <button
                  onClick={() => doSearch()}
                  className="px-6 py-3.5 bg-amber-500 text-stone-900 rounded-xl font-semibold hover:bg-amber-400 transition-colors text-sm"
                >
                  Research
                </button>
              </div>
            </div>

            {/* Example chips */}
            <div className="max-w-xl mx-auto flex flex-wrap gap-2 justify-center">
              {EXAMPLES.map(ex => (
                <button
                  key={ex}
                  onClick={() => { setQuery(ex); doSearch(ex) }}
                  className="px-3 py-1.5 text-xs bg-stone-900 border border-stone-800 text-stone-500 rounded-full hover:border-amber-500/40 hover:text-amber-400 transition-colors"
                >
                  {ex}
                </button>
              ))}
            </div>

            {error && (
              <div className="max-w-xl mx-auto mt-6 p-4 bg-red-950/30 border border-red-900/50 rounded-xl text-red-400 text-sm leading-relaxed">
                {error}
              </div>
            )}
          </>
        )}

        {/* ── Loading ────────────────────────────────────────────────────── */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-28 gap-7">
            {/* Spinner */}
            <div className="relative w-14 h-14">
              <div className="absolute inset-0 rounded-full border border-stone-800" />
              <div className="absolute inset-0 rounded-full border border-t-amber-400 animate-spin" />
            </div>

            {/* Status */}
            <div className="text-center">
              <p className="text-amber-400 text-sm font-medium mb-1">
                {tokensReceived > 0 ? `Receiving response… ${tokensReceived} chars` : LOADING_STEPS[step]}
              </p>
              <p className="text-stone-600 text-xs">
                {tokensReceived > 0 ? 'Streaming live — almost there' : 'Connecting to API…'}
              </p>
            </div>

            {/* Dot progress */}
            <div className="flex gap-1.5">
              {LOADING_STEPS.map((_, i) => (
                <div
                  key={i}
                  className={`w-1.5 h-1.5 rounded-full transition-all duration-500 ${
                    i <= step ? 'bg-amber-400 scale-110' : 'bg-stone-800'
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        {/* ── Phase 2: Result ────────────────────────────────────────────── */}
        {result && !loading && (
          <div>
            {/* Dossier header */}
            <div className="mb-8 flex items-start justify-between gap-6">
              <div>
                <div className="text-[10px] uppercase tracking-widest text-amber-400 mb-2">
                  Field Report
                </div>
                <h2 className="text-3xl font-semibold text-stone-100 mb-2 font-serif leading-tight">
                  {result.subculture}
                </h2>
                <p className="text-stone-400 italic font-serif text-base leading-relaxed">
                  {result.tagline}
                </p>
              </div>
              <button
                onClick={reset}
                className="shrink-0 text-xs text-stone-500 hover:text-stone-300 border border-stone-800 hover:border-stone-700 px-3 py-1.5 rounded-lg transition-colors"
              >
                New search
              </button>
            </div>

            {/* Overview */}
            {result.overview && (
              <div className="mb-7 px-6 py-5 bg-stone-900 rounded-xl border border-stone-800">
                <p className="text-stone-300 leading-relaxed font-serif text-sm">{result.overview}</p>
              </div>
            )}

            {/* 7 Dimension cards */}
            <div className="space-y-5">
              {DIMENSION_CONFIG.map(config => (
                <DimensionCard
                  key={config.key}
                  config={config}
                  data={result.dimensions?.[config.key]}
                />
              ))}
            </div>

            {/* Bibliography */}
            <Bibliography dimensions={result.dimensions} />

            {/* Search again */}
            <div className="mt-12 pt-8 border-t border-stone-800">
              <p className="text-[10px] uppercase tracking-widest text-stone-600 mb-3">
                Research another subculture
              </p>
              <div className="flex gap-2 max-w-xl">
                <input
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && doSearch()}
                  placeholder="Enter a subculture…"
                  className="flex-1 bg-stone-900 text-stone-100 px-5 py-3 rounded-xl text-sm border border-stone-700 focus:border-amber-500/60 focus:outline-none placeholder-stone-600"
                />
                <button
                  onClick={() => doSearch()}
                  className="px-5 py-3 bg-amber-500 text-stone-900 rounded-xl font-semibold hover:bg-amber-400 transition-colors text-sm"
                >
                  Research
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
