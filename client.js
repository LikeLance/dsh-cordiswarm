window.__ModuleLoader__.load({
  id: 'dsh-cordiswarm',
  factory: require => {
    const module = { exports: {} }
    const exports = module.exports
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useMemo, useRef, useCallback } = React

    const API = '/api/cordiswarm'
    const VERSION = '2.2.1'
    const LS = {
      theme: 'csw2.theme',
      mode: 'csw2.workMode',
      pinned: 'csw2.pins',
      stars: 'csw2.stars',
      collapsed: 'csw2.workspaces',
      thinking: 'csw2.thinking',
    }

    // ------------------------------------------------------------------
    // helpers
    // ------------------------------------------------------------------
    function pad2(n) { return n < 10 ? '0' + n : '' + n }
    function fmtClock(ts) {
      if (!ts) return ''
      const d = new Date(ts)
      return pad2(d.getHours()) + ':' + pad2(d.getMinutes())
    }
    function fmtDate(ts) {
      if (!ts) return ''
      const d = new Date(ts)
      return (d.getMonth() + 1) + '/' + d.getDate()
    }
    function fmtRel(ts) {
      if (!ts) return ''
      const diff = Date.now() - ts
      const s = Math.floor(diff / 1000)
      if (s < 60) return '刚刚'
      const m = Math.floor(s / 60)
      if (m < 60) return m + ' 分钟前'
      const hh = Math.floor(m / 60)
      if (hh < 24) return hh + ' 小时前'
      const dd = Math.floor(hh / 24)
      if (dd === 1) return '昨天'
      if (dd < 7) return dd + ' 天前'
      return fmtDate(ts)
    }
    function fmtTok(n) {
      if (!n) return '0'
      if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M'
      if (n >= 1000) return (n / 1000).toFixed(1) + 'k'
      return String(n)
    }
    function fmtNum(n) {
      if (typeof n !== 'number' || !Number.isFinite(n)) return '—'
      return String(Math.round(n * 10000) / 10000)
    }
    function fmtWithUnit(v, unit) {
      const s = fmtNum(v)
      return !unit || unit === '1' ? s : s + ' ' + unit
    }
    function textOf(v) {
      return typeof v === 'string' ? v : v === null || v === undefined ? '' : String(v)
    }
    function shortArgs(args) {
      const s = textOf(args).replace(/\s+/g, ' ').trim()
      return s.length > 110 ? s.slice(0, 109) + '…' : s
    }
    function readLS(key, fallback) {
      try {
        const v = localStorage.getItem(key)
        return v === null ? fallback : JSON.parse(v)
      } catch { return fallback }
    }
    function writeLS(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* ignore */ }
    }
    async function api(path, body) {
      const opts = { method: body === undefined ? 'GET' : 'POST', headers: {} }
      if (body !== undefined) {
        opts.headers['content-type'] = 'application/json'
        opts.body = JSON.stringify(body)
      }
      let res
      try { res = await fetch(API + path, opts) } catch (e) { throw new Error('无法连接到 CordiSwarm 后端') }
      let data = null
      try { data = await res.json() } catch { data = null }
      if (!res.ok || !data || data.ok === false) {
        const msg = (data && data.error) || ('请求失败（HTTP ' + res.status + '）')
        throw new Error(msg)
      }
      return data
    }

    const ROLE_META = {
      lead: { label: '队长', color: 'var(--color-accent)', icon: 'crown', desc: '统筹目标与分工' },
      explorer: { label: '探索者', color: 'var(--role-explorer)', icon: 'compass', desc: '检索资料与验证假设' },
      worker: { label: '执行者', color: 'var(--role-worker)', icon: 'hammer', desc: '编码实现与产出结果' },
      validator: { label: '验证者', color: 'var(--role-validator)', icon: 'shield', desc: '复核证据与审查风险' },
    }
    const ROLE_KEYS = ['explorer', 'worker', 'validator', 'lead']
    const PRIORITY_META = { high: '高优先级', normal: '普通', low: '低优先级' }
    const STATUS_META = {
      queued: { label: '等待执行', cls: 'queued' },
      running: { label: '运行中', cls: 'running' },
      blocked: { label: '已阻塞', cls: 'blocked' },
      done: { label: '已完成', cls: 'done' },
      cancelled: { label: '已取消', cls: 'cancelled' },
    }
    const CHAT_TABS = ['对话', '轨迹', '实验结果', '上下文', '集群协同', '会话画布', '记忆系统']
    const HOME_EXAMPLES = {
      daily: ['帮我梳理这份材料的核心观点', '把这段代码重构得更清晰', '制定一份本周学习计划'],
      research: ['阅读这篇论文并提炼方法与局限', '设计一组消融实验并分析结果', '为多智能体协作方案做可行性评估'],
    }
    const TRAJ_KIND = {
      user: { label: '用户', cls: 'is-user' },
      assistant: { label: '回复', cls: 'is-assistant' },
      reasoning: { label: '思考', cls: 'is-reasoning' },
      tool: { label: '工具', cls: 'is-tool' },
      product: { label: '产物', cls: 'is-product' },
      status: { label: '状态', cls: 'is-status' },
    }

    // ------------------------------------------------------------------
    // icons (lucide-style, 24x24 stroke)
    // ------------------------------------------------------------------
    const ICONS = {
      search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
      plus: '<path d="M12 5v14M5 12h14"/>',
      settings: '<path d="M4 6h9M18 6h2M4 12h2M10 12h10M4 18h8M16 18h4"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="14" cy="18" r="2"/>',
      ellipsis: '<circle cx="5" cy="12" r="1.1"/><circle cx="12" cy="12" r="1.1"/><circle cx="19" cy="12" r="1.1"/>',
      pin: '<path d="M12 17v5M7 3h10l-1 7 3 3H5l3-3-1-7Z"/>',
      star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z"/>',
      archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/>',
      trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
      edit: '<path d="M4 20h4L20 8l-4-4L4 16v4ZM13 7l4 4"/>',
      fork: '<circle cx="6" cy="5" r="2"/><circle cx="18" cy="5" r="2"/><circle cx="12" cy="19" r="2"/><path d="M6 7v3a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7M12 12v5"/>',
      folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
      chevronDown: '<path d="m6 9 6 6 6-6"/>',
      chevronUp: '<path d="m6 15 6-6 6 6"/>',
      chevronRight: '<path d="m9 6 6 6-6 6"/>',
      chevronLeft: '<path d="m15 6-6 6 6 6"/>',
      collapse: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M16 9l-3 3 3 3"/>',
      expand: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M13 9l3 3-3 3"/>',
      refresh: '<path d="M20 12a8 8 0 0 1-14.3 4.9M4 12a8 8 0 0 1 14.3-4.9M18 3v4h-4M6 21v-4h4"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>',
      moon: '<path d="M20 15A8.5 8.5 0 0 1 9 4a8.5 8.5 0 1 0 11 11Z"/>',
      radio: '<circle cx="12" cy="12" r="2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/>',
      blocks: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>',
      activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
      bell: '<path d="M6 9a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7ZM10 20a2 2 0 0 0 4 0"/>',
      command: '<path d="M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6Z"/>',
      x: '<path d="M6 6l12 12M18 6 6 18"/>',
      arrowUpRight: '<path d="M7 17 17 7M9 7h8v8"/>',
      arrowDown: '<path d="M12 4v16M6 14l6 6 6-6"/>',
      arrowUp: '<path d="M12 20V4M6 10l6-6 6 6"/>',
      send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
      paperclip: '<path d="M20 11.5 12 19.5a5 5 0 0 1-7-7l8.5-8.5a3.5 3.5 0 0 1 5 5L10 17.5a2 2 0 0 1-3-3l8-7.6"/>',
      image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5L5 20"/>',
      sparkles: '<path d="m12 3 1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3ZM19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8L19 15ZM5 15l.6 1.7 1.7.6-1.7.6L5 19.6l-.6-1.7-1.7-.6 1.7-.6L5 15Z"/>',
      layers: '<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/>',
      flask: '<path d="M9 3h6M10 3v6L4.5 18a2 2 0 0 0 1.7 3h11.6a2 2 0 0 0 1.7-3L14 9V3M7.5 15h9"/>',
      network: '<circle cx="12" cy="5" r="2.2"/><circle cx="5" cy="18" r="2.2"/><circle cx="19" cy="18" r="2.2"/><path d="M11 7 6 16M13 7l5 9M7 18h10"/>',
      book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5ZM8 7h7M8 11h7"/>',
      code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13 5l-2 14"/>',
      copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
      check: '<path d="m4 12 5 5L20 6"/>',
      shield: '<path d="M12 3 5 6v6c0 4.4 3 7.8 7 9 4-1.2 7-4.6 7-9V6l-7-3ZM9 12l2 2 4-4"/>',
      timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
      message: '<path d="M4 5h16v11H9l-5 4V5Z"/>',
      cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="10" y="10" width="4" height="4"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
      monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
      play: '<path d="m7 4 13 8-13 8V4Z"/>',
      pause: '<path d="M8 4v16M16 4v16"/>',
      square: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
      block: '<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
      clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      brain: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V6a3 3 0 0 0-3-2ZM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1V6a3 3 0 0 1 3-2Z"/>',
      compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
      hammer: '<path d="M14.5 6.5a4 4 0 0 0-5 5L4 17l3 3 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5 2.5-2.5Z"/>',
      board: '<rect x="3" y="3" width="7" height="18" rx="1.5"/><rect x="12" y="3" width="9" height="8" rx="1.5"/><rect x="12" y="13" width="9" height="8" rx="1.5"/>',
      crown: '<path d="m3 8 4 4 5-7 5 7 4-4-2 11H5L3 8Z"/>',
      folderPlus: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7ZM12 11v6M9 14h6"/>',
      filter: '<path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z"/>',
      orbit: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="9" stroke-dasharray="3 4"/><circle cx="19" cy="7" r="1.5"/>',
      canvas: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.3"/><circle cx="16" cy="8" r="1.3"/><circle cx="12" cy="15" r="1.3"/><path d="M9 9.5 11 14M15 8.8 13 14M9 9l6-1"/>',
      zoomIn: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8 11h6M11 8v6"/>',
      zoomOut: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8 11h6"/>',
      fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
      eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
      eyeOff: '<path d="M3 3l18 18M10.6 5.2A9.7 9.7 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C4.2 8.2 2 12 2 12s3.6 7 10 7c1.4 0 2.7-.3 3.9-.8M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
      chevronsDown: '<path d="m7 6 5 5 5-5M7 13l5 5 5-5"/>',
      chevronsUp: '<path d="m7 18 5-5 5 5M7 11l5-5 5 5"/>',
      zap: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/>',
      info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
      external: '<path d="M14 4h6v6M20 4l-9 9M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5"/>',
    }
    function Icon(props) {
      const size = props.size || 16
      const sw = props.strokeWidth || 1.7
      return h('svg', {
        className: props.className || '',
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: sw, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: ICONS[props.name] || '' },
      })
    }

    // ------------------------------------------------------------------
    // styles — design tokens & layout ported from CordiSwarm 2.0
    // (workbench-v2.css + WorkbenchShell.vue + ConversationView.vue)
    // ------------------------------------------------------------------
    const CSS = `
.csx-root{--color-bg:#080e1b;--color-surface-0:#0a1120;--color-surface-1:rgba(15,27,49,.86);--color-surface-1-solid:#0f1b31;--color-surface-2:rgba(20,33,58,.78);--color-surface-3:#1c2c4b;--color-bubble:#12213c;--color-ink-1:#eef4ff;--color-ink-2:#b6c4e0;--color-ink-3:#8294b7;--color-ink-4:#5b6d91;--color-stroke-1:rgba(137,168,230,.15);--color-stroke-2:rgba(137,168,230,.26);--color-border-l3:rgba(137,168,230,.18);--color-border-l4:rgba(137,168,230,.3);--color-accent:#43d7ef;--color-accent-ink:#6fe4f3;--color-accent-soft:rgba(67,215,239,.12);--color-accent-line:rgba(67,215,239,.4);--color-on-accent:#04121f;--color-sidebar-fill:rgba(8,15,29,.86);--color-sidebar-fill-solid:#0a1326;--color-interactive-hover:rgba(111,164,255,.1);--color-interactive-active:rgba(67,215,239,.14);--color-shadow:rgba(2,8,22,.38);--color-shadow-strong:rgba(2,8,22,.62);--color-ok:#54d5ad;--color-warn:#f0b35e;--color-danger:#ff7288;--color-danger-soft:rgba(255,114,136,.13);--role-explorer:#59cbff;--role-worker:#af96ff;--role-validator:#54d5ad;--role-explorer-soft:rgba(89,203,255,.12);--role-worker-soft:rgba(175,150,255,.13);--role-validator-soft:rgba(84,213,173,.12);--font-sans:"MiSans","HarmonyOS Sans SC","Noto Sans SC","PingFang SC","Microsoft YaHei",system-ui,sans-serif;--font-mono:"JetBrains Mono","Cascadia Code","SFMono-Regular",Consolas,monospace;--ease-out:cubic-bezier(.22,.8,.26,1);
  position:relative;width:100%;height:100%;min-height:0;overflow:hidden;container-type:inline-size;color:var(--color-ink-1);font-family:var(--font-sans);font-size:13px;line-height:1.5;background:var(--color-bg);-webkit-font-smoothing:antialiased;text-align:left}
.csx-root *,.csx-root *::before,.csx-root *::after{box-sizing:border-box}
.csx-root[data-theme="light"]{--color-bg:#e9eff8;--color-surface-0:#f4f7fd;--color-surface-1:rgba(255,255,255,.86);--color-surface-1-solid:#ffffff;--color-surface-2:rgba(232,239,250,.86);--color-surface-3:#dbe5f5;--color-bubble:#e3edfb;--color-ink-1:#14213a;--color-ink-2:#3c4d6d;--color-ink-3:#66789a;--color-ink-4:#8c9cb8;--color-stroke-1:rgba(70,104,160,.16);--color-stroke-2:rgba(70,104,160,.26);--color-border-l3:rgba(70,104,160,.2);--color-border-l4:rgba(70,104,160,.32);--color-accent:#169fd0;--color-accent-ink:#0d7ea9;--color-accent-soft:rgba(22,159,208,.11);--color-accent-line:rgba(22,159,208,.4);--color-on-accent:#ffffff;--color-sidebar-fill:rgba(245,249,255,.86);--color-sidebar-fill-solid:#f2f7fe;--color-interactive-hover:rgba(50,100,180,.08);--color-interactive-active:rgba(22,159,208,.12);--color-shadow:rgba(30,60,110,.12);--color-shadow-strong:rgba(30,60,110,.22);--color-ok:#149c78;--color-warn:#c07a1c;--color-danger:#d63b57;--color-danger-soft:rgba(214,59,87,.1);--role-explorer:#2b8fe0;--role-worker:#7b5ce0;--role-validator:#159a76;--role-explorer-soft:rgba(43,143,224,.12);--role-worker-soft:rgba(123,92,224,.12);--role-validator-soft:rgba(21,154,118,.12)}
.csx-root button{font-family:inherit;cursor:pointer}
.csx-root input,.csx-root textarea,.csx-root select{font-family:inherit}
.csx-root ::selection{background:rgba(67,215,239,.28)}
.csx-bg{position:absolute;inset:0;z-index:0;pointer-events:none;background:radial-gradient(1100px 560px at 12% -6%,rgba(70,110,255,.26),transparent 62%),radial-gradient(900px 520px at 88% -10%,rgba(102,88,255,.2),transparent 60%),radial-gradient(900px 600px at 55% 110%,rgba(34,170,220,.14),transparent 65%),var(--color-bg)}
.csx-root[data-theme="light"] .csx-bg{background:radial-gradient(1000px 520px at 10% -6%,rgba(100,150,255,.22),transparent 62%),radial-gradient(900px 520px at 90% -10%,rgba(150,130,255,.16),transparent 60%),var(--color-bg)}
.csx-stars{position:absolute;inset:0;z-index:1;width:100%;height:100%;opacity:.55;pointer-events:none}
.csx-shell{position:relative;z-index:2;display:grid;height:100%;min-height:0;grid-template-columns:248px minmax(0,1fr) var(--cs-dock-w,292px);transition:grid-template-columns .28s var(--ease-out)}
.csx-root.is-dock-collapsed .csx-shell{grid-template-columns:248px minmax(0,1fr) 0px}
.csx-root.is-dock-collapsed .cs-dock{display:none}
.csx-root.is-dock-collapsed .cs-dock-resize{display:none}
@container (max-width:1010px){.csx-root .csx-shell{grid-template-columns:236px minmax(0,1fr) 0px}.csx-root .cs-dock{display:none}.csx-root .cs-dock-resize{display:none}}
@container (max-width:740px){.csx-root .csx-shell{grid-template-columns:minmax(0,1fr)}.csx-root .cs-sidebar{display:none}}

/* ---------- sidebar ---------- */
.cs-sidebar{display:flex;height:100%;min-height:0;flex-direction:column;padding:6px 12px 8px;border-right:.5px solid var(--color-border-l3);background:var(--color-sidebar-fill);backdrop-filter:blur(20px) saturate(140%);-webkit-backdrop-filter:blur(20px) saturate(140%);position:relative;z-index:3}
.cs-brand-row{display:flex;height:60px;align-items:center;gap:8px;padding:8px 0 8px 4px;margin-bottom:8px}
.cs-brand{display:flex;min-width:0;flex:1;align-items:center;gap:10px;height:36px;padding:0;border:0;background:transparent;color:var(--color-ink-1);text-align:left}
.cs-brand-mark{display:grid;width:32px;height:32px;flex:none;place-items:center;border-radius:9px;background:linear-gradient(145deg,rgba(101,144,255,.24),rgba(64,214,240,.12));border:1px solid rgba(120,170,255,.35);color:#8fd8ff;box-shadow:0 0 18px rgba(84,140,255,.28)}
.cs-brand-copy{display:flex;min-width:0;flex-direction:column;gap:1px}
.cs-brand-copy strong{font-size:18px;font-weight:650;line-height:23px;letter-spacing:.02em;white-space:nowrap}
.cs-brand-copy small{font-size:11px;line-height:14px;letter-spacing:.08em;color:var(--color-ink-3);white-space:nowrap}
.cs-icon-button{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;min-width:32px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--color-ink-2);transition:background .15s,color .15s}
.cs-icon-button:hover{background:var(--color-interactive-hover);color:var(--color-ink-1)}
.cs-new-session{display:flex;width:100%;height:40px;flex:none;align-items:center;justify-content:center;gap:7px;margin:0 0 10px;padding:8px 16px;border:0;border-radius:11px;background:linear-gradient(135deg,#8cabff 0%,#5fd0ea 100%);color:#041225;font-size:14px;font-weight:650;line-height:22px;box-shadow:0 6px 22px rgba(76,150,255,.32),inset 0 1px 0 rgba(255,255,255,.35);transition:transform .16s var(--ease-out),box-shadow .16s var(--ease-out)}
.cs-new-session:hover{transform:translateY(-1px);box-shadow:0 10px 28px rgba(76,150,255,.42),inset 0 1px 0 rgba(255,255,255,.4)}
.cs-new-session:active{transform:translateY(0);opacity:.92}
.cs-sidebar-middle{display:flex;flex:1;min-height:0;flex-direction:column;overflow:hidden}
.cs-section-head{display:flex;flex:none;align-items:center;justify-content:space-between;padding:4px 6px 6px;color:var(--color-ink-3);font-size:12px;font-weight:600;letter-spacing:.02em}
.cs-section-head strong{font-weight:600}
.cs-history-search-wrap{position:relative;margin:0 0 8px;flex:none}
.cs-history-search-wrap svg{position:absolute;left:9px;top:50%;transform:translateY(-50%);color:var(--color-ink-3);pointer-events:none}
.cs-history-search{width:100%;height:32px;padding:0 8px 0 30px;border:1px solid var(--color-stroke-1);border-radius:9px;background:var(--color-surface-2);color:var(--color-ink-1);font-size:12.5px;outline:none;transition:border-color .15s,box-shadow .15s}
.cs-history-search::placeholder{color:var(--color-ink-3)}
.cs-history-search:focus{border-color:var(--color-accent-line);box-shadow:0 0 0 2px var(--color-accent-soft)}
.cs-filter-chips{display:flex;flex-wrap:wrap;gap:5px;padding:0 0 8px;flex:none}
.cs-filter-chip{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 9px;border:1px solid var(--color-stroke-1);border-radius:999px;background:transparent;color:var(--color-ink-3);font-size:11px;line-height:1;transition:background .15s,color .15s,border-color .15s}
.cs-filter-chip:hover{color:var(--color-ink-1);background:var(--color-interactive-hover)}
.cs-filter-chip.on{background:var(--color-accent-soft);border-color:var(--color-accent-line);color:var(--color-accent-ink);font-weight:600}
.cs-tree-body{position:relative;display:flex;flex:1;min-height:0;flex-direction:column}
.cs-tree-list{display:flex;flex:1;min-height:0;flex-direction:column;gap:3px;overflow-y:auto;padding-bottom:14px}
.cs-tree-list::-webkit-scrollbar{width:5px}
.cs-tree-list::-webkit-scrollbar-thumb{background:var(--color-stroke-2);border-radius:4px}
.cs-workspace-row{position:relative;display:flex;width:100%;min-height:38px;align-items:center;gap:7px;margin-top:6px;padding:5px 8px;border:0;border-radius:10px;background:var(--color-surface-2);color:var(--color-ink-1);text-align:left}
.cs-tree-list > .cs-workspace-row:first-child{margin-top:0}
.cs-workspace-row:hover{background:var(--color-surface-3)}
.cs-workspace-row .cs-folder{display:flex;color:var(--color-accent);flex:none}
.cs-workspace-name{min-width:0;flex:1;overflow:hidden;font-size:13px;font-weight:550;text-overflow:ellipsis;white-space:nowrap}
.cs-workspace-count{flex:none;color:var(--color-ink-3);font-family:var(--font-mono);font-size:11px}
.cs-session-row{position:relative;display:flex;width:100%;align-items:center;gap:9px;min-height:46px;padding:6px 8px 6px 18px;border:0;border-radius:9px;background:transparent;color:var(--color-ink-1);text-align:left;transition:background .14s}
.cs-session-row:hover{background:var(--color-interactive-hover)}
.cs-session-row.selected{background:linear-gradient(90deg,rgba(67,215,239,.14),rgba(103,124,255,.1));box-shadow:inset 2px 0 0 var(--color-accent)}
.cs-session-dot{width:6px;height:6px;flex:none;border-radius:50%;background:var(--color-ink-4)}
.cs-session-dot.running{background:var(--color-accent);box-shadow:0 0 0 3px rgba(67,215,239,.16);animation:cs-pulse 2s infinite}
.cs-session-dot.waiting{background:var(--color-warn)}
.cs-session-dot.done{background:var(--color-ok);opacity:.75}
.cs-session-copy{display:flex;min-width:0;flex:1;flex-direction:column;gap:2px}
.cs-session-line{display:flex;min-width:0;align-items:center;gap:6px}
.cs-session-line strong{display:inline-flex;min-width:0;align-items:center;gap:4px;flex:1;overflow:hidden;font-size:13px;font-weight:500;line-height:19px;text-overflow:ellipsis;white-space:nowrap}
.cs-session-line strong svg{flex:none;color:var(--color-accent-ink)}
.cs-session-time{flex:none;color:var(--color-ink-4);font-size:11px;line-height:19px}
.cs-session-snippet{display:block;overflow:hidden;color:var(--color-ink-3);font-size:11px;line-height:15px;text-overflow:ellipsis;white-space:nowrap}
.cs-session-overflow{width:100%;height:26px;padding:0 10px 0 26px;border:0;border-radius:8px;background:transparent;color:var(--color-ink-3);font-size:11.5px;text-align:left}
.cs-session-overflow:hover{background:var(--color-interactive-hover);color:var(--color-ink-1)}
.cs-empty-tree{padding:12px;color:var(--color-ink-3);font-size:12px;line-height:1.7}
.cs-tree-fade{position:absolute;left:0;right:0;bottom:0;height:18px;background:linear-gradient(to bottom,transparent,var(--color-sidebar-fill-solid));pointer-events:none}
.cs-side-tools{display:flex;gap:6px;padding:8px 0 6px;margin-top:4px;border-top:1px solid var(--color-stroke-1);flex:none}
.cs-side-tool{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px 2px 5px;border:0;border-radius:9px;background:transparent;color:var(--color-ink-3);font-size:10.5px;line-height:1.2;transition:background .15s,color .15s}
.cs-side-tool:hover,.cs-side-tool.active{background:var(--color-interactive-hover);color:var(--color-ink-1)}
.cs-side-tool.active{color:var(--color-accent-ink);background:var(--color-accent-soft)}
.cs-settings{display:flex;width:100%;height:40px;flex:none;align-items:center;gap:8px;padding:0 10px 0 8px;border:0;border-radius:11px;background:transparent;color:var(--color-ink-2);font-size:13.5px;text-align:left}
.cs-settings:hover{background:var(--color-interactive-hover);color:var(--color-ink-1)}
.cs-side-label{white-space:nowrap}

/* ---------- main column ---------- */
.cs-main{position:relative;display:flex;min-width:0;min-height:0;height:100%;flex-direction:column;overflow:hidden;background:transparent}
.cs-main::before{position:absolute;inset:0;content:'';pointer-events:none;background-image:linear-gradient(rgba(137,168,230,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(137,168,230,.06) 1px,transparent 1px),radial-gradient(circle at 50% 4%,rgba(67,215,239,.08),transparent 36%);background-size:40px 40px,40px 40px,auto;opacity:.85}
.cs-main > *{position:relative;z-index:1}
.cs-topbar{display:flex;height:50px;flex:none;align-items:center;justify-content:space-between;gap:8px;padding:7px 14px}
.cs-topbar-spacer{flex:1}
.cs-top-actions{display:flex;align-items:center;gap:3px}
.cs-online-dot{width:7px;height:7px;margin-left:6px;border-radius:50%;background:var(--color-ok);box-shadow:0 0 8px rgba(84,213,173,.7)}
.cs-online-dot.offline{background:var(--color-danger);box-shadow:0 0 8px rgba(255,114,136,.7)}
.cs-back-button{display:inline-flex;height:32px;flex:none;align-items:center;gap:6px;padding:0 12px;border:1px solid var(--color-stroke-1);border-radius:9px;background:var(--color-surface-1);color:var(--color-ink-2);font-size:12.5px;white-space:nowrap}
.cs-back-button:hover{color:var(--color-ink-1);border-color:var(--color-accent-line);background:var(--color-accent-soft)}
.bar{display:flex;flex:1;min-width:0;align-items:center;gap:4px}
.bar button{display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:6px 9px;border:0;border-radius:8px;background:transparent;color:var(--color-ink-2);font-size:13px}
.bar button:hover{background:var(--color-accent-soft);color:var(--color-accent-ink)}
.bar .find{flex:1;max-width:360px;margin-right:auto;border:1px solid var(--color-stroke-1);background:var(--color-surface-2);color:var(--color-ink-3);backdrop-filter:blur(10px)}
.bar .find kbd{margin-left:auto;border:1px solid var(--color-stroke-2);border-radius:5px;padding:1px 5px;font:10.5px var(--font-mono);white-space:nowrap}
.bar .find span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar .bell-wrap{position:relative}
.bar .bell-badge{position:absolute;top:4px;right:4px;min-width:13px;height:13px;padding:0 3px;border-radius:8px;background:var(--color-accent);color:var(--color-on-accent);font-size:9px;font-weight:700;line-height:13px;text-align:center}
@container (max-width:620px){.bar .find span,.bar .find kbd{display:none}.bar .find{flex:none;padding-inline:7px}}

/* ---------- home ---------- */
.cs-home{display:flex;flex:1;min-height:0;overflow-y:auto;padding:0 40px}
.cs-home-inner{width:100%;max-width:660px;margin:auto;padding:28px 0 44px}
.cs-welcome{margin:0 0 20px}
.v2-emblem{position:relative;display:grid;width:132px;height:92px;margin:0 0 4px -6px;place-items:center;color:var(--color-accent)}
.v2-emblem::before{position:absolute;inset:-26px;content:'';background:radial-gradient(ellipse,rgba(92,112,255,.22),transparent 68%)}
.v2-emblem svg{position:relative;width:82px;filter:drop-shadow(0 0 10px rgba(98,151,255,.4))}
.cs-welcome-eyebrow{display:inline-flex;align-items:center;gap:8px;color:var(--color-accent-ink);font-size:11.5px;font-weight:650;letter-spacing:.12em}
.cs-welcome-eyebrow i{display:inline-block;width:4px;height:4px;border-radius:50%;background:var(--color-accent);box-shadow:0 0 8px var(--color-accent)}
.cs-welcome-title{margin:10px 0 0;color:var(--color-ink-1);font-size:31px;font-weight:700;letter-spacing:-.01em;line-height:1.32}
.cs-welcome-sub{margin:10px 0 0;max-width:560px;color:var(--color-ink-3);font-size:13.5px;line-height:1.8}
.cs-context-row{display:flex;align-items:center;gap:5px;margin:2px 0 10px}
.cs-context-pill{display:inline-flex;height:30px;align-items:center;gap:6px;padding:0 10px;border:0;border-radius:16px;background:transparent;color:var(--color-ink-2);font-size:12.5px;font-weight:500}
.cs-context-pill:hover{background:var(--color-interactive-hover);color:var(--color-ink-1)}
.cs-context-pill span{max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-work-modes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;width:100%;padding:4px;margin:0 0 12px;border:1px solid var(--color-stroke-1);border-radius:13px;background:var(--color-surface-2);backdrop-filter:blur(12px)}
.cs-work-card{display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 12px;border:0;border-radius:10px;background:transparent;text-align:center;transition:background .16s var(--ease-out),box-shadow .16s var(--ease-out)}
.cs-work-card:hover:not(.selected){background:var(--color-interactive-hover)}
.cs-work-card.selected{background:var(--color-surface-1-solid);box-shadow:0 1px 3px var(--color-shadow),0 4px 12px var(--color-shadow)}
.cs-work-card.selected .cs-work-card-title{color:var(--color-accent-ink)}
.cs-work-card-title{display:block;font-size:13px;font-weight:600;color:var(--color-ink-1);line-height:1.35}
.cs-work-card-desc{display:block;max-width:100%;overflow:hidden;font-size:11px;color:var(--color-ink-3);line-height:1.45;text-overflow:ellipsis;white-space:nowrap}
.cs-composer{position:relative;overflow:hidden;border:1px solid var(--color-stroke-2);border-radius:17px;background:var(--color-surface-1);backdrop-filter:blur(20px) saturate(140%);-webkit-backdrop-filter:blur(20px) saturate(140%);box-shadow:0 1px 2px var(--color-shadow),0 16px 44px var(--color-shadow);transition:border-color .2s var(--ease-out),box-shadow .2s var(--ease-out)}
.cs-composer:hover,.cs-composer:focus-within{border-color:var(--color-accent-line);box-shadow:0 2px 4px var(--color-shadow),0 20px 56px var(--color-shadow-strong),0 0 0 3px var(--color-accent-soft)}
.cs-composer textarea{display:block;width:100%;min-height:92px;max-height:180px;resize:none;padding:14px 14px 6px;border:0;outline:0;background:transparent;color:var(--color-ink-1);font-size:14.5px;line-height:1.7}
.cs-composer textarea::placeholder{color:var(--color-ink-4)}
.cs-composer-footer{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:0 9px 8px}
.cs-composer-left,.cs-composer-right{display:flex;min-width:0;align-items:center;gap:5px}
.cs-composer-icon{display:grid;width:29px;height:29px;flex:none;place-items:center;border:0;border-radius:50%;background:var(--color-surface-2);color:var(--color-ink-3)}
.cs-composer-icon:hover{color:var(--color-ink-1);background:var(--color-surface-3)}
.cs-composer-icon:disabled{opacity:.45;cursor:default}
.cs-llm-chip{display:inline-flex;height:29px;align-items:center;gap:5px;padding:0 9px;border:1px solid transparent;border-radius:15px;background:transparent;color:var(--color-ink-2);font-size:12px;white-space:nowrap}
.cs-llm-chip:hover{background:var(--color-interactive-hover);color:var(--color-ink-1)}
.cs-llm-chip small{color:var(--color-ink-3);font-size:11px}
.cs-send-button{display:grid;width:34px;height:34px;flex:none;place-items:center;border:0;border-radius:999px;background:linear-gradient(135deg,#84a9ff 0%,#48d6ee 100%);color:#041322;box-shadow:0 3px 12px rgba(75,160,255,.4);transition:transform .16s var(--ease-out),box-shadow .16s var(--ease-out),opacity .16s}
.cs-send-button:hover:not(:disabled){transform:translateY(-1px) scale(1.05);box-shadow:0 5px 18px rgba(75,160,255,.52)}
.cs-send-button:disabled{cursor:default;opacity:.35}
.cs-send-square{width:11px;height:11px;border-radius:2px;background:currentColor}
.cs-examples{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:14px}
.cs-examples-label{display:inline-flex;align-items:center;gap:5px;color:var(--color-ink-3);font-size:12px}
.cs-example-chip{padding:6px 13px;border:1px solid var(--color-stroke-1);border-radius:999px;background:var(--color-surface-1);color:var(--color-ink-2);font-size:12px;transition:border-color .16s,background .16s,color .16s,transform .16s}
.cs-example-chip:hover{border-color:var(--color-accent-line);background:var(--color-accent-soft);color:var(--color-accent-ink);transform:translateY(-1px)}
.cs-home-meta{display:flex;flex-wrap:wrap;gap:14px;margin-top:16px;padding:0 4px;color:var(--color-ink-4);font-size:11px}
.cs-home-meta span{display:inline-flex;align-items:center;gap:5px}

/* ---------- conversation ---------- */
.cs-conversation{position:relative;display:grid;height:100%;min-height:0;flex:1;overflow:hidden;grid-template-rows:auto minmax(0,1fr) auto;background:var(--color-surface-1);backdrop-filter:blur(22px) saturate(140%);-webkit-backdrop-filter:blur(22px) saturate(140%);border-left:.5px solid var(--color-stroke-1);border-right:.5px solid var(--color-stroke-1)}
.cs-conversation-header{position:sticky;top:0;z-index:6;display:flex;min-width:0;min-height:78px;flex-wrap:wrap;align-items:center;padding:10px 24px 0 20px;border-bottom:.5px solid var(--color-stroke-1);background:color-mix(in srgb,var(--color-surface-0) 82%,transparent);backdrop-filter:blur(18px) saturate(140%)}
.cs-conversation-title{display:flex;min-width:0;flex:1 1 auto;align-items:center;gap:9px;min-height:28px}
.cs-conversation-title strong{overflow:hidden;max-width:62%;font-size:14px;font-weight:600;line-height:20px;text-overflow:ellipsis;white-space:nowrap}
.cs-conversation-lineage{flex:none;color:var(--color-ink-4);font-size:11.5px}
.cs-conversation-preset{flex:none;padding:1px 8px;border:1px solid var(--color-stroke-1);border-radius:999px;color:var(--color-ink-3);font-size:11px;line-height:17px}
.cs-conv-head-tools{display:inline-flex;align-items:center;gap:2px;margin-left:auto}
.cs-conversation-tabs{display:flex;flex:0 0 100%;min-width:0;align-items:center;gap:10px;margin-top:6px;padding:0 2px 10px}
.cs-conversation-segments{display:inline-flex;min-width:0;max-width:100%;align-items:center;gap:2px;padding:3px;border:1px solid var(--color-stroke-1);border-radius:11px;background:color-mix(in srgb,var(--color-surface-2) 70%,transparent);box-shadow:0 1px 3px var(--color-shadow);overflow-x:auto;scrollbar-width:none}
.cs-conversation-segments::-webkit-scrollbar{display:none}
.cs-conversation-segments button{position:relative;display:inline-flex;flex:none;align-items:center;padding:5px 10px;border:0;border-radius:8px;background:transparent;color:var(--color-ink-3);font-size:12px;font-weight:500;line-height:16px;white-space:nowrap;transition:color .16s,background .16s,box-shadow .16s}
.cs-conversation-segments button:hover{color:var(--color-ink-1);background:color-mix(in srgb,var(--color-surface-0) 55%,transparent)}
.cs-conversation-segments button.active{background:var(--color-surface-1-solid);color:var(--color-accent-ink);box-shadow:0 1px 4px var(--color-shadow),inset 0 0 0 1px color-mix(in srgb,var(--color-accent) 34%,var(--color-stroke-1))}
.cs-conversation-segments button.active::before{width:5px;height:5px;margin-right:5px;border-radius:50%;background:var(--color-accent);box-shadow:0 0 6px 1px rgba(67,215,239,.6);content:''}
.cs-message-list{position:relative;display:flex;min-height:0;flex-direction:column;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;padding:16px max(18px,calc((100% - clamp(560px,72%,840px)) / 2))}
.cs-message-list.is-wide{padding-left:16px;padding-right:16px}
.cs-message-list::-webkit-scrollbar{width:7px}
.cs-message-list::-webkit-scrollbar-thumb{background:var(--color-stroke-2);border-radius:4px}
.cs-message-column{display:flex;min-width:0;flex:1 0 auto;flex-direction:column}
.cs-message-empty{display:grid;flex:1;place-items:center;color:var(--color-ink-3);font-size:13px;padding:40px 0}
.cs-message-row{min-width:0}
.cs-message-row + .cs-message-row{margin-top:10px}
.cs-message-row:not(.is-user) + .cs-message-row:not(.is-user){margin-top:6px}
.cs-message-row.is-user{display:flex;justify-content:flex-end;margin-top:18px}
.cs-user-stack{display:flex;max-width:min(78%,620px);flex-direction:column;align-items:flex-end;gap:5px}
.cs-user-bubble{max-width:100%;padding:9px 14px;border:1px solid color-mix(in srgb,var(--color-accent) 24%,var(--color-stroke-1));border-radius:18px 18px 5px 18px;background:color-mix(in srgb,var(--color-accent) 11%,var(--color-bubble));color:var(--color-ink-1);font-size:14px;line-height:1.7;white-space:pre-wrap;word-break:break-word;box-shadow:0 6px 18px rgba(4,10,26,.18)}
.cs-message-actions{display:flex;align-items:center;gap:6px;margin-top:4px;color:var(--color-ink-4);font-size:11px}
.cs-message-actions button{display:grid;width:24px;height:24px;place-items:center;border:0;border-radius:8px;background:transparent;color:var(--color-ink-3);opacity:.55;transition:opacity .15s,background .15s}
.cs-message-row:hover .cs-message-actions button{opacity:1}
.cs-message-actions button:hover{background:var(--color-surface-2);color:var(--color-ink-1)}
.cs-assistant-message{min-width:0;max-width:100%}
.cs-reasoning{margin:0}
.cs-reasoning summary{position:relative;display:flex;min-width:0;height:26px;align-items:center;overflow:hidden;cursor:pointer;list-style:none}
.cs-reasoning summary::-webkit-details-marker{display:none}
.cs-reasoning-lead{display:inline-flex;width:18px;height:18px;flex:none;align-items:center;justify-content:center;margin-right:6px;border-radius:6px;background:var(--color-accent-soft);color:var(--color-accent-ink)}
.cs-reasoning-title{flex:none;color:var(--color-ink-2);font-size:12.5px;line-height:24px}
.cs-flow-sep{width:2px;height:2px;flex:none;margin:0 8px;border-radius:1px;background:var(--color-ink-4)}
.cs-reasoning-summary{min-width:0;flex:1;overflow:hidden;color:var(--color-ink-3);font-size:12.5px;line-height:20px;text-overflow:ellipsis;white-space:nowrap}
.cs-reasoning[open] .cs-reasoning-caret{transform:rotate(180deg)}
.cs-reasoning-caret{flex:none;margin-left:6px;color:var(--color-ink-4);transition:transform .15s var(--ease-out)}
.cs-reasoning p{margin:0;padding:5px 0 6px 24px;color:var(--color-ink-3);font-size:12.5px;line-height:1.75;white-space:pre-wrap;word-break:break-word}
.cs-reasoning.running .cs-reasoning-summary{background:linear-gradient(90deg,transparent,var(--color-surface-3),transparent);background-size:300px 100%;background-repeat:no-repeat;animation:cs-shimmer 2.4s linear infinite}
.cs-flow-row{position:relative;display:flex;min-width:0;align-items:center;height:26px;overflow:hidden;color:var(--color-ink-3);font-size:12.5px;line-height:24px;cursor:pointer;list-style:none}
.cs-flow-row::-webkit-details-marker{display:none}
.cs-flow-lead{display:inline-flex;width:18px;height:18px;flex:none;align-items:center;justify-content:center;margin-right:6px;border-radius:6px;background:var(--color-surface-2);color:var(--color-ink-2)}
.cs-flow-title{min-width:0;flex:0 1 auto;overflow:hidden;color:var(--color-ink-2);font-size:12.5px;font-weight:550;line-height:24px;text-overflow:ellipsis;white-space:nowrap}
.cs-flow-summary{min-width:0;flex:1 1 auto;overflow:hidden;color:var(--color-ink-3);font-family:var(--font-mono);font-size:11.5px;line-height:24px;text-overflow:ellipsis;white-space:nowrap}
.cs-flow-row[data-state="done"] .cs-flow-lead{background:rgba(84,213,173,.13);color:var(--color-ok)}
.cs-flow-row[data-state="error"] .cs-flow-lead{background:var(--color-danger-soft);color:var(--color-danger)}
.cs-flow-row[data-state="error"] .cs-flow-summary{color:var(--color-danger)}
.cs-flow-details[open] .cs-reasoning-caret{transform:rotate(180deg)}
.cs-flow-details pre{max-height:min(42dvh,340px);overflow:auto;margin:4px 0 6px 24px;padding:10px 12px;border:1px solid var(--color-stroke-1);border-radius:10px;background:var(--color-surface-0);color:var(--color-ink-2);font:11.5px/1.65 var(--font-mono);white-space:pre-wrap;overflow-wrap:anywhere}
.cs-flow-details pre.result{margin-top:0;border-style:dashed}
.cs-assistant-text{overflow-wrap:anywhere;color:var(--color-ink-1);font-size:14px;line-height:1.75}
.cs-assistant-text > :first-child{margin-top:0}
.cs-assistant-text > :last-child{margin-bottom:0}
.cs-paragraph{margin:9px 0;white-space:pre-wrap}
.cs-heading{font-weight:650;letter-spacing:-.005em}
.cs-assistant-text h1.cs-heading{margin:18px 0 8px;font-size:20px;line-height:28px}
.cs-assistant-text h2.cs-heading{margin:18px 0 8px;font-size:17.5px;line-height:26px}
.cs-assistant-text h3.cs-heading{margin:16px 0 6px;font-size:15px;line-height:23px}
.cs-assistant-text h4.cs-heading{margin:14px 0 6px;font-size:14px;line-height:22px}
.cs-list{margin:8px 0;padding-left:20px}
.cs-list li{line-height:1.75}
.cs-list li:not(:first-child){margin-top:4px}
.cs-list li::marker{color:var(--color-ink-3)}
.cs-inline-code{padding:1px 5px;border:.5px solid var(--color-stroke-2);border-radius:6px;background:var(--color-surface-2);font-family:var(--font-mono);font-size:.86em;color:#9fe3f5}
.csx-root[data-theme="light"] .cs-inline-code{color:#0f6f96}
.cs-code-block{margin:11px 0;overflow-x:auto;padding:12px 14px;border:1px solid var(--color-stroke-1);border-radius:11px;background:var(--color-surface-0);font-family:var(--font-mono);font-size:12px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere;color:#cfe0fb}
.cs-code-head{display:flex;align-items:center;justify-content:space-between;margin:12px 0 0;padding:6px 12px;border:1px solid var(--color-stroke-1);border-bottom:0;border-radius:11px 11px 0 0;background:var(--color-surface-2);color:var(--color-ink-3);font-size:11px;font-family:var(--font-mono)}
.cs-code-head + .cs-code-block{margin-top:0;border-radius:0 0 11px 11px}
.cs-assistant-text strong{font-weight:650;color:var(--color-ink-1)}
.cs-assistant-text em{color:var(--color-ink-2)}
.cs-assistant-text a{color:var(--color-accent-ink);font-weight:500;text-decoration:underline dotted;text-underline-offset:3px}
.cs-md-table{margin:11px 0;display:block;max-width:100%;overflow-x:auto;border-collapse:collapse;font-size:12.5px;line-height:1.65}
.cs-md-table th,.cs-md-table td{padding:7px 11px;border:1px solid var(--color-stroke-1);text-align:left;white-space:nowrap}
.cs-md-table th{background:var(--color-surface-2);font-weight:600}
.cs-md-blockquote{margin:10px 0;padding:2px 0 2px 12px;border-left:2px solid var(--color-accent);color:var(--color-ink-2)}
.cs-turn-status{display:flex;align-items:center;gap:8px;height:28px;margin-top:8px;color:var(--color-ink-2);font-size:13px;white-space:nowrap}
.cs-turn-status-text{background:linear-gradient(90deg,var(--color-ink-3) 0%,var(--color-ink-1) 50%,var(--color-ink-3) 100%);background-size:200% 100%;background-clip:text;-webkit-background-clip:text;color:transparent;animation:cs-turn-shimmer 1.8s linear infinite}
.cs-typing-dots{display:inline-flex;gap:3px;margin-left:5px;vertical-align:middle}
.cs-typing-dots i{width:4px;height:4px;border-radius:50%;background:var(--color-accent);animation:cs-bounce 1.2s infinite}
.cs-typing-dots i:nth-child(2){animation-delay:.15s}.cs-typing-dots i:nth-child(3){animation-delay:.3s}
.cs-status-banner{display:flex;align-items:flex-start;gap:8px;margin:10px 0;padding:9px 12px;border:1px solid rgba(240,179,94,.35);border-radius:11px;background:rgba(240,179,94,.1);color:#f5c98a;font-size:12.5px;line-height:1.6}
.cs-status-banner strong{flex:none;color:#ffd39a}
.cs-message-row.is-status{padding:9px 12px;border:1px solid var(--color-stroke-1);border-radius:10px;background:var(--color-surface-2);color:var(--color-ink-2);font-size:12.5px;line-height:1.6}
.cs-conversation-footer{position:relative;padding:8px max(18px,calc((100% - clamp(560px,72%,840px)) / 2)) 10px;background:linear-gradient(to top,var(--color-surface-1-solid) 72%,transparent)}
.cs-conversation-composer{position:relative;overflow:visible;border:1px solid var(--color-stroke-2);border-radius:20px;background:var(--color-surface-1-solid);box-shadow:0 5px 22px var(--color-shadow);transition:border-color .18s,box-shadow .18s}
.cs-conversation-composer:focus-within{border-color:var(--color-accent-line);box-shadow:0 0 0 3px var(--color-accent-soft)}
.cs-conversation-composer textarea{display:block;width:100%;min-height:62px;max-height:190px;resize:none;padding:11px 14px 4px;border:0;outline:0;background:transparent;color:var(--color-ink-1);font-size:13.5px;line-height:1.65}
.cs-conversation-composer textarea::placeholder{color:var(--color-ink-4)}
.cs-conversation-composer-row{display:flex;min-width:0;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 10px;padding:2px 8px 7px}
.cs-conversation-left,.cs-conversation-right{display:flex;min-width:0;align-items:center;gap:4px}
.cs-fresh-chat{display:inline-flex;align-items:center;gap:5px;height:27px;padding:0 9px;border:1px solid var(--color-accent-line);border-radius:9px;background:var(--color-accent-soft);color:var(--color-accent-ink);font-size:12px;white-space:nowrap}
.cs-fresh-chat:hover{border-color:var(--color-accent)}
.cs-conversation-stats{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px;margin-top:6px;color:var(--color-ink-4);font-size:10.5px;font-family:var(--font-mono)}
.cs-send-pulse{animation:cs-send-pulse 2.8s var(--ease-out) infinite}
@keyframes cs-send-pulse{0%{box-shadow:0 3px 12px rgba(75,160,255,.4),0 0 0 0 rgba(67,215,239,.4)}70%{box-shadow:0 3px 12px rgba(75,160,255,.4),0 0 0 9px transparent}100%{box-shadow:0 3px 12px rgba(75,160,255,.4),0 0 0 0 transparent}}
@keyframes cs-shimmer{0%{background-position:-300px 0}100%{background-position:300px 0}}
@keyframes cs-turn-shimmer{from{background-position:100% 0}to{background-position:-100% 0}}
@keyframes cs-bounce{0%,80%,100%{transform:translateY(0);opacity:.35}40%{transform:translateY(-3px);opacity:1}}
@keyframes cs-pulse{0%,100%{opacity:1}50%{opacity:.45}}
@keyframes cs-fade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
`
    const CSS2 = `
/* ---------- right dock ---------- */
.cs-dock{position:relative;display:flex;height:100%;min-height:0;flex-direction:column;border-left:.5px solid var(--color-border-l3);background:var(--color-surface-0);overflow:hidden}
.csx-root[data-theme="light"] .cs-dock{background:var(--color-surface-0)}
.cs-dock-nav{display:flex;flex:none;align-items:center;gap:3px;margin:10px 12px 0;padding:3px;border:1px solid var(--color-stroke-1);border-radius:11px;background:var(--color-surface-2)}
.cs-dock-nav button{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:5px;height:28px;padding:0 8px;border:0;border-radius:8px;background:transparent;color:var(--color-ink-3);font-size:12px;font-weight:500;white-space:nowrap;transition:background .15s,color .15s,box-shadow .15s}
.cs-dock-nav button:hover{color:var(--color-ink-1)}
.cs-dock-nav button.on{background:var(--color-surface-1-solid);color:var(--color-accent-ink);box-shadow:0 1px 4px var(--color-shadow),inset 0 0 0 1px rgba(67,215,239,.24)}
.cs-dock-body{display:flex;flex:1;min-height:0;flex-direction:column;overflow:hidden}
.monitor{min-height:0;flex:1;overflow-y:auto;padding:12px 14px 16px;color:var(--color-ink-2);font-size:12.5px;overflow-wrap:anywhere}
.monitor::-webkit-scrollbar{width:5px}
.monitor::-webkit-scrollbar-thumb{background:var(--color-stroke-2);border-radius:4px}
.monitor .pick,.monitor header,.monitor h4,.monitor nav,.monitor .counts{display:flex;align-items:center;gap:8px}
.monitor .pick{padding:8px 10px;border:1px solid var(--color-stroke-1);border-radius:10px;background:var(--color-surface-2)}
.monitor .pick svg{color:var(--color-accent-ink);flex:none}
.monitor .pick select{min-width:0;flex:1;background:transparent;border:0;outline:none;color:var(--color-ink-1);font-size:12.5px;cursor:pointer}
.monitor .pick option{background:var(--color-surface-1-solid);color:var(--color-ink-1)}
.monitor header{justify-content:space-between;margin:15px 2px 8px;gap:8px}
.monitor header strong{min-width:0;overflow:hidden;color:var(--color-ink-1);font-size:13.5px;font-weight:600;text-overflow:ellipsis;white-space:nowrap}
.monitor header span{flex:none;color:var(--color-accent-ink);font-size:11.5px;white-space:nowrap}
.monitor .swap{margin:0 0 8px}
.monitor .swap button{display:inline-flex;align-items:center;gap:4px;padding:5px 9px;border-radius:8px;font-size:11.5px;color:var(--color-accent-ink);background:var(--color-accent-soft);border:1px solid var(--color-accent-line)}
.monitor .progress{margin:10px 0;padding:9px 11px;border:1px solid var(--color-stroke-1);border-radius:10px;background:var(--color-surface-2)}
.monitor .progress header{margin:0 0 4px}
.monitor .progress code{color:var(--color-accent-ink);font-family:var(--font-mono);font-size:11px}
.monitor progress{accent-color:var(--color-accent);width:100%;height:5px;margin:6px 0 2px}
.monitor .progress p{margin:2px 0 0;font-size:11.5px;color:var(--color-ink-3)}
.monitor nav{margin:12px 0 10px;padding-bottom:8px;border-bottom:1px solid var(--color-stroke-1);gap:3px}
.monitor nav button{flex:1;display:inline-flex;align-items:center;justify-content:center;padding:6px 2px;border:0;border-radius:8px;background:transparent;color:var(--color-ink-3);font-size:12px}
.monitor nav button:hover{color:var(--color-ink-1);background:var(--color-interactive-hover)}
.monitor nav button.on{color:var(--color-accent-ink);background:var(--color-accent-soft);font-weight:600;box-shadow:inset 0 0 0 1px rgba(67,215,239,.25)}
.monitor h4{display:flex;align-items:center;gap:6px;margin:18px 2px 10px;color:var(--color-ink-1);font-size:13px;font-weight:600}
.monitor h4 svg{color:var(--color-accent-ink)}
.monitor .warn{color:var(--color-danger);margin:8px 2px;font-size:12px}
.monitor .scope{position:relative;max-width:252px;margin:18px auto 4px;text-align:center;background:radial-gradient(circle,rgba(67,215,239,.13),transparent 65%)}
.monitor .scope svg{display:block;width:100%;color:var(--color-accent);filter:drop-shadow(0 0 8px rgba(67,215,239,.25))}
.monitor .scope > div{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:11.5px;color:var(--color-ink-3);white-space:nowrap}
.monitor .scope b{display:block;color:var(--color-ink-1);font:500 38px/1.15 var(--font-mono);letter-spacing:-.02em}
.monitor .scan{transform-origin:130px 100px}
.monitor .counts{justify-content:space-around;padding:10px 0 16px;border-bottom:1px solid var(--color-stroke-1);text-align:center;font-size:11.5px;color:var(--color-ink-3)}
.monitor .counts > div{display:flex;flex-direction:column;gap:2px;align-items:center}
.monitor .counts b{display:block;color:var(--color-ink-1);font:500 19px/1.3 var(--font-mono)}
.monitor .task{display:flex;width:100%;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;padding:8px 10px;border:1px solid var(--color-stroke-1);border-radius:9px;background:var(--color-surface-1);color:var(--color-ink-2);font-size:12px;text-align:left}
.monitor .task:hover{border-color:var(--color-accent-line);color:var(--color-accent-ink);background:var(--color-accent-soft)}
.monitor .task span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.monitor .task small{flex:none;padding:1px 6px;border-radius:999px;background:var(--color-surface-2);color:var(--color-ink-3);font-size:10px}
.monitor .empty{margin:0;padding:20px 10px;border:1px dashed var(--color-stroke-2);border-radius:11px;text-align:center;color:var(--color-ink-3);font-size:12px;line-height:1.8}
.monitor details{padding:8px 2px;border-bottom:1px solid var(--color-stroke-1)}
.monitor summary{cursor:pointer;color:var(--color-ink-3);font-size:11px;list-style:none}
.monitor summary::-webkit-details-marker{display:none}
.monitor details div{margin-top:5px;color:var(--color-ink-2);font-size:12px;line-height:1.65;white-space:pre-wrap;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.monitor details[open] div{display:block;-webkit-line-clamp:unset}
.monitor .monitor-empty{color:var(--color-ink-3);font-size:12px;padding:6px 2px}
.monitor .mini-result{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;padding:8px 10px;border:1px solid var(--color-stroke-1);border-radius:10px;background:var(--color-surface-1);font-size:12px}
.monitor .mini-result b{font-family:var(--font-mono);color:var(--color-accent-ink)}
.monitor .mini-result small{color:var(--color-ink-3);font-size:10.5px}
.monitor .comp-net{margin:4px 0 6px;padding:6px;border:1px solid var(--color-stroke-1);border-radius:12px;background:radial-gradient(circle at 50% 45%,rgba(67,215,239,.09),transparent 70%),var(--color-surface-1)}
.monitor .comp-net svg{display:block;width:100%;height:auto}

/* dock: plugins list */
.cs-dock-plugins{padding:12px 12px 16px;overflow-y:auto;flex:1}
.cs-dock-plugins p.plug-tip{margin:2px 4px 10px;color:var(--color-ink-3);font-size:11.5px;line-height:1.7}
.cs-plugin-card{display:flex;width:100%;align-items:center;gap:10px;margin-bottom:8px;padding:10px 10px;border:1px solid var(--color-stroke-1);border-radius:12px;background:var(--color-surface-1);color:var(--color-ink-1);text-align:left;transition:border-color .16s,transform .16s,background .16s}
.cs-plugin-card:hover{border-color:var(--color-accent-line);background:var(--color-accent-soft);transform:translateY(-1px)}
.cs-plugin-ico{display:grid;width:34px;height:34px;flex:none;place-items:center;border-radius:10px;background:linear-gradient(145deg,rgba(103,146,255,.24),rgba(67,215,239,.12));border:1px solid rgba(120,170,255,.28);color:#8fdcf5}
.cs-plugin-card.is-tasks .cs-plugin-ico{color:#b3a2ff;background:linear-gradient(145deg,rgba(150,120,255,.22),rgba(120,90,240,.1));border-color:rgba(175,150,255,.3)}
.cs-plugin-card.is-results .cs-plugin-ico{color:#72e0c0;background:linear-gradient(145deg,rgba(64,200,160,.2),rgba(40,150,140,.1));border-color:rgba(84,213,173,.3)}
.cs-plugin-card.is-network .cs-plugin-ico{color:#7fd2ff;background:linear-gradient(145deg,rgba(80,170,255,.22),rgba(70,120,240,.1));border-color:rgba(89,203,255,.3)}
.cs-plugin-copy{display:flex;min-width:0;flex:1;flex-direction:column;gap:2px}
.cs-plugin-copy strong{font-size:12.5px;font-weight:600;display:flex;align-items:center;gap:5px}
.cs-plugin-copy small{color:var(--color-ink-3);font-size:11px;line-height:1.55;overflow-wrap:anywhere}
.cs-plugin-card > svg{flex:none;color:var(--color-ink-4)}
.cs-plugin-count{padding:0 6px;border-radius:999px;background:var(--color-accent-soft);color:var(--color-accent-ink);font-size:10px;font-weight:600;line-height:16px}

/* ---------- generic page & controls ---------- */
.cs-view{flex:1;min-height:0;overflow-y:auto;padding:0 0 30px}
.cs-view::-webkit-scrollbar{width:7px}
.cs-view::-webkit-scrollbar-thumb{background:var(--color-stroke-2);border-radius:4px}
.cs-page{width:100%;max-width:1120px;margin:0 auto;padding:4px 24px 24px}
.cs-page-head{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:10px;margin:4px 0 14px}
.cs-page-head h2{margin:0;font-size:19px;font-weight:650;letter-spacing:-.01em}
.cs-page-head p{margin:4px 0 0;color:var(--color-ink-3);font-size:12px;line-height:1.6}
.cs-page-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.cs-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:32px;padding:0 12px;border:1px solid var(--color-stroke-2);border-radius:9px;background:var(--color-surface-2);color:var(--color-ink-1);font-size:12.5px;font-weight:500;white-space:nowrap;transition:border-color .15s,background .15s,transform .15s,opacity .15s}
.cs-btn:hover:not(:disabled){border-color:var(--color-accent-line);background:var(--color-accent-soft);color:var(--color-accent-ink)}
.cs-btn:disabled{opacity:.45;cursor:default}
.cs-btn-sm{height:27px;padding:0 9px;border-radius:8px;font-size:11.5px}
.cs-btn-primary{border-color:transparent;background:linear-gradient(135deg,#86aaff,#4bd3ea);color:#041322;font-weight:650;box-shadow:0 4px 14px rgba(75,160,255,.32)}
.cs-btn-primary:hover:not(:disabled){background:linear-gradient(135deg,#95b5ff,#5cdaf0);color:#041322;border-color:transparent;transform:translateY(-1px)}
.cs-btn-danger{border-color:rgba(255,114,136,.4);background:var(--color-danger-soft);color:var(--color-danger)}
.cs-btn-danger:hover:not(:disabled){border-color:var(--color-danger);background:rgba(255,114,136,.2);color:#ff9aaa}
.cs-btn-ghost{border-color:transparent;background:transparent;color:var(--color-ink-3)}
.cs-btn-ghost:hover:not(:disabled){background:var(--color-interactive-hover);color:var(--color-ink-1);border-color:transparent}
.cs-card{padding:14px 16px;border:1px solid var(--color-stroke-1);border-radius:13px;background:var(--color-surface-1);backdrop-filter:blur(16px);box-shadow:0 1px 2px var(--color-shadow),0 10px 26px var(--color-shadow)}
.cs-card h3{margin:0 0 10px;font-size:13.5px;font-weight:600;display:flex;align-items:center;gap:6px}
.cs-card h3 svg{color:var(--color-accent-ink)}
.cs-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.cs-field > span{display:inline-flex;align-items:center;gap:4px;color:var(--color-ink-3);font-size:11px;line-height:1.4;white-space:nowrap}
.cs-field > span em{color:var(--color-accent-ink);font-style:normal}
.cs-input,.cs-select,.cs-textarea{width:100%;height:34px;padding:0 10px;border:1px solid var(--color-stroke-2);border-radius:9px;background:var(--color-surface-2);color:var(--color-ink-1);font-size:12.5px;outline:none;transition:border-color .15s,box-shadow .15s}
.cs-textarea{height:auto;padding:8px 10px;line-height:1.6;resize:vertical;min-height:58px}
.cs-input:focus,.cs-select:focus,.cs-textarea:focus{border-color:var(--color-accent-line);box-shadow:0 0 0 2px var(--color-accent-soft)}
.cs-input::placeholder,.cs-textarea::placeholder{color:var(--color-ink-4)}
.cs-select option{background:var(--color-surface-1-solid);color:var(--color-ink-1)}
.cs-form-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;align-items:end}
.cs-form-grid.cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.cs-form-actions{display:flex;align-items:center;gap:8px;margin-top:12px}
.cs-chip{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;border:1px solid var(--color-stroke-1);background:var(--color-surface-2);color:var(--color-ink-2);font-size:10.5px;line-height:16px;white-space:nowrap}
.cs-chip-dot{width:6px;height:6px;border-radius:50%;background:currentColor;flex:none}
.cs-chip.role-explorer{color:var(--role-explorer);border-color:rgba(89,203,255,.3);background:var(--role-explorer-soft)}
.cs-chip.role-worker{color:var(--role-worker);border-color:rgba(175,150,255,.32);background:var(--role-worker-soft)}
.cs-chip.role-validator{color:var(--role-validator);border-color:rgba(84,213,173,.3);background:var(--role-validator-soft)}
.cs-chip.role-lead{color:var(--color-accent-ink);border-color:var(--color-accent-line);background:var(--color-accent-soft)}
.cs-status-chip.queued{color:var(--color-ink-3)}
.cs-status-chip.running{color:var(--color-accent-ink);border-color:var(--color-accent-line);background:var(--color-accent-soft)}
.cs-status-chip.running .cs-chip-dot{animation:cs-pulse 1.6s infinite}
.cs-status-chip.blocked{color:var(--color-warn);border-color:rgba(240,179,94,.35);background:rgba(240,179,94,.1)}
.cs-status-chip.done{color:var(--color-ok);border-color:rgba(84,213,173,.3);background:rgba(84,213,173,.1)}
.cs-status-chip.cancelled{color:var(--color-ink-4)}
.cs-prio{padding:1px 6px;border-radius:6px;font-size:10px;border:1px solid var(--color-stroke-1);color:var(--color-ink-3)}
.cs-prio.high{color:#ff9cae;border-color:rgba(255,114,136,.35);background:var(--color-danger-soft)}
.cs-prio.low{color:var(--color-ink-4)}
.cs-empty{padding:26px 14px;border:1px dashed var(--color-stroke-2);border-radius:12px;color:var(--color-ink-3);font-size:12.5px;text-align:center;line-height:1.8}
.cs-toast{position:absolute;left:50%;bottom:24px;z-index:80;display:flex;align-items:center;gap:8px;max-width:80%;padding:9px 15px;border:1px solid var(--color-accent-line);border-radius:999px;background:var(--color-surface-1-solid);color:var(--color-ink-1);font-size:12.5px;box-shadow:0 12px 34px var(--color-shadow-strong);transform:translateX(-50%);animation:cs-fade .22s var(--ease-out) both}
.cs-toast.err{border-color:rgba(255,114,136,.5);color:#ffb3bf}
.cs-toast svg{flex:none;color:var(--color-accent-ink)}
.cs-toast.err svg{color:var(--color-danger)}

/* ---------- tasks board ---------- */
.cs-stats-row{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin-bottom:12px}
.cs-stat{padding:10px 12px;border:1px solid var(--color-stroke-1);border-radius:12px;background:var(--color-surface-1)}
.cs-stat span{display:flex;align-items:center;gap:5px;color:var(--color-ink-3);font-size:11px}
.cs-stat b{display:block;margin-top:3px;font:600 21px/1.25 var(--font-mono);color:var(--color-ink-1)}
.cs-stat.is-run b{color:var(--color-accent-ink)}
.cs-stat.is-done b{color:var(--color-ok)}
.cs-board{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:11px;align-items:start;margin-top:12px}
.cs-col{padding:10px;border:1px solid var(--color-stroke-1);border-radius:14px;background:rgba(12,22,41,.5)}
.csx-root[data-theme="light"] .cs-col{background:rgba(240,246,254,.7)}
.cs-col-head{display:flex;align-items:center;justify-content:space-between;padding:2px 4px 8px;color:var(--color-ink-2);font-size:12.5px;font-weight:600}
.cs-col-head small{color:var(--color-ink-4);font-family:var(--font-mono);font-size:11px;font-weight:400}
.cs-task{margin-bottom:8px;padding:11px 11px 9px;border:1px solid var(--color-stroke-1);border-radius:12px;background:var(--color-surface-1);box-shadow:0 6px 16px rgba(2,8,22,.16);animation:cs-fade .28s var(--ease-out) both}
.cs-task.is-running{border-color:rgba(67,215,239,.36);box-shadow:0 0 0 1px rgba(67,215,239,.1),0 8px 20px rgba(2,8,22,.22)}
.cs-task.is-blocked{border-color:rgba(240,179,94,.36)}
.cs-task-top{display:flex;align-items:flex-start;justify-content:space-between;gap:6px}
.cs-task-title{margin:0;font-size:13px;font-weight:600;line-height:1.5;word-break:break-word}
.cs-task-meta{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-top:6px}
.cs-task-notes{margin:6px 0 0;color:var(--color-ink-3);font-size:11.5px;line-height:1.6;word-break:break-word}
.cs-task-time{margin-top:5px;color:var(--color-ink-4);font-size:10.5px;font-family:var(--font-mono)}
.cs-task-actions{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px;padding-top:8px;border-top:1px dashed var(--color-stroke-1)}
.cs-session-link{display:inline-flex;max-width:100%;align-items:center;gap:4px;margin-top:6px;padding:2px 7px;border:1px solid var(--color-stroke-1);border-radius:7px;background:var(--color-surface-2);color:var(--color-ink-2);font-size:10.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-session-link:hover{color:var(--color-accent-ink);border-color:var(--color-accent-line)}

/* ---------- results ---------- */
.cs-results-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(236px,1fr));gap:10px;margin-top:10px}
.cs-result{display:flex;flex-direction:column;gap:9px;padding:12px 13px;border:1px solid var(--color-stroke-1);border-radius:13px;background:var(--color-surface-1);box-shadow:0 6px 18px var(--color-shadow);animation:cs-fade .28s var(--ease-out) both}
.cs-result.is-verified{border-color:rgba(84,213,173,.4)}
.cs-result-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.cs-result-head > div{min-width:0}
.cs-result-name{font-size:13px;font-weight:600;line-height:1.45;word-break:break-word}
.cs-result-meta{margin-top:3px;color:var(--color-ink-4);font-size:10.5px;line-height:1.5;word-break:break-word}
.cs-result-note{color:var(--color-ink-3);font-size:11.5px;line-height:1.6;word-break:break-word}
.cs-result-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;padding:8px 9px;border:1px solid var(--color-stroke-1);border-radius:10px;background:var(--color-surface-2)}
.cs-metric{display:flex;flex-direction:column;gap:2px;min-width:0}
.cs-metric span{color:var(--color-ink-4);font-size:10px}
.cs-metric b{overflow:hidden;font:600 13px/1.35 var(--font-mono);white-space:nowrap;text-overflow:ellipsis}
.cs-delta-up{color:var(--color-ok)}.cs-delta-down{color:var(--color-danger)}.cs-delta-flat{color:var(--color-ink-2)}
.cs-result-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;padding-top:7px;border-top:1px dashed var(--color-stroke-1)}

/* ---------- conversation sub tabs ---------- */
.cs-sub{display:flex;flex-direction:column;gap:10px;min-width:0}
.cs-traj-toolbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.cs-traj-stats{display:flex;flex-wrap:wrap;gap:8px;color:var(--color-ink-3);font-size:12px}
.cs-traj-search{height:30px;min-width:170px;padding:0 10px;border:1px solid var(--color-stroke-1);border-radius:8px;background:var(--color-surface-1);color:var(--color-ink-1);font-size:12px;outline:none}
.cs-traj-search:focus{border-color:var(--color-accent-line)}
.cs-traj-overview{display:flex;height:28px;overflow:hidden;border:1px solid var(--color-stroke-1);border-radius:8px;background:var(--color-surface-1)}
.cs-traj-seg{display:flex;min-width:38px;align-items:center;justify-content:center;overflow:hidden;color:var(--color-ink-2);font-size:10px;white-space:nowrap}
.cs-traj-seg.is-user{background:rgba(67,215,239,.18)}.cs-traj-seg.is-assistant{background:rgba(84,213,173,.16)}.cs-traj-seg.is-reasoning{background:rgba(240,179,94,.15)}.cs-traj-seg.is-tool{background:rgba(120,140,255,.18)}
.cs-traj-table{display:grid;gap:3px;padding:8px;border:1px solid var(--color-stroke-1);border-radius:11px;background:var(--color-surface-1)}
.cs-traj-head,.cs-traj-row{display:grid;grid-template-columns:44px 52px 34px minmax(90px,1.1fr) minmax(120px,2fr) 58px;gap:8px;align-items:center;width:100%;text-align:left;font-size:12px}
.cs-traj-head{padding:4px 6px;color:var(--color-ink-4);font-size:11px}
.cs-traj-row{padding:6px;border:0;border-radius:8px;background:transparent;color:var(--color-ink-2);cursor:pointer}
.cs-traj-row:hover,.cs-traj-row.open{background:var(--color-surface-2)}
.cs-traj-kind{font-weight:600}
.cs-traj-row.is-user .cs-traj-kind{color:var(--color-accent-ink)}
.cs-traj-row.is-assistant .cs-traj-kind{color:var(--color-ok)}
.cs-traj-row.is-reasoning .cs-traj-kind{color:var(--color-warn)}
.cs-traj-row.is-tool .cs-traj-kind{color:var(--role-explorer)}
.cs-traj-title,.cs-traj-summary{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-traj-summary{color:var(--color-ink-4)}
.cs-traj-row.err .cs-traj-kind{color:var(--color-danger)}
.cs-traj-detail{max-height:240px;overflow:auto;margin:0;white-space:pre-wrap;word-break:break-word;color:var(--color-ink-2);font:11.5px/1.6 var(--font-mono)}
.cs-traj-inspector{padding:10px 12px;border:1px solid var(--color-stroke-1);border-radius:11px;background:var(--color-surface-1)}
.cs-traj-inspector header{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-size:12.5px}
.cs-traj-inspector header button{border:0;background:transparent;color:var(--color-ink-3);font-size:16px;line-height:1}
.cs-traj-inspector dl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:0 0 8px}
.cs-traj-inspector dt{color:var(--color-ink-4);font-size:11px}
.cs-traj-inspector dd{margin:0;font-size:12px}
.cs-sub-empty{padding:22px 14px;border:1px dashed var(--color-stroke-2);border-radius:12px;color:var(--color-ink-3);font-size:12.5px;text-align:center;line-height:1.7}
.cs-ctx-runtime{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:8px}
.cs-ctx-runtime article{display:grid;gap:2px;padding:8px 10px;border:1px solid var(--color-stroke-1);border-radius:10px;background:var(--color-surface-1)}
.cs-ctx-runtime span{color:var(--color-ink-4);font-size:10.5px}
.cs-ctx-runtime strong{overflow:hidden;font-size:12px;text-overflow:ellipsis;white-space:nowrap}
.cs-ctx-section h3{margin:14px 0 6px;color:var(--color-ink-1);font-size:12.5px;font-weight:650}
.cs-ctx-item,.cs-ctx-card{margin-bottom:6px;padding:8px 10px;border:1px solid var(--color-stroke-1);border-radius:10px;background:var(--color-surface-1)}
.cs-ctx-item summary,.cs-ctx-card header{display:flex;min-width:0;flex-wrap:wrap;align-items:center;gap:8px;cursor:pointer;list-style:none}
.cs-ctx-item summary::-webkit-details-marker{display:none}
.cs-ctx-sum{min-width:0;flex:1;overflow:hidden;color:var(--color-ink-2);font-size:12px;text-overflow:ellipsis;white-space:nowrap}
.cs-ctx-item p,.cs-ctx-card p{margin:8px 0 0;color:var(--color-ink-3);font-size:12px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}
.cs-ctx-card pre{max-height:180px;overflow:auto;margin:8px 0 0;color:var(--color-ink-3);font:11px/1.6 var(--font-mono);white-space:pre-wrap}
.cs-ctx-chip{display:inline-flex;padding:1px 7px;border-radius:999px;background:var(--color-surface-2);color:var(--color-ink-3);font-size:10.5px}
.cs-ctx-chip.is-reasoning{color:var(--color-warn)}
.cs-ctx-chip.is-context{color:var(--color-accent-ink)}
.cs-ctx-status{margin:0;padding:0;list-style:none;display:grid;gap:4px}
.cs-ctx-status li{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:start;padding:6px 8px;border:1px solid var(--color-stroke-1);border-radius:8px;background:var(--color-surface-1);color:var(--color-ink-2);font-size:12px}
.cs-ctx-status .mono{color:var(--color-ink-4);font:11px var(--font-mono)}
.cs-mono{font-family:var(--font-mono);font-size:11px}

/* cluster / network */
.cs-net-layout{display:grid;grid-template-columns:minmax(0,1fr) 244px;gap:10px;align-items:start}
.cs-net-stage{position:relative;overflow:hidden;border:1px solid var(--color-stroke-1);border-radius:14px;background:radial-gradient(circle at 50% 46%,rgba(67,215,239,.1),transparent 62%),radial-gradient(circle at 20% 12%,rgba(103,124,255,.12),transparent 50%),var(--color-surface-1)}
.cs-net-stage svg{display:block;width:100%;height:auto}
.cs-net-tools{position:absolute;left:10px;bottom:10px;display:flex;flex-wrap:wrap;gap:5px}
.cs-net-legend{display:flex;flex-wrap:wrap;gap:6px}
.cs-net-detail{padding:12px;border:1px solid var(--color-stroke-1);border-radius:13px;background:var(--color-surface-1);min-width:0}
.cs-net-detail h3{margin:0 0 3px;font-size:13px;font-weight:650;word-break:break-word}
.cs-net-detail p{margin:0 0 9px;color:var(--color-ink-3);font-size:11.5px;line-height:1.6}
.cs-net-detail dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin:0}
.cs-net-detail dt{color:var(--color-ink-4);font-size:10.5px}
.cs-net-detail dd{margin:1px 0 0;font-size:12px;word-break:break-word}
.cs-net-rolelist{display:grid;gap:6px;margin-top:10px}
.cs-net-role{display:flex;align-items:center;gap:8px;padding:7px 8px;border:1px solid var(--color-stroke-1);border-radius:10px;background:var(--color-surface-2);font-size:11.5px}
.cs-net-role i{display:grid;width:24px;height:24px;flex:none;place-items:center;border-radius:7px;color:#041322}
.cs-net-role span{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--color-ink-2)}
.cs-node{cursor:pointer}
.cs-node:hover .cs-node-halo{opacity:.35}
.cs-edge{transition:stroke .2s,opacity .2s}
@keyframes cs-dash{to{stroke-dashoffset:-24}}
.cs-edge-flow{animation:cs-dash 1.4s linear infinite}

/* canvas tab (messages as flow) */
.cs-canvas-row{display:flex;gap:10px;overflow-x:auto;padding:4px 2px 12px;scrollbar-width:thin}
.cs-canvas-card{flex:none;width:180px;padding:10px;border:1px solid var(--color-stroke-1);border-radius:12px;background:var(--color-surface-1)}
.cs-canvas-card.to-user{border-color:rgba(67,215,239,.3)}
.cs-canvas-card.to-assistant{border-color:rgba(84,213,173,.28)}
.cs-canvas-card header{display:flex;align-items:center;justify-content:space-between;margin-bottom:5px;color:var(--color-ink-3);font-size:10.5px}
.cs-canvas-card p{margin:0;max-height:86px;overflow:hidden;color:var(--color-ink-2);font-size:12px;line-height:1.6;white-space:pre-wrap;word-break:break-word}
.cs-canvas-card small{display:block;margin-top:6px;color:var(--color-ink-4);font-size:10px}

/* memory tab */
.cs-memory-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:9px}
.cs-mem-card{padding:11px 12px;border:1px solid var(--color-stroke-1);border-radius:12px;background:var(--color-surface-1)}
.cs-mem-card h4{display:flex;align-items:center;gap:6px;margin:0 0 7px;color:var(--color-ink-3);font-size:11px;font-weight:500}
.cs-mem-card h4 svg{color:var(--color-accent-ink)}
.cs-mem-card strong{display:block;font-size:13.5px;font-weight:600;line-height:1.5;word-break:break-word}
.cs-mem-card small{display:block;margin-top:3px;color:var(--color-ink-3);font-size:11px;line-height:1.55;word-break:break-word}

/* ---------- modals ---------- */
.cs-modal-mask{position:absolute;inset:0;z-index:60;display:flex;align-items:flex-start;justify-content:center;background:rgba(3,8,20,.62);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);animation:cs-fade .16s ease both}
.csx-root[data-theme="light"] .cs-modal-mask{background:rgba(30,50,90,.32)}
.cs-palette{display:flex;width:min(560px,92%);max-height:72%;margin-top:11vh;flex-direction:column;overflow:hidden;border:1px solid var(--color-stroke-2);border-radius:18px;background:var(--color-surface-0);box-shadow:0 24px 90px rgba(1,6,22,.55);animation:cs-fade .18s var(--ease-out) both}
.cs-palette-head{display:flex;align-items:center;gap:8px;padding:13px 15px 4px;color:var(--color-ink-2);font-size:13px}
.cs-palette-head svg{color:var(--color-accent-ink)}
.cs-palette-head button{margin-left:auto;display:grid;width:26px;height:26px;place-items:center;border:0;border-radius:50%;background:transparent;color:var(--color-ink-3)}
.cs-palette-head button:hover{background:var(--color-interactive-hover);color:var(--color-ink-1)}
.cs-palette-input{margin:8px 14px;height:38px;padding:0 11px;border:1px solid var(--color-stroke-1);border-radius:10px;background:var(--color-surface-2);color:var(--color-ink-1);font-size:13px;outline:none}
.cs-palette-input:focus{border-color:var(--color-accent-line);box-shadow:0 0 0 2px var(--color-accent-soft)}
.cs-palette-list{flex:1;min-height:0;overflow-y:auto;padding:0 8px 10px}
.cs-palette-item{display:flex;width:100%;align-items:center;gap:8px;padding:9px 10px;border:0;border-radius:9px;background:transparent;color:var(--color-ink-2);font-size:12.5px;text-align:left}
.cs-palette-item:hover,.cs-palette-item.chosen{background:var(--color-accent-soft);color:var(--color-accent-ink)}
.cs-palette-item svg{flex:none}
.cs-palette-item span{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-palette-item small{flex:none;max-width:42%;overflow:hidden;color:var(--color-ink-3);font-size:11px;text-overflow:ellipsis;white-space:nowrap}
.cs-palette-empty{padding:26px 12px;color:var(--color-ink-3);font-size:12.5px;text-align:center}
.cs-settings-modal{display:flex;width:min(760px,94%);height:min(620px,86%);margin-top:7vh;overflow:hidden;border:1px solid var(--color-stroke-2);border-radius:24px;background:var(--color-surface-0);box-shadow:0 24px 74px rgba(1,6,22,.55);animation:cs-fade .2s var(--ease-out) both}
.cs-settings-nav{display:flex;width:176px;flex:none;flex-direction:column;gap:4px;padding:20px 10px;border-right:1px solid var(--color-stroke-1);background:rgba(15,27,49,.4)}
.csx-root[data-theme="light"] .cs-settings-nav{background:rgba(230,238,250,.5)}
.cs-settings-nav h3{margin:0 8px 12px;font-size:15px;font-weight:600}
.cs-settings-nav button{display:flex;align-items:center;gap:8px;height:38px;padding:0 11px;border:0;border-radius:10px;background:transparent;color:var(--color-ink-2);font-size:13px;text-align:left}
.cs-settings-nav button:hover{background:var(--color-interactive-hover);color:var(--color-ink-1)}
.cs-settings-nav button.on{background:var(--color-interactive-active);color:var(--color-accent-ink);font-weight:600}
.cs-settings-nav button svg{flex:none}
.cs-settings-main{display:flex;min-width:0;flex:1;flex-direction:column}
.cs-settings-head{display:flex;align-items:center;justify-content:space-between;padding:16px 18px 6px 22px}
.cs-settings-head strong{font-size:14px;font-weight:600}
.cs-settings-body{flex:1;min-height:0;overflow-y:auto;padding:6px 22px 22px}
.cs-set-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:13px 0;border-bottom:1px solid var(--color-stroke-1)}
.cs-set-row:last-child{border-bottom:0}
.cs-set-row .set-copy{min-width:0}
.cs-set-row strong{display:block;font-size:13px;font-weight:550}
.cs-set-row small{display:block;margin-top:2px;color:var(--color-ink-3);font-size:11.5px;line-height:1.55;word-break:break-word}
.cs-set-ctrl{display:inline-flex;flex:none;align-items:center;gap:6px}
.cs-theme-row{display:inline-flex;gap:6px}
.cs-theme-choice{height:30px;padding:0 12px;border:1px solid var(--color-stroke-1);border-radius:15px;background:transparent;color:var(--color-ink-2);font-size:12px}
.cs-theme-choice:hover{background:var(--color-interactive-hover);color:var(--color-ink-1)}
.cs-theme-choice.on{border-color:var(--color-accent-line);background:var(--color-accent-soft);color:var(--color-accent-ink);font-weight:600}
.cs-stepper{display:inline-flex;align-items:center;gap:2px;padding:2px;border:1px solid var(--color-stroke-2);border-radius:10px;background:var(--color-surface-2)}
.cs-stepper button{display:grid;width:26px;height:26px;place-items:center;border:0;border-radius:7px;background:transparent;color:var(--color-ink-2);font-size:15px;line-height:1}
.cs-stepper button:hover:not(:disabled){background:var(--color-accent-soft);color:var(--color-accent-ink)}
.cs-stepper button:disabled{opacity:.35;cursor:default}
.cs-stepper b{min-width:26px;text-align:center;font:600 13px var(--font-mono)}
.cs-switch{position:relative;display:inline-flex;width:40px;height:22px;flex:none;border:1px solid var(--color-stroke-2);border-radius:999px;background:var(--color-surface-3);transition:background .18s,border-color .18s}
.cs-switch::after{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#cbd8f0;transition:transform .18s var(--ease-out),background .18s;content:''}
.cs-switch.on{border-color:transparent;background:linear-gradient(135deg,#6f98ff,#43d7ef)}
.cs-switch.on::after{transform:translateX(18px);background:#fff}
.cs-set-danger{color:var(--color-danger)}
.cs-set-mono{font-family:var(--font-mono);font-size:11px;color:var(--color-ink-3);word-break:break-all}

/* model menu */
.cs-model-menu{position:absolute;right:8px;bottom:46px;z-index:30;width:278px;max-height:340px;overflow-y:auto;padding:7px;border:1px solid var(--color-stroke-2);border-radius:13px;background:var(--color-surface-0);box-shadow:0 16px 40px rgba(1,6,22,.55);animation:cs-fade .15s var(--ease-out) both}
.cs-model-current{display:flex;flex-direction:column;gap:2px;padding:5px 8px 8px;margin-bottom:4px;border-bottom:1px solid var(--color-stroke-1)}
.cs-model-current small{color:var(--color-ink-4);font-size:9.5px;letter-spacing:.04em}
.cs-model-current strong{color:var(--color-ink-1);font-size:13px;font-weight:600}
.cs-model-current span{color:var(--color-ink-4);font-size:10.5px}
.cs-model-efforts-block{padding:2px 7px 4px}
.cs-model-sync-note{margin:6px 8px 2px;color:var(--color-ink-4);font-size:10.5px;line-height:1.6}
.cs-model-menu h5{margin:5px 7px 4px;color:var(--color-ink-4);font-size:10.5px;font-weight:500;letter-spacing:.04em}
.cs-model-item{display:flex;width:100%;align-items:center;justify-content:space-between;gap:8px;padding:7px 8px;border:0;border-radius:8px;background:transparent;color:var(--color-ink-2);font-size:12.5px;text-align:left}
.cs-model-item:hover{background:var(--color-interactive-hover);color:var(--color-ink-1)}
.cs-model-item.on{background:var(--color-accent-soft);color:var(--color-accent-ink);font-weight:600}
.cs-model-item small{color:var(--color-ink-4);font-size:10.5px}
.cs-model-efforts{display:flex;flex-wrap:wrap;align-items:center;gap:5px;padding:2px 7px 6px}
.cs-model-efforts-title{display:flex;width:100%;align-items:center;gap:5px;margin:1px 0 1px;color:var(--color-ink-4);font-size:9.5px;letter-spacing:.04em}
.cs-model-efforts-title::after{height:1px;flex:1;background:var(--color-stroke-1);content:''}
.cs-model-effort{display:inline-flex;height:25px;align-items:center;gap:4px;padding:0 7px;border:1px solid var(--color-stroke-1);border-radius:999px;background:transparent;color:var(--color-ink-3);font-size:11px;line-height:1;white-space:nowrap;transition:border-color .15s,background .15s,color .15s}
.cs-model-effort strong{font-weight:600}
.cs-model-effort small{color:var(--color-ink-4);font-size:9.5px}
.cs-model-effort:hover{border-color:var(--color-stroke-2);background:var(--color-interactive-hover);color:var(--color-ink-1)}
.cs-model-effort.on{border-color:var(--color-accent-line);background:var(--color-accent-soft);color:var(--color-accent-ink)}
.cs-model-effort.on small{color:var(--color-accent-ink);opacity:.78}

@container (max-width:900px){
  .cs-net-layout{grid-template-columns:minmax(0,1fr)}
  .cs-board{grid-template-columns:minmax(0,1fr)}
  .cs-stats-row{grid-template-columns:repeat(2,minmax(0,1fr))}
  .cs-traj-head,.cs-traj-row{grid-template-columns:36px 44px 28px minmax(70px,1fr) minmax(90px,1.2fr)}
  .cs-traj-head span:last-child,.cs-traj-row span:last-child{display:none}
  .cs-form-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container (max-width:700px){
  .cs-home{padding:0 20px}
  .cs-conversation-header{padding:10px 14px 0}
  .cs-message-list{padding:14px 14px}
  .cs-conversation-footer{padding:8px 14px 10px}
  .cs-page{padding:4px 14px 20px}
  .cs-form-grid,.cs-form-grid.cols-2{grid-template-columns:minmax(0,1fr)}
  .cs-traj-inspector dl{grid-template-columns:repeat(2,minmax(0,1fr))}
  .cs-settings-nav{width:56px;padding:14px 6px;align-items:center}
  .cs-settings-nav h3,.cs-settings-nav button span{display:none}
  .cs-settings-nav button{width:40px;justify-content:center;padding:0}
  .cs-welcome-title{font-size:26px}
}
@media (prefers-reduced-motion:reduce){.csx-root *{animation-duration:.001s !important;animation-iteration-count:1 !important}}
`
// __CSS_NEXT__
// ------------------------------------------------------------------
// background: swarm particles (ported from CordiSwarm SwarmParticles.vue)
// ------------------------------------------------------------------
function StarField(props) {
  const ref = useRef(null)
  useEffect(function () {
    const canvas = ref.current
    if (!canvas) return undefined
    if (props.enabled === false) { const c = canvas.getContext('2d'); if (c) c.clearRect(0, 0, canvas.width, canvas.height); return undefined }
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined
    let width = 0, height = 0, raf = 0, alive = true
    const mouse = { x: -9999, y: -9999 }
    const palette = props.theme === 'light' ? ['#2b8fe0', '#7b5ce0', '#159a76', '#169fd0'] : ['#59cbff', '#af96ff', '#54d5ad', '#43d7ef']
    const lineRGB = props.theme === 'light' ? '90,120,180' : '150,180,240'
    const particles = []
    const LINK = 128, MOUSE = 140, MAXV = 0.42
    function spawn() {
      const sp = 0.1 + Math.random() * 0.24
      const ang = Math.random() * Math.PI * 2
      return { x: Math.random() * width, y: Math.random() * height, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r: 1.2 + Math.random() * 1.8, color: palette[Math.floor(Math.random() * palette.length)] }
    }
    function hexA(hex, a) {
      const n = parseInt(hex.slice(1), 16)
      return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'
    }
    function resize() {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = Math.max(1, Math.round(rect.width)); height = Math.max(1, Math.round(rect.height))
      canvas.width = Math.floor(width * dpr); canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const target = Math.max(26, Math.min(64, Math.floor((width * height) / 26000)))
      while (particles.length < target) particles.push(spawn())
      particles.length = target
    }
    function frame() {
      if (!alive) return
      ctx.clearRect(0, 0, width, height)
      for (let i = 0; i < particles.length; i++) {
        const a = particles[i]
        for (let j = i + 1; j < particles.length; j++) {
          const b = particles[j]
          const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy
          if (d2 > LINK * LINK) continue
          const alpha = (1 - Math.sqrt(d2) / LINK) * 0.2
          ctx.strokeStyle = 'rgba(' + lineRGB + ',' + alpha + ')'
          ctx.lineWidth = 1
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke()
        }
      }
      for (const p of particles) {
        const mdx = p.x - mouse.x, mdy = p.y - mouse.y, md = Math.hypot(mdx, mdy)
        if (md < MOUSE && md > 0.01) {
          const pull = (1 - md / MOUSE) * 0.011
          p.vx -= (mdx / md) * pull; p.vy -= (mdy / md) * pull
        }
        const sp = Math.hypot(p.vx, p.vy)
        if (sp > MAXV) { p.vx = (p.vx / sp) * MAXV; p.vy = (p.vy / sp) * MAXV }
        p.x += p.vx; p.y += p.vy
        if (p.x < -20) p.x = width + 20; if (p.x > width + 20) p.x = -20
        if (p.y < -20) p.y = height + 20; if (p.y > height + 20) p.y = -20
        ctx.fillStyle = hexA(p.color, 0.65)
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill()
      }
      raf = requestAnimationFrame(frame)
    }
    function onMove(e) { const rect = canvas.getBoundingClientRect(); mouse.x = e.clientX - rect.left; mouse.y = e.clientY - rect.top }
    function onLeave() { mouse.x = -9999; mouse.y = -9999 }
    function onVis() { if (document.hidden) { cancelAnimationFrame(raf); raf = 0 } else if (!raf && alive) raf = requestAnimationFrame(frame) }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerleave', onLeave)
    document.addEventListener('visibilitychange', onVis)
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    raf = requestAnimationFrame(frame)
    if (reduced) { setTimeout(function () { cancelAnimationFrame(raf); raf = 0 }, 120) }
    return function () {
      alive = false
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerleave', onLeave)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [props.enabled, props.theme])
  return h('canvas', { ref: ref, className: 'csx-stars', 'aria-hidden': 'true' })
}

// ------------------------------------------------------------------
// markdown renderer (headings, lists, tables, code, bold/italic/code/link)
// ------------------------------------------------------------------
function renderInline(str, keyBase) {
  const out = []
  const re = /\*\*([^*]+)\*\*|`([^`]+)`|\*([^*\n]+)\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g
  let last = 0, m, k = 0
  const base = keyBase || 'i'
  while ((m = re.exec(str))) {
    if (m.index > last) out.push(str.slice(last, m.index))
    if (m[1] !== undefined) out.push(h('strong', { key: base + k++ }, m[1]))
    else if (m[2] !== undefined) out.push(h('code', { key: base + k++, className: 'cs-inline-code' }, m[2]))
    else if (m[3] !== undefined) out.push(h('em', { key: base + k++ }, m[3]))
    else out.push(h('a', { key: base + k++, href: m[5], target: '_blank', rel: 'noreferrer' }, m[4]))
    last = m.index + m[0].length
  }
  if (last < str.length) out.push(str.slice(last))
  return out
}
function splitTableRow(line) {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|')) s = s.slice(0, -1)
  return s.split('|').map(c => c.trim())
}
function Markdown(props) {
  const text = textOf(props.text)
  const blocks = []
  const lines = text.split(/\r?\n/)
  let i = 0, k = 0
  while (i < lines.length) {
    const line = lines[i]
    const fence = /^\s*```(\w*)\s*$/.exec(line)
    if (fence) {
      const lang = fence[1] || ''
      const code = []
      i += 1
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) { code.push(lines[i]); i += 1 }
      i += 1
      blocks.push(h('div', { key: 'c' + k++ }, lang ? h('div', { className: 'cs-code-head' }, h('span', null, lang)) : null, h('pre', { className: 'cs-code-block' }, h('code', null, code.join('\n')))))
      continue
    }
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
      const header = splitTableRow(line)
      i += 2
      const rows = []
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows.push(splitTableRow(lines[i])); i += 1 }
      const thead = h('thead', null, h('tr', null, header.map(function (c, ci) { return h('th', { key: ci }, renderInline(c, 'th' + ci + '_')) })))
      const tbody = h('tbody', null, rows.map(function (row, ri) { return h('tr', { key: ri }, header.map(function (_, ci) { return h('td', { key: ci }, renderInline(row[ci] || '', 'td' + ri + '_' + ci + '_')) })) }))
      blocks.push(h('table', { key: 't' + k++, className: 'cs-md-table' }, thead, tbody))
    } else {
      const head = /^(#{1,4})\s+(.*)$/.exec(line)
      if (head) {
        const lv = Math.min(4, head[1].length)
        blocks.push(h('h' + lv, { key: 'h' + k++, className: 'cs-heading' }, renderInline(head[2], 'h' + k + '_')))
        i += 1
        continue
      }
      if (/^\s*>/.test(line)) {
        const q = []
        while (i < lines.length && /^\s*>/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, '')); i += 1 }
        blocks.push(h('div', { key: 'q' + k++, className: 'cs-md-blockquote' }, renderInline(q.join('\n'), 'q' + k + '_')))
        continue
      }
      if (/^\s*[-*+]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
        const ordered = /^\s*\d+[.)]\s+/.test(line)
        const items = []
        const itemRe = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/
        while (i < lines.length && itemRe.test(lines[i])) { items.push(lines[i].replace(itemRe, '')); i += 1 }
        blocks.push(h(ordered ? 'ol' : 'ul', { key: 'l' + k++, className: 'cs-list' }, items.map((it, ii) => h('li', { key: ii }, renderInline(it, 'li' + ii + '_')))))
        continue
      }
      if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { i += 1; continue }
      if (line.trim() === '') { i += 1; continue }
      const para = []
      while (i < lines.length && lines[i].trim() !== '' && !/^\s*```/.test(lines[i]) && !/^(#{1,4})\s+/.test(lines[i]) && !/^\s*[-*+]\s+/.test(lines[i]) && !/^\s*\d+[.)]\s+/.test(lines[i]) && !/^\s*\|.*\|\s*$/.test(lines[i])) { para.push(lines[i]); i += 1 }
      blocks.push(h('p', { key: 'p' + k++, className: 'cs-paragraph' }, renderInline(para.join('\n'), 'p' + k + '_')))
    }
  }
  return h('div', { className: 'cs-assistant-text' }, blocks)
}

// ------------------------------------------------------------------
// model helpers
// ------------------------------------------------------------------
function findModel(catalog, provider, model) {
  if (!catalog || !Array.isArray(catalog.groups)) return null
  for (const g of catalog.groups) {
    if (provider && g.id !== provider) continue
    for (const m of g.models) if (m.id === model) return { group: g, model: m }
  }
  return null
}
function modelLabel(catalog, choice) {
  if (!catalog) return 'DeepSeek'
  const d = catalog.default || {}
  const prov = choice && choice.provider ? choice.provider : (d.provider || '')
  const mid = choice && choice.model ? choice.model : (d.model || '')
  const found = findModel(catalog, prov, mid)
  return found ? found.model.name : (mid || 'DeepSeek')
}
function providerLabel(catalog, id) {
  if (!catalog || !Array.isArray(catalog.groups) || !id) return id || ''
  const g = catalog.groups.find(function (x) { return x.id === id })
  return g ? (g.name || g.id) : id
}
function choiceForModel(catalog, provider, model, effort) {
  if (!provider || !model) return null
  const found = findModel(catalog, provider, model)
  const efforts = (found && found.model.efforts) || []
  let eff = effort && efforts.some(function (x) { return x.id === effort }) ? effort : ''
  if (!eff && found && found.model.defaultEffort) eff = found.model.defaultEffort
  if (!eff && effort) eff = effort
  const realm = found ? realmForEffort(efforts, eff) : null
  return {
    provider: provider,
    model: model,
    reasoningEffort: eff || undefined,
    effortName: realm ? realmFullName(realm) : '',
    name: found ? found.model.name : model,
  }
}
function effortName(catalog, choice) {
  if (!choice) return ''
  if (choice.effortName) return choice.effortName
  const found = choice.provider ? findModel(catalog, choice.provider, choice.model) : null
  if (!found) return ''
  const realm = realmForEffort(found.model.efforts, choice.reasoningEffort || found.model.defaultEffort || '')
  return realm ? realmFullName(realm) : ''
}
// Cultivation-themed reasoning effort tiers, ordered from highest to lowest.
// DeepSeek currently exposes off / low / high / max, so the tiers map by rank:
// 元婴→max, 金丹→high, 筑基→medium (falls back to low), 炼气→low (falls back to off).
const EFFORT_REALMS = [
  { key: 'yuan', label: '元婴', tier: '极高', desc: '极高：最难任务，质量优先', ids: ['max', 'xhigh', 'ultra'] },
  { key: 'jin', label: '金丹', tier: '高', desc: '高：默认均衡档位', ids: ['high'] },
  { key: 'zhu', label: '筑基', tier: '中', desc: '中：日常任务与常规问答', ids: ['medium', 'low'] },
  { key: 'lian', label: '炼气', tier: '低', desc: '低：轻量任务，快速响应', ids: ['low', 'minimal', 'off'] },
]
function effortRealmsFor(efforts) {
  const list = Array.isArray(efforts) ? efforts : []
  const taken = {}
  const out = []
  EFFORT_REALMS.forEach(function (r) {
    const hit = list.find(function (ef) { return r.ids.indexOf(ef.id) >= 0 && !taken[ef.id] })
    if (hit) {
      taken[hit.id] = true
      out.push({ key: r.key, id: hit.id, label: r.label, tier: r.tier, desc: r.desc })
    }
  })
  return out
}
function realmForEffort(efforts, id) {
  const list = effortRealmsFor(efforts)
  if (!id) return list[0] || null
  return list.find(function (r) { return r.id === id }) || null
}
function realmFullName(r) {
  return r ? r.label + (r.tier ? '（' + r.tier + '）' : '') : ''
}

// ------------------------------------------------------------------
// Composer (shared by home + conversation)
// ------------------------------------------------------------------
function Composer(props) {
  const taRef = useRef(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const catalog = props.models
  const chat = props.variant === 'chat'
  const choice = props.modelChoice || null
  const current = useMemo(function () {
    if (props.modelChoice && props.modelChoice.provider) return props.modelChoice
    const d = catalog && catalog.default
    if (d && d.provider && d.model) return choiceForModel(catalog, d.provider, d.model, d.reasoningEffort || '')
    return null
  }, [props.modelChoice, catalog])
  const found = current ? findModel(catalog, current.provider, current.model) : null
  const curEffId = current && current.reasoningEffort ? current.reasoningEffort : ((found && found.model.defaultEffort) || '')
  const curRealm = found ? realmForEffort(found.model.efforts, curEffId) : null
  const effortText = curRealm ? curRealm.label : (current && current.effortName ? current.effortName : '')
  useEffect(function () {
    const el = taRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, chat ? 190 : 180) + 'px'
  }, [props.value, chat])
  function onKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (props.value.trim() && !props.running && !props.disabled) props.onSend()
    }
  }
  function pickEffort(realm) {
    if (!realm || !realm.id || !props.onEffortChange) return
    props.onEffortChange(realm)
  }
  return h('div', { className: chat ? 'cs-conversation-composer' : 'cs-composer' },
    h('textarea', {
      ref: taRef,
      value: props.value,
      rows: chat ? 2 : 3,
      placeholder: props.placeholder || (chat ? '继续和蜂群对话，或交给它一个新任务…' : (props.mode === 'research' ? '描述你的研究问题或目标…' : '输入你想探索的内容，或交给蜂群一项任务…')),
      onChange: function (e) { props.onChange(e.target.value) },
      onKeyDown: onKeyDown,
      'aria-label': '发消息或创建任务',
    }),
    h('div', { className: 'cs-composer-footer' },
      h('div', { className: 'cs-composer-left' },
        h('button', { type: 'button', className: 'cs-composer-icon', title: '图片输入（当前面板仅支持文本）', disabled: true }, h(Icon, { name: 'image', size: 15 })),
        h('button', { type: 'button', className: 'cs-composer-icon', title: '附件（当前面板仅支持文本）', disabled: true }, h(Icon, { name: 'paperclip', size: 15 })),
        chat ? h('button', { type: 'button', className: 'cs-fresh-chat', title: '新建对话', onClick: props.onNewChat }, h(Icon, { name: 'plus', size: 13 }), '新对话') : null
      ),
      h('div', { className: 'cs-composer-right' },
        h('button', { type: 'button', className: 'cs-llm-chip', title: '调整当前模型的思考强度（模型由 DeepSeek Harness 管理）', onClick: function () { setMenuOpen(v => !v) } },
          h(Icon, { name: 'cpu', size: 13 }),
          h('span', null, modelLabel(catalog, current)),
          effortText ? h('small', null, effortText) : null,
          h(Icon, { name: 'chevronDown', size: 12 })
        ),
        props.running
          ? h('button', { type: 'button', className: 'cs-send-button', title: '停止生成', onClick: props.onStop, disabled: props.stopBusy }, h('span', { className: 'cs-send-square' }))
          : h('button', { type: 'button', className: 'cs-send-button' + (props.value.trim() && !props.disabled ? ' cs-send-pulse' : ''), title: '发送消息（Enter）', disabled: !props.value.trim() || !!props.disabled, onClick: props.onSend }, h(Icon, { name: 'send', size: 17, strokeWidth: 2 }))
      )
    ),
    menuOpen ? h('div', { className: 'cs-model-menu' },
      h('div', { className: 'cs-model-current' },
        h('small', null, '当前模型 · 来自 DeepSeek Harness'),
        h('strong', null, current ? modelLabel(catalog, current) : '读取中…'),
        current && current.provider ? h('span', null, providerLabel(catalog, current.provider)) : null
      ),
      found && found.model.reasoning && Array.isArray(found.model.efforts) && found.model.efforts.length > 0
        ? h('div', { className: 'cs-model-efforts cs-model-efforts-block' },
            h('span', { className: 'cs-model-efforts-title' }, '思考强度 · 从高到低'),
            effortRealmsFor(found.model.efforts).map(function (realm) {
              const on = curEffId === realm.id
              return h('button', {
                key: realm.key, type: 'button', title: realm.desc || realm.label,
                'aria-pressed': on,
                className: 'cs-model-effort' + (on ? ' on' : ''),
                onClick: function () { pickEffort(realm) },
              }, h('strong', null, realm.label), realm.tier ? h('small', null, realm.tier) : null)
            })
          )
        : h('div', { className: 'cs-palette-empty' }, found ? '当前模型不支持调整思考强度' : (catalog ? '正在读取模型…' : '模型目录加载中…')),
      h('p', { className: 'cs-model-sync-note' }, '模型由 DeepSeek Harness 管理；这里只调整当前模型的思考强度，不会切换模型。'),
      h('div', { style: { padding: '4px 8px 3px', borderTop: '1px solid var(--color-stroke-1)', marginTop: '4px' } },
        h('button', { type: 'button', className: 'cs-btn cs-btn-ghost cs-btn-sm', style: { width: '100%', justifyContent: 'flex-start' }, onClick: function () { setMenuOpen(false) } }, '关闭')
      )
    ) : null
  )
}

// ------------------------------------------------------------------
// message rendering
// ------------------------------------------------------------------
function UserMessage(props) {
  const it = props.item
  return h('div', { className: 'cs-message-row is-user' },
    h('div', { className: 'cs-user-stack' },
      h('div', { className: 'cs-user-bubble' }, it.text),
      h('div', { className: 'cs-message-actions' },
        props.time !== false && it.time ? h('time', null, fmtClock(it.time)) : null,
        h('button', { type: 'button', title: props.copied ? '已复制' : '复制', onClick: function () { props.onCopy(it.text, it.id) } }, h(Icon, { name: props.copied ? 'check' : 'copy', size: 12 }))
      )
    )
  )
}
function ToolRow(props) {
  const c = props.call
  const state = c.state || 'done'
  return h('details', {
    className: 'cs-flow-details',
    open: !!props.open,
    onToggle: function (e) { if (props.onOpenChange) props.onOpenChange(!!e.currentTarget.open) },
  },
    h('summary', { className: 'cs-flow-row', 'data-state': state },
      h('span', { className: 'cs-flow-lead' }, h(Icon, { name: c.name && /skill|search|read|web/i.test(c.name) ? 'book' : 'code', size: 12 })),
      h('span', { className: 'cs-flow-title' }, c.name || 'tool'),
      h('span', { className: 'cs-flow-sep' }),
      h('span', { className: 'cs-flow-summary' }, shortArgs(c.arguments) || '（无参数）'),
      h(Icon, { name: 'chevronDown', size: 12, className: 'cs-reasoning-caret' })
    ),
    c.arguments ? h('pre', null, c.arguments) : null,
    c.result ? h('pre', { className: 'result' }, c.result) : null
  )
}
function AssistantMessage(props) {
  const it = props.item
  const showReasoning = props.showThinking !== false
  return h('article', { className: 'cs-message-row is-assistant cs-assistant-message' },
    it.reasoning && showReasoning ? h('details', {
      className: 'cs-reasoning',
      open: !!props.reasoningOpen,
      onToggle: function (e) { if (props.onReasoningToggle) props.onReasoningToggle(!!e.currentTarget.open) },
    },
      h('summary', null,
        h('span', { className: 'cs-reasoning-lead' }, h(Icon, { name: 'sparkles', size: 12 })),
        h('span', { className: 'cs-reasoning-title' }, '已思考'),
        h('span', { className: 'cs-flow-sep' }),
        h('span', { className: 'cs-reasoning-summary' }, it.reasoning.replace(/\s+/g, ' ').slice(0, 150)),
        h(Icon, { name: 'chevronDown', size: 12, className: 'cs-reasoning-caret' })
      ),
      h('p', null, it.reasoning)
    ) : null,
    Array.isArray(it.calls) && it.calls.length ? h('div', { className: 'cs-call-list' }, it.calls.map(function (c, i) {
      return h(ToolRow, {
        key: c.id || i, call: c,
        open: props.stepOpen ? props.stepOpen(c, i) : false,
        onOpenChange: function (open) { if (props.onStepToggle) props.onStepToggle(c, i, open) },
      })
    })) : null,
    it.text ? h(Markdown, { text: it.text }) : null,
    it.text ? h('div', { className: 'cs-message-actions' },
      h('button', { type: 'button', title: props.copied ? '已复制' : '复制', onClick: function () { props.onCopy(it.text, it.id) } }, h(Icon, { name: props.copied ? 'check' : 'copy', size: 12 })),
      it.time ? h('time', null, fmtClock(it.time)) : null
    ) : null
  )
}
function TypingRow(props) {
  const started = props.since || Date.now()
  const [now, setNow] = useState(Date.now())
  useEffect(function () { const t = setInterval(function () { setNow(Date.now()) }, 1000); return function () { clearInterval(t) } }, [])
  const sec = Math.max(0, Math.floor((now - started) / 1000))
  return h('p', { className: 'cs-turn-status', role: 'status' },
    h('span', { className: 'cs-turn-status-text' }, '正在处理'),
    h('span', { className: 'cs-typing-dots' }, h('i'), h('i'), h('i')),
    props.since && sec >= 3 ? h('span', { style: { color: 'var(--color-ink-4)', fontSize: '11.5px', fontFamily: 'var(--font-mono)' } }, sec + 's') : null
  )
}
function Emblem() {
  const svg = '<svg viewBox="0 0 96 84" fill="none"><g stroke="currentColor" stroke-width="1.5"><path d="M48 4 80 23 80 61 48 80 16 61 16 23Z M16 23 48 42 80 23 M48 42V80 M48 4V42L16 61 M48 42 80 61"/><path d="M48 4 16 61H80Z" stroke="#9c8cff" opacity=".85"/></g><circle cx="48" cy="4" r="3.4" fill="#9c8cff"/><circle cx="80" cy="23" r="3.6" fill="currentColor"/><circle cx="80" cy="61" r="3.6" fill="#9c8cff"/><circle cx="48" cy="80" r="3.4" fill="currentColor"/><circle cx="16" cy="61" r="3.6" fill="currentColor"/><circle cx="16" cy="23" r="3.6" fill="#9c8cff"/><circle cx="48" cy="42" r="6" fill="currentColor"/><circle cx="48" cy="42" r="11" stroke="currentColor" opacity=".5"/></svg>'
  return h('div', { className: 'v2-emblem', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: svg } })
}

function HomeView(props) {
  const app = props.app
  const research = app.mode === 'research'
  return h('section', { className: 'cs-home' },
    h('div', { className: 'cs-home-inner' },
      h('header', { className: 'cs-welcome' },
        h(Emblem),
        h('span', { className: 'cs-welcome-eyebrow' }, 'CORDISWARM', h('i'), '2.0'),
        h('h1', { className: 'cs-welcome-title' }, research ? '从一个研究问题开始' : '今天想探索什么？'),
        h('p', { className: 'cs-welcome-sub' }, research ? '描述目标，审阅实验计划，实时追踪蜂群协作。对话由 DeepSeek Harness 真实运行，模型与账号沿用你在 Harness 中的配置。' : '和智能体一起整理思路、分析材料，或启动一项研究。对话直接运行在 DeepSeek Harness 之上，消息、工具与产物都真实可追溯。')
      ),
      h('div', { className: 'cs-context-row' },
        h('button', { type: 'button', className: 'cs-context-pill', title: '新会话会在蜂群默认工作区（.dsh/cordiswarm/workspace）中创建，可在 Harness 中继续管理', 'aria-label': '工作区' },
          h(Icon, { name: 'folder', size: 14 }), h('span', null, '未归属工作区'), h(Icon, { name: 'chevronDown', size: 12 })
        )
      ),
      h('div', { className: 'cs-work-modes', role: 'radiogroup', 'aria-label': '工作模式' },
        [{ key: 'daily', title: '日常 Work', desc: '记忆 · 基础工具 · 简洁直达' }, { key: 'research', title: '科研 Work', desc: '目标约束 · 扩展工具 · 增强审查' }].map(function (c) {
          return h('button', {
            key: c.key, type: 'button', role: 'radio', 'aria-checked': app.mode === c.key,
            className: 'cs-work-card' + (app.mode === c.key ? ' selected' : ''),
            onClick: function () { app.setMode(c.key) },
          },
            h('span', { className: 'cs-work-card-title' }, c.title),
            h('span', { className: 'cs-work-card-desc' }, c.desc)
          )
        })
      ),
      h(Composer, {
        variant: 'home', value: app.draft, onChange: app.setDraft, onSend: app.sendDraft, running: false, disabled: app.sending,
        placeholder: app.sending ? '正在创建会话并发送…' : undefined,
        mode: app.mode, models: app.models, modelChoice: app.homeChoice, onEffortChange: app.chooseEffort,
      }),
      h('div', { className: 'cs-examples' },
        h('span', { className: 'cs-examples-label' }, h(Icon, { name: 'sparkles', size: 14 }), '试试这些任务'),
        (HOME_EXAMPLES[app.mode] || HOME_EXAMPLES.daily).map(function (ex) {
          return h('button', { key: ex, type: 'button', className: 'cs-example-chip', onClick: function () { app.setDraft(ex) } }, ex)
        })
      ),
      h('div', { className: 'cs-home-meta' },
        h('span', null, h(Icon, { name: 'cpu', size: 12 }), '模型 ', modelLabel(app.models, app.homeChoice), app.homeChoice && app.homeChoice.effortName ? ' · ' + app.homeChoice.effortName : ''),
        h('span', null, h(Icon, { name: 'message', size: 12 }), '历史会话 ', app.sessions.length, ' 条'),
        h('span', null, h(Icon, { name: 'shield', size: 12 }), '真实会话 · 由 Harness 执行')
      )
    )
  )
}

function TrajectoryTab(props) {
  const session = props.session
  const [filter, setFilter] = useState('')
  const [openId, setOpenId] = useState(null)
  const rows = session.trajectory || []
  const counts = useMemo(function () {
    const m = {}
    for (const r of rows) m[r.kind] = (m[r.kind] || 0) + 1
    return m
  }, [rows])
  const filtered = useMemo(function () {
    const q = filter.trim().toLowerCase()
    if (!q) return rows
    return rows.filter(function (r) { return [r.kind, r.title, r.summary, r.detail, r.turn].join(' ').toLowerCase().includes(q) })
  }, [rows, filter])
  const open = rows.find(function (r) { return (r.kind + ':' + r.seq) === openId })
  let cursor = 0
  const seqKey = function (r) { return r.kind + ':' + r.seq }
  return h('div', { className: 'cs-sub' },
    h('div', { className: 'cs-traj-toolbar' },
      h('div', { className: 'cs-traj-stats' },
        h('span', null, rows.length + ' 条记录'),
        h('span', null, '轮 ' + session.stats.turns),
        h('span', null, '工具 ' + session.stats.tools),
        h('span', null, '思考 ' + (counts.reasoning || 0)),
        h('span', null, '回复 ' + (counts.assistant || 0))
      ),
      h('input', { className: 'cs-traj-search', type: 'search', placeholder: '搜索工具 / 状态 / 参数', value: filter, onChange: function (e) { setFilter(e.target.value) }, 'aria-label': '搜索轨迹记录' })
    ),
    rows.length ? h('div', { className: 'cs-traj-overview', 'aria-label': '轨迹时间概览' },
      Object.keys(TRAJ_KIND).filter(function (k) { return counts[k] }).map(function (k) {
        const pct = Math.max(6, Math.round(((counts[k] || 0) / rows.length) * 100))
        return h('div', { key: k, className: 'cs-traj-seg ' + TRAJ_KIND[k].cls, style: { width: pct + '%' } }, TRAJ_KIND[k].label + ' ' + counts[k])
      })
    ) : null,
    h('div', { className: 'cs-traj-table', role: 'table', 'aria-label': '轨迹' },
      h('div', { className: 'cs-traj-head', role: 'row' },
        h('span', null, '#'), h('span', null, '类型'), h('span', null, '轮'), h('span', null, '标题'), h('span', null, '摘要'), h('span', null, '时间')
      ),
      filtered.length === 0 ? h('div', { className: 'cs-traj-empty cs-sub-empty' }, rows.length ? '没有匹配的轨迹记录' : '暂无轨迹记录（真实会话产生工具/状态/产物后出现）')
        : filtered.map(function (row) {
            const kind = TRAJ_KIND[row.kind] || { label: row.kind, cls: '' }
            return h('button', {
              key: seqKey(row) + ':' + cursor, type: 'button', role: 'row',
              className: 'cs-traj-row ' + kind.cls + (openId === seqKey(row) ? ' open' : '') + (row.state === 'error' ? ' err' : ''),
              onClick: function () { setOpenId(openId === seqKey(row) ? null : seqKey(row)) },
            },
              h('span', { className: 'cs-mono' }, row.seq),
              h('span', { className: 'cs-traj-kind' }, kind.label),
              h('span', { className: 'cs-mono' }, row.turn || '—'),
              h('span', { className: 'cs-traj-title' }, row.title || '—'),
              h('span', { className: 'cs-traj-summary' }, row.summary || '—'),
              h('span', { className: 'cs-mono' }, fmtClock(row.time))
            )
          })
    ),
    open ? h('aside', { className: 'cs-traj-inspector', 'aria-label': '记录检查器' },
      h('header', null, h('strong', null, open.title || '记录'), h('button', { type: 'button', 'aria-label': '关闭检查器', onClick: function () { setOpenId(null) } }, '×')),
      h('dl', null,
        h('div', null, h('dt', null, '类型'), h('dd', null, (TRAJ_KIND[open.kind] || {}).label || open.kind)),
        h('div', null, h('dt', null, '序号'), h('dd', { className: 'cs-mono' }, open.seq)),
        h('div', null, h('dt', null, '轮次'), h('dd', null, open.turn || '—')),
        h('div', null, h('dt', null, '状态'), h('dd', null, open.state || 'ok'))
      ),
      h('pre', { className: 'cs-traj-detail' }, open.detail || open.summary || '（无正文）')
    ) : null
  )
}

function ContextTab(props) {
  const session = props.session
  const app = props.app
  const st = session.stats || {}
  const cards = [
    ['供应商', session.provider || '—'],
    ['模型', session.model ? (app.modelName(session.provider, session.model)) : '—'],
    ['协议', '对话 · 工具调用'],
    ['思考强度', '按模型默认'],
    ['访问模式', '工作区可写（由 Harness 托管）'],
    ['Agent 预设', '标准'],
    ['工作区', session.workspace || '未归属工作区'],
    ['轮 / 步', st.turns + ' / ' + st.steps],
    ['token 入/出', fmtTok(st.tokensIn) + ' / ' + fmtTok(st.tokensOut)],
    ['工具调用', String(st.tools || 0)],
  ]
  return h('div', { className: 'cs-sub' },
    h('div', { className: 'cs-ctx-runtime' }, cards.map(function (c) {
      return h('article', { key: c[0] }, h('span', null, c[0]), h('strong', { title: textOf(c[1]) }, c[1]))
    })),
    h('div', { className: 'cs-ctx-section' },
      h('h3', null, '思考（reasoning）'),
      !(session.reasoning || []).length ? h('div', { className: 'cs-sub-empty' }, '暂无思考记录') : null,
      (session.reasoning || []).slice(-12).map(function (it) {
        return h('details', { key: it.id, className: 'cs-ctx-item' },
          h('summary', null,
            h('span', { className: 'cs-ctx-chip is-reasoning' }, '思考'),
            h('span', { className: 'cs-ctx-sum' }, it.summary),
            h('span', { className: 'cs-mono' }, fmtClock(it.time))
          ),
          h('p', null, it.body)
        )
      })
    ),
    h('div', { className: 'cs-ctx-section' },
      h('h3', null, '上下文注入'),
      !(session.injections || []).length ? h('div', { className: 'cs-sub-empty' }, '暂无上下文注入') : null,
      (session.injections || []).slice(-15).map(function (it) {
        return h('article', { key: it.id, className: 'cs-ctx-card' },
          h('header', null,
            h('span', { className: 'cs-ctx-chip is-context' }, it.kind),
            h('strong', null, it.name),
            it.form ? h('span', { className: 'cs-mono' }, it.form) : null,
            h('span', { className: 'cs-mono' }, fmtClock(it.time))
          ),
          h('p', null, it.summary),
          it.text && it.text !== it.summary ? h('pre', null, it.text) : null
        )
      })
    ),
    h('div', { className: 'cs-ctx-section' },
      h('h3', null, '状态事件'),
      !(session.statuses || []).length ? h('div', { className: 'cs-sub-empty' }, '暂无状态事件') : null,
      (session.statuses || []).length ? h('ul', { className: 'cs-ctx-status' }, session.statuses.slice(-20).reverse().map(function (it) {
        return h('li', { key: it.id }, h('span', { className: 'cs-ctx-chip' }, it.category), h('span', null, it.text), h('span', { className: 'cs-mono' }, fmtClock(it.time)))
      })) : null
    )
  )
}

const CV_COLORS = { user: '#43d7ef', think: '#f0b35e', tools: '#af96ff', assistant: '#54d5ad', status: '#ff7288' }
const CV_LANE = { top: 42, bottom: 22, right: 22, gap: 14, rowGap: 48, userX: 22, userW: 184, midX: 242, midW: 172, outX: 452, outW: 206, nodeH: 126 }
function cvClip(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim()
  return s.length > max ? s.slice(0, max - 1) + '…' : s
}
function cvFirstLine(text, max) {
  const lines = String(text || '').split(/\r?\n/).map(function (l) { return l.replace(/^[#>\-*\s]+/, '').trim() }).filter(Boolean)
  return cvClip(lines[0] || '（空）', max)
}
function buildCanvasModel(session) {
  const items = session.items || []
  const turns = []
  let cur = null
  items.forEach(function (it) {
    if (it.kind === 'user') {
      cur = { n: turns.length + 1, time: it.time || null, user: { id: it.id, text: it.text || '', time: it.time || null }, think: '', thinkParts: [], calls: [], replies: [], statuses: [] }
      turns.push(cur)
      return
    }
    if (!cur) {
      cur = { n: 1, time: it.time || null, user: null, think: '', thinkParts: [], calls: [], replies: [], statuses: [] }
      turns.push(cur)
    }
    if (it.kind === 'assistant') {
      if (it.reasoning) {
        cur.thinkParts.push(it.reasoning)
        cur.think += (cur.think ? '\n\n' : '') + it.reasoning
      }
      if (Array.isArray(it.calls) && it.calls.length) cur.calls = cur.calls.concat(it.calls)
      if (it.text) cur.replies.push(it.text)
      if (it.time) { if (!cur.time) cur.time = it.time; cur.lastTime = it.time }
      if (!cur.firstReplyTime && it.time) cur.firstReplyTime = it.time
    } else if (it.kind === 'status') {
      cur.statuses.push(it.text || '状态更新')
      if (it.time) cur.lastTime = it.time
    }
  })
  const L = CV_LANE
  const nodes = []
  const edges = []
  const laneLabels = [
    { label: '用户 · INPUT', x: L.userX },
    { label: '思考与工具 · PROCESS', x: L.midX },
    { label: '助手 · OUTPUT', x: L.outX },
  ]
  let y = L.top
  turns.forEach(function (t, ti) {
    const processes = []
    if (t.think) {
      processes.push({
        key: 't' + t.n + '-think', type: 'think', kindLabel: '思考过程', icon: 'brain',
        title: cvFirstLine(t.think, 24), excerpt: cvClip(t.think, 180), text: t.think, chip: t.thinkParts.length + ' 段推理',
      })
    }
    if (t.calls.length) {
      processes.push({
        key: 't' + t.n + '-tools', type: 'tools', kindLabel: '工具调用', icon: 'hammer',
        title: t.calls.map(function (c) { return c.name || 'tool' }).slice(0, 3).join(' · ') + (t.calls.length > 3 ? ' …' : ''),
        excerpt: t.calls.map(function (c) { return (c.name || 'tool') + ' ' + shortArgs(c.arguments || '') }).join('\n'),
        calls: t.calls, chip: t.calls.length + ' 次调用',
      })
    }
    if (t.statuses.length) {
      processes.push({
        key: 't' + t.n + '-status', type: 'status', kindLabel: '状态提示', icon: 'info',
        title: cvFirstLine(t.statuses.join(' '), 24), excerpt: cvClip(t.statuses.join('\n'), 180), text: t.statuses.join('\n'), chip: '状态',
      })
    }
    const pending = ti === turns.length - 1 && session.running && !t.replies.length
    const procGap = 10
    const procTotal = processes.length ? processes.length * L.nodeH + (processes.length - 1) * procGap : 0
    const rowH = Math.max(L.nodeH, procTotal)
    const rowTop = y
    let prevKey = null
    if (t.user) {
      const un = {
        key: 't' + t.n + '-user', type: 'user', kindLabel: '用户提问', icon: 'message',
        title: cvFirstLine(t.user.text, 22), excerpt: cvClip(t.user.text, 190), text: t.user.text, time: t.user.time,
        turn: t.n, chip: '输入', x: L.userX, y: rowTop + (rowH - L.nodeH) / 2, w: L.userW, h: L.nodeH,
      }
      nodes.push(un)
      prevKey = un.key
    }
    processes.forEach(function (p, pi) {
      const n = Object.assign({}, p, {
        turn: t.n, time: t.firstReplyTime || t.time || null,
        x: L.midX, y: rowTop + pi * (L.nodeH + procGap), w: L.midW, h: L.nodeH,
      })
      nodes.push(n)
      if (prevKey) edges.push({ from: prevKey, to: n.key })
      prevKey = n.key
    })
    if (t.replies.length || pending) {
      const replyText = pending ? '模型正在思考并生成回复，完成后会自动更新画布。' : t.replies.join('\n\n')
      const an = {
        key: 't' + t.n + '-assistant', type: 'assistant', kindLabel: pending ? '等待回复' : '助手回复', icon: 'sparkles',
        title: pending ? '正在生成回复…' : cvFirstLine(t.replies[t.replies.length - 1], 26),
        excerpt: cvClip(replyText, 190), text: pending ? '' : replyText, time: pending ? null : (t.lastTime || t.time || null),
        turn: t.n, chip: pending ? '生成中' : '输出', pending: pending,
        x: L.outX, y: rowTop + (rowH - L.nodeH) / 2, w: L.outW, h: L.nodeH,
      }
      nodes.push(an)
      if (prevKey) edges.push({ from: prevKey, to: an.key })
    }
    y += rowH + L.rowGap
  })
  const stageW = L.outX + L.outW + L.right
  const stageH = Math.max(380, y - L.rowGap + L.bottom)
  return { turns: turns, nodes: nodes, edges: edges, stageW: stageW, stageH: stageH, lanes: laneLabels }
}

function CanvasTab(props) {
  const session = props.session
  const app = props.app
  const [mode, setMode] = useState('canvas')
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [positions, setPositions] = useState({})
  const [selectedKey, setSelectedKey] = useState(null)
  const [vp, setVp] = useState({ w: 0, h: 0 })
  const [dragging, setDragging] = useState(false)
  const wrapRef = useRef(null)
  const zoomRef = useRef(1)
  const panRef = useRef({ x: 0, y: 0 })
  zoomRef.current = zoom
  panRef.current = pan
  const model = useMemo(function () { return buildCanvasModel(session) }, [session.id, session.items, session.running])
  const hasNodes = model.nodes.length > 0

  useEffect(function () {
    const el = wrapRef.current
    if (!el) return undefined
    function measure() {
      const r = el.getBoundingClientRect()
      setVp(function (prev) { return Math.abs(prev.w - r.width) < 1 && Math.abs(prev.h - r.height) < 1 ? prev : { w: Math.round(r.width), h: Math.round(r.height) } })
    }
    measure()
    let ro = null
    if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(measure); ro.observe(el) }
    window.addEventListener('resize', measure)
    return function () { if (ro) ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [mode, hasNodes])

  useEffect(function () {
    if (mode !== 'canvas' || !hasNodes || !vp.w || !vp.h) return
    const z = Math.min(1.05, Math.max(0.4, Number((Math.min((vp.w - 36) / model.stageW, (vp.h - 36) / model.stageH)).toFixed(2))))
    setZoom(z)
    setPan({ x: Math.round((vp.w - model.stageW * z) / 2), y: Math.round((vp.h - model.stageH * z) / 2) })
    setPositions({})
  }, [mode, vp.w, vp.h, model.stageW, model.stageH, session.id])

  useEffect(function () {
    const el = wrapRef.current
    if (!el || mode !== 'canvas' || !hasNodes) return undefined
    function onWheel(e) {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const mx = e.clientX - rect.left
      const my = e.clientY - rect.top
      const z0 = zoomRef.current || 1
      const nz = Math.min(1.5, Math.max(0.35, Number((z0 * (e.deltaY < 0 ? 1.1 : 0.9)).toFixed(2))))
      const p0 = panRef.current
      const cx = (mx - p0.x) / z0
      const cy = (my - p0.y) / z0
      setZoom(nz)
      setPan({ x: Math.round(mx - cx * nz), y: Math.round(my - cy * nz) })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return function () { el.removeEventListener('wheel', onWheel) }
  }, [mode, hasNodes])

  function zoomTo(next) {
    const z0 = zoomRef.current || 1
    const p0 = panRef.current
    const z = Math.min(1.5, Math.max(0.35, Number(next.toFixed(2))))
    const cx = (vp.w / 2 - p0.x) / z0
    const cy = (vp.h / 2 - p0.y) / z0
    setZoom(z)
    setPan({ x: Math.round(vp.w / 2 - cx * z), y: Math.round(vp.h / 2 - cy * z) })
  }
  function fitView() {
    if (!hasNodes || !vp.w || !vp.h) return
    const z = Math.min(1.05, Math.max(0.4, Number((Math.min((vp.w - 36) / model.stageW, (vp.h - 36) / model.stageH)).toFixed(2))))
    setZoom(z)
    setPan({ x: Math.round((vp.w - model.stageW * z) / 2), y: Math.round((vp.h - model.stageH * z) / 2) })
  }
  function onViewportPointerDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const t = e.target
    if (t && t.closest && (t.closest('.cs-cv-node') || t.closest('button'))) return
    e.preventDefault()
    const sx = e.clientX, sy = e.clientY
    const ox = panRef.current.x, oy = panRef.current.y
    setDragging(true)
    function move(ev) { setPan({ x: Math.round(ox + ev.clientX - sx), y: Math.round(oy + ev.clientY - sy) }) }
    function up() {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      setDragging(false)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
  function nodePos(n) {
    const p = positions[n.key]
    return p ? { x: p.x, y: p.y } : { x: n.x, y: n.y }
  }
  function onNodePointerDown(e, node) {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.stopPropagation()
    const base = nodePos(node)
    const z = zoomRef.current || 1
    const sx = e.clientX, sy = e.clientY
    let moved = false
    function move(ev) {
      const dx = (ev.clientX - sx) / z
      const dy = (ev.clientY - sy) / z
      if (!moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) moved = true
      if (!moved) return
      setPositions(function (prev) {
        const next = Object.assign({}, prev)
        next[node.key] = { x: Math.max(0, Math.round(base.x + dx)), y: Math.max(0, Math.round(base.y + dy)) }
        return next
      })
    }
    function up() {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (!moved) setSelectedKey(function (curKey) { return curKey === node.key ? null : node.key })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const resolved = useMemo(function () {
    const map = {}
    model.nodes.forEach(function (n) {
      const p = positions[n.key]
      map[n.key] = Object.assign({}, n, p ? { x: p.x, y: p.y } : {})
    })
    return map
  }, [model, positions])
  const selected = selectedKey && resolved[selectedKey] ? resolved[selectedKey] : null

  const edgeEls = model.edges.map(function (e, i) {
    const a = resolved[e.from], b = resolved[e.to]
    if (!a || !b) return null
    const x1 = a.x + a.w, y1 = a.y + a.h / 2
    const x2 = b.x, y2 = b.y + b.h / 2
    const dx = Math.max(26, Math.abs(x2 - x1) * 0.46)
    const active = selectedKey && (selectedKey === e.from || selectedKey === e.to)
    return h('path', {
      key: e.from + '>' + e.to + i,
      className: 'cs-cv-edge t-' + b.type + (active ? ' is-active' : '') + (session.running ? ' is-flow' : ''),
      d: 'M ' + x1 + ' ' + y1 + ' C ' + Math.round(x1 + dx) + ' ' + y1 + ', ' + Math.round(x2 - dx) + ' ' + y2 + ', ' + x2 + ' ' + y2,
      markerEnd: 'url(#cv-arrow-' + b.type + ')',
    })
  })

  function renderNode(n) {
    const p = resolved[n.key] || n
    return h('div', {
      key: n.key, role: 'button', tabIndex: 0,
      className: 'cs-cv-node t-' + n.type + (selectedKey === n.key ? ' selected' : '') + (n.pending ? ' is-pending' : ''),
      style: { left: p.x + 'px', top: p.y + 'px', width: n.w + 'px', height: n.h + 'px' },
      'aria-label': n.kindLabel + '：' + n.title,
      title: '点击查看详情 · 拖动调整位置',
      onPointerDown: function (e) { onNodePointerDown(e, n) },
      onKeyDown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedKey(n.key) } },
    },
      h('span', { className: 'cs-cv-handle', 'aria-hidden': 'true' }, '···'),
      h('div', { className: 'cs-cv-node-head' },
        h('span', { className: 'cs-cv-dot' }),
        h('span', { className: 'cs-cv-kind' }, n.kindLabel),
        n.time ? h('span', { className: 'cs-cv-time' }, fmtClock(n.time)) : null
      ),
      h('strong', { className: 'cs-cv-title' }, n.title),
      h('p', { className: 'cs-cv-excerpt' }, n.excerpt || '—'),
      h('div', { className: 'cs-cv-foot' },
        h('span', { className: 'cs-cv-chip accent' }, '第 ' + n.turn + ' 轮'),
        n.chip ? h('span', { className: 'cs-cv-chip' }, n.chip) : null,
        h('span', { className: 'cs-cv-expand' }, '详情 ', h(Icon, { name: 'arrowUpRight', size: 11 }))
      )
    )
  }

  function renderInspector() {
    if (!selected) return null
    return h('aside', { className: 'cs-cv-inspector t-' + selected.type, 'aria-label': '节点详情' },
      h('div', { className: 'cs-cv-insp-head' },
        h('span', { className: 'cs-cv-dot' }),
        h('span', null, selected.kindLabel),
        h('button', { type: 'button', title: '关闭详情', 'aria-label': '关闭详情', onClick: function () { setSelectedKey(null) } }, h(Icon, { name: 'x', size: 14 }))
      ),
      h('strong', { className: 'cs-cv-insp-title' }, selected.title),
      h('div', { className: 'cs-cv-insp-meta' },
        h('span', { className: 'cs-cv-chip accent' }, '第 ' + selected.turn + ' 轮'),
        selected.chip ? h('span', { className: 'cs-cv-chip' }, selected.chip) : null,
        selected.time ? h('span', { className: 'cs-cv-chip' }, fmtClock(selected.time)) : null
      ),
      h('div', { className: 'cs-cv-insp-scroll' },
        selected.type === 'tools' && selected.calls
          ? h(React.Fragment, null,
              h('span', { className: 'cs-cv-insp-label' }, '工具调用（' + selected.calls.length + '）'),
              selected.calls.map(function (c, i) {
                return h('div', { key: c.id || i, className: 'cs-cv-insp-call' },
                  h('strong', null, h(Icon, { name: 'hammer', size: 11 }), c.name || 'tool'),
                  c.arguments ? h('pre', null, c.arguments) : null,
                  c.result ? h('pre', { style: { borderTop: '1px dashed var(--color-stroke-1)', marginTop: '5px', paddingTop: '5px' } }, c.result) : null
                )
              })
            )
          : h(React.Fragment, null,
              h('span', { className: 'cs-cv-insp-label' }, selected.type === 'assistant' ? '回复正文' : selected.type === 'user' ? '提问内容' : selected.type === 'think' ? '思考内容' : '内容'),
              h('p', { className: 'cs-cv-insp-text' }, selected.text || selected.excerpt || '—')
            )
      )
    )
  }

  const header = h('header', { className: 'cs-cv-top' },
    h('div', { className: 'cs-cv-brand' },
      h(Icon, { name: 'canvas', size: 16 }),
      h('strong', null, '会话画布'),
      h('span', { className: 'cs-cv-badge' }, '会话地图')
    ),
    h('span', { className: 'cs-cv-context', title: session.title || '' },
      (session.title || '未命名会话') + (hasNodes ? ' · ' + model.nodes.length + ' 个节点 · ' + model.edges.length + ' 条连线' : '')
    ),
    h('div', { className: 'cs-cv-switch', role: 'tablist', 'aria-label': '画布视图' },
      [['canvas', '画布'], ['timeline', '时间线']].map(function (it) {
        return h('button', { key: it[0], type: 'button', role: 'tab', 'aria-selected': mode === it[0], className: mode === it[0] ? 'on' : '', onClick: function () { setMode(it[0]) } }, it[1])
      })
    ),
    mode === 'canvas' && hasNodes ? h('div', { className: 'cs-cv-tools', 'aria-label': '画布控件' },
      h('button', { type: 'button', title: '缩小画布', 'aria-label': '缩小画布', onClick: function () { zoomTo(zoom - 0.1) } }, h(Icon, { name: 'zoomOut', size: 13 })),
      h('button', { type: 'button', className: 'cs-cv-zoom', title: '重置为 100%', onClick: function () { zoomTo(1) } }, Math.round(zoom * 100) + '%'),
      h('button', { type: 'button', title: '放大画布', 'aria-label': '放大画布', onClick: function () { zoomTo(zoom + 0.1) } }, h(Icon, { name: 'zoomIn', size: 13 })),
      h('button', { type: 'button', title: '适应视口', 'aria-label': '适应视口', onClick: fitView }, h(Icon, { name: 'fit', size: 13 }))
    ) : null
  )

  if (!hasNodes) {
    return h('div', { className: 'cs-canvas-tab' },
      header,
      h('div', { className: 'cs-cv-body' },
        h('div', { className: 'cs-cv-empty' },
          h('div', { className: 'cs-cv-empty-mark' }, h(Icon, { name: 'canvas', size: 26 })),
          h('strong', null, '画布还没有节点'),
          h('span', null, '发送第一条消息后，这里会把每一轮提问、思考过程、工具调用和助手回复排成一张可拖拽、可缩放的会话地图。'),
          h('button', { type: 'button', onClick: function () { if (app && app.setChatTab) app.setChatTab('对话') } }, '回到对话开始')
        )
      )
    )
  }

  return h('div', { className: 'cs-canvas-tab' },
    header,
    h('div', { className: 'cs-cv-body' + (selected ? ' has-inspector' : '') },
      mode === 'timeline'
        ? h('div', { className: 'cs-cv-timeline', role: 'tabpanel', 'aria-label': '会话时间线' },
            model.nodes.map(function (n) {
              return h('button', {
                key: n.key, type: 'button', className: 'cs-cv-tl-item t-' + n.type + (selectedKey === n.key ? ' selected' : ''), onClick: function () { setSelectedKey(n.key) },
              },
                h('span', { className: 'cs-cv-dot' }),
                h('span', { className: 'cs-cv-tl-main' },
                  h('span', { className: 'cs-cv-tl-head' },
                    h('span', null, n.kindLabel),
                    h('span', null, '第 ' + n.turn + ' 轮'),
                    n.time ? h('time', null, fmtClock(n.time)) : null
                  ),
                  h('strong', { className: 'cs-cv-tl-title' }, n.title),
                  h('span', { className: 'cs-cv-tl-excerpt' }, n.excerpt || '—')
                )
              )
            })
          )
        : h('div', {
            ref: wrapRef,
            className: 'cs-cv-viewport' + (dragging ? ' dragging' : ''),
            role: 'tabpanel', 'aria-label': '会话图',
            onPointerDown: onViewportPointerDown,
            onDoubleClick: function (e) { const t = e.target; if (t && t.closest && t.closest('.cs-cv-node')) return; fitView() },
          },
            h('div', {
              className: 'cs-cv-stage',
              style: { width: model.stageW + 'px', height: model.stageH + 'px', transform: 'translate(' + pan.x + 'px,' + pan.y + 'px) scale(' + zoom + ')' },
            },
              h('div', { className: 'cs-cv-lanes', 'aria-hidden': 'true' },
                model.lanes.map(function (l) { return h('span', { key: l.label, className: 'cs-cv-lane', style: { left: l.x + 'px' } }, l.label) })
              ),
              h('svg', { className: 'cs-cv-svg', width: model.stageW, height: model.stageH, viewBox: '0 0 ' + model.stageW + ' ' + model.stageH, 'aria-hidden': 'true' },
                h('defs', null, Object.keys(CV_COLORS).map(function (t) {
                  return h('marker', { key: t, id: 'cv-arrow-' + t, viewBox: '0 0 8 8', refX: '7', refY: '4', markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse' },
                    h('path', { d: 'M0 0.8 7.2 4 0 7.2Z', fill: CV_COLORS[t] })
                  )
                })),
                edgeEls
              ),
              model.nodes.map(renderNode)
            ),
            h('div', { className: 'cs-cv-legend', 'aria-hidden': 'true' },
              [['用户', CV_COLORS.user], ['思考', CV_COLORS.think], ['工具', CV_COLORS.tools], ['回复', CV_COLORS.assistant]].map(function (it) {
                return h('span', { key: it[0] }, h('i', { style: { background: it[1] } }), it[0])
              }),
              h('em', null, '拖动节点 · 拖动画布 · Ctrl+滚轮缩放 · 双击适应')
            )
          ),
      renderInspector()
    )
  )
}

function ClusterTab(props) {
  const app = props.app
  const session = props.session
  return h('div', { className: 'cs-sub' },
    h(NetworkCanvas, { app: app, session: session, compact: false }),
    h('div', { className: 'cs-net-layout' },
      h('div', { className: 'cs-card' },
        h('h3', null, h(Icon, { name: 'layers', size: 15 }), '关联并行任务'),
        app.state.tasks.filter(function (t) { return t.sessionId === session.id }).length === 0
          ? h('div', { className: 'cs-sub-empty' }, '还没有关联到该会话的并行任务，可在「并行任务」里创建并关联。')
          : app.state.tasks.filter(function (t) { return t.sessionId === session.id }).map(function (t) {
              const st = STATUS_META[t.status]
              const rm = ROLE_META[t.role]
              return h('div', { key: t.id, style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', padding: '7px 0', borderBottom: '1px dashed var(--color-stroke-1)' } },
                h('strong', { style: { fontSize: '12.5px', flex: '1 1 120px', minWidth: 0 } }, t.title),
                h('span', { className: 'cs-chip role-' + t.role }, rm.label),
                h('span', { className: 'cs-chip cs-status-chip ' + st.cls }, h('span', { className: 'cs-chip-dot' }), st.label)
              )
            })
      ),
      h('div', { className: 'cs-card' },
        h('h3', null, h(Icon, { name: 'network', size: 15 }), '协作说明'),
        h('p', { style: { margin: 0, color: 'var(--color-ink-3)', fontSize: '12px', lineHeight: 1.8 } }, '主会话作为队长，探索者、执行者、验证者沿蜂群网络协同。连线颜色对应角色，运行时链路以流动虚线显示；点击任意节点查看详情。'),
        h('div', { className: 'cs-net-legend', style: { marginTop: '10px' } },
          ROLE_KEYS.filter(function (k) { return k !== 'lead' }).map(function (k) {
            return h('span', { key: k, className: 'cs-chip role-' + k }, h('span', { className: 'cs-chip-dot' }), ROLE_META[k].label)
          })
        )
      )
    )
  )
}

function MemoryTab(props) {
  const session = props.session
  const app = props.app
  const linked = app.state.tasks.filter(function (t) { return t.sessionId === session.id })
  const role = app.state.settings.roleMap[session.id] || 'lead'
  const memCards = [
    { icon: 'message', title: '会话标题', value: session.title || '未命名会话', small: '由 Harness 自动生成，可随对话更新' },
    { icon: 'folder', title: '工作区', value: session.workspace || '未归属工作区', small: session.cwd || '' },
    { icon: 'cpu', title: '当前模型', value: session.model ? app.modelName(session.provider, session.model) : '—', small: (session.provider || '') + (session.model ? ' / ' + session.model : '') },
    { icon: 'orbit', title: '蜂群角色', value: ROLE_META[role].label, small: ROLE_META[role].desc },
    { icon: 'zap', title: 'Token 用量', value: fmtTok((session.stats || {}).tokensIn) + ' 入 / ' + fmtTok((session.stats || {}).tokensOut) + ' 出', small: '统计自本会话全部轮次' },
    { icon: 'layers', title: '关联并行任务', value: String(linked.length), small: linked.map(function (t) { return t.title }).join('、') || '暂无关联任务' },
    { icon: 'sparkles', title: '思考与上下文', value: (session.reasoning || []).length + ' 条思考 · ' + (session.injections || []).length + ' 条注入', small: '完整内容可在「上下文」标签查看' },
    { icon: 'flask', title: '实验成果', value: app.state.results.length + ' 条', small: '见「实验结果」与成果库' },
  ]
  return h('div', { className: 'cs-sub' },
    h('div', { className: 'cs-memory-grid' }, memCards.map(function (c) {
      return h('div', { key: c.title, className: 'cs-mem-card' },
        h('h4', null, h(Icon, { name: c.icon, size: 13 }), c.title),
        h('strong', null, c.value),
        c.small ? h('small', null, c.small) : null
      )
    })),
    (session.injections || []).length ? h('div', { className: 'cs-card' },
      h('h3', null, h(Icon, { name: 'brain', size: 15 }), '最近上下文注入'),
      session.injections.slice(-5).reverse().map(function (it, i) {
        return h('div', { key: it.id + i, style: { padding: '6px 0', borderBottom: '1px dashed var(--color-stroke-1)', fontSize: '12px', color: 'var(--color-ink-2)' } },
          h('span', { className: 'cs-ctx-chip is-context', style: { marginRight: '6px' } }, it.kind),
          h('span', null, it.summary)
        )
      })
    ) : null,
    h('p', { style: { margin: '2px 0 0', color: 'var(--color-ink-4)', fontSize: '11px', lineHeight: 1.7 } }, '记忆系统：全部信息来自当前会话的真实事件与本地工作台数据，随对话实时更新。')
  )
}

function ConversationView(props) {
  const app = props.app
  const chat = app.chat
  const session = chat || { id: app.activeSessionId, title: '', items: [], stats: { turns: 0, steps: 0, tools: 0, tokensIn: 0, tokensOut: 0 }, running: false }
  const tab = app.chatTab
  const listRef = useRef(null)
  const [copiedId, setCopiedId] = useState(null)
  const [stepsDefault, setStepsDefault] = useState(false)
  const [stepOverrides, setStepOverrides] = useState({})
  const items = session.items || []
  const running = !!session.running || app.sending || (app.pendingSessionId && app.pendingSessionId === app.activeSessionId)
  const runningSince = app.runningSince
  const meta = app.sessions.find(function (s) { return s.id === app.activeSessionId })
  const title = session.title || (meta && meta.title) || '新会话'
  const liveItems = items
  const showThinking = app.showThinking !== false
  const stepKeys = useMemo(function () {
    const out = []
    items.forEach(function (it) {
      if (it.kind !== 'assistant') return
      if (it.reasoning && showThinking) out.push('r:' + it.id)
      if (Array.isArray(it.calls)) it.calls.forEach(function (c, i) { out.push('t:' + it.id + ':' + (c.id || i)) })
    })
    return out
  }, [items, showThinking])
  function isStepOpen(key) {
    return Object.prototype.hasOwnProperty.call(stepOverrides, key) ? !!stepOverrides[key] : stepsDefault
  }
  const allStepsOpen = stepKeys.length > 0 && stepKeys.every(isStepOpen)
  function setOneStep(key, open) {
    setStepOverrides(function (prev) {
      if (Object.prototype.hasOwnProperty.call(prev, key) && !!prev[key] === !!open) return prev
      const next = Object.assign({}, prev)
      next[key] = !!open
      return next
    })
  }
  function toggleAllSteps() {
    const next = !allStepsOpen
    setStepsDefault(next)
    setStepOverrides({})
  }
  useEffect(function () {
    if (tab !== '对话') return
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [tab, liveItems.length, running, app.activeSessionId])
  useEffect(function () {
    setStepsDefault(false)
    setStepOverrides({})
  }, [app.activeSessionId])
  function onCopy(text, id) {
    try { navigator.clipboard.writeText(text) } catch { /* ignore */ }
    setCopiedId(id)
    setTimeout(function () { setCopiedId(null) }, 1400)
  }
  function switchTab(t) { app.setChatTab(t) }
  const wide = tab === '轨迹' || tab === '实验结果' || tab === '上下文' || tab === '集群协同' || tab === '会话画布' || tab === '记忆系统'
  const canvasTab = tab === '会话画布'
  return h('div', { className: 'cs-conversation' },
    h('header', { className: 'cs-conversation-header' },
      h('div', { className: 'cs-conversation-title' },
        h('strong', { title: title }, title),
        (chat && chat.id === app.activeSessionId ? !!chat.running : !!(meta && meta.running)) || app.sending ? h('span', { className: 'cs-conversation-lineage', style: { color: 'var(--color-accent-ink)' } }, '运行中') : null,
        session.model ? h('span', { className: 'cs-conversation-preset' }, app.modelName(session.provider, session.model)) : null
      ),
      h('div', { className: 'cs-conv-head-tools' },
        tab === '对话' && stepKeys.length > 0 ? h('button', {
          type: 'button', className: 'cs-icon-button cs-steps-toggle' + (allStepsOpen ? ' on' : ''),
          title: allStepsOpen ? '收合全部思考与执行步骤' : '展开全部思考与执行步骤',
          'aria-label': allStepsOpen ? '收合全部步骤' : '展开全部步骤', 'aria-pressed': allStepsOpen,
          onClick: toggleAllSteps,
        }, h(Icon, { name: allStepsOpen ? 'chevronsUp' : 'chevronsDown', size: 14 }), h('span', null, allStepsOpen ? '收合步骤' : '展开步骤')) : null,
        tab === '对话' ? h('button', {
          type: 'button', className: 'cs-icon-button cs-think-toggle' + (showThinking ? ' on' : ''),
          title: showThinking ? '隐藏对话中的思考过程' : '显示对话中的思考过程',
          'aria-label': showThinking ? '隐藏思考过程' : '显示思考过程', 'aria-pressed': showThinking,
          onClick: function () { app.setShowThinking(app.showThinking === false) },
        }, h(Icon, { name: showThinking ? 'eye' : 'eyeOff', size: 14 }), h('span', null, '思考')) : null,
        h('button', { type: 'button', className: 'cs-icon-button', title: '在 Harness 中打开此会话', onClick: function () { app.openHostSession(app.activeSessionId) } }, h(Icon, { name: 'external', size: 15 })),
        h('button', { type: 'button', className: 'cs-icon-button', title: '刷新会话', onClick: function () { app.refreshChat(true) } }, h(Icon, { name: 'refresh', size: 15 }))
      ),
      h('nav', { className: 'cs-conversation-tabs', 'aria-label': '会话视图' },
        h('div', { className: 'cs-conversation-segments', role: 'tablist' }, CHAT_TABS.map(function (t) {
          return h('button', { key: t, type: 'button', role: 'tab', 'aria-selected': tab === t, className: tab === t ? 'active' : '', onClick: function () { switchTab(t) } }, t)
        }))
      )
    ),
    h('main', { ref: listRef, className: 'cs-message-list' + (wide ? ' is-wide' : '') + (canvasTab ? ' is-canvas' : '') },
      h('div', { className: 'cs-message-column' },
        tab === '对话' ? h(React.Fragment, null,
          (session.hasMore ? h('div', { className: 'cs-load-earlier', style: { display: 'flex', justifyContent: 'center', marginBottom: '8px' } },
            h('span', { style: { padding: '3px 10px', borderRadius: '12px', background: 'var(--color-surface-2)', color: 'var(--color-ink-3)', fontSize: '11.5px' } }, '已加载最近 ' + items.length + ' 条事件（更早的记录在 Harness 中查看）')
          ) : null),
          chat && chat.error ? h('div', { className: 'cs-status-banner' }, h(Icon, { name: 'info', size: 14 }), h('span', null, '读取会话失败：' + chat.error)) : null,
          !items.length && !(chat && chat.loading) ? h('div', { className: 'cs-message-empty' }, running ? '正在等待第一条回复…' : '等待会话输入') : null,
          !items.length && chat && chat.loading ? h('div', { className: 'cs-message-empty' }, '正在读取会话…') : null,
          items.map(function (it) {
            if (it.kind === 'user') return h(UserMessage, { key: it.id, item: it, copied: copiedId === it.id, onCopy: onCopy })
            if (it.kind === 'assistant') {
              const rkey = 'r:' + it.id
              return h(AssistantMessage, {
                key: it.id, item: it, copied: copiedId === it.id, onCopy: onCopy, showThinking: showThinking,
                reasoningOpen: isStepOpen(rkey),
                onReasoningToggle: function (open) { setOneStep(rkey, open) },
                stepOpen: function (c, i) { return isStepOpen('t:' + it.id + ':' + (c.id || i)) },
                onStepToggle: function (c, i, open) { setOneStep('t:' + it.id + ':' + (c.id || i), open) },
              })
            }
            if (it.kind === 'status') return h('div', { key: it.id, className: 'cs-message-row is-status' }, it.text)
            return null
          }),
          app.pendingUser && app.pendingSessionId === app.activeSessionId ? h(UserMessage, { key: 'pending-user', item: { id: 'pending', text: app.pendingUser, time: null }, copied: false, onCopy: function () {} }) : null,
          running ? h(TypingRow, { since: runningSince }) : null,
          (session.statuses || []).filter(function (s) { return s.category === 'approval' }).length > 0 && !running
            ? h('div', { className: 'cs-status-banner' }, h(Icon, { name: 'info', size: 14 }), h('span', null, '该会话可能正在等待工具审批，请点击右上角在 Harness 原会话中处理。'))
            : null
        )
        : tab === '轨迹' ? h(TrajectoryTab, { session: session })
        : tab === '实验结果' ? h(ResultsPanel, { app: app, compact: false })
        : tab === '上下文' ? h(ContextTab, { session: session, app: app })
        : tab === '集群协同' ? h(ClusterTab, { app: app, session: session })
        : tab === '会话画布' ? h(CanvasTab, { session: session, app: app })
        : tab === '记忆系统' ? h(MemoryTab, { session: session, app: app })
        : null
      )
    ),
    h('footer', { className: 'cs-conversation-footer' },
      h(Composer, {
        variant: 'chat', value: app.draft, onChange: app.setDraft, onSend: app.sendDraft, onStop: app.stopTurn, running: running, stopBusy: app.cancelBusy, disabled: app.sending,
        models: app.models, modelChoice: app.sessionChoice, onEffortChange: app.chooseEffort, onNewChat: app.newSession,
      }),
      h('div', { className: 'cs-conversation-stats' },
        h('span', null, '轮 ' + ((session.stats || {}).turns || 0)),
        h('span', null, '步 ' + ((session.stats || {}).steps || 0)),
        h('span', null, '工具 ' + ((session.stats || {}).tools || 0)),
        h('span', null, 'token ' + fmtTok((session.stats || {}).tokensIn) + ' / ' + fmtTok((session.stats || {}).tokensOut))
      )
    )
  )
}
// ------------------------------------------------------------------
// collaboration network (SVG)
// ------------------------------------------------------------------
function shortLabel(s, n) {
  const t = textOf(s).trim() || '未命名'
  return t.length > n ? t.slice(0, n - 1) + '…' : t
}
function NetworkCanvas(props) {
  const app = props.app
  const session = props.session
  const compact = !!props.compact
  const [selected, setSelected] = useState(null)
  useEffect(function () { setSelected(null) }, [session.id, compact])
  const linked = app.state.tasks.filter(function (t) { return t.sessionId === session.id })
  const running = !!session.running
  const W = compact ? 260 : 760
  const H = compact ? 206 : 470
  const cx = compact ? 130 : 380
  const cy = compact ? 100 : 232
  const capR = compact ? 19 : 33
  const roleR = compact ? 13 : 22
  const rolePos = compact
    ? { explorer: [46, 46], worker: [214, 46], validator: [130, 178] }
    : { explorer: [132, 142], worker: [628, 142], validator: [380, 396] }
  const taskPos = []
  linked.slice(0, compact ? 3 : 6).forEach(function (t, i) {
    if (compact) {
      const rp = rolePos[t.role] || rolePos.worker
      const ang = (i * 137.5) * Math.PI / 180
      taskPos.push([Math.min(W - 12, Math.max(12, rp[0] + Math.cos(ang) * 26)), Math.min(H - 12, Math.max(12, rp[1] + Math.sin(ang) * 22))])
    } else {
      const ang = (-90 + i * (360 / Math.min(6, Math.max(1, linked.length)))) * Math.PI / 180
      taskPos.push([cx + Math.cos(ang) * 318, cy + Math.sin(ang) * 178])
    }
  })
  function curve(x1, y1, x2, y2, bend) {
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2
    const dx = x2 - x1, dy = y2 - y1
    const len = Math.max(1, Math.hypot(dx, dy))
    const ox = -dy / len * (bend || 0), oy = dx / len * (bend || 0)
    return 'M' + x1 + ' ' + y1 + ' Q' + (mx + ox) + ' ' + (my + oy) + ' ' + x2 + ' ' + y2
  }
  const nodes = []
  nodes.push(h('g', { key: 'edges' },
    ROLE_KEYS.filter(function (k) { return k !== 'lead' }).map(function (k) {
      const rp = rolePos[k]
      const color = 'var(--role-' + k + ')'
      return h('g', { key: 'e' + k },
        h('path', { d: curve(cx, cy, rp[0], rp[1], compact ? 8 : 26), fill: 'none', stroke: color, strokeWidth: compact ? 1.2 : 1.5, strokeOpacity: running ? 0.85 : 0.45, strokeDasharray: running ? '5 5' : 'none', className: running ? 'cs-edge-flow' : '' }),
        compact ? null : h('circle', { cx: (cx + rp[0]) / 2, cy: (cy + rp[1]) / 2, r: 2.4, fill: color, opacity: 0.9 })
      )
    }),
    linked.slice(0, compact ? 3 : 6).map(function (t, i) {
      const p = taskPos[i]
      const rp = rolePos[t.role] || rolePos.worker
      const st = t.status === 'done' ? 'var(--color-ok)' : t.status === 'blocked' ? 'var(--color-warn)' : t.status === 'running' ? 'var(--color-accent)' : 'var(--color-ink-4)'
      return h('path', { key: 'te' + i, d: curve(rp[0], rp[1], p[0], p[1], compact ? 5 : 18), fill: 'none', stroke: st, strokeWidth: compact ? 0.8 : 1, strokeOpacity: 0.45, strokeDasharray: '3 4' })
    })
  ))
  ROLE_KEYS.filter(function (k) { return k !== 'lead' }).forEach(function (k) {
    const rp = rolePos[k]
    const meta = ROLE_META[k]
    const color = 'var(--role-' + k + ')'
    const isSel = selected && selected.type === 'role' && selected.id === k
    nodes.push(h('g', { key: k, className: 'cs-node', onClick: function () { setSelected(isSel ? null : { type: 'role', id: k }) } },
      h('circle', { className: 'cs-node-halo', cx: rp[0], cy: rp[1], r: roleR + (compact ? 6 : 10), fill: color, opacity: isSel ? 0.32 : 0.14, style: { transition: 'opacity .2s' } }),
      h('circle', { cx: rp[0], cy: rp[1], r: roleR, fill: 'rgba(8,14,27,.92)', stroke: color, strokeWidth: isSel ? 2.4 : 1.5 }),
      h('circle', { cx: rp[0], cy: rp[1], r: roleR - (compact ? 4 : 7), fill: color, opacity: 0.2 }),
      h('text', { x: rp[0], y: rp[1] + (compact ? 3 : 4.5), textAnchor: 'middle', fill: color, fontSize: compact ? 9 : 13, fontWeight: 700 }, meta.label.slice(0, 1)),
      compact ? null : h('text', { x: rp[0], y: rp[1] + roleR + 19, textAnchor: 'middle', fill: 'var(--color-ink-1)', fontSize: 12, fontWeight: 600 }, meta.label),
      compact ? null : h('text', { x: rp[0], y: rp[1] + roleR + 34, textAnchor: 'middle', fill: 'var(--color-ink-3)', fontSize: 10.5 }, linked.filter(function (t) { return t.role === k }).length + ' 个任务')
    ))
  })
  // captain
  const capSel = selected && selected.type === 'lead'
  nodes.push(h('g', { key: 'lead', className: 'cs-node', onClick: function () { setSelected(capSel ? null : { type: 'lead' }) } },
    h('circle', { className: 'cs-node-halo', cx: cx, cy: cy, r: capR + (compact ? 7 : 12), fill: 'var(--color-accent)', opacity: capSel ? 0.3 : 0.13, style: { transition: 'opacity .2s' } }),
    h('circle', { cx: cx, cy: cy, r: capR, fill: 'rgba(8,14,27,.94)', stroke: 'var(--color-accent)', strokeWidth: capSel ? 2.4 : 1.6 }),
    h('circle', { cx: cx, cy: cy, r: capR - (compact ? 5 : 9), fill: 'var(--color-accent)', opacity: 0.2 }),
    h('text', { x: cx, y: cy + (compact ? 4 : 5), textAnchor: 'middle', fill: 'var(--color-accent-ink)', fontSize: compact ? 11 : 14, fontWeight: 700 }, '队长'),
    compact ? null : h('text', { x: cx, y: cy - capR - 14, textAnchor: 'middle', fill: 'var(--color-ink-1)', fontSize: 13, fontWeight: 650 }, shortLabel(session.title || '主会话', 16)),
    compact ? null : h('text', { x: cx, y: cy - capR - 30, textAnchor: 'middle', fill: 'var(--color-ink-4)', fontSize: 10 }, 'CORDISWARM · 主会话')
  ))
  // tasks
  linked.slice(0, compact ? 3 : 6).forEach(function (t, i) {
    const p = taskPos[i]
    const r = compact ? 6 : 11
    const st = t.status === 'done' ? 'var(--color-ok)' : t.status === 'blocked' ? 'var(--color-warn)' : t.status === 'running' ? 'var(--color-accent)' : 'var(--color-ink-3)'
    const isSel = selected && selected.type === 'task' && selected.id === t.id
    nodes.push(h('g', { key: t.id, className: 'cs-node', onClick: function () { setSelected(isSel ? null : { type: 'task', id: t.id }) } },
      h('circle', { className: 'cs-node-halo', cx: p[0], cy: p[1], r: r + (compact ? 4 : 8), fill: st, opacity: isSel ? 0.3 : 0.12 }),
      h('circle', { cx: p[0], cy: p[1], r: r, fill: 'rgba(8,14,27,.92)', stroke: st, strokeWidth: isSel ? 2 : 1.3 }),
      compact ? null : h('text', { x: p[0], y: p[1] + 4, textAnchor: 'middle', fill: st, fontSize: 10, fontWeight: 700 }, '任'),
      compact ? null : h('text', { x: p[0], y: p[1] + r + 15, textAnchor: 'middle', fill: 'var(--color-ink-2)', fontSize: 10.5 }, shortLabel(t.title, 9))
    ))
  })
  const stage = h('div', { className: 'cs-net-stage' },
    h('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': '蜂群协作网络' },
      h('defs', null,
        h('radialGradient', { id: 'cs-net-glow', cx: '50%', cy: '46%', r: '55%' },
          h('stop', { offset: '0%', stopColor: 'var(--color-accent)', stopOpacity: compact ? 0.1 : 0.14 }),
          h('stop', { offset: '100%', stopColor: 'var(--color-accent)', stopOpacity: 0 })
        )
      ),
      h('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#cs-net-glow)' }),
      compact ? null : h('g', { stroke: 'var(--color-stroke-1)', fill: 'none' },
        h('circle', { cx: cx, cy: cy, r: 150, strokeDasharray: '2 7', opacity: 0.7 }),
        h('circle', { cx: cx, cy: cy, r: 228, strokeDasharray: '2 9', opacity: 0.5 })
      ),
      h('g', null, nodes)
    ),
    compact ? null : h('div', { className: 'cs-net-tools' },
      h('span', { className: 'cs-chip' }, h('span', { className: 'cs-chip-dot', style: { background: 'var(--color-accent)' } }), '主会话'),
      h('span', { className: 'cs-chip' }, h('span', { className: 'cs-chip-dot', style: { background: 'var(--role-explorer)' } }), '委托'),
      h('span', { className: 'cs-chip' }, h('span', { className: 'cs-chip-dot', style: { background: 'var(--color-ok)' } }), '完成'),
      h('span', { className: 'cs-chip' }, h('span', { className: 'cs-chip-dot', style: { background: 'var(--color-warn)' } }), '阻塞')
    )
  )
  if (compact) return stage

  let detail
  if (!selected) {
    detail = h('div', { className: 'cs-net-detail' },
      h('h3', null, '蜂群拓扑'),
      h('p', null, '点击任意节点查看角色、会话或任务详情。'),
      h('div', { className: 'cs-net-rolelist' },
        ROLE_KEYS.map(function (k) {
          const m = ROLE_META[k]
          const color = k === 'lead' ? 'var(--color-accent)' : 'var(--role-' + k + ')'
          const cnt = k === 'lead' ? 1 : linked.filter(function (t) { return t.role === k }).length
          return h('div', { key: k, className: 'cs-net-role' },
            h('i', { style: { background: color } }, h(Icon, { name: m.icon, size: 13 })),
            h('span', null, m.label + ' · ' + m.desc),
            h('small', { style: { color: 'var(--color-ink-4)', fontFamily: 'var(--font-mono)' } }, String(cnt))
          )
        })
      )
    )
  } else if (selected.type === 'task') {
    const t = linked.find(function (x) { return x.id === selected.id })
    if (!t) detail = null
    else {
      const st = STATUS_META[t.status]
      detail = h('div', { className: 'cs-net-detail' },
        h('h3', null, t.title),
        h('p', null, '并行任务节点 · ' + ROLE_META[t.role].label + '负责'),
        h('dl', null,
          h('div', null, h('dt', null, '状态'), h('dd', null, st.label)),
          h('div', null, h('dt', null, '优先级'), h('dd', null, PRIORITY_META[t.priority])),
          h('div', { style: { gridColumn: '1 / -1' } }, h('dt', null, '说明'), h('dd', null, t.notes || '—'))
        ),
        h('div', { style: { marginTop: '10px', display: 'flex', gap: '6px', flexWrap: 'wrap' } },
          h('button', { type: 'button', className: 'cs-btn cs-btn-sm', onClick: function () { app.openView('tasks') } }, h(Icon, { name: 'board', size: 13 }), '打开并行任务'),
          h('button', { type: 'button', className: 'cs-btn cs-btn-sm cs-btn-ghost', onClick: function () { setSelected(null) } }, '取消选择')
        )
      )
    }
  } else if (selected.type === 'role') {
    const k = selected.id
    const meta = ROLE_META[k]
    const roleTasks = linked.filter(function (t) { return t.role === k })
    detail = h('div', { className: 'cs-net-detail' },
      h('h3', null, meta.label),
      h('p', null, meta.desc),
      h('dl', null,
        h('div', null, h('dt', null, '状态'), h('dd', null, roleTasks.some(function (t) { return t.status === 'running' }) ? '执行中' : '待命')),
        h('div', null, h('dt', null, '关联任务'), h('dd', null, String(roleTasks.length))),
        h('div', { style: { gridColumn: '1 / -1' } }, h('dt', null, '当前任务'), h('dd', null, roleTasks.map(function (t) { return t.title }).join('、') || '尚未分配任务'))
      ),
      h('div', { style: { marginTop: '10px', display: 'flex', gap: '6px', flexWrap: 'wrap' } },
        h('button', { type: 'button', className: 'cs-btn cs-btn-sm', onClick: function () { app.openView('tasks') } }, h(Icon, { name: 'plus', size: 13 }), '分配任务'),
        h('button', { type: 'button', className: 'cs-btn cs-btn-sm cs-btn-ghost', onClick: function () { setSelected(null) } }, '取消选择')
      )
    )
  } else {
    const st = session.stats || {}
    detail = h('div', { className: 'cs-net-detail' },
      h('h3', null, session.title || '主会话'),
      h('p', null, '队长 · 当前工作台主会话'),
      h('dl', null,
        h('div', null, h('dt', null, '状态'), h('dd', null, running ? '运行中' : '已收敛')),
        h('div', null, h('dt', null, '模型'), h('dd', null, session.model ? app.modelName(session.provider, session.model) : '—')),
        h('div', null, h('dt', null, '轮次'), h('dd', null, String(st.turns || 0))),
        h('div', null, h('dt', null, '工具调用'), h('dd', null, String(st.tools || 0)))
      ),
      h('div', { style: { marginTop: '10px', display: 'flex', gap: '6px', flexWrap: 'wrap' } },
        h('button', { type: 'button', className: 'cs-btn cs-btn-sm cs-btn-primary', onClick: function () { app.openSession(session.id) } }, h(Icon, { name: 'message', size: 13 }), '回到对话'),
        h('button', { type: 'button', className: 'cs-btn cs-btn-sm cs-btn-ghost', onClick: function () { setSelected(null) } }, '取消选择')
      )
    )
  }
  return h('div', { className: 'cs-net-layout' }, stage, detail || h('div', { className: 'cs-net-detail' }))
}

// ------------------------------------------------------------------
// results panel (shared by page, tab, monitor)
// ------------------------------------------------------------------
function deltaOf(r) {
  if (r.baseline === null || r.baseline === undefined) return null
  const d = Number(r.value) - Number(r.baseline)
  return Number.isFinite(d) ? d : null
}
function ResultsPanel(props) {
  const app = props.app
  const results = app.state.results
  const [form, setForm] = useState({ name: '', value: '', unit: '', baseline: '', dataset: '', split: '', note: '' })
  const [confirmId, setConfirmId] = useState(null)
  const [busy, setBusy] = useState(false)
  function set(k, v) { setForm(function (f) { const n = Object.assign({}, f); n[k] = v; return n }) }
  async function submit(e) {
    if (e) e.preventDefault()
    if (!form.name.trim() || form.value === '') { app.toast('请填写指标名称和当前值', true); return }
    setBusy(true)
    try {
      const body = { name: form.name, value: form.value, unit: form.unit, baseline: form.baseline === '' ? null : form.baseline, dataset: form.dataset, split: form.split, note: form.note }
      const data = await app.mutate('/results', body)
      app.toast(data.notice || '成果已记录')
      setForm({ name: '', value: '', unit: '', baseline: '', dataset: '', split: '', note: '' })
    } catch (err) { /* toast handled in mutate */ } finally { setBusy(false) }
  }
  function act(r, action) {
    setBusy(true)
    app.mutate('/results/update', { id: r.id, action: action }).then(function (data) { app.toast(data.notice || '已更新'); setConfirmId(null) }).catch(function () {}).then(function () { setBusy(false) })
  }
  return h('div', { className: 'cs-results-wrap' },
    h('form', { className: 'cs-card', onSubmit: submit },
      h('h3', null, h(Icon, { name: 'flask', size: 15 }), '记录实验成果'),
      h('div', { className: 'cs-form-grid' },
        h('label', { className: 'cs-field', style: { gridColumn: 'span 2' } }, h('span', null, '指标名称 ', h('em', null, '*')), h('input', { className: 'cs-input', placeholder: '例如 mAP@.5 / 验证集准确率', value: form.name, onChange: function (e) { set('name', e.target.value) }, maxLength: 80 })),
        h('label', { className: 'cs-field' }, h('span', null, '当前值 ', h('em', null, '*')), h('input', { className: 'cs-input', type: 'number', step: 'any', placeholder: '0.742', value: form.value, onChange: function (e) { set('value', e.target.value) } })),
        h('label', { className: 'cs-field' }, h('span', null, '单位'), h('input', { className: 'cs-input', placeholder: '% / ms', value: form.unit, onChange: function (e) { set('unit', e.target.value) }, maxLength: 24 })),
        h('label', { className: 'cs-field' }, h('span', null, '基线（可选）'), h('input', { className: 'cs-input', type: 'number', step: 'any', placeholder: '0.701', value: form.baseline, onChange: function (e) { set('baseline', e.target.value) } })),
        h('label', { className: 'cs-field' }, h('span', null, '数据集'), h('input', { className: 'cs-input', placeholder: 'VisDrone', value: form.dataset, onChange: function (e) { set('dataset', e.target.value) }, maxLength: 80 })),
        h('label', { className: 'cs-field' }, h('span', null, '划分'), h('input', { className: 'cs-input', placeholder: 'val / test', value: form.split, onChange: function (e) { set('split', e.target.value) }, maxLength: 40 })),
        h('label', { className: 'cs-field' }, h('span', null, '备注（可选）'), h('input', { className: 'cs-input', placeholder: '例如 加入注意力模块', value: form.note, onChange: function (e) { set('note', e.target.value) }, maxLength: 500 }))
      ),
      h('div', { className: 'cs-form-actions' },
        h('button', { type: 'submit', className: 'cs-btn cs-btn-primary', disabled: busy }, h(Icon, { name: 'plus', size: 14 }), '记录成果'),
        h('span', { style: { color: 'var(--color-ink-4)', fontSize: '11px' } }, '填写基线后会自动计算相对基线的差值。')
      )
    ),
    !results.length ? h('div', { className: 'cs-empty', style: { marginTop: '10px' } }, '还没有记录实验成果。写下第一个指标，让蜂群帮你追踪相对基线的差值。')
      : h('div', { className: 'cs-results-grid' }, results.map(function (r) {
          const d = deltaOf(r)
          const dcls = d === null || d === 0 ? 'cs-delta-flat' : d > 0 ? 'cs-delta-up' : 'cs-delta-down'
          return h('article', { key: r.id, className: 'cs-result' + (r.status === 'verified' ? ' is-verified' : '') },
            h('div', { className: 'cs-result-head' },
              h('div', null,
                h('div', { className: 'cs-result-name' }, r.name),
                h('div', { className: 'cs-result-meta' }, ((r.dataset || 'default') + ' / ' + (r.split || 'test')) + ' · ' + fmtDate(r.createdAt) + ' ' + fmtClock(r.createdAt))
              ),
              r.status === 'verified'
                ? h('span', { className: 'cs-chip cs-status-chip done' }, h('span', { className: 'cs-chip-dot' }), '已验证')
                : h('span', { className: 'cs-chip cs-status-chip queued' }, h('span', { className: 'cs-chip-dot' }), '草稿')
            ),
            r.note ? h('div', { className: 'cs-result-note' }, r.note) : null,
            h('div', { className: 'cs-result-metrics' },
              h('div', { className: 'cs-metric' }, h('span', null, '当前值'), h('b', { title: fmtWithUnit(r.value, r.unit) }, fmtWithUnit(r.value, r.unit))),
              h('div', { className: 'cs-metric' }, h('span', null, '基线'), h('b', null, r.baseline === null ? '—' : fmtWithUnit(r.baseline, r.unit))),
              h('div', { className: 'cs-metric' }, h('span', null, '差值'), h('b', { className: dcls }, d === null ? '—' : (d > 0 ? '+' : '') + fmtNum(d)))
            ),
            h('div', { className: 'cs-result-actions' },
              r.status === 'verified'
                ? h('button', { type: 'button', className: 'cs-btn cs-btn-sm', disabled: busy, onClick: function () { act(r, 'draft') } }, '改为草稿')
                : h('button', { type: 'button', className: 'cs-btn cs-btn-sm', disabled: busy, onClick: function () { act(r, 'verify') } }, h(Icon, { name: 'shield', size: 12 }), '验证'),
              confirmId === r.id
                ? h('button', { type: 'button', className: 'cs-btn cs-btn-danger cs-btn-sm', disabled: busy, onClick: function () { act(r, 'delete') } }, '确认删除')
                : h('button', { type: 'button', className: 'cs-btn cs-btn-ghost cs-btn-sm', title: '删除成果', disabled: busy, onClick: function () { setConfirmId(r.id) } }, h(Icon, { name: 'trash', size: 12 }), '删除')
            )
          )
        }))
  )
}

function ResultsPage(props) {
  const app = props.app
  const results = app.state.results
  const verified = results.filter(function (r) { return r.status === 'verified' }).length
  return h('div', { className: 'cs-view' },
    h('div', { className: 'cs-page' },
      h('div', { className: 'cs-page-head' },
        h('div', null,
          h('h2', null, '实验成果'),
          h('p', null, '共 ' + results.length + ' 条成果 · 已验证 ' + verified + ' 条 · 差值相对基线自动计算')
        ),
        h('div', { className: 'cs-page-actions' },
          h('button', { type: 'button', className: 'cs-btn', onClick: function () { app.openView('conversation') } }, h(Icon, { name: 'message', size: 14 }), '返回会话')
        )
      ),
      h(ResultsPanel, { app: app, compact: false })
    )
  )
}

// ------------------------------------------------------------------
// parallel tasks board
// ------------------------------------------------------------------
function TasksView(props) {
  const app = props.app
  const state = app.state
  const tasks = state.tasks
  const [form, setForm] = useState({ title: '', role: 'worker', priority: 'normal', sessionId: '', notes: '' })
  const [confirmId, setConfirmId] = useState(null)
  const [busy, setBusy] = useState(false)
  function set(k, v) { setForm(function (f) { const n = Object.assign({}, f); n[k] = v; return n }) }
  const counts = {
    total: tasks.length,
    running: tasks.filter(function (t) { return t.status === 'running' }).length,
    queued: tasks.filter(function (t) { return t.status === 'queued' || t.status === 'blocked' }).length,
    done: tasks.filter(function (t) { return t.status === 'done' }).length,
  }
  async function submit(e) {
    e.preventDefault()
    if (!form.title.trim()) { app.toast('请填写任务标题', true); return }
    setBusy(true)
    try {
      const data = await app.mutate('/tasks', { title: form.title, role: form.role, priority: form.priority, sessionId: form.sessionId || null, notes: form.notes })
      app.toast(data.notice || '任务已创建')
      setForm({ title: '', role: 'worker', priority: 'normal', sessionId: '', notes: '' })
    } catch (err) { /* mutate already toasted */ } finally { setBusy(false) }
  }
  function act(t, action) {
    setBusy(true)
    app.mutate('/tasks/update', { id: t.id, action: action }).then(function (data) { app.toast(data.notice || '任务状态已更新'); setConfirmId(null) }).catch(function () {}).then(function () { setBusy(false) })
  }
  function schedule() {
    setBusy(true)
    app.mutate('/tasks/schedule', {}).then(function (data) { app.toast(data.notice || '已推进队列') }).catch(function () {}).then(function () { setBusy(false) })
  }
  function TaskCard(t) {
    const st = STATUS_META[t.status] || STATUS_META.queued
    const rm = ROLE_META[t.role] || ROLE_META.worker
    const linked = app.sessions.find(function (s) { return s.id === t.sessionId })
    const actions = []
    if (t.status === 'queued') actions.push(['start', '开始', 'play'])
    if (t.status === 'running') { actions.push(['complete', '完成', 'check']); actions.push(['block', '阻塞', 'block']) }
    if (t.status === 'blocked') actions.push(['resume', '恢复', 'play'])
    if (t.status === 'running' || t.status === 'queued' || t.status === 'blocked') actions.push(['cancel', '取消', 'x'])
    if (t.status === 'done' || t.status === 'cancelled') actions.push(['reopen', '重开', 'refresh'])
    return h('article', { key: t.id, className: 'cs-task is-' + t.status },
      h('div', { className: 'cs-task-top' },
        h('h4', { className: 'cs-task-title' }, t.title),
        h('span', { className: 'cs-prio ' + t.priority }, PRIORITY_META[t.priority] || '普通')
      ),
      h('div', { className: 'cs-task-meta' },
        h('span', { className: 'cs-chip cs-status-chip ' + st.cls }, h('span', { className: 'cs-chip-dot' }), st.label),
        h('span', { className: 'cs-chip role-' + t.role }, h(Icon, { name: rm.icon, size: 11 }), rm.label)
      ),
      t.notes ? h('p', { className: 'cs-task-notes' }, t.notes) : null,
      t.sessionId ? h('button', { type: 'button', className: 'cs-session-link', title: '打开关联会话' + (linked ? '：' + linked.title : ''), onClick: function () { app.openSession(t.sessionId) } }, h(Icon, { name: 'message', size: 11 }), linked ? linked.title : t.sessionId) : null,
      h('div', { className: 'cs-task-time' }, (t.startedAt ? '开始 ' + fmtClock(t.startedAt) + ' · ' : '') + (t.finishedAt ? '结束 ' + fmtClock(t.finishedAt) + ' · ' : '') + '创建 ' + fmtDateTime(t.createdAt)),
      h('div', { className: 'cs-task-actions' },
        actions.map(function (a) {
          return h('button', { key: a[0], type: 'button', className: 'cs-btn cs-btn-sm', disabled: busy, onClick: function () { act(t, a[0]) } }, h(Icon, { name: a[2], size: 12 }), a[1])
        }),
        confirmId === t.id
          ? h('button', { type: 'button', className: 'cs-btn cs-btn-danger cs-btn-sm', disabled: busy, onClick: function () { act(t, 'delete') } }, '确认删除')
          : h('button', { type: 'button', className: 'cs-btn cs-btn-ghost cs-btn-sm', title: '删除任务', disabled: busy, onClick: function () { setConfirmId(t.id) } }, h(Icon, { name: 'trash', size: 12 }))
      )
    )
  }
  const queued = tasks.filter(function (t) { return t.status === 'queued' })
  const active = tasks.filter(function (t) { return t.status === 'running' || t.status === 'blocked' })
  const ended = tasks.filter(function (t) { return t.status === 'done' || t.status === 'cancelled' })
  return h('div', { className: 'cs-view' },
    h('div', { className: 'cs-page' },
      h('div', { className: 'cs-page-head' },
        h('div', null,
          h('h2', null, '并行任务'),
          h('p', null, '并发槽位 ' + counts.running + '/' + state.settings.maxConcurrent + ' · ' + (state.settings.autoSchedule ? '自动推进已开启（优先级 → 到达顺序）' : '自动推进已关闭') + ' · 蜂群调度契约：队列 / 槽位 / 阻塞 / 恢复')
        ),
        h('div', { className: 'cs-page-actions' },
          h('button', { type: 'button', className: 'cs-btn', disabled: busy, onClick: schedule }, h(Icon, { name: 'zap', size: 14 }), '自动推进'),
          h('button', { type: 'button', className: 'cs-btn', onClick: function () { app.openView('conversation') } }, h(Icon, { name: 'message', size: 14 }), '返回会话')
        )
      ),
      h('div', { className: 'cs-stats-row' },
        h('div', { className: 'cs-stat' }, h('span', null, h(Icon, { name: 'layers', size: 12 }), '全部任务'), h('b', null, counts.total)),
        h('div', { className: 'cs-stat is-run' }, h('span', null, h(Icon, { name: 'activity', size: 12 }), '运行中'), h('b', null, counts.running)),
        h('div', { className: 'cs-stat' }, h('span', null, h(Icon, { name: 'clock', size: 12 }), '排队 / 阻塞'), h('b', null, counts.queued)),
        h('div', { className: 'cs-stat is-done' }, h('span', null, h(Icon, { name: 'check', size: 12 }), '已完成'), h('b', null, counts.done))
      ),
      h('form', { className: 'cs-card', onSubmit: submit },
        h('h3', null, h(Icon, { name: 'plus', size: 15 }), '创建并行任务'),
        h('div', { className: 'cs-form-grid' },
          h('label', { className: 'cs-field', style: { gridColumn: 'span 2' } }, h('span', null, '任务标题 ', h('em', null, '*')), h('input', { className: 'cs-input', placeholder: '例如 撰写实验分析章节', value: form.title, onChange: function (e) { set('title', e.target.value) }, maxLength: 160 })),
          h('label', { className: 'cs-field' }, h('span', null, '执行角色'), h('select', { className: 'cs-select', value: form.role, onChange: function (e) { set('role', e.target.value) } }, ROLE_KEYS.map(function (k) { return h('option', { key: k, value: k }, ROLE_META[k].label + ' · ' + ROLE_META[k].desc) }))),
          h('label', { className: 'cs-field' }, h('span', null, '优先级'), h('select', { className: 'cs-select', value: form.priority, onChange: function (e) { set('priority', e.target.value) } }, ['high', 'normal', 'low'].map(function (p) { return h('option', { key: p, value: p }, PRIORITY_META[p]) }))),
          h('label', { className: 'cs-field' }, h('span', null, '关联会话（可选）'), h('select', { className: 'cs-select', value: form.sessionId, onChange: function (e) { set('sessionId', e.target.value) } },
            h('option', { value: '' }, '不关联会话'),
            app.sessions.map(function (s) { return h('option', { key: s.id, value: s.id }, s.title) })
          )),
          h('label', { className: 'cs-field' }, h('span', null, '说明（可选）'), h('input', { className: 'cs-input', placeholder: '任务边界 / 交付物 / 约束', value: form.notes, onChange: function (e) { set('notes', e.target.value) }, maxLength: 1000 }))
        ),
        h('div', { className: 'cs-form-actions' },
          h('button', { type: 'submit', className: 'cs-btn cs-btn-primary', disabled: busy }, h(Icon, { name: 'plus', size: 14 }), '添加到队列'),
          h('span', { style: { color: 'var(--color-ink-4)', fontSize: '11px' } }, '队列按并发槽位自动推进，可随时阻塞、恢复或取消。')
        )
      ),
      h('div', { className: 'cs-board' },
        h('section', { className: 'cs-col' },
          h('div', { className: 'cs-col-head' }, h('span', null, '等待执行'), h('small', null, String(queued.length))),
          queued.length ? queued.map(TaskCard) : h('div', { className: 'cs-empty' }, '队列为空，创建一个任务开始调度。')
        ),
        h('section', { className: 'cs-col' },
          h('div', { className: 'cs-col-head' }, h('span', null, '进行中'), h('small', null, String(active.length))),
          active.length ? active.map(TaskCard) : h('div', { className: 'cs-empty' }, '暂无运行中的任务。')
        ),
        h('section', { className: 'cs-col' },
          h('div', { className: 'cs-col-head' }, h('span', null, '已结束'), h('small', null, String(ended.length))),
          ended.length ? ended.map(TaskCard) : h('div', { className: 'cs-empty' }, '还没有已完成或取消的任务。')
        )
      )
    )
  )
}

function NetworkPage(props) {
  const app = props.app
  const sessions = app.sessions
  const currentId = app.netSessionId || app.activeSessionId || (sessions[0] && sessions[0].id) || ''
  const meta = sessions.find(function (s) { return s.id === currentId })
  const chat = app.chat && app.chat.id === currentId && app.chat.items && app.chat.items.length ? app.chat : null
  const session = chat || {
    id: currentId, title: meta ? meta.title : '尚无会话', running: meta ? meta.running : false,
    model: meta && meta.model ? meta.model.model : '', provider: meta && meta.model ? meta.model.provider : '',
    stats: { turns: 0, steps: 0, tools: 0, tokensIn: 0, tokensOut: 0 },
  }
  return h('div', { className: 'cs-view' },
    h('div', { className: 'cs-page' },
      h('div', { className: 'cs-page-head' },
        h('div', null,
          h('h2', null, '协作网络'),
          h('p', null, '真实会话作为队长节点，探索者 / 执行者 / 验证者与其并行任务组成蜂群协作拓扑')
        ),
        h('div', { className: 'cs-page-actions' },
          h('select', { className: 'cs-select', style: { width: '210px' }, value: currentId, onChange: function (e) { app.setNetSessionId(e.target.value) }, 'aria-label': '选择主会话' },
            sessions.length === 0 ? h('option', { value: '' }, '暂无会话') : null,
            sessions.map(function (s) { return h('option', { key: s.id, value: s.id }, s.title) })
          ),
          h('button', { type: 'button', className: 'cs-btn', onClick: function () { app.openView('conversation') } }, h(Icon, { name: 'message', size: 14 }), '返回会话')
        )
      ),
      currentId ? h('div', { className: 'cs-sub' },
        h(NetworkCanvas, { key: currentId, app: app, session: session, compact: false })
      ) : h('div', { className: 'cs-empty' }, '还没有任何会话。先在「蜂群工作台」开始一次对话，网络会自动把主会话与任务接入拓扑。')
    )
  )
}
const CSS3 = `
/* thinking visibility + expand/collapse toggles in conversation header */
.cs-conv-head-tools .cs-think-toggle,.cs-conv-head-tools .cs-steps-toggle{width:auto;min-width:0;padding:0 8px;gap:4px;border-radius:9px;font-size:11.5px;line-height:1;color:var(--color-ink-3)}
.cs-conv-head-tools .cs-think-toggle:hover,.cs-conv-head-tools .cs-steps-toggle:hover{color:var(--color-ink-1)}
.cs-conv-head-tools .cs-think-toggle.on,.cs-conv-head-tools .cs-steps-toggle.on{color:var(--color-accent-ink);background:var(--color-accent-soft);box-shadow:inset 0 0 0 1px rgba(67,215,239,.22)}
.cs-conv-head-tools .cs-think-toggle span,.cs-conv-head-tools .cs-steps-toggle span{line-height:1;white-space:nowrap}

/* session canvas tab */
.cs-message-list.is-canvas{overflow:hidden;padding:8px 10px 10px}
.cs-message-list.is-canvas .cs-message-column{height:100%;min-height:0;flex:1 1 auto;overflow:hidden}
.cs-canvas-tab{display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;container-type:inline-size;border:1px solid var(--color-stroke-1);border-radius:16px;background:var(--color-surface-0);box-shadow:0 8px 26px rgba(1,6,22,.22)}
.cs-cv-top{display:flex;flex:none;align-items:center;gap:9px;min-height:46px;padding:8px 11px;border-bottom:1px solid var(--color-stroke-1);background:var(--color-surface-1-solid)}
.cs-cv-brand{display:flex;min-width:0;flex:none;align-items:center;gap:7px}
.cs-cv-brand svg{color:var(--color-accent-ink);flex:none}
.cs-cv-brand strong{font-size:13.5px;font-weight:650;white-space:nowrap;letter-spacing:.01em}
.cs-cv-badge{flex:none;padding:2px 6px;border-radius:4px;background:var(--color-ink-1);color:var(--color-surface-0);font-size:9.5px;font-weight:600;line-height:1.3;white-space:nowrap}
.cs-cv-context{min-width:0;flex:1;overflow:hidden;color:var(--color-ink-4);font-size:11px;text-overflow:ellipsis;white-space:nowrap}
.cs-cv-switch{display:flex;flex:none;gap:2px;padding:2px;border:1px solid var(--color-stroke-2);border-radius:999px;background:var(--color-surface-2)}
.cs-cv-switch button{height:24px;padding:0 10px;border:0;border-radius:999px;background:transparent;color:var(--color-ink-3);font-size:11px;font-weight:550;white-space:nowrap;transition:background .15s,color .15s}
.cs-cv-switch button:hover{color:var(--color-ink-1)}
.cs-cv-switch button.on{background:var(--color-accent-soft);color:var(--color-accent-ink);box-shadow:inset 0 0 0 1px rgba(67,215,239,.26)}
.cs-cv-tools{display:flex;flex:none;align-items:center;gap:3px}
.cs-cv-tools button{display:inline-flex;height:26px;min-width:26px;align-items:center;justify-content:center;padding:0 5px;border:1px solid var(--color-stroke-1);border-radius:7px;background:var(--color-surface-1);color:var(--color-ink-3);font-size:11px;transition:background .15s,color .15s,border-color .15s}
.cs-cv-tools button:hover{color:var(--color-ink-1);border-color:var(--color-stroke-2);background:var(--color-interactive-hover)}
.cs-cv-tools .cs-cv-zoom{min-width:40px;padding:0 3px;border-color:transparent;background:transparent;color:var(--color-ink-4);font:500 10.5px var(--font-mono)}
.cs-cv-tools .cs-cv-zoom:hover{border-color:transparent;background:var(--color-interactive-hover);color:var(--color-ink-2)}
.cs-cv-body{position:relative;display:flex;flex:1;min-height:0;overflow:hidden}
.cs-cv-viewport{position:relative;flex:1;min-width:0;min-height:0;overflow:hidden;cursor:grab;touch-action:none;background-color:var(--color-bg);background-image:radial-gradient(circle at 20% 16%,rgba(67,215,239,.09),transparent 44%),radial-gradient(circle at 84% 76%,rgba(175,150,255,.09),transparent 48%),radial-gradient(rgba(137,168,230,.24) .8px,transparent .8px);background-size:auto,auto,22px 22px}
.csx-root[data-theme="light"] .cs-cv-viewport{background-image:radial-gradient(circle at 20% 16%,rgba(22,159,208,.1),transparent 44%),radial-gradient(circle at 84% 76%,rgba(123,92,224,.08),transparent 48%),radial-gradient(rgba(70,104,160,.24) .8px,transparent .8px)}
.cs-cv-viewport.dragging{cursor:grabbing}
.cs-cv-viewport::after{position:absolute;inset:0;z-index:0;pointer-events:none;content:'';background:radial-gradient(125% 90% at 50% 46%,transparent 56%,rgba(3,8,20,.42) 100%)}
.csx-root[data-theme="light"] .cs-cv-viewport::after{background:radial-gradient(125% 90% at 50% 46%,transparent 62%,rgba(120,145,190,.18) 100%)}
.cs-cv-stage{position:absolute;top:0;left:0;z-index:1;transform-origin:0 0;will-change:transform}
.cs-cv-svg{position:absolute;top:0;left:0;overflow:visible;pointer-events:none}
.cs-cv-lanes{position:absolute;inset:0;pointer-events:none}
.cs-cv-lane{position:absolute;top:14px;color:var(--color-ink-4);font:600 9px var(--font-mono);letter-spacing:.13em;text-transform:uppercase;white-space:nowrap;user-select:none;opacity:.82}
.cs-cv-lane::before{display:inline-block;width:5px;height:5px;margin-right:6px;border-radius:50%;background:currentColor;vertical-align:middle;content:''}
.cs-cv-node{position:absolute;display:flex;box-sizing:border-box;flex-direction:column;overflow:visible;padding:0;border:1px solid var(--color-stroke-2);border-radius:13px;background:linear-gradient(180deg,var(--color-surface-0) 0%,var(--color-surface-1-solid) 100%);box-shadow:0 8px 22px rgba(1,6,22,.34);cursor:grab;user-select:none;text-align:left;outline:none;transition:border-color .16s,box-shadow .16s}
.csx-root[data-theme="light"] .cs-cv-node{background:linear-gradient(180deg,#ffffff 0%,#f7faff 100%);box-shadow:0 6px 18px rgba(30,60,110,.12)}
.cs-cv-node:active{cursor:grabbing}
.cs-cv-node:hover,.cs-cv-node:focus-visible{border-color:var(--cs-node-accent,var(--color-accent-line));box-shadow:0 12px 28px rgba(1,6,22,.46)}
.cs-cv-node.selected{border-color:var(--cs-node-accent,var(--color-accent));box-shadow:0 0 0 2px rgba(67,215,239,.16),0 14px 32px rgba(1,6,22,.5)}
.csx-root[data-theme="light"] .cs-cv-node.selected{box-shadow:0 0 0 2px rgba(22,159,208,.16),0 12px 28px rgba(30,60,110,.2)}
.cs-cv-node.t-user,.cs-cv-tl-item.t-user,.cs-cv-inspector.t-user{--cs-node-accent:#43d7ef}
.cs-cv-node.t-think,.cs-cv-tl-item.t-think,.cs-cv-inspector.t-think{--cs-node-accent:#f0b35e}
.cs-cv-node.t-tools,.cs-cv-tl-item.t-tools,.cs-cv-inspector.t-tools{--cs-node-accent:#af96ff}
.cs-cv-node.t-assistant,.cs-cv-tl-item.t-assistant,.cs-cv-inspector.t-assistant{--cs-node-accent:#54d5ad}
.cs-cv-node.t-status,.cs-cv-tl-item.t-status,.cs-cv-inspector.t-status{--cs-node-accent:#ff7288}
.csx-root[data-theme="light"] .cs-cv-node.t-user,.csx-root[data-theme="light"] .cs-cv-tl-item.t-user,.csx-root[data-theme="light"] .cs-cv-inspector.t-user{--cs-node-accent:#169fd0}
.csx-root[data-theme="light"] .cs-cv-node.t-think,.csx-root[data-theme="light"] .cs-cv-tl-item.t-think,.csx-root[data-theme="light"] .cs-cv-inspector.t-think{--cs-node-accent:#c07a1c}
.csx-root[data-theme="light"] .cs-cv-node.t-tools,.csx-root[data-theme="light"] .cs-cv-tl-item.t-tools,.csx-root[data-theme="light"] .cs-cv-inspector.t-tools{--cs-node-accent:#7b5ce0}
.csx-root[data-theme="light"] .cs-cv-node.t-assistant,.csx-root[data-theme="light"] .cs-cv-tl-item.t-assistant,.csx-root[data-theme="light"] .cs-cv-inspector.t-assistant{--cs-node-accent:#159a76}
.cs-cv-handle{position:absolute;top:-8px;left:50%;display:grid;width:26px;height:14px;place-items:center;transform:translateX(-50%);border:1px solid var(--color-stroke-2);border-radius:4px;background:var(--color-surface-0);color:var(--color-ink-4);font-size:10px;letter-spacing:1.5px;line-height:1;pointer-events:none;transition:border-color .15s,color .15s}
.csx-root[data-theme="light"] .cs-cv-handle{background:#fff}
.cs-cv-node:hover .cs-cv-handle,.cs-cv-node.selected .cs-cv-handle{border-color:var(--cs-node-accent);color:var(--cs-node-accent)}
.cs-cv-dot{width:7px;height:7px;flex:none;border-radius:50%;background:var(--cs-node-accent,var(--color-accent));box-shadow:0 0 8px var(--cs-node-accent,var(--color-accent))}
.cs-cv-node-head{display:flex;align-items:center;gap:6px;padding:13px 11px 3px}
.cs-cv-kind{min-width:0;flex:1;overflow:hidden;color:var(--color-ink-2);font-size:10.5px;font-weight:600;letter-spacing:.02em;text-overflow:ellipsis;white-space:nowrap}
.cs-cv-time{flex:none;color:var(--color-ink-4);font:500 9.5px var(--font-mono)}
.cs-cv-title{display:block;margin:0;padding:0 11px;overflow:hidden;color:var(--color-ink-1);font-size:12.5px;font-weight:650;line-height:1.45;text-overflow:ellipsis;white-space:nowrap}
.cs-cv-excerpt{display:-webkit-box;margin:5px 11px 0;flex:1;min-height:0;overflow:hidden;color:var(--color-ink-3);font-size:11px;line-height:1.55;overflow-wrap:anywhere;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.cs-cv-foot{display:flex;align-items:center;gap:5px;margin-top:auto;padding:7px 10px 8px;min-width:0}
.cs-cv-chip{display:inline-flex;align-items:center;height:18px;padding:0 6px;border:1px solid var(--color-stroke-1);border-radius:999px;background:var(--color-surface-2);color:var(--color-ink-3);font-size:9.5px;white-space:nowrap}
.cs-cv-chip.accent{border-color:var(--cs-node-accent,var(--color-accent-line));color:var(--cs-node-accent,var(--color-accent-ink));background:transparent}
.cs-cv-expand{display:inline-flex;flex:none;align-items:center;gap:3px;margin-left:auto;color:var(--color-ink-4);font-size:10px;white-space:nowrap;transition:color .15s}
.cs-cv-node:hover .cs-cv-expand,.cs-cv-node.selected .cs-cv-expand{color:var(--cs-node-accent,var(--color-accent-ink))}
.cs-cv-node.is-pending{border-style:dashed}
.cs-cv-node.is-pending .cs-cv-dot{animation:cs-pulse 1.2s ease-in-out infinite}
.cs-cv-edge{fill:none;stroke-width:1.6;opacity:.58;transition:opacity .15s,stroke-width .15s}
.cs-cv-edge.t-user{stroke:#43d7ef}
.cs-cv-edge.t-think{stroke:#f0b35e}
.cs-cv-edge.t-tools{stroke:#af96ff}
.cs-cv-edge.t-assistant{stroke:#54d5ad}
.cs-cv-edge.t-status{stroke:#ff7288}
.csx-root[data-theme="light"] .cs-cv-edge{opacity:.72}
.cs-cv-edge.is-active{opacity:1;stroke-width:2.2}
.cs-cv-edge.is-flow{stroke-dasharray:5 5;animation:cs-dash 1.3s linear infinite}
.cs-cv-legend{position:absolute;left:12px;bottom:11px;z-index:4;display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;max-width:calc(100% - 24px);padding:5px 9px;border:1px solid var(--color-stroke-1);border-radius:10px;background:rgba(8,14,27,.76);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:var(--color-ink-3);font-size:10px;line-height:1.2;pointer-events:none}
.csx-root[data-theme="light"] .cs-cv-legend{background:rgba(250,252,255,.88)}
.cs-cv-legend span{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.cs-cv-legend i{display:block;width:6px;height:6px;border-radius:50%}
.cs-cv-legend em{color:var(--color-ink-4);font-style:normal;white-space:nowrap}
.cs-cv-body.has-inspector .cs-cv-legend{display:none}
.cs-cv-inspector{position:absolute;left:12px;right:12px;bottom:10px;z-index:6;display:flex;max-height:42%;min-height:132px;flex-direction:column;overflow:hidden;border:1px solid var(--color-stroke-2);border-top:2px solid var(--cs-node-accent,var(--color-accent));border-radius:13px;background:var(--color-surface-0);box-shadow:0 18px 44px rgba(1,6,22,.55);animation:cs-inspector-up .2s var(--ease-out) both}
.csx-root[data-theme="light"] .cs-cv-inspector{background:#fbfdff;box-shadow:0 14px 34px rgba(30,60,110,.2)}
.cs-cv-insp-head{display:flex;flex:none;align-items:center;gap:6px;padding:10px 10px 4px 12px;color:var(--color-ink-3);font-size:11px}
.cs-cv-insp-head>span:nth-child(2){min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-cv-insp-head button{display:grid;width:22px;height:22px;flex:none;place-items:center;border:0;border-radius:6px;background:transparent;color:var(--color-ink-3)}
.cs-cv-insp-head button:hover{background:var(--color-interactive-hover);color:var(--color-ink-1)}
.cs-cv-insp-title{padding:0 12px;color:var(--color-ink-1);font-size:13px;font-weight:650;line-height:1.5;word-break:break-word}
.cs-cv-insp-meta{display:flex;flex:none;flex-wrap:wrap;gap:4px;padding:8px 12px 0}
.cs-cv-insp-scroll{flex:1;min-height:0;overflow-y:auto;padding:12px 12px 16px;overscroll-behavior:contain}
.cs-cv-insp-label{display:block;margin-bottom:6px;color:var(--color-ink-4);font-size:9.5px;letter-spacing:.09em;text-transform:uppercase}
.cs-cv-insp-text{margin:0;color:var(--color-ink-2);font-size:11.5px;line-height:1.72;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text}
.cs-cv-insp-call{margin-bottom:8px;padding:8px;border:1px solid var(--color-stroke-1);border-radius:9px;background:var(--color-surface-2)}
.cs-cv-insp-call strong{display:flex;align-items:center;gap:5px;color:var(--color-accent-ink);font:600 11px var(--font-mono);word-break:break-all}
.cs-cv-insp-call pre{margin:5px 0 0;max-height:130px;overflow:auto;color:var(--color-ink-3);font:10.5px/1.55 var(--font-mono);white-space:pre-wrap;word-break:break-word}
.cs-cv-timeline{position:relative;flex:1;min-width:0;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:9px;padding:14px 16px 22px;background:var(--color-bg);background-image:radial-gradient(rgba(137,168,230,.16) .8px,transparent .8px);background-size:22px 22px}
.cs-cv-tl-item{display:flex;flex:none;align-items:flex-start;gap:9px;width:100%;padding:11px 12px;border:1px solid var(--color-stroke-1);border-left:3px solid var(--cs-node-accent,var(--color-accent));border-radius:11px;background:var(--color-surface-1);color:inherit;text-align:left;box-shadow:0 4px 14px rgba(1,6,22,.18);transition:border-color .15s,background .15s,transform .15s}
.cs-cv-tl-item:hover{border-color:var(--cs-node-accent,var(--color-accent-line));background:var(--color-surface-2);transform:translateX(2px)}
.cs-cv-tl-item.selected{border-color:var(--cs-node-accent,var(--color-accent));box-shadow:0 0 0 2px rgba(67,215,239,.13)}
.cs-cv-tl-item .cs-cv-dot{margin-top:4px}
.cs-cv-tl-main{display:flex;min-width:0;flex:1;flex-direction:column}
.cs-cv-tl-head{display:flex;align-items:center;gap:7px;color:var(--color-ink-3);font-size:10.5px}
.cs-cv-tl-head span+span::before{margin-right:7px;color:var(--color-ink-4);content:'·'}
.cs-cv-tl-head time{margin-left:auto;color:var(--color-ink-4);font:500 10px var(--font-mono)}
.cs-cv-tl-title{margin:4px 0 0;overflow:hidden;color:var(--color-ink-1);font-size:12.5px;font-weight:620;line-height:1.45;text-overflow:ellipsis;white-space:nowrap}
.cs-cv-tl-excerpt{display:-webkit-box;margin-top:3px;overflow:hidden;color:var(--color-ink-3);font-size:11.5px;line-height:1.6;overflow-wrap:anywhere;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.cs-cv-empty{display:flex;flex:1;min-height:280px;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:30px;text-align:center;color:var(--color-ink-3);background-color:var(--color-bg);background-image:radial-gradient(rgba(137,168,230,.2) .8px,transparent .8px);background-size:22px 22px}
.cs-cv-empty-mark{display:grid;width:56px;height:56px;place-items:center;border:1px solid var(--color-stroke-2);border-radius:17px;background:var(--color-surface-1);color:var(--color-accent-ink);box-shadow:0 8px 22px rgba(1,6,22,.25)}
.cs-cv-empty strong{color:var(--color-ink-1);font-size:14px;font-weight:650}
.cs-cv-empty span{max-width:320px;font-size:11.5px;line-height:1.75}
.cs-cv-empty button{margin-top:4px;height:31px;padding:0 13px;border:1px solid var(--color-accent-line);border-radius:9px;background:var(--color-accent-soft);color:var(--color-accent-ink);font-size:11.5px;font-weight:600}
.cs-cv-empty button:hover{background:var(--color-interactive-active)}
@keyframes cs-inspector-up{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@container (max-width:600px){
  .cs-cv-context{display:none}
}
@container (max-width:520px){
  .cs-cv-badge{display:none}
  .cs-cv-brand strong{font-size:12.5px}
  .cs-cv-top{gap:6px;padding:7px 8px}
  .cs-cv-tools button{min-width:24px;height:24px}
  .cs-cv-tools .cs-cv-zoom{min-width:34px}
}
@container (max-width:460px){
  .cs-cv-inspector{left:8px;right:8px;bottom:8px;max-height:48%}
  .cs-cv-legend em{display:none}
}
@media (prefers-reduced-motion:reduce){
  .cs-cv-edge.is-flow,.cs-cv-node.is-pending .cs-cv-dot{animation:none}
}
.cs-palette-item .mini-swatch{width:6px;height:6px;border-radius:50%;flex:none;background:var(--color-accent)}
.cs-net-layout{grid-template-columns:minmax(0,1fr)}
.cs-net-rolelist{grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}
.cs-net-detail dl{grid-template-columns:repeat(auto-fit,minmax(110px,1fr))}
.cs-theme-choice{white-space:nowrap;flex:none}
.cs-theme-row{flex:none;flex-wrap:wrap;justify-content:flex-end}
.cs-settings-body .cs-set-row{padding:15px 0}
.cs-session-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-dock-nav button.cs-dock-collapse{flex:none;width:28px;padding:0}
.v2-emblem{filter:drop-shadow(0 0 18px rgba(67,215,239,.26))}
.cs-row-mini{display:inline-flex;align-items:center;gap:1px;flex:none;opacity:.5;transition:opacity .15s}
.cs-session-row:hover .cs-row-mini{opacity:1}
.cs-row-action{display:grid;width:20px;height:20px;place-items:center;border:0;border-radius:6px;background:transparent;color:var(--color-ink-4)}
.cs-row-action:hover{background:var(--color-interactive-hover);color:var(--color-ink-1)}
.cs-row-action.on{color:var(--color-accent-ink)}
.csx-root ::-webkit-scrollbar{width:6px;height:6px}
.csx-root ::-webkit-scrollbar-thumb{background:rgba(137,168,230,.24);border-radius:4px}
.csx-root ::-webkit-scrollbar-thumb:hover{background:rgba(137,168,230,.4)}
.csx-root ::-webkit-scrollbar-track{background:transparent}
.cs-call-list{margin:2px 0 3px}
.cs-brand:hover .cs-brand-copy strong{color:var(--color-accent-ink)}
.cs-view{animation:cs-fade .22s var(--ease-out) both}
.cs-net-detail .cs-btn{margin-top:0}
.cs-palette-item .mini-swatch{width:6px;height:6px;border-radius:50%;flex:none;background:var(--color-accent)}
.cs-notif-tag{flex:none;padding:1px 6px;border-radius:999px;font-size:10px;background:var(--color-surface-2);color:var(--color-ink-3)}
.cs-side-tools .badge{margin-left:2px;font-family:var(--font-mono);font-size:9.5px;color:var(--color-accent-ink)}
`

// ------------------------------------------------------------------
// right dock: monitor + plugins
// ------------------------------------------------------------------
function MonitorPanel(props) {
  const app = props.app
  const [section, setSection] = useState('概览')
  const [digest, setDigest] = useState(null)
  const focusId = app.monitorTarget || app.activeSessionId || ''
  const meta = app.sessions.find(function (s) { return s.id === focusId })
  const activeChat = app.chat && app.chat.id === focusId ? app.chat : null

  useEffect(function () {
    if (!focusId || activeChat) { setDigest(null); return undefined }
    let alive = true
    async function load() {
      try {
        const r = await api('/chat/digest?sessionId=' + encodeURIComponent(focusId))
        if (alive) setDigest(r.digest)
      } catch (e) { if (alive) setDigest({ id: focusId, error: e.message, messages: [] }) }
    }
    load()
    const t = setInterval(load, 3200)
    return function () { alive = false; clearInterval(t) }
  }, [focusId, !!activeChat])

  const session = activeChat || {
    id: focusId,
    title: (meta && meta.title) || (digest && digest.title) || '会话',
    running: meta ? meta.running : (digest ? !!digest.running : false),
    model: (meta && meta.model && meta.model.model) || (digest && digest.model) || '',
    provider: (meta && meta.model && meta.model.provider) || (digest && digest.provider) || '',
    stats: (digest && digest.stats) || { turns: 0, steps: 0, tools: 0, tokensIn: 0, tokensOut: 0 },
    workspace: meta ? meta.workspace : '',
    items: [],
  }
  const running = !!session.running || (!!activeChat && !!app.sending)
  let updates = []
  if (activeChat) {
    updates = (activeChat.items || []).filter(function (it) { return (it.kind === 'assistant' && it.text) || it.kind === 'user' || it.kind === 'status' })
      .slice(-6).reverse().map(function (it) { return { id: it.id, kind: it.kind, content: it.text, receivedAt: it.time } })
  } else if (digest && Array.isArray(digest.messages)) {
    updates = digest.messages
  }

  const runningCount = app.sessions.filter(function (s) { return s.running }).length
  const activeTasks = app.state.tasks.filter(function (t) { return t.status === 'queued' || t.status === 'running' || t.status === 'blocked' })
  const secBtn = function (t) { return h('button', { key: t, type: 'button', className: section === t ? 'on' : '', onClick: function () { setSection(t) } }, t) }

  return h('div', { className: 'monitor' },
    h('div', { className: 'pick' },
      h(Icon, { name: 'radio', size: 15 }),
      h('select', { value: app.monitorTarget, onChange: function (e) { app.setMonitorTarget(e.target.value) }, 'aria-label': '选择监控会话' },
        h('option', { value: '' }, '跟随主会话'),
        app.sessions.map(function (s) { return h('option', { key: s.id, value: s.id }, s.title) })
      )
    ),
    !app.hostOnline ? h('p', { className: 'warn', role: 'alert' }, '连接中断 · 正在重连会话服务…') : null,
    focusId ? h(React.Fragment, null,
      h('header', null,
        h('strong', { title: session.title }, session.title),
        h('span', null, running ? '运行中' : '待命')
      ),
      focusId !== app.activeSessionId
        ? h('div', { className: 'swap' }, h('button', { type: 'button', onClick: function () { app.openSession(focusId) } }, '切换到主会话 ', h(Icon, { name: 'arrowUpRight', size: 13 })))
        : null,
      h('nav', null, secBtn('概览'), secBtn('协作网络'), secBtn('实验结果')),
      section === '概览' ? h(React.Fragment, null,
        h('h4', null, h(Icon, { name: 'activity', size: 15 }), '最新动态'),
        digest && digest.error ? h('p', { className: 'monitor-empty' }, '读取失败：' + digest.error) : null,
        !updates.length ? h('p', { className: 'monitor-empty' }, running ? '正在等待回复…' : '还没有消息') : null,
        updates.map(function (m, i) {
          const label = m.kind === 'user' ? '用户' : m.kind === 'assistant' ? '回复' : m.kind === 'status' ? '状态' : m.kind
          return h('details', { key: (m.id || 'm') + i },
            h('summary', null, label + ' · ' + fmtClock(m.receivedAt)),
            h('div', null, m.content)
          )
        })
      ) : null,
      section === '协作网络' ? h(React.Fragment, null,
        h('div', { style: { display: 'flex', justifyContent: 'flex-end', marginBottom: '6px' } },
          h('button', { type: 'button', className: 'cs-btn cs-btn-sm cs-btn-ghost', onClick: function () { app.setNetSessionId(focusId); app.openView('network') } }, '展开网络 ', h(Icon, { name: 'arrowUpRight', size: 12 }))
        ),
        h(NetworkCanvas, { app: app, session: session, compact: true })
      ) : null,
      section === '实验结果' ? h(React.Fragment, null,
        !app.state.results.length ? h('p', { className: 'monitor-empty' }, '还没有记录实验成果。') :
          app.state.results.slice(0, 4).map(function (r) {
            const d = deltaOf(r)
            return h('div', { key: r.id, className: 'mini-result' },
              h('span', { style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, r.name),
              h('b', null, fmtWithUnit(r.value, r.unit) + (d === null ? '' : ' (' + (d > 0 ? '+' : '') + fmtNum(d) + ')'))
            )
          }),
        h('button', { type: 'button', className: 'cs-btn cs-btn-sm', style: { width: '100%', marginTop: '4px' }, onClick: function () { app.openView('results') } }, h(Icon, { name: 'flask', size: 12 }), '管理全部成果')
      ) : null
    ) : h(React.Fragment, null,
      h('div', { className: 'scope' },
        h('svg', { viewBox: '0 0 260 200', 'aria-hidden': 'true' },
          h('g', { transform: 'translate(130 100)', fill: 'none', stroke: 'currentColor' },
            [68, 79, 92].map(function (r) { return h('circle', { key: r, r: r, opacity: '.17' }) }),
            h('circle', { r: 85, strokeDasharray: '1 5', opacity: '.6', strokeWidth: 4 }),
            h('path', { d: 'M-115 0H-70M70 0H115M0 -97V-72M0 72V97', opacity: '.55' }),
            h('g', { className: 'scan' },
              h('circle', { r: 79, strokeDasharray: '78 418', strokeWidth: 2, stroke: 'var(--color-accent-ink)' }),
              h('circle', { cx: 44, cy: 66, r: 3, fill: 'currentColor', stroke: 'none' })
            )
          )
        ),
        h('div', null, h('b', null, String(runningCount)), '运行中')
      ),
      h('div', { className: 'counts' },
        h('div', null, h('b', null, String(app.state.tasks.filter(function (t) { return t.status === 'queued' }).length)), '等待执行'),
        h('div', null, h('b', null, String(app.state.tasks.filter(function (t) { return t.status === 'blocked' }).length)), '待处理'),
        h('div', null, h('b', null, String(app.state.tasks.filter(function (t) { return t.status === 'done' }).length)), '已完成')
      ),
      h('h4', null, h(Icon, { name: 'layers', size: 15 }), '活动任务'),
      activeTasks.length === 0 ? h('p', { className: 'empty' }, '暂无活动任务', h('br'), '选择会话后可在这里追踪执行进度')
        : activeTasks.slice(0, 6).map(function (t) {
            const st = STATUS_META[t.status]
            return h('button', { key: t.id, type: 'button', className: 'task', onClick: function () { if (t.sessionId) app.setMonitorTarget(t.sessionId); else app.openView('tasks') } },
              h('span', null, t.title),
              h('small', null, st.label),
              h(Icon, { name: 'chevronRight', size: 13 })
            )
          }),
      h('h4', null, h(Icon, { name: 'sparkles', size: 15 }), '最近动态'),
      app.state.activity.length === 0 ? h('p', { className: 'monitor-empty' }, '暂无动态。创建任务或记录成果后会出现在这里。')
        : app.state.activity.slice(0, 5).map(function (a) {
            return h('details', { key: a.id }, h('summary', null, fmtClock(a.at) + ' · ' + a.text))
          })
    )
  )
}

function Dock(props) {
  const app = props.app
  const s = app.state
  const cards = [
    { key: 'tasks', view: 'tasks', cls: 'is-tasks', icon: 'board', title: '并行任务', desc: '排队 / 槽位 / 阻塞 / 恢复，并发上限 ' + s.settings.maxConcurrent, count: s.tasks.filter(function (t) { return t.status === 'running' }).length + ' / ' + s.tasks.length },
    { key: 'results', view: 'results', cls: 'is-results', icon: 'flask', title: '实验成果', desc: '记录指标与基线，自动计算差值并验证', count: String(s.results.length) },
    { key: 'network', view: 'network', cls: 'is-network', icon: 'network', title: '协作网络', desc: '查看主会话与蜂群角色的完整协作拓扑', count: String(app.sessions.length) },
  ]
  return h('aside', { className: 'cs-dock', 'aria-label': '右侧栏' },
    h('div', { className: 'cs-dock-nav' },
      h('button', { type: 'button', className: app.dockTab === 'monitor' ? 'on' : '', onClick: function () { app.setDockTab('monitor') } }, h(Icon, { name: 'radio', size: 13 }), '实时监控'),
      h('button', { type: 'button', className: app.dockTab === 'plugins' ? 'on' : '', onClick: function () { app.setDockTab('plugins') } }, h(Icon, { name: 'blocks', size: 13 }), '插件'),
      h('button', { type: 'button', className: 'cs-dock-collapse', title: '收起右侧栏', 'aria-label': '收起右侧栏', onClick: function () { app.setDockCollapsed(true) } }, h(Icon, { name: 'collapse', size: 13 }))
    ),
    h('div', { className: 'cs-dock-body' },
      app.dockTab === 'monitor' ? h(MonitorPanel, { app: app }) : h('div', { className: 'cs-dock-plugins' },
        h('p', { className: 'plug-tip' }, 'CordiSwarm 工作台插件 · 一键进入蜂群调度、成果与协作视图。'),
        cards.map(function (c) {
          return h('button', { key: c.key, type: 'button', className: 'cs-plugin-card ' + c.cls, onClick: function () { if (c.view === 'network') app.setNetSessionId(app.activeSessionId || ''); app.openView(c.view) } },
            h('span', { className: 'cs-plugin-ico' }, h(Icon, { name: c.icon, size: 17 })),
            h('span', { className: 'cs-plugin-copy' }, h('strong', null, c.title, h('span', { className: 'cs-plugin-count' }, c.count)), h('small', null, c.desc)),
            h(Icon, { name: 'chevronRight', size: 14 })
          )
        }),
        h('button', { type: 'button', className: 'cs-plugin-card', onClick: function () { app.setSettingsOpen(true) } },
          h('span', { className: 'cs-plugin-ico' }, h(Icon, { name: 'settings', size: 17 })),
          h('span', { className: 'cs-plugin-copy' }, h('strong', null, '工作台设置'), h('small', null, '外观、调度并发、蜂群粒子与数据位置')),
          h(Icon, { name: 'chevronRight', size: 14 })
        )
      )
    )
  )
}

// ------------------------------------------------------------------
// sidebar
// ------------------------------------------------------------------
function Sidebar(props) {
  const app = props.app
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [collapsed, setCollapsed] = useState(function () { return readLS(LS.collapsed, []) })
  const [showAll, setShowAll] = useState({})
  const sessions = app.sessions

  function toggleGroup(name) {
    setCollapsed(function (prev) {
      const next = prev.includes(name) ? prev.filter(function (x) { return x !== name }) : prev.concat([name])
      writeLS(LS.collapsed, next)
      return next
    })
  }
  function togglePin(id) {
    app.setPins(function (prev) { const next = prev.includes(id) ? prev.filter(function (x) { return x !== id }) : prev.concat([id]); writeLS(LS.pins, next); return next })
  }
  function toggleStar(id) {
    app.setStars(function (prev) { const next = prev.includes(id) ? prev.filter(function (x) { return x !== id }) : prev.concat([id]); writeLS(LS.stars, next); return next })
  }
  const taskBusy = function (sid) {
    return app.state.tasks.some(function (t) { return t.sessionId === sid && (t.status === 'running' || t.status === 'blocked' || t.status === 'queued') })
  }
  const filtered = useMemo(function () {
    const q = query.trim().toLowerCase()
    return sessions.filter(function (s) {
      if (filter === 'pin' && !app.pins.includes(s.id)) return false
      if (filter === 'star' && !app.stars.includes(s.id)) return false
      if (statusFilter === 'running' && !s.running) return false
      if (statusFilter === 'wait' && !(s.running || taskBusy(s.id))) return false
      if (statusFilter === 'done' && s.running) return false
      if (!q) return true
      const model = s.model ? app.modelName(s.model.provider, s.model.model) : ''
      return [s.title, s.workspace, model, s.id].join(' ').toLowerCase().includes(q)
    })
  }, [sessions, query, filter, statusFilter, app.pins, app.stars, app.state.tasks])
  const groups = useMemo(function () {
    const map = new Map()
    for (const s of filtered) {
      const key = s.workspace || '未归属工作区'
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(s)
    }
    return Array.from(map.entries()).map(function (e) { return { name: e[0], items: e[1] } })
  }, [filtered])
  const chip = function (key, label, cur, set) {
    return h('button', { key: key, type: 'button', className: 'cs-filter-chip' + (cur === key ? ' on' : ''), onClick: function () { set(key) } }, label)
  }

  return h('aside', { className: 'cs-sidebar', 'aria-label': '会话侧栏' },
    h('div', { className: 'cs-brand-row' },
      h('button', { type: 'button', className: 'cs-brand', title: 'CordiSwarm 工作台', onClick: function () { app.newSession() } },
        h('span', { className: 'cs-brand-mark' }, h(Icon, { name: 'orbit', size: 19, strokeWidth: 1.6 })),
        h('span', { className: 'cs-brand-copy' }, h('strong', null, 'CordiSwarm'), h('small', null, '科研蜂群 · 2.0'))
      ),
      h('button', { type: 'button', className: 'cs-icon-button', title: '折叠侧栏', onClick: function () { app.toast('侧栏会随窗口宽度自动收起') } }, h(Icon, { name: 'collapse', size: 15 }))
    ),
    h('button', { type: 'button', className: 'cs-new-session', title: '新建会话（Ctrl + Shift + O）', onClick: function () { app.newSession() } },
      h(Icon, { name: 'plus', size: 15, strokeWidth: 2 }), '新会话'
    ),
    h('div', { className: 'cs-sidebar-middle' },
      h('div', { className: 'cs-section-head' },
        h('strong', null, '历史会话'),
        h('span', { style: { display: 'inline-flex', gap: '2px' } },
          h('button', { type: 'button', className: 'cs-icon-button', style: { width: '24px', height: '24px', minWidth: '24px' }, title: '筛选：置顶与收藏', onClick: function () { setFilter(filter === 'all' ? 'pin' : 'all') } }, h(Icon, { name: 'filter', size: 13 })),
          h('button', { type: 'button', className: 'cs-icon-button', style: { width: '24px', height: '24px', minWidth: '24px' }, title: '展开全部工作区', onClick: function () { setCollapsed([]); writeLS(LS.collapsed, []) } }, h(Icon, { name: 'layers', size: 13 }))
        )
      ),
      h('div', { className: 'cs-history-search-wrap' },
        h(Icon, { name: 'search', size: 13 }),
        h('input', { className: 'cs-history-search', type: 'search', placeholder: '搜索历史会话', value: query, onChange: function (e) { setQuery(e.target.value) }, 'aria-label': '搜索历史会话' })
      ),
      h('div', { className: 'cs-filter-chips' },
        chip('all', '全部', filter, setFilter), chip('pin', '置顶', filter, setFilter), chip('star', '收藏', filter, setFilter),
        chip('all', '全部状态', statusFilter, setStatusFilter), chip('running', '运行中', statusFilter, setStatusFilter), chip('wait', '待处理', statusFilter, setStatusFilter), chip('done', '已完成', statusFilter, setStatusFilter)
      ),
      h('div', { className: 'cs-tree-body' },
        h('div', { className: 'cs-tree-list' },
          !app.sessionsReady ? h('div', { className: 'cs-empty-tree' }, '正在读取会话列表…') : null,
          app.sessionsReady && groups.length === 0 ? h('div', { className: 'cs-empty-tree' }, query || filter !== 'all' || statusFilter !== 'all' ? '没有匹配的会话' : '暂无工作区\n点击「新会话」开始第一次探索') : null,
          groups.map(function (g) {
            const isCollapsed = collapsed.includes(g.name)
            const visible = isCollapsed ? [] : (showAll[g.name] ? g.items : g.items.slice(0, 8))
            const rest = g.items.length - visible.length
            return h('div', { key: g.name, style: { display: 'flex', flexDirection: 'column', gap: '3px' } },
              h('button', { type: 'button', className: 'cs-workspace-row', 'aria-expanded': !isCollapsed, onClick: function () { toggleGroup(g.name) }, title: g.name },
                h(Icon, { name: isCollapsed ? 'chevronRight' : 'chevronDown', size: 12, className: 'cs-folder' }),
                h(Icon, { name: 'folder', size: 14, className: 'cs-folder' }),
                h('span', { className: 'cs-workspace-name' }, g.name),
                h('small', { className: 'cs-workspace-count' }, g.items.length)
              ),
              visible.map(function (s) {
                const selected = app.activeSessionId === s.id && app.view === 'chat'
                const dot = s.running ? 'running' : taskBusy(s.id) ? 'waiting' : 'done'
                const modelTxt = s.model ? app.modelName(s.model.provider, s.model.model) : ''
                const isPinned = app.pins.includes(s.id)
                const isStar = app.stars.includes(s.id)
                return h('button', {
                  key: s.id, type: 'button', role: 'treeitem', 'aria-selected': selected,
                  className: 'cs-session-row' + (selected ? ' selected' : ''),
                  title: s.title,
                  onClick: function () { app.openSession(s.id) },
                },
                  h('span', { className: 'cs-session-dot ' + dot, title: s.running ? '运行中' : taskBusy(s.id) ? '待处理' : '已完成' }),
                  h('span', { className: 'cs-session-copy' },
                    h('span', { className: 'cs-session-line' },
                      h('strong', null, isPinned ? h(Icon, { name: 'pin', size: 11 }) : null, isStar ? h(Icon, { name: 'star', size: 11, style: { fill: 'currentColor' } }) : null, h('span', { className: 'cs-session-title' }, s.title)),
                      h('small', { className: 'cs-session-time' }, fmtRel(s.updatedAt))
                    ),
                    h('span', { className: 'cs-session-snippet' }, (modelTxt || s.workspace || '会话') + (taskBusy(s.id) ? ' · 关联任务执行中' : ''))
                  ),
                  h('span', { className: 'cs-row-mini', onClick: function (e) { e.stopPropagation() } },
                    h('span', { role: 'button', tabIndex: 0, className: 'cs-row-action' + (isPinned ? ' on' : ''), title: isPinned ? '取消置顶' : '置顶', onClick: function (e) { e.stopPropagation(); togglePin(s.id) } }, h(Icon, { name: 'pin', size: 12 })),
                    h('span', { role: 'button', tabIndex: 0, className: 'cs-row-action' + (isStar ? ' on' : ''), title: isStar ? '取消收藏' : '收藏', onClick: function (e) { e.stopPropagation(); toggleStar(s.id) } }, h(Icon, { name: 'star', size: 12, style: isStar ? { fill: 'currentColor' } : undefined }))
                  )
                )
              }),
              rest > 0 ? h('button', { type: 'button', className: 'cs-session-overflow', onClick: function () { setShowAll(function (m) { const n = Object.assign({}, m); n[g.name] = true; return n }) } }, '显示更多（剩余 ' + rest + ' 条）') : null,
              visible.length > 8 && showAll[g.name] ? h('button', { type: 'button', className: 'cs-session-overflow', onClick: function () { setShowAll(function (m) { const n = Object.assign({}, m); delete n[g.name]; return n }) } }, '收起') : null
            )
          })
        ),
        h('span', { className: 'cs-tree-fade', 'aria-hidden': 'true' })
      )
    ),
    h('div', { className: 'cs-side-tools' },
      [{ key: 'tasks', icon: 'board', label: '任务', n: app.state.tasks.filter(function (t) { return t.status === 'running' || t.status === 'blocked' }).length },
       { key: 'results', icon: 'flask', label: '成果', n: app.state.results.length },
       { key: 'network', icon: 'network', label: '网络', n: app.sessions.length }].map(function (x) {
        return h('button', { key: x.key, type: 'button', className: 'cs-side-tool' + (app.view === x.key ? ' active' : ''), title: x.label, onClick: function () { if (x.key === 'network') app.setNetSessionId(app.activeSessionId || ''); app.openView(x.key) } },
          h(Icon, { name: x.icon, size: 16 }),
          h('span', null, x.label, x.n ? h('span', { className: 'badge' }, ' ' + x.n) : null)
        )
      })
    ),
    h('button', { type: 'button', className: 'cs-settings', 'aria-haspopup': 'dialog', onClick: function () { app.setSettingsOpen(true) } },
      h(Icon, { name: 'settings', size: 16 }), h('span', { className: 'cs-side-label' }, '设置')
    )
  )
}

// ------------------------------------------------------------------
// settings modal
// ------------------------------------------------------------------
function SettingsModal(props) {
  const app = props.app
  const [tab, setTab] = useState('外观')
  const s = app.state.settings
  const m = app.state.meta || {}
  const tabs = [['外观', 'sun'], ['调度', 'board'], ['数据', 'layers'], ['关于', 'info']]
  function setMax(delta) {
    const next = Math.min(8, Math.max(1, (s.maxConcurrent || 2) + delta))
    if (next === s.maxConcurrent) return
    app.mutate('/settings', { maxConcurrent: next }).then(function (d) { app.toast(d.notice || '并发上限已调整') }).catch(function () {})
  }
  function toggleAuto() { app.mutate('/settings', { autoSchedule: !s.autoSchedule }).then(function (d) { app.toast(d.notice || '已更新') }).catch(function () {}) }
  function toggleEffects() { app.mutate('/settings', { effects: !s.effects }).then(function (d) { app.toast(d.notice || (s.effects ? '蜂群粒子已关闭' : '蜂群粒子已开启')) }).catch(function () {}) }
  function clearActivity() { app.mutate('/activity/clear', {}).then(function (d) { app.toast(d.notice || '活动日志已清空') }).catch(function () {}) }
  return h('div', { className: 'cs-modal-mask', onMouseDown: function (e) { if (e.target === e.currentTarget) app.setSettingsOpen(false) } },
    h('div', { className: 'cs-settings-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '工作台设置' },
      h('nav', { className: 'cs-settings-nav' },
        h('h3', null, '设置'),
        tabs.map(function (t) {
          return h('button', { key: t[0], type: 'button', className: tab === t[0] ? 'on' : '', onClick: function () { setTab(t[0]) }, title: t[0] }, h(Icon, { name: t[1], size: 15 }), h('span', null, t[0]))
        })
      ),
      h('div', { className: 'cs-settings-main' },
        h('div', { className: 'cs-settings-head' },
          h('strong', null, '工作台设置 · ' + tab),
          h('button', { type: 'button', className: 'cs-icon-button', 'aria-label': '关闭设置', onClick: function () { app.setSettingsOpen(false) } }, h(Icon, { name: 'x', size: 16 }))
        ),
        h('div', { className: 'cs-settings-body' },
          tab === '外观' ? h(React.Fragment, null,
            h('div', { className: 'cs-set-row' },
              h('div', { className: 'set-copy' }, h('strong', null, '主题'), h('small', null, '蜂群工坊使用来自 CordiSwarm 2.0 的深空蓝设计令牌，默认深色主题。')),
              h('div', { className: 'cs-theme-row' }, ['dark', 'light', 'system'].map(function (t) {
                return h('button', { key: t, type: 'button', className: 'cs-theme-choice' + (app.theme === t ? ' on' : ''), onClick: function () { app.setTheme(t) } }, t === 'dark' ? '深色' : t === 'light' ? '浅色' : '跟随系统')
              }))
            ),
            h('div', { className: 'cs-set-row' },
              h('div', { className: 'set-copy' }, h('strong', null, '蜂群粒子'), h('small', null, '角色三色粒子缓慢漂移并在近距离连线，呼应蜂群协同；关闭后不再绘制背景粒子。')),
              h('button', { type: 'button', className: 'cs-switch' + (s.effects ? ' on' : ''), role: 'switch', 'aria-checked': !!s.effects, 'aria-label': '蜂群粒子', onClick: toggleEffects })
            ),
            h('div', { className: 'cs-set-row' },
              h('div', { className: 'set-copy' }, h('strong', null, '对话中的思考过程'), h('small', null, '开启时在助手回复上方显示「已思考」摘要，可点击展开；关闭后对话视图不再渲染思考过程，随时可在对话右上角「思考」按钮或 Ctrl+K 重新显示。')),
              h('button', { type: 'button', className: 'cs-switch' + (app.showThinking !== false ? ' on' : ''), role: 'switch', 'aria-checked': app.showThinking !== false, 'aria-label': '显示对话中的思考过程', onClick: function () { app.setShowThinking(app.showThinking === false) } })
            ),
            h('div', { className: 'cs-set-row' },
              h('div', { className: 'set-copy' }, h('strong', null, '主页工作模式'), h('small', null, '决定主页文案与推荐任务示例，不会改变真实模型能力或工具权限。')),
              h('div', { className: 'cs-theme-row' }, ['daily', 'research'].map(function (md) {
                return h('button', { key: md, type: 'button', className: 'cs-theme-choice' + (app.mode === md ? ' on' : ''), onClick: function () { app.setMode(md) } }, md === 'daily' ? '日常 Work' : '科研 Work')
              }))
            )
          ) : null,
          tab === '调度' ? h(React.Fragment, null,
            h('div', { className: 'cs-set-row' },
              h('div', { className: 'set-copy' }, h('strong', null, '并发槽位上限'), h('small', null, '同一时间允许运行的并行任务数量，范围 1–8，默认 2；调整后若有空槽会立即推进等待队列。')),
              h('div', { className: 'cs-stepper' },
                h('button', { type: 'button', 'aria-label': '减少并发', disabled: s.maxConcurrent <= 1, onClick: function () { setMax(-1) } }, '−'),
                h('b', null, String(s.maxConcurrent)),
                h('button', { type: 'button', 'aria-label': '增加并发', disabled: s.maxConcurrent >= 8, onClick: function () { setMax(1) } }, '+')
              )
            ),
            h('div', { className: 'cs-set-row' },
              h('div', { className: 'set-copy' }, h('strong', null, '自动推进队列'), h('small', null, '开启后按「优先级 → 到达顺序」自动把等待任务放入空槽；关闭后新任务需手动开始。')),
              h('button', { type: 'button', className: 'cs-switch' + (s.autoSchedule ? ' on' : ''), role: 'switch', 'aria-checked': !!s.autoSchedule, 'aria-label': '自动推进队列', onClick: toggleAuto })
            ),
            h('div', { className: 'cs-set-row' },
              h('div', { className: 'set-copy' }, h('strong', null, '当前队列'), h('small', null, '等待 ' + app.state.tasks.filter(function (t) { return t.status === 'queued' }).length + ' 个 · 运行 ' + app.state.tasks.filter(function (t) { return t.status === 'running' }).length + ' 个 · 阻塞 ' + app.state.tasks.filter(function (t) { return t.status === 'blocked' }).length + ' 个 · 结束 ' + app.state.tasks.filter(function (t) { return t.status === 'done' || t.status === 'cancelled' }).length + ' 个')),
              h('button', { type: 'button', className: 'cs-btn cs-btn-sm', onClick: function () { app.openView('tasks'); app.setSettingsOpen(false) } }, '打开并行任务')
            )
          ) : null,
          tab === '数据' ? h(React.Fragment, null,
            h('div', { className: 'cs-set-row' },
              h('div', { class: 'set-copy' }, h('strong', null, '工作台数据文件'), h('small', { className: 'cs-set-mono' }, m.storePath || '—')),
              h('span', { className: 'cs-chip' }, '本地 JSON')
            ),
            h('div', { className: 'cs-set-row' },
              h('div', { className: 'set-copy' }, h('strong', null, 'Harness 数据目录'), h('small', { className: 'cs-set-mono' }, m.dshHome || '—')),
              h('span', { className: 'cs-chip' }, '只读说明')
            ),
            h('div', { className: 'cs-set-row' },
              h('div', { className: 'set-copy' }, h('strong', null, '对话数据'), h('small', null, '对话、工具调用与思考都来自 DeepSeek Harness 的真实会话日志，由 Harness 持久化管理，本插件不复制、不改写消息记录。')),
              h('span', { className: 'cs-chip' }, '真实会话')
            ),
            h('div', { className: 'cs-set-row' },
              h('div', { className: 'set-copy' }, h('strong', { className: 'cs-set-danger' }, '清空工作台活动日志'), h('small', null, '只清空右栏与活动记录中的工作台动态，不会删除任务、成果或会话。')),
              h('button', { type: 'button', className: 'cs-btn cs-btn-sm cs-btn-danger', onClick: clearActivity }, '清空活动日志')
            )
          ) : null,
          tab === '关于' ? h(React.Fragment, null,
            h('div', { className: 'cs-set-row' },
              h('div', { className: 'set-copy' }, h('strong', null, 'CordiSwarm 工作台 · DeepSeek Harness 插件'), h('small', null, '版本 ' + (m.version || VERSION) + ' · 皮肤与布局移植自 CordiSwarm 2.0（深空蓝 / 蜂群工坊令牌、七段式会话视图、实时监控右栏、蜂群粒子背景）')),
              h('span', { className: 'cs-chip role-lead' }, 'v' + (m.version || VERSION))
            ),
            h('div', { className: 'cs-set-row' },
              h('div', { className: 'set-copy' }, h('strong', null, '真实对话'), h('small', null, '“新会话”会在 Harness 中创建一个归属 .dsh/cordiswarm/workspace 的真实会话，消息通过 SessionController 发送，沿用你当前的 DeepSeek 账号、模型目录与工具权限。')),
              h('span', { className: 'cs-chip' }, 'SessionController')
            ),
            h('div', { className: 'cs-set-row' },
              h('div', { className: 'set-copy' }, h('strong', null, '界面能力'), h('small', null, '左侧历史会话与工作区 · 首页英雄区 / Work 模式 · 对话 / 轨迹 / 实验结果 / 上下文 / 集群协同 / 会话画布 / 记忆系统 · 实时监控与插件右栏 · 并行任务与实验结果工作台 · 命令面板（Ctrl+K）')),
              h('span', { className: 'cs-chip' }, '完整工作台')
            )
          ) : null
        )
      )
    )
  )
}

// ------------------------------------------------------------------
// command palette (Ctrl+K)
// ------------------------------------------------------------------
function CommandPalette(props) {
  const app = props.app
  const mode = app.paletteMode
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef(null)
  useEffect(function () { setQuery(''); setCursor(0); if (inputRef.current) inputRef.current.focus() }, [mode])
  if (!mode) return null
  const actions = [
    { cmd: 'new-daily', title: '新建日常会话', icon: 'message' },
    { cmd: 'new-research', title: '创建科研任务', icon: 'flask' },
    { cmd: 'monitor', title: '打开实时监控', icon: 'radio' },
    { cmd: 'plugins', title: '管理插件', icon: 'blocks' },
    { cmd: 'theme', title: '切换深浅主题', icon: 'sun' },
    { cmd: 'settings', title: '工作台设置', icon: 'settings' },
    { cmd: 'tasks', title: '打开并行任务', icon: 'board' },
    { cmd: 'results', title: '打开实验成果', icon: 'flask' },
    { cmd: 'network', title: '打开协作网络', icon: 'network' },
    { cmd: 'conversation', title: '返回会话', icon: 'message' },
    { cmd: 'toggle-thinking', title: app.showThinking !== false ? '隐藏对话中的思考过程' : '显示对话中的思考过程', icon: app.showThinking !== false ? 'eyeOff' : 'eye' },
  ]
  const q = query.trim().toLowerCase()
  let entries = []
  if (mode === '全局搜索') {
    actions.filter(function (a) { return !q || a.title.toLowerCase().includes(q) }).forEach(function (a) { entries.push({ key: 'cmd:' + a.cmd, title: a.title, note: '快捷操作', icon: a.icon, cmd: a.cmd }) })
    app.sessions.filter(function (s) { return !q || [s.title, s.workspace, s.model ? app.modelName(s.model.provider, s.model.model) : ''].join(' ').toLowerCase().includes(q) }).slice(0, 10).forEach(function (s) {
      entries.push({ key: 's:' + s.id, title: s.title, note: s.workspace + ' · ' + fmtRel(s.updatedAt), icon: 'message', sessionId: s.id })
    })
  } else if (mode === '活动任务') {
    entries = app.state.tasks.filter(function (t) { return !q || (t.title + ' ' + t.status).toLowerCase().includes(q) }).map(function (t) {
      return { key: 't:' + t.id, title: t.title, note: (STATUS_META[t.status] || {}).label + ' · ' + ROLE_META[t.role].label, icon: 'board', cmd: 'tasks' }
    })
  } else {
    entries = app.notifications.filter(function (n) { return !q || n.title.toLowerCase().includes(q) }).map(function (n, i) {
      return { key: 'n:' + i, title: n.title, note: n.note, icon: n.kind === 'blocked' ? 'block' : n.kind === 'running' ? 'activity' : 'clock', cmd: n.cmd || 'tasks', sessionId: n.sessionId }
    })
  }
  function choose(i) {
    const e = entries[i]
    if (!e) return
    app.setPaletteMode(null)
    if (e.cmd) app.runAction(e.cmd)
    else if (e.sessionId) app.openSession(e.sessionId)
  }
  function onKeyDown(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(c => entries.length ? (c + 1) % entries.length : 0) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(c => entries.length ? (c - 1 + entries.length) % entries.length : 0) }
    else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); choose(cursor) }
    else if (e.key === 'Escape') { e.stopPropagation(); app.setPaletteMode(null) }
  }
  const placeholder = mode === '全局搜索' ? '搜索目标、消息、团队或指令' : mode === '任务通知' ? '按任务或状态筛选' : '按会话或状态筛选'
  return h('div', { className: 'cs-modal-mask', onMouseDown: function (e) { if (e.target === e.currentTarget) app.setPaletteMode(null) } },
    h('div', { className: 'cs-palette', role: 'dialog', 'aria-modal': 'true', 'aria-label': mode },
      h('div', { className: 'cs-palette-head' }, h(Icon, { name: 'command', size: 16 }), mode, h('button', { type: 'button', 'aria-label': '关闭', onClick: function () { app.setPaletteMode(null) } }, h(Icon, { name: 'x', size: 15 }))),
      h('input', { ref: inputRef, className: 'cs-palette-input', value: query, placeholder: placeholder, onChange: function (e) { setQuery(e.target.value); setCursor(0) }, onKeyDown: onKeyDown, 'aria-label': placeholder }),
      h('div', { className: 'cs-palette-list' },
        entries.length === 0 ? h('div', { className: 'cs-palette-empty' }, !app.hostOnline ? '连接中断，正在重连' : mode === '任务通知' ? '暂无任务通知' : mode === '活动任务' ? '暂无活动任务' : '没有找到相关结果') :
          entries.map(function (e, i) {
            return h('button', { key: e.key, type: 'button', className: 'cs-palette-item' + (i === cursor ? ' chosen' : ''), onMouseMove: function () { setCursor(i) }, onClick: function () { choose(i) } },
              h(Icon, { name: e.icon, size: 15 }),
              h('span', null, e.title),
              h('small', null, e.note)
            )
          })
      )
    )
  )
}

// ------------------------------------------------------------------
// App root
// ------------------------------------------------------------------
function CordiSwarmApp(props) {
  const [themeChoice, setThemeChoice] = useState(function () { const t = readLS(LS.theme, 'dark'); return t === 'light' || t === 'system' ? t : 'dark' })
  const [sysDark, setSysDark] = useState(true)
  const [mode, setModeState] = useState(function () { return readLS(LS.mode, 'daily') === 'research' ? 'research' : 'daily' })
  const [showThinking, setShowThinkingState] = useState(function () { return readLS(LS.thinking, 'show') !== 'hide' })
  const [state, setState] = useState({ tasks: [], results: [], activity: [], settings: { maxConcurrent: 2, autoSchedule: true, effects: true, roleMap: {} }, meta: {} })
  const [sessions, setSessions] = useState([])
  const [sessionsReady, setSessionsReady] = useState(false)
  const [models, setModels] = useState(null)
  const [homeEffort, setHomeEffort] = useState('')
  const [activeSessionId, setActiveSessionId] = useState(null)
  const [chat, setChat] = useState(null)
  const [view, setView0] = useState('home')
  const [chatTab, setChatTab] = useState('对话')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [pendingUser, setPendingUser] = useState('')
  const [pendingSessionId, setPendingSessionId] = useState(null)
  const [runningSince, setRunningSince] = useState(null)
  const [cancelBusy, setCancelBusy] = useState(false)
  const [monitorTarget, setMonitorTarget] = useState('')
  const [dockTab, setDockTab] = useState('monitor')
  const [dockCollapsed, setDockCollapsed] = useState(false)
  const [netSessionId, setNetSessionId] = useState('')
  const [paletteMode, setPaletteMode] = useState(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [pins, setPins] = useState(function () { return readLS(LS.pins, []) })
  const [stars, setStars] = useState(function () { return readLS(LS.stars, []) })
  const [toastMsg, setToastMsg] = useState(null)
  const [hostOnline, setHostOnline] = useState(true)
  const [refreshTick, setRefreshTick] = useState(0)
  const toastTimer = useRef(null)
  const activeIdRef = useRef(null)
  const sendingRef = useRef(false)
  activeIdRef.current = activeSessionId
  sendingRef.current = sending

  function toast(text, isErr) {
    if (!text) return
    setToastMsg({ text: String(text), err: !!isErr, id: Date.now() })
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(function () { setToastMsg(null) }, 2800)
  }
  useEffect(function () { return function () { if (toastTimer.current) clearTimeout(toastTimer.current) } }, [])

  // system color scheme
  useEffect(function () {
    const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
    function on() { setSysDark(mq ? mq.matches : true) }
    on()
    if (mq && mq.addEventListener) mq.addEventListener('change', on)
    return function () { if (mq && mq.removeEventListener) mq.removeEventListener('change', on) }
  }, [])
  const theme = themeChoice === 'system' ? (sysDark ? 'dark' : 'light') : themeChoice
  function setTheme(t) { setThemeChoice(t); writeLS(LS.theme, t) }
  function setMode(m) { setModeState(m); writeLS(LS.mode, m) }
  function setShowThinking(v) {
    const next = !!v
    setShowThinkingState(next)
    writeLS(LS.thinking, next ? 'show' : 'hide')
    toast(next ? '已显示思考过程' : '已隐藏对话中的思考过程')
  }
  // Migrate stale 2.2.0 model override: models now always follow DeepSeek Harness.
  useEffect(function () {
    try { window.localStorage.removeItem('csw2.model') } catch (e) { /* ignore */ }
  }, [])

  const homeChoice = useMemo(function () {
    const d = models && models.default
    if (!d || !d.provider || !d.model) return null
    return choiceForModel(models, d.provider, d.model, homeEffort || d.reasoningEffort || '')
  }, [models, homeEffort])

  const sessionChoice = useMemo(function () {
    if (!chat || !chat.id) return null
    const meta = sessions.find(function (s) { return s.id === chat.id })
    const metaModel = meta && meta.model
    const provider = chat.provider || (metaModel && metaModel.provider) || ''
    const model = chat.model || (metaModel && metaModel.model) || ''
    if (!provider || !model) return null
    return choiceForModel(models, provider, model, chat.reasoningEffort || '')
  }, [models, chat && chat.id, chat && chat.provider, chat && chat.model, chat && chat.reasoningEffort, sessions])

  function chooseEffort(realm) {
    if (!realm || !realm.id) return
    const sid = activeIdRef.current
    if (!sid) {
      setHomeEffort(realm.id)
      return
    }
    setChat(function (prev) {
      return prev && prev.id === sid ? Object.assign({}, prev, { reasoningEffort: realm.id }) : prev
    })
    api('/chat/model', { sessionId: sid, reasoningEffort: realm.id })
      .then(function () { refreshModels(); setTimeout(refreshModels, 350) })
      .catch(function (e) {
        toast('调整思考强度失败：' + e.message, true)
        setRefreshTick(function (t) { return t + 1 })
      })
  }

  async function refreshState() {
    try {
      const data = await api('/state')
      setState(data.state)
      setHostOnline(true)
    } catch (e) { setHostOnline(false) }
  }
  async function refreshSessions() {
    try {
      const data = await api('/chat/list')
      setSessions(data.sessions || [])
      setSessionsReady(true)
      setHostOnline(true)
    } catch (e) { setHostOnline(false); setSessionsReady(true) }
  }
  async function refreshModels() {
    try {
      const data = await api('/chat/models')
      if (data.catalog) setModels(data.catalog)
    } catch (e) { /* model chip falls back to plain label */ }
  }
  useEffect(function () {
    refreshState(); refreshSessions(); refreshModels()
    const t1 = setInterval(refreshState, 8000)
    const t2 = setInterval(refreshSessions, 5000)
    return function () { clearInterval(t1); clearInterval(t2) }
  }, [])

  // chat polling
  useEffect(function () {
    if (!activeSessionId) { setChat(null); return undefined }
    const sid = activeSessionId
    let alive = true
    let timer = null
    async function tick() {
      try {
        const data = await api('/chat/session?sessionId=' + encodeURIComponent(sid))
        if (!alive) return
        const s = data.session
        setChat(function (prev) {
          if (prev && prev.id === s.id && prev.cursor === s.cursor && prev.running === s.running && prev.items.length === s.items.length) return prev
          return Object.assign({}, s, { loading: false })
        })
        setHostOnline(true)
        if (s.running) setRunningSince(function (prev) { return prev || Date.now() })
        else setRunningSince(null)
        timer = setTimeout(tick, s.running || sendingRef.current ? 700 : 2600)
      } catch (e) {
        if (!alive) return
        setHostOnline(false)
        setChat(function (prev) { return prev && prev.id === sid ? Object.assign({}, prev, { error: e.message, loading: false }) : prev })
        timer = setTimeout(tick, 2600)
      }
    }
    tick()
    return function () { alive = false; if (timer) clearTimeout(timer) }
  }, [activeSessionId, refreshTick])

  // clear optimistic user message once real event arrives
  useEffect(function () {
    if (!pendingUser || !chat) return
    if ((chat.items || []).some(function (it) { return it.kind === 'user' && it.text && it.text.trim() === pendingUser.trim() })) {
      setPendingUser('')
      setPendingSessionId(null)
    }
  }, [chat, pendingUser])

  // follow the active session title & online state
  useEffect(function () {
    if (activeSessionId && chat && chat.id === activeSessionId) {
      try { document.title = (chat.title || 'CordiSwarm') + ' · CordiSwarm' } catch (e) { /* ignore */ }
    }
  }, [activeSessionId, chat && chat.title])

  function mutate(path, body) {
    return api(path, body).then(function (data) {
      if (data.state) setState(data.state)
      else refreshState()
      setHostOnline(true)
      return data
    }).catch(function (e) {
      setHostOnline(false)
      toast(e.message, true)
      throw e
    })
  }

  function newSession() {
    setActiveSessionId(null)
    setChat(null)
    setPendingUser('')
    setPendingSessionId(null)
    setRunningSince(null)
    setChatTab('对话')
    setMonitorTarget('')
    setHomeEffort('')
    setDraft('')
    setView0('home')
    setPaletteMode(null)
  }
  function openSession(id) {
    if (!id) return
    setPendingUser('')
    setPendingSessionId(null)
    setActiveSessionId(id)
    setChat({ id: id, loading: true, title: '', items: [], trajectory: [], reasoning: [], injections: [], statuses: [], running: false, hasMore: false, cursor: -1, model: '', provider: '', stats: { turns: 0, steps: 0, tools: 0, tokensIn: 0, tokensOut: 0 } })
    setRunningSince(null)
    setChatTab('对话')
    setMonitorTarget('')
    setView0('chat')
    setPaletteMode(null)
    setRefreshTick(function (t) { return t + 1 })
  }
  function openView(v) {
    setView0(v)
    setPaletteMode(null)
    if (v === 'network' && activeSessionId) setNetSessionId(activeSessionId)
  }
  function openConversation() { setView0(activeSessionId ? 'chat' : 'home') }
  function openHostSession(id) {
    if (typeof props.openSession === 'function') { props.openSession(id); return }
    toast('可在左侧 Harness 会话列表中打开此会话')
  }
  function refreshChat(manual) {
    setRefreshTick(function (t) { return t + 1 })
    refreshSessions()
    if (manual) toast('正在刷新会话')
  }
  async function stopTurn() {
    if (!activeSessionId || cancelBusy) return
    setCancelBusy(true)
    try {
      await api('/chat/cancel', { sessionId: activeSessionId })
      toast('已请求停止生成')
      setRefreshTick(function (t) { return t + 1 })
    } catch (e) { toast(e.message, true) } finally { setCancelBusy(false) }
  }
  async function sendDraft() {
    const text = draft.trim()
    if (!text || sending) return
    const isNew = !activeSessionId
    const body = { text: text }
    if (!isNew) body.sessionId = activeSessionId
    if (isNew && homeEffort && homeChoice && homeChoice.provider && homeChoice.model) body.model = { provider: homeChoice.provider, model: homeChoice.model, reasoningEffort: homeEffort }
    setSending(true)
    setDraft('')
    setRunningSince(Date.now())
    if (isNew) {
      setPendingUser(text)
      setPendingSessionId(null)
    } else {
      setPendingSessionId(activeSessionId)
      setPendingUser(text)
    }
    try {
      const res = await api('/chat/send', body)
      setHostOnline(true)
      if (isNew) {
        setPendingSessionId(res.sessionId)
        setPendingUser(text)
        setActiveSessionId(res.sessionId)
        setChat({ id: res.sessionId, loading: true, title: '', items: [], trajectory: [], reasoning: [], injections: [], statuses: [], running: true, hasMore: false, cursor: -1, model: '', provider: '', stats: { turns: 0, steps: 0, tools: 0, tokensIn: 0, tokensOut: 0 } })
        setView0('chat')
        setMonitorTarget('')
        setChatTab('对话')
        setHomeEffort('')
        refreshModels()
      }
      setRefreshTick(function (t) { return t + 1 })
      refreshSessions()
    } catch (e) {
      setPendingUser('')
      setPendingSessionId(null)
      setDraft(text)
      setRunningSince(null)
      setHostOnline(false)
      toast(e.message, true)
    } finally { setSending(false) }
  }
  function cycleTheme() { setTheme(theme === 'dark' ? 'light' : 'dark') }
  function runAction(cmd) {
    setPaletteMode(null)
    if (cmd === 'new-daily') { setMode('daily'); newSession() }
    else if (cmd === 'new-research') { setMode('research'); newSession() }
    else if (cmd === 'monitor') { setDockTab('monitor'); setDockCollapsed(false) }
    else if (cmd === 'plugins') { setDockTab('plugins'); setDockCollapsed(false) }
    else if (cmd === 'theme') cycleTheme()
    else if (cmd === 'toggle-thinking') setShowThinking(!showThinking)
    else if (cmd === 'settings') setSettingsOpen(true)
    else if (cmd === 'tasks' || cmd === 'results' || cmd === 'conversation') { if (cmd === 'conversation') openConversation(); else setView0(cmd) }
    else if (cmd === 'network') { if (activeSessionId) setNetSessionId(activeSessionId); setView0('network') }
  }

  // global shortcuts
  useEffect(function () {
    function onKey(e) {
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteMode(m => m ? null : '全局搜索') }
      else if (mod && e.shiftKey && e.key.toLowerCase() === 'o') { e.preventDefault(); newSession() }
      else if (e.key === 'Escape') { setPaletteMode(null); setSettingsOpen(false) }
    }
    window.addEventListener('keydown', onKey)
    return function () { window.removeEventListener('keydown', onKey) }
  }, [])

  const notifications = useMemo(function () {
    const out = []
    for (const t of state.tasks) {
      if (t.status === 'blocked') out.push({ kind: 'blocked', title: '任务被阻塞：' + t.title, note: '需要在并行任务中恢复或调整', cmd: 'tasks' })
      else if (t.status === 'running') out.push({ kind: 'running', title: '任务运行中：' + t.title, note: ROLE_META[t.role].label + ' · 并发槽位占用中', cmd: 'tasks', sessionId: t.sessionId || undefined })
    }
    for (const s of sessions) if (s.running) out.push({ kind: 'running', title: '会话运行中：' + s.title, note: s.workspace, sessionId: s.id })
    return out
  }, [state.tasks, sessions])

  function modelName(provider, model) {
    if (!model) return ''
    if (models && models.names) {
      const hit = models.names[String(provider || '') + '|' + model]
      if (hit) return hit
      const keys = Object.keys(models.names).filter(function (k) { return k.split('|')[1] === model })
      if (keys.length) return models.names[keys[0]]
    }
    return model === 'deepseek-flash' ? 'DeepSeek-V4.1-Flash' : model === 'deepseek-v4-pro' ? 'DeepSeek-V4-Pro' : model
  }

  const app = {
    state, sessions, sessionsReady, models, homeChoice, sessionChoice, chooseEffort, sessionReady: true,
    activeSessionId, chat, view, setView: openView, chatTab, setChatTab, draft, setDraft,
    sending, pendingUser, pendingSessionId, runningSince, cancelBusy, monitorTarget, setMonitorTarget,
    dockTab, setDockTab, dockCollapsed, setDockCollapsed, netSessionId, setNetSessionId,
    paletteMode, setPaletteMode, settingsOpen, setSettingsOpen, pins, setPins, stars, setStars,
    toast, mutate, hostOnline, refreshState, refreshSessions, refreshChat, refreshModels, refreshTick,
    newSession, openSession, openView, openConversation, openHostSession, stopTurn, sendDraft, runAction,
    mode, setMode, theme, themeChoice, setTheme, notifications, modelName,
    showThinking, setShowThinking,
  }

  const conversationActive = (view === 'chat' && activeSessionId) || view === 'home'
  const ViewEl = view === 'chat' && activeSessionId
    ? h(ConversationView, { app: app })
    : view === 'tasks' ? h(TasksView, { app: app })
    : view === 'results' ? h(ResultsPage, { app: app })
    : view === 'network' ? h(NetworkPage, { app: app })
    : h(HomeView, { app: app })

  return h('div', { className: 'csx-root' + (dockCollapsed ? ' is-dock-collapsed' : ''), 'data-theme': theme, ref: props.rootRef },
    h('div', { className: 'csx-bg', 'aria-hidden': 'true' }),
    state.settings.effects !== false ? h(StarField, { enabled: true, theme: theme }) : null,
    h('div', { className: 'csx-shell' },
      h(Sidebar, { app: app }),
      h('main', { className: 'cs-main' },
        h('header', { className: 'cs-topbar', 'aria-label': '主工具栏' },
          view !== 'home' && view !== 'chat' ? h('button', { type: 'button', className: 'cs-back-button', onClick: openConversation }, h(Icon, { name: 'chevronLeft', size: 14 }), '返回会话') : null,
          h('div', { className: 'bar' },
            h('button', { type: 'button', className: 'find', 'aria-label': '全局搜索', title: '搜索会话与指令（Ctrl+K）', onClick: function () { setPaletteMode('全局搜索') } },
              h(Icon, { name: 'search', size: 15 }), h('span', null, '搜索会话与指令'), h('kbd', null, 'Ctrl K')
            ),
            h('button', { type: 'button', title: '活动任务', 'aria-label': '活动任务', onClick: function () { setPaletteMode('活动任务') } }, h(Icon, { name: 'activity', size: 16 }), h('span', null, String(state.tasks.filter(function (t) { return t.status === 'running' || t.status === 'queued' || t.status === 'blocked' }).length))),
            h('button', { type: 'button', className: 'bell-wrap', title: '任务通知', 'aria-label': '任务通知', onClick: function () { setPaletteMode('任务通知') } },
              h(Icon, { name: 'bell', size: 16 }),
              notifications.length ? h('b', { className: 'bell-badge' }, String(notifications.length)) : null
            ),
            h('button', { type: 'button', title: '实时监控', 'aria-label': '实时监控', onClick: function () { setDockTab('monitor'); setDockCollapsed(false) } }, h(Icon, { name: 'radio', size: 17 }))
          ),
          h('div', { className: 'cs-top-actions' },
            h('button', { type: 'button', className: 'cs-icon-button', title: '刷新面板', 'aria-label': '刷新面板', onClick: function () { refreshState(); refreshSessions(); refreshChat(true) } }, h(Icon, { name: 'refresh', size: 15 })),
            h('button', { type: 'button', className: 'cs-icon-button', title: theme === 'dark' ? '切换到浅色主题' : '切换到深色主题', 'aria-label': '切换主题', onClick: cycleTheme }, h(Icon, { name: theme === 'dark' ? 'sun' : 'moon', size: 15 })),
            h('button', { type: 'button', className: 'cs-icon-button', title: dockCollapsed ? '展开右侧栏' : '收起右侧栏', 'aria-label': '展开或收起右侧栏', onClick: function () { setDockCollapsed(function (v) { return !v }) } }, h(Icon, { name: dockCollapsed ? 'expand' : 'collapse', size: 15 })),
            h('span', { className: 'cs-online-dot' + (hostOnline ? '' : ' offline'), title: hostOnline ? '运行时已连接' : '运行时不可达' })
          )
        ),
        ViewEl
      ),
      h(Dock, { app: app })
    ),
    toastMsg ? h('div', { className: 'cs-toast' + (toastMsg.err ? ' err' : ''), role: 'status' },
      h(Icon, { name: toastMsg.err ? 'info' : 'check', size: 14 }),
      h('span', null, toastMsg.text)
    ) : null,
    settingsOpen ? h(SettingsModal, { app: app }) : null,
    h(CommandPalette, { app: app })
  )
}

function ensureStyle() {
  try {
    if (typeof document === 'undefined') return
    const id = 'csx-cordiswarm-style-v2'
    let el = document.getElementById(id)
    if (!el) {
      el = document.createElement('style')
      el.id = id
      document.head.appendChild(el)
    }
    el.textContent = CSS + CSS2 + CSS3
  } catch (e) { /* ignore */ }
}
ensureStyle()

function SwarmPanelIcon(props) {
  const size = props && props.size ? props.size : 16
  return h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
    h('path', { d: 'M12 2.5 20 7v10l-8 4.5L4 17V7z' }),
    h('path', { d: 'M12 12 20 7M12 12 4 7M12 12v9.5M12 12l8 5M12 12l-8 5' }),
    h('circle', { cx: 12, cy: 12, r: 2.1, fill: 'currentColor', stroke: 'none' }),
    h('circle', { cx: 20, cy: 7, r: 1.4, fill: 'currentColor', stroke: 'none' }),
    h('circle', { cx: 4, cy: 7, r: 1.4, fill: 'currentColor', stroke: 'none' })
  )
}

function CordiSwarmPanel(props) {
  return h(CordiSwarmApp, { openSession: props.openSession, closePanel: props.closePanel, rootRef: props.rootRef })
}

function apply(ctx) {
  try { ensureStyle() } catch (e) { /* ignore */ }
  function openSession(id) {
    try {
      const ui = typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : null
      if (ui && typeof ui.openSession === 'function') { ui.openSession(id); return }
    } catch (e) { /* fall through */ }
    try { if (ctx.layout && typeof ctx.layout.selectPanel === 'function') ctx.layout.selectPanel(null) } catch (e) { /* ignore */ }
  }
  function closePanel() {
    try { if (ctx.layout && typeof ctx.layout.selectPanel === 'function') ctx.layout.selectPanel(null) } catch (e) { /* ignore */ }
  }
  const Panel = function (slotProps) {
    return h(CordiSwarmPanel, Object.assign({}, slotProps, { openSession: openSession, closePanel: closePanel }))
  }
  ctx.slots.inject('sidebar.panellist', function* () {
    yield ctx.slots.register({ name: 'sidebar.panellist', id: 'cordiswarm', order: 14, label: function () { return '蜂群工作台' } }, SwarmPanelIcon)
  })
  ctx.slots.inject('main', function* () {
    yield ctx.slots.register({ name: 'main', key: 'cordiswarm' }, Panel)
  })
}

exports.name = 'cordiswarm'
exports.inject = ['slots']
exports.apply = apply
exports.__test = { parse: null }
return module.exports
  },
})