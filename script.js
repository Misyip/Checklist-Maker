// Fully blank initial default data schema with 1 column, 1 row, and example text
const defaultData = {
  title: "My Custom Tracker",
  subtitle: "Example description for your checklist table",
  columns: [
    { id: "col_example", title: "Example Column" }
  ],
  rows: [
    { 
      id: "row_1", 
      done: false, 
      isOptional: false, 
      cells: { 
        col_example: "Example Row Item" 
      } 
    }
  ]
};

let appState = null;
let currentFilter = 'all';
let isEditingMode = false;
let db = null;

// --- IndexedDB Connection ---
function initDB() {
  const request = indexedDB.open('DynamicTrackerDB_v3', 1);

  request.onupgradeneeded = (e) => {
    const dbInstance = e.target.result;
    if (!dbInstance.objectStoreNames.contains('app_data')) {
      dbInstance.createObjectStore('app_data');
    }
  };

  request.onsuccess = (e) => {
    db = e.target.result;
    loadState();
  };

  request.onerror = (e) => {
    console.warn('IndexedDB unavailable. Using LocalStorage fallback.', e);
    loadStateLocalStorage();
  };
}

function loadState() {
  if (!db) {
    loadStateLocalStorage();
    return;
  }

  const tx = db.transaction('app_data', 'readonly');
  const store = tx.objectStore('app_data');
  const getReq = store.get('current_state');

  getReq.onsuccess = () => {
    if (getReq.result) {
      appState = getReq.result;
    } else {
      appState = JSON.parse(JSON.stringify(defaultData));
      saveState();
    }
    renderApp();
  };
}

function saveState() {
  if (!appState) return;

  if (db) {
    const tx = db.transaction('app_data', 'readwrite');
    const store = tx.objectStore('app_data');
    store.put(appState, 'current_state');
  }
  localStorage.setItem('dynamic_tracker_state_v3', JSON.stringify(appState));
}

function loadStateLocalStorage() {
  const stored = localStorage.getItem('dynamic_tracker_state_v3');
  if (stored) {
    appState = JSON.parse(stored);
  } else {
    appState = JSON.parse(JSON.stringify(defaultData));
  }
  renderApp();
}

// --- Mode Toggle Logic ---
function toggleEditMode() {
  isEditingMode = !isEditingMode;
  const body = document.getElementById('appBody');
  const btn = document.getElementById('modeToggleBtn');
  const modeIcon = document.getElementById('modeIcon');
  const editElements = document.querySelectorAll('.edit-only-group');

  if (isEditingMode) {
    body.className = 'edit-mode-active';
    btn.className = 'btn btn-mode editing';
    modeIcon.innerText = 'lock_open';
    document.getElementById('pageTitle').setAttribute('contenteditable', 'true');
    document.getElementById('pageSubtitle').setAttribute('contenteditable', 'true');
    editElements.forEach(el => el.style.display = 'inline-flex');
  } else {
    body.className = 'view-mode';
    btn.className = 'btn btn-mode';
    modeIcon.innerText = 'lock';
    document.getElementById('pageTitle').removeAttribute('contenteditable');
    document.getElementById('pageSubtitle').removeAttribute('contenteditable');
    editElements.forEach(el => el.style.display = 'none');
  }
  renderTable();
}

// --- Core UI Rendering ---
function renderApp() {
  document.getElementById('pageTitle').innerText = appState.title || "My Custom Tracker";
  document.getElementById('pageSubtitle').innerText = appState.subtitle || "Example description";

  renderTable();
  updateProgress();
}

function saveHeaderDetails() {
  if (!isEditingMode) return;
  appState.title = document.getElementById('pageTitle').innerText.trim();
  appState.subtitle = document.getElementById('pageSubtitle').innerText.trim();
  saveState();
}

