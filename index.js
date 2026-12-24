/**
 * dsh-cordiswarm — Host half.
 *
 * Mounts one same-origin JSON API for the CordiSwarm workbench panel:
 *
 *   GET  /api/cordiswarm/state
 *   POST /api/cordiswarm/tasks            { title, role, priority, sessionId?, notes? }
 *   POST /api/cordiswarm/tasks/update     { id, action, patch? }
 *   POST /api/cordiswarm/tasks/schedule   {} (manual promote)
 *   POST /api/cordiswarm/results          { name, value, unit, baseline?, dataset?, split?, note? }
 *   POST /api/cordiswarm/results/update   { id, action: 'verify' | 'draft' | 'delete' }
 *   POST /api/cordiswarm/settings         { maxConcurrent?, autoSchedule?, effects? }
 *   POST /api/cordiswarm/role             { sessionId, role }  (role=null clears)
 *   POST /api/cordiswarm/activity/clear   {}
 *
 * Everything is persisted to `$DSH_HOME/cordiswarm/store.json` (DSH_HOME defaults
 * to `~/.dsh`). No third-party dependency, no model calls, no network egress.
 *
 * The scheduling rules follow CordiSwarm 2.0's runtime contract: at most
 * `settings.maxConcurrent` (default 2) approved runs advance at once, the rest
 * wait in arrival order (priority first, then creation time). A temporary
 * failure or a manual stop never bypasses the queue.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

export const name = 'cordiswarm'

const VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version
  } catch {
    return '1.0.0'
  }
})()

const ROLE_KEYS = new Set(['lead', 'explorer', 'worker', 'validator'])
const PRIORITY_RANK = { high: 0, normal: 1, low: 2 }
const TASK_STATUS = new Set(['queued', 'running', 'blocked', 'done', 'cancelled'])
const MAX_ACTIVITY = 80
const MAX_BODY = 512 * 1024

class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function dshHome() {
  return process.env.DSH_HOME && process.env.DSH_HOME.trim() !== ''
    ? process.env.DSH_HOME
    : path.join(os.homedir(), '.dsh')
}

function storeFile() {
  return path.join(dshHome(), 'cordiswarm', 'store.json')
}

function freshState() {
  return {
    version: 1,
    settings: { maxConcurrent: 2, autoSchedule: true, effects: true, roleMap: {} },
    tasks: [],
    results: [],
    activity: [],
  }
}

function normalizeState(raw) {
  const base = freshState()
  if (raw === null || typeof raw !== 'object') return base
  const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {}
  const max = Number(s.maxConcurrent)
  base.settings.maxConcurrent = Number.isFinite(max) ? Math.min(8, Math.max(1, Math.round(max))) : 2
  base.settings.autoSchedule = s.autoSchedule !== false
  base.settings.effects = s.effects !== false
  if (s.roleMap && typeof s.roleMap === 'object') {
    for (const [id, role] of Object.entries(s.roleMap)) {
      if (typeof id === 'string' && ROLE_KEYS.has(role)) base.settings.roleMap[id] = role
    }
  }
  if (Array.isArray(raw.tasks)) {
    base.tasks = raw.tasks.filter(t => t && typeof t === 'object' && typeof t.id === 'string').map(t => ({
      id: t.id,
      title: typeof t.title === 'string' ? t.title : '未命名任务',
      role: ROLE_KEYS.has(t.role) ? t.role : 'worker',
      priority: Object.hasOwn(PRIORITY_RANK, t.priority) ? t.priority : 'normal',
      status: TASK_STATUS.has(t.status) ? t.status : 'queued',
      sessionId: typeof t.sessionId === 'string' && t.sessionId !== '' ? t.sessionId : null,
      notes: typeof t.notes === 'string' ? t.notes : '',
      createdAt: Number(t.createdAt) || Date.now(),
      startedAt: Number(t.startedAt) || null,
      finishedAt: Number(t.finishedAt) || null,
    }))
  }
  if (Array.isArray(raw.results)) {
    base.results = raw.results.filter(r => r && typeof r === 'object' && typeof r.id === 'string').map(r => ({
      id: r.id,
      name: typeof r.name === 'string' ? r.name : 'metric',
      value: Number.isFinite(Number(r.value)) ? Number(r.value) : 0,
      unit: typeof r.unit === 'string' && r.unit !== '' ? r.unit : '1',
      baseline: r.baseline === null || r.baseline === undefined || r.baseline === '' || !Number.isFinite(Number(r.baseline)) ? null : Number(r.baseline),
      dataset: typeof r.dataset === 'string' && r.dataset !== '' ? r.dataset : 'default',
      split: typeof r.split === 'string' && r.split !== '' ? r.split : 'test',
      note: typeof r.note === 'string' ? r.note : '',
      status: r.status === 'verified' ? 'verified' : 'draft',
      createdAt: Number(r.createdAt) || Date.now(),
      verifiedAt: Number(r.verifiedAt) || null,
    }))
  }
  if (Array.isArray(raw.activity)) {
    base.activity = raw.activity.filter(a => a && typeof a === 'object').slice(0, MAX_ACTIVITY).map(a => ({
      id: typeof a.id === 'string' ? a.id : 'a_' + crypto.randomBytes(4).toString('hex'),
      at: Number(a.at) || Date.now(),
      kind: typeof a.kind === 'string' ? a.kind : 'note',
      text: typeof a.text === 'string' ? a.text : '',
    }))
  }
  return base
}

let cached = null

function loadState() {
  if (cached !== null) return cached
  try {
    const text = fs.readFileSync(storeFile(), 'utf8')
    cached = normalizeState(JSON.parse(text))
  } catch {
    cached = freshState()
  }
  return cached
}

function saveState(state) {
  const file = storeFile()
  const dir = path.dirname(file)
  try {
    fs.mkdirSync(dir, { recursive: true })
    const tmp = file + '.' + process.pid + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
    fs.renameSync(tmp, file)
  } catch {
    /* persistence is best effort: the in-memory state keeps serving the page */
  }
}

