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
})