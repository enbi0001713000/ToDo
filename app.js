import {
  SCHEMA_VERSION,
  UNCATEGORIZED_ID,
  bulkPut,
  clearAll,
  deleteProject,
  deleteTask,
  ensureUncategorized,
  getAllProjects,
  getAllTasks,
  putProject,
  putTask,
  setMeta,
} from './db.js';

const views = {
  today: document.getElementById('view-today'),
  projects: document.getElementById('view-projects'),
  add: document.getElementById('view-add'),
  search: document.getElementById('view-search'),
  settings: document.getElementById('view-settings'),
};

const navButtons = document.querySelectorAll('.nav-item');
const topBarTitle = document.getElementById('top-bar-title');
const topBarActions = document.getElementById('top-bar-actions');

const taskTemplate = document.getElementById('task-row-template');
const projectCardTemplate = document.getElementById('project-card-template');
const projectDetailTemplate = document.getElementById('project-detail-template');

const onboardingBanner = document.getElementById('onboarding-banner');
const missedReminderBanner = document.getElementById('missed-reminder-banner');

const quickAddForm = document.getElementById('quick-add-form');
const qaTitle = document.getElementById('qa-title');
const qaProject = document.getElementById('qa-project');
const qaPriority = document.getElementById('qa-priority');
const qaStatus = document.getElementById('qa-status');
const qaDueDate = document.getElementById('qa-due-date');
const qaDueTime = document.getElementById('qa-due-time');
const qaReminders = document.getElementById('qa-reminders');
const qaNote = document.getElementById('qa-note');

const taskEditor = document.getElementById('task-editor');
const taskEditorForm = document.getElementById('task-editor-form');
const teTitle = document.getElementById('te-title');
const teProject = document.getElementById('te-project');
const tePriority = document.getElementById('te-priority');
const teStatus = document.getElementById('te-status');
const teDueDate = document.getElementById('te-due-date');
const teDueTime = document.getElementById('te-due-time');
const teReminders = document.getElementById('te-reminders');
const teNote = document.getElementById('te-note');

const projectModal = document.getElementById('project-modal');
const projectForm = document.getElementById('project-form');
const projectNameInput = document.getElementById('project-name');
const projectModalTitle = document.getElementById('project-modal-title');

const projectList = document.getElementById('project-list');
const projectDetail = document.getElementById('project-detail');
const addProjectButton = document.getElementById('add-project');

const searchInput = document.getElementById('search-input');
const searchStatus = document.getElementById('search-status');
const searchPriority = document.getElementById('search-priority');
const searchProject = document.getElementById('search-project');
const searchDue = document.getElementById('search-due');
const searchResults = document.getElementById('search-results');

const themeSelect = document.getElementById('theme-select');
const notificationStatus = document.getElementById('notification-status');
const testNotificationButton = document.getElementById('test-notification');
const exportButton = document.getElementById('export-data');
const importFile = document.getElementById('import-file');
const importMergeButton = document.getElementById('import-merge');
const importOverwriteButton = document.getElementById('import-overwrite');
const resetButton = document.getElementById('reset-data');
const loadSampleButton = document.getElementById('load-sample');

const toggleShowCompleted = document.getElementById('toggle-show-completed');
const statOpenCount = document.getElementById('stat-open-count');
const statTodayCount = document.getElementById('stat-today-count');
const statOverdueCount = document.getElementById('stat-overdue-count');


let projects = [];
let tasks = [];
let currentView = 'today';
let editingTaskId = null;
let editingProjectId = null;
let selectedProjectId = null;
let reminderTimers = [];
let themeSetting = 'auto';

const NOTIFIED_KEY = 'notifiedReminders';
const ONBOARDING_KEY = 'onboardingSeen';
const THEME_KEY = 'themePreference';
const SHOW_COMPLETED_KEY = 'showCompleted';

const statusCycle = ['todo', 'doing', 'done'];

const formatDateTime = (timestamp) => {
  if (!timestamp) return '期限なし';
  const date = new Date(timestamp);
  return `${date.toLocaleDateString('ja-JP', {
    month: 'numeric',
    day: 'numeric',
  })} ${date.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}`;
};

const formatDueDate = (timestamp) => {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  const isoDate = date.toISOString().slice(0, 10);
  return isoDate;
};