function newId(prefix) {
  return prefix + '_' + crypto.randomBytes(4).toString('hex')
}

function cleanText(value, max) {
  if (typeof value !== 'string') return ''
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max)
}

function cleanNumber(value, what) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  if (!Number.isFinite(n)) throw new ApiError(400, `${what} 必须是有限数字`)
  return n
}

function pushActivity(state, kind, text) {
  state.activity.unshift({ id: newId('a'), at: Date.now(), kind, text: cleanText(text, 200) })
  if (state.activity.length > MAX_ACTIVITY) state.activity.length = MAX_ACTIVITY
}

function runningTasks(state) {
  return state.tasks.filter(t => t.status === 'running')
}

function sortQueue(a, b) {
  const pa = PRIORITY_RANK[a.priority] ?? 1
  const pb = PRIORITY_RANK[b.priority] ?? 1
  return pa - pb || a.createdAt - b.createdAt
}

/** Advance queued work into free concurrency slots; returns the tasks that started. */
function promote(state) {
  const started = []
  if (!state.settings.autoSchedule) return started
  while (runningTasks(state).length < state.settings.maxConcurrent) {
    const next = state.tasks.filter(t => t.status === 'queued').sort(sortQueue)[0]
    if (!next) break
    next.status = 'running'
    next.startedAt = Date.now()
    next.finishedAt = null
    pushActivity(state, 'run', `开始执行：${next.title}`)
    started.push(next)
  }
  return started
}

function requireTask(state, id) {
  const task = state.tasks.find(t => t.id === id)
  if (!task) throw new ApiError(404, '任务不存在或已被删除')
  return task
}

function requireResult(state, id) {
  const result = state.results.find(r => r.id === id)
  if (!result) throw new ApiError(404, '成果记录不存在或已被删除')
  return result
}

