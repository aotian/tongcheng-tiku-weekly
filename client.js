/* Tongcheng Qiyuan v2.2 Theme Sync Bridge */
if (typeof window !== "undefined" && !window.__tcThemeBridgeInstalled) {
  window.__tcThemeBridgeInstalled = true;
  window.addEventListener("message", function (ev) {
    if (window.parent && window.parent !== window && ev.source !== window.parent) return;
    var origin = ev.origin || "";
    var allowed =
      origin === window.location.origin ||
      origin === "tauri://localhost" ||
      origin === "https://tauri.localhost" ||
      origin === "http://tauri.localhost" ||
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
    if (!allowed) return;
    var d = ev && ev.data;
    if (d && d.type === "tc-theme-change") {
      if (d.theme === "dark") document.documentElement.setAttribute("data-theme", "dark");
      else document.documentElement.removeAttribute("data-theme");
      document.documentElement.style.colorScheme = d.theme === "dark" ? "dark" : "light";
    }
  });
}

/* __TC_TOKENS_BEGIN__ */
(function ensureTcTokens() {
  if (typeof document === "undefined" || !document.documentElement) return;
  if (document.getElementById("tc-tokens-fallback")) return;
  var existing = "";
  try {
    existing = getComputedStyle(document.documentElement).getPropertyValue("--tc-accent").trim();
  } catch (e) {}
  if (existing) return;
  var style = document.createElement("style");
  style.id = "tc-tokens-fallback";
  style.textContent = "/* tc-tokens.css · v2（桌面壳输出版）\n   童澄启元桌面壳（tongcheng-dsh-desktop）直接输出全部 --tc-* 变量，不再依赖任何外部宿主变量。\n   - 浅色写在 :root，深色写在 :root[data-theme=\"dark\"]；「跟随系统」由壳读取 prefers-color-scheme 后写入 data-theme。\n   - 壳体与两个插件共用这一份文件；插件只引用 --tc-*，不写死颜色。\n   - v1 → v2：删除 --dsw-alias-* 映射；新增 --tc-bg-chrome、--tc-nav-active 与壳布局变量。\n   - v2.2：主色为童澄橙 RGB(250,120,0) = #FA7800（浅/深同值）。\n           橙底上的文字用 --tc-accent-fg #141416（6.79:1）；橙色做文字/图标时用 --tc-accent-text（浅 #AD5000 5.35:1 / 深 #FA7800 6.41:1）。\n           危险色为玫红（#C81E4A / #F2557A），警告色为偏黄琥珀（#A16207 / #E5B53A），与橙色拉开。\n*/\n:root{\n  color-scheme:light;\n  /* 表面层级：chrome(标题栏+侧栏) < canvas(内容画布) < surface(卡片) */\n  --tc-bg-chrome:#EEEEF1;\n  --tc-bg-canvas:#F7F7F8;\n  --tc-bg-surface:#FFFFFF;\n  --tc-bg-inset:#F0F0F2;\n  --tc-bg-overlay:#FFFFFF;\n  --tc-nav-active:#FFFFFF;\n  --tc-bg-hover:color-mix(in srgb, var(--tc-text-1) 5%, transparent);\n  --tc-bg-active:color-mix(in srgb, var(--tc-text-1) 9%, transparent);\n  /* 边框 */\n  --tc-border-subtle:#ECECEF;\n  --tc-border:#E2E2E6;\n  --tc-border-strong:#CDCDD4;\n  /* 文字 */\n  --tc-text-1:#18181B;\n  --tc-text-2:#55555E;\n  --tc-text-3:#8A8A94;\n  --tc-text-disabled:color-mix(in srgb, var(--tc-text-3) 65%, transparent);\n  /* 唯一强调色 */\n  --tc-accent:#FA7800;      /* 童澄橙 RGB(250,120,0) · 用于填充、描边、图标底 */\n  --tc-accent-fg:#141416;   /* 橙底上的文字：深色，对比度 6.79 (AA)；白字仅 2.71 */\n  --tc-accent-text:#AD5000; /* 橙色作为文字/图标（浅底上），对比度 5.35 (AA) */\n  --tc-accent-hover:color-mix(in srgb, var(--tc-accent) 88%, #000);\n  --tc-accent-soft:color-mix(in srgb, var(--tc-accent) 10%, transparent);\n  --tc-accent-border:color-mix(in srgb, var(--tc-accent) 38%, transparent);\n  --tc-focus-ring:0 0 0 2px var(--tc-bg-surface), 0 0 0 4px color-mix(in srgb, var(--tc-accent) 55%, transparent);\n  /* 语义色 */\n  --tc-success:#1E8E4E;\n  --tc-warning:#A16207;     /* 偏黄琥珀，与橙色主色区分 */\n  --tc-danger:#C81E4A;      /* 偏玫红，与橙色主色区分 */\n  --tc-success-soft:color-mix(in srgb, var(--tc-success) 12%, transparent);\n  --tc-warning-soft:color-mix(in srgb, var(--tc-warning) 13%, transparent);\n  --tc-danger-soft:color-mix(in srgb, var(--tc-danger) 11%, transparent);\n  --tc-danger-border:color-mix(in srgb, var(--tc-danger) 40%, transparent);\n  --tc-warning-border:color-mix(in srgb, var(--tc-warning) 40%, transparent);\n  /* 阴影 / 遮罩 */\n  --tc-shadow-1:0 1px 2px rgba(16,16,20,.04);\n  --tc-shadow-2:0 1px 2px rgba(16,16,20,.04),0 4px 12px rgba(16,16,20,.05);\n  --tc-shadow-overlay:0 16px 40px rgba(16,16,20,.16),0 2px 6px rgba(16,16,20,.06);\n  --tc-scrim:rgba(20,20,24,.32);\n  /* 圆角 / 间距 / 字号 / 控件高度 */\n  --tc-r-xs:4px; --tc-r-sm:6px; --tc-r-md:8px; --tc-r-lg:12px; --tc-r-pill:999px;\n  --tc-s-1:4px; --tc-s-2:8px; --tc-s-3:12px; --tc-s-4:16px; --tc-s-5:20px; --tc-s-6:24px; --tc-s-8:32px;\n  --tc-fs-caption:12px; --tc-fs-body:13px; --tc-fs-body-lg:14px; --tc-fs-title:16px; --tc-fs-display:20px;\n  --tc-h-sm:28px; --tc-h-md:32px; --tc-h-lg:36px;\n  --tc-font:\"PingFang SC\",\"Microsoft YaHei UI\",\"Microsoft YaHei\",system-ui,-apple-system,\"Segoe UI\",\"Noto Sans CJK SC\",sans-serif;\n  --tc-font-mono:ui-monospace,\"SF Mono\",\"Cascadia Mono\",Consolas,monospace;\n  --tc-dur:140ms; --tc-ease:cubic-bezier(.2,0,0,1);\n  /* 桌面壳布局 */\n  --tc-titlebar-h:40px;\n  --tc-sidebar-w:220px;\n  --tc-sidebar-w-collapsed:56px;\n  --tc-safe-mac-left:76px;\n  --tc-safe-win-right:138px;\n  --tc-content-gap:8px;\n  --tc-content-radius:10px;\n}\n:root[data-theme=\"dark\"]{\n  color-scheme:dark;\n  --tc-bg-chrome:#0E0E10;\n  --tc-bg-canvas:#141416;\n  --tc-bg-surface:#1A1A1D;\n  --tc-bg-inset:#222226;\n  --tc-bg-overlay:#202024;\n  --tc-nav-active:#1F1F23;\n  --tc-border-subtle:#232327;\n  --tc-border:#2C2C31;\n  --tc-border-strong:#3D3D44;\n  --tc-text-1:#ECECEF;\n  --tc-text-2:#A3A3AD;\n  --tc-text-3:#787882;\n  --tc-accent:#FA7800;\n  --tc-accent-text:#FA7800; /* 深底上直接用品牌橙，对比度 6.41 */\n  --tc-success:#43B97C;\n  --tc-warning:#E5B53A;\n  --tc-danger:#F2557A;\n  --tc-shadow-1:0 1px 2px rgba(0,0,0,.3);\n  --tc-shadow-2:0 1px 2px rgba(0,0,0,.3),0 4px 14px rgba(0,0,0,.25);\n  --tc-shadow-overlay:0 18px 48px rgba(0,0,0,.55),0 2px 8px rgba(0,0,0,.35);\n  --tc-scrim:rgba(0,0,0,.5);\n}\n";
  (document.head || document.documentElement).appendChild(style);
})();
/* __TC_TOKENS_END__ */