const formatDueTime = (timestamp) => {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return date.toTimeString().slice(0, 5);
};

const getDueTimestamp = (dateValue, timeValue) => {
  if (!dateValue) return null;
  const time = timeValue || '00:00';
  return new Date(`${dateValue}T${time}:00`).getTime();
};

const getProjectName = (projectId) =>
  projects.find((project) => project.id === projectId)?.name ?? '未分類';

const getProjectOptions = () =>
  projects
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name))
    .map((project) => ({ id: project.id, name: project.name }));

const saveThemePreference = () => {
  localStorage.setItem(THEME_KEY, themeSetting);
};

const applyTheme = () => {
  const root = document.getElementById('app');
  if (themeSetting === 'auto') {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = prefersDark ? 'dark' : 'light';
  } else {
    root.dataset.theme = themeSetting;
  }
};

const updateNotificationStatus = () => {
  if (!('Notification' in window)) {
    notificationStatus.textContent = 'このブラウザでは通知が利用できません。';
    return;
  }
  notificationStatus.textContent = `通知の許可状態: ${Notification.permission}`;
};

const updateTopBar = () => {
  const titles = {
    today: 'ホーム',
    projects: 'リスト',
    add: '新規',
    search: '検索',
    settings: '設定',
  };
  topBarTitle.textContent = titles[currentView];
  topBarActions.innerHTML = '';
};

const switchView = (view) => {
  currentView = view;
  Object.entries(views).forEach(([key, element]) => {
    element.classList.toggle('hidden', key !== view);
  });
  navButtons.forEach((button) => {
    button.classList.toggle('active', button.dataset.view === view);
  });
  updateTopBar();
  if (view === 'today') {
    renderToday();
  }
  if (view === 'projects') {
    renderProjects();
  }
  if (view === 'search') {
    renderSearch();
  }
};

const ensureOnboarding = () => {
  const seen = localStorage.getItem(ONBOARDING_KEY);
  if (!seen) {
    onboardingBanner.classList.remove('hidden');
  }
};

const dismissOnboarding = () => {
  localStorage.setItem(ONBOARDING_KEY, 'true');
  onboardingBanner.classList.add('hidden');
};

const updateReminderCheckboxState = (fieldset, dateInput, timeInput) => {
  const hasDue = Boolean(dateInput.value);
  fieldset.disabled = !hasDue;
  if (!hasDue) {
    fieldset.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
      checkbox.checked = false;
    });
  }
};

const collectReminderValues = (fieldset) =>
  Array.from(fieldset.querySelectorAll('input[type="checkbox"]'))
    .filter((checkbox) => checkbox.checked)
    .map((checkbox) => Number(checkbox.value));

const renderTaskRow = (task) => {
  const row = taskTemplate.content.firstElementChild.cloneNode(true);
  const statusButton = row.querySelector('.status-button');
  const title = row.querySelector('.task-title');
  const note = row.querySelector('.task-note');
  const priorityChip = row.querySelector('.priority-chip');
  const dueText = row.querySelector('.due-text');
  const moreButton = row.querySelector('.more-button');

  statusButton.dataset.status = task.status;
  title.textContent = task.title;
  note.textContent = task.note ? task.note : `${getProjectName(task.projectId)}`;
  priorityChip.textContent = `P${task.priority}`;
  priorityChip.dataset.priority = String(task.priority);
  dueText.textContent = task.dueAt ? formatDateTime(task.dueAt) : '期限なし';

  statusButton.addEventListener('click', (event) => {
    event.stopPropagation();
    const nextStatus = statusCycle[(statusCycle.indexOf(task.status) + 1) % statusCycle.length];
    updateTask({ ...task, status: nextStatus });
  });

  moreButton.addEventListener('click', (event) => {
    event.stopPropagation();
    showTaskMenu(task);
  });

  row.addEventListener('click', () => openTaskEditor(task));
  return row;
};

const sortTasks = (list) =>
  list.slice().sort((a, b) => {
    const dueA = a.dueAt ?? Infinity;
    const dueB = b.dueAt ?? Infinity;
    if (dueA !== dueB) return dueA - dueB;
    if (a.priority !== b.priority) return a.priority - b.priority;
    return b.updatedAt - a.updatedAt;
  });

