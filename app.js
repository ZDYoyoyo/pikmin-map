/* 皮克敏蘑菇地圖 — 雛形
 * 資料模型採「玩家共筆回報」：蘑菇位置、種類（難度/花瓣）、打菇人數皆由使用者回報。
 * 目前資料存在瀏覽器 localStorage，之後可替換成後端 API。
 */

// ── 蘑菇種類 / 難度定義（對應 Pikmin Bloom 的花瓣難度 1–6）──────────────
const LEVELS = {
  1: { name: "迷你菇",   petals: "1 花瓣", color: "#b9e08a", pikmin: "約 8 隻" },
  2: { name: "小型菇",   petals: "2 花瓣", color: "#8fd66f", pikmin: "約 16 隻" },
  3: { name: "中型菇",   petals: "3 花瓣", color: "#f2c14e", pikmin: "約 24 隻" },
  4: { name: "大型菇",   petals: "4 花瓣", color: "#f2913d", pikmin: "約 40 隻" },
  5: { name: "巨型菇",   petals: "5 花瓣", color: "#e8623d", pikmin: "約 60 隻" },
  6: { name: "超巨型菇", petals: "6 花瓣", color: "#c0392b", pikmin: "約 80 隻＋多人" },
};

const STORAGE_KEY = "pikmin-mushrooms-v1";
const el = (id) => document.getElementById(id);

let mushrooms = [];
let markers = {};       // id -> L.marker
let picking = false;    // 回報時：正在地圖上選點
let editing = null;     // 正在編輯的蘑菇（null = 新增）
let pickedLatLng = null;

// ── 地圖 ─────────────────────────────────────────────────────────────
const map = L.map("map", { zoomControl: true }).setView([25.0375, 121.5615], 15);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "&copy; OpenStreetMap",
  maxZoom: 19,
}).addTo(map);

map.on("click", (e) => {
  if (!picking) return;
  pickedLatLng = e.latlng;
  el("modal-hint").textContent =
    `已選位置：${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`;
  stopPicking();
});

// ── 資料存取 ─────────────────────────────────────────────────────────
async function loadData() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    mushrooms = JSON.parse(saved);
    return;
  }
  try {
    const res = await fetch("data/mushrooms.json");
    mushrooms = await res.json();
  } catch (e) {
    mushrooms = [];
  }
  save();
}
function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(mushrooms));
}

