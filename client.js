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
  style.textContent =
    "/* F-1: Scoped plugin fallback tokens (scoped to plugin roots, DSH light/dark aware) */\n" +
    ":where(.tkW_panel, .tcEdu_root, #weekly-course-dock){\n" +
    "  --tc-bg-chrome:var(--dsw-alias-bg-layer-2, #F3F3F5);\n" +
    "  --tc-bg-canvas:var(--dsw-alias-bg-base, #FAFAFB);\n" +
    "  --tc-bg-surface:var(--dsw-alias-bg-layer-1, #FFFFFF);\n" +
    "  --tc-bg-inset:var(--dsw-alias-bg-layer-2, #F0F0F2);\n" +
    "  --tc-bg-overlay:var(--dsw-alias-bg-layer-1, #FFFFFF);\n" +
    "  --tc-nav-active:var(--dsw-alias-bg-layer-1, #FFFFFF);\n" +
    "  --tc-bg-hover:var(--dsw-alias-button-floating-hover, color-mix(in srgb, var(--tc-text-1) 5%, transparent));\n" +
    "  --tc-bg-active:color-mix(in srgb, var(--tc-text-1) 9%, transparent);\n" +
    "  --tc-border-subtle:var(--dsw-alias-border-l3, #ECECEF);\n" +
    "  --tc-border:var(--dsw-alias-border-l2, #E8E8EC);\n" +
    "  --tc-border-strong:var(--dsw-alias-border-l2, #CDCDD4);\n" +
    "  --tc-text-1:var(--dsw-alias-label-primary, #18181B);\n" +
    "  --tc-text-2:var(--dsw-alias-label-secondary, #55555E);\n" +
    "  --tc-text-3:var(--dsw-alias-label-tertiary, #686872);\n" +
    "  --tc-text-disabled:color-mix(in srgb, var(--tc-text-3) 65%, transparent);\n" +
    "  --tc-accent:#FA7800;\n" +
    "  --tc-accent-fg:#141416;\n" +
    "  --tc-accent-text:#AD5000;\n" +
    "  --tc-accent-hover:color-mix(in srgb, var(--tc-accent) 88%, #000);\n" +
    "  --tc-accent-soft:color-mix(in srgb, var(--tc-accent) 10%, transparent);\n" +
    "  --tc-accent-border:color-mix(in srgb, var(--tc-accent) 38%, transparent);\n" +
    "  --tc-focus-ring:0 0 0 2px var(--tc-bg-surface), 0 0 0 4px color-mix(in srgb, var(--tc-accent) 55%, transparent);\n" +
    "  --tc-success:var(--dsw-static-green-500, #1E8E4E);\n" +
    "  --tc-warning:var(--dsw-static-amber-600, #A16207);\n" +
    "  --tc-danger:var(--dsw-static-red-400, #C81E4A);\n" +
    "  --tc-success-soft:var(--dsw-static-green-500-a12, color-mix(in srgb, var(--tc-success) 12%, transparent));\n" +
    "  --tc-warning-soft:color-mix(in srgb, var(--tc-warning) 13%, transparent);\n" +
    "  --tc-danger-soft:var(--dsw-static-red-400-a12, color-mix(in srgb, var(--tc-danger) 11%, transparent));\n" +
    "  --tc-danger-border:color-mix(in srgb, var(--tc-danger) 40%, transparent);\n" +
    "  --tc-warning-border:color-mix(in srgb, var(--tc-warning) 40%, transparent);\n" +
    "  --tc-r-xs:4px; --tc-r-sm:6px; --tc-r-md:8px; --tc-r-lg:12px; --tc-r-pill:999px;\n" +
    "  --tc-font:\"PingFang SC\",\"Microsoft YaHei UI\",\"Microsoft YaHei\",system-ui,-apple-system,\"Segoe UI\",\"Noto Sans CJK SC\",sans-serif;\n" +
    "  --tc-font-mono:ui-monospace,\"SF Mono\",\"Cascadia Mono\",Consolas,monospace;\n" +
    "}\n" +
    ":where([data-theme=\"dark\"], .dark, [data-color-scheme=\"dark\"]) :where(.tkW_panel, .tcEdu_root, #weekly-course-dock){\n" +
    "  --tc-accent-text:#FA7800;\n" +
    "}\n";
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

    // DSH can keep a second, hidden main slot mounted. Only the visible slot
    // owns the workspace. Moving the live surface preserves unsaved form state.
    const slots = new Set();
    let workspace;
    // Read the same live selection the DSH model picker shows. No remembered provider.
    let selectedModel;
    function createWorkspace(t) {
      const dock = document.createElement('aside');
      dock.id = 'weekly-course-dock';
      dock.hidden = true;
      const style = document.createElement('style');
      style.textContent =
        CSS +
        `
            :root { --weekly-width: 44vw; --tkw-dock-reserve: 0px; }
            body.weekly-split #root, body.weekly-split #app { box-sizing:border-box; padding-right:var(--tkw-dock-reserve, 0px) !important; }
            #weekly-course-dock {position:fixed; inset:0 var(--weekly-right-rail, 64px) 0 auto; max-width:100vw; z-index:40; display:flex; flex-direction:column; background:var(--tc-bg-surface);color:var(--tc-text-1);border-left:1px solid var(--tc-border);box-shadow:-4px 0 18px #0001}
            #weekly-course-dock[hidden],.tkW_panel [hidden],#weekly-course-dock [hidden]{display:none!important}
            .tkW_panel.tkW_main{height:100dvh;overflow:hidden;gap:0;padding:0}
            .tkW_actions{display:flex;flex:none;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;background:var(--tc-bg-surface);border-bottom:1px solid var(--tc-border);padding:9px 14px}
            .tkW_actions,.tkW_actions button,.tkW_surface,.tkW_surface button{-webkit-app-region:no-drag;app-region:no-drag}
            .tkW_actions .tkW_btn{flex:none;font-weight:600;border:1px solid var(--tc-border-strong);background:var(--tc-bg-canvas)}
            .tkW_actions .tkW_split{background:#b84e06;color:white;border-color:#b84e06;padding:8px 15px}
            .tkW_actions button:focus-visible,.tkW_surface button:focus-visible{outline:2px solid var(--tc-accent);outline-offset:2px}
            .tkW_surface,.tkW_mount{position:relative;min-width:0;min-height:0;flex:1;display:flex;flex-direction:column}
            .tkW_surface iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
            .tkW_status{position:absolute;inset:0;display:flex;gap:14px;align-items:center;justify-content:center;flex-direction:column;font-size:15px;background:var(--tc-bg-canvas);color:var(--tc-text-2)}
          `;
      const bar = document.createElement('div');
      bar.className = 'tkW_actions';
      const button = (label, action) => {
        const b = document.createElement('button');
        b.className = 'tkW_btn';
        b.type = 'button';
        b.textContent = label;
        b.onclick = action;
        return b;
      };
      let split = false,
        wide = false,
        timer,
        frame;
      const back = button(t('hideWizard'), () => {
        split = false;
        layout();
      });
      const toggle = button(t('expandDock'), () => {
        wide = !wide;
        toggle.textContent = wide ? t('compactDock') : t('expandDock');
        layout();
      });
      bar.append(back, toggle);
      dock.append(style, bar);
      document.body.append(dock);
      const surface = document.createElement('div');
      surface.className = 'tkW_surface';
      const status = document.createElement('div');
      status.className = 'tkW_status';
      status.setAttribute('role', 'status');
      surface.append(status);
      function load() {
        clearTimeout(timer);
        frame?.remove();
        const current = (frame = document.createElement('iframe'));
        current.title = t('panel');
        current.src = PAGE_PATH;
        status.hidden = false;
        status.textContent = '正在打开每周课程…';
        function fail() {
          if (frame !== current) return;
          clearTimeout(timer);
          current.remove();
          frame = null;
          status.hidden = false;
          status.replaceChildren('页面没有打开', button('重新加载', load));
        }
        current.onerror = fail;
        current.onload = () => {
          if (current !== frame) return;
          // Chromium fires load even for a 404 or a blocked navigation.
          try {
            current.contentWindow.weeklyModelSelection = () => selectedModel?.();
            const doc = current.contentDocument;
            if (!doc?.querySelector('#shell') || !doc.getElementById('loginBar')) return fail();
            const ready = () => {
              if (frame !== current || doc.body.dataset.weeklyReady !== 'yes') return;
              clearTimeout(timer);
              status.hidden = true;
              observer.disconnect();
            };
            const observer = new MutationObserver(ready);
            observer.observe(doc.body, { attributes: true, attributeFilter: ['data-weekly-ready'] });
            ready();
          } catch {
            fail();
          }
        };
        timer = setTimeout(fail, 8000);
        surface.prepend(current);
      }
      function reserve(px) {
        document.documentElement.style.setProperty('--tkw-dock-reserve', px + 'px');
        document.body.classList.toggle('weekly-split', px > 0);
      }
      function layout() {
        const { topInset, leftSidebar, vw } = computeDockMetrics();
        let mount;
        for (const slot of slots) {
          const rect = slot.getBoundingClientRect();
          if (!rect.width) continue;
          slot.style.height = Math.max(0, window.innerHeight - rect.top) + 'px';
          slot.style.paddingTop = Math.max(0, topInset - rect.top) + 'px';
          slot.querySelector('.tkW_actions').hidden = split;
          slot.querySelector('.tkW_status.tkW_notice').hidden = !split;
          mount = slot.querySelector('.tkW_mount');
        }
        const available = vw - leftSidebar;
        const side = split && !wide && available >= 840;
        const width = side
          ? Math.max(480, Math.round(available * 0.48))
          : Math.min(available, wide ? 980 : available);
        dock.style.top = topInset + 'px';
        dock.style.right = '0px';
        dock.style.width = width + 'px';
        reserve(side ? width : 0);
        dock.hidden = !split;
        const next = split || !mount ? dock : mount;
        if (surface.parentNode !== next) {
          if (surface.isConnected && next.moveBefore) next.moveBefore(surface, null);
          else {
            next.append(surface);
            if (frame) load();
          }
        }
        if ((split || mount) && !frame && !status.textContent) load();
      }
      const resize = new ResizeObserver(layout);
      window.addEventListener('resize', layout);
      return {
        attach(slot) {
          slots.add(slot);
          resize.observe(slot);
          layout();
        },
        detach(slot) {
          resize.unobserve(slot);
          slots.delete(slot);
          layout();
        },
        split() {
          split = true;
          layout();
        },
        dispose() {
          clearTimeout(timer);
          resize.disconnect();
          window.removeEventListener('resize', layout);
          reserve(0);
          surface.remove();
          dock.remove();
          slots.clear();
          workspace = null;
        },
      };
    }

    function WeeklyPage({ t }) {
      const ref = React.useRef(null);
      React.useLayoutEffect(() => {
        const slot = ref.current;
        const view = (workspace ??= createWorkspace(t));
        view.attach(slot);
        return () => view.detach(slot);
      }, []);
      return h(
        'div',
        { ref, className: 'tkW_panel tkW_main' },
        h(
          'div',
          { className: 'tkW_actions' },
          h(
            'button',
            { type: 'button', className: 'tkW_btn tkW_split', onClick: () => workspace.split() },
            '在对话旁分屏打开',
          ),
        ),
        h(
          'div',
          { className: 'tkW_mount' },
          h('div', { hidden: true, className: 'tkW_status tkW_notice', role: 'status' }, '已在右侧打开'),
        ),
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.inject?.(['sessions','modelDirectories','remote','remote:models'], scope => {
          selectedModel = async () => {
            const sessions = Object.values(scope.sessions.list.getSnapshot().byId);
            const active = sessions.find(s => s.retainedBy?.mainView > 0);
            if (!active) {
              const catalog = await scope.remote.models.catalog();
              if(!catalog.ok || !catalog.value.default)return;
              const {provider,model}=catalog.value.default;
              return {provider,model};
            }
            const state = await scope.modelDirectories.directoryFor(active.id).load();
            if (!state.routable || state.pending || !state.current) return;
            const {provider,model}=state.current;
            return {provider,model};
          };
          scope.effect(()=>()=>{selectedModel=undefined});
        });
        ctx.effect(() => () => workspace?.dispose(), 'tiku-weekly: embedded page');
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