const renderTaskList = (container, list) => {
  container.innerHTML = '';
  if (!list.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'タスクはありません。';
    container.appendChild(empty);
    return;
  }
  list.forEach((task) => container.appendChild(renderTaskRow(task)));
};

const renderToday = () => {
  const showCompleted = toggleShowCompleted.checked;
  const filtered = tasks.filter((task) => (showCompleted ? true : task.status !== 'done'));
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).getTime();
  const endOfNext7 = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 7,
    23,
    59,
    59
  ).getTime();

  const overdue = filtered.filter((task) => task.dueAt && task.dueAt < startOfToday);
  const today = filtered.filter((task) =>
    task.dueAt ? task.dueAt >= startOfToday && task.dueAt <= endOfToday : false
  );
  const next7 = filtered.filter((task) =>
    task.dueAt ? task.dueAt > endOfToday && task.dueAt <= endOfNext7 : false
  );
  const noDue = filtered.filter((task) => !task.dueAt);

  if (statOpenCount) {
    statOpenCount.textContent = String(tasks.filter((task) => task.status !== 'done').length);
  }
  if (statTodayCount) {
    statTodayCount.textContent = String(today.length);
  }
  if (statOverdueCount) {
    statOverdueCount.textContent = String(overdue.length);
  }

  renderTaskList(document.getElementById('section-overdue'), sortTasks(overdue));
  renderTaskList(document.getElementById('section-today'), sortTasks(today));
  renderTaskList(document.getElementById('section-next7'), sortTasks(next7));
  renderTaskList(document.getElementById('section-nodue'), sortTasks(noDue));
};

const renderProjects = () => {
  projectList.innerHTML = '';
  projectDetail.classList.add('hidden');
  projectDetail.innerHTML = '';

  getProjectOptions().forEach((project) => {
    const card = projectCardTemplate.content.firstElementChild.cloneNode(true);
    const tasksForProject = tasks.filter(
      (task) => task.projectId === project.id && task.status !== 'done'
    );
    const overdueCount = tasks.filter(
      (task) =>
        task.projectId === project.id &&
        task.status !== 'done' &&
        task.dueAt &&
        task.dueAt < startOfToday()
    ).length;
    card.querySelector('.project-name').textContent = project.name;
    card.querySelector(
      '.project-counts'
    ).textContent = `未完了 ${tasksForProject.length} 件 / 期限切れ ${overdueCount} 件`;
    card.addEventListener('click', () => openProjectDetail(project.id));
    projectList.appendChild(card);
  });
};

const openProjectDetail = (projectId) => {
  selectedProjectId = projectId;
  projectDetail.innerHTML = '';
  const project = projects.find((item) => item.id === projectId);
  if (!project) return;
  const detail = projectDetailTemplate.content.firstElementChild.cloneNode(true);
  const projectTasks = tasks.filter((task) => task.projectId === projectId);
  const incomplete = projectTasks.filter((task) => task.status !== 'done');
  const overdue = projectTasks.filter(
    (task) => task.status !== 'done' && task.dueAt && task.dueAt < startOfToday()
  );
  const todayCount = projectTasks.filter(
    (task) => task.dueAt && task.dueAt >= startOfToday() && task.dueAt <= endOfToday()
  );
  detail.querySelector(
    '.project-summary'
  ).textContent = `未完了 ${incomplete.length} 件 / 期限切れ ${overdue.length} 件 / 今日 ${todayCount.length} 件`;

  detail.querySelector('#project-back').addEventListener('click', () => {
    projectDetail.classList.add('hidden');
  });
  detail.querySelector('#project-add-task').addEventListener('click', () => {
    switchView('add');
    qaProject.value = projectId;
  });
  detail.querySelector('#project-edit').addEventListener('click', () => {
    openProjectModal(project);
  });
  detail.querySelector('#project-delete').addEventListener('click', async () => {
    const confirmed = window.confirm(
      'このプロジェクトを削除しますか？タスクは「未分類」に移動します。'
    );
    if (!confirmed) return;
    await deleteProjectAndMoveTasks(projectId);
  });

  renderTaskList(detail.querySelector('#project-task-list'), sortTasks(projectTasks));
  projectDetail.appendChild(detail);
  projectDetail.classList.remove('hidden');
};

