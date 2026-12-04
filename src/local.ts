import { openDB, type DBSchema } from 'idb'
import { duplicate, empty, isDraft, rowsWithQueue, type Operation, type Snapshot } from './model'

interface Database extends DBSchema {
  snapshot: { key: string; value: Snapshot }
  queue: { key: [string, string]; value: Operation }
  files: { key: [string, string]; value: SaveFileHandle }
}

export interface SaveFileHandle {
  name: string
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
  createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void>; abort(): Promise<void> }>
}

const connect = () => openDB<Database>('code-scanner', 1, {
  upgrade(db) {
    db.createObjectStore('snapshot')
    db.createObjectStore('queue')
    db.createObjectStore('files')
  },
})
let connection: ReturnType<typeof connect> | undefined
const database = () => connection ??= connect()
const range = (user: string) => IDBKeyRange.bound([user, ''], [user, '\uffff'])

export async function readLocal(user: string) {
  const db = await database()
  const tx = db.transaction(['snapshot', 'queue'])
  const [snapshot, queue] = await Promise.all([
    tx.objectStore('snapshot').get(user), tx.objectStore('queue').getAll(range(user)),
  ])
  return { snapshot: snapshot ?? empty, queue: byTime(queue) }
}

function byTime(queue: Operation[]) {
  // At most one operation per code. Order additions by capture time.
  return queue.sort((a, b) => a.row.updated_at.localeCompare(b.row.updated_at) || a.id.localeCompare(b.id))
}

export async function enqueue(user: string, operation: Operation) {
  const db = await database()
  const tx = db.transaction(['snapshot', 'queue'], 'readwrite')
  const store = tx.objectStore('queue')
  const [snapshot, queue] = await Promise.all([
    tx.objectStore('snapshot').get(user), store.getAll(range(user)),
  ])
  const pending = queue.find(item => item.row.id === operation.row.id)
  if (pending && (!isDraft(pending) || operation.action === 'add')) return 'pending'
  if (pending && operation.action === 'delete') {
    await store.delete([user, pending.id])
    await tx.done
    return 'ok'
  }
  if (operation.action !== 'delete' && duplicate(rowsWithQueue(snapshot ?? empty, byTime(queue)), operation.row)) {
    return 'duplicate'
  }
  if (pending) {
    await store.delete([user, pending.id])
    operation = {
      ...operation, action: 'add', expected: null,
      row: { ...operation.row, scanned_at: pending.row.scanned_at },
    }
  }
  await store.add({ ...operation, submitted: false }, [user, operation.id])
  await tx.done
  return 'ok'
}

// Seal the persisted payload before RPC. An edit that committed first removed
// the old operation ID, so a synchronizer with a stale snapshot skips it.
export async function prepareSubmission(user: string, id: string) {
  const db = await database()
  const tx = db.transaction('queue', 'readwrite')
  const operation = await tx.store.get([user, id])
  if (!operation || operation.issue) return
  const submitted = { ...operation, submitted: true }
  await tx.store.put(submitted, [user, id])
  await tx.done
  return submitted
}

export async function integrate(user: string, snapshot: Snapshot, acknowledged: string[]) {
  const db = await database()
  const tx = db.transaction(['snapshot', 'queue'], 'readwrite')
  await Promise.all([
    tx.objectStore('snapshot').put(snapshot, user),
    ...acknowledged.map(id => tx.objectStore('queue').delete([user, id])),
    tx.done,
  ])
}

export async function recordIssue(user: string, operation: Operation, issue: string) {
  const db = await database()
  const tx = db.transaction('queue', 'readwrite')
  const current = await tx.store.get([user, operation.id])
  if (current) await tx.store.put({ ...current, issue }, [user, operation.id])
  await tx.done
}

export async function discard(user: string, id: string) {
  await (await database()).delete('queue', [user, id])
}

export async function fileHandle(user: string, list: string, handle?: SaveFileHandle) {
  const db = await database()
  if (handle) await db.put('files', handle, [user, list])
  return db.get('files', [user, list])
}