function updateTask(state, body) {
  const task = requireTask(state, cleanText(body.id, 64))
  const action = cleanText(body.action, 24)
  const now = Date.now()
  const wasRunning = task.status === 'running'
  let notice = ''

  switch (action) {
    case 'start': {
      if (task.status !== 'queued') throw new ApiError(409, '只有排队中的任务可以开始；已阻塞的任务请先恢复')
      if (runningTasks(state).length >= state.settings.maxConcurrent) {
        throw new ApiError(409, `并发槽位已满（${runningTasks(state).length}/${state.settings.maxConcurrent}），任务保持排队`)
      }
      task.status = 'running'
      task.startedAt = now
      task.finishedAt = null
      pushActivity(state, 'run', `开始执行：${task.title}`)
      notice = '任务已开始执行'
      break
    }
    case 'complete': {
      if (task.status !== 'running') throw new ApiError(409, '只有运行中的任务可以完成')
      task.status = 'done'
      task.finishedAt = now
      pushActivity(state, 'done', `任务完成：${task.title}`)
      const started = promote(state)
      notice = started.length > 0 ? `任务完成，已自动推进：${started.map(t => t.title).join('、')}` : '任务已完成'
      break
    }
    case 'block': {
      if (task.status !== 'running' && task.status !== 'queued') throw new ApiError(409, '只有运行中或排队中的任务可以标记阻塞')
      task.status = 'blocked'
      if (wasRunning) task.finishedAt = null
      pushActivity(state, 'block', `任务阻塞：${task.title}`)
      if (wasRunning) promote(state)
      notice = '任务已标记阻塞，等待人工处理'
      break
    }
    case 'resume':
    case 'reopen': {
      if (task.status === 'running' || task.status === 'queued') throw new ApiError(409, '任务已在队列中')
      task.status = 'queued'
      task.finishedAt = null
      pushActivity(state, 'note', `任务回到队列：${task.title}`)
      const started = promote(state)
      notice = started.some(t => t.id === task.id) ? '任务已重新开始' : '任务已回到排队，等待并发槽位'
      break
    }
    case 'cancel': {
      if (task.status === 'done' || task.status === 'cancelled') throw new ApiError(409, '任务已经结束')
      task.status = 'cancelled'
      task.finishedAt = now
      pushActivity(state, 'cancel', `任务已取消：${task.title}`)
      if (wasRunning) promote(state)
      notice = '任务已取消'
      break
    }
    case 'delete': {
      state.tasks = state.tasks.filter(t => t.id !== task.id)
      pushActivity(state, 'note', `任务已删除：${task.title}`)
      if (wasRunning) promote(state)
      notice = '任务已删除'
      return { deleted: task.id }
    }
    case 'update': {
      const patch = body.patch && typeof body.patch === 'object' ? body.patch : {}
      if (typeof patch.title === 'string') {
        const title = cleanText(patch.title, 120)
        if (title === '') throw new ApiError(400, '任务标题不能为空')
        task.title = title
      }
      if (Object.hasOwn(PRIORITY_RANK, patch.priority)) task.priority = patch.priority
      if (ROLE_KEYS.has(patch.role)) task.role = patch.role
      if (patch.sessionId === null) task.sessionId = null
      else if (typeof patch.sessionId === 'string') task.sessionId = cleanText(patch.sessionId, 128) || null
      if (typeof patch.notes === 'string') task.notes = cleanText(patch.notes, 1000)
      notice = '任务已更新'
      break
    }
    default:
      throw new ApiError(400, '未知的任务操作')
  }

  saveState(state)
  return { task, notice }
}

function addTask(state, body) {
  const title = cleanText(body.title, 120)
  if (title === '') throw new ApiError(400, '请填写任务标题')
  const task = {
    id: newId('t'),
    title,
    role: ROLE_KEYS.has(body.role) ? body.role : 'worker',
    priority: Object.hasOwn(PRIORITY_RANK, body.priority) ? body.priority : 'normal',
    status: 'queued',
    sessionId: cleanText(body.sessionId, 128) || null,
    notes: cleanText(body.notes, 1000),
    createdAt: Date.now(),
    startedAt: null,
    finishedAt: null,
  }
  state.tasks.push(task)
  pushActivity(state, 'task', `新建任务：${title}`)
  const started = promote(state)
  saveState(state)
  const running = runningTasks(state).length
  const notice = started.some(t => t.id === task.id)
    ? '任务已加入并立即开始执行'
    : `已加入队列（运行 ${running}/${state.settings.maxConcurrent}）`
  return { task, notice }
}

function addResult(state, body) {
  const nameTxt = cleanText(body.name, 80)
  if (nameTxt === '') throw new ApiError(400, '请填写指标名称')
  const value = cleanNumber(body.value, '当前值')
  if (value === null) throw new ApiError(400, '请填写当前值')
  const baseline = cleanNumber(body.baseline, '基线')
  const result = {
    id: newId('r'),
    name: nameTxt,
    value,
    unit: cleanText(body.unit, 24) || '1',
    baseline,
    dataset: cleanText(body.dataset, 80) || 'default',
    split: cleanText(body.split, 40) || 'test',
    note: cleanText(body.note, 500),
    status: 'draft',
    createdAt: Date.now(),
    verifiedAt: null,
  }
  state.results.unshift(result)
  pushActivity(state, 'result', `记录成果：${result.name} = ${result.value}${result.unit === '1' ? '' : ' ' + result.unit}`)
  saveState(state)
  return { result, notice: '成果已记录为草稿' }
}

function updateResult(state, body) {
  const result = requireResult(state, cleanText(body.id, 64))
  const action = cleanText(body.action, 24)
  if (action === 'verify') {
    result.status = 'verified'
    result.verifiedAt = Date.now()
    pushActivity(state, 'verified', `成果已验证：${result.name}`)
  } else if (action === 'draft') {
    result.status = 'draft'
    result.verifiedAt = null
    pushActivity(state, 'note', `成果改为草稿：${result.name}`)
  } else if (action === 'delete') {
    state.results = state.results.filter(r => r.id !== result.id)
    pushActivity(state, 'note', `成果已删除：${result.name}`)
    saveState(state)
    return { deleted: result.id, notice: '成果已删除' }
  } else {
    throw new ApiError(400, '未知的成果操作')
  }
  saveState(state)
  return { result, notice: result.status === 'verified' ? '成果已验证' : '成果已改为草稿' }
}

