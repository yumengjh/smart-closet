import { AVATARS } from '../figure/avatars'
import { ApiError } from '../domain/apiError'
import type { SessionUser } from '../domain/session'
import { createUuid } from '../domain/id'
import { apiUrl } from './urls'
import { clientFetchWithRetry } from './clientFetch'
import { accountEpoch, accountHeaders, activeAccount, assertAccountCurrent, captureAccount } from '../domain/accountSession'
import { noteSessionLost, signalSessionExpired } from '../domain/sessionNotice'
import { normalizeScene, sceneWrite } from '../domain/outfit'
import personCatalog from '../domain/person-stickers.json'
import type { PersonCatalog } from '../domain/person-stickers'
import type { MetadataField } from '../domain/metadata'
import type { Outfit, OutfitScene } from '../domain/outfit'
import { invalidateRecommendations } from '../recommend/session'
import { guestActive } from '../guest/runtime'
import { guestIntercepts, guestRequest } from '../guest/backend'
/** WANTED = 种草：网上看中、还没买（smart-closet-server#197）。 */
export type ClosetStatus = 'DRAFT' | 'ACTIVE' | 'WANTED' | 'TRASHED'
/** The closet list also takes owned and 种草 together. */
export type ClosetListStatus = ClosetStatus | 'ACTIVE,WANTED'
export type SearchOwnership = 'OWNED' | 'WANTED' | 'ALL'
export type StartPage = 'today' | 'wardrobe' | 'outfits' | 'try' | 'settings' | 'last'
export type WardrobeLayout = 'grid' | 'rack'
/** 衣柜排序与筛选（V96）：服务端规范化后整体保存，缺省的键即默认。 */
export type WardrobeViewPref = { sort?: string; ownership?: 'ALL' | 'OWNED' | 'WANTED'; category?: string[]; color?: string[]; season?: string[]; imageStyle?: string; tag?: string }
export type ClosetPreferences = { wantedLabel: string; defaultWantedLabel: string; customized: boolean; analyticsOptOut?: boolean; startPage: StartPage; lastPage: string | null; wardrobeLayout: WardrobeLayout; wardrobeView: WardrobeViewPref | null }
export type ClosetPreferencesPatch = { wantedLabel?: string; analyticsOptOut?: boolean; startPage?: StartPage | null; lastPage?: string; wardrobeLayout?: WardrobeLayout | null; wardrobeView?: WardrobeViewPref | null }
export type ImageProcessing = { jobId: string; status: string; stickerRequired: boolean; stickerReady: boolean; stickerAssetId: string | null }
export type TransparencyReport = { verdict: string; hasAlpha: boolean; transparentRatio: number; reasons: string[] }
export type GarmentTarget = { description: string; worn: boolean; bounds: { x: number; y: number; width: number; height: number } }
export type Garment = {
  name?: string | null
  favorite?: boolean
  id: string
  revision: number
  sourceAssetId: string
  displayAssetId: string
  status: ClosetStatus
  updatedAt: string
  displayUrl: string
  sourceUrl: string
  category: string[]
  automatic: Record<string, string[]>
  metadataEvidence?: Record<string, { status?: string; evidence?: string }>
  overrides: Record<string, string[]>
  primaryColor: string[]
  secondaryColors: string[]
  patterns: string[]
  neckline: string[]
  sleeveLength: string[]
  garmentLength: string[]
  closure: string[]
  fit?: string[]
  thickness?: string[]
  warmthLevel?: string[]
  materialFamily?: string[]
  exposure?: string[]
  visualWeight?: string[]
  wearingModes?: string[]
  /** garment-v7：适穿性别建议（女款/男款/中性），只是识图推测，用户可改。 */
  genderFit?: string[]
  /** garment-v8：细分品类（西裤、运动裤、百褶裙……），识图看得出时才有。 */
  subtype?: string[]
  texture: string[]
  styles: string[]
  seasons: string[]
  brand: string[]
  size: string[]
  materialComposition: string[]
  careInstructions: string[]
  visibleText: string[]
  /** PRESET：从预设衣物库复制来的示意图，换成实拍后变为 USER_UPLOAD。 */
  sourceOrigin: 'USER_UPLOAD' | 'GENERATED' | 'UNKNOWN' | 'PRESET'
  imageProcessing?: ImageProcessing | null
  assessment?: string
  target?: GarmentTarget | null
  issues?: { message: string }[]
  reviewMessage?: string
  imageColor: string
  taskStatus?: 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'NEEDS_REVIEW' | 'FAILED' | 'UNKNOWN' | 'CANCEL_REQUESTED' | 'CANCELLED'
  taskId?: string
  restoreStatus?: 'ACTIVE' | 'WANTED' | 'DRAFT'
  images: { id: string; url: string; kind: string; reviewStatus: string; aiGenerated?: boolean; width?: number | null; height?: number | null }[]
}

/** 回收站一项（smart-closet-server 回收站：自动彻底删除设计）：purgeAtMs 是自动彻底删除的时刻。 */
export type TrashEntry = { garment: Garment; trashedAtMs: number | null; purgeAtMs: number }
export type TrashPage = { retentionDays: number; autoPurge: boolean; total: number; items: TrashEntry[] }
export type PurgeOutcome = { purged: number; busy: number }

export type TaskStep = { name: string; type?: string; status: 'completed' | 'running' | 'failed' | 'waiting' | 'review' | 'skipped'; startedAt?: string; finishedAt?: string; inputUrl?: string; outputUrl?: string; error?: string; transparency?: { after: TransparencyReport }; recognition?: { target?: GarmentTarget | null; assessment?: string; issues?: { code?: string; message: string; suggestedAction?: string }[] } }
export type ClosetTask = {
  id: string
  garmentId: string
  parentJobId?: string
  title: string
  status: NonNullable<Garment['taskStatus']>
  mode: '识别并整理' | '仅识别' | '本地透明图' | '图片整理'
  createdAt: string
  steps: TaskStep[]
  note?: string
  updatedAt?: string
  inputUrl?: string
  outputUrl?: string
  assets?: Garment['images']
  attempts?: { provider: string; model: string; status: string; startedAt: string; finishedAt?: string }[]
}

export const fieldLabels: Record<keyof Pick<Garment, 'category' | 'subtype' | 'primaryColor' | 'secondaryColors' | 'patterns' | 'neckline' | 'sleeveLength' | 'garmentLength' | 'closure' | 'texture' | 'fit' | 'thickness' | 'warmthLevel' | 'materialFamily' | 'exposure' | 'visualWeight' | 'wearingModes' | 'genderFit' | 'styles' | 'seasons' | 'brand' | 'size' | 'materialComposition' | 'careInstructions' | 'visibleText'>, string> = {
  category: '品类', subtype: '细分品类', primaryColor: '主色', secondaryColors: '辅色', patterns: '图案', neckline: '领型',
  sleeveLength: '袖长', garmentLength: '衣物长度', closure: '门襟', texture: '表面纹理', styles: '风格',
  warmthLevel: '保暖等级（需核对）', materialFamily: '面料大类（需核对）', exposure: '露肤程度（需核对）', visualWeight: '视觉重量（需核对）',
  fit: '版型建议（需核对）', thickness: '厚薄线索（需核对）', wearingModes: '穿着用途建议（需核对）', genderFit: '适穿性别（需核对）',
  seasons: '季节', brand: '品牌', size: '尺码', materialComposition: '成分', careInstructions: '洗护', visibleText: '可见文字',
}

/** Server-side batch of re-recognitions (POST /api/garments/batch-recognize): the server submits the tasks itself. */
export type BatchRecognize = { id: string; total: number; submitted: number; failed: number; completed: number; succeeded: number; finished: boolean; createdAtMs: number; failures: { garmentId: string; message: string }[]; jobIds: string[] }
/** tag：衣物标签筛选（穿搭灵感设计 6.1），只作预过滤；不设时请求与以前完全相同。 */
export type ListQuery = { status: ClosetListStatus; q: string; category: string; color: string; season: string; page: number; size: number; sort?: string; tag?: string }
/** Hybrid wardrobe search result (server: GET /api/garments/search); reasons/parsed/hints are written by the server. */
export type SearchResult = {
  items: Garment[]; reasons: Record<string, string[]>; total: number; page: number; hasMore: boolean; mode: string
  parsed: { filters: Record<string, string[] | string>; freeText: string } | null
  emptyHint: string; notice: string; imageStyle: { applied: string; dominant: string } | null
  /** Image understanding right now (design 模型内存与图像向量 G17): READY, INDEXING, NOT_INSTALLED, LOW_MEMORY or FAILED with a message to show. */
  imageModel?: ImageModelStatus | null
  /** Picture searches only: how the picture was compared, and the matting used. */
  note?: string; matting?: string
}
export type ImageModelStatus = { state: 'READY' | 'INDEXING' | 'NOT_INSTALLED' | 'LOW_MEMORY' | 'FAILED'; message: string; indexed: number; total: number; textSearch: boolean }
type SearchResponse = Omit<SearchResult, 'items' | 'reasons'> & { items: { garment: GarmentView; score: number; reasons: string[] }[] }
function searchResult(result: SearchResponse): SearchResult {
  const reasons: Record<string, string[]> = {}
  const items = result.items.map(hit => { const g = fromView(hit.garment); reasons[g.id] = hit.reasons; return g })
  return { ...result, items, reasons }
}
export type GarmentPage = { items: Garment[]; total: number; page: number; size: number }
export type ProcessingChoice = { value: string; label: string }

