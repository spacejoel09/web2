const API = 'https://dummyjson.com/todos';
const STORAGE_KEY = 'taskday.v1';
const $ = (selector) => document.querySelector(selector);

const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
const taskList = $('#taskList');
const completedList = $('#completedList');
const input = $('#quickTaskInput');
let tasks = saved.tasks || [];
let filter = 'tasks';
let selectedId = null;
let showCompleted = false;
let customLists = saved.lists || [];
let pendingMeta = {};
let sortBy = 'created';
let groupByCategory = false;

function save() {
	localStorage.setItem(STORAGE_KEY, JSON.stringify({ tasks, lists: customLists }));
}

function setApiStatus(message, offline = false) {
	$('#apiStatusText').textContent = message;
	$('#apiStatus').classList.toggle('is-offline', offline);
}

function escapeHtml(text) {
	return String(text).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function matches(task) {
	if (filter === 'important') return task.important;
	if (filter === 'planned') return task.dueDate;
	if (filter === 'today') return task.myDay || task.dueDate === new Date().toISOString().slice(0, 10);
	if (filter.startsWith('list:')) return task.listId === filter.slice(5);
	return filter !== 'tasks' || task.listId === 'tasks';
}

function taskHtml(task) {
	const details = [task.dueDate && `Due: ${task.dueDate}`, task.reminder, task.repeat].filter(Boolean).join(' · ');
	return `<li class="task-item ${task.completed ? 'completed' : ''}" data-id="${escapeHtml(task.id)}">
		<button class="task-check" data-action="complete" aria-label="Mark as complete"></button>
		<button class="task-copy" data-action="open"><strong>${escapeHtml(task.title)}</strong>${details ? `<small>${escapeHtml(details)}</small>` : ''}</button>
		<button class="task-star ${task.important ? 'starred' : ''}" data-action="important" aria-label="Important task"><svg viewBox="0 0 24 24"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/></svg></button>
	</li>`;
}

function sortTasks(list) {
	const sorters = {
		important: (a, b) => Number(b.important) - Number(a.important),
		completed: (a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''),
		myday: (a, b) => Number(b.myDay) - Number(a.myDay),
		alphabetic: (a, b) => a.title.localeCompare(b.title),
		created: (a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''),
	};
	return list.sort(sorters[sortBy] || sorters.created);
}

function renderTaskList(list, element) {
	if (!groupByCategory) {
		element.innerHTML = list.map(taskHtml).join('');
		return;
	}
	const groups = list.reduce((result, task) => {
		const name = task.category || 'No Category';
		(result[name] ||= []).push(task);
		return result;
	}, {});
	element.innerHTML = Object.entries(groups).map(([name, group]) => `<li class="task-group-label">${escapeHtml(name)}</li>${group.map(taskHtml).join('')}`).join('');
}

function render() {
	const visible = tasks.filter(matches);
	const active = sortTasks(visible.filter(task => !task.completed));
	const done = sortTasks(visible.filter(task => task.completed));
	renderTaskList(active, taskList);
	renderTaskList(done, completedList);
	completedList.classList.toggle('collapsed', !showCompleted);
	$('#completedCount').textContent = done.length;
	$('#completedToggle').hidden = !done.length;
	$('#emptyState').hidden = visible.length > 0;
	$('#pageTitle').textContent = filter === 'important' ? 'Important' : filter.startsWith('list:') ? customLists.find(list => `list:${list.id}` === filter)?.name || 'Tasks' : filter === 'today' ? 'My Day' : filter === 'planned' ? 'Planned' : 'Tasks';
	$('.nav-item.active')?.classList.remove('active');
	$(`.nav-item[data-view="${filter}"]`)?.classList.add('active');
	if (selectedId) updateDetails();
	showLists();
}

function showLists() {
	document.querySelectorAll('.custom-nav-item').forEach(item => item.remove());
	const nav = $('.sidebar-nav');
	customLists.forEach(list => {
		const button = document.createElement('button');
		button.className = `nav-item custom-nav-item ${filter === `list:${list.id}` ? 'active' : ''}`;
		button.dataset.list = list.id;
		button.innerHTML = `<span>${escapeHtml(list.name)}</span>`;
		nav.append(button);
	});
}

async function sync(task, method) {
	if (!navigator.onLine) return setApiStatus('Offline · saved on this device', true);
	if (method !== 'POST' && !task.remoteId) return;
	try {
		const url = method === 'POST' ? `${API}/add` : `${API}/${task.remoteId}`;
		const response = await fetch(url, {
			method,
			headers: { 'Content-Type': 'application/json' },
			body: method === 'DELETE' ? undefined : JSON.stringify({ todo: task.title, completed: task.completed, userId: 1 }),
		});
		if (!response.ok) throw new Error('API error');
		const result = await response.json();
		if (method === 'POST') { task.remoteId = result.id; save(); }
		setApiStatus('DummyJSON demo connected');
	} catch {
		setApiStatus('API unavailable · saved on this device', true);
	}
}

async function fetchRandomTodos(limit = 8) {
	const metadataResponse = await fetch(`${API}?limit=1`);
	if (!metadataResponse.ok) throw new Error('API error');
	const metadata = await metadataResponse.json();
	const maxSkip = Math.max(0, Number(metadata.total) - limit);
	const skip = Math.floor(Math.random() * (maxSkip + 1));
	const response = await fetch(`${API}?limit=${limit}&skip=${skip}`);
	if (!response.ok) throw new Error('API error');
	const data = await response.json();
	return data.todos;
}

function isApiSample(task) {
	return task.source === 'api' || (task.remoteId && task.id === `api-${task.remoteId}`);
}

function addTask() {
	const title = input.value.trim();
	if (!title) return;
	const task = { id: `local-${Date.now()}`, title, completed: false, important: filter === 'important', myDay: filter === 'today', listId: filter.startsWith('list:') ? filter.slice(5) : 'tasks', createdAt: new Date().toISOString(), ...pendingMeta };
	tasks.unshift(task);
	pendingMeta = {};
	document.querySelectorAll('.quick-task-tools [data-menu]').forEach(button => {
		button.classList.remove('selected');
		button.setAttribute('aria-pressed', 'false');
	});
	input.value = '';
	save(); render(); sync(task, 'POST');
}

function updateDetails() {
	const task = tasks.find(item => item.id === selectedId);
	if (!task) return closeDetails();
	$('#settingsTaskTitle').textContent = task.title;
	$('#settingsTaskStar').classList.toggle('starred', task.important);
}

function closeDetails() {
	selectedId = null;
	$('#settingsPanel').hidden = true;
}

function handleTaskClick(event) {
	const row = event.target.closest('.task-item');
	if (!row) return;
	const task = tasks.find(item => item.id === row.dataset.id);
	if (!task) return;
	const action = event.target.closest('[data-action]')?.dataset.action;
	if (action === 'open') {
		selectedId = task.id;
		$('#settingsPanel').hidden = false;
		updateDetails();
		return;
	}
	if (action === 'complete') {
		task.completed = !task.completed;
		task.completedAt = task.completed ? new Date().toISOString() : '';
	}
	if (action === 'important') task.important = !task.important;
	save(); render(); sync(task, 'PUT');
}

// Demo todos are refreshed from a random API page; user-created tasks stay local.
async function loadTasks() {
	const randomButton = $('#randomTasksButton');
	randomButton.disabled = true;
	setApiStatus('Connecting to DummyJSON…');
	try {
		const todos = await fetchRandomTodos();
		const importantSamples = tasks.filter(task => isApiSample(task) && task.important);
		const importantSampleIds = new Set(importantSamples.map(task => String(task.remoteId ?? task.id)));
		tasks = [
			...tasks.filter(task => !isApiSample(task)),
			...importantSamples,
			...todos
				.filter(todo => !importantSampleIds.has(String(todo.id)))
				.map(todo => ({ id: `api-${todo.id}`, remoteId: todo.id, title: todo.todo, completed: todo.completed, important: false, listId: 'tasks', source: 'api' })),
		];
		save();
		setApiStatus('DummyJSON demo connected');
	} catch {
		setApiStatus('API unavailable · saved on this device', true);
	} finally {
		randomButton.disabled = false;
		render();
	}
}

$('#quickAddButton').addEventListener('click', addTask);
$('#randomTasksButton').addEventListener('click', loadTasks);
input.addEventListener('keydown', event => { if (event.key === 'Enter') addTask(); });
taskList.addEventListener('click', handleTaskClick);
completedList.addEventListener('click', handleTaskClick);
$('#completedToggle').addEventListener('click', () => { showCompleted = !showCompleted; render(); });
$('.sidebar-nav').addEventListener('click', event => {
	const item = event.target.closest('.nav-item');
	if (!item) return;
	filter = item.dataset.list ? `list:${item.dataset.list}` : item.dataset.view;
	closeMenus();
	if (window.innerWidth <= 760) closeSidebar();
	render();
});
$('#newListButton').addEventListener('click', () => {
	const name = prompt('Name your new list:')?.trim();
	if (!name) return;
	const list = { id: String(Date.now()), name };
	customLists.push(list); filter = `list:${list.id}`; save(); render();
});
$('#settingsTaskStar').addEventListener('click', () => {
	const task = tasks.find(item => item.id === selectedId);
	if (task) { task.important = !task.important; save(); render(); sync(task, 'PUT'); }
});
$('#settingsPanel').addEventListener('click', event => {
	if (!event.target.closest('[data-action="delete"]')) return;
	const task = tasks.find(item => item.id === selectedId);
	if (task) { tasks = tasks.filter(item => item !== task); save(); sync(task, 'DELETE'); render(); closeDetails(); }
});
$('#closeSettingsPanel').addEventListener('click', closeDetails);

function closeMenus() {
	document.querySelectorAll('.menu-popover').forEach(menu => { menu.hidden = true; });
	$('#popoverBackdrop').hidden = true;
	document.querySelectorAll('[data-menu]').forEach(button => button.setAttribute('aria-expanded', 'false'));
}

function openMenu(button) {
	const menu = $(`#${button.dataset.menu}Menu`);
	if (!menu) return;
	closeMenus();
	menu.hidden = false;
	const rect = button.getBoundingClientRect();
	const left = Math.min(rect.left, window.innerWidth - menu.offsetWidth - 8);
	const top = Math.min(rect.bottom + 6, window.innerHeight - menu.offsetHeight - 8);
	menu.style.left = `${Math.max(8, left)}px`;
	menu.style.top = `${Math.max(8, top)}px`;
	button.setAttribute('aria-expanded', 'true');
	$('#popoverBackdrop').hidden = false;
}

function chooseMeta(type, value) {
	if (value === 'custom') {
		const promptText = type === 'dueDate' ? 'Date (YYYY-MM-DD):' : type === 'reminder' ? 'Reminder:' : 'Repeat Interval:';
		value = prompt(promptText, type === 'dueDate' ? localDate() : '');
		if (!value) return closeMenus();
	}
	if (type === 'dueDate') {
		const date = new Date();
		if (value === 'today') value = localDate();
		if (value === 'tomorrow' || value === 'next-week') {
			date.setDate(date.getDate() + (value === 'tomorrow' ? 1 : 7));
			value = localDate(date);
		}
	}
	if (type === 'reminder') value = ({ 'later-today': 'Later today', tomorrow: 'Tomorrow', 'next-week': 'Next week' })[value] || value;
	if (type === 'repeat') value = ({ daily: 'Daily', weekdays: 'Weekdays', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' })[value] || value;
	pendingMeta[type] = value;
	const trigger = $(`.quick-task-tools [data-menu="${type}"]`);
	trigger?.classList.add('selected');
	trigger?.setAttribute('aria-pressed', 'true');
	closeMenus();
}

function localDate(date = new Date()) {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	return `${year}-${month}-${day}`;
}

document.addEventListener('click', event => {
	const trigger = event.target.closest('[data-menu]');
	if (trigger) {
		const menu = $(`#${trigger.dataset.menu}Menu`);
		if (menu && !menu.hidden) closeMenus();
		else openMenu(trigger);
		return;
	}
	const meta = event.target.closest('[data-meta-choice]');
	if (meta) return chooseMeta(meta.dataset.metaChoice, meta.dataset.value);
	const sort = event.target.closest('[data-sort]');
	if (sort) { sortBy = sort.dataset.sort; closeMenus(); render(); return; }
	const group = event.target.closest('[data-group="category"]');
	if (group) {
		groupByCategory = !groupByCategory;
		group.classList.toggle('selected', groupByCategory);
		group.setAttribute('aria-pressed', String(groupByCategory));
		closeMenus(); render();
	}
	if (event.target.closest('[data-list-action="print"]')) { closeMenus(); window.print(); }
});

$('#popoverBackdrop').addEventListener('click', closeMenus);

const menuButton = $('.menu-button');
const sidebar = $('#sidebar');
const sidebarBackdrop = $('#sidebarBackdrop');
function closeSidebar() {
	sidebar.classList.remove('mobile-open');
	sidebarBackdrop.hidden = true;
	menuButton.setAttribute('aria-expanded', 'false');
}
menuButton.addEventListener('click', () => {
	if (window.innerWidth <= 760) {
		const opened = sidebar.classList.toggle('mobile-open');
		sidebarBackdrop.hidden = !opened;
		menuButton.setAttribute('aria-expanded', String(opened));
	} else {
		const collapsed = $('.app-shell').classList.toggle('sidebar-collapsed');
		menuButton.setAttribute('aria-expanded', String(!collapsed));
	}
});
sidebarBackdrop.addEventListener('click', closeSidebar);
document.addEventListener('keydown', event => {
	if (event.key === 'Escape') {
		closeMenus();
		if (window.innerWidth <= 760) closeSidebar();
	}
});
window.addEventListener('resize', closeMenus);

$('.settings-step').style.display = 'none';
$('.settings-add-note').style.display = 'none';
$('.settings-group').hidden = false;
$('.settings-group').querySelectorAll('button').forEach(button => {
	button.style.display = button.dataset.taskMeta === 'category' ? '' : 'none';
});
$('.settings-group [data-task-meta="category"]').addEventListener('click', () => {
	const task = tasks.find(item => item.id === selectedId);
	if (!task) return;
	const category = prompt('Category:', task.category || 'Personal')?.trim();
	if (!category) return;
	task.category = category;
	save(); render();
});
document.querySelectorAll('.nav-item[data-view="today"], .nav-item[data-view="planned"], .nav-item[data-view="assigned"]').forEach(item => { item.style.display = 'none'; });
render();
loadTasks();