function patchSettings(state, body) {
  const s = state.settings
  let notice = ''
  if (body.maxConcurrent !== undefined) {
    const n = Number(body.maxConcurrent)
    if (!Number.isFinite(n)) throw new ApiError(400, '并发上限必须是数字')
    const next = Math.min(8, Math.max(1, Math.round(n)))
    if (next !== s.maxConcurrent) {
      s.maxConcurrent = next
      notice = `并发槽位已调整为 ${next}`
    }
  }
  if (body.autoSchedule !== undefined) {
    s.autoSchedule = body.autoSchedule === true
    notice = s.autoSchedule ? '已开启自动推进' : '已关闭自动推进：新任务需手动开始'
  }
  if (body.effects !== undefined) s.effects = body.effects === true
  const started = promote(state)
  if (started.length > 0) notice = (notice ? notice + '，' : '') + `已自动推进：${started.map(t => t.title).join('、')}`
  saveState(state)
  return { notice }
}

function setRole(state, body) {
  const sessionId = cleanText(body.sessionId, 128)
  if (sessionId === '') throw new ApiError(400, '缺少会话 ID')
  const role = body.role
  if (role === null || role === undefined) {
    delete state.settings.roleMap[sessionId]
  } else if (ROLE_KEYS.has(role)) {
    state.settings.roleMap[sessionId] = role
  } else {
    throw new ApiError(400, '未知的角色')
  }
  saveState(state)
  return { roleMap: state.settings.roleMap, notice: role ? '角色已更新' : '已清除自定义角色' }
}

function statePayload() {
  return {
    ok: true,
    state: loadState(),
    meta: {
      version: VERSION,
      storePath: storeFile(),
      dshHome: dshHome(),
      now: Date.now(),
    },
  }
}

// ---------------------------------------------------------------------------
// Chat bridge — routes real conversation through the host SessionController so
// prompts run on the user's DeepSeek Harness account, models and workspace.
// ---------------------------------------------------------------------------

function sessionController(host) {
  const sc = host && host.sessionController ? host.sessionController() : null
  if (!sc) throw new ApiError(503, 'DeepSeek Harness 会话服务尚未就绪，请稍后重试')
  return sc
}

function textOfContent(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const out = []
  for (const part of content) {
    if (!part) continue
    if (typeof part === 'string') out.push(part)
    else if (part.type === 'text' && typeof part.text === 'string') out.push(part.text)
  }
  return out.join('\n')
}

function clip(str, n) {
  const s = String(str ?? '').replace(/\s+/g, ' ').trim()
  return s.length > n ? s.slice(0, n - 1) + '…' : s
}

function shortOneLine(str, n) {
  return clip(str, n)
}

const CONTEXT_LABELS = {
  'runtime-context': '运行时上下文',
  'time-context': '时间上下文',
  'skill-context': '技能上下文',
  'workspace-context': '工作区上下文',
  'project-context': '项目上下文',
  'system-reminder': '系统提示',
  'agent-preset': 'Agent 预设',
  'memory': '记忆',
}