// ── 標記樣式 ─────────────────────────────────────────────────────────
function markerIcon(m) {
  const lv = LEVELS[m.level];
  const size = 26 + m.level * 3;
  const op = m.active ? 1 : 0.45;
  return L.divIcon({
    className: "",
    html: `<div class="mk" style="width:${size}px;height:${size}px;background:${lv.color};opacity:${op}">${m.people}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function popupHtml(m) {
  const lv = LEVELS[m.level];
  return `<div class="popup">
    <h3>${escapeHtml(m.name || lv.name)}</h3>
    <div class="p-meta">${lv.name} · ${lv.petals} · 建議皮克敏 ${lv.pikmin}</div>
    <div>目前打菇人數</div>
    <div class="p-people">👥 ${m.people}</div>
    <div class="row">
      <button onclick="joinFight('${m.id}')">＋ 我要加入打菇</button>
    </div>
    <div class="row">
      <button onclick="toggleActive('${m.id}')">${m.active ? "標記為已打完" : "重新開啟"}</button>
      <button onclick="editMushroom('${m.id}')">編輯</button>
    </div>
  </div>`;
}

// ── 渲染 ─────────────────────────────────────────────────────────────
function render() {
  // 清除舊標記
  Object.values(markers).forEach((mk) => map.removeLayer(mk));
  markers = {};

  const list = filteredSorted();

  list.forEach((m) => {
    const mk = L.marker([m.lat, m.lng], { icon: markerIcon(m) })
      .addTo(map)
      .bindPopup(popupHtml(m));
    markers[m.id] = mk;
  });

  renderList(list);
  renderStats();
}

function renderList(list) {
  const ul = el("list");
  ul.innerHTML = "";
  if (list.length === 0) {
    ul.innerHTML = `<li style="padding:16px;color:var(--muted);font-size:13px">沒有符合條件的蘑菇。試試回報一個吧！</li>`;
    return;
  }
  list.forEach((m) => {
    const lv = LEVELS[m.level];
    const li = document.createElement("li");
    li.className = "item" + (m.active ? "" : " done");
    li.innerHTML = `
      <div class="item-top">
        <span class="item-name"><span class="dot ${m.active ? "active" : "done"}"></span>${escapeHtml(m.name || lv.name)}</span>
        <span class="badge" style="background:${lv.color}">${lv.name}</span>
      </div>
      <div class="item-meta">
        <span>${lv.petals}</span>
        <span class="people">👥 ${m.people} 人打菇</span>
        <span>${m.active ? "進行中" : "已打完"}</span>
      </div>`;
    li.onclick = () => {
      map.flyTo([m.lat, m.lng], 17);
      markers[m.id] && markers[m.id].openPopup();
    };
    ul.appendChild(li);
  });
}

function renderStats() {
  el("stat-total").textContent = mushrooms.length;
  el("stat-active").textContent = mushrooms.filter((m) => m.active).length;
  el("stat-people").textContent = mushrooms.reduce((s, m) => s + Number(m.people || 0), 0);
}

function filteredSorted() {
  const q = el("search").value.trim().toLowerCase();
  const lvFilter = el("filter-level").value;
  const onlyActive = el("filter-active").checked;
  const sortBy = el("sort").value;

  let arr = mushrooms.filter((m) => {
    if (lvFilter && String(m.level) !== lvFilter) return false;
    if (onlyActive && !m.active) return false;
    if (q) {
      const hay = (m.name || "") + " " + LEVELS[m.level].name;
      if (!hay.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  arr.sort((a, b) => {
    if (sortBy === "people") return b.people - a.people;
    if (sortBy === "level") return b.level - a.level;
    return new Date(b.reportedAt) - new Date(a.reportedAt);
  });
  return arr;
}

// ── 互動 ─────────────────────────────────────────────────────────────
window.joinFight = (id) => {
  const m = mushrooms.find((x) => x.id === id);
  if (!m) return;
  m.people += 1;
  save();
  render();
  markers[id] && markers[id].openPopup();
  toast(`已加入！${m.name || LEVELS[m.level].name} 目前 ${m.people} 人打菇`);
};

window.toggleActive = (id) => {
  const m = mushrooms.find((x) => x.id === id);
  if (!m) return;
  m.active = !m.active;
  save();
  render();
};

window.editMushroom = (id) => {
  const m = mushrooms.find((x) => x.id === id);
  if (!m) return;
  openModal(m);
};

// ── 回報 / 編輯 對話框 ───────────────────────────────────────────────
function openModal(m) {
  editing = m || null;
  pickedLatLng = m ? L.latLng(m.lat, m.lng) : null;
  el("modal-title").textContent = m ? "編輯蘑菇" : "回報新蘑菇";
  el("modal-hint").textContent = m
    ? "修改資料後按儲存。"
    : "在地圖上點一下選擇位置，或使用地圖目前中心點。";
  el("f-name").value = m ? m.name || "" : "";
  el("f-level").value = m ? m.level : 3;
  el("f-people").value = m ? m.people : 1;
  el("f-active").checked = m ? m.active : true;
  el("modal").classList.remove("hidden");

  if (!m) startPicking();
}

function closeModal() {
  el("modal").classList.add("hidden");
  stopPicking();
  editing = null;
}

function saveModal() {
  const latlng = pickedLatLng || map.getCenter();
  const data = {
    name: el("f-name").value.trim(),
    level: Number(el("f-level").value),
    people: Math.max(0, Number(el("f-people").value) || 0),
    active: el("f-active").checked,
    lat: latlng.lat,
    lng: latlng.lng,
  };

  if (editing) {
    Object.assign(editing, data);
  } else {
    mushrooms.push({
      id: "m" + Date.now(),
      reportedAt: new Date().toISOString(),
      ...data,
    });
  }
  save();
  render();
  closeModal();
  toast(editing ? "已更新" : "已回報新蘑菇 🍄");
}

function startPicking() {
  picking = true;
  document.body.classList.add("picking");
}
function stopPicking() {
  picking = false;
  document.body.classList.remove("picking");
}

// ── 工具 ─────────────────────────────────────────────────────────────
function toast(msg) {
  const t = el("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add("hidden"), 2200);
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

// ── 初始化 UI ────────────────────────────────────────────────────────
function initSelects() {
  const filterSel = el("filter-level");
  const formSel = el("f-level");
  Object.entries(LEVELS).forEach(([lv, info]) => {
    filterSel.insertAdjacentHTML("beforeend", `<option value="${lv}">${info.name}（${info.petals}）</option>`);
    formSel.insertAdjacentHTML("beforeend", `<option value="${lv}">${info.name} · ${info.petals} · ${info.pikmin}</option>`);
  });
  formSel.value = 3;
}

el("btn-report").onclick = () => openModal(null);
el("btn-locate").onclick = () => {
  map.locate({ setView: true, maxZoom: 16 });
};
el("f-cancel").onclick = closeModal;
el("f-save").onclick = saveModal;
["search", "filter-level", "filter-active", "sort"].forEach((id) => {
  el(id).addEventListener("input", render);
});

// 啟動
(async function main() {
  initSelects();
  await loadData();
  render();
})();
