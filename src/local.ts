import { openDB, type DBSchema } from 'idb'
import { duplicate, empty, rowsWithQueue, type Operation, type Snapshot } from './model'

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
  if (queue.some(item => item.row.id === operation.row.id)) return 'pending'
  if (operation.action !== 'delete' && duplicate(rowsWithQueue(snapshot ?? empty, byTime(queue)), operation.row)) {
    return 'duplicate'
  }
  await store.add(operation, [user, operation.id])
  await tx.done
  return 'ok'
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
  if (await tx.store.get([user, operation.id])) await tx.store.put({ ...operation, issue }, [user, operation.id])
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