function parseTranscript(records) {
  const events = []
  for (const r of records || []) {
    const e = r && r.event ? r.event : r
    if (e && typeof e.seq === 'number' && e.type) events.push(e)
  }
  events.sort((a, b) => a.seq - b.seq)

  let title = ''
  let model = ''
  let provider = ''
  let steps = 0
  let turns = 0
  let tools = 0
  let tokensIn = 0
  let tokensOut = 0
  let currentTurn = 0
  const toolResults = new Map()
  for (const e of events) {
    const d = e.data || {}
    if (e.type === 'tool/result') {
      const cid = d.callId || (d.message && d.message.toolCallId)
      if (!cid) continue
      const content = d.message && d.message.content
      const txt = textOfContent(content)
      const isError = !!(d.error || d.isError || (d.message && d.message.isError) || (Array.isArray(content) && content.some(p => p && (p.type === 'tool-error' || p.isError))))
      toolResults.set(String(cid), { text: txt, error: isError })
    }
  }

  const items = []
  const trajectory = []
  const reasoningList = []
  const injections = []
  const statuses = []

  for (const e of events) {
    const d = e.data || {}
    if (e.type === 'session/title') {
      if (typeof d.title === 'string' && d.title.trim()) title = d.title.trim()
    } else if (e.type === 'request/context') {
      if (d.provider) provider = String(d.provider)
      if (d.model) model = String(d.model)
    } else if (e.type === 'turn/start') {
      turns += 1
      currentTurn = Number(d.turn) || turns
    } else if (e.type === 'step/start') {
      steps += 1
    } else if (e.type === 'user/message') {
      const src = d.source || {}
      const text = textOfContent(d.content).trim()
      if (src.kind === 'user') {
        if (!text) continue
        items.push({ kind: 'user', id: String(d.id || 'u' + e.seq), seq: e.seq, time: e.time || null, text })
        trajectory.push({ seq: e.seq, kind: 'user', turn: currentTurn, title: '用户消息', summary: clip(text, 90), time: e.time || null })
      } else if (text) {
        const kind = String(src.kind || 'context')
        if (kind === 'time-context') continue
        injections.push({
          id: 'ctx' + e.seq,
          seq: e.seq,
          kind: CONTEXT_LABELS[kind] || kind,
          name: String(src.name || src.kind || '上下文'),
          form: String(src.form || ''),
          summary: clip(text, 140),
          text: text.length > 4000 ? text.slice(0, 4000) + '\n…' : text,
          time: e.time || null,
        })
      }
    } else if (e.type === 'assistant/message') {
      const m = d.message || {}
      const parts = Array.isArray(m.content) ? m.content : []
      let text = ''
      let reasoning = ''
      const calls = []
      for (const p of parts) {
        if (!p) continue
        if (p.type === 'text' && typeof p.text === 'string') text += p.text
        else if (p.type === 'reasoning' && typeof p.text === 'string') reasoning += p.text
        else if (p.type === 'tool-call') {
          let args = ''
          if (typeof p.arguments === 'string') args = p.arguments
          else if (p.arguments !== undefined) { try { args = JSON.stringify(p.arguments) } catch { args = '' } }
          calls.push({ id: String(p.id || p.callId || ''), name: String(p.name || 'tool'), arguments: args })
        }
      }
      text = text.trim()
      reasoning = reasoning.trim()
      if (d.usage) {
        const ui = Number(d.usage.inputTokens ?? d.usage.promptTokens ?? 0)
        const uo = Number(d.usage.outputTokens ?? d.usage.completionTokens ?? 0)
        if (Number.isFinite(ui)) tokensIn += ui
        if (Number.isFinite(uo)) tokensOut += uo
      }
      const turn = Number(d.turn) || currentTurn
      const step = Number(d.step) || 0
      const enriched = calls.map(c => {
        const r = toolResults.get(c.id)
        return { id: c.id, name: c.name, arguments: c.arguments, state: r ? (r.error ? 'error' : 'done') : 'done', result: r ? clip(r.text, 6000) : '' }
      })
      if (reasoning) {
        reasoningList.push({ id: 'r' + e.seq, seq: e.seq, time: e.time || null, summary: clip(reasoning, 150), body: reasoning })
        trajectory.push({ seq: e.seq, kind: 'reasoning', turn, title: '思考', summary: clip(reasoning, 90), time: e.time || null })
      }
      for (const c of enriched) {
        tools += 1
        trajectory.push({
          seq: e.seq,
          kind: 'tool',
          turn,
          title: c.name,
          summary: clip(c.arguments, 100),
          state: c.state,
          time: e.time || null,
          detail: (c.name + (c.arguments ? '\n' + c.arguments : '') + (c.result ? '\n\n--- 结果 ---\n' + c.result : '')),
        })
      }
      if (text || enriched.length) {
        items.push({
          kind: 'assistant',
          id: String(m.id || 'a' + e.seq),
          seq: e.seq,
          time: e.time || null,
          text,
          reasoning,
          calls: enriched,
          model: String((m.source && m.source.model) || model || ''),
          provider: String((m.source && m.source.provider) || provider || ''),
          turn,
          step,
        })
        if (text) {
          trajectory.push({ seq: e.seq, kind: 'assistant', turn, title: '助手回复', summary: clip(text, 90), time: e.time || null })
        }
      }
    } else if (e.type === 'turn/end') {
      const reason = d.reason || {}
      if (reason.kind && reason.kind !== 'completed' && reason.kind !== 'stop') {
        const message = (reason.error && reason.error.message) || reason.message || reason.kind
        const label = clip(message, 260)
        statuses.push({ id: 'st' + e.seq, seq: e.seq, category: String(reason.kind), text: label, time: e.time || null })
        items.push({ kind: 'status', id: 'st' + e.seq, seq: e.seq, time: e.time || null, state: 'error', text: '本轮提前结束：' + label })
      }
    } else if (e.type === 'approval/asked') {
      statuses.push({ id: 'ap' + e.seq, seq: e.seq, category: 'approval', text: clip(d.method || d.tool || d.summary || JSON.stringify(d), 200), time: e.time || null })
    }
  }

  items.sort((a, b) => a.seq - b.seq)
  trajectory.sort((a, b) => a.seq - b.seq)
  return {
    title,
    model: model || null,
    provider: provider || null,
    items,
    trajectory,
    reasoning: reasoningList,
    injections,
    statuses,
    stats: { turns, steps, tools, tokensIn, tokensOut },
  }
}