function renderTable() {
  const search = document.getElementById('searchInput').value.toLowerCase().trim();
  const thead = document.getElementById('tableHead');
  const tbody = document.getElementById('tableBody');

  // 1. Render Table Header
  let headHTML = '<tr>';
  headHTML += '<th class="checkbox-cell">Done</th>';
  
  appState.columns.forEach(col => {
    headHTML += `
      <th>
        <div class="th-content">
          ${isEditingMode 
            ? `<span class="th-title" contenteditable="true" onblur="updateColumnTitle('${col.id}', this)">${col.title}</span>`
            : `<span>${col.title}</span>`
          }
          ${isEditingMode && appState.columns.length > 1 ? `<button class="btn-del-col" onclick="deleteColumn('${col.id}')" title="Delete Column">✕</button>` : ''}
        </div>
      </th>
    `;
  });

  headHTML += '<th>Status</th>';
  if (isEditingMode) {
    headHTML += '<th class="action-cell">Del</th>';
  }
  headHTML += '</tr>';
  thead.innerHTML = headHTML;

  // 2. Render Table Rows
  tbody.innerHTML = '';
  
  const filteredRows = appState.rows.filter(row => {
    const rowText = Object.values(row.cells).join(' ').toLowerCase();
    const matchesSearch = rowText.includes(search);
    if (!matchesSearch) return false;

    if (currentFilter === 'pending') return !row.done && !row.isOptional;
    if (currentFilter === 'completed') return row.done && !row.isOptional;
    if (currentFilter === 'optional') return row.isOptional;

    return true;
  });

  filteredRows.forEach(row => {
    const tr = document.createElement('tr');
    
    let rowStatusClass = 'status-pending';
    if (row.isOptional) rowStatusClass = 'status-optional';
    else if (row.done) rowStatusClass = 'status-done';

    tr.className = `row-item ${rowStatusClass}`;

    let rowHTML = '';
    
    // Checkbox Cell
    rowHTML += `
      <td class="checkbox-cell">
        <input type="checkbox" class="custom-checkbox" ${row.done ? 'checked' : ''} ${row.isOptional ? 'disabled' : ''} onchange="toggleRowDone('${row.id}')">
      </td>
    `;

    // Dynamic Text Data Cells
    appState.columns.forEach(col => {
      const cellVal = row.cells[col.id] !== undefined ? row.cells[col.id] : '';
      if (isEditingMode) {
        rowHTML += `<td class="editable-cell" contenteditable="true" onblur="updateCell('${row.id}', '${col.id}', this)">${cellVal}</td>`;
      } else {
        rowHTML += `<td>${cellVal}</td>`;
      }
    });

    // Type / Optional Status Select
    if (isEditingMode) {
      rowHTML += `
        <td>
          <select class="status-select" onchange="updateRowType('${row.id}', this.value)">
            <option value="tracked" ${!row.isOptional ? 'selected' : ''}>Tracked</option>
            <option value="optional" ${row.isOptional ? 'selected' : ''}>Optional</option>
          </select>
        </td>
      `;
    } else {
      let badgeText = row.isOptional ? 'Optional' : (row.done ? 'Completed' : 'Pending');
      let badgeColor = row.isOptional ? 'var(--accent-gray)' : (row.done ? 'var(--accent-green)' : 'var(--accent-red)');
      rowHTML += `<td><span style="color: ${badgeColor}; font-weight: 700; text-transform: uppercase; font-size: 0.85rem;">${badgeText}</span></td>`;
    }

    // Row Delete Action (Edit mode only)
    if (isEditingMode) {
      rowHTML += `
        <td class="action-cell">
          <button class="btn-del-row" onclick="deleteRow('${row.id}')" title="Delete Row"><span class="material-icons">delete_sweep</span></button>
        </td>
      `;
    }

    tr.innerHTML = rowHTML;
    tbody.appendChild(tr);
  });
}

// --- Data Modification Handlers ---
function updateColumnTitle(colId, element) {
  if (!isEditingMode) return;
  const newTitle = element.innerText.trim();
  const col = appState.columns.find(c => c.id === colId);
  if (col) {
    col.title = newTitle || "Column";
    saveState();
  }
}

