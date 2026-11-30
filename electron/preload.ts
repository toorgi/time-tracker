import { ipcRenderer, contextBridge, type IpcRendererEvent } from 'electron'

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
  getLicenseState: () => ipcRenderer.invoke('license:get-state'),
  syncLicense: (payload: Record<string, unknown>) => ipcRenderer.invoke('license:sync', payload),
  activateLicense: (payload: Record<string, unknown>) => ipcRenderer.invoke('license:activate-key', payload),
  clearLicenseVault: () => ipcRenderer.invoke('license:clear-vault'),
  createSupportTicket: (payload: Record<string, unknown>) => ipcRenderer.invoke('support:create-ticket', payload),
  getSupportTickets: (payload: Record<string, unknown>) => ipcRenderer.invoke('support:get-tickets', payload),
  markTicketsRead: (payload: Record<string, unknown>) => ipcRenderer.invoke('support:mark-read', payload),

  // System Tray & Taskbar live status
  updateTrayState: (payload: {
    isWorking: boolean
    isPaused: boolean
    formattedTime: string
    projectName: string
    isMiniMode: boolean
    progressRatio?: number
  }) => ipcRenderer.send('tray:update-state', payload),
  setMinimizeToTray: (enabled: boolean) => ipcRenderer.send('tray:set-minimize-on-close', enabled),
  onTrayAction: (callback: (action: string) => void) => {
    const handler = (_event: IpcRendererEvent, action: string) => callback(action)
    ipcRenderer.on('tray:action', handler)
    return () => ipcRenderer.off('tray:action', handler)
  },

  // Smart Floating Pill (Ghost Mode & dynamic height)
  setMiniOpacity: (opacity: number) => ipcRenderer.send('mini:set-opacity', opacity),
  setMiniSize: (width: number, height: number) => ipcRenderer.send('mini:set-size', { width, height }),

  // Sleep / Lid-Close Detector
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