export type UserRole = 'ADMIN' | 'USER'
export type RegistrationMode = 'CLOSED' | 'INVITE' | 'OPEN'
export type RegisteredVia = 'ADMIN' | 'INVITE' | 'OPEN'
/** emailRequired 只在邮件开启时出现（server#296）。 */
export type Registration = { mode: RegistrationMode; emailRequired?: boolean }
export type RegisterRequest = { username: string; password: string; displayName?: string; inviteCode?: string; email?: string; emailCode?: string }
export type AccountProfile = { username: string; displayName: string | null; role: UserRole; createdAtMs: number; lastLoginAtMs: number | null; registeredVia: RegisteredVia; avatar?: string | null }
/** 只改带了的字段。 */
export type ProfileUpdate = { displayName?: string | null; avatar?: string }
export type ClosingPreview = { garments: number; outfits: number; points: number; closingDays: number; purgeAtMs: number }
export type PasswordChange = { currentPassword: string; newPassword: string; signOutOthers?: boolean }
export type AccountDeactivation = { currentPassword: string }
export type AccountSession = { sessionRef: string; device: string; createdAtMs: number; lastAccessAtMs: number; expiresAtMs: number; portable: boolean; current: boolean }
export type RevokedSessions = { revokedSessions: number }
export type AdminUser = AccountProfile & { enabled: boolean; mustChangePassword: boolean; deactivatedAtMs: number | null; purgeAtMs?: number | null; garmentCount: number; emailMasked?: string }
export type AdminUsersQuery = { q?: string; status?: 'ENABLED' | 'DISABLED'; role?: UserRole; page: number; size: number }
export type AdminUsersPage = { items: AdminUser[]; total: number; page: number; size: number }
export type AdminUserCreate = { username: string; displayName?: string; role: UserRole }
export type TemporaryPassword = { username: string; temporaryPassword: string; revokedSessions?: number }
export type AdminStatusUpdate = { enabled: boolean }
export type AdminStatusResult = RevokedSessions & { username: string; enabled: boolean }
export type AdminRoleUpdate = { role: UserRole }
export type AdminRoleResult = RevokedSessions & { username: string; role: UserRole }
export type QuotaBucket = { limit: number; used: number; overridden: boolean }
export type AccountQuota = { image: QuotaBucket; agent: QuotaBucket; resetAtMs: number }
export type QuotaUpdate = { imageDailyLimit: number | null; agentDailyLimit: number | null }
export type AccountEvent = { occurredAtMs: number; actor: string; action: string; detail: string | null }
export type SecurityAuditItem = { id: string; occurredAtMs: number; category: string; source: string; type: string; subject: string; actor: string; result: string | null; detail: string | null }
export type SecurityAuditPage = { items: SecurityAuditItem[]; total: number; page: number; size: number }
export type SecurityAuditCatalog = { categories: Record<string, string[]>; retentionDays: number }
export type SecurityAuditProblem = { day: string; kind: 'ROWS_MODIFIED' | 'CHAIN_BROKEN' | 'DIGEST_ALTERED'; message: string }
export type SecurityAuditIntegrity = { status: 'INTACT' | 'TAMPERED' | 'EMPTY'; sealedDays: number; verifiedDays: number; expiredDays: number; unsealedDays: number; latestDay: string | null; latestDigest: string | null; problems: SecurityAuditProblem[] }
export type SecurityAuditExport = { blob: Blob; truncated: boolean; filename: string }
export type SecurityAuditQuery = { from?: string; to?: string; category?: string; type?: string; username?: string; page: number; size: number }
export type AdminRegistration = Registration & { activeInviteCount: number }
export type RegistrationInvite = { id: string; note: string | null; maxUses: number; usedCount: number; createdBy: string; createdAtMs: number; expiresAtMs: number; revokedAtMs: number | null; status: 'ACTIVE' | 'USED_UP' | 'EXPIRED' | 'REVOKED' }
export type InviteCreate = { note?: string; maxUses: number; expiresInDays: number }
export type InviteCreated = RegistrationInvite & { code: string }

const MOCK_KEY = 'yixu.mock-data.v2'
export const usingMocks = import.meta.env.VITE_USE_MOCKS === 'true'
let csrfToken = '', csrfOwner = ''
/** Reuse the last masked CSRF token for best-effort keepalive on pagehide. */
export const currentCsrfToken = () => csrfToken
/** 行为分析的批量上报（services/analytics.ts）需要同一把令牌：已有就用，没有就取一次。 */
export async function ensureCsrfToken(): Promise<string> {
  try { await ensureCsrf(() => {}) } catch { /* 取不到就不带，上报失败本来就静默 */ }
  return csrfToken
}
/** Tests and sign-in/out paths drop the cached token; the next write fetches a fresh one. */
export function forgetCsrfToken() { csrfToken = ''; csrfOwner = '' }
/**
 * The token lives in the XSRF-TOKEN cookie and stays valid until the session changes, so one lookup serves
 * every later write of the same account (smart-closet-server#198: the try-on start used to pay one extra
 * round trip per POST). It is bound to the account and its switch count; a switch, sign-in or sign-out
 * fetches a new one, and a CSRF_INVALID answer refreshes it and retries that write once.
 */
const csrfKey = () => `${activeAccount() ?? ''}#${accountEpoch()}`
let csrfLookup: Promise<void> | undefined
async function ensureCsrf(stillSameAccount: () => void, force = false) {
  if (!force && csrfToken && csrfOwner === csrfKey()) return
  const key = csrfKey()
  csrfLookup ??= (async () => {
    try {
      const csrf = await clientFetchWithRetry(apiUrl('/api/auth/csrf'), { credentials: 'include' })
      if (csrf.ok) { csrfToken = ((await csrf.json()) as { token: string }).token; csrfOwner = key }
    } finally { csrfLookup = undefined }
  })()
  await csrfLookup
  stillSameAccount()
  // Joined a lookup that another account's request started: fetch one for this account.
  if (csrfOwner !== csrfKey() && !force) await ensureCsrf(stillSameAccount, true)
}

function now(offset = 0) {
  return new Date(Date.now() - offset * 86_400_000).toISOString()
}

function garment(id: string, category: string, primaryColor: string, color: string, extra: Partial<Garment> = {}): Garment {
  const ageInDays = Number(id)
  const item: Garment = {
    id, revision: 0, sourceAssetId: `source-${id}`, displayAssetId: `asset-${id}`, images: [], status: 'ACTIVE', updatedAt: now(Number.isFinite(ageInDays) ? ageInDays : 0), displayUrl: '', sourceUrl: '', category: [category], primaryColor: [primaryColor],
    automatic: {}, overrides: {},
    secondaryColors: [], patterns: ['纯色'], neckline: ['圆领'], sleeveLength: ['长袖'], garmentLength: ['常规'], closure: ['套头'],
    texture: ['针织'], styles: ['休闲'], seasons: ['春季', '秋季'], brand: [], size: [], materialComposition: [], careInstructions: [], visibleText: [],
    sourceOrigin: 'USER_UPLOAD', imageColor: color, ...extra,
  }
  for (const key of Object.keys(fieldLabels) as (keyof typeof fieldLabels)[]) item.automatic[key] = [...(item[key] || [])]
  return item
}

const initialGarments = [
  garment('1', '针织衫', '奶油白', '#e6e0d5', { patterns: ['绞花'], seasons: ['秋季', '冬季'], styles: ['简约', '通勤'] }),
  garment('2', '衬衫', '浅蓝', '#a8c2d1', { patterns: ['细条纹'], neckline: ['翻领'], closure: ['纽扣'], texture: ['棉质'] }),
  garment('3', '外套', '橄榄绿', '#737e60', { category: ['夹克'], sleeveLength: ['长袖'], seasons: ['春季', '秋季'] }),
  garment('4', '连衣裙', '陶土红', '#b76e55', { category: ['连衣裙'], garmentLength: ['中长'], seasons: ['春季', '夏季'], patterns: ['碎花'] }),
  garment('5', '长裤', '海军蓝', '#3e5368', { category: ['牛仔裤'], garmentLength: ['长款'], seasons: ['春季', '秋季'] }),
  garment('6', 'T恤', '鼠尾草绿', '#9cae98', { category: ['T恤'], sleeveLength: ['短袖'], seasons: ['春季', '夏季'], texture: ['棉质'] }),
  garment('7', '开衫', '燕麦色', '#c8baa3', { category: ['针织开衫'], neckline: ['V领'], closure: ['纽扣'], seasons: ['秋季', '冬季'] }),
  garment('8', '半身裙', '炭灰', '#666761', { category: ['半身裙'], garmentLength: ['中长'], seasons: ['春季', '秋季'] }),
  garment('9', '卫衣', '雾紫', '#a19aaa', { category: ['卫衣'], sleeveLength: ['长袖'], seasons: ['秋季', '冬季'] }),
  garment('10', '衬衫', '白色', '#e3e2dc', { status: 'DRAFT', taskStatus: 'NEEDS_REVIEW', reviewMessage: '图片已整理完成，请确认衣物细节后收进衣柜。', taskId: 'task-10' }),
  garment('11', '风衣', '卡其色', '#b3a081', { status: 'DRAFT', taskStatus: 'RUNNING', reviewMessage: '图片整理进行中，请稍候。', taskId: 'task-11' }),
  garment('12', '背心', '深棕', '#746052', { status: 'TRASHED' }),
]

