import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import type { Desktop, IPCResult } from '../src/bridge'

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result: IPCResult<T> = await ipcRenderer.invoke(channel, ...args)
  if (!result.ok) throw new Error(result.error)
  return result.data
}

function listen<T>(channel: string, callback: (value: T) => void) {
  const listener = (_event: IpcRendererEvent, value: T) => callback(value)
  ipcRenderer.on(channel, listener)
  return () => { ipcRenderer.removeListener(channel, listener) }
}

const desktop: Desktop = {
  media: {
    ffmpeg: () => invoke('media:ffmpeg'),
    sources: () => invoke('media:sources'),
    reveal: key => invoke('media:reveal', key),
    copy: key => invoke('media:copy', key),
    demo: text => invoke('media:demo', text),
  },
  updates: {
    version: () => invoke('updates:version'),
    check: () => invoke('updates:check'),
    prepare: tag => invoke('updates:prepare', tag),
    install: (tag, manual) => invoke('updates:install', tag, manual),
    onProgress: callback => listen('updates:progress', callback),
  },
  skills: {
    read: () => invoke('skills:read'),
    edit: patch => invoke('skills:edit', patch),
  },
  platform: process.platform,
  openExternal: url => invoke('link:open', url),
  pickFiles: (kind, remaining) => invoke('files:pick', kind, remaining),
  pickPhoto: () => invoke('files:photo'),
  pathForFile: file => webUtils.getPathForFile(file),
  preferences: {
    read: () => invoke('preferences:read'),
    chooseFolder: () => invoke('preferences:folder'),
    resetFolder: () => invoke('preferences:resetFolder'),
    setModel: (model, effort) => invoke('preferences:model', model, effort),
    setImageModel: model => invoke('preferences:imageModel', model),
    setFrames: enabled => invoke('preferences:frames', enabled),
    setSearch: enabled => invoke('preferences:search', enabled),
  },
  control: action => ipcRenderer.send('window-action', action),
  onMaximized: callback => listen('maximized', callback),
  codex: {
    usage: () => invoke('codex:usage'),
    models: () => invoke('codex:models'),
    status: () => invoke('codex:status'),
    login: () => invoke('codex:login'),
    chat: request => invoke('codex:chat', request),
    cancel: id => ipcRenderer.send('codex:cancel', id),
    onProgress: callback => listen('codex:progress', callback),
  },
  connectors: {
    gmailLogin: () => invoke('gmail:login'),
    collect: () => invoke('analytics:collect'),
    read: () => invoke('mcp:list'),
    edit: (revision, patch) => invoke('mcp:edit', revision, patch),
    choose: kind => invoke('mcp:choose', kind),
    keys: () => invoke('api:keys'),
    key: (name, value) => invoke('api:save', name, value),
  },
}
contextBridge.exposeInMainWorld('desktop', desktop)
