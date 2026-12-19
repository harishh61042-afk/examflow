import { initialCycles, type Cycle } from './model'

export type Preferences = { remember: boolean; campaign: boolean }
export type Workspace = {
  cycles: Cycle[]
  idx: number
  fullTime: boolean
  dark: boolean
  unread: boolean
}
export const preferenceKey = 'examflow.preferences'
const workspaceKey = 'examflow.workspace'
const campaignKey = 'examflow.campaign'
const previous = ['examflow.cycles.v1', 'examflow.index', 'examflow.clock', 'examflow.read']
export const storageKeys = [workspaceKey, ...previous]

export function read<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return value === null ? fallback : JSON.parse(value)
  } catch {
    return fallback
  }
}
export function preferences(): Preferences | null {
  const p = read<Preferences | null>(preferenceKey, null)
  return typeof p?.remember === 'boolean' && typeof p.campaign === 'boolean' ? p : null
}
export function loadWorkspace(): Workspace {
  const saved = read<Workspace | null>(workspaceKey, null)
  const list = saved?.cycles ?? read<Cycle[]>(previous[0], [])
  const cycles =
    Array.isArray(list) && list.length && list.every((c) => Array.isArray(c?.exams))
      ? list
      : initialCycles()
  const idx = saved?.idx ?? read(previous[1], 0)
  return {
    cycles,
    idx: cycles[idx] ? idx : 0,
    fullTime: saved?.fullTime ?? read(previous[2], false),
    unread: saved?.unread ?? true,
    dark: saved?.dark ?? window.matchMedia('(prefers-color-scheme: dark)').matches,
  }
}
export function storeWorkspace(workspace: Workspace) {
  if (!preferences()?.remember) return
  localStorage.setItem(workspaceKey, JSON.stringify(workspace))
  for (const key of previous) localStorage.removeItem(key)
}
export function choose(p: Preferences) {
  localStorage.setItem(preferenceKey, JSON.stringify(p))
  if (!p.remember) for (const key of storageKeys) localStorage.removeItem(key)
  if (!p.campaign) sessionStorage.removeItem(campaignKey)
}
export function clearData() {
  for (const key of [...storageKeys, preferenceKey]) localStorage.removeItem(key)
  sessionStorage.removeItem(campaignKey)
}
export function clearCampaign() {
  sessionStorage.removeItem(campaignKey)
}
export function campaignSource(allowed: boolean) {
  const url = new URL(window.location.href)
  const params = url.searchParams
  const tags = ['utm_source', 'utm_medium', 'utm_campaign']
  let source = ''
  if (allowed) {
    source = tags
      .map((tag) => params.get(tag))
      .filter((v) => v && /^[a-z0-9_-]{1,40}$/i.test(v))
      .join(' / ')
    if (source) sessionStorage.setItem(campaignKey, source)
    else source = sessionStorage.getItem(campaignKey) ?? ''
  }
  if ([...params.keys()].some((k) => k.toLowerCase().startsWith('utm_'))) {
    for (const key of [...params.keys()])
      if (key.toLowerCase().startsWith('utm_')) params.delete(key)
    history.replaceState(history.state, '', url)
  }
  return source
}
