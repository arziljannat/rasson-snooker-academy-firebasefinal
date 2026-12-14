/******************************************************
 * RASSON IMOU CAMERA SYSTEM
 * Admin / Super Admin only
 * Keeps camera cards beside their assigned tables/rooms.
 * Independent from billing, timer and accounting logic.
 ******************************************************/
(() => {
  "use strict";

  const IMOU_ASSET_ORIGIN = "https://rasson-central-monitor.vercel.app";
  const IMOU_SDK_URL = IMOU_ASSET_ORIGIN + "/imou-player.js";
  const IMOU_CSS_URL = IMOU_ASSET_ORIGIN + "/imou-player.css";

  const CAMERA_CONFIG = {
    rasson1: [
      { number: 1, title: "RASSON 1 COUNTER", area: "tables", position: "first" },
      { number: 2, title: "TABLE 1 & 2 CAMERA", area: "tables", afterTable: 2, className: "camera-table12" },
      { number: 3, title: "TABLE 3 & 4 CAMERA", area: "tables", afterTable: 4 },
      { number: 4, title: "ROOM 1 CAMERA", area: "rooms", afterRoom: 1, className: "camera-room" },
      { number: 5, title: "ROOM 2 CAMERA", area: "rooms", afterRoom: 2, className: "camera-room" }
    ],
    rasson3: [
      { number: 1, title: "RASSON 3 CAMERA 1", area: "tables", afterTable: 2 },
      { number: 2, title: "RASSON 3 CAMERA 2", area: "tables", afterTable: 4 },
      { number: 3, title: "RASSON 3 CAMERA 3", area: "tables", afterTable: 6 }
    ],
    rasson4: [
      { number: 1, title: "TABLE 1 & 2 CAMERA", area: "tables", afterTable: 2, className: "camera-table12" },
      { number: 2, title: "TABLE 3 / 4 / 5 CAMERA", area: "tables", afterTable: 5, className: "camera-table345" },
      { number: 3, title: "ROOM 1 CAMERA", area: "rooms", afterRoom: 1, className: "camera-room" },
      { number: 4, title: "ROOM 2 CAMERA", area: "rooms", afterRoom: 2, className: "camera-room" },
      { number: 5, title: "ROOM 3 CAMERA", area: "rooms", afterRoom: 3, className: "camera-room" },
      { number: 6, title: "RASSON 4 CAMERA 6", area: "tables", afterTable: 6 },
      { number: 7, title: "RASSON 4 CAMERA 7", area: "tables", afterTable: 8 }
    ]
  };

  const players = new Map();
  let sdkPromise = null;
  let observer = null;

  function getBranch() {
    return String(sessionStorage.getItem("branch") || "")
      .toLowerCase().replace(/\s+/g, "").replace(/-/g, "");
  }

  function isCameraAdmin() {
    const role = String(sessionStorage.getItem("role") || "")
      .toLowerCase().trim().replace(/[_-]+/g, " ");
    return ["admin", "super admin", "superadmin"].includes(role);
  }

  function ensureSdk() {
    if (window.imouPlayer) return Promise.resolve();
    if (sdkPromise) return sdkPromise;

    sdkPromise = new Promise((resolve, reject) => {
      if (!document.querySelector('link[data-rasson-imou-css="true"]')) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = IMOU_CSS_URL;
        link.dataset.rassonImouCss = "true";
        document.head.appendChild(link);
      }

      const existing = document.querySelector('script[data-rasson-imou-sdk="true"]');
      if (existing) {
        if (window.imouPlayer) return resolve();
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", () => reject(new Error("Imou SDK load nahi hua.")), { once: true });
        return;
      }

      const script = document.createElement("script");
      script.src = IMOU_SDK_URL;
      script.async = true;
      script.dataset.rassonImouSdk = "true";
      script.onload = resolve;
      script.onerror = () => reject(new Error("Imou SDK load nahi hua. Central Monitor deployment check karein."));
      document.head.appendChild(script);
    }).catch(error => {
      sdkPromise = null;
      throw error;
    });

    return sdkPromise;
  }

  function setStatus(card, message, live = false) {
    const status = card.querySelector(".imou-camera-status-text");
    const liveText = card.querySelector(".camera-live-text");
    const dot = card.querySelector(".camera-live-dot");
    if (status) status.textContent = message;
    if (liveText) liveText.textContent = live ? "LIVE" : "CONNECTING";
    if (dot) dot.classList.toggle("is-live", live);
    const overlay = card.querySelector(".imou-camera-overlay");
    if (overlay) {
      if (live) overlay.remove();
      else {
        const small = overlay.querySelector("small");
        if (small) small.textContent = message;
      }
    }
  }

  function makeCard(branch, camera) {
    const card = document.createElement("div");
    card.id = `imou-camera-${branch}-${camera.number}`;
    card.className = "rasson-camera-card imou-camera-card";
    if (camera.className) card.classList.add(camera.className);

    const mountId = `imou-player-${branch}-${camera.number}`;
    card.innerHTML = `
      <div class="rasson-camera-title">
        <div><span class="camera-live-dot"></span>${camera.title}</div>
        <span class="camera-live-text">CONNECTING</span>
      </div>
      <div class="rasson-camera-video-wrap imou-camera-video-wrap" id="imou-wrap-${branch}-${camera.number}">
        <div class="imou-camera-mount" id="${mountId}"></div>
        <div class="imou-camera-overlay"><span class="imou-camera-spinner"></span><small>Imou se connection ho raha hai...</small></div>
        <button class="imou-camera-zoom" type="button" aria-label="Fullscreen camera">⛶ FULL SCREEN</button>
      </div>
      <div class="imou-camera-status"><span class="imou-camera-status-text">Authorizing camera...</span><span>IMOU</span></div>
    `;

    const zoom = card.querySelector(".imou-camera-zoom");
    zoom.addEventListener("click", () => {
      const wrap = card.querySelector(".imou-camera-video-wrap");
      if (wrap && wrap.requestFullscreen) {
        wrap.requestFullscreen().catch(() => setStatus(card, "Fullscreen is not available in this browser."));
      }
    });

    return card;
  }

  function placeCard(branch, camera, card) {
    const grid = document.getElementById(camera.area === "rooms" ? "roomsGrid" : "tablesGrid");
    if (!grid) return false;

    if (camera.position === "first") {
      const firstTable = grid.querySelector(".table-box");
      if (firstTable) grid.insertBefore(card, firstTable);
      else grid.appendChild(card);
      return true;
    }

    const selector = ".table-box";
    const cards = grid.querySelectorAll(selector);
    const targetIndex = camera.area === "rooms" ? camera.afterRoom : camera.afterTable;

    if (targetIndex && cards.length >= targetIndex) {
      cards[targetIndex - 1].after(card);
    } else {
      grid.appendChild(card);
    }
    return true;
  }

  async function startCamera(branch, camera, card) {
    try {
      setStatus(card, "Imou token hasil kiya ja raha hai...");
      const branchId = branch.replace("rasson", "rasson-");
      const response = await fetch(
        `/api/imou/kit-token?branchId=${encodeURIComponent(branchId)}&cameraNumber=${camera.number}`,
        { method: "GET", cache: "no-store", credentials: "same-origin" }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Camera API error (${response.status})`);

      await ensureSdk();
      if (!card.isConnected) return;
      const ImouPlayer = window.imouPlayer;
      const mount = card.querySelector(".imou-camera-mount");
      if (!ImouPlayer || !mount) throw new Error("Imou player initialize nahi ho saka.");
      if (!ImouPlayer.setAssetVersion("1")) throw new Error("Imou video assets configure nahi huay.");

      const width = Math.max(320, Math.floor(mount.clientWidth || 640));
      const height = 343;
      const player = new ImouPlayer({
        id: mount.id,
        WasmLibPath: IMOU_ASSET_ORIGIN + "/",
        width,
        height,
        deviceId: data.deviceId,
        channelId: data.channelId,
        token: data.token,
        type: Number(data.type || 1),
        streamId: Number(data.streamId || 1),
        domain: "https://openapi-sg.easy4ip.com",
        controls: true,
        autoplay: true,
        muted: true,
        threadMode: "singleThread",
        handleCallBack: event => {
          if (event && event.type === "playStart") setStatus(card, "Live video connected", true);
        },
        handleError: event => {
          setStatus(card, (event && event.errMsg) || `Imou player error ${(event && event.errCode) || ""}`);
        }
      });
      players.set(card.id, player);
      setStatus(card, "Camera authorized · live video start ho rahi hai...");
    } catch (error) {
      if (card.isConnected) setStatus(card, error instanceof Error ? error.message : "Camera start nahi ho saka.");
      console.warn("[Rasson Imou]", branch, camera.number, error);
    }
  }

  function renderCameras() {
    if (!isCameraAdmin()) return;
    const branch = getBranch();
    const cameras = CAMERA_CONFIG[branch];
    if (!cameras) return;

    cameras.forEach(camera => {
      const id = `imou-camera-${branch}-${camera.number}`;
      if (document.getElementById(id)) return;
      const card = makeCard(branch, camera);
      if (!placeCard(branch, camera, card)) return;
      void startCamera(branch, camera, card);
    });
  }

  function cleanupRemovedPlayers() {
    for (const [cardId, player] of players.entries()) {
      if (document.getElementById(cardId)) continue;
      try { player.destroy(); } catch (error) { console.warn("Imou player cleanup", error); }
      players.delete(cardId);
    }
  }

  function init() {
    if (!isCameraAdmin()) return;
    const container = document.getElementById("tablesContainer");
    if (!container) return;
    renderCameras();
    observer = new MutationObserver(() => {
      renderCameras();
      cleanupRemovedPlayers();
    });
    observer.observe(container, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  window.addEventListener("beforeunload", () => {
    if (observer) observer.disconnect();
    for (const player of players.values()) {
      try { player.destroy(); } catch (_) {}
    }
    players.clear();
  });
})();
