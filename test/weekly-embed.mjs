import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { apply, inject } from '../index.js';
import { renderTeacherPage } from '../lib/teacher-page.js';

test('desktop Cordis can activate the page with only the four mandatory services', async () => {
  const routes = [];
  const ctx = {
    webServer: {
      register: (r) => {
        routes.push(r);
        return () => {};
      },
    },
    credentials: {},
    tools: { register: () => () => {} },
    systemPrompt: { section: () => () => {} },
    provide: () => () => {},
    get: () => undefined,
  };
  const required = Array.isArray(inject) ? inject : Object.keys(inject);
  assert.deepEqual(required, ['tools', 'webServer', 'credentials', 'systemPrompt']);
  const dispose = apply(ctx);
  try {
    assert.ok(routes.some((r) => r.path === '/tiku-weekly'));
    assert.ok(routes.some((r) => r.path === '/tiku-weekly/api/status'));
  } finally {
    dispose();
  }
});

// WEEKLY_REACT_ROOT is a node_modules directory containing React 18 and ReactDOM 18.
if (process.env.WEEKLY_PANEL_CHROME && process.env.WEEKLY_REACT_ROOT)
  test('client.js mounts one responsive workspace, preserves it in split mode and recovers from missing or stalled pages', async (t) => {
    const { chromium } = createRequire(import.meta.url)(process.env.WEEKLY_PANEL_CHROME);
    const browser = await chromium.launch({ channel: 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1160, height: 740 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let mode = 'ok',
      loads = 0;
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://fixture.invalid') return route.abort();
      if (url.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body: '<style>body{margin:0}#root{display:flex}main{flex:1;min-width:0}aside{width:210px;height:100vh}</style><div id="root"><aside></aside><main></main><div id="hidden" hidden></div></div>',
        });
      if (url.pathname === '/tiku-weekly') {
        loads++;
        if (mode === '404') return route.fulfill({ status: 404, body: '' });
        return route.fulfill({ contentType: 'text/html', body: renderTeacherPage({ panelKey: 'fixture' }) });
      }
      if (url.pathname === '/tiku-weekly/api/status')
        return mode === 'stall' ? new Promise(() => {}) : route.fulfill({ json: { loggedIn: false } });
      return route.abort();
    });
    async function open() {
      await page.goto('https://fixture.invalid/');
      for (const name of ['react', 'react-dom'])
        await page.addScriptTag({
          path: process.env.WEEKLY_REACT_ROOT + '/' + name + '/umd/' + name + '.production.min.js',
        });
      await page.evaluate(() => {
        window.__ModuleLoader__ = {
          load: ({ factory }) =>
            factory(() => React).apply({
              effect: (f) => f(),
              inject: (_, fn) =>
                fn({
                  effect: (f) => f(),
                  sessions: {
                    list: {
                      getSnapshot: () => ({ byId: { one: { id: 'one', retainedBy: { mainView: 1 } } } }),
                    },
                  },
                  modelDirectories: {
                    directoryFor: (id) => ({
                      load: async () => ({
                        routable: true,
                        current: { provider: id, model: window.activeModel },
                      }),
                    }),
                  },
                }),
              locale: { register: () => () => {}, bind: () => (key) => key },
              slots: {
                inject: (_, f) => f(),
                register: ({ name }, C) => {
                  if (name === 'main')
                    for (const node of document.querySelectorAll('main,#hidden'))
                      ReactDOM.createRoot(node).render(React.createElement(C, { t: (key) => key }));
                },
              },
            }),
        };
      });
      await page.addScriptTag({ path: fileURLToPath(new URL('../client.js', import.meta.url)) });
    }
    await open();
    const frame = page.locator('iframe');
    const field = page.frameLocator('iframe').locator('#account');
    await field.fill('fixture');
    for (const model of ['a', 'b']) {
      const chosen = await page.evaluate(async (m) => {
        window.activeModel = m;
        return document.querySelector('iframe').contentWindow.weeklyModelSelection();
      }, model);
      assert.deepEqual(chosen, { provider: 'one', model });
    }
    assert.equal(await frame.count(), 1);
    const fit = async (width) => {
      await page.waitForFunction(
        (w) => {
          const r = document.querySelector('iframe')?.getBoundingClientRect();
          return r && r.width === w && Math.abs(r.bottom - innerHeight) < 1 && r.height > 300;
        },
        width,
        { timeout: 3000 },
      );
    };
    await fit(950);
    await page.click('.tkW_split');
    await page.locator('main').getByText('已在右侧打开').waitFor();
    assert.equal(await page.locator('#weekly-course-dock iframe').count(), 1);
    assert.equal(await frame.count(), 1);
    await page.click('#weekly-course-dock button');
    assert.equal(await field.inputValue(), 'fixture');
    assert.equal(loads, 1);
    await page
      .locator('aside')
      .first()
      .evaluate((e) => (e.hidden = true));
    await page.setViewportSize({ width: 480, height: 575 });
    await fit(480);
    mode = '404';
    await open();
    await page.getByText('页面没有打开').waitFor({ timeout: 3000 });
    mode = 'ok';
    await page.getByText('重新加载').click();
    await field.waitFor();
    mode = 'stall';
    await open();
    await page.getByText('页面没有打开').waitFor({ timeout: 10500 });
    assert.deepEqual(errors, []);
  });