function sessionMetaFromListItem(it) {
  const proj = (it && it.projections && it.projections.values) || {}
  const title = proj.title || ''
  const used = (proj.modelSelection && (proj.modelSelection.lastUsed || proj.modelSelection.next)) || null
  const usage = proj.tokenUsage || null
  const rawCwd = proj.workingDirectory || it.cwd || ''
  return {
    id: String(it.sessionId || it.id || ''),
    title: title || '未命名会话',
    updatedAt: it.updatedAt || null,
    running: !!it.running,
    blank: !!it.blank,
    cwd: rawCwd ? String(rawCwd) : '',
    workspace: rawCwd ? path.basename(String(rawCwd)) || String(rawCwd) : '未归属工作区',
    parentId: it.parentSessionId ? String(it.parentSessionId) : null,
    origin: it.origin || 'user',
    model: used ? { provider: String(used.provider || ''), model: String(used.model || '') } : null,
    tokens: usage || null,
    preset: proj.agentPreset ? String(proj.agentPreset) : '',
  }
}

async function chatList(host) {
  const sc = sessionController(host)
  const res = await sc.list({}, new AbortController().signal)
  const raw = Array.isArray(res && res.items) ? res.items : []
  const sessions = raw
    .filter(it => it && !it.blank && it.origin !== 'subagent')
    .map(sessionMetaFromListItem)
    .filter(it => it.id)
  sessions.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
  return { ok: true, sessions }
}

async function chatSession(host, sessionId) {
  const sc = sessionController(host)
  const sid = cleanText(sessionId, 128)
  if (!sid) throw new ApiError(400, '缺少会话 ID')
  const ac = new AbortController()
  const [state, page, projections] = await Promise.all([
    sc.state({ sessionId: sid }, ac.signal).catch(() => null),
    sc.events({ address: { kind: 'session', sessionId: sid }, maxMessages: 140 }, ac.signal),
    (typeof sc.projections === 'function'
      ? sc.projections({ sessionId: sid }, ac.signal).catch(() => null)
      : Promise.resolve(null)),
  ])
  const parsed = parseTranscript((page && page.records) || [])
  const projected = projections && projections.values && projections.values.modelSelection
  const selection = projected && (projected.next || projected.lastUsed) || null
  return {
    ok: true,
    session: {
      id: sid,
      title: parsed.title,
      running: !!(state && state.running),
      active: !!(state && state.active),
      state: state || null,
      hasMore: !!(page && page.hasMore),
      cursor: (page && page.cursor) || (state && state.cursor) || 0,
      model: (selection && selection.model) || parsed.model,
      provider: (selection && selection.provider) || parsed.provider,
      reasoningEffort: (selection && selection.reasoningEffort) || '',
      items: parsed.items,
      trajectory: parsed.trajectory,
      reasoning: parsed.reasoning,
      injections: parsed.injections,
      statuses: parsed.statuses,
      stats: parsed.stats,
    },
  }
}

async function chatDigest(host, sessionId) {
  const sc = sessionController(host)
  const sid = cleanText(sessionId, 128)
  if (!sid) throw new ApiError(400, '缺少会话 ID')
  const ac = new AbortController()
  const [state, page] = await Promise.all([
    sc.state({ sessionId: sid }, ac.signal).catch(() => null),
    sc.events({ address: { kind: 'session', sessionId: sid }, maxMessages: 24 }, ac.signal),
  ])
  const parsed = parseTranscript((page && page.records) || [])
  const recent = []
  for (const it of parsed.items) {
    if (it.kind === 'user') recent.push({ id: it.id, kind: 'user', content: it.text, receivedAt: it.time })
    else if (it.kind === 'assistant' && it.text) recent.push({ id: it.id, kind: 'assistant', content: it.text, receivedAt: it.time })
    else if (it.kind === 'status') recent.push({ id: it.id, kind: 'status', content: it.text, receivedAt: it.time })
  }
  return {
    ok: true,
    digest: {
      id: sid,
      title: parsed.title,
      running: !!(state && state.running),
      model: parsed.model,
      provider: parsed.provider,
      stats: parsed.stats,
      messages: recent.slice(-6).reverse(),
    },
  }
}

