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
	return `<li class="task-item ${task.completed ? 'completed' : ''}" data-id="${escapeHtml(task.id)}">
		<button class="task-check" data-action="complete" aria-label="Отметить задачу"></button>
		<button class="task-copy" data-action="open"><strong>${escapeHtml(task.title)}</strong></button>
		<button class="task-star ${task.important ? 'starred' : ''}" data-action="important" aria-label="Важная задача"><svg viewBox="0 0 24 24"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/></svg></button>
	</li>`;
}

function render() {
	const visible = tasks.filter(matches);
	const active = visible.filter(task => !task.completed);
	const done = visible.filter(task => task.completed);
	taskList.innerHTML = active.map(taskHtml).join('');
	completedList.innerHTML = done.map(taskHtml).join('');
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

function addTask() {
	const title = input.value.trim();
	if (!title) return;
	const task = { id: `local-${Date.now()}`, title, completed: false, important: filter === 'important', myDay: filter === 'today', listId: filter.startsWith('list:') ? filter.slice(5) : 'tasks' };
	tasks.unshift(task);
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
	if (action === 'complete') task.completed = !task.completed;
	if (action === 'important') task.important = !task.important;
	save(); render(); sync(task, 'PUT');
}

// The linked API is a demo: write requests are echoed, while tasks stay saved locally
async function loadTasks() {
	setApiStatus('Connecting to DummyJSON…');
	try {
		const response = await fetch(`${API}?limit=8`);
		if (!response.ok) throw new Error('API error');
		const data = await response.json();
		if (!tasks.length) {
			tasks = data.todos.map(todo => ({ id: `api-${todo.id}`, remoteId: todo.id, title: todo.todo, completed: todo.completed, important: false, listId: 'tasks' }));
			save();
		}
		setApiStatus('DummyJSON demo connected');
	} catch {
		setApiStatus('API unavailable · saved on this device', true);
	}
	render();
}

$('#quickAddButton').addEventListener('click', addTask);
input.addEventListener('keydown', event => { if (event.key === 'Enter') addTask(); });
taskList.addEventListener('click', handleTaskClick);
completedList.addEventListener('click', handleTaskClick);
$('#completedToggle').addEventListener('click', () => { showCompleted = !showCompleted; render(); });
$('.sidebar-nav').addEventListener('click', event => {
	const item = event.target.closest('.nav-item');
	if (!item) return;
	filter = item.dataset.list ? `list:${item.dataset.list}` : item.dataset.view;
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

// Keep the simple task flow focused; advanced controls in the template are hidden
document.querySelectorAll('[data-menu], [data-meta-choice], .settings-step, .settings-group, .settings-add-note').forEach(item => item.hidden = true);
document.querySelectorAll('.nav-item[data-view="today"], .nav-item[data-view="planned"], .nav-item[data-view="assigned"]').forEach(item => item.hidden = true);
render();
loadTasks();
