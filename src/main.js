
import "./style.css";

const DB_NAME = "youtube-offline-player";
const STORE = "videos";

let db;
let objectUrls = new Map();

const $ = (id) => document.getElementById(id);

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
}

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE, {
          keyPath: "id"
        });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transaction(mode = "readonly") {
  return db.transaction(STORE, mode).objectStore(STORE);
}

function getAllVideos() {
  return new Promise((resolve, reject) => {
    const req = transaction().getAll();

    req.onsuccess = () => resolve(
      req.result.sort((a, b) => b.addedAt - a.addedAt)
    );

    req.onerror = () => reject(req.error);
  });
}

function saveVideo(record) {
  return new Promise((resolve, reject) => {
    const req = transaction("readwrite").put(record);
    req.onsuccess = resolve;
    req.onerror = () => reject(req.error);
  });
}

function deleteVideo(id) {
  return new Promise((resolve, reject) => {
    const req = transaction("readwrite").delete(id);
    req.onsuccess = resolve;
    req.onerror = () => reject(req.error);
  });
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function safeYouTubeUrl(raw) {
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();

    if (!["youtube.com", "m.youtube.com", "youtu.be"].includes(host)) {
      return null;
    }

    if (host === "youtu.be" && url.pathname.length > 1) {
      return `https://youtu.be/${encodeURIComponent(url.pathname.slice(1))}`;
    }

    if (url.pathname === "/watch" && url.searchParams.get("v")) {
      return `https://www.youtube.com/watch?v=${encodeURIComponent(url.searchParams.get("v"))}`;
    }

    if (url.pathname.startsWith("/shorts/")) {
      return `https://www.youtube.com${url.pathname}`;
    }

    return null;
  } catch {
    return null;
  }
}

async function importFiles(fileList) {
  const files = [...fileList].filter(file =>
    file.type.startsWith("video/")
  );

  if (!files.length) {
    return toast("Choose a video file.");
  }

  for (const file of files) {
    await saveVideo({
      id: crypto.randomUUID(),
      name: file.name,
      type: file.type,
      size: file.size,
      blob: file,
      addedAt: Date.now()
    });
  }

  toast(`${files.length} video(s) added to your library.`);
  await renderVideos();
}

async function renderVideos() {
  const videos = await getAllVideos();
  const query = $("searchInput").value.trim().toLowerCase();

  const filtered = videos.filter(v =>
    v.name.toLowerCase().includes(query)
  );

  $("videoCount").textContent =
    `${videos.length} videos saved on this device`;

  $("emptyVideos").hidden = videos.length > 0;
  $("videoGrid").innerHTML = "";

  for (const v of filtered) {
    const card = document.createElement("article");
    card.className = "video-card";

    const preview = document.createElement("div");
    preview.className = "video-preview";
    preview.innerHTML = '<span>▶</span><small>OFFLINE</small>';

    const info = document.createElement("div");
    info.className = "video-info";

    const name = document.createElement("h3");
    name.textContent = v.name;

    const meta = document.createElement("p");
    meta.textContent = formatBytes(v.size);

    const actions = document.createElement("div");
    actions.className = "card-actions";

    const play = document.createElement("button");
    play.className = "play-btn";
    play.textContent = "Play";
    play.onclick = () => playVideo(v);

    const remove = document.createElement("button");
    remove.className = "delete-btn";
    remove.textContent = "Remove";

    remove.onclick = async () => {
      if (confirm(`Remove "${v.name}"?`)) {
        await deleteVideo(v.id);

        if (objectUrls.has(v.id)) {
          URL.revokeObjectURL(objectUrls.get(v.id));
          objectUrls.delete(v.id);
        }

        await renderVideos();
        toast("Video removed.");
      }
    };

    actions.append(play, remove);
    info.append(name, meta, actions);
    card.append(preview, info);

    $("videoGrid").append(card);
  }

  if (videos.length && !filtered.length) {
    const p = document.createElement("p");
    p.className = "hint";
    p.textContent = "No videos match your search.";
    $("videoGrid").append(p);
  }
}

