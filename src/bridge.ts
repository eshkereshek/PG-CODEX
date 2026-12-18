export type Mode = 'codex' | 'api' | 'demo'
export type TextSkill = { id: string; name: string; text: string; enabled: boolean; builtin: boolean }
export type SkillEdit = { op: 'toggle'; id: string; enabled: boolean } |
  { op: 'save'; id?: string; name: string; text: string } | { op: 'delete'; id: string }
export type FileCategory = 'documents' | 'sheets' | 'media' | 'any'
export type Attachment = { name: string; size: number; path?: string; text?: string }
export type CodexModel = { id: string; label: string; efforts: Effort[] }
export type Effort = 'none' | 'minimal' | 'ultra' | 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'persistent'
export type ImageModel = 'gpt-image-2.6-flare' | 'gpt-image-2.6-sunburst'
export type AgentPreferences = { cwd: string; defaultFolder: string; model: string; effort: Effort; liveSearch: boolean; imageModel: ImageModel; shareFrames: boolean }
export type KeyName = 'openai' | 'tavily' | 'brave' | 'postmypost'
export type KeyState = Record<KeyName, boolean>
export type Usage = {
  plan: string | null
  windows: { remaining: number; minutes: number | null; resetsAt: number | null }[]
  balance: number | null
  unlimited: boolean
  checkedAt: number
}
export type CliStatus = {
  installed: boolean
  authorized: boolean
  method: 'chatgpt' | 'key' | 'none'
  version?: string
  path?: string
  loginPending: boolean
}
export type ChatPayload = {
  id: string
  mode: Exclude<Mode, 'demo'>
  team: boolean
  briefing?: boolean
  routeFallbackId?: string
  agents: { id: string; name: string; role: string; prompt: string }[]
  history: { speaker: string; text: string }[]
  text: string
  files: Omit<Attachment, 'size'>[]
}
export type MediaRef = { key: string; name: string; type: 'video' | 'image' }
export type ChatResult = {
  replies: { id: string; text: string; media?: MediaRef[] }[]
  videoMode?: boolean
  elapsed: number
  trace: string[]
}
export type TraceEvent = { id: string; step: string; elapsed: number; agentId?: string }
export type SearchProvider = 'fetch' | 'tavily' | 'brave'
export type Server = {
  name: string
  saved?: string[]
  identifiers?: Record<string, string>
  kind: 'social' | 'yandex' | 'files' | 'calendar' | 'gmail' | 'web' | 'ddg' | 'you' | 'postmypost' | 'custom' | 'external'
  authorized?: boolean
  enabled: boolean
  folder?: string
  credentials?: string
  tokens?: string
  search?: SearchProvider
  command?: 'npx' | 'uvx'
  args?: string[]
  variables?: string[]
}
export type ServerEdit =
  | { op: 'save'; server: Server; env?: Record<string, string | null>; create?: boolean; analytics?: Record<string, string | null>; apiKey?: string }
  | { op: 'toggle'; name: string; enabled: boolean }
  | { op: 'remove'; name: string }
export type ConfigView = { path: string; revision: string; servers: Server[]; cwd: string }
export type IPCResult<T> = { ok: true; data: T } | { ok: false; error: string }
export type Release = {
  current: string; tag?: string; available: boolean; ready?: boolean; notes?: string; note?: string
  restart?: boolean; size?: number
}
export interface Desktop {
  media: {
    ffmpeg(): Promise<boolean>
    sources(): Promise<(Attachment & { label: string })[]>
    reveal(key: string): Promise<void>
    copy(key: string): Promise<void>
    demo(text: string): Promise<{ text: string; media: MediaRef[] } | null>
  }
  updates: {
    version(): Promise<string>
    check(): Promise<Release>
    prepare(tag: string): Promise<void>
    install(tag: string, manual: boolean): Promise<string>
    onProgress(listener: (percent: number) => void): () => void
  }
  skills: {
    read(): Promise<TextSkill[]>
    edit(patch: SkillEdit): Promise<TextSkill[]>
  }
  platform: string
  openExternal(url: string): Promise<void>
  pickFiles(category: FileCategory, remaining: number): Promise<Attachment[]>
  pickPhoto(): Promise<string | null>
  pathForFile(file: File): string
  preferences: {
    read(): Promise<AgentPreferences>
    chooseFolder(): Promise<AgentPreferences>
    resetFolder(): Promise<AgentPreferences>
    setModel(model: string, effort: Effort): Promise<AgentPreferences>
    setImageModel(model: ImageModel): Promise<AgentPreferences>
    setFrames(enabled: boolean): Promise<AgentPreferences>
    setSearch(enabled: boolean): Promise<AgentPreferences>
  }
  control: (action: 'minimize' | 'maximize' | 'close') => void
  onMaximized: (fn: (value: boolean) => void) => () => void
  codex: {
    usage(): Promise<Usage>
    models(): Promise<CodexModel[]>
    status(): Promise<CliStatus>
    login(): Promise<CliStatus>
    chat(request: ChatPayload): Promise<ChatResult>
    cancel(id: string): void
    onProgress(listener: (event: TraceEvent) => void): () => void
  }
  connectors: {
    collect(): Promise<{ sources?: Record<string, Record<string, unknown>>; hints: string[]; collected_at?: string }>
    read(): Promise<ConfigView>
    edit(revision: string, patch: ServerEdit): Promise<ConfigView>
    choose(kind: 'file' | 'folder' | 'token'): Promise<string | null>
    gmailLogin(): Promise<ConfigView>
    keys(): Promise<KeyState>
    key(name: KeyName, value: string | null): Promise<KeyState>
  }
}
