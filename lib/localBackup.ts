'use client'

const ROOT_KEY = 'the_accountant_local_device_backup_v1'

function readBackup(): Record<string, any[]> {
  if (typeof window === 'undefined') return {}
  try {
    return JSON.parse(window.localStorage.getItem(ROOT_KEY) || '{}')
  } catch {
    return {}
  }
}

function writeBackup(data: Record<string, any[]>) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(ROOT_KEY, JSON.stringify(data))
}

export function backupRecord(collectionName: string, id: string, payload: Record<string, any>) {
  if (typeof window === 'undefined') return
  const backup = readBackup()
  const rows = Array.isArray(backup[collectionName]) ? backup[collectionName] : []
  const key = id || payload.id || payload.invoiceNumber || payload.quoteNumber || payload.jobNumber || `local-${Date.now()}`
  backup[collectionName] = [
    { ...payload, id: key, localBackupId: key, localSavedAt: new Date().toISOString() },
    ...rows.filter(row => String(row.id || row.localBackupId || row.invoiceNumber || row.quoteNumber || row.jobNumber) !== String(key)),
  ]
  writeBackup(backup)
}

export function removeBackupRecord(collectionName: string, id: string) {
  if (typeof window === 'undefined') return
  const backup = readBackup()
  const rows = Array.isArray(backup[collectionName]) ? backup[collectionName] : []
  backup[collectionName] = rows.filter(row => String(row.id || row.localBackupId || row.invoiceNumber || row.quoteNumber || row.jobNumber) !== String(id))
  writeBackup(backup)
}