function playVideo(video) {
  if (objectUrls.has(video.id)) {
    URL.revokeObjectURL(objectUrls.get(video.id));
  }

  const url = URL.createObjectURL(video.blob);
  objectUrls.set(video.id, url);

  $("playerTitle").textContent = video.name;
  $("videoPlayer").src = url;
  $("playerDialog").showModal();
  $("videoPlayer").play().catch(() => {});
}

function readLinks() {
  try {
    return JSON.parse(localStorage.getItem("youtubeLinks") || "[]");
  } catch {
    return [];
  }
}

function renderLinks() {
  const list = $("youtubeList");
  list.innerHTML = "";

  const links = readLinks();

  if (!links.length) {
    const p = document.createElement("p");
    p.className = "empty-small";
    p.textContent = "No YouTube links saved yet.";
    list.append(p);
  }

  links.forEach((link, index) => {
    const row = document.createElement("div");
    row.className = "link-row";

    const title = document.createElement("div");
    title.className = "link-title";
    title.textContent = link;

    const open = document.createElement("button");
    open.className = "play-btn";
    open.textContent = "Open";
    open.onclick = () => window.open(
      link, "_blank", "noopener,noreferrer"
    );

    const remove = document.createElement("button");
    remove.className = "delete-btn";
    remove.textContent = "Remove";

    remove.onclick = () => {
      const next = readLinks().filter((_, i) => i !== index);
      localStorage.setItem("youtubeLinks", JSON.stringify(next));
      renderLinks();
    };

    row.append(title, open, remove);
    list.append(row);
  });
}

function setTab(tab) {
  document.querySelectorAll(".tab").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });

  $("videosPanel").hidden = tab !== "videos";
  $("youtubePanel").hidden = tab !== "youtube";
}

function setupTheme() {
  const saved = localStorage.getItem("theme");

  if (saved === "light") {
    document.documentElement.dataset.theme = "light";
  }

  $("themeToggle").textContent =
    saved === "light" ? "☾" : "☼";

  $("themeToggle").addEventListener("click", () => {
    const light =
      document.documentElement.dataset.theme !== "light";

    document.documentElement.dataset.theme =
      light ? "light" : "dark";

    localStorage.setItem("theme", light ? "light" : "dark");
    $("themeToggle").textContent = light ? "☾" : "☼";
  });
}

async function init() {
  db = await openDB();

  setupTheme();

  $("videoInput").addEventListener("change", e =>
    importFiles(e.target.files)
  );

  $("emptyImport").addEventListener("change", e =>
    importFiles(e.target.files)
  );

  $("searchInput").addEventListener("input", renderVideos);

  document.querySelectorAll(".tab").forEach(btn => {
    btn.addEventListener("click", () => setTab(btn.dataset.tab));
  });

  $("youtubeForm").addEventListener("submit", e => {
    e.preventDefault();

    const url = safeYouTubeUrl($("youtubeUrl").value.trim());

    if (!url) {
      return toast("Enter a valid YouTube link.");
    }

    const links = readLinks();

    if (!links.includes(url)) {
      links.unshift(url);
    }

    localStorage.setItem("youtubeLinks", JSON.stringify(links));
    $("youtubeUrl").value = "";
    renderLinks();
    toast("YouTube link saved.");
  });

  $("closePlayer").addEventListener("click", () =>
    $("playerDialog").close()
  );

  $("playerDialog").addEventListener("close", () => {
    $("videoPlayer").pause();
    $("videoPlayer").removeAttribute("src");
    $("videoPlayer").load();
  });

  await renderVideos();
  renderLinks();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(console.warn);
  }
}

init().catch(error => {
  console.error(error);
  toast("Could not start the application.");
});