const initialTasks: ClosetTask[] = [
  { id: 'task-10', garmentId: '10', title: '白色衬衫', status: 'NEEDS_REVIEW', mode: '识别并整理', createdAt: now(0), steps: [{ name: '识别衣物', status: 'completed' }, { name: '整理图片', status: 'completed' }, { name: '透明背景', status: 'completed' }, { name: '做透明图', status: 'completed' }], note: '已完成，正在等待你核对。' },
  { id: 'task-11', garmentId: '11', title: '卡其色风衣', status: 'RUNNING', mode: '识别并整理', createdAt: now(1), steps: [{ name: '识别衣物', status: 'completed' }, { name: '整理图片', status: 'running' }, { name: '透明背景', status: 'waiting' }, { name: '做透明图', status: 'waiting' }] },
  { id: 'task-09', garmentId: '9', title: '雾紫卫衣', status: 'SUCCEEDED', mode: '识别并整理', createdAt: now(2), steps: [{ name: '识别衣物', status: 'completed' }, { name: '整理图片', status: 'completed' }, { name: '透明背景', status: 'completed' }, { name: '做透明图', status: 'completed' }] },
  { id: 'task-08', garmentId: '8', title: '炭灰半身裙', status: 'FAILED', mode: '识别并整理', createdAt: now(4), steps: [{ name: '识别衣物', status: 'completed' }, { name: '整理图片', status: 'failed' }, { name: '透明背景', status: 'waiting' }, { name: '做透明图', status: 'waiting' }], note: '图片服务暂时不可用，可以之后主动重试。' },
]

type MockState = { garments: Garment[]; tasks: ClosetTask[]; quotaUsed: number }
function readMock(): MockState {
  try {
    const saved = localStorage.getItem(`${MOCK_KEY}:${localStorage.getItem('yixu.mock-user') || 'anonymous'}`)
    if (saved) {
      const state = JSON.parse(saved) as MockState
      return state
    }
  } catch { /* Reset invalid prototype data below. */ }
  const state: MockState = { garments: initialGarments, tasks: initialTasks, quotaUsed: 4 }
  localStorage.setItem(`${MOCK_KEY}:${localStorage.getItem('yixu.mock-user') || 'anonymous'}`, JSON.stringify(state))
  return state
}
function writeMock(state: MockState) { localStorage.setItem(`${MOCK_KEY}:${localStorage.getItem('yixu.mock-user') || 'anonymous'}`, JSON.stringify(state)) }
function readMockOutfits(): Outfit[] {
  const key = `${MOCK_KEY}:outfits:${localStorage.getItem('yixu.mock-user') || 'anonymous'}`
  try { return JSON.parse(localStorage.getItem(key) || '[]') as Outfit[] }
  catch { return [] }
}
function writeMockOutfits(outfits: Outfit[]) {
  localStorage.setItem(`${MOCK_KEY}:outfits:${localStorage.getItem('yixu.mock-user') || 'anonymous'}`, JSON.stringify(outfits))
}
const delay = (ms = 160) => new Promise((resolve) => setTimeout(resolve, ms))

type MockAccounts = { users: AdminUser[]; invites: InviteCreated[]; events: Record<string, AccountEvent[]>; quotas: Record<string, AccountQuota> }
const mockAccountsKey = 'yixu.mock-accounts.v1'
const mockAvatar = () => AVATARS[Math.floor(Math.random() * AVATARS.length)].key
function readMockAccounts(): MockAccounts {
  const stored = localStorage.getItem(mockAccountsKey)
  if (stored) { try { return JSON.parse(stored) as MockAccounts } catch { /* 重置无效的演示数据。 */ } }
  const state: MockAccounts = { users: [{ username: 'admin', displayName: '演示管理员', role: 'ADMIN', enabled: true, mustChangePassword: false, registeredVia: 'ADMIN', avatar: 'twin', createdAtMs: Date.now() - 86400000, lastLoginAtMs: Date.now(), deactivatedAtMs: null, garmentCount: 12 }], invites: [], events: {}, quotas: {} }
  const username = localStorage.getItem('yixu.mock-user')
  if (username && username !== 'admin') state.users.push({ username, displayName: null, role: 'USER', enabled: true, mustChangePassword: localStorage.getItem('yixu.mock-first-login') === '1', registeredVia: 'ADMIN', createdAtMs: Date.now(), lastLoginAtMs: Date.now(), deactivatedAtMs: null, garmentCount: 0 })
  writeMockAccounts(state); return state
}
function writeMockAccounts(state: MockAccounts) { localStorage.setItem(mockAccountsKey, JSON.stringify(state)) }
function mockAccount(state = readMockAccounts(), username = localStorage.getItem('yixu.mock-user') || 'admin'): AdminUser {
  const user = state.users.find(u => u.username === username)
  if (!user) throw new Error('找不到这个账号。')
  return user
}
function mockEvent(state: MockAccounts, username: string, action: string, actor = localStorage.getItem('yixu.mock-user') || username) {
  state.events[username] = [{ occurredAtMs: Date.now(), actor, action, detail: null }, ...(state.events[username] || [])].slice(0, 50)
}
function inviteStatus(invite: RegistrationInvite): RegistrationInvite['status'] {
  return invite.revokedAtMs ? 'REVOKED' : invite.expiresAtMs <= Date.now() ? 'EXPIRED' : invite.usedCount >= invite.maxUses ? 'USED_UP' : 'ACTIVE'
}
function mockDefaultQuota(): AccountQuota { return { image: { limit: 20, used: 4, overridden: false }, agent: { limit: 100, used: 2, overridden: false }, resetAtMs: new Date().setHours(24, 0, 0, 0) } }

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  // 游客（没登录、游客体验开启）：请求交给浏览器里的游客数据源，不发网络请求（设计“第二版”）。登录用户不经过这里。
  if (guestActive() && guestIntercepts(path, init.method || 'GET')) return guestRequest<T>(path, { method: init.method, body: init.body })
  const headers = new Headers(init.headers)
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  const method = (init.method || 'GET').toUpperCase()
  // Shared Cookie: a page of another account (or one made stale by a switch in another tab) must not read or write as the new account.
  const stillSameAccount = captureAccount()
  const write = !['GET', 'HEAD', 'OPTIONS'].includes(method)
  if (!usingMocks && write) {
    await ensureCsrf(stillSameAccount)
    if (csrfToken) headers.set('X-XSRF-TOKEN', csrfToken)
  }
  if (!usingMocks && write) for (const [name, value] of Object.entries(accountHeaders(path))) headers.set(name, value)
  // Reads retry after a dropped connection (iPhone backgrounding, network switch); a final failure is a NetworkError.
  let response = await clientFetchWithRetry(apiUrl(path), { ...init, headers, credentials: 'include' })
  // A response that outlived an account switch belongs to the previous account: never hand it to the new one.
  stillSameAccount()
  // A cached token the server no longer accepts (session renewed in another tab): refused before any handler ran,
  // so asking for a fresh token and sending the same write once more cannot apply it twice.
  if (!usingMocks && write && response.status === 403 && !(init.body instanceof ReadableStream)) {
    const code = await response.clone().json().then((d: { code?: string }) => d.code, () => undefined)
    if (code === 'CSRF_INVALID') {
      await ensureCsrf(stillSameAccount, true)
      if (csrfToken) headers.set('X-XSRF-TOKEN', csrfToken)
      response = await clientFetchWithRetry(apiUrl(path), { ...init, headers, credentials: 'include' })
      stillSameAccount()
    }
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({})) as { code?: string; message?: string; detail?: string; purgeAtMs?: number }
    // The start-up /api/auth/me only notes why (the login page shows it); other protected requests also leave the page.
    if (response.status === 401 && path === '/api/auth/me') noteSessionLost(data.code)
    else if (response.status === 401 && !['/api/auth/login', '/api/auth/reactivate', '/api/auth/portable-login'].includes(path)) signalSessionExpired(data.code)
    if (response.status === 403 && data.code === 'PASSWORD_CHANGE_REQUIRED') window.dispatchEvent(new Event('closet-password-change-required'))
    if (response.status === 409 && data.code === 'ACCOUNT_MISMATCH') window.dispatchEvent(new Event('closet-account-mismatch'))
    throw new ApiError(data.message || data.detail || `请求失败 (${response.status})`, response.status, data.code, response.headers.get('Retry-After'), data.purgeAtMs)
  }
  // A change to a garment makes the shared closet load (services/activeCloset) stale (smart-closet-server#198).
  if (write && typeof window !== 'undefined' && /^\/api\/(closet|garments|workflows)\//.test(path)) {
    invalidateRecommendations()
    window.dispatchEvent(new Event(CLOSET_CHANGED))
  } else if (write && /^\/api\/(?:style-profile(?:\/|$)|wear-logs(?:\/|$)|outfits(?:\/[^/?]+)?(?:\?|$)|presets\/import$|recommendations\/logs\/[^/]+\/feedback$)/.test(path)) {
    invalidateRecommendations()
  }
  return response.status === 204 ? undefined as T : await response.json() as T
}
/** Fired after a successful write to garments, their processing or the closet. */
export const CLOSET_CHANGED = 'closet-garments-changed'

type GarmentView = {
  name?: string | null; favorite?: boolean;
  id: string; revision: number; sourceAssetId: string; sourceUrl: string; sourceOrigin: Garment['sourceOrigin'];
  displayAssetId: string; displayUrl: string; images: Garment['images']; automatic: { assessment?: string; target?: GarmentTarget | null; issues?: { message: string }[]; attributes?: Record<string, { values: string[]; status?: string; evidence?: string }> } | null; overrides: Record<string, string[]>; effective: Record<string, string[]>;
  latestRecognitionJobId: string | null; latestImageJobId: string | null; runs: { id: string; status: string; createdAtMs: number }[];
  imageProcessing?: ImageProcessing | null; status: Garment['status']; createdAtMs: number; updatedAtMs: number;
}
type WorkflowResponse = {
  id: string; parentJobId?: string; status: string; createdAt: string; updatedAt: string; inputUrl?: string; outputUrl?: string;
  error?: { message: string } | null;
  request: { garmentId?: string; steps?: { type: string }[] };
  steps: { type: string; status: string; startedAt?: string; finishedAt?: string; inputUrl?: string; outputUrl?: string; error?: { message: string }; transparency?: TaskStep['transparency']; recognition?: TaskStep['recognition'] }[];
  assets: Garment['images']; attempts?: ClosetTask['attempts'];
}
export const stepLabels: Record<string, string> = { RECOGNIZE: 'AI 识别衣物', GENERATE: 'AI 整理图片', SEGMENT: '本地抠图', ENSURE_TRANSPARENCY: '检查透明背景', STICKER: '做透明图' }