async function chatSend(host, body) {
  const sc = sessionController(host)
  const text = String(body.text ?? '').trim()
  if (!text) throw new ApiError(400, '消息不能为空')
  if (text.length > 24000) throw new ApiError(400, '消息过长，请精简后重试')
  let sessionId = cleanText(body.sessionId, 128)
  let created = false
  if (!sessionId) {
    const workspaceDir = path.join(dshHome(), 'cordiswarm', 'workspace')
    try { fs.mkdirSync(workspaceDir, { recursive: true }) } catch { /* best-effort */ }
    const made = await sc.create({ cwd: workspaceDir })
    sessionId = String((made && made.sessionId) || '')
    if (!sessionId) throw new ApiError(502, '创建会话失败：宿主没有返回会话 ID')
    created = true
    if (body.model && body.model.provider && body.model.model) {
      try {
        await sc.selectModel({
          sessionId,
          provider: body.model.provider,
          model: body.model.model,
          reasoningEffort: body.model.reasoningEffort || undefined,
        })
      } catch { /* keep the host default model if selection is rejected */ }
    }
  }
  const requestId = 'csw-' + crypto.randomUUID()
  const receipt = await sc.prompt({
    requestId,
    sessionId,
    mode: 'queue',
    content: [{ type: 'text', text }],
    clientTimeZone: 'Asia/Shanghai',
  }, new AbortController().signal)
  return { ok: true, sessionId, created, requestId, accepted: !(receipt && receipt.accepted === false) }
}

async function chatCancel(host, body) {
  const sc = sessionController(host)
  const sessionId = cleanText(body.sessionId, 128)
  if (!sessionId) throw new ApiError(400, '缺少会话 ID')
  await sc.cancel({ sessionId })
  return { ok: true, sessionId }
}

async function currentSessionModel(sc, sessionId) {
  if (!sc || typeof sc.projections !== 'function') return null
  try {
    const result = await sc.projections({ sessionId: sessionId }, new AbortController().signal)
    const ms = result && result.values && result.values.modelSelection
    const sel = ms && (ms.next || ms.lastUsed)
    if (!sel || !sel.provider || !sel.model) return null
    return { provider: String(sel.provider), model: String(sel.model) }
  } catch { return null }
}

async function chatSelectModel(host, body) {
  const sc = sessionController(host)
  const sessionId = cleanText(body.sessionId, 128)
  if (!sessionId) throw new ApiError(400, '缺少会话 ID')
  if (!body.reasoningEffort) throw new ApiError(400, '缺少思考强度参数')
  // Always keep the model chosen by DeepSeek Harness; only change reasoning effort.
  const current = await currentSessionModel(sc, sessionId)
  const provider = current ? current.provider : String(body.provider || '')
  const model = current ? current.model : String(body.model || '')
  if (!provider || !model) throw new ApiError(400, '无法确定当前会话的模型')
  await sc.selectModel({
    sessionId,
    provider,
    model,
    reasoningEffort: String(body.reasoningEffort),
  })
  return { ok: true, provider, model, reasoningEffort: String(body.reasoningEffort) }
}

async function chatModels(host) {
  const mc = host && host.modelController ? host.modelController() : null
  const sc = host && host.sessionController ? host.sessionController() : null
  let catalog = null
  if (mc && typeof mc.catalog === 'function') catalog = await mc.catalog()
  else if (sc && typeof sc.modelCatalog === 'function') catalog = await sc.modelCatalog()
  else throw new ApiError(503, 'DeepSeek Harness 模型服务尚未就绪，请稍后重试')
  const defaultProvider = (catalog && catalog.default && catalog.default.provider) || (catalog && catalog.defaultProvider) || ''
  let defaultModel = (catalog && catalog.default && catalog.default.model) || (catalog && catalog.defaultModel) || ''
  const names = {}
  const groups = []
  for (const g of (catalog && Array.isArray(catalog.groups) ? catalog.groups : [])) {
    const models = []
    for (const m of (g.models || [])) {
      const id = String(m.id || m.model || '')
      if (!id) continue
      const name = String(m.name || id)
      names[String(g.id || g.provider || '') + '|' + id] = name
      const reasoning = m.reasoning || {}
      const efforts = Array.isArray(reasoning.efforts) ? reasoning.efforts.map(x => ({ id: String(x.id || x), name: String(x.name || x.id || x) })) : undefined
      models.push({ id, name, reasoning: !!reasoning, efforts, defaultEffort: reasoning.defaultEffort || undefined })
    }
    groups.push({ id: String(g.id || g.provider || ''), name: String(g.name || g.label || g.id || g.provider || ''), models })
  }
  if (!defaultProvider) {
    const first = groups.find(g => g.models.length) || groups[0]
    if (first) { defaultProvider = first.id; if (!defaultModel) defaultModel = first.models[0] ? first.models[0].id : '' }
  }
  const catDefault = (catalog && catalog.default) || {}
  return {
    ok: true,
    catalog: {
      default: {
        provider: defaultProvider,
        model: defaultModel,
        reasoningEffort: catDefault.reasoningEffort || '',
      },
      groups,
      names,
    },
  }
}