function addColumn() {
  if (!isEditingMode) return;
  const newColId = 'col_' + Date.now();
  appState.columns.push({ id: newColId, title: 'New Column' });
  appState.rows.forEach(r => {
    r.cells[newColId] = '';
  });
  saveState();
  renderApp();
}

function deleteColumn(colId) {
  if (!isEditingMode) return;
  if (appState.columns.length <= 1) {
    alert('You must have at least one text column.');
    return;
  }
  appState.columns = appState.columns.filter(c => c.id !== colId);
  appState.rows.forEach(r => {
    delete r.cells[colId];
  });
  saveState();
  renderApp();
}

function addRow() {
  if (!isEditingMode) return;
  const newRowId = 'row_' + Date.now();
  const newCells = {};
  appState.columns.forEach(c => {
    newCells[c.id] = '';
  });

  appState.rows.push({
    id: newRowId,
    done: false,
    isOptional: false,
    cells: newCells
  });

  saveState();
  renderApp();
}

function deleteRow(rowId) {
  if (!isEditingMode) return;
  appState.rows = appState.rows.filter(r => r.id !== rowId);
  saveState();
  renderApp();
}

function updateCell(rowId, colId, element) {
  if (!isEditingMode) return;
  const row = appState.rows.find(r => r.id === rowId);
  if (row) {
    row.cells[colId] = element.innerText.trim();
    saveState();
  }
}

function toggleRowDone(rowId) {
  const row = appState.rows.find(r => r.id === rowId);
  if (row && !row.isOptional) {
    row.done = !row.done;
    saveState();
    renderTable();
    updateProgress();
  }
}

function updateRowType(rowId, val) {
  if (!isEditingMode) return;
  const row = appState.rows.find(r => r.id === rowId);
  if (row) {
    row.isOptional = (val === 'optional');
    if (row.isOptional) row.done = false;
    saveState();
    renderTable();
    updateProgress();
  }
}

function updateProgress() {
  const trackedRows = appState.rows.filter(r => !r.isOptional);
  const totalTracked = trackedRows.length;
  const completedCount = trackedRows.filter(r => r.done).length;
  const percentage = totalTracked > 0 ? Math.round((completedCount / totalTracked) * 100) : 0;

  document.getElementById('progressText').innerText = `${percentage}% (${completedCount} / ${totalTracked})`;
  document.getElementById('progressBar').style.width = `${percentage}%`;
}

function setFilter(filter, btn) {
  currentFilter = filter;
  document.querySelectorAll('.btn-filter').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderTable();
}

function resetTracker() {
  if (!isEditingMode) return;
  if (!confirm('Are you sure you want to clear the table? All unsaved changes will be lost.')) return;
  appState = JSON.parse(JSON.stringify(defaultData));
  saveState();
  renderApp();
}

// --- File Import & Export ---
function exportData() {
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(appState, null, 2));
  const downloadAnchor = document.createElement('a');
  const filename = (appState.title || 'tracker_table').toLowerCase().replace(/[^a-z0-9]/g, '_') + '.json';
  
  downloadAnchor.setAttribute("href", dataStr);
  downloadAnchor.setAttribute("download", filename);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
}

function importData(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const parsed = JSON.parse(e.target.result);
      if (parsed && Array.isArray(parsed.columns) && Array.isArray(parsed.rows)) {
        appState = parsed;
        if (isEditingMode) toggleEditMode();
        saveState();
        renderApp();
        alert('Table successfully imported and loaded!');
      } else {
        alert('Invalid file structure. Please upload a valid tracker JSON file.');
      }
    } catch (err) {
      alert('Failed to parse file: ' + err.message);
    }
  };
  reader.readAsText(file);
  event.target.value = ''; // Reset file input
}

// Initialize Database & Application
window.addEventListener('DOMContentLoaded', initDB);