window.__ModuleLoader__.load({
  id: 'tongcheng-tiku-weekly',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    /** Dictionary namespace owned by this plugin. */
    const NS = 'tikuWeekly';
    /** Shared by the sidebar entry and the main panel it opens. */
    const PANEL_ID = 'tiku-weekly';
    /** The teacher wizard the Host serves on its own routes. */
    const PAGE_PATH = '/tiku-weekly';

    const zh = {
      checkUpdate: "检查更新",
      newVersion: "发现新版本",
      applyUpdate: "一键更新",
      copyUpdate: "复制 Gitee 更新地址",
      copied: "已复制更新地址",
      restart: "已安装更新，请重启 DSH 生效。",
      upToDate: "已是最新版本",
      manual: "当前安装位置需手动更新",

      panel: '每周课程',
      title: '童澄每周课程发布',
      subtitle: '原卷录入和课件都可以同时开多份。录入按草稿切换，课件按班级分开保存。',
      statusIdle: '未登录',
      openWizard: '打开完整向导',
      openPaper: '打开录入草稿',
      hideWizard: '收起向导（保留草稿）',
      expandDock: '宽屏模式',
      compactDock: '分屏模式',
      openWizardHint: '向导在右侧打开，自动适配窗口与缩放比例。点左侧会话可回到对话。',
      step0: '⓪ 原卷录入与单生定向',
      step0Body: '上传文本/扫描 PDF 或多张试卷图，并排校卷、查重入库建卷，并只发给指定 1 名学生。',
      step1: '① 建课与排课次',
      step1Body: '新建课程、追加课次、复制教学计划、跨班复制任务链，都在完整向导里完成。',
      step2: '② 课件双版上传',
      step2Body: '学生版走 OSS 直传，教师私有版走私有接口；需要拖拽文件，所以放在完整向导。',
      step3: '③ 绑题 · 作业 · 考试',
      step3Body: '随堂绑题、作业 v2、考试与课次任务链，含冲突拦截，都在完整向导里配置。',
      step4: '④ 预演与发布',
      step4Body: '先看预演清单再确认发布，支持中断续做与单步重试，不会重复创建。',
      footer: '对话里可直接说「把这份 PDF 录成《分数运算专项练习》，只发给某班张同学，先给我校对」。',
      reload: '刷新状态',
      loading: '读取中…',
      notTeacher: '当前账号不是教师，只能查看',
    };

    const en = {
      checkUpdate: "Check for updates",
      newVersion: "Update available",
      applyUpdate: "Update now",
      copyUpdate: "Copy Gitee URL",
      copied: "Update URL copied",
      restart: "Update installed. Restart DSH to activate it.",
      upToDate: "Up to date",
      manual: "Update this installation manually",

      panel: 'Weekly courses',
      title: 'Tongcheng weekly course publishing',
      subtitle: 'Several paper drafts and one courseware draft per class can stay open together.',
      statusIdle: 'Not signed in',
      openWizard: 'Open the full wizard',
      openPaper: 'Open paper drafts',
      hideWizard: 'Hide wizard and keep draft',
      expandDock: 'Wide view',
      compactDock: 'Split view',
      openWizardHint: 'Opens docked on the right and adapts to narrow windows and DPI scaling.',
      step0: '⓪ Paper intake & 1-student delivery',
      step0Body: 'Upload PDF or images, proofread side-by-side, archive official exam, and send targeted homework to 1 student.',
      step1: '① Courses and lessons',
      step1Body: 'Create courses, append lessons, copy a plan, or copy a task chain across classes in the full wizard.',
      step2: '② Two courseware versions',
      step2Body: 'Student version uploads to OSS, the private teacher version uses the private API.',
      step3: '③ Questions, homework, exams',
      step3Body: 'Lesson-sidebar questions, homework v2, exams, and the five-stage task chain.',
      step4: '④ Preview and publish',
      step4Body: 'Preview first, then publish with resumable retry and double-click protection.',
      footer: 'You can also ask directly in chat to parse a paper and review questions.',
      reload: 'Refresh state',
      loading: 'Loading…',
      notTeacher: 'This account is not a teacher, so it can only view.',
    };

    const CSS = [
      '.tkW_panel{box-sizing:border-box;container-type:inline-size;display:flex;flex-direction:column;gap:14px;height:100%;width:100%;min-width:0;min-height:0;overflow:auto;padding:clamp(12px,3vw,24px);background:var(--tc-bg-canvas);color:var(--tc-text-1)}',
      '.tkW_head{display:flex;flex-direction:column;gap:4px;min-width:0}',
      '.tkW_title{margin:0;font-size:16px;font-weight:600;line-height:24px;word-break:break-word}',
      '.tkW_sub{margin:0;font-size:13px;line-height:20px;color:var(--tc-text-2);word-break:break-word}',
      '.tkW_bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-width:0;padding:10px 12px;border:1px solid var(--tc-border);border-radius:10px;background:var(--tc-bg-surface)}',
      '.tkW_barBtns{display:flex;flex-wrap:wrap;gap:8px;margin-left:auto;max-width:100%}',
      '.tkW_pill{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:2px 8px;border-radius:999px;font-size:12px;line-height:18px;border:1px solid var(--tc-border);color:var(--tc-text-2);white-space:normal;word-break:break-word}',
      '.tkW_pillOk{color:var(--tc-success);border-color:transparent;background:var(--tc-success-soft)}',
      '.tkW_pillMuted{color:var(--tc-text-3)}',
      '.tkW_pillWarn{color:var(--tc-warning);border-color:transparent;background:var(--tc-warning-soft)}',
      '.tkW_btn{appearance:none;border:1px solid var(--tc-border);border-radius:8px;background:transparent;color:var(--tc-text-1);font:inherit;font-size:13px;line-height:1.35;padding:6px 12px;cursor:pointer;white-space:normal;word-break:break-word;max-width:100%}',
      '.tkW_btn:hover{background:var(--tc-bg-hover)}',
      '.tkW_btnPrimary{background:var(--tc-accent);color:var(--tc-accent-fg);border-color:transparent;font-weight:600}',
      '.tkW_btnPrimary:hover{background:var(--tc-accent-hover)}',
      '.tkW_steps{display:flex;flex-direction:column;gap:8px;min-width:0}',
      '.tkW_step{display:flex;gap:10px;min-width:0;padding:11px 12px;border:1px solid var(--tc-border);border-left:3px solid var(--tc-border-strong);border-radius:10px;background:var(--tc-bg-surface)}',
      '.tkW_stepNum{flex:none;width:24px;height:24px;border-radius:999px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;background:var(--tc-bg-inset);color:var(--tc-text-2)}',
      '.tkW_stepBody{min-width:0;flex:1}',
      '.tkW_stepTitle{margin:0;font-size:13.5px;font-weight:600;line-height:20px;word-break:break-word}',
      '.tkW_stepText{margin:2px 0 0;font-size:12.5px;line-height:19px;color:var(--tc-text-2);word-break:break-word}',
      '.tkW_hint{font-size:12px;line-height:18px;color:var(--tc-text-3);word-break:break-word}',
      '.tkW_err{font-size:12.5px;line-height:19px;color:var(--tc-danger);padding:8px 10px;border-radius:8px;background:var(--tc-danger-soft);word-break:break-word}',
      '@container (max-width: 440px){.tkW_barBtns{margin-left:0;width:100%}.tkW_btn{flex:1 1 auto;text-align:center}}',
    ].join('');

    function roleLabel(role) {
      const labels = { teacher: '教师', admin: '管理员' };
      return labels[role] ?? (role ?? '');
    }

    /** Measure host titlebar & sidebar defensively so Windows DPI never overlaps chat or topbar. */
    function computeDockMetrics() {
      const vw = Math.max(window.innerWidth || 0, 320);
      let topInset = 44;
      const headers = document.querySelectorAll('header, [class*="titlebar"], [class*="TitleBar"], [class*="topbar"]');
      for (const el of headers) {
        const rect = el.getBoundingClientRect();
        if (rect.top <= 4 && rect.height >= 28 && rect.height <= 64 && rect.width > vw * 0.4) {
          topInset = Math.max(topInset, Math.ceil(rect.bottom));
        }
      }
      let leftSidebar = 0;
      const sidebars = document.querySelectorAll('aside, nav, [class*="sidebar"], [class*="Sidebar"]');
      for (const el of sidebars) {
        if (el.id === 'weekly-course-dock') continue;
        const rect = el.getBoundingClientRect();
        if (rect.left <= 4 && rect.width >= 160 && rect.width <= 360 && rect.height > 200) {
          leftSidebar = Math.max(leftSidebar, Math.ceil(rect.right));
        }
      }
      return { topInset, leftSidebar, vw };
    }

    function WeeklyIcon({ size = 18, active = false }) {
      return h(
        'svg',
        {
          width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
          strokeWidth: active ? 1.9 : 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
          'aria-hidden': 'true', focusable: 'false', style: { display: 'block' },
        },
        h('rect', { key: 'deck', x: '3.5', y: '5', width: '17', height: '11', rx: '2' }),
        h('path', { key: 'stand', d: 'M9 19.5h6' }),
        h('path', { key: 'stem', d: 'M12 16v3.5' }),
        h('path', { key: 'line', d: 'M7 8.5h10' }),
      );
    }

    function WeeklyPage({ t }) {
      const [status, setStatus] = React.useState({ kind: 'loading' });
      const [paperDraft, setPaperDraft] = React.useState(null);
      const [paperCount, setPaperCount] = React.useState(0);
      const [error, setError] = React.useState(null);

      const [update, setUpdate] = React.useState(null);
      const [updateBusy, setUpdateBusy] = React.useState(false);
      const [updateNote, setUpdateNote] = React.useState('');
      const runUpdate = React.useCallback(async (apply, silent = false) => {
        setUpdateBusy(true);
        setUpdateNote('');
        try {
          const response = await fetch('/tiku-weekly/api/update/' + (apply ? 'apply' : 'check'), {
            method: apply ? 'POST' : 'GET', cache: 'no-store',
            headers: apply ? { 'X-Tiku-Update': '1' } : {},
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.message || response.statusText);
          setUpdate(result);
          if (result.restartRequired) setUpdateNote(t('restart'));
          else if (!result.hasUpdate && !silent) setUpdateNote(t('upToDate'));
        } catch (cause) {
          if (!silent) setUpdateNote(String(cause.message || cause));
        } finally { setUpdateBusy(false); }
      }, [t]);
      React.useEffect(() => { void runUpdate(false, true); }, [runUpdate]);

      const load = React.useCallback(() => {
        setStatus({ kind: 'loading' });
        setError(null);
        Promise.all([
          fetch('/tiku-weekly/api/status', { headers: { Accept: 'application/json' } }).then((r) => r.json().then((b) => ({ ok: r.ok, body: b }))),
          fetch('/tiku-weekly/api/paper/draft', { headers: { Accept: 'application/json' } }).then((r) => r.ok ? r.json() : null).catch(() => null),
        ])
          .then(([st, paper]) => {
            if (!st.ok) throw new Error(st.body?.message ?? st.body?.error ?? 'status failed');
            setStatus({ kind: 'ready', body: st.body });
            setPaperDraft(paper?.draft ?? null);
            setPaperCount(Array.isArray(paper?.drafts) ? paper.drafts.length : (paper?.draft ? 1 : 0));
          })
          .catch((cause) => {
            setStatus({ kind: 'error' });
            setError(String(cause?.message ?? cause));
          });
      }, []);

      React.useEffect(load, [load]);

      const openWizard = (pane = '') => {
        let dock = document.getElementById('weekly-course-dock');
        const setHostReserve = (px) => {
          document.documentElement.style.setProperty('--tkw-dock-reserve', px > 0 ? `${px}px` : '0px');
          document.body.classList.toggle('weekly-split', px > 0);
        };
        const applyLayout = () => {
          if (!dock || dock.hidden) {
            setHostReserve(0);
            return;
          }
          const { topInset, leftSidebar, vw } = computeDockMetrics();
          const expanded = dock.dataset.expanded === '1';
          const centerWidth = Math.max(320, vw - leftSidebar);
          // Reserve space for the chat composer when split mode fits (>= 360px left for chat);
          // otherwise cleanly cover only the center pane so the send button is never half-clipped.
          const minChatWidth = 360;
          const canSplitSideBySide = !expanded && (centerWidth - 420 >= minChatWidth);
          let targetWidth;
          if (expanded) {
            targetWidth = Math.min(centerWidth, 980);
          } else if (canSplitSideBySide) {
            targetWidth = Math.min(Math.max(420, Math.round(centerWidth * 0.48)), centerWidth - minChatWidth);
          } else {
            targetWidth = centerWidth;
          }
          dock.style.top = `${topInset}px`;
          dock.style.right = '0px';
          dock.style.width = `${Math.max(320, targetWidth)}px`;
          setHostReserve(canSplitSideBySide ? targetWidth : 0);
        };
        if (!dock) {
          dock = document.createElement('aside');
          dock.id = 'weekly-course-dock';
          dock.setAttribute('aria-label', t('panel'));
          const style = document.createElement('style');
          style.textContent = `
            :root { --weekly-width: 44vw; --tkw-dock-reserve: 0px; }
            body.weekly-split #root, body.weekly-split #app { box-sizing:border-box; padding-right:var(--tkw-dock-reserve, 0px) !important; transition:padding-right .15s ease; }
            #weekly-course-dock { position:fixed; inset:0 var(--weekly-right-rail, 64px) 0 auto; width:var(--weekly-width); z-index:40; background:var(--tc-bg-canvas); display:flex; flex-direction:column; border-left:1px solid var(--tc-border); border-top:1px solid var(--tc-border); box-shadow:-4px 0 18px rgba(0,0,0,.08); max-width:100vw; }
            #weekly-course-dock[hidden] { display:none; }
            #weekly-course-dock .tkW_dockBar { display:flex; flex-wrap:wrap; align-items:center; gap:6px; padding:6px 10px; border-bottom:1px solid var(--tc-border); background:var(--tc-bg-surface); -webkit-app-region:no-drag; }
            #weekly-course-dock .tkW_dockBar button { padding:4px 10px; font-size:12px; border:1px solid var(--tc-border); border-radius:6px; background:var(--tc-bg-canvas); color:var(--tc-text-1); cursor:pointer; }
            #weekly-course-dock iframe { width:100%; flex:1; border:0; min-height:0; }
          `;
          const bar = document.createElement('div');
          bar.className = 'tkW_dockBar';
          const hide = document.createElement('button');
          hide.type = 'button';
          hide.textContent = t('hideWizard');
          hide.onclick = () => {
            dock.hidden = true;
            setHostReserve(0);
          };
          const toggleWide = document.createElement('button');
          toggleWide.type = 'button';
          toggleWide.textContent = t('expandDock');
          toggleWide.onclick = () => {
            const next = dock.dataset.expanded === '1' ? '0' : '1';
            dock.dataset.expanded = next;
            toggleWide.textContent = next === '1' ? t('compactDock') : t('expandDock');
            applyLayout();
          };
          bar.append(hide, toggleWide);
          const frame = document.createElement('iframe');
          frame.title = t('openWizard');
          frame.src = pane ? `${PAGE_PATH}?pane=${encodeURIComponent(pane)}` : PAGE_PATH;
          dock.append(style, bar, frame);
          document.body.append(dock);
          window.addEventListener('resize', applyLayout);
        } else if (pane) {
          const frame = dock.querySelector('iframe');
          if (frame) frame.src = `${PAGE_PATH}?pane=${encodeURIComponent(pane)}&t=${Date.now()}`;
        }
        dock.hidden = false;
        applyLayout();
      };

      const session = status.kind === 'ready' ? status.body?.session : null;
      const loggedIn = Boolean(status.kind === 'ready' && status.body?.loggedIn);
      const who = session?.fullName || session?.username || session?.email;

      const steps = [
        ['0', t('step0'), t('step0Body')],
        ['1', t('step1'), t('step1Body')],
        ['2', t('step2'), t('step2Body')],
        ['3', t('step3'), t('step3Body')],
        ['4', t('step4'), t('step4Body')],
      ];

      return h(
        'div',
        { className: 'tkW_panel' },
        h('style', { key: 'css' }, CSS),
        h('header', { key: 'head', className: 'tkW_head' }, [
          h('h1', { key: 'title', className: 'tkW_title' }, t('title')),
          h('p', { key: 'sub', className: 'tkW_sub' }, t('subtitle')),
        ]),
        h('div', { key: 'bar', className: 'tkW_bar' }, [
          h('span', { key: 'version', className: 'tkW_pill' }, 'v' + (update?.currentVersion || status.body?.currentVersion || '…')),
          h('button', { key: 'check', type: 'button', className: 'tkW_btn', disabled: updateBusy || update?.restartRequired,
            onClick: () => runUpdate(false) }, t('checkUpdate')),
          loggedIn
            ? h('span', { key: 'who', className: 'tkW_pill tkW_pillOk' }, `${who ?? ''} · ${roleLabel(session?.role)}`)
            : h('span', { key: 'who', className: 'tkW_pill tkW_pillMuted' }, status.kind === 'loading' ? t('loading') : t('statusIdle')),
          status.kind === 'ready' && status.body && status.body.loggedIn && !status.body.isTeacher
            ? h('span', { key: 'role', className: 'tkW_pill tkW_pillWarn' }, t('notTeacher'))
            : null,
          h('div', { key: 'btns', className: 'tkW_barBtns' }, [
            h('button', { key: 'reload', type: 'button', className: 'tkW_btn', onClick: load }, t('reload')),
            paperDraft
              ? h('button', { key: 'paper', type: 'button', className: 'tkW_btn', onClick: () => openWizard('p0') }, `${t('openPaper')}（${paperCount || 1}）`)
              : null,
            h('button', { key: 'open', type: 'button', className: 'tkW_btn tkW_btnPrimary', onClick: () => openWizard(paperDraft ? 'p0' : '') }, t('openWizard')),
          ]),
        ]),
        update?.hasUpdate && h('div', { className: 'tkW_bar' },
          h('span', null, t('newVersion') + ' · v' + update.latestVersion),
          h('button', { type: 'button', className: 'tkW_btn tkW_btnPrimary', disabled: updateBusy || !update.canAutoUpdate,
            onClick: () => runUpdate(true) }, t('applyUpdate')),
          !update.canAutoUpdate && h('span', { className: 'tkW_hint' }, t('manual')),
          h('button', { type: 'button', className: 'tkW_btn', onClick: async () => {
            try { await navigator.clipboard.writeText(update.repoUrl); setUpdateNote(t('copied')); }
            catch { setUpdateNote(update.repoUrl); }
          } }, t('copyUpdate'))),
        updateNote && h('p', { role: 'status', className: 'tkW_hint' }, updateNote),
        error ? h('p', { key: 'err', className: 'tkW_err' }, error) : null,
        h('p', { key: 'hint', className: 'tkW_hint' }, t('openWizardHint')),
        h(
          'div',
          { key: 'steps', className: 'tkW_steps' },
          steps.map(([num, title, text]) =>
            h('div', { key: num, className: 'tkW_step' }, [
              h('span', { key: 'n', className: 'tkW_stepNum' }, num),
              h('div', { key: 'b', className: 'tkW_stepBody' }, [
                h('p', { key: 't', className: 'tkW_stepTitle' }, title),
                h('p', { key: 'x', className: 'tkW_stepText' }, text),
              ]),
            ]),
          ),
        ),
        h('p', { key: 'footer', className: 'tkW_hint' }, t('footer')),
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'tiku-weekly: dictionaries');
        const t = ctx.locale.bind(NS);
        ctx.slots.inject('main', () =>
          ctx.slots.register(
            { name: 'main', key: PANEL_ID, locale: NS },
            WeeklyPage,
          ),
        );
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            { name: 'sidebar.panellist', id: PANEL_ID, order: 8, label: () => t('panel'), locale: NS },
            WeeklyIcon,
          ),
        );
      },
    };
  },
});