const renderSearch = () => {
  const keyword = searchInput.value.trim().toLowerCase();
  const status = searchStatus.value;
  const priority = searchPriority.value;
  const projectId = searchProject.value;
  const dueFilter = searchDue.value;

  const result = tasks.filter((task) => {
    if (keyword && !`${task.title} ${task.note ?? ''}`.toLowerCase().includes(keyword)) {
      return false;
    }
    if (status && task.status !== status) return false;
    if (priority && String(task.priority) !== priority) return false;
    if (projectId && task.projectId !== projectId) return false;
    if (dueFilter === 'with' && !task.dueAt) return false;
    if (dueFilter === 'without' && task.dueAt) return false;
    return true;
  });
  renderTaskList(searchResults, sortTasks(result));
};

const openTaskEditor = (task) => {
  editingTaskId = task.id;
  teTitle.value = task.title;
  teProject.value = task.projectId;
  tePriority.value = String(task.priority);
  teStatus.value = task.status;
  teDueDate.value = formatDueDate(task.dueAt);
  teDueTime.value = formatDueTime(task.dueAt);
  teNote.value = task.note ?? '';
  updateReminderCheckboxState(teReminders, teDueDate, teDueTime);
  teReminders.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
    checkbox.checked = (task.reminders ?? []).includes(Number(checkbox.value));
  });
  taskEditor.classList.remove('hidden');
};

const closeTaskEditor = () => {
  taskEditor.classList.add('hidden');
  editingTaskId = null;
};

const openProjectModal = (project = null) => {
  editingProjectId = project ? project.id : null;
  projectModalTitle.textContent = project ? 'プロジェクト編集' : 'プロジェクト作成';
  projectNameInput.value = project?.name ?? '';
  projectModal.classList.remove('hidden');
};

const closeProjectModal = () => {
  projectModal.classList.add('hidden');
  editingProjectId = null;
};

const showTaskMenu = (task) => {
  const selection = window.prompt('操作を選択してください: 1)編集 2)複製 3)削除', '1');
  if (!selection) return;
  if (selection === '1') {
    openTaskEditor(task);
  } else if (selection === '2') {
    duplicateTask(task);
  } else if (selection === '3') {
    deleteTaskWithConfirm(task.id);
  }
};

const duplicateTask = async (task) => {
  const now = Date.now();
  const duplicate = {
    ...task,
    id: crypto.randomUUID(),
    status: 'todo',
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await putTask(duplicate);
  await refreshData();
};

const deleteTaskWithConfirm = async (taskId) => {
  const confirmed = window.confirm('タスクを削除しますか？');
  if (!confirmed) return;
  await deleteTask(taskId);
  await refreshData();
};

const deleteProjectAndMoveTasks = async (projectId) => {
  const tasksToMove = tasks.filter((task) => task.projectId === projectId);
  if (tasksToMove.length) {
    await Promise.all(
      tasksToMove.map((task) =>
        putTask({ ...task, projectId: UNCATEGORIZED_ID, updatedAt: Date.now() })
      )
    );
  }
  await deleteProject(projectId);
  await refreshData();
};

const updateTask = async (task) => {
  const now = Date.now();
  const updated = {
    ...task,
    updatedAt: now,
  };
  if (updated.status === 'done' && !updated.completedAt) {
    updated.completedAt = now;
  }
  if (updated.status !== 'done') {
    updated.completedAt = null;
  }
  await putTask(updated);
  await refreshData();
};

const handleTaskEditorSubmit = async (event) => {
  event.preventDefault();
  const title = teTitle.value.trim();
  if (!title) {
    window.alert('タイトルを入力してください。');
    return;
  }
  if (!teProject.value) {
    window.alert('プロジェクトを選択してください。');
    return;
  }
  const dueAt = getDueTimestamp(teDueDate.value, teDueTime.value);
  const reminders = dueAt ? collectReminderValues(teReminders) : [];
  const now = Date.now();
  const baseTask = tasks.find((task) => task.id === editingTaskId);
  if (!baseTask) return;
  const updated = {
    ...baseTask,
    title,
    projectId: teProject.value,
    priority: Number(tePriority.value),
    status: teStatus.value,
    dueAt: dueAt,
    reminders,
    note: teNote.value.trim(),
    updatedAt: now,
    completedAt: teStatus.value === 'done' ? baseTask.completedAt ?? now : null,
  };
  await putTask(updated);
  closeTaskEditor();
  await refreshData();
};

const handleQuickAddSubmit = async (event) => {
  event.preventDefault();
  const title = qaTitle.value.trim();
  if (!title) {
    window.alert('タイトルを入力してください。');
    return;
  }
  if (!qaProject.value) {
    window.alert('プロジェクトを選択してください。');
    return;
  }
  const dueAt = getDueTimestamp(qaDueDate.value, qaDueTime.value);
  const reminders = dueAt ? collectReminderValues(qaReminders) : [];
  const now = Date.now();
  const task = {
    id: crypto.randomUUID(),
    title,
    note: qaNote.value.trim(),
    status: qaStatus.value,
    priority: Number(qaPriority.value),
    projectId: qaProject.value,
    dueAt,
    reminders,
    createdAt: now,
    updatedAt: now,
    completedAt: qaStatus.value === 'done' ? now : null,
  };
  await putTask(task);
  quickAddForm.reset();
  qaPriority.value = '2';
  qaStatus.value = 'todo';
  updateReminderCheckboxState(qaReminders, qaDueDate, qaDueTime);
  await refreshData();
  switchView('today');
};

const startOfToday = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
};

