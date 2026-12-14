import { ipcRenderer, contextBridge, type IpcRendererEvent } from 'electron'

// =========================================================================
// TimeTracker Pro (v1.1.0) — Preload Bridge (electron/preload.ts)
// חשיפת ערוצי IPC מאובטחים ומבוקרים מה-Main Process אל ממשק ה-React
// =========================================================================

contextBridge.exposeInMainWorld('ipcRenderer', {
  on(channel: string, listener: (event: IpcRendererEvent, ...args: unknown[]) => void) {
    return ipcRenderer.on(channel, (event, ...args) => listener(event, ...args))
  },
  off(channel: string, listener: (...args: unknown[]) => void) {
    return ipcRenderer.off(channel, listener)
  },
  send(channel: string, ...args: unknown[]) {
    return ipcRenderer.send(channel, ...args)
  },
  invoke(channel: string, ...args: unknown[]) {
    return ipcRenderer.invoke(channel, ...args)
  },
  removeAllListeners(channel: string) {
    return ipcRenderer.removeAllListeners(channel)
  },
})

contextBridge.exposeInMainWorld('timeTrackerAPI', {
  // 1. רישוי, סנכרון וכספת מקומית
  getLicenseState: () => ipcRenderer.invoke('license:get-state'),
  syncLicense: (payload: Record<string, unknown>) => ipcRenderer.invoke('license:sync', payload),
  activateLicense: (payload: Record<string, unknown>) =>
    ipcRenderer.invoke('license:activate-key', payload),
  clearLicenseVault: () => ipcRenderer.invoke('license:clear-vault'),

  // 2. כספת מכסות מוצפנת (אופציה 1) ותיעוד אישור תנאים משפטיים
  getUsageQuota: () => ipcRenderer.invoke('usage:get-quota'),
  incrementUsageQuota: (type: 'pdf' | 'whatsapp' | 'ai_trial') =>
    ipcRenderer.invoke('usage:increment-quota', type),
  saveTermsAcceptance: (version: string) => ipcRenderer.invoke('usage:save-terms', version),

  // 3. גיבוי אוטומטי מקומי + תיקיית ענן מאובטחת (Google Drive / OneDrive)
  saveAutoBackup: (payload: string) => ipcRenderer.invoke('backup:write-auto', payload),
  pickBackupFolder: () => ipcRenderer.invoke('backup:pick-folder'),
  getBackupFolder: () => ipcRenderer.invoke('backup:get-folder'),
  saveToCustomFolder: (payload: string) =>
    ipcRenderer.invoke('backup:save-to-custom-folder', payload),

  // 4. קיצורי מקלדת גלובליים (#5)
  setGlobalHotkeys: (config: {
    enabled: boolean
    toggleWorkShortcut: string
    toggleMiniShortcut: string
    quickNoteShortcut: string
  }) => ipcRenderer.invoke('hotkeys:set-config', config),
  onGlobalHotkey: (callback: (action: 'toggle-work' | 'toggle-mini' | 'quick-note') => void) => {
    const handler = (
      _event: IpcRendererEvent,
      action: 'toggle-work' | 'toggle-mini' | 'quick-note'
    ) => callback(action)
    ipcRenderer.on('global-hotkey:triggered', handler)
    return () => ipcRenderer.off('global-hotkey:triggered', handler)
  },

  // 5. פורטל ביטול וניהול מנוי (Dodo Customer Portal) ופרוקסי AI מוקשח
  openCustomerPortal: (payload: { userId: string; email?: string }) =>
    ipcRenderer.invoke('billing:open-portal', payload),
  sendAiChat: (payload: {
    userId: string
    message: string
    history?: Array<{ role: 'user' | 'assistant'; text: string }>
    contextSummary?: string
  }) => ipcRenderer.invoke('ai:chat', payload),

  // 6. מערכת תמיכה דו-כיוונית
  createSupportTicket: (payload: Record<string, unknown>) =>
    ipcRenderer.invoke('support:create-ticket', payload),
  getSupportTickets: (payload: Record<string, unknown>) =>
    ipcRenderer.invoke('support:get-tickets', payload),
  markTicketsRead: (payload: Record<string, unknown>) =>
    ipcRenderer.invoke('support:mark-read', payload),

  // 7. System Tray, שורת משימות והקפצת חלון להתראות Idle / Sleep Guard
  updateTrayState: (payload: {
    isWorking: boolean
    isPaused: boolean
    formattedTime: string
    projectName: string
    isMiniMode: boolean
    progressRatio?: number
  }) => ipcRenderer.send('tray:update-state', payload),
  setMinimizeToTray: (enabled: boolean) => ipcRenderer.send('tray:set-minimize-on-close', enabled),
  revealForAlert: () => ipcRenderer.send('window:reveal-for-alert'),
  onTrayAction: (callback: (action: string) => void) => {
    const handler = (_event: IpcRendererEvent, action: string) => callback(action)
    ipcRenderer.on('tray:action', handler)
    return () => ipcRenderer.off('tray:action', handler)
  },

  // 8. חלון Micro-Pill זעיר (ללא מסגרת) + תאימות למיני קיים
  openMicroPill: (initialState: Record<string, unknown>) =>
    ipcRenderer.send('micro-pill:open', initialState),
  closeMicroPill: () => ipcRenderer.send('micro-pill:close'),
  pushMicroPillState: (state: Record<string, unknown>) =>
    ipcRenderer.send('micro-pill:push-state', state),
  onMicroPillState: (callback: (state: Record<string, unknown>) => void) => {
    const handler = (_event: IpcRendererEvent, state: Record<string, unknown>) => callback(state)
    ipcRenderer.on('micro-pill:state', handler)
    return () => ipcRenderer.off('micro-pill:state', handler)
  },
  sendMicroPillAction: (action: string) => ipcRenderer.send('micro-pill:action', action),
  onMicroPillAction: (callback: (action: string) => void) => {
    const handler = (_event: IpcRendererEvent, action: string) => callback(action)
    ipcRenderer.on('micro-pill:action', handler)
    return () => ipcRenderer.off('micro-pill:action', handler)
  },
  setMicroPillCompact: (compact: boolean) => ipcRenderer.send('micro-pill:set-compact', compact),
  setMiniOpacity: (opacity: number) => ipcRenderer.send('mini:set-opacity', opacity),
  setMiniSize: (width: number, height: number) =>
    ipcRenderer.send('mini:set-size', { width, height }),

  // 9. Sleep / Lid-Close Detector
  onSleepDetected: (
    callback: (data: { suspendAt: number; resumeAt: number; sleptSeconds: number }) => void
  ) => {
    const handler = (
      _event: IpcRendererEvent,
      data: { suspendAt: number; resumeAt: number; sleptSeconds: number }
    ) => callback(data)
    ipcRenderer.on('system-sleep-detected', handler)
    return () => ipcRenderer.off('system-sleep-detected', handler)
  },
})