const colors: Record<string, string> = { '白色': '#e3e2dc', '奶油白': '#e6e0d5', '黑色': '#383a38', '浅蓝': '#a8c2d1', '海军蓝': '#3e5368', '橄榄绿': '#737e60', '陶土红': '#b76e55', '鼠尾草绿': '#9cae98', '卡其色': '#b3a081', '燕麦色': '#c8baa3', '炭灰': '#666761' }
function fromView(view: GarmentView): Garment {
  const status = view.status || 'ACTIVE'
  const latestId = [...(view.runs || [])].sort((a, b) => b.createdAtMs - a.createdAtMs)[0]?.id || view.latestRecognitionJobId || view.latestImageJobId
  let latestStatus = view.runs.find((run) => run.id === latestId)?.status || ''
  if (view.imageProcessing && ['QUEUED', 'RUNNING', 'CANCEL_REQUESTED'].includes(view.imageProcessing.status)) latestStatus = view.imageProcessing.status
  const taskStatus = latestStatus === 'QUEUED' ? 'QUEUED' : latestStatus === 'RUNNING' ? 'RUNNING' : latestStatus === 'CANCEL_REQUESTED' ? 'CANCEL_REQUESTED'
    : latestStatus === 'NEEDS_REVIEW' ? 'NEEDS_REVIEW' : latestStatus === 'FAILED' ? 'FAILED' : latestStatus === 'CANCELLED' ? 'CANCELLED'
      : latestStatus === 'SUCCEEDED' ? 'SUCCEEDED' : latestStatus === 'UNKNOWN' ? 'UNKNOWN' : undefined
  return {
    id: view.id, name: view.name, favorite: view.favorite, revision: view.revision, sourceAssetId: view.sourceAssetId, displayAssetId: view.displayAssetId, images: view.images || [], assessment: view.automatic?.assessment, target: view.automatic?.target, issues: view.automatic?.issues || [], status, updatedAt: new Date(view.updatedAtMs).toISOString(), displayUrl: view.displayUrl, sourceUrl: view.sourceUrl,
    metadataEvidence: view.automatic?.attributes || {}, automatic: Object.fromEntries(Object.entries(view.automatic?.attributes || {}).map(([key, attribute]) => [key, attribute.values])), overrides: view.overrides || {},
    category: view.effective.category || [], primaryColor: view.effective.primaryColor || [], secondaryColors: view.effective.secondaryColors || [],
    patterns: view.effective.patterns || [], neckline: view.effective.neckline || [], sleeveLength: view.effective.sleeveLength || [],
    garmentLength: view.effective.garmentLength || [], closure: view.effective.closure || [], texture: view.effective.texture || [], fit: view.effective.fit || [], thickness: view.effective.thickness || [], warmthLevel: view.effective.warmthLevel || [], materialFamily: view.effective.materialFamily || [], exposure: view.effective.exposure || [], visualWeight: view.effective.visualWeight || [], wearingModes: view.effective.wearingModes || [], genderFit: view.effective.genderFit || [], subtype: view.effective.subtype || [],
    styles: view.effective.styles || [], seasons: view.effective.seasons || [], brand: view.effective.brand || [], size: view.effective.size || [],
    materialComposition: view.effective.materialComposition || [], careInstructions: view.effective.careInstructions || [], visibleText: view.effective.visibleText || [],
    sourceOrigin: view.sourceOrigin, imageColor: colors[view.effective.primaryColor?.[0] || ''] || '#d6d5cc',
    taskStatus, taskId: latestId || undefined, imageProcessing: view.imageProcessing,
  }
}
function fromJob(job: WorkflowResponse): ClosetTask {
  const status: ClosetTask['status'] = ['QUEUED', 'RUNNING', 'CANCEL_REQUESTED', 'SUCCEEDED', 'NEEDS_REVIEW', 'FAILED', 'CANCELLED', 'UNKNOWN'].includes(job.status)
    ? job.status as ClosetTask['status'] : 'UNKNOWN'
  const mode = job.steps.some((step) => step.type === 'GENERATE') ? job.steps.some((step) => step.type === 'RECOGNIZE') ? '识别并整理' : '图片整理' : job.steps.some((step) => step.type === 'RECOGNIZE') ? '仅识别' : '本地透明图'
  return { id: job.id, parentJobId: job.parentJobId, garmentId: job.request.garmentId || '', title: '衣物图片处理', status, mode, createdAt: job.createdAt, updatedAt: job.updatedAt,
    inputUrl: job.inputUrl, outputUrl: job.outputUrl, assets: job.assets || [], attempts: job.attempts || [],
    steps: job.steps.map((step) => ({ name: stepLabels[step.type] || step.type, type: step.type,
      startedAt: step.startedAt, finishedAt: step.finishedAt, inputUrl: step.inputUrl, outputUrl: step.outputUrl, error: step.error?.message, transparency: step.transparency, recognition: step.recognition,
      status: step.status === 'SUCCEEDED' ? 'completed' : step.status === 'RUNNING' ? 'running' : ['FAILED', 'UNKNOWN', 'INTERRUPTED'].includes(step.status) ? 'failed' : step.status === 'NEEDS_REVIEW' ? 'review' : step.status === 'SKIPPED' ? 'skipped' : 'waiting' })),
    note: job.error?.message,
  }
}

export type PortableLoginLink = { id: string; createdAt: number; expiresAt: number; sessionExpiresAt: number | null; status: 'PENDING' | 'USED' | 'EXPIRED' | 'REVOKED' }
export type PortableLoginGrant = { id: string; token: string; expiresAt: number }
let tasksInFlight: Promise<ClosetTask[]> | null = null

