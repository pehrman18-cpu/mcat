// Events are kept in IndexedDB. A batch is saved all-or-nothing, and a repeated id fails the batch,
// so a double tap or a second open tab can never earn the same minutes twice.
let db;
const wrap = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export async function open() {
  const r = indexedDB.open('scroll-toll', 2);
  r.onupgradeneeded = e => { if (e.oldVersion < 1) r.result.createObjectStore('events', {keyPath: 'id'}); r.result.createObjectStore('private'); };
  db = await wrap(r); db.onversionchange = () => db.close();
  navigator.storage?.persist?.().catch(() => {});
}
// The user's own deck: 'pack' = written questions, 'cards' = {h, cards} from Anki. Never leaves the device.
export const getPrivate = k => wrap(db.transaction('private').objectStore('private').get(k));
export const setPrivate = (k, v) => wrap(db.transaction('private', 'readwrite').objectStore('private')[v == null ? 'delete' : 'put'](...(v == null ? [k] : [v, k])));
export const all = () => wrap(db.transaction('events').objectStore('events').getAll());
export const append = events => new Promise((ok, no) => {
  if (!events.length) return ok();
  const tx = db.transaction('events', 'readwrite', {durability: 'strict'}), s = tx.objectStore('events');
  events.forEach(e => s.add(e)); tx.oncomplete = () => ok(); tx.onabort = () => no(tx.error || new Error('Could not save.'));
});
