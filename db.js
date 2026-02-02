const DB_NAME = 'localfirst-todo';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_TASKS = 'tasks';
const STORE_META = 'meta';

export const SCHEMA_VERSION = 1;
export const UNCATEGORIZED_ID = 'uncategorized';

const openDB = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_TASKS)) {
        db.createObjectStore(STORE_TASKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const withStore = async (storeName, mode, callback) => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const result = callback(store);
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
  });
};

export const getAllProjects = () =>
  withStore(STORE_PROJECTS, 'readonly', (store) => store.getAll());

export const getAllTasks = () =>
  withStore(STORE_TASKS, 'readonly', (store) => store.getAll());

export const putProject = (project) =>
  withStore(STORE_PROJECTS, 'readwrite', (store) => store.put(project));

export const putTask = (task) =>
  withStore(STORE_TASKS, 'readwrite', (store) => store.put(task));

export const deleteProject = (id) =>
  withStore(STORE_PROJECTS, 'readwrite', (store) => store.delete(id));

export const deleteTask = (id) =>
  withStore(STORE_TASKS, 'readwrite', (store) => store.delete(id));

export const bulkPut = async (projects, tasks) => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_PROJECTS, STORE_TASKS], 'readwrite');
    const projectStore = tx.objectStore(STORE_PROJECTS);
    const taskStore = tx.objectStore(STORE_TASKS);
    projects.forEach((project) => projectStore.put(project));
    tasks.forEach((task) => taskStore.put(task));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

export const clearAll = async () => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_PROJECTS, STORE_TASKS, STORE_META], 'readwrite');
    tx.objectStore(STORE_PROJECTS).clear();
    tx.objectStore(STORE_TASKS).clear();
    tx.objectStore(STORE_META).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

export const getMeta = (key) =>
  withStore(STORE_META, 'readonly', (store) => store.get(key)).then((entry) =>
    entry ? entry.value : null
  );

export const setMeta = (key, value) =>
  withStore(STORE_META, 'readwrite', (store) => store.put({ key, value }));

export const ensureUncategorized = async () => {
  const projects = await getAllProjects();
  const exists = projects.find((project) => project.id === UNCATEGORIZED_ID);
  if (!exists) {
    const now = Date.now();
    await putProject({
      id: UNCATEGORIZED_ID,
      name: '未分類',
      createdAt: now,
      updatedAt: now,
    });
  }
};