const endOfToday = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).getTime();
};

const refreshProjectSelectors = () => {
  const options = getProjectOptions();
  const fillSelect = (select) => {
    select.innerHTML = '';
    options.forEach((project) => {
      const opt = document.createElement('option');
      opt.value = project.id;
      opt.textContent = project.name;
      select.appendChild(opt);
    });
  };
  fillSelect(qaProject);
  fillSelect(teProject);
  searchProject.innerHTML = '<option value="">すべて</option>';
  options.forEach((project) => {
    const opt = document.createElement('option');
    opt.value = project.id;
    opt.textContent = project.name;
    searchProject.appendChild(opt);
  });
};

const refreshData = async () => {
  projects = await getAllProjects();
  tasks = await getAllTasks();
  refreshProjectSelectors();
  renderToday();
  renderProjects();
  renderSearch();
  scheduleReminders();
};

const handleProjectSubmit = async (event) => {
  event.preventDefault();
  const name = projectNameInput.value.trim();
  if (!name) {
    window.alert('プロジェクト名を入力してください。');
    return;
  }
  const now = Date.now();
  if (editingProjectId) {
    const existing = projects.find((project) => project.id === editingProjectId);
    if (!existing) return;
    await putProject({ ...existing, name, updatedAt: now });
  } else {
    await putProject({
      id: crypto.randomUUID(),
      name,
      createdAt: now,
      updatedAt: now,
    });
  }
  closeProjectModal();
  await refreshData();
};

const buildExportData = () => ({
  schemaVersion: SCHEMA_VERSION,
  projects,
  tasks,
});

