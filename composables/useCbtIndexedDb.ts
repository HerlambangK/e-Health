export interface CachedSessionAnswers {
	sessionId: string;
	answers: Record<string, any>;
	pendingSync: Record<string, any>;
	updatedAt: number;
}

const DB_NAME = 'ehealth_cbt_db';
const STORE_NAME = 'session_answers';

function openDb(): Promise<IDBDatabase | null> {
	if (typeof window === 'undefined' || !window.indexedDB) {
		return Promise.resolve(null);
	}
	return new Promise((resolve) => {
		try {
			const req = window.indexedDB.open(DB_NAME, 1);
			req.onupgradeneeded = () => {
				const db = req.result;
				if (!db.objectStoreNames.contains(STORE_NAME)) {
					db.createObjectStore(STORE_NAME, { keyPath: 'sessionId' });
				}
			};
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => resolve(null);
		} catch {
			resolve(null);
		}
	});
}

export async function loadCachedAnswers(
	sessionId: string,
): Promise<CachedSessionAnswers | null> {
	const db = await openDb();
	if (!db) return null;
	return new Promise((resolve) => {
		try {
			const tx = db.transaction(STORE_NAME, 'readonly');
			const req = tx.objectStore(STORE_NAME).get(sessionId);
			req.onsuccess = () => resolve(req.result || null);
			req.onerror = () => resolve(null);
		} catch {
			resolve(null);
		}
	});
}

export async function saveCachedAnswers(record: CachedSessionAnswers): Promise<void> {
	const db = await openDb();
	if (!db) return;
	return new Promise((resolve) => {
		try {
			const tx = db.transaction(STORE_NAME, 'readwrite');
			tx.objectStore(STORE_NAME).put(record);
			tx.oncomplete = () => resolve();
			tx.onerror = () => resolve();
		} catch {
			resolve();
		}
	});
}
