// SPDX-License-Identifier: Apache-2.0
// Electron main process entry: window, IPC broker, core supervision (ADR-002). Verified end-to-end in test/shell.e2e.test.ts.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  BrowserWindow,
  MessageChannelMain,
  Notification,
  app,
  dialog,
  ipcMain,
  nativeTheme,
  safeStorage,
  session,
  shell,
  utilityProcess,
  type MessagePortMain,
} from 'electron';
import { appPaths } from './app-paths.js';
import { CloseCoordinator } from './close-coordinator.js';
import { CoreSupervisor } from './core-supervisor.js';
import { notificationContent } from './notifications.js';
import { RendererLink } from './renderer-link.js';
import { handleOpenPath } from './open-path.js';
import { handleOpenConsole } from './console-links.js';
import { handleSecretRequest } from './secret-bridge.js';
import { SecretVault } from './secret-vault.js';
import { contentSecurityPolicy, createStyleNonce, installNavigationGuards, secureWebPreferences } from './security.js';
import { applyThemeRequest, readThemePreference, themeBackground } from './ui-preferences.js';
import { StartupTracker, TaskbarProgress, parseStartupMark, parseStartupMessage } from './startup-steps.js';

const here = dirname(fileURLToPath(import.meta.url));
const TEST_MODE = process.env.SPECFORGE_TEST === '1';
const STYLE_NONCE = createStyleNonce();
// Tests run against an isolated profile.
if (TEST_MODE && process.env.SPECFORGE_USER_DATA) app.setPath('userData', process.env.SPECFORGE_USER_DATA);
const paths = appPaths(here, app.isPackaged);

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    // Shown right after the content size is set (below).
    show: false,
    // US-072 AC-5: below this the shell layout would not fit.
    minWidth: 1024,
    minHeight: 640,
    title: 'SpecForge',
    // US-077 AC-3: the theme background from the first frame (no flash of the other theme).
    backgroundColor: themeBackground(nativeTheme.shouldUseDarkColors),
    webPreferences: secureWebPreferences(paths.preload),
  });
  // US-142: 1280 × 800 is the content size, so the default window shows the two-column dashboard; the minimum size
  // (US-072) stays the outer window size.
  window.setContentSize(1280, 800);
  window.show();
  // US-143: tests can keep the splash on screen to inspect it (`splash=hold`, test mode only).
  const query = TEST_MODE ? `?test=1${process.env.SPECFORGE_SPLASH_HOLD === '1' ? '&splash=hold' : ''}` : '';
  const appUrl = pathToFileURL(paths.page).href + query;
  installNavigationGuards(window.webContents, appUrl);
  void window.loadURL(appUrl);
  return window;
}

/** The last crash recorded in the core log, message first (US-144 *Show details*). */
function coreLogTail(lines = 20): string {
  try {
    const log = readFileSync(join(app.getPath('userData'), 'logs', 'core.log'), 'utf8').trimEnd();
    const last = log.lastIndexOf(' core crashed: ');
    const entry = last < 0 ? log : log.slice(log.lastIndexOf('\n', last) + 1);
    return entry.split('\n').slice(0, lines).join('\n');
  } catch {
    return 'No core log was written.';
  }
}

function startCore(
  link: RendererLink<MessagePortMain>,
  vault: SecretVault,
  startup: { tracker: StartupTracker; progress: TaskbarProgress },
): CoreSupervisor<MessagePortMain> {
  const supervisor = new CoreSupervisor<MessagePortMain>({
    fork: () => {
      const child = utilityProcess.fork(paths.core, [], {
        serviceName: 'SpecForge Core',
        // US-147: the development core is an esbuild bundle; source maps keep stack traces on the sources.
        ...(app.isPackaged ? {} : { execArgv: ['--enable-source-maps'] }),
        env: { ...process.env, SPECFORGE_APP_DATA: app.getPath('userData') },
      });
      // Secret requests from the core are answered from the vault (ADR-012).
      child.on('message', (message) => {
        const response = handleSecretRequest(vault, message);
        if (response) child.postMessage(response);
        // US-057: files the core resolved for "Open in editor".
        void handleOpenPath(message, (path) => shell.openPath(path)).catch(() => undefined);
        // US-144: start steps for the splash screen.
        const step = parseStartupMessage(message);
        if (step) startup.tracker.report(step);
        // US-148: start marks (kept by the tracker, recorded by the renderer as User Timing marks).
        const mark = parseStartupMark(message);
        if (mark) startup.tracker.mark(mark);
      });
      return {
        postMessage: (message, transfer) => child.postMessage(message, transfer as MessagePortMain[]),
        onExit: (listener) => child.on('exit', listener),
        onMessage: (listener) => child.on('message', listener),
        kill: () => child.kill(),
      };
    },
    createChannel: () => {
      const { port1, port2 } = new MessageChannelMain();
      return { forCore: port1, forRenderer: port2 };
    },
    connectRenderer: (port) => link.port(port),
    onStatus: (status) => {
      link.status(status);
      // US-144 AC-3: a failed start shows the error on the splash with the end of the core log as details.
      if (status === 'failed') {
        startup.tracker.fail('SpecForge could not start its core.', coreLogTail());
        startup.progress.failed();
      }
    },
  });
  supervisor.start();
  return supervisor;
}