const exportData = async () => {
  const data = buildExportData();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `todo-export-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
};

const parseImportFile = () => {
  const file = importFile.files[0];
  if (!file) {
    window.alert('インポートするJSONファイルを選択してください。');
    return null;
  }
  return file.text();
};

const mergeImport = async (data) => {
  const incomingProjects = data.projects ?? [];
  const incomingTasks = data.tasks ?? [];
  const projectMap = new Map(projects.map((project) => [project.id, project]));
  const taskMap = new Map(tasks.map((task) => [task.id, task]));
  incomingProjects.forEach((project) => projectMap.set(project.id, project));
  incomingTasks.forEach((task) => taskMap.set(task.id, task));
  await bulkPut([...projectMap.values()], [...taskMap.values()]);
};

const overwriteImport = async (data) => {
  await clearAll();
  await bulkPut(data.projects ?? [], data.tasks ?? []);
};

const handleImport = async (mode) => {
  const text = await parseImportFile();
  if (!text) return;
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    window.alert('JSONの読み込みに失敗しました。');
    return;
  }
  if (!data || typeof data !== 'object') {
    window.alert('JSONの形式が正しくありません。');
    return;
  }
  const confirmed = window.confirm(
    mode === 'overwrite'
      ? 'すべてのデータを上書きします。よろしいですか？'
      : '既存データにマージします。よろしいですか？'
  );
  if (!confirmed) return;
  if (mode === 'overwrite') {
    await overwriteImport(data);
  } else {
    await mergeImport(data);
  }
  await ensureUncategorized();
  await refreshData();
};

const resetData = async () => {
  const confirmed = window.confirm('全データを初期化します。よろしいですか？');
  if (!confirmed) return;
  await clearAll();
  await ensureUncategorized();
  await refreshData();
};

const loadSampleData = async () => {
  const now = Date.now();
  const sampleProjects = [
    {
      id: UNCATEGORIZED_ID,
      name: '未分類',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      name: '大学',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      name: '制作',
      createdAt: now,
      updatedAt: now,
    },
  ];
  const sampleTasks = [
    {
      id: crypto.randomUUID(),
      title: 'レポート下書き',
      note: '参考文献リスト整理',
      status: 'todo',
      priority: 1,
      projectId: sampleProjects[1].id,
      dueAt: now + 1000 * 60 * 60 * 6,
      reminders: [60],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      title: 'ポートフォリオ更新',
      note: 'UI改善点を整理',
      status: 'doing',
      priority: 2,
      projectId: sampleProjects[2].id,
      dueAt: now + 1000 * 60 * 60 * 24 * 2,
      reminders: [180],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      title: 'ゼミの準備',
      note: '',
      status: 'done',
      priority: 3,
      projectId: sampleProjects[1].id,
      dueAt: null,
      reminders: [],
      createdAt: now,
      updatedAt: now,
      completedAt: now,
    },
  ];
  await clearAll();
  await bulkPut(sampleProjects, sampleTasks);
  await refreshData();
};

const refreshNotifiedSet = () => {
  const stored = localStorage.getItem(NOTIFIED_KEY);
  const now = Date.now();
  let parsed = stored ? JSON.parse(stored) : [];
  parsed = parsed.filter((item) => now - item.notifiedAt < 1000 * 60 * 60 * 48);
  localStorage.setItem(NOTIFIED_KEY, JSON.stringify(parsed));
  return parsed;
};

const addNotifiedReminder = (key) => {
  const entries = refreshNotifiedSet();
  entries.push({ key, notifiedAt: Date.now() });
  localStorage.setItem(NOTIFIED_KEY, JSON.stringify(entries));
};

const hasNotifiedReminder = (key) => {
  const entries = refreshNotifiedSet();
  return entries.some((entry) => entry.key === key);
};

const buildReminderKey = (taskId, remindAt) => `${taskId}:${remindAt}`;

const showReminderNotification = (task) => {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification('ToDo通知', {
      body: `${task.title} (${formatDateTime(task.dueAt)})`,
    });
  } else {
    const banner = document.createElement('div');
    banner.className = 'banner banner--info';
    banner.textContent = `通知: ${task.title} (${formatDateTime(task.dueAt)})`;
    document.body.appendChild(banner);
    setTimeout(() => banner.remove(), 5000);
  }
};

const scheduleReminders = () => {
  reminderTimers.forEach((timer) => clearTimeout(timer));
  reminderTimers = [];
  const now = Date.now();
  const horizon = now + 1000 * 60 * 60 * 6;
  tasks.forEach((task) => {
    if (!task.dueAt || !task.reminders?.length) return;
    task.reminders.forEach((offset) => {
      const remindAt = task.dueAt - offset * 60 * 1000;
      if (remindAt < now || remindAt > horizon) return;
      const key = buildReminderKey(task.id, remindAt);
      if (hasNotifiedReminder(key)) return;
      const timer = setTimeout(() => {
        addNotifiedReminder(key);
        showReminderNotification(task);
      }, remindAt - now);
      reminderTimers.push(timer);
    });
  });
  checkMissedReminders();
};

const checkMissedReminders = () => {
  const now = Date.now();
  const missed = [];
  tasks.forEach((task) => {
    if (!task.dueAt || !task.reminders?.length) return;
    task.reminders.forEach((offset) => {
      const remindAt = task.dueAt - offset * 60 * 1000;
      if (now - remindAt > 1000 * 60 * 60 * 24 || remindAt > now) return;
      const key = buildReminderKey(task.id, remindAt);
      if (hasNotifiedReminder(key)) return;
      missed.push({ task, remindAt, key });
    });
  });
  if (missed.length) {
    missedReminderBanner.classList.remove('hidden');
    missedReminderBanner.innerHTML = `
      <div>
        <strong>通知の取りこぼし</strong>
        <p>${missed
          .map((item) => `${item.task.title} (${formatDateTime(item.task.dueAt)})`)
          .join(' / ')}</p>
      </div>
      <button class="button button--ghost" id="dismiss-missed">確認</button>
    `;
    missedReminderBanner.querySelector('#dismiss-missed').addEventListener('click', () => {
      missed.forEach((item) => addNotifiedReminder(item.key));
      missedReminderBanner.classList.add('hidden');
    });
  } else {
    missedReminderBanner.classList.add('hidden');
  }
};

const updateShowCompletedPreference = () => {
  localStorage.setItem(SHOW_COMPLETED_KEY, toggleShowCompleted.checked ? '1' : '0');
};

const loadShowCompletedPreference = () => {
  toggleShowCompleted.checked = localStorage.getItem(SHOW_COMPLETED_KEY) === '1';
};

const init = async () => {
  await ensureUncategorized();
  await setMeta('schemaVersion', SCHEMA_VERSION);
  loadShowCompletedPreference();
  await refreshData();
  ensureOnboarding();
  updateNotificationStatus();
  themeSetting = localStorage.getItem(THEME_KEY) ?? 'auto';
  themeSelect.value = themeSetting;
  applyTheme();
  updateReminderCheckboxState(qaReminders, qaDueDate, qaDueTime);
};

navButtons.forEach((button) => {
  button.addEventListener('click', () => {
    switchView(button.dataset.view);
  });
});

qaDueDate.addEventListener('change', () =>
  updateReminderCheckboxState(qaReminders, qaDueDate, qaDueTime)
);
qaDueTime.addEventListener('change', () =>
  updateReminderCheckboxState(qaReminders, qaDueDate, qaDueTime)
);

taskEditorForm.addEventListener('submit', handleTaskEditorSubmit);
quickAddForm.addEventListener('submit', handleQuickAddSubmit);

teDueDate.addEventListener('change', () =>
  updateReminderCheckboxState(teReminders, teDueDate, teDueTime)
);
teDueTime.addEventListener('change', () =>
  updateReminderCheckboxState(teReminders, teDueDate, teDueTime)
);

addProjectButton.addEventListener('click', () => openProjectModal());
projectForm.addEventListener('submit', handleProjectSubmit);

searchInput.addEventListener('input', renderSearch);
searchStatus.addEventListener('change', renderSearch);
searchPriority.addEventListener('change', renderSearch);
searchProject.addEventListener('change', renderSearch);
searchDue.addEventListener('change', renderSearch);

themeSelect.addEventListener('change', () => {
  themeSetting = themeSelect.value;
  saveThemePreference();
  applyTheme();
});

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (themeSetting === 'auto') {
    applyTheme();
  }
});

updateNotificationStatus();

if ('Notification' in window) {
  testNotificationButton.addEventListener('click', async () => {
    if (Notification.permission !== 'granted') {
      await Notification.requestPermission();
    }
    updateNotificationStatus();
    if (Notification.permission === 'granted') {
      new Notification('テスト通知', { body: '通知のテストです。' });
    }
  });
}

exportButton.addEventListener('click', exportData);
importMergeButton.addEventListener('click', () => handleImport('merge'));
importOverwriteButton.addEventListener('click', () => handleImport('overwrite'));
resetButton.addEventListener('click', resetData);
loadSampleButton.addEventListener('click', loadSampleData);

const dismissOnboardingButton = document.getElementById('dismiss-onboarding');
if (dismissOnboardingButton) {
  dismissOnboardingButton.addEventListener('click', dismissOnboarding);
}

const closeTaskEditorButton = document.getElementById('close-task-editor');
if (closeTaskEditorButton) {
  closeTaskEditorButton.addEventListener('click', closeTaskEditor);
}

const closeProjectModalButton = document.getElementById('close-project-modal');
if (closeProjectModalButton) {
  closeProjectModalButton.addEventListener('click', closeProjectModal);
}

toggleShowCompleted.addEventListener('change', () => {
  updateShowCompletedPreference();
  renderToday();
});

window.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    scheduleReminders();
  }
});

setInterval(() => {
  scheduleReminders();
}, 60 * 1000);

init();