async function handleChat(method, p, search, body, host) {
  const param = name => (search && typeof search.get === 'function' ? search.get(name) : '') || ''
  if (method === 'GET' && p === '/chat/list') return chatList(host)
  if (method === 'GET' && p === '/chat/models') return chatModels(host)
  if (method === 'GET' && p === '/chat/session') return chatSession(host, param('sessionId'))
  if (method === 'GET' && p === '/chat/digest') return chatDigest(host, param('sessionId'))
  if (p === '/chat/send') return chatSend(host, body)
  if (p === '/chat/cancel') return chatCancel(host, body)
  if (p === '/chat/model') return chatSelectModel(host, body)
  return null
}

async function route(method, pathname, body, host, search) {
  const state = loadState()
  const p = pathname.replace(/^\/api\/cordiswarm/, '') || '/'
  if (method === 'GET' && (p === '/' || p === '/state' || p === '/health')) return statePayload()
  if (p.startsWith('/chat/')) {
    const chat = await handleChat(method, p, search, body, host).catch(err => {
      if (err instanceof ApiError) throw err
      throw new ApiError(502, '会话服务调用失败：' + (err && err.message ? err.message : String(err)))
    })
    if (chat) return chat
    throw new ApiError(404, '未知的会话接口')
  }
  if (method !== 'POST') throw new ApiError(405, '仅支持 GET 与 POST')

  switch (p) {
    case '/tasks': {
      const out = addTask(state, body)
      return { ...statePayload(), ...out }
    }
    case '/tasks/update': {
      const out = updateTask(state, body)
      return { ...statePayload(), ...out }
    }
    case '/tasks/schedule': {
      const started = promote(state)
      if (started.length > 0) saveState(state)
      const running = runningTasks(state).length
      const queued = state.tasks.filter(t => t.status === 'queued').length
      const notice = started.length > 0
        ? `已推进 ${started.length} 个任务`
        : queued > 0
          ? `并发槽位已满（${running}/${state.settings.maxConcurrent}），${queued} 个任务继续排队`
          : '没有等待中的任务'
      return { ...statePayload(), notice }
    }
    case '/results': {
      const out = addResult(state, body)
      return { ...statePayload(), ...out }
    }
    case '/results/update': {
      const out = updateResult(state, body)
      return { ...statePayload(), ...out }
    }
    case '/settings': {
      const out = patchSettings(state, body)
      return { ...statePayload(), ...out }
    }
    case '/role': {
      const out = setRole(state, body)
      return { ...statePayload(), ...out }
    }
    case '/activity/clear': {
      state.activity = []
      saveState(state)
      return { ...statePayload(), notice: '活动日志已清空' }
    }
    default:
      throw new ApiError(404, '未知的 CordiSwarm 接口')
  }
}

function sendJson(res, status, payload) {
  const text = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  })
  res.end(text)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', chunk => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new ApiError(413, '请求体过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) return resolve({})
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        resolve(parsed && typeof parsed === 'object' ? parsed : {})
      } catch {
        reject(new ApiError(400, '请求体不是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

/** Same-origin fence: blocks cross-site pages from driving the local store. */
function originAllowed(req) {
  const origin = req.headers.origin
  if (origin === undefined || origin === '' || origin === 'null') return true
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

async function handleRequest(req, res, host) {
  try {
    if (!originAllowed(req)) return sendJson(res, 403, { ok: false, error: '跨源请求被拒绝' })
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { allow: 'GET, POST, OPTIONS' })
      res.end()
      return
    }
    const url = new URL(req.url ?? '/', 'http://localhost')
    const method = (req.method ?? 'GET').toUpperCase()
    const body = method === 'POST' ? await readBody(req) : {}
    const payload = await route(method, url.pathname, body, host, url.searchParams)
    sendJson(res, 200, payload)
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 500
    const message = error instanceof ApiError ? error.message : 'CordiSwarm 后端内部错误：' + (error?.message ?? String(error))
    try {
      sendJson(res, status, { ok: false, error: message })
    } catch {
      /* socket already closed */
    }
  }
}

export function apply(ctx) {
  const host = {
    sessionController() {
      try {
        if (typeof ctx.get === 'function') return ctx.get('sessionController') || null
      } catch { /* service not mounted */ }
      try { return ctx.sessionController || null } catch { return null }
    },
    modelController() {
      try {
        if (typeof ctx.get === 'function') return ctx.get('modelController') || null
      } catch { /* service not mounted */ }
      try { return ctx.modelController || null } catch { return null }
    },
    ctx,
  }
  // Own fiber so a composition without an HTTP server never fails the plugin.
  ctx.inject(['webServer'], scoped => {
    const server = scoped.webServer
    scoped.effect(
      () => server.register({ kind: 'prefix', path: '/api/cordiswarm', handler: (req, res) => handleRequest(req, res, host) }),
      'cordiswarm: workbench API',
    )
  })
}

export const __test = { route, freshState, normalizeState, promote, loadState }