export const closetApi = {
  async metadataOptions(): Promise<Record<string, string[]>> {
    if (!usingMocks) return request<Record<string, string[]>>('/api/closet/metadata-options')
    return Object.fromEntries(Object.keys(fieldLabels).map(key => [key, [...new Set(readMock().garments.filter(item => item.status === 'ACTIVE').flatMap(item => item[key as keyof typeof fieldLabels] || []))]]))
  },
  async metadataFields(): Promise<MetadataField[]> {
    if (usingMocks) return Object.entries(fieldLabels).map(([key, label]) => ({ key, label, options: [], multiple: ['secondaryColors', 'patterns', 'closure', 'texture', 'styles', 'seasons', 'wearingModes', 'visibleText'].includes(key), suggestion: ['styles', 'seasons', 'fit', 'thickness', 'wearingModes'].includes(key) }))
    return (await request<{ fields: MetadataField[] }>('/api/recognition/schema')).fields
  },
  async processingChoices(): Promise<{ generation: ProcessingChoice[]; recognition: ProcessingChoice[] }> {
    if (usingMocks) return {
      generation: [{ value: JSON.stringify({ provider: 'demo', model: '衣物整理默认模型' }), label: '衣物整理默认模型' }],
      recognition: [{ value: JSON.stringify({ provider: 'demo', model: '衣物识别默认模型' }), label: '衣物识别默认模型' }],
    }
    type Provider = { id: string; defaultModel: string | null; configured: boolean; preferred?: boolean }
    const [generators, recognizers] = await Promise.all([
      request<Provider[]>('/api/generation/providers'), request<Provider[]>('/api/recognition/providers'),
    ])
    const choices = (providers: Provider[]) => providers.filter((provider) => provider.configured && provider.defaultModel)
      .map((provider) => ({ value: JSON.stringify({ provider: provider.id, model: provider.defaultModel }), label: `${provider.id} · ${provider.defaultModel}` }))
    const generation = choices(generators)
    const recognition = choices(recognizers).sort((a, b) => Number(JSON.parse(b.value).provider === recognizers.find((provider) => provider.preferred)?.id) - Number(JSON.parse(a.value).provider === recognizers.find((provider) => provider.preferred)?.id))
    return { generation, recognition }
  },
  async search(q: string, page: number, imageStyle?: string, ownership: SearchOwnership = 'OWNED', tag?: string): Promise<SearchResult> {
    if (usingMocks) {
      const list = await closetApi.list({ status: ownership === 'ALL' ? 'ACTIVE,WANTED' : ownership === 'WANTED' ? 'WANTED' : 'ACTIVE', q, category: '', color: '', season: '', page, size: 20 })
      return { items: list.items, reasons: {}, total: list.total, page, hasMore: page * 20 < list.total, mode: 'KEYWORD', parsed: null, emptyHint: '', notice: '', imageStyle: null }
    }
    const params = new URLSearchParams({ q, page: String(page), ownership }); if (imageStyle) params.set('imageStyle', imageStyle); if (tag) params.set('tag', tag)
    return searchResult(await request<SearchResponse>(`/api/garments/search?${params}`))
  },
  /** 超级搜索: a picture (and optional words) against the closet; same result shape as {@link search}. */
  async superSearch(image: File, q: string, page: number, ownership: SearchOwnership = 'OWNED', tag?: string): Promise<SearchResult> {
    if (usingMocks) return closetApi.search(q, page, undefined, ownership)
    const form = new FormData(); form.append('image', image); form.append('q', q); form.append('page', String(page)); form.append('ownership', ownership); if (tag) form.append('tag', tag)
    return searchResult(await request<SearchResponse>('/api/garments/search', { method: 'POST', body: form }))
  },
  async list(query: ListQuery): Promise<GarmentPage> {
    if (!usingMocks) {
      // view=card: attributes without status and evidence, which fromView drops anyway (smart-closet-server#198).
      const { tag, ...rest } = query
      const params = new URLSearchParams({ ...rest, q: query.q || '', category: query.category || '', color: query.color || '', season: query.season || '', size: String(query.size), page: String(query.page), sort: query.sort || 'updated', view: 'card' })
      if (tag) params.set('tag', tag)
      const page = await request<{ items: GarmentView[]; total: number; page: number; size: number }>(`/api/closet/garments?${params}`)
      return { ...page, items: page.items.map(fromView) }
    }
    await delay()
    const state = readMock()
    const search = query.q.trim().toLocaleLowerCase()
    const matching = state.garments.filter((item) => query.status.split(',').includes(item.status))
      .filter((item) => !search || [item.category, item.primaryColor, item.secondaryColors, item.patterns, item.brand, item.styles, item.seasons].flat().join(' ').toLocaleLowerCase().includes(search))
      .filter((item) => !query.category || item.category.includes(query.category))
      .filter((item) => !query.color || item.primaryColor.includes(query.color))
      .filter((item) => !query.season || item.seasons.includes(query.season))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    const start = (query.page - 1) * query.size
    return { items: matching.slice(start, start + query.size), total: matching.length, page: query.page, size: query.size }
  },
  async detail(id: string): Promise<Garment> {
    if (!usingMocks) return fromView(await request<GarmentView>(`/api/garments/${id}`))
    await delay()
    const found = readMock().garments.find((item) => item.id === id)
    if (!found) throw new Error('找不到这件衣物。')
    return structuredClone(found)
  },
  async personStickers(): Promise<PersonCatalog> {
    if (!usingMocks) return request<PersonCatalog>('/api/person-stickers')
    return { ...personCatalog, sets: personCatalog.sets.map(set => ({ ...set, parts: set.parts.map(part => ({ ...part, url: part.url.replace('/api/person-stickers/', '/person-stickers/') })) })) }
  },
  async outfits(): Promise<Outfit[]> {
    if (!usingMocks) return request<Outfit[]>('/api/outfits')
    await delay()
    return structuredClone(readMockOutfits().sort((a, b) => b.updatedAtMs - a.updatedAtMs))
  },
  async outfit(id: string): Promise<Outfit> {
    if (!usingMocks) return request<Outfit>(`/api/outfits/${id}`)
    const found = readMockOutfits().find((outfit) => outfit.id === id)
    if (!found) throw new Error('找不到这套搭配。')
    return structuredClone(found)
  },
  /** inspirationId：从哪张穿搭收藏存成（设计 4.7），只在新建时传；不传时请求与以前相同。 */
  async saveOutfit(id: string | null, revision: number | null, name: string, scene: OutfitScene, recommendationLogId?: string | null, inspirationId?: string | null): Promise<Outfit> {
    const payload = { name, revision, scene: sceneWrite(normalizeScene(scene)), ...(recommendationLogId ? { recommendationLogId } : {}), ...(inspirationId && !id ? { inspirationId } : {}) }
    if (!usingMocks) return id
      ? request<Outfit>(`/api/outfits/${id}`, { method: 'PUT', body: JSON.stringify(payload) })
      : request<Outfit>('/api/outfits', { method: 'POST', body: JSON.stringify(payload) })
    await delay()
    const mockScene: OutfitScene = normalizeScene(scene)
    const outfits = readMockOutfits()
    const now = Date.now()
    if (!id) {
      const created: Outfit = { id: createUuid(), name, revision: 0, createdAtMs: now, updatedAtMs: now, scene: mockScene }
      outfits.unshift(created); writeMockOutfits(outfits); return structuredClone(created)
    }
    const index = outfits.findIndex((outfit) => outfit.id === id)
    if (index < 0) throw new Error('这套搭配已被删除，请返回列表查看。')
    const current = outfits[index]
    if (current.revision !== revision) throw new Error('这套搭配已在另一处更新；你的修改尚未提交。请重新加载或另存副本。')
    outfits[index] = { ...current, name, revision: current.revision + 1, updatedAtMs: now, scene: mockScene }
    writeMockOutfits(outfits)
    return structuredClone(outfits[index])
  },
  async deleteOutfit(id: string, revision: number): Promise<void> {
    if (!usingMocks) return request<void>(`/api/outfits/${id}?revision=${revision}`, { method: 'DELETE' })
    await delay()
    const outfits = readMockOutfits()
    if (!outfits.some((outfit) => outfit.id === id && outfit.revision === revision)) throw new Error('这套搭配已更新，请刷新列表后重试。')
    writeMockOutfits(outfits.filter((outfit) => outfit.id !== id))
  },
  async tasks(): Promise<ClosetTask[]> {
    if (!usingMocks) {
      // Issue #198: the counts badge, the task centre and the inbox ask at the same moment; they share one request in flight.
      let shared = tasksInFlight
      if (!shared) {
        const pending: Promise<ClosetTask[]> = request<ClosetTask[]>('/api/closet/tasks?page=1&size=50')
          .then(tasks => tasks.map(task => ({ ...task, steps: task.steps.map(step => ({ ...step, name: stepLabels[step.name] || step.name })) })))
          .finally(() => { if (tasksInFlight === pending) tasksInFlight = null })
        shared = tasksInFlight = pending
      }
      // Each caller gets its own copy, so one sorting or editing its list never changes another's.
      return structuredClone(await shared)
    }
    await delay()
    return structuredClone(readMock().tasks.sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
  },
  async create(file: File, mode: Exclude<ClosetTask['mode'], '图片整理'>, options: { restage: boolean; precut: boolean; postcut: boolean; rotationDegrees: number; transparencyPolicy?: 'AUTO' | 'FORCE'; generationProvider?: string; generationModel?: string; recognitionProvider?: string; recognitionModel?: string }): Promise<ClosetTask> {
    if (!usingMocks) {
      const form = new FormData()
      form.append('file', file)
      form.append('workflow', new Blob([JSON.stringify({ mode, ...options })], { type: 'application/json' }))
      return fromJob(await request<WorkflowResponse>('/api/closet/garments', { method: 'POST', body: form, headers: { 'Idempotency-Key': createUuid() } }))
    }
    throw new Error('当前是界面演示模式，未连接 AI。请关闭 VITE_USE_MOCKS 并登录真实账号后提交。')
  },
  /** 预设衣物“换成我的照片”：同一件衣物换上自己的照片，资料保留（只允许预设副本）。 */
  async replacePresetPhoto(garmentId: string, file: File, mode: Exclude<ClosetTask['mode'], '图片整理'> = '本地透明图'): Promise<ClosetTask> {
    if (usingMocks) throw new Error('演示模式不执行图片处理。')
    const form = new FormData()
    form.append('file', file)
    form.append('workflow', new Blob([JSON.stringify({ mode, restage: false, precut: false, postcut: false, rotationDegrees: 0, transparencyPolicy: 'AUTO' })], { type: 'application/json' }))
    return fromJob(await request<WorkflowResponse>(`/api/closet/garments/${garmentId}/photo`, { method: 'POST', body: form, headers: { 'Idempotency-Key': createUuid() } }))
  },
  async task(id: string): Promise<ClosetTask> {
    if (!usingMocks) return fromJob(await request<WorkflowResponse>(`/api/workflows/${id}`))
    const task = readMock().tasks.find(item => item.id === id)
    if (!task) throw new Error('演示任务不存在。')
    return structuredClone(task)
  },

  async continueSticker(taskId: string, assetId: string, policy: 'FORCE' | 'REVIEWED', key: string): Promise<ClosetTask> {
    if (usingMocks) throw new Error('演示模式不执行图片处理。')
    if (policy === 'REVIEWED') await request(`/api/workflows/${taskId}/assets/${assetId}/review`, { method: 'POST', body: JSON.stringify({ decision: 'APPROVED', note: '人工核对透明背景与完整衣物后继续做透明图' }) })
    return fromJob(await request<WorkflowResponse>(`/api/workflows/${taskId}/continue`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ assetId, policy, method: 'U2NET' }) }))
  },

  /** wanted: true 存为种草，false 为已拥有，省略时已是种草的保持种草（smart-closet-server#197）。 */
  async confirm(id: string, patch: Partial<Garment> & { fields?: Record<string, string[]>; resetFields?: string[]; revision?: number; assetId?: string; allowIncompleteSticker?: boolean; wanted?: boolean }) {
    if (!usingMocks) {
      const view = await request<GarmentView>(`/api/garments/${id}`)
      return fromView(await request<GarmentView>(`/api/closet/garments/${id}/confirm`, { method: 'POST', body: JSON.stringify({ revision: patch.revision ?? view.revision, assetId: patch.assetId ?? view.displayAssetId, fields: patch.fields || {}, resetFields: patch.resetFields || [], allowIncompleteSticker: patch.allowIncompleteSticker || false, ...(patch.wanted === undefined ? {} : { wanted: patch.wanted }) }) }))
    }
    await delay()
    const state = readMock()
    const item = state.garments.find((candidate) => candidate.id === id)
    if (!item) throw new Error('找不到这件衣物。')
    if (patch.fields) Object.assign(item, patch.fields)
    for (const key of Object.keys(patch.fields || {})) item.overrides[key] = [...(patch.fields?.[key] || [])]
    for (const key of patch.resetFields || []) { delete item.overrides[key]; (item as unknown as Record<string, string[]>)[key] = item.automatic[key] || [] }
    if (patch.assetId) {
      const selected = item.images.find((image) => image.id === patch.assetId)
      item.displayAssetId = patch.assetId
      if (selected) item.displayUrl = selected.url
    }
    Object.assign(item, { status: (patch.wanted ?? item.status === 'WANTED') ? 'WANTED' : 'ACTIVE', reviewMessage: undefined, updatedAt: now(), revision: item.revision + 1 })
    writeMock(state)
    return item
  },
  async update(id: string, patch: Partial<Garment> & { fields?: Record<string, string[]>; resetFields?: string[]; revision?: number }) {
    if (!usingMocks) {
      const view = await request<GarmentView>(`/api/garments/${id}`)
      return fromView(await request<GarmentView>(`/api/garments/${id}/metadata`, { method: 'PATCH', body: JSON.stringify({ revision: patch.revision ?? view.revision, fields: patch.fields || {}, resetFields: patch.resetFields || [] }) }))
    }
    await delay()
    const state = readMock()
    const index = state.garments.findIndex((item) => item.id === id)
    if (index < 0) throw new Error('找不到这件衣物。')
    const item = state.garments[index]
    Object.assign(item, patch.fields)
    for (const key of Object.keys(patch.fields || {})) item.overrides[key] = [...(patch.fields?.[key] || [])]
    for (const key of patch.resetFields || []) { delete item.overrides[key]; (item as unknown as Record<string, string[]>)[key] = item.automatic[key] || [] }
    state.garments[index] = { ...item, updatedAt: now(), revision: item.revision + 1 }
    writeMock(state)
    return state.garments[index]
  },
  async chooseDisplay(id: string, assetId: string, revision: number) {
    if (!usingMocks) return fromView(await request<GarmentView>(`/api/garments/${id}/display-image`, { method: 'POST', body: JSON.stringify({ revision, assetId }) }))
    const state = readMock()
    const item = state.garments.find((candidate) => candidate.id === id)
    if (!item) throw new Error('找不到这件衣物。')
    item.displayAssetId = assetId
    const selected = item.images.find((image) => image.id === assetId)
    if (selected) item.displayUrl = selected.url
    item.revision += 1; writeMock(state)
    return item
  },
  async trash(id: string, revision?: number) { return this.setStatus(id, 'TRASHED', revision) },
  /** 种草 ↔ 已拥有，保留原记录（smart-closet-server#197）。 */
  async setOwned(id: string, owned: boolean, revision: number) {
    if (!usingMocks) return fromView(await request<GarmentView>(`/api/closet/garments/${id}/ownership`, { method: 'POST', body: JSON.stringify({ revision, owned }) }))
    await delay()
    const state = readMock()
    const item = state.garments.find((candidate) => candidate.id === id)
    if (!item) throw new Error('找不到这件衣物。')
    if (!['ACTIVE', 'WANTED'].includes(item.status)) throw new Error('请先收进衣柜。')
    item.status = owned ? 'ACTIVE' : 'WANTED'; item.revision += 1; item.updatedAt = now(); writeMock(state)
    return item
  },
  async preferences(): Promise<ClosetPreferences> {
    if (usingMocks) {
      const label = localStorage.getItem('yixu.mock-wanted-label') || '种草'
      const saved = (() => { try { return JSON.parse(localStorage.getItem('yixu.mock-preferences') || '{}') as Partial<ClosetPreferences> } catch { return {} } })()
      const startPage = saved.startPage || 'today'
      return { wantedLabel: label, defaultWantedLabel: '种草', customized: label !== '种草', startPage, lastPage: startPage === 'last' ? saved.lastPage || null : null, wardrobeLayout: saved.wardrobeLayout || 'grid', wardrobeView: saved.wardrobeView ?? null }
    }
    return request<ClosetPreferences>('/api/closet/preferences')
  },
  async savePreferences(patch: ClosetPreferencesPatch): Promise<ClosetPreferences> {
    if (usingMocks) {
      if (patch.wantedLabel !== undefined) localStorage.setItem('yixu.mock-wanted-label', patch.wantedLabel || '种草')
      const { wantedLabel: _label, analyticsOptOut: _optOut, ...rest } = patch
      if (Object.keys(rest).length) { const current = await this.preferences(); localStorage.setItem('yixu.mock-preferences', JSON.stringify({ startPage: current.startPage, lastPage: current.lastPage, wardrobeLayout: current.wardrobeLayout, wardrobeView: current.wardrobeView, ...rest })) }
      return this.preferences()
    }
    return request<ClosetPreferences>('/api/closet/preferences', { method: 'PUT', body: JSON.stringify(patch) })
  },
  async restore(id: string, status: 'ACTIVE' | 'DRAFT' = 'ACTIVE', revision?: number) { return this.setStatus(id, status, revision) },
  /** 回收站：最近移入的在前，每件带自动彻底删除时刻。 */
  async trashPage(): Promise<TrashPage> {
    if (!usingMocks) {
      const page = await request<{ retentionDays: number; autoPurge: boolean; total: number; items: { garment: GarmentView; trashedAtMs: number | null; purgeAtMs: number }[] }>('/api/closet/trash')
      return { ...page, items: page.items.map((item) => ({ ...item, garment: fromView(item.garment) })) }
    }
    await delay()
    const day = 86_400_000
    const items = readMock().garments.filter((item) => item.status === 'TRASHED')
      .map((garment) => { const trashedAtMs = Date.parse(garment.updatedAt) || Date.now(); return { garment, trashedAtMs, purgeAtMs: trashedAtMs + 30 * day } })
      .sort((a, b) => (b.trashedAtMs || 0) - (a.trashedAtMs || 0))
    return { retentionDays: 30, autoPurge: true, total: items.length, items }
  },
  /** 彻底删除，不可恢复：指定几件，或 all 清空回收站。 */
  async purge(target: { ids: string[] } | { all: true }): Promise<PurgeOutcome> {
    if (!usingMocks) return request<PurgeOutcome>('/api/closet/trash/purge', { method: 'POST', body: JSON.stringify(target) })
    await delay()
    const state = readMock()
    const doomed = new Set(state.garments.filter((item) => item.status === 'TRASHED' && ('all' in target || target.ids.includes(item.id))).map((item) => item.id))
    state.garments = state.garments.filter((item) => !doomed.has(item.id))
    writeMock(state)
    return { purged: doomed.size, busy: 0 }
  },
  async setStatus(id: string, status: ClosetStatus, revision?: number) {
    if (!usingMocks) {
      const view = await request<GarmentView>(`/api/garments/${id}`)
      const result = await request<GarmentView>(`/api/closet/garments/${id}/${status === 'TRASHED' ? 'trash' : 'restore'}`, { method: 'POST', body: JSON.stringify({ revision: revision ?? view.revision }) })
      return fromView(result)
    }
    await delay()
    const state = readMock()
    const item = state.garments.find((candidate) => candidate.id === id)
    if (!item) throw new Error('找不到这件衣物。')
    if (status === 'TRASHED') { item.restoreStatus = item.status === 'TRASHED' ? 'ACTIVE' : item.status }
    else if (item.status === 'TRASHED') status = item.restoreStatus || 'ACTIVE'
    item.status = status
    item.revision += 1
    item.updatedAt = now()
    writeMock(state)
    return item
  },
  async cancel(taskId: string) {
    if (!usingMocks) return request(`/api/workflows/${taskId}/cancel`, { method: 'POST' })
    const state = readMock()
    const task = state.tasks.find((candidate) => candidate.id === taskId)
    if (task) task.status = 'CANCELLED'
    const item = state.garments.find((candidate) => candidate.taskId === taskId)
    if (item) item.taskStatus = 'CANCELLED'
    writeMock(state)
    return task
  },
  async cancelAndWait(taskId: string) {
    await this.cancel(taskId)
    if (usingMocks) return
    const deadline = Date.now() + 10 * 60_000
    let wait = 600
    while (Date.now() < deadline) {
      await delay(wait)
      const task = await request<WorkflowResponse>(`/api/workflows/${taskId}`)
      if (!['QUEUED', 'RUNNING', 'CANCEL_REQUESTED'].includes(task.status)) return
      wait = Math.min(wait * 1.6, 5000)
    }
    throw new Error('任务仍在收尾，请稍后再移入回收站。')
  },
  async recognize(id: string, targetDescription = '') { return this.startExistingRun(id, '仅识别', targetDescription) },
  async reprocess(id: string) { return this.startExistingRun(id, '识别并整理') },
  async batchRecognize(garmentIds: string[]): Promise<BatchRecognize> {
    if (usingMocks) throw new Error('演示模式不会调用 AI，请使用真实账号提交。')
    return request<BatchRecognize>('/api/garments/batch-recognize', { method: 'POST', headers: { 'Idempotency-Key': createUuid() }, body: JSON.stringify({ garmentIds }) })
  },
  batchRecognizeStatus: (id: string) => request<BatchRecognize>(`/api/garments/batch-recognize/${encodeURIComponent(id)}`),
  batchRecognizeRecent: () => request<BatchRecognize[]>('/api/garments/batch-recognize'),
  async startExistingRun(id: string, mode: ClosetTask['mode'], targetDescription = '') {
    if (!usingMocks) {
      const task = mode === '仅识别'
        ? await request<WorkflowResponse>(`/api/garments/${id}/recognize`, { method: 'POST', headers: { 'Idempotency-Key': createUuid() }, body: JSON.stringify({ targetDescription }) })
        : await request<WorkflowResponse>(`/api/closet/garments/${id}/reprocess`, { method: 'POST', headers: { 'Idempotency-Key': createUuid() }, body: JSON.stringify({ restage: true, precut: false, postcut: true }) })
      return fromJob(task)
    }
    throw new Error('演示模式不会调用 AI，请使用真实账号提交。')
  },

  async quota() {
    if (!usingMocks) return request<{ limit: number; used: number; resetAt: string }>('/api/me/quota')
    const state = readMock()
    return { limit: 20, used: state.quotaUsed, resetAt: new Date(new Date().setHours(24, 0, 0, 0)).toISOString() }
  },
  async registration(): Promise<Registration> {
    if (!usingMocks) return request('/api/auth/registration')
    return { mode: 'INVITE' }
  },
  async register(payload: RegisterRequest): Promise<SessionUser> {
    if (!usingMocks) { const user = await request<SessionUser>('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }); forgetCsrfToken(); return user }
    await delay()
    const state = readMockAccounts()
    if (state.users.some(u => u.username === payload.username)) throw new Error('用户名已被使用，请换一个。')
    const invite = state.invites.find(i => i.code === payload.inviteCode && inviteStatus(i) === 'ACTIVE')
    if (!invite) throw new Error('请输入有效的邀请码。')
    invite.usedCount++
    const user: AdminUser = { username: payload.username, displayName: payload.displayName?.trim() || null, role: 'USER', createdAtMs: Date.now(), lastLoginAtMs: Date.now(), avatar: mockAvatar(), registeredVia: 'INVITE', enabled: true, mustChangePassword: false, deactivatedAtMs: null, garmentCount: 0 }
    state.users.push(user); mockEvent(state, user.username, 'REGISTERED', user.username); writeMockAccounts(state)
    localStorage.setItem('yixu.mock-user', user.username); localStorage.setItem('yixu.mock-first-login', '0')
    return { username: user.username, displayName: user.displayName, avatar: user.avatar, role: user.role, mustChangePassword: false }
  },
  async profile(): Promise<AccountProfile> {
    if (!usingMocks) return request('/api/auth/profile')
    await delay(); return mockAccount()
  },
  async updateProfile(payload: ProfileUpdate): Promise<AccountProfile> {
    if (!usingMocks) return request('/api/auth/profile', { method: 'PATCH', body: JSON.stringify(payload) })
    await delay(); const state = readMockAccounts(); const user = mockAccount(state)
    if (payload.displayName !== undefined) user.displayName = payload.displayName?.trim() || null
    if (payload.avatar) user.avatar = payload.avatar
    mockEvent(state, user.username, 'PROFILE_UPDATED'); writeMockAccounts(state); return user
  },
  async sessions(): Promise<AccountSession[]> {
    if (!usingMocks) return request('/api/auth/sessions')
    await delay(); return [{ sessionRef: 'mock-current', device: '演示浏览器 · 当前设备', createdAtMs: mockAccount().lastLoginAtMs || Date.now(), lastAccessAtMs: Date.now(), expiresAtMs: Date.now() + 86400000, portable: false, current: true }]
  },
  async signOutOtherSessions(): Promise<RevokedSessions> {
    if (!usingMocks) return request('/api/auth/sessions/others', { method: 'DELETE' })
    await delay(); const state = readMockAccounts(); mockEvent(state, mockAccount(state).username, 'SESSIONS_REVOKED'); writeMockAccounts(state); return { revokedSessions: 0 }
  },
  async signOutSession(sessionRef: string): Promise<void> {
    if (!usingMocks) return request(`/api/auth/sessions/${encodeURIComponent(sessionRef)}`, { method: 'DELETE' })
    await delay()
  },
  async closingPreview(): Promise<ClosingPreview> {
    if (!usingMocks) return request('/api/auth/closing-preview')
    await delay(); return { garments: 86, outfits: 24, points: 120, closingDays: 15, purgeAtMs: Date.now() + 15 * 86400000 }
  },
  /** 停用并退出全部设备；purgeAtMs 之前用原密码登录可以取消。 */
  async deactivate(currentPassword: string): Promise<{ purgeAtMs: number }> {
    if (!usingMocks) { const result = await request<{ purgeAtMs: number }>('/api/auth/deactivate', { method: 'POST', body: JSON.stringify({ currentPassword } satisfies AccountDeactivation) }); forgetCsrfToken(); return result }
    await delay(); if (!currentPassword) throw new Error('请输入当前密码。')
    const state = readMockAccounts(); const user = mockAccount(state)
    if (user.role === 'ADMIN' && state.users.filter(u => u.role === 'ADMIN' && u.enabled).length === 1) throw new Error('最后一个启用的管理员不能注销账号。')
    user.enabled = false; user.deactivatedAtMs = Date.now(); user.purgeAtMs = Date.now() + 15 * 86400000
    mockEvent(state, user.username, 'DEACTIVATED'); writeMockAccounts(state); localStorage.removeItem('yixu.mock-user'); return { purgeAtMs: user.purgeAtMs }
  },
  /** 取消注销并登录。 */
  async reactivate(username: string, password: string): Promise<SessionUser> {
    if (!usingMocks) { const result = await request<SessionUser>('/api/auth/reactivate', { method: 'POST', body: JSON.stringify({ username, password }) }); forgetCsrfToken(); return result }
    const state = readMockAccounts(); const user = mockAccount(state, username.trim())
    user.enabled = true; user.deactivatedAtMs = null; user.purgeAtMs = null; writeMockAccounts(state)
    return closetApi.login(username, password)
  },
  async adminUsers(query: AdminUsersQuery): Promise<AdminUsersPage> {
    if (!usingMocks) { const params = new URLSearchParams(); for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== '') params.set(key, String(value)); return request(`/api/admin/users?${params}`) }
    await delay(); const items = readMockAccounts().users.filter(u => (!query.q || `${u.username} ${u.displayName || ''}`.toLowerCase().includes(query.q.toLowerCase())) && (!query.role || u.role === query.role) && (!query.status || u.enabled === (query.status === 'ENABLED')))
    return { items: items.slice((query.page - 1) * query.size, query.page * query.size), total: items.length, page: query.page, size: query.size }
  },
  async adminCreateUser(payload: AdminUserCreate): Promise<TemporaryPassword> {
    if (!usingMocks) return request('/api/admin/users', { method: 'POST', body: JSON.stringify(payload) })
    await delay(); const state = readMockAccounts()
    if (state.users.some(u => u.username === payload.username)) throw new Error('用户名已被使用。')
    state.users.unshift({ ...payload, displayName: payload.displayName?.trim() || null, enabled: true, mustChangePassword: true, registeredVia: 'ADMIN', createdAtMs: Date.now(), lastLoginAtMs: null, deactivatedAtMs: null, garmentCount: 0 })
    mockEvent(state, payload.username, 'ADMIN_USER_CREATED'); writeMockAccounts(state); return { username: payload.username, temporaryPassword: `Demo-${createUuid().slice(0, 12)}` }
  },
  async adminSetUserStatus(username: string, payload: AdminStatusUpdate): Promise<AdminStatusResult> {
    if (!usingMocks) return request(`/api/admin/users/${encodeURIComponent(username)}/status`, { method: 'PATCH', body: JSON.stringify(payload) })
    await delay(); const state = readMockAccounts(); if (username === localStorage.getItem('yixu.mock-user')) throw new Error('不能停用自己。'); const user = mockAccount(state, username); user.enabled = payload.enabled; if (payload.enabled) user.deactivatedAtMs = null
    mockEvent(state, username, payload.enabled ? 'ADMIN_USER_ENABLED' : 'ADMIN_USER_DISABLED'); writeMockAccounts(state); return { username, enabled: payload.enabled, revokedSessions: 0 }
  },
  async adminSetUserRole(username: string, payload: AdminRoleUpdate): Promise<AdminRoleResult> {
    if (!usingMocks) return request(`/api/admin/users/${encodeURIComponent(username)}/role`, { method: 'PATCH', body: JSON.stringify(payload) })
    await delay(); const state = readMockAccounts(); if (username === localStorage.getItem('yixu.mock-user')) throw new Error('不能修改自己的角色。'); mockAccount(state, username).role = payload.role; mockEvent(state, username, 'ADMIN_ROLE_CHANGED'); writeMockAccounts(state); return { username, role: payload.role, revokedSessions: 0 }
  },
  async adminResetPassword(username: string): Promise<TemporaryPassword> {
    if (!usingMocks) return request(`/api/admin/users/${encodeURIComponent(username)}/password-reset`, { method: 'POST', body: '{}' })
    await delay(); const state = readMockAccounts(); mockAccount(state, username).mustChangePassword = true; mockEvent(state, username, 'ADMIN_PASSWORD_RESET'); writeMockAccounts(state); if (username === localStorage.getItem('yixu.mock-user')) localStorage.removeItem('yixu.mock-user'); return { username, temporaryPassword: `Demo-${createUuid().slice(0, 12)}`, revokedSessions: 0 }
  },
  async adminRevokeSessions(username: string): Promise<RevokedSessions> {
    if (!usingMocks) return request(`/api/admin/users/${encodeURIComponent(username)}/sessions`, { method: 'DELETE' })
    await delay(); const state = readMockAccounts(); mockEvent(state, username, 'ADMIN_SESSIONS_REVOKED'); writeMockAccounts(state); if (username === localStorage.getItem('yixu.mock-user')) localStorage.removeItem('yixu.mock-user'); return { revokedSessions: 0 }
  },
  async adminUserQuota(username: string): Promise<AccountQuota> {
    if (!usingMocks) return request(`/api/admin/users/${encodeURIComponent(username)}/quota`)
    await delay(); return readMockAccounts().quotas[username] || mockDefaultQuota()
  },
  async adminUpdateQuota(username: string, payload: QuotaUpdate): Promise<AccountQuota> {
    if (!usingMocks) return request(`/api/admin/users/${encodeURIComponent(username)}/quota`, { method: 'PUT', body: JSON.stringify(payload) })
    await delay(); const state = readMockAccounts(); const quota = state.quotas[username] || mockDefaultQuota()
    quota.image = { ...quota.image, limit: payload.imageDailyLimit ?? 20, overridden: payload.imageDailyLimit !== null }; quota.agent = { ...quota.agent, limit: payload.agentDailyLimit ?? 100, overridden: payload.agentDailyLimit !== null }
    state.quotas[username] = quota; mockEvent(state, username, 'ADMIN_QUOTA_CHANGED'); writeMockAccounts(state); return quota
  },
  async adminUserEvents(username: string): Promise<AccountEvent[]> {
    if (!usingMocks) return request(`/api/admin/users/${encodeURIComponent(username)}/events`)
    await delay(); return readMockAccounts().events[username] || []
  },
  async adminSecurityAudit(query: SecurityAuditQuery): Promise<SecurityAuditPage> {
    if (!usingMocks) { const params = new URLSearchParams(); for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== '') params.set(key, String(value)); return request(`/api/admin/security-audit?${params}`) }
    await delay()
    const items = Object.entries(readMockAccounts().events).flatMap(([username, list]) => list.map((event, index) => ({ id: `${username}-${index}`, occurredAtMs: event.occurredAtMs, category: event.action.startsWith('ADMIN_') ? 'ACCOUNT' : 'AUTH', source: 'ACCOUNT_EVENT', type: event.action, subject: username, actor: event.actor, result: null, detail: event.detail })))
      .filter(item => (!query.category || item.category === query.category) && (!query.type || item.type === query.type) && (!query.username || item.subject === query.username)).sort((a, b) => b.occurredAtMs - a.occurredAtMs)
    return { items: items.slice((query.page - 1) * query.size, query.page * query.size), total: items.length, page: query.page, size: query.size }
  },
  async adminSecurityAuditIntegrity(): Promise<SecurityAuditIntegrity> {
    if (!usingMocks) return request('/api/admin/security-audit/integrity')
    await delay(); return { status: 'INTACT', sealedDays: 12, verifiedDays: 12, expiredDays: 0, unsealedDays: 0, latestDay: new Date(Date.now() - 86400000).toISOString().slice(0, 10), latestDigest: '0'.repeat(64), problems: [] }
  },
  async adminSecurityAuditExport(query: Omit<SecurityAuditQuery, 'page' | 'size'>): Promise<SecurityAuditExport> {
    const params = new URLSearchParams(); for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== '') params.set(key, String(value))
    if (usingMocks) { await delay(); return { blob: new Blob(['\uFEFF时间,分类,事件类型,对象,操作者,结果,详情\r\n'], { type: 'text/csv;charset=UTF-8' }), truncated: false, filename: 'security-audit-demo.csv' } }
    assertAccountCurrent()
    const response = await clientFetchWithRetry(apiUrl(`/api/admin/security-audit/export?${params}`), { credentials: 'include' })
    if (!response.ok) {
      const data = await response.json().catch(() => ({})) as { code?: string; message?: string }
      if (response.status === 401) signalSessionExpired(data.code)
      throw new Error(data.message || `导出失败 (${response.status})`)
    }
    const name = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') || '')?.[1]
    return { blob: await response.blob(), truncated: response.headers.get('X-Export-Truncated') === 'true', filename: name || 'security-audit.csv' }
  },
  async adminSecurityAuditCatalog(): Promise<SecurityAuditCatalog> {
    if (!usingMocks) return request('/api/admin/security-audit/catalog')
    return { categories: { AUTH: ['LOGIN_SUCCEEDED', 'LOGIN_FAILED', 'LOGIN_LOCKED'], ACCESS: ['ACCESS_DENIED', 'CSRF_REJECTED'], ACCOUNT: ['ADMIN_USER_CREATED'], INVITE: ['INVITE_CREATED'], ASSISTANT: ['AGENT_COMMAND'], MANAGEMENT: [], MODEL: ['MODEL_CALL', 'MODEL_ATTEMPT'] }, retentionDays: 180 }
  },
  async adminRegistration(): Promise<AdminRegistration> {
    if (!usingMocks) return request('/api/admin/registration')
    return { mode: 'INVITE', activeInviteCount: readMockAccounts().invites.filter(i => inviteStatus(i) === 'ACTIVE').length }
  },
  async adminInvites(): Promise<RegistrationInvite[]> {
    if (!usingMocks) return request('/api/admin/invites')
    await delay(); return readMockAccounts().invites.map(({ code: _code, ...invite }) => ({ ...invite, status: inviteStatus(invite) }))
  },
  async adminCreateInvite(payload: InviteCreate): Promise<InviteCreated> {
    if (!usingMocks) return request('/api/admin/invites', { method: 'POST', body: JSON.stringify(payload) })
    await delay(); const state = readMockAccounts(); const invite: InviteCreated = { id: createUuid(), note: payload.note || null, maxUses: payload.maxUses, usedCount: 0, createdBy: localStorage.getItem('yixu.mock-user') || '演示管理员', createdAtMs: Date.now(), expiresAtMs: Date.now() + payload.expiresInDays * 86400000, revokedAtMs: null, status: 'ACTIVE', code: createUuid().replaceAll('-', '').slice(0, 12).toUpperCase().match(/.{4}/g)!.join('-') }
    state.invites.unshift(invite); writeMockAccounts(state); return invite
  },
  async adminRevokeInvite(id: string): Promise<void> {
    if (!usingMocks) return request(`/api/admin/invites/${encodeURIComponent(id)}`, { method: 'DELETE' })
    await delay(); const state = readMockAccounts(); const invite = state.invites.find(i => i.id === id); if (invite) invite.revokedAtMs = Date.now(); writeMockAccounts(state)
  },
  async login(username: string, password: string) {
    if (!usingMocks) { const result = await request<SessionUser>('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }); forgetCsrfToken(); return result }
    await delay(250)
    if (!username.trim() || !password.trim()) throw new Error('请输入用户名和密码。')
    const state = readMockAccounts()
    let account = state.users.find(u => u.username === username.trim())
    if (!account) { account = { username: username.trim(), avatar: mockAvatar(), displayName: null, role: 'USER', enabled: true, mustChangePassword: password === 'welcome123', registeredVia: 'ADMIN', createdAtMs: Date.now(), lastLoginAtMs: null, deactivatedAtMs: null, garmentCount: 0 }; state.users.push(account) }
    if (!account.enabled && account.purgeAtMs) throw new ApiError('这个账号正在注销。', 409, 'ACCOUNT_CLOSING', null, account.purgeAtMs)
    if (!account.enabled) throw new Error('账号或密码不正确。')
    account.lastLoginAtMs = Date.now(); mockEvent(state, account.username, 'LOGIN_SUCCEEDED', account.username); writeMockAccounts(state)
    localStorage.setItem('yixu.mock-user', username.trim())
    localStorage.setItem('yixu.mock-first-login', account.mustChangePassword || password === 'welcome123' ? '1' : '0')
    return { username: account.username, displayName: account.displayName, avatar: account.avatar, role: account.role, mustChangePassword: account.mustChangePassword || password === 'welcome123' }
  },
  async createPortableLoginLink(currentPassword: string) {
    if (usingMocks) throw new Error('演示模式不支持便携登录。')
    return request<PortableLoginGrant>('/api/auth/portable-links', { method: 'POST', body: JSON.stringify({ currentPassword }) })
  },
  async portableLoginLinks() {
    if (usingMocks) return [] as PortableLoginLink[]
    return request<PortableLoginLink[]>('/api/auth/portable-links')
  },
  async revokePortableLoginLink(id: string) {
    if (!usingMocks) await request<void>(`/api/auth/portable-links/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },
  async consumePortableLogin(token: string) {
    if (window.location.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) throw new Error('便携登录需要 HTTPS。')
    if (usingMocks) throw new Error('演示模式不支持便携登录。')
    const user = await request<SessionUser>('/api/auth/portable-login', { method: 'POST', body: JSON.stringify({ token }) })
    forgetCsrfToken()
    return user
  },
  async currentUser() {
    if (!usingMocks) return request<SessionUser>('/api/auth/me')
    const username = localStorage.getItem('yixu.mock-user')
    if (!username) return null
    const account = readMockAccounts().users.find(u => u.username === username)
    if (account && !account.enabled) return null
    return { username, displayName: account?.displayName, avatar: account?.avatar, role: account?.role, mustChangePassword: localStorage.getItem('yixu.mock-first-login') === '1' }
  },
  async logout() {
    if (!usingMocks) { await request('/api/auth/logout', { method: 'POST' }); forgetCsrfToken() }
    else localStorage.removeItem('yixu.mock-user')
  },
  async changePassword(currentPassword: string, newPassword: string, signOutOthers = true) {
    if (!usingMocks) { await request('/api/auth/password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword, signOutOthers } satisfies PasswordChange) }); forgetCsrfToken() }
    else { await delay(); if (!newPassword) throw new Error('请输入新密码。'); localStorage.setItem('yixu.mock-first-login', '0'); const state = readMockAccounts(); const user = mockAccount(state); user.mustChangePassword = false; mockEvent(state, user.username, 'PASSWORD_CHANGED'); writeMockAccounts(state) }
  },
}