void app.whenReady().then(() => {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) =>
    callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [contentSecurityPolicy(STYLE_NONCE)] } }),
  );
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));

  // The renderer tags runtime style elements (CodeMirror) with the CSP nonce.
  ipcMain.on('specforge:style-nonce', (event) => {
    event.returnValue = STYLE_NONCE;
  });
  // US-077 (FR-117): the stored theme applies before the window exists; the renderer reads and changes it.
  const themeFile = join(app.getPath('userData'), 'ui-preferences.json');
  nativeTheme.themeSource = readThemePreference(themeFile);
  const window = createWindow();
  nativeTheme.on('updated', () => {
    if (!window.isDestroyed()) window.setBackgroundColor(themeBackground(nativeTheme.shouldUseDarkColors));
  });
  ipcMain.handle('specforge:get-theme', () => nativeTheme.themeSource);
  ipcMain.handle('specforge:set-theme', (event, value: unknown) =>
    applyThemeRequest({
      fromApp: event.senderFrame?.url.split('?')[0] === pathToFileURL(paths.page).href,
      value,
      file: themeFile,
      nativeTheme,
    }),
  );
  // US-049 AC-2: closing with active runs asks the renderer first.
  const fromApp = (event: Electron.IpcMainEvent) => event.senderFrame?.url.split('?')[0] === pathToFileURL(paths.page).href;
  const closing = new CloseCoordinator({
    ask: () => window.webContents.send('specforge:close-requested'),
    close: () => window.close(),
    ackTimeoutMs: 5000,
  });
  window.on('close', (event) => {
    if (closing.onCloseRequested() === 'prevent') event.preventDefault();
  });
  ipcMain.on('specforge:close-guard', (event) => fromApp(event) && closing.setGuarded(true));
  window.webContents.on('did-start-navigation', (details) => details.isMainFrame && !details.isSameDocument && closing.setGuarded(false));
  window.webContents.on('render-process-gone', () => closing.setGuarded(false));
  ipcMain.on('specforge:close-ack', (event) => fromApp(event) && closing.onAcknowledged());
  ipcMain.on('specforge:close-confirmed', (event) => fromApp(event) && closing.onConfirmed());
  ipcMain.on('specforge:close-cancelled', (event) => fromApp(event) && closing.onCancelled());

  // OS notifications while the window is not focused (US-053); only from our own page.
  ipcMain.on('specforge:notify', (event, title: unknown, body: unknown) => {
    if (event.senderFrame?.url.split('?')[0] !== pathToFileURL(paths.page).href || !Notification.isSupported()) return;
    const content = notificationContent(title, body);
    if (!content) return;
    const notification = new Notification(content);
    notification.on('click', () => window.show());
    notification.show();
  });
  // US-133 (ADR-030): Claude Console pages from a constant allow-list; answers only our own page.
  ipcMain.handle('specforge:open-console', async (event, page: unknown) => {
    if (event.senderFrame?.url.split('?')[0] !== pathToFileURL(paths.page).href) return false;
    return handleOpenConsole(page, (url) => shell.openExternal(url));
  });
  // Native folder picker for the start wizard (US-018, US-019); answers only our own page.
  ipcMain.handle('specforge:pick-folder', async (event, title: unknown) => {
    if (event.senderFrame?.url.split('?')[0] !== pathToFileURL(paths.page).href) return null;
    const result = await dialog.showOpenDialog(window, {
      title: typeof title === 'string' ? title : 'Choose a folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
  // The core starts while the page loads (NFR-003); its port and status reach the page once it has loaded.
  const link = new RendererLink<MessagePortMain>({
    postPort: (port) => window.webContents.postMessage('core-port', null, [port]),
    sendStatus: (status) => {
      if (!window.isDestroyed()) window.webContents.send('core-status', status);
    },
  });
  window.webContents.once('did-finish-load', () => link.loaded());
  // US-144: start steps on the splash and taskbar/dock progress until the first screen is interactive.
  const tracker = new StartupTracker((state) => {
    if (!window.isDestroyed()) window.webContents.send('core-startup', state);
  });
  const progress = new TaskbarProgress(window);
  progress.start();
  window.webContents.once('did-finish-load', () => tracker.loaded());
  const supervisor = startCore(
    link,
    new SecretVault({ file: join(app.getPath('userData'), 'secrets.json'), safeStorage, platform: process.platform }),
    { tracker, progress },
  );
  ipcMain.on('specforge:first-screen', (event) => {
    if (!fromApp(event)) return;
    progress.done();
    // US-146: the core starts the deferred work of the reopen (watcher, merge checks, Git check).
    supervisor.post({ type: 'first-screen' });
  });
  ipcMain.on('specforge:retry-core', (event) => {
    if (!fromApp(event)) return;
    tracker.reset();
    progress.start();
    supervisor.retry();
  });
  window.on('closed', () => supervisor.stop());
});

app.on('window-all-closed', () => app.quit());
