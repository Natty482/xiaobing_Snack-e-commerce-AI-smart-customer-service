import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const edgeCandidates = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const baseUrl = `http://localhost:${process.env.DEPLOY_RUN_PORT || 5000}`;
const viewports = [
  { width: 1280, height: 720, mobile: false },
  { width: 1440, height: 900, mobile: false },
  { width: 390, height: 844, mobile: true },
];
const pages = [
  { path: '/', title: 'Agent 工作台', action: '运行 Agent' },
  { path: '/demo', title: '小饼同学', action: '发送消息' },
  { path: '/skills', title: 'Skill 技能库', action: '保存修改' },
  { path: '/tools', title: 'Tool 工具库', action: '运行测试' },
  { path: '/planner', title: 'Planner 管理', action: '预览计划' },
  { path: '/ops', title: '运营中心', action: '刷新指标' },
  { path: '/eval', title: 'Eval 评测中心', action: '运行全部启用' },
  { path: '/catalog', title: '业务数据目录' },
  { path: '/models', title: '模型管理', action: '测试连接' },
];

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function findEdge() {
  for (const candidate of edgeCandidates) {
    try {
      await readFile(candidate);
      return candidate;
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    }
  }
  throw new Error('未找到 Microsoft Edge');
}

async function waitForDevTools(profileDirectory) {
  const activePortFile = path.join(profileDirectory, 'DevToolsActivePort');
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const [port] = (await readFile(activePortFile, 'utf8')).trim().split('\n');
      if (port) return Number(port);
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    }
    await sleep(100);
  }
  throw new Error('等待 Edge DevTools 端口超时');
}

async function findPageTarget(port) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`);
    const targets = await response.json();
    const page = targets.find(target => target.type === 'page');
    if (page?.webSocketDebuggerUrl) return page;
    await sleep(100);
  }
  throw new Error('等待 Edge 页面目标超时');
}

class CdpClient {
  constructor(url) {
    this.url = url;
    this.sequence = 0;
    this.pending = new Map();
    this.events = new Map();
    this.socket = null;
  }

  async connect() {
    const socket = new WebSocket(this.url);
    this.socket = socket;
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', () => reject(new Error('Edge CDP WebSocket 连接失败')), { once: true });
    });
    socket.addEventListener('message', event => {
      const message = JSON.parse(String(event.data));
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        if (message.error) pending.reject(new Error(message.error.message));
        else pending.resolve(message.result);
        return;
      }
      const listeners = this.events.get(message.method) || [];
      this.events.delete(message.method);
      for (const listener of listeners) listener(message.params);
    });
  }

  send(method, params = {}) {
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  waitForEvent(method, timeoutMs = 15_000) {
    return new Promise((resolve, reject) => {
      const listeners = this.events.get(method) || [];
      const timeout = setTimeout(() => {
        const current = this.events.get(method) || [];
        this.events.set(method, current.filter(listener => listener !== wrapped));
        reject(new Error(`等待 CDP 事件超时：${method}`));
      }, timeoutMs);
      const wrapped = params => {
        clearTimeout(timeout);
        resolve(params);
      };
      listeners.push(wrapped);
      this.events.set(method, listeners);
    });
  }

  close() {
    this.socket?.close();
  }
}

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    const description = result.exceptionDetails.exception?.description || result.exceptionDetails.text;
    throw new Error(`页面脚本执行失败：${description}`);
  }
  return result.result.value;
}

async function waitForExpression(client, expression, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await evaluate(client, expression)) return;
    await sleep(100);
  }
  throw new Error(`等待页面条件超时：${expression}`);
}

async function navigate(client, viewport, page) {
  const loaded = client.waitForEvent('Page.loadEventFired');
  await client.send('Page.navigate', { url: `${baseUrl}${page.path}` });
  await loaded;
  await waitForExpression(
    client,
    `document.body && document.body.innerText.includes(${JSON.stringify(page.title)})`,
  );
  if (page.action) {
    await waitForExpression(
      client,
      `(() => {
        const action = ${JSON.stringify(page.action)};
        return [...document.querySelectorAll('button')].some(button => {
          const style = getComputedStyle(button);
          const rect = button.getBoundingClientRect();
          return style.display !== 'none'
            && style.visibility !== 'hidden'
            && rect.width > 0
            && rect.height > 0
            && (button.innerText.includes(action) || button.getAttribute('aria-label')?.includes(action));
        });
      })()`,
    );
  }
  await sleep(250);
}

async function checkPageLayout(client, page) {
  const action = page.action ? JSON.stringify(page.action) : 'null';
  return evaluate(client, `(() => {
    const actionText = ${action};
    const visible = element => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    };
    const actionButton = actionText === null
      ? null
      : [...document.querySelectorAll('button')].find(button =>
          visible(button)
          && (button.innerText.includes(actionText) || button.getAttribute('aria-label')?.includes(actionText))
        ) || null;
    if (actionButton) actionButton.scrollIntoView({ block: 'center', inline: 'nearest' });
    const rect = actionButton?.getBoundingClientRect();
    return {
      viewport: { width: innerWidth, height: innerHeight },
      scrollWidth: document.documentElement.scrollWidth,
      noHorizontalOverflow: document.documentElement.scrollWidth <= innerWidth + 1,
      actionText,
      actionFound: actionButton !== null,
      actionWithinViewport: actionButton === null
        ? true
        : rect.left >= -1 && rect.right <= innerWidth + 1 && rect.width > 0,
      actionRect: rect ? {
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        top: Math.round(rect.top),
        bottom: Math.round(rect.bottom),
      } : null,
    };
  })()`);
}

async function runMobileAgent(client) {
  await waitForExpression(client, `Boolean(document.querySelector('#agent-question'))`);
  await evaluate(client, `(() => {
    const question = document.querySelector('#agent-question');
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(question, '订单 SN20261211001 现在到哪了？');
    question.dispatchEvent(new Event('input', { bubbles: true }));
    const button = [...document.querySelectorAll('button')].find(item =>
      item.getAttribute('aria-label') === '发送消息' && getComputedStyle(item).display !== 'none'
    );
    button.click();
    return true;
  })()`);
  await waitForExpression(
    client,
    `document.body.innerText.includes('执行详情') && document.body.innerText.includes('订单 SN20261211001')`,
    20_000,
  );
  return evaluate(client, `(() => {
    const bubbles = [...document.querySelectorAll('.snack-v3-row:not(.mine) .snack-v3-bubble')];
    return bubbles.at(-1)?.textContent || '';
  })()`);
}

async function captureScreenshot(client, viewport) {
  const result = await client.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const file = path.join(os.tmpdir(), `snackops-${viewport.width}x${viewport.height}-demo.png`);
  await writeFile(file, Buffer.from(result.data, 'base64'));
  return file;
}

const edge = await findEdge();
const profileDirectory = await mkdtemp(path.join(os.tmpdir(), 'snackops-edge-'));
const browser = spawn(edge, [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
  '--remote-debugging-port=0',
  `--user-data-dir=${profileDirectory}`,
  'about:blank',
], { stdio: 'ignore', windowsHide: true });

let client;
try {
  const port = await waitForDevTools(profileDirectory);
  const target = await findPageTarget(port);
  client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();
  await client.send('Page.enable');
  await client.send('Runtime.enable');

  const results = [];
  let mobileReply = null;
  const screenshots = [];
  for (const viewport of viewports) {
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: 1,
      mobile: viewport.mobile,
      screenWidth: viewport.width,
      screenHeight: viewport.height,
    });
    await client.send('Emulation.setTouchEmulationEnabled', {
      enabled: viewport.mobile,
      maxTouchPoints: viewport.mobile ? 5 : 1,
    });

    const pageResults = [];
    for (const page of pages) {
      await navigate(client, viewport, page);
      const layout = await checkPageLayout(client, page);
      if (!layout.noHorizontalOverflow) {
        throw new Error(`${viewport.width}x${viewport.height} ${page.path} 存在横向溢出`);
      }
      if (page.action && (!layout.actionFound || !layout.actionWithinViewport)) {
        throw new Error(`${viewport.width}x${viewport.height} ${page.path} 关键按钮不可用`);
      }
      pageResults.push({ path: page.path, ...layout });
    }

    await navigate(client, viewport, pages.find(page => page.path === '/demo'));
    screenshots.push(await captureScreenshot(client, viewport));
    if (viewport.mobile) mobileReply = await runMobileAgent(client);
    results.push({ viewport, pages: pageResults });
  }

  console.log(JSON.stringify({ passed: true, results, mobileReply, screenshots }, null, 2));
} finally {
  client?.close();
  browser.kill();
  await sleep(250);
  await rm(profileDirectory, { recursive: true, force: true });
}
