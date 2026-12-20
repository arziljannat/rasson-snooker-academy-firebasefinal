import {
  collection,
  addDoc,
  getDocs,
  getDoc,
  updateDoc,
  doc,
  query,
  where,
  onSnapshot,
  deleteDoc,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

import { increment } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { orderBy, limit } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

// 🔥 CENTRAL DAY SYSTEM (FIREBASE)
// Resolve branch names consistently (for example "rasson4" and "rasson 4").
function normalizeBranchName(value) {
    return String(value || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "");
}

async function initCurrentDay() {

    const currentBranch = normalizeBranchName(BRANCH);

    // Match existing current-day records after branch normalization.
    // This prevents a duplicate operational day for legacy spaced names.
    const snap = await getDocs(
        collection(window.db, "system")
    );

    const matchingDays = [];

    snap.forEach(docSnap => {
        const data = docSnap.data();

        if (
            data.type === "current_day" &&
            normalizeBranchName(data.branch) === currentBranch &&
            data.day_id !== undefined &&
            data.day_id !== null
        ) {
            const createdAt = data.created_at?.seconds
                ? data.created_at.seconds * 1000
                : new Date(data.created_at || 0).getTime();

            matchingDays.push({
                dayId: data.day_id,
                createdAt: Number.isFinite(createdAt) ? createdAt : 0
            });
        }
    });

    matchingDays.sort((a, b) => b.createdAt - a.createdAt);

    if (matchingDays.length) {
        window.currentDayId = matchingDays[0].dayId;
    } else {
        const newDayId = Date.now();

        await addDoc(collection(window.db, "system"), {
            type: "current_day",
            branch: BRANCH,
            day_id: newDayId,
            created_at: new Date().toISOString()
        });

        window.currentDayId = newDayId;
    }

    if (!window.currentDayId) {
        console.error("❌ DAY ID NOT SET - CRITICAL");
    }

    console.log("🔥 CENTRAL DAY:", window.currentDayId, "BRANCH:", currentBranch);
}


let firebaseExpenses = [];
let firebaseEasy = [];

// 🔥 MANUAL SALES
let firebaseManualSales = [];

// 🔥 AUTO REFRESH FUNCTION
async function autoRefreshUI() {
    loadShiftsFromFirebase();
    renderTables();
}

const BRANCH = (sessionStorage.getItem("branch") || "").toLowerCase();
const ROLE = sessionStorage.getItem("role"); // admin / staff
let inventoryItems = [];


/******************************************************
 * PENDING BOOKING FROM BOOKINGS PAGE
 ******************************************************/

let pendingBookingProceed = null;

try {

    const savedBooking =
        localStorage.getItem("pendingBookingProceed");

    if (savedBooking) {

        pendingBookingProceed =
            JSON.parse(savedBooking);

        console.log(
            "PENDING BOOKING PROCEED:",
            pendingBookingProceed
        );

    }

}
catch (error) {

    console.error(
        "PENDING BOOKING READ ERROR:",
        error
    );

    pendingBookingProceed = null;

}



// 🔥 HELPER FUNCTIONS (ADD AT TOP)
function getItemName(item) {
    return item.item_name || item.name || "Unknown Item";
}

function getItemStock(item) {
    return item.stock || 0;
}






/******************************************************
 * GLOBAL DATA + LOCALSTORAGE SETUP
 ******************************************************/
let tables = [];

let shift1 = null;   // ✅ ADD
let shift2 = null;   // ✅ ADD
let shiftsUnsubscribe = null;
let historyUnsubscribe = null;

function applyShiftSnapshot(snapshot) {

    shift1 = null;
    shift2 = null;

    snapshot.forEach(docSnap => {
        const d = docSnap.data();

        const mapped = {
            openTime: d.open_time,
            closeTime: d.close_time,
            startMs: Number(d.start_ms) || 0,
            endMs: Number(d.end_ms) || 0,
            gameTotal: d.game_total,
            canteenTotal: d.canteen_total,
            gameCollection: d.game_collection,
            canteenCollection: d.canteen_collection,

            manualGameTotal: d.manual_game_total || 0,
            manualGameCollection: d.manual_game_collection || 0,
            manualGameBalance: d.manual_game_balance || 0,

            manualCanteenTotal: d.manual_canteen_total || 0,
            manualCanteenCollection: d.manual_canteen_collection || 0,
            manualCanteenBalance: d.manual_canteen_balance || 0,

            manualEasyPaisa: d.manual_easypaisa || 0,
            advanceCollection: d.advance_collection || 0,

            expenses: d.expenses,
            easypaisa: d.easypaisa || 0,
            discount: d.discount || 0,
            closingCash: d.closing_cash,
            gameBalance: d.game_balance || 0,
            canteenBalance: d.canteen_balance || 0
        };

        if (Number(d.shift_number) === 1 && !shift1) {
            shift1 = mapped;
        }

        if (Number(d.shift_number) === 2 && !shift2) {
            shift2 = mapped;
        }
    });

    const btn = document.getElementById("shiftCloseBtn");

    if (btn) {
        if (!shift1) {
            btn.innerText = "Shift 1 Close";
        } else if (!shift2) {
            btn.innerText = "Shift 2 Close";
        } else {
            btn.innerText = "Day Close";
        }
    }

    console.log("🔥 REALTIME SHIFTS:", shift1, shift2);
}

async function loadShiftsFromFirebase() {

    if (!window.currentDayId) {
        console.warn("⛔ Cannot load shifts: currentDayId missing");
        return;
    }

    const q = query(
        collection(window.db, "shifts"),
        where("branch", "==", BRANCH),
        where("day_id", "==", window.currentDayId)
    );

    const snapshot = await getDocs(q);

    applyShiftSnapshot(snapshot);

    return snapshot;
}

function listenShiftsRealtime(forceRestart = false) {

    if (forceRestart && shiftsUnsubscribe) {
        shiftsUnsubscribe();
        shiftsUnsubscribe = null;
    }

    if (shiftsUnsubscribe) return;

    const q = query(
        collection(window.db, "shifts"),
        where("branch", "==", BRANCH),
        where("day_id", "==", window.currentDayId)
    );

    shiftsUnsubscribe = onSnapshot(q, (snapshot) => {
        applyShiftSnapshot(snapshot);
    });
}


/******************************************************
 * GET CURRENT RUNNING SHIFT
 ******************************************************/
function getCurrentShiftNumber() {

    // Shift 1 close ho chuki hai aur Shift 2 abhi close nahi hui
    if (shift1 && !shift2) {
        return 2;
    }

    // Default = Shift 1
    return 1;
}



let editTargetId = null;
let deleteTargetId = null;


/* =========================================================
   👤 GLOBAL CUSTOMERS FOR TABLE SESSION
   ========================================================= */

let globalCustomers = [];

async function loadGlobalCustomersForTables() {

    try {

        const snap = await getDocs(
            collection(window.db, "customers")
        );

        globalCustomers = [];

        snap.forEach(docSnap => {

            const data = docSnap.data();

            globalCustomers.push({
                id: docSnap.id,
                customer_id: data.customer_id || "",
                name: data.name || "",
                phone: data.phone || "",
                phone_normalized: data.phone_normalized || ""
            });

        });

        globalCustomers.sort((a, b) =>
            String(a.name).localeCompare(String(b.name))
        );

        console.log(
            "👤 GLOBAL CUSTOMERS LOADED:",
            globalCustomers.length
        );

    } catch (error) {

        console.error(
            "❌ GLOBAL CUSTOMERS LOAD ERROR:",
            error
        );

        globalCustomers = [];
    }
}

/******************************************************
 * PAGE LOAD INITIALIZER
 ******************************************************/

document.addEventListener("DOMContentLoaded", async () => {

    await initCurrentDay();

    // 🔥 HARD CHECK
    if (!window.currentDayId) {
        alert("Day system failed ❌");
        return;
    }

console.log("✅ DAY READY:", window.currentDayId);

// 👤 Load global customers
// Failure does NOT block existing Tables system
await loadGlobalCustomersForTables();

    await loadShiftsFromFirebase();
    listenShiftsRealtime();
    listenExpensesRealtime();
    listenEasyRealtime();
    
    // 🔥 MANUAL SALES
    listenManualSalesRealtime();
    bindManualSaleButton();
    
    listenInventoryRealtime();
    listenTablesRealtime();
    //listenBookingNotifications();  
    listenRunningSessionsRealtime();
    listenHistoryRealtime();

    bindAddTablePopup();
    bindShiftButtons();
    bindHistoryButtons();

    setTimeout(() => {
        restoreTimers();
    }, 500);

});

  function listenInventoryRealtime() {

    const q = query(
        collection(window.db, "inventory"),
        where("branch", "==", BRANCH)
    );

    onSnapshot(q, (snapshot) => {

        inventoryItems = [];

        snapshot.forEach(docSnap => {
            inventoryItems.push({
                id: docSnap.id,
                ...docSnap.data()
            });
        });

        console.log("🔥 REALTIME INVENTORY:", inventoryItems);
    });
}

function listenTablesRealtime() {

    const q = query(
        collection(window.db, "tables"),
        where("branch", "==", BRANCH)
    );

    onSnapshot(q, (snapshot) => {
        

        let newTables = [];

        snapshot.forEach(docSnap => {

    const t = docSnap.data();

    console.log("🔥 FIREBASE DATA:", t); // ✅ ADD KIYA

    newTables.push({
        id: docSnap.id,
        name: t.table_id || "Table 1",

                frameRate: Number(t.frame_rate || 8),
                centuryRate: Number(t.century_rate || 10),

            playType: t.play_type || "frame",

selectedPlayType: t.play_type || "frame",

selectedRate:
    t.selected_rate ||
    (t.play_type === "century"
        ? Number(t.century_rate || 10)
        : Number(t.frame_rate || 8)),
                isRunning: false,
                checkinTime: null,
                checkoutTime: null,

                playSeconds: 0,
                liveAmount: 0,

                canteenTotal: 0,
                canteenItems: {},

                history: []
            });
        });

        // 🔥 overwrite tables

    tables = newTables.map(nt => {

    let old = tables.find(o => String(o.id) === String(nt.id));

    return {
        ...nt,

        isRunning: old?.isRunning || false,
        afterCheckout: old?.afterCheckout || false,

        checkinTime: old?.checkinTime || null,
        checkoutTime: old?.checkoutTime || null,

  // 👥 KEEP PLAYER NAMES DURING TABLE REALTIME REFRESH
        player1: old?.player1 || "",
        player2: old?.player2 || "",

        playSeconds: old?.playSeconds || 0,
        liveAmount: old?.liveAmount || 0,

        finalAmount: old?.finalAmount || 0,
        finalSeconds: old?.finalSeconds || 0,

        discount: old?.discount || 0,

        canteenTotal: old?.canteenTotal || 0,
        canteenItems: old?.canteenItems || {},

        history: []
    };
});

setTimeout(async () => {

    // 🔥 IMPORTANT
    if (!tables || tables.length === 0) {
        console.log("⛔ Tables not ready yet");
        return;
    }

    console.log("✅ TABLES READY:", tables.length);

    await rebuildHistoryFromSessions();

    // 🔥 DEBUG
    console.log(
        "✅ HISTORY COUNTS:",
        tables.map(t => ({
            table: t.name,
            history: t.history.length
        }))
    );

    renderTables();

}, 800);
});
}



// inventory load function
async function loadInventory() {

    const q = query(
        collection(window.db, "inventory"),
        where("branch", "==", BRANCH)
    );

    const snap = await getDocs(q);

    inventoryItems = [];

    snap.forEach(docSnap => {
        inventoryItems.push({
            id: docSnap.id,
            ...docSnap.data()
        });
    });

    console.log("🔥 INVENTORY LOADED:", inventoryItems);
}

/// Expenses from firebase

function listenExpensesRealtime() {

const q = query(
    collection(window.db, "expenses"),
    where("branch", "==", BRANCH)
);

    onSnapshot(q, (snapshot) => {

        firebaseExpenses = [];

        snapshot.forEach(doc => {
            firebaseExpenses.push(doc.data());
        });

        console.log("🔥 FIREBASE EXPENSES:", firebaseExpenses);
      // 🔥 AUTO REFRESH DAY HISTORY
refreshCurrentDayHistory();
    });
}

/// easypaisa from firebase

function listenEasyRealtime() {

    // 🔥 READ OPTIMIZATION + LEGACY BRANCH COMPATIBILITY
    // Include both compact and spaced forms, e.g. "rasson4" and "rasson 4".
    const currentBranch = normalizeBranchName(BRANCH);
    const spacedBranch = currentBranch.replace(/^(rasson)(\d+)$/, "$1 $2");

    const branchVariants = [
        ...new Set(
            [BRANCH, currentBranch, spacedBranch]
                .map(v => String(v || "").trim().toLowerCase())
                .filter(Boolean)
        )
    ];

    const q = query(
        collection(window.db, "easypaisa"),
        where("branch", "in", branchVariants)
    );

    onSnapshot(q, (snapshot) => {

        firebaseEasy = [];

        snapshot.forEach(docSnap => {

            const data = docSnap.data();

            const recordBranch =
                normalizeBranchName(data.branch);

            if (recordBranch !== currentBranch) {
                return;
            }

            firebaseEasy.push(data);
        });

        console.log(
            "🔥 FIREBASE EASYPAISA (BRANCH ONLY):",
            firebaseEasy.length
        );

        // 🔥 AUTO REFRESH DAY HISTORY
        refreshCurrentDayHistory();
    });
}

/// 🔥 MANUAL SALES FROM FIREBASE

function listenManualSalesRealtime() {

    const q = query(
        collection(window.db, "manual_sales"),
        where("branch", "==", BRANCH)
    );

    onSnapshot(q, (snapshot) => {

        firebaseManualSales = [];

        snapshot.forEach(docSnap => {

            firebaseManualSales.push({
                id: docSnap.id,
                ...docSnap.data()
            });

        });

        console.log(
            "🔥 FIREBASE MANUAL SALES:",
            firebaseManualSales
        );

        // 🔥 AUTO REFRESH DAY HISTORY
        refreshCurrentDayHistory();

    });
}

/******************************************************
 * ADD TABLE POPUP BINDING (FIX)
 ******************************************************/
function bindAddTablePopup() {

    const addBtn = document.getElementById("addTableBtn");

if (ROLE !== "admin") {
    addBtn.disabled = true;
    addBtn.style.opacity = "0.4";
    addBtn.style.cursor = "not-allowed";
} else {
    addBtn.onclick = () => {
        document.getElementById("addTablePopup").classList.remove("hidden");
    };
}

    document.getElementById("cancelAddBtn").onclick = () => {
        document.getElementById("addTablePopup").classList.add("hidden");
    };

    document.getElementById("createTableBtn").onclick = async () => {

        let name = document.getElementById("tableNameInput").value.trim();
        let frame = document.getElementById("frameRateInput").value;
        let cen = document.getElementById("centuryRateInput").value;

        if (!name) return alert("Enter table name");

        // Pool tables always use Rs. 7 per minute for both rate options.
        const isPoolTable = /^pools?\b/i.test(name);

        // 🔥 FIREBASE SAVE
        await addDoc(collection(window.db, "tables"), {
            table_id: name,
            frame_rate: isPoolTable ? 7 : (Number(frame) || 8),
            century_rate: isPoolTable ? 7 : (Number(cen) || 10),
            branch: BRANCH
        });

        document.getElementById("addTablePopup").classList.add("hidden");
    };
}

/******************************************************
 * CREATE DEFAULT TABLES (FIRST TIME ONLY)
 ******************************************************/
function loadDefaultTables() {

    let names = ["Table 1", "Table 2", "Table 3", "Table 4", "Table 5", "Table 6"];

    names.forEach(name => {
tables.push({
    id: Date.now() + Math.random(),
    name,
    frameRate: 7,
    centuryRate: 10,
    selectedRate: 7,

    isRunning: false,
    checkinTime: null,
    checkoutTime: null,
    playSeconds: 0,
    liveAmount: 0,
    canteenTotal: 0,

    canteenItems: {}, // ✅ FIX

    history: []
});
    });

     
}

/******************************************************
 * PENDING BOOKING FROM BOOKINGS PAGE
 ******************************************************/
function getPendingBookingProceed() {
    try {
        const raw = localStorage.getItem("pendingBookingProceed");

        if (!raw) return null;

        const data = JSON.parse(raw);

        // Branch safety
        if (
            data.branch &&
            typeof BRANCH !== "undefined" &&
            data.branch !== BRANCH
        ) {
            return null;
        }

        return data;

    } catch (error) {
        console.error("Pending booking read error:", error);
        return null;
    }
}


/******************************************************
 * CHECK IF THIS IS THE BOOKED TABLE
 ******************************************************/
function isPendingBookedTable(table) {

    const booking = getPendingBookingProceed();

    if (!booking) return false;

    const bookingResourceId =
        String(booking.resource_id || "").trim();

    const tableId =
        String(table.id || "").trim();

    const tableName =
        String(table.name || "").trim();

    /*
       Primary match = Firebase/table document id
       Fallback = resource/table name
    */
    return (
        bookingResourceId === tableId ||
        bookingResourceId === tableName ||
        String(booking.resource_name || "").trim() === tableName
    );
}

/******************************************************
 * RENDER ALL TABLE CARDS
 ******************************************************/
function renderTables() {
    const box = document.getElementById("tablesContainer");
    box.innerHTML = "";

    // 🔥 SEPARATE LAYOUT SECTIONS
    const tablesSection = document.createElement("div");
    tablesSection.className = "game-section tables-section";

    const roomsSection = document.createElement("div");
    roomsSection.className = "game-section rooms-section";

    const poolSection = document.createElement("div");
    poolSection.className = "game-section pool-section";

    tablesSection.innerHTML = `
        <div class="game-section-title">TABLES</div>
        <div class="game-section-grid" id="tablesGrid"></div>
    `;

    roomsSection.innerHTML = `
        <div class="game-section-title">ROOMS</div>
        <div class="game-section-grid" id="roomsGrid"></div>
    `;

    poolSection.innerHTML = `
        <div class="game-section-title">POOL</div>
        <div class="game-section-grid" id="poolGrid"></div>
    `;

    box.appendChild(tablesSection);
    box.appendChild(roomsSection);
    box.appendChild(poolSection);

    const tablesGrid = tablesSection.querySelector("#tablesGrid");
    const roomsGrid = roomsSection.querySelector("#roomsGrid");
    const poolGrid = poolSection.querySelector("#poolGrid");

// 🔥 SORT TABLES + ROOMS + POOL PROPER ORDER
const sortedTables = [...tables].sort((a, b) => {

    const getType = (name = "") => {
        const n = name.toLowerCase();

        if (n.startsWith("table")) return 1;
        if (n.startsWith("room")) return 2;
        if (n.startsWith("pool")) return 3;

        return 4;
    };

    const typeA = getType(a.name);
    const typeB = getType(b.name);

    // Table → Room → Pool
    if (typeA !== typeB) {
        return typeA - typeB;
    }

    // Number order:
    // Table 1, Table 2...
    // Room 1, Room 2...
    // Pool 1, Pool 2...
    const numA = parseInt(((a.name || "").match(/\d+/) || [0])[0]);
    const numB = parseInt(((b.name || "").match(/\d+/) || [0])[0]);

    return numA - numB;
});


// 🔥 AB LOOP CHANGE KARO
sortedTables.forEach(t => {

        const div = document.createElement("div");
        div.classList.add("table-box");

        const hasPendingBooking =
            isPendingBookedTable(t);

        if (hasPendingBooking) {
            div.classList.add("booking-checkin-card");
        }

        const pendingBooking =
            hasPendingBooking
                ? getPendingBookingProceed()
                : null;

        div.innerHTML = `

            ${
                hasPendingBooking
                    ? `
                    <div class="booking-checkin-badge">
                        BOOKING CHECK-IN
                    </div>

                    <div class="booking-customer-info">
                        ${pendingBooking?.customer_name || "Booked Customer"}
                    </div>
                    `
                    : ""
            }

            <div class="table-title">${t.name}</div>

            <!-- Decorative snooker ball hologram; no interaction or game logic -->
            <div class="snooker-ball-hologram" aria-hidden="true">
                <div class="snooker-holo-ring snooker-holo-ring-outer"></div>
                <div class="snooker-holo-ring snooker-holo-ring-inner"></div>
                <div class="snooker-ball-orbit">
                    <img class="snooker-float-ball ball-white" src="../assets/balls/white.png" alt="">
                    <img class="snooker-float-ball ball-yellow" src="../assets/balls/yellow.png" alt="">
                    <img class="snooker-float-ball ball-green" src="../assets/balls/green.png" alt="">
                    <img class="snooker-float-ball ball-brown" src="../assets/balls/brown.png" alt="">
                    <img class="snooker-float-ball ball-blue" src="../assets/balls/blue.png" alt="">
                    <img class="snooker-float-ball ball-pink" src="../assets/balls/pink.png" alt="">
                    <img class="snooker-float-ball ball-black" src="../assets/balls/black.png" alt="">
                    <img class="snooker-float-ball ball-red" src="../assets/balls/red.png" alt="">
                </div>
                <div class="snooker-holo-scan"></div>
            </div>


<!-- 🔥 PLAYER NAMES -->
<div class="player-names-box">
<input
    type="text"
    id="player1-${t.id}"
    class="player-name-input"
    placeholder="Player 1"
    value="${t.player1 || ''}"
    onchange="savePlayerNames('${t.id}')"
>

<input
    type="text"
    id="player2-${t.id}"
    class="player-name-input"
    placeholder="Player 2"
    value="${t.player2 || ''}"
    onchange="savePlayerNames('${t.id}')"
>
</div>

<div class="rate-selector">
<select onchange="handleRateChange('${t.id}', this)">

<option value="frame-${t.frameRate}" 
${(t.selectedPlayType || "frame") === "frame" ? "selected" : ""}>
Frame (${t.frameRate})
</option>

<option value="century-${t.centuryRate}" 
${(t.selectedPlayType || "frame") === "century" ? "selected" : ""}>
Century (${t.centuryRate})
</option>

</select>
            </div>

            <div class="timer-box">
                <div class="timer-line"><span>Check-in:</span><span id="checkin-${t.id}">--:--:--</span></div>
                <div class="timer-line"><span>Checkout:</span><span id="checkout-${t.id}">--:--:--</span></div>
                <div class="timer-line"><span>Play Time:</span><span id="playtime-${t.id}">00:00:00</span></div>
                <div class="timer-line" id="bookedLine-${t.id}" style="display:none;"><span>⏳ Remaining:</span><span id="bookedCountdown-${t.id}">--:--</span></div>
                <div class="timer-line"><span>⏱ Booked Time:</span><button id="bookedTimeBtn-${t.id}" class="neon-btn small-btn hidden" onclick="setBookedTime('${t.id}')">SET TIME</button></div>
                <div class="timer-line"><span>Amount:</span><span id="amount-${t.id}">0</span></div>
                <div class="timer-line" style="font-size:12px; color:#0f0;" id="canteen-items-${t.id}"></div>
            </div>

            <div class="table-actions">

                <div class="big-btn-row">
                    <button id="checkinBtn-${t.id}" class="neon-btn big-btn" onclick="checkIn('${t.id}')">CHECK IN</button>
                    <button id="checkoutBtn-${t.id}" class="neon-btn big-btn red hidden" onclick="checkOut('${t.id}')">CHECK OUT</button>
                    <div id="afterRow-${t.id}" class="dual-btn-row hidden">
                        <button class="neon-btn big-btn" onclick="showBill('${t.id}')">VIEW BILL</button>
                        <button class="neon-btn big-btn" onclick="checkIn('${t.id}')">CHECK IN</button>
                    </div>
                </div>

                <div class="second-row">
                    <button id="historyBtn-${t.id}" class="neon-btn small-btn" onclick="openHistory('${t.id}')">HISTORY</button>
                    <button id="editBtn-${t.id}" class="neon-btn small-btn" onclick="editTable('${t.id}')">EDIT</button>
                    <button id="deleteBtn-${t.id}" class="neon-btn small-btn red" onclick="deleteTableOpen('${t.id}')">DELETE</button>

                   <button id="canteenBtn-${t.id}" class="neon-btn small-btn hidden" onclick="openCanteen('${t.id}')">CANTEEN</button>
                    <button id="shiftBtn-${t.id}" class="neon-btn small-btn hidden" onclick="openTableShift('${t.id}')">SHIFT TABLE</button>
                </div>

            </div>
        `;

        // 🔥 CARD KO CORRECT SECTION MEIN ADD KARO
const cardName = String(t.name || "").trim().toLowerCase();

if (cardName.startsWith("table")) {
    tablesGrid.appendChild(div);
}
else if (cardName.startsWith("room")) {
    roomsGrid.appendChild(div);
}
else if (cardName.startsWith("pool")) {
    poolGrid.appendChild(div);
}
else {
    // Unknown type safety
    tablesGrid.appendChild(div);
}

        // 🔥 ROLE CONTROL (IMPORTANT)
if (ROLE !== "admin") {

    let editBtn = document.getElementById(`editBtn-${t.id}`);
    let delBtn = document.getElementById(`deleteBtn-${t.id}`);

    if (editBtn) {
        editBtn.disabled = true;
        editBtn.style.opacity = "0.4";
        editBtn.style.cursor = "not-allowed";
    }

    if (delBtn) {
        delBtn.disabled = true;
        delBtn.style.opacity = "0.4";
        delBtn.style.cursor = "not-allowed";
    }
}
        // 🔥 AFTER RENDER → APPLY STATE
setTimeout(() => {

    tables.forEach(t => {

        updateDisplay(t.id);

        if (t.afterCheckout) {
            updateButtons(t.id, "afterCheckout");
        }
        else if (t.isRunning) {
            updateButtons(t.id, "running");
        }
        else {
            updateButtons(t.id, "idle");
        }

    });

}, 50);

    }); // sortedTables.forEach END


    // =====================================================
    // 🔥 HIDE EMPTY TABLE / ROOM / POOL SECTIONS
    // =====================================================

    if (tablesGrid.children.length === 0) {
        tablesSection.style.display = "none";
    } else {
        tablesSection.style.display = "";
    }

    if (roomsGrid.children.length === 0) {
        roomsSection.style.display = "none";
    } else {
        roomsSection.style.display = "";
    }

    if (poolGrid.children.length === 0) {
        poolSection.style.display = "none";
    } else {
        poolSection.style.display = "";
    }


} // renderTables END

/******************************************************
 * SAVE PLAYER NAMES — RUNNING SESSION
 ******************************************************/
async function savePlayerNames(tableId) {

    const t = tables.find(
        x => String(x.id) === String(tableId)
    );

    if (!t || !t.isRunning) return;

    const player1Input =
        document.getElementById(`player1-${tableId}`);

    const player2Input =
        document.getElementById(`player2-${tableId}`);

    const player1 =
        player1Input?.value.trim() || "";

    const player2 =
        player2Input?.value.trim() || "";

    // Local state
    t.player1 = player1;
    t.player2 = player2;

    try {

        // Current running session
        const q = query(
            collection(window.db, "sessions"),
            where("table_id", "==", t.name),
            where("branch", "==", BRANCH),
            where("end_time", "==", null)
        );

        const snap = await getDocs(q);

        if (snap.empty) {
            console.warn(
                "⚠️ Running session not found for players:",
                t.name
            );
            return;
        }

        // Safety: latest running session
        let latestDoc = null;
        let latestTime = 0;

        snap.forEach(docSnap => {

            const data = docSnap.data();

            const time =
                new Date(data.start_time).getTime();

            if (time > latestTime) {
                latestTime = time;
                latestDoc = docSnap;
            }

        });

        if (!latestDoc) return;

        await updateDoc(
            doc(
                window.db,
                "sessions",
                latestDoc.id
            ),
            {
                player1_name: player1,
                player2_name: player2,
                players_updated_at:
                    new Date().toISOString()
            }
        );

        console.log(
            "✅ PLAYER NAMES SAVED:",
            t.name,
            player1 || "Guest Player 1",
            "VS",
            player2 || "Guest Player 2"
        );

    }
    catch (err) {

        console.error(
            "❌ PLAYER NAME SAVE ERROR:",
            err
        );

    }
}


/******************************************************
 * CHANGE RATE
 ******************************************************/
async function changeRate(id, rateType, value) {

    let table = tables.find(t => String(t.id) === String(id));
    if (!table) return;

    if (rateType === "frame") {
        table.frameRate = Number(value);
        table.playType = "frame";
    } 
    else if (rateType === "century") {
        table.centuryRate = Number(value);
        table.playType = "century";
    }

    updateDisplay(id);

    if (table.isRunning) {
        updateButtons(id, "running");
    }

    // 🔥 SAVE TO FIREBASE
    await updateDoc(doc(window.db, "tables", id), {
        play_type: table.playType,
        frame_rate: table.frameRate,
        century_rate: table.centuryRate
    });
}
function handleRateChange(id, select) {
    const value = select.value;

    const [type, rate] = value.split("-");

    changeRate(id, type, rate);

}
/******************************************************
 * CHECK-IN FUNCTION
 ******************************************************/
async function checkIn(id) {
    let t = tables.find(x => String(x.id) === String(id));

    if (t.isRunning) return;

  // 👥 GET PLAYER NAMES BEFORE CHECK-IN
const player1Input =
    document.getElementById(`player1-${id}`);

const player2Input =
    document.getElementById(`player2-${id}`);

t.player1 =
    player1Input?.value.trim() || "";

t.player2 =
    player2Input?.value.trim() || "";

console.log(
    "👥 CHECK-IN PLAYERS:",
    t.player1 || "Guest Player 1",
    "VS",
    t.player2 || "Guest Player 2"
);

// =====================================================
// 🔥 BOOKING PROCEED CHECK
// =====================================================

let bookingForThisTable = null;

if (pendingBookingProceed) {

    const bookingBranch =
        String(pendingBookingProceed.branch || "")
        .replace(/\s+/g, "")
        .toLowerCase();

    const currentBranch =
        String(BRANCH || "")
        .replace(/\s+/g, "")
        .toLowerCase();

    const bookingResourceId =
        String(pendingBookingProceed.resource_id || "");

    const bookingResourceName =
        String(pendingBookingProceed.resource_name || "")
        .trim()
        .toLowerCase();

    const currentTableId =
        String(t.id || "");

    const currentTableName =
        String(t.name || "")
        .trim()
        .toLowerCase();

    // ✅ SAME BRANCH + SAME TABLE/ROOM
    if (
        bookingBranch === currentBranch &&
        (
            bookingResourceId === currentTableId ||
            bookingResourceName === currentTableName
        )
    ) {

        bookingForThisTable = pendingBookingProceed;

        console.log(
            "✅ BOOKING MATCHED WITH TABLE:",
            bookingForThisTable
        );
    }
}
  
  

// 🔥 ADD THIS LOCK (EXACT YAHAIN)
if (window._creatingSession) {
    console.log("⛔ Session already creating...");
    return;
}
window._creatingSession = true;

    t.isRunning = true;
    t.checkinTime = Date.now();
  // 🔥 FREEZE CURRENT SESSION RATE
const currentSelected =
document.querySelector(
`select[onchange="handleRateChange('${t.id}', this)"]`
);

let selectedValue = currentSelected
? currentSelected.value
: `frame-${t.frameRate}`;

const [selectedType, selectedRate] =
selectedValue.split("-");

// 🔥 FINAL FREEZE
t.selectedPlayType = selectedType;

t.selectedRate = Number(selectedRate || 0);

  
    

    t.afterCheckout = false;
    // 🔥 AGAR PREVIOUS BILL UNPAID HAI → VIEW BILL HIDE
updateButtons(id, "idle");
    
    

    t.checkoutTime = null;
    t.playSeconds = 0;
    t.liveAmount = 0;

    t.discount = 0;
  
    t.canteenTotal = 0;
    t.canteenItems = {};

    updateButtons(id, "running");
    runTimer(id);
    

// 🔥 STEP 1: check if already running session exists
const q = query(
    collection(window.db, "sessions"),
    where("table_id", "==", t.name),
    where("branch", "==", BRANCH),
    where("end_time", "==", null),
    where("is_deleted", "==", false)
);

const snap = await getDocs(q);

// 🔥 STEP 2: if exists → DO NOT create new
if (!snap.empty) {
    console.log("⚠️ Session already exists, skipping new check-in");

    // 🔥 FORCE UI FIX
    t.isRunning = true;

    window._creatingSession = false; // 🔥 IMPORTANT
    return;
}

// 🔥 STEP 3: create new session
  // =====================================================
// 🔥 CHECK IF THIS TABLE HAS PENDING BOOKING
// =====================================================

  
try {

    const sessionData = {
        table_id: t.name,
        branch: BRANCH,

        start_time: new Date().toISOString(),
        end_time: null,

        play_type: t.selectedPlayType,
        selected_rate: t.selectedRate,

        frame_rate: t.frameRate,
        century_rate: t.centuryRate,

        day_id: window.currentDayId,

        is_deleted: false,

        // Shift 2 already closed: this transaction belongs to next day's accounting.
        post_shift2_close: !!shift2,
        carry_forward_from_shift2: !!shift2,
        ...(shift2 ? { shift_number: 1 } : {})
    };

    // 👥 PLAYER NAMES
sessionData.player1_name = t.player1 || "";
sessionData.player2_name = t.player2 || "";
sessionData.players_updated_at = new Date().toISOString();
  
    // =====================================================
    // 🔥 ATTACH BOOKING DATA TO SESSION
    // =====================================================
    if (bookingForThisTable) {

        sessionData.booking_id =
            bookingForThisTable.booking_id || null;

        sessionData.booking_customer_name =
            bookingForThisTable.customer_name || "";

        sessionData.booking_customer_phone =
            bookingForThisTable.customer_phone || "";

sessionData.booking_advance =
    Number(bookingForThisTable.advance_amount || 0);

        sessionData.booking_advance_payment_status =
            bookingForThisTable.payment_status || "unpaid";

        sessionData.booking_advance_paid_at =
            bookingForThisTable.advance_paid_at || null;

        sessionData.booking_resource_id =
            bookingForThisTable.resource_id || "";

        sessionData.booking_resource_name =
            bookingForThisTable.resource_name || t.name;

        sessionData.from_booking = true;

        console.log(
            "✅ BOOKING ATTACHED TO SESSION:",
            sessionData
        );
    }
    else {
        sessionData.from_booking = false;
    }

const createdSession = await addDoc(
    collection(window.db, "sessions"),
    sessionData
);
t.activeSessionId = createdSession.id;
t.bookedDurationSeconds = null;
t.bookedEndTime = null;
t._oneMinuteAnnounced = false;
t._thirtySecondPopupOpened = false;
t._autoCheckoutTriggered = false;

  // =====================================================
// ✅ BOOKING CHECK-IN SUCCESS
// =====================================================

if (bookingForThisTable) {

    console.log(
        "✅ BOOKING SESSION STARTED:",
        bookingForThisTable.booking_id
    );

    // Ab booking session mein permanently attach ho chuki hai.
    // Yellow BOOKING CHECK-IN indicator hata sakte hain.
    localStorage.removeItem(
        "pendingBookingProceed"
    );

    pendingBookingProceed = null;
}


} catch (err) {

    console.error(
        "❌ Session create error:",
        err
    );

} finally {

    // 🔥 LOCK RELEASE (VERY IMPORTANT)
    window._creatingSession = false;
}
}



/******************************************************
 * CHECK-OUT FUNCTION
 ******************************************************/
let pendingPlayerCheckout = null;

let bookedTimeTargetId = null;

function setBookedTime(id) {
    // Safety guard: booked-time popup is intentionally disabled for now.
    return;

    const t = tables.find(x => String(x.id) === String(id));
    if (!t || !t.isRunning) { alert("Pehle table check-in karein."); return; }

    bookedTimeTargetId = id;
    const minutesInput = document.getElementById("bookedMinutesInput");
    minutesInput.value = t.bookedDurationSeconds
        ? String(Math.round(t.bookedDurationSeconds / 60))
        : "";
    document.getElementById("bookedTimePopup").classList.remove("hidden");
    minutesInput.focus();

    document.getElementById("saveBookedTimeBtn").onclick = saveBookedTime;
    document.getElementById("cancelBookedTimeBtn").onclick = () => {
        document.getElementById("bookedTimePopup").classList.add("hidden");
        bookedTimeTargetId = null;
    };
}

async function saveBookedTime() {
    const id = bookedTimeTargetId;
    const t = tables.find(x => String(x.id) === String(id));
    if (!t || !t.isRunning) {
        document.getElementById("bookedTimePopup").classList.add("hidden");
        alert("Table ab running nahi hai.");
        return;
    }

    const minutes = Number(String(document.getElementById("bookedMinutesInput").value).trim());
    if (!Number.isInteger(minutes) || minutes < 15 || minutes > 360) {
        alert("15 se 360 minutes ke darmiyan total playing time enter karein.");
        return;
    }

    try {
        const q = query(collection(window.db, "sessions"),
            where("table_id", "==", t.name), where("branch", "==", BRANCH), where("end_time", "==", null));
        const snap = await getDocs(q);
        let latest = null, latestStart = 0;
        snap.forEach(d => {
            const start = new Date(d.data().start_time).getTime();
            if (start > latestStart) { latestStart = start; latest = d; }
        });
        if (!latest) { alert("Running session Firebase mein nahi mili. Dobara try karein."); return; }

        // Customer ka entered time check-in se count hoga, popup save karne ke waqt se nahi.
        // Example: 1 minute already played + 15 minutes total = 14 minutes remaining.
        const sessionStart = Number(t.checkinTime) || latestStart;
        const bookedEnd = sessionStart + minutes * 60 * 1000;
        const durationSeconds = Math.max(0, Math.floor((bookedEnd - sessionStart) / 1000));

        await updateDoc(doc(window.db, "sessions", latest.id), {
            booked_duration_seconds: durationSeconds,
            booked_end_time: new Date(bookedEnd).toISOString(),
            one_minute_announced: false,
            thirty_second_popup_opened: false
        });

        t.activeSessionId = latest.id;
        t.bookedDurationSeconds = durationSeconds;
        t.bookedEndTime = bookedEnd;
        t._oneMinuteAnnounced = false;
        t._thirtySecondPopupOpened = false;
        t._autoCheckoutTriggered = false;

        document.getElementById("bookedTimePopup").classList.add("hidden");
        bookedTimeTargetId = null;
        updateDisplay(id);
        alert(t.name + " ke liye total " + minutes + " minutes ka time set ho gaya.");
    } catch (error) {
        console.error("Booked timer save error:", error);
        alert("Timer save nahi ho saka. Internet connection check karein.");
    }
}

function checkOut(id) {

    const t = tables.find(
        x => String(x.id) === String(id)
    );

    if (!t || !t.isRunning) return;

    // Current names from inputs bhi read kar lo
    const player1Input =
        document.getElementById(`player1-${id}`);

    const player2Input =
        document.getElementById(`player2-${id}`);

    const player1 =
        player1Input?.value.trim() ||
        t.player1 ||
        "Guest Player 1";

    const player2 =
        player2Input?.value.trim() ||
        t.player2 ||
        "Guest Player 2";

    pendingPlayerCheckout = {
        tableId: id,
        player1,
        player2
    };

    document.getElementById(
        "playerCheckoutTableName"
    ).innerText = t.name;

    const matchup = document.getElementById("playerCheckoutVs");
    const player1Name = document.createElement("span");
    const versusIcon = document.createElement("span");
    const player2Name = document.createElement("span");

    player1Name.className = "checkout-player-name";
    player1Name.textContent = player1;

    versusIcon.className = "checkout-versus-icon";
    versusIcon.textContent = "⚔";
    versusIcon.setAttribute("aria-label", "versus");
    versusIcon.setAttribute("title", "Versus");

    player2Name.className = "checkout-player-name";
    player2Name.textContent = player2;

    matchup.replaceChildren(player1Name, versusIcon, player2Name);

    document.getElementById(
        "checkoutPlayer1Btn"
    ).innerText = player1;

    document.getElementById(
        "checkoutPlayer2Btn"
    ).innerText = player2;

    document.getElementById(
        "playerCheckoutPopup"
    ).classList.remove("hidden");
}

// =====================================================
// 👥 PLAYER CHECKOUT POPUP ACTIONS
// =====================================================

async function confirmPlayerCheckout(playerNumber) {

    if (!pendingPlayerCheckout) {
        console.warn("⚠️ No pending player checkout");
        return;
    }

    const {
        tableId,
        player1,
        player2
    } = pendingPlayerCheckout;

    const selectedPlayer =
        playerNumber === 1
            ? player1
            : player2;

    const t = tables.find(
        x => String(x.id) === String(tableId)
    );

    if (!t) return;

    if (t._checkoutInProgress) return;
    t._checkoutInProgress = true;

    // Selected billed player temporarily table par save
    t.checkoutPlayer = selectedPlayer;

    console.log(
        "👤 GAME OFF PLAYER SELECTED:",
        selectedPlayer
    );

    // Popup close
    document.getElementById(
        "playerCheckoutPopup"
    )?.classList.add("hidden");

    // Pending clear BEFORE original checkout
    pendingPlayerCheckout = null;

    // Original checkout continue
    try {
        await completeCheckOut(tableId);
    } catch (error) {
        t._checkoutInProgress = false;
        console.error("Checkout failed:", error);
        alert("Checkout save nahi ho saka. Dobara try karein.");
    }
}


function cancelPlayerCheckout() {

    document.getElementById(
        "playerCheckoutPopup"
    )?.classList.add("hidden");

    pendingPlayerCheckout = null;

    console.log("❌ PLAYER CHECKOUT CANCELLED");
}


// PLAYER 1 BUTTON
document.getElementById(
    "checkoutPlayer1Btn"
)?.addEventListener("click", function () {

    confirmPlayerCheckout(1);

});


// PLAYER 2 BUTTON
document.getElementById(
    "checkoutPlayer2Btn"
)?.addEventListener("click", function () {

    confirmPlayerCheckout(2);

});


// CANCEL BUTTON
document.getElementById(
    "cancelPlayerCheckoutBtn"
)?.addEventListener("click", function () {

    cancelPlayerCheckout();

});


async function completeCheckOut(id) {

    let t = tables.find(x => String(x.id) === String(id));
    if (!t || t.afterCheckout) return;

// 🔥 FINAL FREEZE (IMPORTANT)
t.afterCheckout = true;
t.isRunning = false; // 🔥 FORCE STOP
t.checkoutTime = Date.now();

t.finalSeconds = t.playSeconds;
t.finalAmount = t.liveAmount;   // ✅ ADD THIS HERE

  // 🔥 DEFAULT DISCOUNT
if (!t.discount) {
    t.discount = 0;
}

  // 🔥 GET CURRENT SELECTED RATE AT CHECKOUT
const currentSelected =
document.querySelector(
`select[onchange="handleRateChange('${t.id}', this)"]`
);

let selectedValue = currentSelected
? currentSelected.value
: `frame-${t.frameRate}`;

const [selectedType, selectedRate] =
selectedValue.split("-");

// 🔥 FINAL CHECKOUT VALUES
t.selectedPlayType = selectedType;
t.selectedRate = Number(selectedRate || 0);

  
    // 🔥 FIREBASE UPDATE
    const q = query(
        collection(window.db, "sessions"),
        where("table_id", "==", t.name),
        where("branch", "==", BRANCH),
        where("end_time", "==", null)
    );

    const snap = await getDocs(q);

    let latestSession = null;
let latestTime = 0;

snap.forEach(d => {
    const data = d.data();

    let time = new Date(data.start_time).getTime();

    if (time > latestTime) {
        latestTime = time;
        latestSession = d;
    }
});

// 🔥 BOOKING DATA FOR LOCAL HISTORY
let checkoutSessionData = null;

// 🔥 FIX: preserve the session's original shift.
// Never recalculate Shift 1/2 from the current UI state at checkout.
let checkoutShiftNumber = getCurrentShiftNumber();

if (latestSession) {

    checkoutSessionData = latestSession.data();

    const storedShiftNumber =
        Number(checkoutSessionData?.shift_number);

    if (storedShiftNumber === 1 || storedShiftNumber === 2) {
        checkoutShiftNumber = storedShiftNumber;
    }

    // Exact same time session + booking dono ke liye
    const checkoutNow =
        new Date().toISOString();

  console.log("===== UPDATE DATA =====");
console.log({
    day_id: window.currentDayId,
    shift_number: checkoutShiftNumber,
    table: t.name
});
    await updateDoc(
        doc(
            window.db,
            "sessions",
            latestSession.id
        ),
        {
            end_time: checkoutNow,
            ...(t.bookedEndTime ? { billed_end_time: new Date(t.bookedEndTime).toISOString() } : {}),

            original_game_amount:
                t.finalAmount,

            discount:
                t.discount || 0,

            final_game_amount:
                t.finalAmount - (t.discount || 0),

            final_amount:
                t.finalAmount - (t.discount || 0),

            final_seconds:
                t.finalSeconds,

            canteen_total:
                t.canteenTotal,

            selected_rate:
                t.selectedRate || 0,

            selected_play_type:
                t.selectedPlayType || t.playType,

            canteen_items:
                t.canteenItems,

          // 👥 PLAYER / GAME OFF DATA
player1_name:
    t.player1 || "",

player2_name:
    t.player2 || "",

billed_player_name:
    t.checkoutPlayer || "",

game_off_player:
    t.checkoutPlayer || "",

players_match:
    `${t.player1 || "Guest Player 1"} VS ${t.player2 || "Guest Player 2"}`,

player_checkout_at:
    checkoutNow,

paid: false,

day_id:
    window.currentDayId,

shift_number:
    checkoutShiftNumber
        }
    );

  console.log("UPDATE SUCCESS");


    // 👥 VERIFY PLAYER CHECKOUT DATA
const verifySnap = await getDoc(
    doc(window.db, "sessions", latestSession.id)
);

const verifyData = verifySnap.data();

console.log("========== 👥 PLAYER CHECKOUT SAVED ==========");
console.log("SESSION ID:", latestSession.id);
console.log("TABLE:", t.name);
console.log("SHIFT SAVED:", verifyData?.shift_number);
console.log("DAY ID:", verifyData?.day_id);
console.log("PLAYER 1:", verifyData?.player1_name);
console.log("PLAYER 2:", verifyData?.player2_name);
console.log("GAME OFF:", verifyData?.game_off_player);
console.log("BILLED PLAYER:", verifyData?.billed_player_name);
console.log("MATCH:", verifyData?.players_match);
console.log("AMOUNT:", verifyData?.final_game_amount);
console.log("==============================================");
  

    // ==========================================
    // 🔥 BOOKING SLOT RELEASE ON CHECKOUT
    // ==========================================

    if (checkoutSessionData?.booking_id) {

        try {

await updateDoc(
    doc(
        window.db,
        "bookings",
        checkoutSessionData.booking_id
    ),
    {
        actual_end_at: checkoutNow,
        checked_out_at: checkoutNow,

        // 🔥 BOOKING COMPLETE ON TABLE CHECKOUT
        status: "completed",
        completed_at: checkoutNow,

        updated_at: checkoutNow
    }
);

            console.log(
                "✅ BOOKING SLOT RELEASED ON CHECKOUT:",
                checkoutSessionData.booking_id
            );

        }

        catch (bookingError) {

            console.error(
                "❌ BOOKING CHECKOUT RELEASE ERROR:",
                bookingError
            );

        }

    }

}

    // 🔥 HISTORY SAVE (CORRECT PLACE)
    if (!t.history) t.history = [];
  
  // 🔥 SAVE HISTORY (MAIN FIX)
if (
    latestSession &&
    !t.history.some(h =>
        String(h.sessionId) === String(latestSession.id)
    )
) {
    t.history.push({
        sessionId: latestSession.id,
      shiftNumber:
    checkoutShiftNumber,

    checkin: t.checkinTime,
    checkout: t.checkoutTime,
    playSeconds: t.finalSeconds,
    originalAmount: t.finalAmount,

discount: t.discount || 0,

amount:
    t.finalAmount - (t.discount || 0),
    canteenAmount: t.canteenTotal,
    total:
(
    t.finalAmount -
    (t.discount || 0)
)
+
t.canteenTotal,
    paid: false,
    paidTime: null,
rate: t.selectedRate || 0,

playType: t.selectedPlayType || t.playType,
canteenItems: { ...t.canteenItems },

// 🔥 BOOKING DATA
bookingId:
    checkoutSessionData?.booking_id || null,

bookingAdvance:
    Number(checkoutSessionData?.booking_advance || 0),

bookingAdvancePaymentStatus:
    checkoutSessionData?.booking_advance_payment_status || "unpaid",

bookingAdvancePaidAt:
    checkoutSessionData?.booking_advance_paid_at
        ? new Date(checkoutSessionData.booking_advance_paid_at).getTime()
        : null,

fromBooking:
    checkoutSessionData?.from_booking === true ||
    !!checkoutSessionData?.booking_id,

// 🔥 PAYMENT WILL BE CALCULATED ON PAID
remainingPayment: 0
});
  }



    updateButtons(id, "afterCheckout");
    updateDisplay(id);
    t._checkoutInProgress = false;
    t.bookedEndTime = null;
    t.bookedDurationSeconds = null;
}
/******************************************************
 * TIMER — (1 SEC = 1 MIN CHARGE FIX)
 ******************************************************/
function calculateLiveAmount(t, seconds) {
    const isPoolTable = /^pools?\b/i.test(String(t.name || ""));
    const chargeMinutes = Math.ceil(seconds / 60);
    if (isPoolTable) {
        const poolBillMinutes = Math.max(15, chargeMinutes);
        return smartRoundAmount(100 + Math.max(0, poolBillMinutes - 15) * 7);
    }
    const rate = t.selectedRate || (t.playType === "century" ? t.centuryRate : t.frameRate);
    return smartRoundAmount(Math.max(10, chargeMinutes) * rate);
}

function announceTableVoice(message) {
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) return;
    try {
        window.speechSynthesis.cancel();
        const speech = new SpeechSynthesisUtterance(message);
        speech.lang = "en-US";
        speech.rate = 0.92;
        window.speechSynthesis.speak(speech);
    } catch (error) { console.warn("Voice announcement unavailable:", error); }
}

function runTimer(id) {
    const t = tables.find(x => String(x.id) === String(id));
    if (!t || !t.isRunning || t.afterCheckout) {
        if (t) t._timerLoopRunning = false;
        return;
    }
    const now = Date.now();
    const elapsed = Math.max(0, Math.floor((now - t.checkinTime) / 1000));
    const hasBookedEnd = Number(t.bookedEndTime) > 0;
    // Use the same floored elapsed seconds for Play Time and Remaining.
    // This keeps Play Time + Remaining exactly equal to booked duration.
    const remaining = hasBookedEnd
        ? Math.max(0, Number(t.bookedDurationSeconds || 0) - elapsed)
        : null;

    if (hasBookedEnd && remaining <= 0) {
        if (!t._expiryAnnounced) {
            t._expiryAnnounced = true;
            announceTableVoice("Time is over. " + t.name + ", please finish your game.");
        }
        // Cap play/billing time at booked end; actual checkout timestamp remains the staff/system time.
        t.playSeconds = Math.max(0, Number(t.bookedDurationSeconds) ||
            Math.floor((t.bookedEndTime - t.checkinTime) / 1000));
        t.liveAmount = calculateLiveAmount(t, t.playSeconds);
        updateDisplay(id);
        if (!t._autoCheckoutTriggered) {
            t._autoCheckoutTriggered = true;
            if (!pendingPlayerCheckout || String(pendingPlayerCheckout.tableId) !== String(id)) checkOut(id);
            if (pendingPlayerCheckout && String(pendingPlayerCheckout.tableId) === String(id)) confirmPlayerCheckout(1);
        }
        t._timerLoopRunning = false;
        return;
    }

    t.playSeconds = elapsed;
    t.liveAmount = calculateLiveAmount(t, t.playSeconds);

    if (hasBookedEnd && remaining <= 60 && !t._oneMinuteAnnounced) {
        t._oneMinuteAnnounced = true;
        announceTableVoice("Attention please! " + t.name + ", one minute remaining.");
        if (t.activeSessionId) updateDoc(doc(window.db, "sessions", t.activeSessionId),
            { one_minute_announced: true }).catch(e => console.warn("Timer warning sync:", e));
    }
    if (hasBookedEnd && remaining <= 30 && !t._thirtySecondPopupOpened) {
        t._thirtySecondPopupOpened = true;
        checkOut(id);
        if (t.activeSessionId) updateDoc(doc(window.db, "sessions", t.activeSessionId),
            { thirty_second_popup_opened: true }).catch(e => console.warn("Timer popup sync:", e));
    }

    updateDisplay(id);
    if (!t._timerLoopRunning) {
        t._timerLoopRunning = true;
        setTimeout(() => { t._timerLoopRunning = false; runTimer(id); }, 1000);
    }
}

/******************************************************
 * UPDATE DISPLAY
 ******************************************************/
function updateDisplay(id) {

    let t = tables.find(x => String(x.id) === String(id));
    if (!t) return;

    // 🔥 SAFE ELEMENT GET
    let checkinEl = document.getElementById(`checkin-${id}`);
    let checkoutEl = document.getElementById(`checkout-${id}`);
    let playtimeEl = document.getElementById(`playtime-${id}`);
    let amountEl = document.getElementById(`amount-${id}`);
    let canteenEl = document.getElementById(`canteen-items-${id}`);
    let bookedLine = document.getElementById(`bookedLine-${id}`);
    let bookedCountdown = document.getElementById(`bookedCountdown-${id}`);

    // ❌ AGAR DOM READY NA HO → SKIP
    if (!checkinEl || !checkoutEl || !playtimeEl || !amountEl) return;

    checkinEl.innerText = t.checkinTime ? formatTime(t.checkinTime) : "--:--:--";
    checkoutEl.innerText = t.checkoutTime ? formatTime(t.checkoutTime) : "--:--:--";

    let displayPlaySeconds = t.afterCheckout ? t.finalSeconds : t.playSeconds;
    if (t.isRunning && Number(t.bookedEndTime) > 0) {
        const elapsedNow = Math.max(0, Math.floor((Date.now() - t.checkinTime) / 1000));
        displayPlaySeconds = Math.min(elapsedNow, Number(t.bookedDurationSeconds) || elapsedNow);
    }
    playtimeEl.innerText = formatSeconds(displayPlaySeconds);

let finalGame = t.afterCheckout
? (
    (t.finalAmount || 0)
    -
    (t.discount || 0)
)
: (t.liveAmount || 0);

let amount =
finalGame + (t.canteenTotal || 0);

    amountEl.innerText = amount;

    if (bookedLine && bookedCountdown) {
        if (t.isRunning && t.bookedEndTime) {
            const elapsedNow = Math.max(0, Math.floor((Date.now() - t.checkinTime) / 1000));
            const left = Math.max(0, Number(t.bookedDurationSeconds || 0) - elapsedNow);
            bookedLine.style.display = "";
            bookedCountdown.innerText = formatSeconds(left);
            bookedCountdown.style.color = left <= 60 ? "#ff6666" : "#00ffcc";
        } else {
            bookedLine.style.display = "none";
        }
    }

    let itemsHTML = "";
    Object.values(t.canteenItems).forEach(item => {
        itemsHTML += `${item.name} x${item.qty}<br>`;
    });

    if (canteenEl) canteenEl.innerHTML = itemsHTML;
}

/******************************************************
 * FORMAT HELPERS
 ******************************************************/
function formatTime(ms){
    return new Date(ms).toLocaleTimeString('en-PK', {
        timeZone: 'Asia/Karachi',   // ✅ Pakistan time force
        hour: '2-digit',
        minute: '2-digit',
        hour12: true               // ✅ AM/PM
    });
}
function pad(n){ return n<10 ? "0"+n : n; }
function formatSeconds(sec){
    let h = Math.floor(sec/3600);
    let m = Math.floor((sec%3600)/60);
    let s = sec%60;
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

// 🔥 SMART ROUNDING SYSTEM
function smartRoundAmount(amount) {

    let lastDigit = amount % 10;

    // 1 → 5 = DOWN
    if (lastDigit >= 1 && lastDigit <= 5) {
        return amount - lastDigit;
    }

    // 6 → 9 = UP
    if (lastDigit >= 6 && lastDigit <= 9) {
        return amount + (10 - lastDigit);
    }

    return amount;
}

/******************************************************
 * BUTTON STATUS LOGIC (FULL FIX)
 ******************************************************/
function updateButtons(id, mode) {

    let checkInBtn = document.getElementById(`checkinBtn-${id}`);
    let checkOutBtn = document.getElementById(`checkoutBtn-${id}`);
    let afterRow = document.getElementById(`afterRow-${id}`);

    let histBtn = document.getElementById(`historyBtn-${id}`);
    let editBtn = document.getElementById(`editBtn-${id}`);
    let delBtn = document.getElementById(`deleteBtn-${id}`);

    let canteenBtn = document.getElementById(`canteenBtn-${id}`);
    let shiftBtn = document.getElementById(`shiftBtn-${id}`);
    let bookedTimeBtn = document.getElementById(`bookedTimeBtn-${id}`);

    let t = tables.find(x => String(x.id) === String(id));
    let last = t.history[t.history.length - 1];

    // 🔥 RUNNING MODE
    if (mode === "running") {

        // SET TIME button stays visible for reference but is disabled for now.
        if (bookedTimeBtn) {
            bookedTimeBtn.classList.remove("hidden");
            bookedTimeBtn.disabled = true;
            bookedTimeBtn.title = "Set Time filhal disabled hai";
            bookedTimeBtn.setAttribute("aria-disabled", "true");
        }
        checkInBtn.classList.add("hidden");
        checkOutBtn.classList.remove("hidden");
        afterRow.classList.add("hidden");

        histBtn.classList.remove("hidden");
        editBtn.classList.add("hidden");
        delBtn.classList.add("hidden");

        canteenBtn.classList.remove("hidden");
        shiftBtn.classList.remove("hidden");

        return;
    }

    // 🔥 AFTER CHECKOUT MODE
    if (mode === "afterCheckout") {

        if (bookedTimeBtn) bookedTimeBtn.classList.add("hidden");
        checkInBtn.classList.add("hidden");
        checkOutBtn.classList.add("hidden");

        histBtn.classList.remove("hidden");
        editBtn.classList.remove("hidden");
        delBtn.classList.remove("hidden");

        canteenBtn.classList.add("hidden");
        shiftBtn.classList.add("hidden");

        // 🔥 LOGIC
        if (last && !last.paid) {
            afterRow.classList.remove("hidden"); // VIEW BILL SHOW
        } else {
            afterRow.classList.add("hidden");
            checkInBtn.classList.remove("hidden"); // CHECKIN SHOW
        }

        return;
    }

    // 🔥 IDLE MODE
    if (bookedTimeBtn) bookedTimeBtn.classList.add("hidden");
    checkInBtn.classList.remove("hidden");
    checkOutBtn.classList.add("hidden");
    afterRow.classList.add("hidden");

    histBtn.classList.remove("hidden");
    editBtn.classList.remove("hidden");
    delBtn.classList.remove("hidden");

    canteenBtn.classList.add("hidden");
    shiftBtn.classList.add("hidden");
}
/******************************************************
 * BILL POPUP — SHOW BILL FOR A TABLE
 ******************************************************/
async function showBill(id) {

    let t = tables.find(x => String(x.id) === String(id));

    let academy = localStorage.getItem("academyName") || "Rasson Snooker Academy";
    let branch = BRANCH || "Rasson1";

    let checkin = t.checkinTime ? formatTime(t.checkinTime) : "--";
    let checkout = t.checkoutTime ? formatTime(t.checkoutTime) : "--";
    let playtime = formatSeconds(t.finalSeconds || t.playSeconds);

    let bill = document.getElementById("billDetails");

    let canteenDetails = "";
    let canteenTotal = 0;

    Object.values(t.canteenItems || {}).forEach(item => {
        let total = item.qty * item.price;
        canteenTotal += total;

        canteenDetails += `<p>${item.name} x${item.qty}</p>`;
    });

    if (!canteenDetails) canteenDetails = `<p>No items</p>`;

    let originalAmount =
t.finalAmount || t.liveAmount;

let discount =
t.discount || 0;

let gameAmount =
originalAmount - discount;

  // ==============================================
// 🔥 BOOKING ADVANCE - BILL DISPLAY
// ==============================================

let bookingAdvance = 0;

try {

    const q = query(
        collection(window.db, "sessions"),
        where("table_id", "==", t.name),
        where("branch", "==", BRANCH),
        where("is_deleted", "==", false)
    );

    const snap = await getDocs(q);

    let latestSession = null;
    let latestTime = 0;

    snap.forEach(d => {

        const s = d.data();

        if (!s.end_time) return;

        const endTime =
            new Date(s.end_time).getTime();

        if (endTime > latestTime) {
            latestTime = endTime;
            latestSession = s;
        }

    });

    if (
        latestSession &&
        latestSession.booking_id
    ) {

        bookingAdvance =
            Number(
                latestSession.booking_advance || 0
            );

    }

}
catch (error) {

    console.error(
        "BOOKING ADVANCE READ ERROR:",
        error
    );

    bookingAdvance = 0;
}

let billTotal =
    gameAmount + canteenTotal;

let remainingAmount =
    Math.max(
        0,
        billTotal - bookingAdvance
    );

    bill.innerHTML = `
<div style="width:300px; margin:auto; font-family:monospace; color:#000; background:#fff; padding:15px; border-radius:10px;">

    <center>
    <img src="../assets/bill-logo.png" style="width:120px; margin-bottom:5px;">
    <h3 style="margin:0;">${academy}</h3>
    <small>${branch}</small>
</center>

    <hr>

    <p><b>Table:</b> ${t.name}</p>
    <p><b>Check-in:</b> ${checkin}</p>
    <p><b>Checkout:</b> ${checkout}</p>
    <p><b>Play Time:</b> ${playtime}</p>
    <p><b>Play Type:</b> ${t.selectedPlayType || t.playType}</p>

<p><b>Rate:</b> Rs ${t.selectedRate || 0}</p>

    <hr>

<p><b>Game Charges</b></p>

<p>Original: Rs ${originalAmount}</p>

<p>Discount: Rs ${discount}</p>

<p>Final: Rs ${gameAmount}</p>

    <hr>

    <p><b>Canteen</b></p>
    ${Object.values(t.canteenItems || {}).map(item => `
        <div style="display:flex; justify-content:space-between;">
            <span>${item.name} x${item.qty}</span>
            <span>${item.qty * item.price}</span>
        </div>
    `).join("") || "<p>No items</p>"}

    <hr>

<div style="display:flex; justify-content:space-between;">
    <b>Total Bill</b>
    <b>Rs ${billTotal}</b>
</div>

${bookingAdvance > 0 ? `
<div style="display:flex; justify-content:space-between;">
    <span>Advance Paid</span>
    <span>Rs ${bookingAdvance}</span>
</div>

<hr>

<div style="display:flex; justify-content:space-between; font-size:18px;">
    <b>Remaining</b>
    <b>Rs ${remainingAmount}</b>
</div>
` : ""}

<hr>

<center>
    <img src="../assets/QR-bill.png" style="width:100px;">
    <br>
    <small>Scan & Pay</small>
</center>

</div>
`;

    document.getElementById("billPopup").classList.remove("hidden");

    document.getElementById("paidBtn").onclick = () => completePayment(id);

  document.getElementById("applyDiscountBtn").onclick =
() => applyDiscount(id);
  
    document.getElementById("cancelBillBtn").onclick =
        () => document.getElementById("billPopup").classList.add("hidden");
}


function applyDiscount(tableId) {

    let t = tables.find(x => String(x.id) === String(tableId));

    if (!t) return;

    let input = document.getElementById("discountInput");

    let discount = Number(input.value || 0);

    let original =
        t.finalAmount || t.liveAmount || 0;

    // ❌ negative block
    if (discount < 0) {
        discount = 0;
    }

    // ❌ over-discount block
    if (discount > original) {
        alert("Discount too high ❌");
        return;
    }

    // ✅ SAVE
    t.discount = discount;

    // ✅ LIVE BILL REFRESH
    showBill(tableId);

  // 🔥 LIVE HISTORY UPDATE
if (t.history && t.history.length > 0) {

    let last = t.history[t.history.length - 1];

    last.discount = discount;

    last.originalAmount = original;

    last.amount = original - discount;

    last.total =
        (original - discount)
        + (last.canteenAmount || 0);
}

// 🔥 RESET INPUT
input.value = 0;
  
    // ✅ VISUAL MESSAGE
    alert("Discount Applied ✅");
}



async function completePayment(id) {

    let t = tables.find(x => String(x.id) === String(id));
    if (!t || !t.history.length) return;

    let last = t.history[t.history.length - 1];

    last.paid = true;
  last.paidTime = Date.now();

      // 🖨️ OPEN PRINT WINDOW IMMEDIATELY FROM PAID BUTTON CLICK
    let printWindow = window.open(
        "",
        "_blank",
        "width=300,height=600"
    );

    if (!printWindow) {
        alert("Print popup blocked ❌\nBrowser mein popups allow karo.");
        return;
    }

// 🔥 FIREBASE UPDATE (MAIN FIX)
// 🔥 GET ONLY LAST CLOSED SESSION
const q = query(
    collection(window.db, "sessions"),
    where("table_id", "==", t.name),
    where("branch", "==", BRANCH),
    where("is_deleted", "==", false)
);

// 🔥 EXACT UNPAID CHECKED-OUT SESSION KO PAID KARO
const snap = await getDocs(q);

let latestSession = null;
let latestTime = 0;

snap.forEach(d => {

    const data = d.data();

    // Running session nahi chahiye
    if (!data.end_time) return;

    // Already paid session dobara select nahi hoga
    if (data.paid === true) return;

    // Deleted session ignore
    if (data.is_deleted === true) return;

    const time =
        new Date(data.end_time).getTime();

    if (time > latestTime) {

        latestTime = time;

        latestSession = {
            id: d.id,
            ...data
        };
    }
});

if (latestSession) {

    const paidNow =
        new Date().toISOString();


      // ==============================================
    // BOOKING ADVANCE PAYMENT CALCULATION
    // ==============================================

const bookingAdvance =
    (
        latestSession.booking_id &&
        latestSession.booking_advance_payment_status === "paid"
    )
        ? Number(latestSession.booking_advance || 0)
        : 0;

    const gameAfterDiscount =
        Math.max(
            0,
            Number(t.finalAmount || 0)
            - Number(t.discount || 0)
        );

    const canteenAmount =
        Number(t.canteenTotal || 0);

    const totalBillAmount =
        gameAfterDiscount + canteenAmount;

    const remainingPayment =
        Math.max(
            0,
            totalBillAmount - bookingAdvance
        );

  // 🔥 SYNC LOCAL HISTORY WITH PAYMENT
last.originalAmount =
    Number(t.finalAmount || 0);

last.amount =
    gameAfterDiscount;

last.canteenAmount =
    canteenAmount;
  
last.bookingAdvance = bookingAdvance;

last.remainingPayment = remainingPayment;

last.totalBillAmount = totalBillAmount;

last.fromBooking =
    !!latestSession.booking_id;

    console.log("💰 PAYMENT CALCULATION:", {
        gameAfterDiscount,
        canteenAmount,
        totalBillAmount,
        bookingAdvance,
        remainingPayment
    });

    // ==============================================
    // EXISTING SESSION PAYMENT
    // ==============================================

await updateDoc(
    doc(
        window.db,
        "sessions",
        latestSession.id
    ),
    {
        paid: true,
        paid_time: paidNow,

        // GAME
        discount:
            Number(t.discount || 0),

        original_game_amount:
            Number(t.finalAmount || 0),

        final_game_amount:
            gameAfterDiscount,

        // CANTEEN
        canteen_amount:
            canteenAmount,

        // FULL BILL BEFORE ADVANCE
        total_bill_amount:
            totalBillAmount,

        // BOOKING ADVANCE
        booking_advance:
            bookingAdvance,

        // CUSTOMER SE AB RECEIVE HUA
        remaining_payment:
            remainingPayment,

        // ACTUAL PAYMENT AT PAID BUTTON
        final_amount:
            remainingPayment
    }
);


    // ==============================================
    // BOOKING → COMPLETED
    // Sirf booking se aaye session par chalega
    // ==============================================

    if (latestSession.booking_id) {

        try {

            await updateDoc(
                doc(
                    window.db,
                    "bookings",
                    latestSession.booking_id
                ),
{
    status: "completed",

    completed_at:
        paidNow,

    /*
       Checkout par actual_end_at pehle
       save ho chuka hoga.

       Agar kisi reason se nahi hua,
       Paid par bhi slot release ho jayega.
    */
    actual_end_at:
        latestSession.end_time ||
        paidNow,

    checked_out_at:
        latestSession.end_time ||
        paidNow,

    updated_at:
        paidNow
}
            );

            console.log(
                "✅ BOOKING COMPLETED:",
                latestSession.booking_id
            );

        }
        catch (bookingError) {

            /*
               IMPORTANT:
               Booking update fail hone se
               existing table payment ko
               fail/crash nahi karenge.
            */

            console.error(
                "❌ BOOKING COMPLETE ERROR:",
                bookingError
            );

        }

    }

}

     

    document.getElementById("billPopup").classList.add("hidden");

    // 🔥 UI UPDATE (IMPORTANT)
    updateButtons(id, "afterCheckout");

    printThermalBill(id, last, printWindow);
  
}




/******************************************************
 * CANTEEN POPUP — FOOD ITEMS
 ******************************************************/
async function openCanteen(id) {

    let t = tables.find(x => String(x.id) === String(id));

    if (!t) return;

let list = document.getElementById("canteenList");
list.innerHTML = "";

inventoryItems.forEach(item => {

    const itemName = getItemName(item);
    const itemPrice = item.selling_price || item.price || 0;
    const itemStock = getItemStock(item);
    const selectedQty = t.canteenItems?.[item.id]?.qty || 0;

    list.innerHTML += `
        <div class="canteen-item-card">

            <div class="canteen-item-info">

                <div class="canteen-item-name">
                    ${itemName}
                </div>

                <div class="canteen-item-price">
                    Rs ${itemPrice}
                </div>

                <div class="canteen-stock ${itemStock <= 5 ? 'low-stock' : ''}">
                    Stock: ${itemStock}
                    ${itemStock <= 5 ? ' ⚠ LOW' : ''}
                </div>

            </div>

            <div class="canteen-qty-controls">

                <button
                    type="button"
                    class="canteen-qty-btn minus"
                    onclick="removeItem('${id}', '${item.id}', ${itemPrice}, '${itemName}')">
                    −
                </button>

                <div class="canteen-qty-number">
                    ${selectedQty}
                </div>

                <button
                    type="button"
                    class="canteen-qty-btn plus"
                    ${itemStock <= 0 ? 'disabled' : ''}
                    onclick="addItem('${id}', '${item.id}', ${itemPrice}, '${itemName}')">
                    +
                </button>

            </div>

        </div>
    `;
});

    document.getElementById("canteenPopup").classList.remove("hidden");

    document.getElementById("closeCanteenBtn").onclick =
        () => document.getElementById("canteenPopup").classList.add("hidden");
}

async function addItem(tableId, itemId, price, name) {

    let t = tables.find(x => String(x.id) === String(tableId));
    if (!t) return;

    if (t.afterCheckout) return alert("Bill already closed");

    // 🔥 GET ITEM FROM FIREBASE MEMORY
    const item = inventoryItems.find(i => i.id === itemId);

    // 🔥 STOCK CHECK
    if (!item || getItemStock(item) <= 0) {
        alert("Out of stock ❌");
        return;
    }

    if (!t.canteenItems[itemId]) {
        t.canteenItems[itemId] = { 
    name: getItemName(item), 
    qty: 0, 
    price 
};
    }

    t.canteenItems[itemId].qty += 1;
    t.canteenTotal += price;

    // 🔥 STOCK MINUS
    await updateDoc(doc(window.db, "inventory", itemId), {
        stock: increment(-1)
    });
  // ✅ INVENTORY SALE LOG
await addDoc(
    collection(window.db, "inventory_logs"),
    {
        item_name: getItemName(item),
        qty: 1,
        type: "sale",
        branch: BRANCH,
        created_at: new Date().toISOString()
    }
);

    // 🔥 LOCAL UPDATE (IMPORTANT)
    item.stock = Math.max(0, (item.stock || 0) - 1);

    updateDisplay(tableId);
    openCanteen(tableId);
}

async function removeItem(tableId, itemId, price, name) {

    let t = tables.find(x => String(x.id) === String(tableId));
    if (!t || !t.canteenItems[itemId]) return;

    // 🔥 FREEZE LOCK
    if (t.afterCheckout) return;

    t.canteenItems[itemId].qty -= 1;
    t.canteenTotal -= price;

    if (t.canteenItems[itemId].qty <= 0) {
        delete t.canteenItems[itemId];
    }

    // 🔥 STOCK BACK FIREBASE
    const itemRef = doc(window.db, "inventory", itemId);

    await updateDoc(itemRef, {
        stock: increment(1)
    });

    updateDisplay(tableId);
    openCanteen(tableId);
}


/******************************************************
 * EDIT TABLE POPUP
 ******************************************************/
function editTable(id) {
    if (ROLE !== "admin") {
        alert("Only admin can edit ❌");
        return;
    }
    let t = tables.find(x => String(x.id) === String(id));
    editTargetId = id;

    document.getElementById("editTableName").value = t.name;
    document.getElementById("editFrameRate").value = t.frameRate;
    document.getElementById("editCenturyRate").value = t.centuryRate;

    document.getElementById("editTablePopup").classList.remove("hidden");

    document.getElementById("saveEditBtn").onclick = updateTable;
    document.getElementById("cancelEditBtn").onclick = () =>
        document.getElementById("editTablePopup").classList.add("hidden");
}

async function updateTable() {

    let t = tables.find(x => x.id === editTargetId);

    t.name = document.getElementById("editTableName").value.trim();
    t.frameRate = Number(document.getElementById("editFrameRate").value);
    t.centuryRate = Number(document.getElementById("editCenturyRate").value);

    // 🔥 FIREBASE UPDATE
    await updateDoc(doc(window.db, "tables", editTargetId), {
        table_id: t.name,
        frame_rate: t.frameRate,
        century_rate: t.centuryRate
    });

     
    renderTables();

    document.getElementById("editTablePopup").classList.add("hidden");
}

/******************************************************
 * DELETE TABLE POPUP
 ******************************************************/
function deleteTableOpen(id) {
    if (ROLE !== "admin") {
        alert("Only admin can delete ❌");
        return;
    }
    deleteTargetId = id;
    document.getElementById("deletePopup").classList.remove("hidden");

    document.getElementById("confirmDeleteBtn").onclick = deleteTableConfirm;
    document.getElementById("cancelDeleteBtn").onclick =
        () => document.getElementById("deletePopup").classList.add("hidden");
}

async function deleteTableConfirm() {

    // 🔥 FIREBASE DELETE
    await deleteDoc(doc(window.db, "tables", deleteTargetId));

    tables = tables.filter(x => x.id !== deleteTargetId);

     
    renderTables();

    document.getElementById("deletePopup").classList.add("hidden");
}

/******************************************************
 * BULK MARK SELECTED HISTORY AS PAID
 ******************************************************/
async function markSelectedHistoryPaid(tableId, indexes) {

    if (ROLE !== "admin" && ROLE !== "staff") {
        alert("Only admin/staff can mark paid ❌");
        return;
    }

    const t = tables.find(
        x => String(x.id) === String(tableId)
    );

    if (!t) {
        alert("Table not found ❌");
        return;
    }

    const selected = indexes
        .map(index => t.history[Number(index)])
        .filter(h => h && h.paid !== true && h.sessionId);

    if (selected.length === 0) {
        alert("Select unpaid history first ❌");
        return;
    }

    const confirmed = confirm(
        `Mark ${selected.length} selected games as PAID?`
    );

    if (!confirmed) return;

    try {

        const batch = writeBatch(window.db);
        const paidAt = new Date().toISOString();

        for (const h of selected) {

            const sessionRef = doc(
                window.db,
                "sessions",
                h.sessionId
            );

            const sessionSnap = await getDoc(sessionRef);

            if (!sessionSnap.exists()) continue;

            const sessionData = sessionSnap.data();

            if (sessionData.paid === true) continue;

            const fullGameAmount = Number(
                sessionData.final_game_amount ??
                sessionData.final_amount ??
                h.amount ??
                0
            );

            const bookingAdvance =
                sessionData.booking_id &&
                sessionData.booking_advance_payment_status === "paid"
                    ? Number(sessionData.booking_advance || 0)
                    : 0;

            const isBooking =
                sessionData.from_booking === true ||
                !!sessionData.booking_id;

            const collectedGameAmount = isBooking
                ? Math.max(0, fullGameAmount - bookingAdvance)
                : fullGameAmount;

            batch.update(sessionRef, {

                paid: true,

                paid_time: paidAt,

                game_collection_amount:
                    collectedGameAmount

            });
        }

        await batch.commit();

        await rebuildHistoryFromSessions();

        renderTables();

        openHistory(tableId);

        alert(
            `${selected.length} games marked as paid ✅`
        );

    } catch (error) {

        console.error(
            "❌ BULK PAYMENT ERROR:",
            error
        );

        alert("Bulk payment failed ❌");
    }
}



 /******************************************************
 * NAVIGATE BETWEEN TABLE HISTORY POPUPS
 ******************************************************/
async function navigateHistoryTable(direction) {
    const orderedTables = sortGameBillLocations(
        tables.map(table => ({ table_id: table.name, table }))
    ).map(item => item.table);

    const currentIndex = orderedTables.findIndex(
        table => String(table.id) === String(window.currentHistoryTableId)
    );

    if (currentIndex < 0) return;

    const nextIndex = currentIndex + Number(direction);
    if (nextIndex < 0 || nextIndex >= orderedTables.length) return;

    await openHistory(orderedTables[nextIndex].id);
}

/******************************************************
 * OPEN HISTORY POPUP (FULL FIX)
 ******************************************************/
async function openHistory(id) {

    // 🔥 ALWAYS rebuild from Firebase first.
    // Firebase session.shift_number is the source of truth for Shift 1/2.
    await rebuildHistoryFromSessions();

    let t = tables.find(x => String(x.id) === String(id));

    if (!t) {
        alert("Table history not found ❌");
        return;
    }

    window.currentHistoryTableId = String(id);

        // ==========================================
    // HISTORY SUMMARY COUNTERS
    // ==========================================

    const historyList = Array.isArray(t.history)
        ? t.history
        : [];

  console.table(
    historyList.map(h => ({
        shift: h.shiftNumber,
        paid: h.paid,
        total: h.total,
        booking: h.fromBooking
    }))
);
  

  const shift1History = historyList.filter(h => Number(h.shiftNumber || 1) === 1);
const shift2History = historyList.filter(h => Number(h.shiftNumber || 1) === 2);

// ===============================
// TOTAL
// ===============================

const totalGame = historyList.length;

// ===============================
// SHIFT 1
// ===============================

const shift1Game = shift1History.length;

const shift1Guest =
    shift1History.filter(h => !h.fromBooking).length;

const shift1Booking =
    shift1History.filter(h => h.fromBooking).length;

const shift1Paid =
    shift1History.filter(h => h.paid).length;

const shift1Unpaid =
    shift1History.filter(h => !h.paid).length;

const shift1PaidAmount =
    shift1History
        .filter(h => h.paid)
        .reduce((s,h)=>s+Number(h.total||0),0);

const shift1UnpaidAmount =
    shift1History
        .filter(h => !h.paid)
        .reduce((s,h)=>s+Number(h.total||0),0);

// ===============================
// SHIFT 2
// ===============================

const shift2Game = shift2History.length;

const shift2Guest =
    shift2History.filter(h => !h.fromBooking).length;

const shift2Booking =
    shift2History.filter(h => h.fromBooking).length;

const shift2Paid =
    shift2History.filter(h => h.paid).length;

const shift2Unpaid =
    shift2History.filter(h => !h.paid).length;

const shift2PaidAmount =
    shift2History
        .filter(h => h.paid)
        .reduce((s,h)=>s+Number(h.total||0),0);

const shift2UnpaidAmount =
    shift2History
        .filter(h => !h.paid)
        .reduce((s,h)=>s+Number(h.total||0),0);

    // UPDATE TOP BOXES
// ==========================================
// HISTORY SUMMARY (SHIFT WISE)
// ==========================================

// Total Game
document.getElementById("historyShift1Game").textContent =
    shift1Game;

document.getElementById("historyShift2Game").textContent =
    shift2Game;


// Guest
document.getElementById("historyShift1Guest").textContent =
    shift1Guest;

document.getElementById("historyShift2Guest").textContent =
    shift2Guest;


// Booking
document.getElementById("historyShift1Booking").textContent =
    shift1Booking;

document.getElementById("historyShift2Booking").textContent =
    shift2Booking;


// Paid
document.getElementById("historyShift1Paid").textContent =
    shift1Paid;

document.getElementById("historyShift2Paid").textContent =
    shift2Paid;

document.getElementById("historyShift1PaidAmount").textContent =
    `Rs. ${shift1PaidAmount.toLocaleString()}`;

document.getElementById("historyShift2PaidAmount").textContent =
    `Rs. ${shift2PaidAmount.toLocaleString()}`;


// Unpaid
document.getElementById("historyShift1Unpaid").textContent =
    shift1Unpaid;

document.getElementById("historyShift2Unpaid").textContent =
    shift2Unpaid;

document.getElementById("historyShift1UnpaidAmount").textContent =
    `Rs. ${shift1UnpaidAmount.toLocaleString()}`;

document.getElementById("historyShift2UnpaidAmount").textContent =
    `Rs. ${shift2UnpaidAmount.toLocaleString()}`;
  

  

    let body = document.getElementById("historyTableBody");
  document.getElementById("historyTableTitle").innerText =
`History - ${t.name}`;

    // Decorative watermark only: current branch + selected table identity.
    const historyPopupBox = document.querySelector("#historyPopup .history-popup-box");
    if (historyPopupBox) {
        historyPopupBox.setAttribute(
            "data-history-art",
            `${BRANCH || "Rasson"}  •  ${t.name || "Table"}`.toUpperCase()
        );
    }

    const historyNavTables = sortGameBillLocations(
        tables.map(table => ({ table_id: table.name, table }))
    ).map(item => item.table);
    const historyNavIndex = historyNavTables.findIndex(
        table => String(table.id) === String(id)
    );
    const previousHistoryButton = document.getElementById("historyPrevTableBtn");
    const nextHistoryButton = document.getElementById("historyNextTableBtn");

    if (previousHistoryButton) {
        previousHistoryButton.disabled = historyNavIndex <= 0;
        previousHistoryButton.onclick = () => navigateHistoryTable(-1);
    }
    if (nextHistoryButton) {
        nextHistoryButton.disabled =
            historyNavIndex < 0 || historyNavIndex >= historyNavTables.length - 1;
        nextHistoryButton.onclick = () => navigateHistoryTable(1);
    }

    body.innerHTML = "";

    // 🔥 LATEST CHECKOUT FIRST
t.history.sort((a, b) => {
    return b.checkout - a.checkout;
});
    
    if (t.history.length === 0) {
        body.innerHTML = `
            <tr><td colspan="10" style="text-align:center;">No history found.</td></tr>
        `;
    } else {
        t.history.forEach((h, index) => {
            body.innerHTML += `
                <tr>
                    <td>${index + 1}</td>
<td>
    ${formatTime(h.checkin)}

    ${h.fromBooking
        ? `
        <div style="
            margin-top:4px;
            display:inline-block;
            background:#d4af37;
            color:#000;
            padding:2px 7px;
            border-radius:5px;
            font-size:10px;
            font-weight:bold;
        ">
            BOOKING
        </div>
        `
        : ""
    }
</td>

<td>${formatTime(h.checkout)}</td>
<td>${formatSeconds(h.playSeconds)}</td>
<td>${h.rate}</td>
                    
                    <td>${h.originalAmount || h.amount || 0}</td>
                    
                    <td>${h.discount || 0}</td>
                    
                    <td>${h.canteenAmount || 0}</td>
                    
<td>
    ${
        h.fromBooking && Number(h.bookingAdvance || 0) > 0
            ? `
                <div>${h.totalBillAmount || h.total || 0}</div>
                <small style="color:#00ff9d;">
                    Advance: Rs ${h.bookingAdvance || 0}
                </small>
                <br>
                <small style="color:#ffd700;">
                    Remaining: Rs ${h.remainingPayment || 0}
                </small>
              `
            : `${h.total || 0}`
    }
</td>

<td>
    ${
        h.paid
            ? `<button class="paid-btn" disabled>PAID</button>`
            : `<button class="unpaid-btn" onclick="openBillFromHistory('${id}', ${index})">UNPAID</button>`
    }
    
</td>

<td>
${
    !h.paid
        ? `
<input
    type="checkbox"
    class="historyPayCheck"
    value="${index}"
>
`
        : `<span style="opacity:0.4;">✓</span>`
}
</td>

<td>
${ROLE === "admin"
? `
<input 
type="checkbox"
class="historyDeleteCheck"
value="${index}"
>
`
: "-"
}
</td>

                </tr>
            `;
        });
    }

    // Select All only toggles the existing unpaid-game checkboxes.
    // It does not perform or change any payment/accounting operation.
    const selectAllHistoryPay = document.getElementById("selectAllHistoryPay");
    const getUnpaidHistoryChecks = () =>
        [...document.querySelectorAll("#historyTableBody .historyPayCheck")];

    if (selectAllHistoryPay) {
        const syncSelectAllHistoryPay = () => {
            const checks = getUnpaidHistoryChecks();
            const checkedCount = checks.filter(check => check.checked).length;

            selectAllHistoryPay.checked =
                checks.length > 0 && checkedCount === checks.length;
            selectAllHistoryPay.indeterminate =
                checkedCount > 0 && checkedCount < checks.length;
        };

        selectAllHistoryPay.checked = false;
        selectAllHistoryPay.indeterminate = false;
        selectAllHistoryPay.onchange = () => {
            getUnpaidHistoryChecks().forEach(check => {
                check.checked = selectAllHistoryPay.checked;
            });
            syncSelectAllHistoryPay();
        };

        getUnpaidHistoryChecks().forEach(check => {
            check.addEventListener("change", syncSelectAllHistoryPay);
        });
    }

    document.getElementById("historyPopup").classList.remove("hidden");

    document.getElementById("closeHistoryBtn").onclick =
        () => document.getElementById("historyPopup").classList.add("hidden");

  const deleteBtn = document.getElementById("deleteSelectedHistoryBtn");

  const payBtn =
    document.getElementById("paySelectedHistoryBtn");

if (ROLE === "admin" || ROLE === "staff") {

    payBtn.classList.remove("hidden");

    payBtn.onclick = async () => {

        const checks = document.querySelectorAll(
            ".historyPayCheck:checked"
        );

        if (checks.length === 0) {
            alert("Select unpaid history first ❌");
            return;
        }

        const indexes = [...checks].map(
            checkbox => Number(checkbox.value)
        );

        await markSelectedHistoryPaid(id, indexes);

    };

} else {

    payBtn.classList.add("hidden");

}

// 🔥 only admin
if (ROLE === "admin") {

    deleteBtn.classList.remove("hidden");

    deleteBtn.onclick = async () => {

        const checks = document.querySelectorAll(
            ".historyDeleteCheck:checked"
        );

        if (checks.length === 0) {
            alert("Select history first ❌");
            return;
        }

        const ok = confirm(
            `Delete ${checks.length} sessions ?`
        );

        if (!ok) return;

        // reverse delete important
        const indexes = [...checks]
            .map(c => Number(c.value))
            .sort((a,b) => b - a);

// 🔥 FAST MULTIPLE DELETE
for (const i of indexes) {
    await softDeleteSession(id, i);
}

// 🔥 ONLY ONE REFRESH
await rebuildHistoryFromSessions();

renderTables();

openHistory(id);

// 🔥 ONLY ONE SUCCESS ALERT
alert(`${indexes.length} sessions deleted successfully ✅`);
    };

} else {

    deleteBtn.classList.add("hidden");
}
  
}

function openBillFromHistory(tableId, historyIndex) {

    let t = tables.find(x => String(x.id) === String(tableId));
    let h = t.history[historyIndex];

    if (!t || !h) {
    alert("Bill data not found ❌");
    return;
}
    

    let academy = localStorage.getItem("academyName") || "Rasson Snooker Academy";
    let branch = BRANCH || "Rasson1";

    let checkin = h.checkin ? formatTime(h.checkin) : "--";
    let checkout = h.checkout ? formatTime(h.checkout) : "--";
    let playtime = formatSeconds(h.playSeconds || 0);

    let bill = document.getElementById("billDetails");

    

    const canteenItems = Object.values(h.canteenItems || {});
document.getElementById("paidBtn").onclick = async () => {

    let t = tables.find(x => String(x.id) === String(tableId));
    let h = t.history[historyIndex];

    // ✅ MARK PAID
    h.paid = true;
    h.paidTime = Date.now();

    // 🔥 FIREBASE UPDATE (MAIN FIX)
    const q = query(
        collection(window.db, "sessions"),
        where("table_id", "==", t.name),
        where("branch", "==", BRANCH),
      where("is_deleted", "==", false)
    );

    const snap = await getDocs(q);

    let targetSession = null;

    snap.forEach(d => {
        const data = d.data();

const startDiff = Math.abs(
    new Date(data.start_time).getTime() - h.checkin
);

const endDiff = Math.abs(
    new Date(data.end_time).getTime() - h.checkout
);

if (startDiff < 5000 && endDiff < 5000) {
    targetSession = d;
}
    });

if (targetSession) {

    const sessionData = targetSession.data();

    const fullGameAmount = Number(
        sessionData.final_game_amount ??
        sessionData.final_amount ??
        0
    );

    const bookingAdvance = Number(
        sessionData.booking_advance || 0
    );

    const isBookingSession =
        sessionData.from_booking === true ||
        !!sessionData.booking_id;

    // Advance sirf GAME collection se minus hoga.
    // Canteen collection ko touch nahi karna.
    const collectedGameAmount = isBookingSession
        ? Math.max(0, fullGameAmount - bookingAdvance)
        : fullGameAmount;

    const paidAt = new Date().toISOString();

    console.log("🔥 HISTORY PAYMENT:", {
        fullGameAmount,
        bookingAdvance,
        isBookingSession,
        collectedGameAmount
    });

    await updateDoc(
        doc(window.db, "sessions", targetSession.id),
        {
            paid: true,
            paid_time: paidAt,

            // 🔥 amount actually collected NOW
            game_collection_amount: collectedGameAmount
        }
    );

    // local history sync
    h.paid = true;
    h.paidTime = new Date(paidAt).getTime();
}

    // ✅ CLOSE BILL
    document.getElementById("billPopup").classList.add("hidden");

    // ✅ UI UPDATE
    openHistory(tableId);

    // ✅ PRINT
    printThermalBill(tableId, h);
};

  // Apply Discount
document.getElementById("applyDiscountBtn").onclick = async () => {

    const input = document.getElementById("discountInput");

    let discount = Number(input.value || 0);

    const original =
        h.originalAmount ||
        h.amount ||
        0;

    if (discount < 0) discount = 0;

    if (discount > original) {
        alert("Discount too high ❌");
        return;
    }

h.discount = discount;

h.originalAmount = original;

h.amount = original - discount;

h.total =
    (original - discount) +
    canteenTotal;

h.totalBillAmount = h.total;

  // 🔥 SAVE DISCOUNT TO FIREBASE

const q = query(
    collection(window.db, "sessions"),
    where("table_id", "==", t.name),
    where("branch", "==", BRANCH),
    where("is_deleted", "==", false)
);

const snap = await getDocs(q);

let targetSession = null;

snap.forEach(d => {

    const data = d.data();

    const startDiff = Math.abs(
        new Date(data.start_time).getTime() - h.checkin
    );

    const endDiff = Math.abs(
        new Date(data.end_time).getTime() - h.checkout
    );

    if (startDiff < 5000 && endDiff < 5000) {
        targetSession = d;
    }

});

if (targetSession) {

    await updateDoc(
        doc(window.db, "sessions", targetSession.id),
        {
            discount: discount,
            final_game_amount: h.amount,
            final_amount: h.total,
            total_bill_amount: h.totalBillAmount
        }
    );

}

    openBillFromHistory(tableId, historyIndex);

    input.value = 0;

    alert("Discount Applied ✅");
};

// Cancel
document.getElementById("cancelBillBtn").onclick = () => {
    document.getElementById("billPopup").classList.add("hidden");
};

// 🔥 CANTEEN LIST
let canteenHTML = "";
let canteenTotal = 0;

canteenItems.forEach(item => {
    const total = item.qty * item.price;
    canteenTotal += total;

    canteenHTML += `
    <div style="display:flex; justify-content:space-between;">
        <span>${item.name} x${item.qty}</span>
        <span>${total}</span>
    </div>
    `;
});

if (!canteenHTML) canteenHTML = "<p>No items</p>";

const originalAmount =
h.originalAmount || h.amount || 0;

const discount =
h.discount || 0;

const gameAmount =
originalAmount - discount;

const finalTotal =
gameAmount + canteenTotal;


  // ==============================================
// BOOKING ADVANCE — HISTORY BILL DISPLAY
// ==============================================

const isBookingSession =
    h.fromBooking === true;

const bookingAdvance =
    isBookingSession
        ? Number(h.bookingAdvance || 0)
        : 0;

const totalBillAmount = finalTotal;

const remainingPayment =
    isBookingSession
        ? Math.max(0, totalBillAmount - bookingAdvance)
        : totalBillAmount;
  

bill.innerHTML = `
<div style="width:300px; margin:auto; font-family:monospace; color:#000; background:#fff; padding:15px; border-radius:10px;">

    <!-- 🔥 LOGO -->
    <center>
        <img src="../assets/bill-logo.png" style="width:120px;">
        <h3 style="margin:5px 0;">${academy}</h3>
        <small>${branch}</small>
    </center>

    <hr>

    <!-- TABLE INFO -->
    <p><b>Table:</b> ${t.name}</p>
    <p><b>Check-in:</b> ${checkin}</p>
    <p><b>Checkout:</b> ${checkout}</p>
    <p><b>Play Time:</b> ${playtime}</p>
    <p><b>Play Type:</b> ${h.playType || "frame"}</p>
    <p><b>Rate:</b> Rs ${h.rate || 0}</p>

    <hr>

    <!-- 🔥 CANTEEN -->
    <p><b>Canteen</b></p>
    ${canteenHTML}

    <div style="display:flex; justify-content:space-between;">
        <b>Canteen Total</b>
        <b>Rs ${canteenTotal}</b>
    </div>

    <hr>

    <!-- 🔥 GAME -->
<div style="display:flex; justify-content:space-between;">
    <span>Original</span>
    <span>Rs ${originalAmount}</span>
</div>

<div style="display:flex; justify-content:space-between;">
    <span>Discount</span>
    <span>Rs ${discount}</span>
</div>

<div style="display:flex; justify-content:space-between;">
    <span>Final Game</span>
    <span>Rs ${gameAmount}</span>
</div>

    <hr>

<!-- 🔥 FINAL TOTAL -->
<div style="display:flex; justify-content:space-between; font-size:18px;">
    <b>Total Bill</b>
    <b>Rs ${totalBillAmount}</b>
</div>

${isBookingSession ? `
    <hr>

    <div style="display:flex; justify-content:space-between;">
        <span>Booking Advance</span>
        <span>Rs ${bookingAdvance}</span>
    </div>

    <div style="display:flex; justify-content:space-between; font-size:18px; margin-top:8px;">
        <b>Remaining</b>
        <b>Rs ${remainingPayment}</b>
    </div>
` : ""}

<hr>

    <!-- 🔥 QR -->
    <center>
        <img src="../assets/QR-bill.png" style="width:100px;">
        <br>
        <small>Scan & Pay</small>
    </center>

    <hr>

    <center>
        <small>Thanks for visiting ❤️</small>
    </center>

</div>
`;

    document.getElementById("billPopup").classList.remove("hidden");
}
/******************************************************
 * SHIFT TABLE POPUP (OPEN)
 ******************************************************/
function openTableShift(id) {
    let t = tables.find(x => String(x.id) === String(id));

    if (!t.isRunning) {
        alert("Only running tables can be shifted.");
        return;
    }

    window._shiftSourceTable = id;

    let sel = document.getElementById("shiftTableSelect");
    sel.innerHTML = "";

    // ✅ SORT SAME LIKE UI (Tables first, then Rooms)
const sortedTables = [...tables].sort((a, b) => {

    const getType = (name = "") => {
    name = String(name).toLowerCase();

    if (name.startsWith("table")) return 1;
    if (name.startsWith("room")) return 2;

    return 3;
};

    const typeA = getType(a.name);
    const typeB = getType(b.name);

    if (typeA !== typeB) return typeA - typeB;

    const numA = parseInt(((a.name || "").match(/\d+/) || [0])[0]);
    const numB = parseInt(((b.name || "").match(/\d+/) || [0])[0]);

    return numA - numB;
});


// ✅ LOOP ON SORTED DATA
sortedTables.forEach(tb => {
    if (!tb.isRunning && tb.id !== id) {
        sel.innerHTML += `<option value="${tb.id}">${tb.name}</option>`;
    }
});

    if (sel.innerHTML === "") {
        alert("No free tables available to shift.");
        return;
    }

    document.getElementById("shiftTablePopup").classList.remove("hidden");

    document.getElementById("cancelShiftTableBtn").onclick =
        () => document.getElementById("shiftTablePopup").classList.add("hidden");

    document.getElementById("confirmShiftTableBtn").onclick =
        shiftPlayerToNewTable;
}

/******************************************************
 * SHIFT PLAYER TO NEW TABLE (MAIN LOGIC)
 ******************************************************/
async function shiftPlayerToNewTable() {

    let oldId = window._shiftSourceTable;
    let newId = document.getElementById("shiftTableSelect").value;

    let oldT = tables.find(x => String(x.id) === String(oldId));
    let newT = tables.find(x => String(x.id) === String(newId));

    if (!oldT || !newT) return;

    // 🔥 MOVE SESSION (LOCAL)
    newT.isRunning = true;
    newT.checkinTime = oldT.checkinTime;
    newT.playSeconds = oldT.playSeconds;
    newT.liveAmount = oldT.liveAmount;
    newT.canteenTotal = oldT.canteenTotal;
    newT.canteenItems = { ...oldT.canteenItems };

    runTimer(newT.id);

    // 🔥 RESET OLD TABLE
    oldT.isRunning = false;
    oldT.checkinTime = null;
    oldT.checkoutTime = null;
    oldT.playSeconds = 0;
    oldT.liveAmount = 0;
    oldT.canteenTotal = 0;
    oldT.canteenItems = {};

     
    renderTables();

    document.getElementById("shiftTablePopup").classList.add("hidden");

    // 🔥 FIREBASE SYNC (IMPORTANT FIX)
    try {
        const q = query(
            collection(window.db, "sessions"),
            where("table_id", "==", oldT.name),
            where("branch", "==", BRANCH),
            where("end_time", "==", null)
        );

        const snap = await getDocs(q);

        snap.forEach(async (d) => {
            await updateDoc(doc(window.db, "sessions", d.id), {
                table_id: newT.name
            });
        });

    } catch (err) {
        console.error("Shift Firebase error:", err);
    }

    alert(`Shifted successfully to ${newT.name}`);
}
/******************************************************
 * SHIFT BUTTON BINDING
 ******************************************************/
function bindShiftButtons() {

    // 🔥 SHIFT START TRACKER
    document.getElementById("shiftCloseBtn").onclick = openShiftSummary;

    document.getElementById("confirmShiftCloseBtn").onclick = () => {

        let btn = document.getElementById("shiftCloseBtn");

        if (btn.innerText.includes("Day")) {
            closeDay();
        }
        else if (btn.innerText.includes("1")) {
            closeShift1();
        }
        else {
            closeShift2();
        }
    };

    document.getElementById("cancelShiftSummaryBtn").onclick =
        () => hidePopup("shiftSummaryPopup");
    hidePopup("shiftSummaryPopup");

}

/******************************************************
 * POPUP SHOW/HIDE
 ******************************************************/
function showPopup(id) {
    document.getElementById(id).classList.remove("hidden");
}
function hidePopup(id) {
    document.getElementById(id).classList.add("hidden");
}

/******************************************************
 * OPEN SHIFT SUMMARY POPUP (Shift1 + Shift2 + Combined)
 ******************************************************/
async function openShiftSummary() {

    let btn = document.getElementById("shiftCloseBtn");
    let summaryHost = document.getElementById("shiftSummaryRows");
    let title = document.getElementById("shiftSummaryTitle");

    // Visual-only branch watermark for the Shift Snapshot popup.
    const shiftWatermarkBox = document.querySelector("#shiftSummaryPopup .popup-box");
    if (shiftWatermarkBox) {
        shiftWatermarkBox.dataset.shiftArt = "";
    }

    // ==========================================
    // TITLE / BUTTON
    // ==========================================
    if (btn.innerText.includes("Day")) {

        title.innerText = "Day Summary";

        document.getElementById(
            "confirmShiftCloseBtn"
        ).innerText = "Close Day";

    } else {

        title.innerText = "Shift Summary";

        document.getElementById(
            "confirmShiftCloseBtn"
        ).innerText = "Close Shift";
    }


    // ==========================================
    // ALWAYS REBUILD LATEST SESSION HISTORY
    // ==========================================
    // 🔥 FRESH SHIFT READ: never trust a pending realtime snapshot
    await loadShiftsFromFirebase();
    await rebuildHistoryFromSessions();


    let s1 = shift1 ? { ...shift1 } : null;
    let s2 = shift2 ? { ...shift2 } : null;

    const now = Date.now();
    // ==========================================
    // SHIFT 1 NOT CLOSED YET
    // SHOW LIVE SHIFT 1
    // ==========================================
    if (!shift1) {

        let startMs = now;

        const allHistory =
            tables.flatMap(t => t.history || []);

      console.log("========== SHIFT DEBUG ==========");

console.log("CURRENT DAY ID:", window.currentDayId);

console.table(
    allHistory.map(h => ({
        checkin: h.checkin
            ? new Date(h.checkin).toLocaleString()
            : null,

        checkout: h.checkout
            ? new Date(h.checkout).toLocaleString()
            : null,

        originalAmount: h.originalAmount,
        discount: h.discount,
        amount: h.amount,

        paid: h.paid,

        paidTime: h.paidTime
            ? new Date(h.paidTime).toLocaleString()
            : null,

        playType: h.playType,
        rate: h.rate
    }))
);

console.log("TOTAL HISTORY:", allHistory.length);

console.log(
    "GAME TOTAL:",
    allHistory.reduce(
        (sum, h) => sum + Number(h.amount || 0),
        0
    )
);

console.log("=================================");

        if (allHistory.length > 0) {

            const firstSession =
                [...allHistory]
                .filter(h => h.checkin)
                .sort((a, b) => a.checkin - b.checkin)[0];

            if (firstSession?.checkin) {
                startMs = firstSession.checkin;
            }
        }


        // ======================================
        // RUNNING SESSION MAY BE FIRST SESSION
        // ======================================
        tables.forEach(t => {

            if (
                t.isRunning &&
                t.checkinTime &&
                t.checkinTime < startMs
            ) {
                startMs = t.checkinTime;
            }

        });


        // Safety
        if (!startMs || startMs > now) {
            startMs = now - 1000;
        }


const liveData =
    calculateShiftSnapshot(
        startMs,
        now,
        1,
        window.currentDayId
    );


        // ======================================
        // BOOKING ADVANCE
        // ======================================
const bookingAdvance =
    await getBookingAdvanceCollection(
        startMs,
        now,
        1
    );


liveData.advanceCollection = bookingAdvance;

// 🔥 FINAL CLOSING CASH
// Normal + Manual collections + Advance - Expenses - EasyPaisa

liveData.closingCash =
    (
        Number(liveData.gameCollection || 0) +
        Number(liveData.canteenCollection || 0) +
        Number(liveData.manualGameCollection || 0) +
        Number(liveData.manualCanteenCollection || 0) +
        Number(liveData.advanceCollection || 0)
    )
    -
    Number(liveData.expenses || 0)
    -
    Number(liveData.easypaisa || 0);

        s1 = {

            shift: 1,

            openTime:
                new Date(startMs)
                .toLocaleString(
                    "en-PK",
                    {
                        timeZone:
                            "Asia/Karachi"
                    }
                ),

            closeTime: "Running",

            startMs,
            endMs: now,

            ...liveData
        };
    }


    // ==========================================
    // SHIFT 1 CLOSED
    // SHIFT 2 CURRENTLY RUNNING
    // ==========================================
    else if (shift1 && !shift2) {

        let startMs =
            Number(shift1.endMs || 0);

        if (!startMs) {
            startMs = now - 1000;
        }


const liveData =
    calculateShiftSnapshot(
        startMs,
        now,
        2,
        window.currentDayId
    );


        // ======================================
        // BOOKING ADVANCE SHIFT 2
        // ======================================
const bookingAdvance =
    await getBookingAdvanceCollection(
        startMs,
        now,
        2
    );

liveData.advanceCollection = bookingAdvance;

// 🔥 FINAL CLOSING CASH
// Normal + Manual collections + Advance - Expenses - EasyPaisa

liveData.closingCash =
    (
        Number(liveData.gameCollection || 0) +
        Number(liveData.canteenCollection || 0) +
        Number(liveData.manualGameCollection || 0) +
        Number(liveData.manualCanteenCollection || 0) +
        Number(liveData.advanceCollection || 0)
    )
    -
    Number(liveData.expenses || 0)
    -
    Number(liveData.easypaisa || 0);


        s2 = {

            shift: 2,

            openTime:
                new Date(startMs)
                .toLocaleString(
                    "en-PK",
                    {
                        timeZone:
                            "Asia/Karachi"
                    }
                ),

            closeTime: "Running",

            startMs,
            endMs: now,

            ...liveData
        };
    }


    // One watermark belongs only to the summary-data panel.
    const shiftSnapshotPanel = document.querySelector("#shiftSummaryPopup #shiftSnapshotSection");
    if (shiftSnapshotPanel) {
        shiftSnapshotPanel.dataset.shiftSummaryArt =
            String(BRANCH || "RASSON").toUpperCase() + "\nSHIFT SUMMARY";
    }

    // ==========================================
    // COMBINED
    // ==========================================
    let combined = null;

    if (s1 && s2) {

        combined = {

            gameTotal:
                Number(s1.gameTotal || 0)
                +
                Number(s2.gameTotal || 0),

            canteenTotal:
                Number(s1.canteenTotal || 0)
                +
                Number(s2.canteenTotal || 0),

            gameCollection:
                Number(s1.gameCollection || 0)
                +
                Number(s2.gameCollection || 0),

            canteenCollection:
                Number(s1.canteenCollection || 0)
                +
                Number(s2.canteenCollection || 0),

            gameBalance:
                Number(s1.gameBalance || 0)
                +
                Number(s2.gameBalance || 0),

            canteenBalance:
                Number(s1.canteenBalance || 0)
                +
                Number(s2.canteenBalance || 0),

            discount:
                Number(s1.discount || 0)
                +
                Number(s2.discount || 0),

            expenses:
                Number(s1.expenses || 0)
                +
                Number(s2.expenses || 0),

            easypaisa:
                Number(s1.easypaisa || 0)
                +
                Number(s2.easypaisa || 0)
        };


combined.closingCash =
    (
        combined.gameCollection +
        combined.canteenCollection +
        combined.advanceCollection
    )
    - combined.expenses
    - (combined.easypaisa || 0);
    }


// ==========================================
// POPUP HTML
// ==========================================
// Render each shift as its own compact summary panel.
// Values below are the same values already shown in the original snapshot table.
const formatSummaryValue = value => {
    if (typeof value === "number") return value.toLocaleString("en-PK");
    return value === undefined || value === null || value === "" ? "-" : String(value);
};

const buildSummaryPanel = (label, data, values) => {
    const rows = [
        ["Game Total", values.gameTotal],
        ["Canteen Total", values.canteenTotal],
        ["Game Collection", values.gameCollection],
        ["Manual Game", values.manualGameTotal],
        ["Manual Canteen", values.manualCanteenTotal],
        ["Manual Easypaisa", values.manualEasyPaisa],
        ["Advance Collection", values.advanceCollection],
        ["Canteen Collection", values.canteenCollection],
        ["Game Balance", values.gameBalance],
        ["Canteen Balance", values.canteenBalance],
        ["Discount", values.discount],
        ["Expenses", values.expenses],
        ["EasyPaisa", values.easypaisa],
        ["Closing Cash", values.closingCash],
        ["Open Time", values.openTime],
        ["Close Time", values.closeTime]
    ];

    return `
        <section class="day-history-pair shift-summary-pair">
            <h3 class="day-history-main-heading">${label}</h3>
            <div class="day-history-summary-column">
                <div class="summary-box" data-shift-summary-art="${String(BRANCH || "RASSON").toUpperCase()}\n${label.toUpperCase()}">
                    <h4 class="summary-heading">${label} Summary</h4>
                    ${rows.map(([name, value]) => `
                        <div class="summary-row ${name === "Closing Cash" ? "total" : ""}">
                            <span>${name}</span>
                            <span>${formatSummaryValue(value)}</span>
                        </div>
                    `).join("")}
                </div>
            </div>
            <div class="day-history-bill-column" id="${label.toLowerCase().replace(/\s+/g, "-")}-bill-host"></div>
        </section>
    `;
};

const shift1Values = {
    gameTotal: Number(s1?.gameTotal || 0),
    canteenTotal: Number(s1?.canteenTotal || 0),
    gameCollection: Number(s1?.gameCollection || 0),
    manualGameTotal: Number(s1?.manualGameTotal || 0),
    manualCanteenTotal: Number(s1?.manualCanteenTotal || 0),
    manualEasyPaisa: Number(s1?.manualEasyPaisa || 0),
    advanceCollection: Number(s1?.advanceCollection || 0),
    canteenCollection: Number(s1?.canteenCollection || 0),
    gameBalance: Number(s1?.gameBalance || 0),
    canteenBalance: Number(s1?.canteenBalance || 0),
    discount: Number(s1?.discount || 0),
    expenses: Number(s1?.expenses || 0),
    easypaisa: Number(s1?.easypaisa || 0),
    closingCash: Number(s1?.closingCash || 0),
    openTime: s1?.openTime || "-",
    closeTime: s1?.closeTime || "-"
};

const shift2Values = {
    gameTotal: Number(s2?.gameTotal || 0),
    canteenTotal: Number(s2?.canteenTotal || 0),
    gameCollection: Number(s2?.gameCollection || 0),
    manualGameTotal: Number(s2?.manualGameTotal || 0),
    manualCanteenTotal: Number(s2?.manualCanteenTotal || 0),
    manualEasyPaisa: Number(s2?.manualEasyPaisa || 0),
    advanceCollection: Number(s2?.advanceCollection || 0),
    canteenCollection: Number(s2?.canteenCollection || 0),
    gameBalance: Number(s2?.gameBalance || 0),
    canteenBalance: Number(s2?.canteenBalance || 0),
    discount: Number(s2?.discount || 0),
    expenses: Number(s2?.expenses || 0),
    easypaisa: Number(s2?.easypaisa || 0),
    closingCash: Number(s2?.closingCash || 0),
    openTime: s2?.openTime || "-",
    closeTime: s2?.closeTime || "-"
};

const combinedValues = combined ? {
    gameTotal: shift1Values.gameTotal + shift2Values.gameTotal,
    canteenTotal: shift1Values.canteenTotal + shift2Values.canteenTotal,
    gameCollection: shift1Values.gameCollection + shift2Values.gameCollection,
    manualGameTotal: shift1Values.manualGameTotal + shift2Values.manualGameTotal,
    manualCanteenTotal: shift1Values.manualCanteenTotal + shift2Values.manualCanteenTotal,
    manualEasyPaisa: shift1Values.manualEasyPaisa + shift2Values.manualEasyPaisa,
    advanceCollection: shift1Values.advanceCollection + shift2Values.advanceCollection,
    canteenCollection: shift1Values.canteenCollection + shift2Values.canteenCollection,
    gameBalance: shift1Values.gameBalance + shift2Values.gameBalance,
    canteenBalance: shift1Values.canteenBalance + shift2Values.canteenBalance,
    discount: shift1Values.discount + shift2Values.discount,
    expenses: shift1Values.expenses + shift2Values.expenses,
    easypaisa: shift1Values.easypaisa + shift2Values.easypaisa,
    closingCash: shift1Values.closingCash + shift2Values.closingCash,
    openTime: "-",
    closeTime: "-"
} : null;

if (summaryHost) {
    summaryHost.innerHTML =
        buildSummaryPanel("Shift 1", s1, shift1Values) +
        buildSummaryPanel("Shift 2", s2, shift2Values) +
        (combinedValues ? buildSummaryPanel("Combined", combined, combinedValues) : "");
}

const breakdownHost = document.getElementById("shiftTableBreakdown");
if (breakdownHost) {
    const shift1Totals = s1
        ? calculateShiftTableGameTotals(s1.startMs, s1.endMs, 1, window.currentDayId)
        : [];
    const shift2Totals = s2
        ? calculateShiftTableGameTotals(s2.startMs, s2.endMs, 2, window.currentDayId)
        : [];

    const combinedTotals = combinedValues
        ? sortGameBillLocations(tables.map(table => {
            const shift1Item = shift1Totals.find(item => String(item.table_id) === String(table.name));
            const shift2Item = shift2Totals.find(item => String(item.table_id) === String(table.name));
            return {
                table_id: table.name,
                total: Number(shift1Item?.total || 0) + Number(shift2Item?.total || 0)
            };
        }))
        : [];

    const details = [];
    if (s1) {
        details.push({
            host: "shift-1-bill-host",
            html: buildShiftTableBreakdownHtml("Shift 1", shift1Totals, s1.expenses, s1.startMs, s1.endMs, s1.closeTime)
        });
    }
    if (s2) {
        details.push({
            host: "shift-2-bill-host",
            html: buildShiftTableBreakdownHtml("Shift 2", shift2Totals, s2.expenses, s2.startMs, s2.endMs, s2.closeTime)
        });
    }
    if (combinedValues) {
        const combinedNames = sortGameBillLocations(tables.map(table => ({
            table_id: table.name,
            total: Number(
                shift1Totals.find(item => String(item.table_id) === String(table.name))?.total || 0
            ) + Number(
                shift2Totals.find(item => String(item.table_id) === String(table.name))?.total || 0
            )
        })));

        const combinedRows = combinedNames.map(item => {
            const shift1Amount = Number(
                shift1Totals.find(row => String(row.table_id) === String(item.table_id))?.total || 0
            );
            const shift2Amount = Number(
                shift2Totals.find(row => String(row.table_id) === String(item.table_id))?.total || 0
            );
            return '<tr><td style="text-align:center !important">' + item.table_id +
                '</td><td style="text-align:center !important">' + shift1Amount.toLocaleString('en-PK') +
                '</td><td style="text-align:center !important">' + shift2Amount.toLocaleString('en-PK') +
                '</td></tr>';
        }).join('');

        const shift1GameBillTotal = shift1Totals.reduce((sum, item) => sum + Number(item.total || 0), 0);
        const shift2GameBillTotal = shift2Totals.reduce((sum, item) => sum + Number(item.total || 0), 0);
        const shift1ExpenseTotal = Number(s1.expenses || 0);
        const shift2ExpenseTotal = Number(s2.expenses || 0);
        const shift1NetCash = shift1GameBillTotal - shift1ExpenseTotal;
        const shift2NetCash = shift2GameBillTotal - shift2ExpenseTotal;

        details.push({
            host: "combined-bill-host",
            html:
                '<section class="day-history-game-breakdown shared-game-bill shift-combined-game-bill" data-shift-watermark="SHIFT 1 &amp; SHIFT 2&#10;TABLE-WISE GAME BILL" style="margin-top:18px;padding:14px;border:1px solid rgba(0,220,190,.35);border-radius:12px;background:rgba(0,0,0,.16)">' +
                '<h3 style="margin:0 0 10px;color:#20d9c0">Combined — Shift 1 &amp; Shift 2 Table-wise Game Bill</h3>' +
                '<div class="table-mobile-wrapper"><table class="history-table neon-table day-history-bill-table shift-combined-game-bill-table">' +
                '<colgroup><col style="width:34%"><col style="width:33%"><col style="width:33%"></colgroup>' +
                '<thead><tr><th style="text-align:center !important">🔴 Table</th><th style="text-align:center !important">🕐 Shift 1 Bill</th><th style="text-align:center !important">🕑 Shift 2 Bill</th></tr></thead>' +
                '<tbody>' + combinedRows + '</tbody><tfoot>' +
                '<tr class="game-bill-total-row"><th style="text-align:center !important">🏆 Total Game Bill</th><th style="text-align:center !important">' + shift1GameBillTotal.toLocaleString('en-PK') + '</th><th style="text-align:center !important">' + shift2GameBillTotal.toLocaleString('en-PK') + '</th></tr>' +
                '<tr class="game-bill-expense-row"><td style="text-align:center !important">💸 Total Expenses</td><td style="text-align:center !important">− ' + shift1ExpenseTotal.toLocaleString('en-PK') + '</td><td style="text-align:center !important">− ' + shift2ExpenseTotal.toLocaleString('en-PK') + '</td></tr>' +
                '<tr class="game-bill-net-row"><th style="text-align:center !important">💵 Net Cash</th><th style="text-align:center !important">' + shift1NetCash.toLocaleString('en-PK') + '</th><th style="text-align:center !important">' + shift2NetCash.toLocaleString('en-PK') + '</th></tr>' +
                '</tfoot></table></div></section>'
        });
    }

    breakdownHost.innerHTML = "";
    details.forEach(item => {
        const host = document.getElementById(item.host);
        if (host) host.innerHTML = item.html;
    });
}

// Always open the Shift Summary at the top; the complete old summary stays above the breakdown.
showPopup("shiftSummaryPopup");

// Keep the Shift 1, Shift 2 and Combined paired panels visible from the top.
const shiftPopupBox = document.querySelector("#shiftSummaryPopup .popup-box");
if (shiftPopupBox) {
    shiftPopupBox.scrollTop = 0;
}
}

/******************************************************
 * SHIFT 1 CLOSE (running tables allowed)
 ******************************************************/
async function closeShift1() {
  const q = query(
    collection(window.db, "shifts"),
    where("branch", "==", BRANCH),
    where("shift_number", "==", 1),
    where("day_id", "==", window.currentDayId) // 🔥 MAIN FIX
);

const snap = await getDocs(q);

if (!snap.empty) {
    alert("Shift 1 already closed ❌");
    return;
}


let now = Date.now();

// 🔥 FORCE SAFE TIME
let startMs = now - 1000;
let endMs = now;

// ❗ HARD PROTECTION
if (!endMs || endMs < 100000) {
    endMs = Date.now();
}

// ❗ DOUBLE SAFETY
if (!startMs || startMs <= 0) {
    startMs = endMs - 1000;
}

// 🔥 STEP 1: FIRST REBUILD HISTORY
await rebuildHistoryFromSessions();

// 🔥 STEP 2: SHIFT 1 START TIME
// Shift 1 hamesha current business day ke start se chalega.
// First table session ko shift start nahi banayenge.

const nowDate = new Date(endMs);

// Rasson business day starts at 09:00 AM
const shift1Start = new Date(nowDate);

shift1Start.setHours(9, 0, 0, 0);

startMs = shift1Start.getTime();

// 🔥 SAFETY:
// Agar current time 09:00 AM se pehle ho,
// previous business day's 09:00 AM use hoga.
if (startMs > endMs) {
    startMs -= 24 * 60 * 60 * 1000;
}

console.log("🔥 SHIFT 1 FIXED START:", {
    startMs,
    startTime: new Date(startMs).toLocaleString("en-PK", {
        timeZone: "Asia/Karachi"
    }),
    endMs,
    endTime: new Date(endMs).toLocaleString("en-PK", {
        timeZone: "Asia/Karachi"
    })
});

// 🔥 STEP 3: CALCULATE
let shiftData =
    calculateShiftSnapshot(
        startMs,
        endMs,
        1
    );
  // 🔥 BOOKING ADVANCE FOR SHIFT 1
const bookingAdvanceCollection =
    await getBookingAdvanceCollection(
        startMs,
        endMs,
        1
    );

// 🔥 ADD ADVANCE TO GAME COLLECTION
shiftData.advanceCollection =
    bookingAdvanceCollection;

// 🔥 FINAL CLOSING CASH — SHIFT 1

shiftData.closingCash =
    (
        Number(shiftData.gameCollection || 0) +
        Number(shiftData.canteenCollection || 0) +
        Number(shiftData.manualGameCollection || 0) +
        Number(shiftData.manualCanteenCollection || 0) +
        Number(shiftData.advanceCollection || 0)
    )
    -
    Number(shiftData.expenses || 0)
    -
    Number(shiftData.easypaisa || 0);

    shift1 = {
        shift: 1,
        openTime: new Date(startMs).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' }),
        closeTime: new Date(endMs).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' }),
        startMs: startMs,
        endMs: endMs,
        ...shiftData
    };

    

    document.getElementById("shiftCloseBtn").innerText = "Shift 2 Close";
    hidePopup("shiftSummaryPopup");


  console.log("🔥 SHIFT1 SAVE CHECK:", {
    startMs,
    endMs
});

// ✅ BACKEND SAVE

// 🔥 FIREBASE SAVE SHIFT 1
// 🔥 FIREBASE SAVE SHIFT 1
const docRef = await addDoc(collection(window.db, "shifts"), {
    tables: calculateShiftTableGameTotals(shift1.startMs, shift1.endMs, 1, window.currentDayId),
    shift_number: 1,
    branch: BRANCH,

    day_id: window.currentDayId,

    open_time: shift1.openTime,
    close_time: shift1.closeTime,

    start_ms: shift1.startMs,
    end_ms: shift1.endMs,

    game_total: shiftData.gameTotal,
    canteen_total: shiftData.canteenTotal,

  // 🔥 MANUAL SALE BREAKDOWN
manual_game_total:
    shiftData.manualGameTotal || 0,

manual_game_collection:
    shiftData.manualGameCollection || 0,

manual_game_balance:
    shiftData.manualGameBalance || 0,

manual_canteen_total:
    shiftData.manualCanteenTotal || 0,

manual_canteen_collection:
    shiftData.manualCanteenCollection || 0,

manual_canteen_balance:
    shiftData.manualCanteenBalance || 0,

manual_easypaisa:
    shiftData.manualEasyPaisa || 0,

game_collection: shiftData.gameCollection,
canteen_collection: shiftData.canteenCollection,

advance_collection: shiftData.advanceCollection || 0,
    expenses: shiftData.expenses,
easypaisa: shiftData.easypaisa,

discount: shiftData.discount || 0,

closing_cash: shiftData.closingCash,

    created_at: new Date().toISOString()
});

// ✅ CHECK AFTER SAVE (YAHAN LAGAO)
if (!docRef?.id) {
    alert("Shift1 save failed ❌");
    return;
}

await migrateOnlineBookingsToShift1();

// 🔥 Refresh table history after the shift snapshot is saved.
await rebuildHistoryFromSessions();
renderTables();

alert("Shift 1 closed successfully ✅");
await loadShiftsFromFirebase();
}


/******************************************************
 * MIGRATE ONLINE BOOKINGS TO SHIFT 1
 ******************************************************/
async function migrateOnlineBookingsToShift1() {

    try {

        const q = query(
            collection(window.db, "sessions"),
            where("branch", "==", BRANCH),
            where("bookingType", "==", "online")
        );

        const snap = await getDocs(q);

        const batch = writeBatch(window.db);

        snap.forEach(docSnap => {

            const data = docSnap.data();

            // already migrated
            if (data.shift_number) return;

            // today's booking only
            if (
                data.day_id &&
                data.day_id !== window.currentDayId
            ) return;

          batch.update(docSnap.ref, {
              shift_number: 1,
              shift_assigned_at: new Date().toISOString()
          });
        });

        await batch.commit();

        console.log("✅ Online bookings moved to Shift 1");

    } catch (err) {

        console.error(err);

    }

}



/******************************************************
 * SHIFT 2 CLOSE (no running tables allowed)
 ******************************************************/
async function closeShift2() {

  const q = query(
    collection(window.db, "shifts"),
    where("branch", "==", BRANCH),
    where("shift_number", "==", 2),
    where("day_id", "==", window.currentDayId)
);

const snap = await getDocs(q);

if (!snap.empty) {
    alert("Shift 2 already closed ❌");
    return;
}

// ======================================================
// 🔥 SHIFT 2 CLOSE — UNPAID BILL CHECK
// Jab tak Shift 2 ke saare completed bills paid nahi hote,
// Shift 2 close nahi hogi.
// Running tables ko is check mein include nahi karna.
// ======================================================

const unpaidBillsQuery = query(
    collection(window.db, "sessions"),
    where("branch", "==", BRANCH),
    where("day_id", "==", window.currentDayId),
    where("shift_number", "==", 2)
);

const unpaidBillsSnap = await getDocs(unpaidBillsQuery);

const unpaidBills = [];

unpaidBillsSnap.forEach(docSnap => {

    const data = docSnap.data();

    // Deleted session ignore
    if (data.is_deleted === true) {
        return;
    }

    // 🔥 Running table/bill ko ignore karo
    // Running game Shift 2 close ko block nahi karega.
    if (!data.end_time) {
        return;
    }

    // 🔥 PAID bill ko ignore karo
    if (data.paid === true) {
        return;
    }

    // Yahan tak pohanch gaya = completed but unpaid bill
    unpaidBills.push({
        id: docSnap.id,
        table: data.table_id || "Unknown Table",
        player1: data.player1_name || "Player 1",
        player2: data.player2_name || "Player 2",
        total:
            Number(
                data.total_bill_amount ??
                (
                    Number(data.final_game_amount || data.final_amount || 0) +
                    Number(data.canteen_total || 0)
                )
            ),
        remaining:
            Number(
                data.remaining_payment ??
                data.total_bill_amount ??
                0
            )
    });

});


// ======================================================
// ❌ UNPAID BILL MIL GAYA → SHIFT 2 CLOSE BLOCK
// ======================================================

if (unpaidBills.length > 0) {

    console.log(
        "⛔ SHIFT 2 CLOSE BLOCKED — UNPAID BILLS:",
        unpaidBills
    );

    const billList = unpaidBills
        .map(bill =>
            `${bill.table} — ${bill.player1} VS ${bill.player2}`
        )
        .join("\n");

    alert(
        "Shift 2 Close nahi ho sakti ❌\n\n" +
        "Pehle ye unpaid bills paid karein:\n\n" +
        billList
    );

    return;
}


// ======================================================
// ✅ ALL SHIFT 2 BILLS PAID
// Ab Shift 2 Close continue hogi.
// ======================================================

console.log(
    "✅ SHIFT 2 CLOSE — ALL BILLS PAID"
);


  
    // cannot close if any table still running
// ======================================================
// 🔥 MARK ACTIVE SESSIONS FOR NEXT-DAY ACCOUNTING
// Running sessions left open at Shift 2 Close belong to the
// next business day when Day Close is completed.
// Keep original start_time and player/session details intact.
// ======================================================
try {
    const activeAtShift2Close = await getDocs(query(
        collection(window.db, "sessions"),
        where("branch", "==", BRANCH),
        where("end_time", "==", null)
    ));

    const markBatch = writeBatch(window.db);
    let markedCount = 0;

    activeAtShift2Close.forEach(sessionDoc => {
        const data = sessionDoc.data();
        if (data.is_deleted === true || !data.start_time) return;

        markBatch.update(sessionDoc.ref, {
            post_shift2_close: true
        });
        markedCount++;
    });

    if (markedCount > 0) await markBatch.commit();

    console.log("✅ RUNNING SESSIONS MARKED FOR NEXT DAY:", markedCount);
} catch (markError) {
    console.error("❌ COULD NOT MARK RUNNING SESSIONS:", markError);
    alert("Shift 2 Close roki gayi: running sessions ko next-day accounting ke liye mark nahi kar sake. Dobara try karein.");
    return;
}

// ======================================================
// 🔥 SHIFT 2 CLOSE — RUNNING TABLES ALLOWED
// ======================================================

const runningTables = tables.filter(t => t.isRunning);

if (runningTables.length > 0) {

    console.log(
        "🔥 SHIFT 2 CLOSE — RUNNING TABLES WILL CONTINUE:",
        runningTables.map(t => t.name)
    );

}

    let now = Date.now();

    // Shift1 snapshot required
    let s1 = shift1 || {};

    let startMs = shift1?.endMs;

// 🔥 HARD FIX (NO FAIL SYSTEM)
if (!startMs) {

    console.log("⚠️ shift1 missing → forcing reload");

    // ✅ STEP 1: reload shifts
    loadShiftsFromFirebase();

    startMs = shift1?.endMs;

    // ✅ STEP 2: STILL MISSING → WAIT + FETCH
    if (!startMs) {

        await new Promise(res => setTimeout(res, 800)); // 🔥 WAIT

        const q = query(
            collection(window.db, "shifts"),
            where("branch", "==", BRANCH),
            where("shift_number", "==", 1),
            where("day_id", "==", window.currentDayId)
        );

        const snap = await getDocs(q);

        snap.forEach(doc => {
            const d = doc.data();
            startMs = d.end_ms;
        });
    }

    if (!startMs) {
    console.log("🔥 FALLBACK ACTIVATED");

    // 🔥 NEVER FAIL SYSTEM
    startMs = Date.now() - (60 * 60 * 1000); // 1 hour back
}
}
    let endMs = now;

    
let shiftData =
    calculateShiftSnapshot(
        startMs,
        endMs,
        2
    );
// 🔥 BOOKING ADVANCE FOR SHIFT 2
const bookingAdvanceCollection =
    await getBookingAdvanceCollection(
        startMs,
        endMs,
        2
    );

// 🔥 ADVANCE SEPARATE COLLECTION
shiftData.advanceCollection =
    bookingAdvanceCollection;

// 🔥 FINAL CLOSING CASH — SHIFT 2

shiftData.closingCash =
    (
        Number(shiftData.gameCollection || 0) +
        Number(shiftData.canteenCollection || 0) +
        Number(shiftData.manualGameCollection || 0) +
        Number(shiftData.manualCanteenCollection || 0) +
        Number(shiftData.advanceCollection || 0)
    )
    -
    Number(shiftData.expenses || 0)
    -
    Number(shiftData.easypaisa || 0);
  

    shift2 = {
        shift: 2,
        openTime: new Date(startMs).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' }),
        closeTime: new Date(endMs).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' }),
        startMs: startMs,
        endMs: endMs,
        ...shiftData
    };

    

    document.getElementById("shiftCloseBtn").innerText = "Day Close";
    hidePopup("shiftSummaryPopup");

// ✅ BACKEND SAVE

// 🔥 FIREBASE SAVE SHIFT 2
await addDoc(collection(window.db, "shifts"), {
    tables: calculateShiftTableGameTotals(shift2.startMs, shift2.endMs, 2, window.currentDayId),
    shift_number: 2,
    branch: BRANCH,

    day_id: window.currentDayId,

    open_time: shift2.openTime,
    close_time: shift2.closeTime,
    start_ms: shift2.startMs,
    end_ms: shift2.endMs,

    game_total: shiftData.gameTotal,
canteen_total: shiftData.canteenTotal,

  // 🔥 MANUAL SALE BREAKDOWN
manual_game_total:
    shiftData.manualGameTotal || 0,

manual_game_collection:
    shiftData.manualGameCollection || 0,

manual_game_balance:
    shiftData.manualGameBalance || 0,

manual_canteen_total:
    shiftData.manualCanteenTotal || 0,

manual_canteen_collection:
    shiftData.manualCanteenCollection || 0,

manual_canteen_balance:
    shiftData.manualCanteenBalance || 0,

manual_easypaisa:
    shiftData.manualEasyPaisa || 0,

game_collection: shiftData.gameCollection,
canteen_collection: shiftData.canteenCollection,

advance_collection: shiftData.advanceCollection || 0,

expenses: shiftData.expenses,
easypaisa: shiftData.easypaisa,

discount: shiftData.discount || 0,

closing_cash: shiftData.closingCash,

    created_at: new Date().toISOString()
});

// 🔥 Refresh table history after the shift snapshot is saved.
await rebuildHistoryFromSessions();
renderTables();

alert("Shift 2 closed successfully ✅");
await loadShiftsFromFirebase();
}



// ======================================================
// MOVE CARRY-FORWARD SESSIONS TO THE NEW BUSINESS DAY
// Includes running sessions and sessions checked out after
// Shift 2 Close but before Day Close. One document is updated;
// no new session/bill is created.
// ======================================================
async function carryForwardSessionsToDay(oldDayId, newDayId) {
    const [activeSnap, postShift2Snap] = await Promise.all([
        getDocs(query(
            collection(window.db, "sessions"),
            where("branch", "==", BRANCH),
            where("end_time", "==", null)
        )),
        getDocs(query(
            collection(window.db, "sessions"),
            where("branch", "==", BRANCH),
            where("day_id", "==", Number(oldDayId))
        ))
    ]);

    const sessionsToMove = new Map();

    activeSnap.forEach(sessionDoc => {
        const data = sessionDoc.data();
        if (data.is_deleted !== true && data.start_time && data.end_time == null) {
            sessionsToMove.set(sessionDoc.id, sessionDoc);
        }
    });

    postShift2Snap.forEach(sessionDoc => {
        const data = sessionDoc.data();
        if (
            data.post_shift2_close === true &&
            data.is_deleted !== true &&
            data.start_time
        ) {
            sessionsToMove.set(sessionDoc.id, sessionDoc);
        }
    });

    const sessionDocs = Array.from(sessionsToMove.values());
    for (let i = 0; i < sessionDocs.length; i += 450) {
        const batch = writeBatch(window.db);
        sessionDocs.slice(i, i + 450).forEach(sessionDoc => {
            batch.update(sessionDoc.ref, {
                day_id: Number(newDayId),
                shift_number: 1,
                post_shift2_close: false,
                carry_forward_from_shift2: true
            });
        });
        await batch.commit();
    }

    console.log("✅ NEXT-DAY SESSIONS MOVED:", sessionDocs.length, {
        oldDayId,
        newDayId
    });
    return sessionDocs.length;
}

/******************************************************
 * DAY CLOSE — RESET EVERYTHING + NEW DAY START
 ******************************************************/
async function closeDay() {

    // =====================================================
    // 🔒 PREVENT DOUBLE DAY CLOSE
    // =====================================================

    if (window._dayCloseInProgress) {
        console.warn("⚠️ Day Close already running...");
        return;
    }

    window._dayCloseInProgress = true;

    // Capture the previous operational day before any Firestore day ID changes.
    const oldDayId = Number(window.currentDayId);
    if (!Number.isFinite(oldDayId) || oldDayId <= 0) {
        console.error("❌ DAY CLOSE ABORTED: invalid oldDayId", window.currentDayId);
        alert("Day Close rok diya gaya: purane business day ki ID valid nahi hai. Firebase current_day record check karein.");
        window._dayCloseInProgress = false;
        return;
    }

    const today =
        new Date().toLocaleDateString("en-CA"); // ✅ FIX
    let s1 = shift1;
    let s2 = shift2;

if (!s1 || !s2) {

    alert(
        "Please close Shift 1 and Shift 2 before Day Close."
    );

    // 🔓 RELEASE DAY CLOSE LOCK
    window._dayCloseInProgress = false;

    return;
}

    // --------------- BUILD COMBINED SUMMARY --------------------
    let combined = {
        gameTotal: (s1.gameTotal || 0) + (s2.gameTotal || 0),
        canteenTotal: (s1.canteenTotal || 0) + (s2.canteenTotal || 0),

        // ==========================================
// 🔥 MANUAL SALE BREAKDOWN
// ==========================================

manualGameTotal:
    Number(s1.manualGameTotal || 0) +
    Number(s2.manualGameTotal || 0),

manualGameCollection:
    Number(s1.manualGameCollection || 0) +
    Number(s2.manualGameCollection || 0),

manualGameBalance:
    Number(s1.manualGameBalance || 0) +
    Number(s2.manualGameBalance || 0),

manualCanteenTotal:
    Number(s1.manualCanteenTotal || 0) +
    Number(s2.manualCanteenTotal || 0),

manualCanteenCollection:
    Number(s1.manualCanteenCollection || 0) +
    Number(s2.manualCanteenCollection || 0),

manualCanteenBalance:
    Number(s1.manualCanteenBalance || 0) +
    Number(s2.manualCanteenBalance || 0),

manualEasyPaisa:
    Number(s1.manualEasyPaisa || 0) +
    Number(s2.manualEasyPaisa || 0),
      
        gameCollection: (s1.gameCollection || 0) + (s2.gameCollection || 0),
        canteenCollection: (s1.canteenCollection || 0) + (s2.canteenCollection || 0),

        advanceCollection: (s1.advanceCollection || 0) +  (s2.advanceCollection || 0),

        gameBalance: (s1.gameBalance || 0) + (s2.gameBalance || 0),
        canteenBalance: (s1.canteenBalance || 0) + (s2.canteenBalance || 0),

        expenses: (s1.expenses || 0) + (s2.expenses || 0),
        
      
        discount:(s1.discount || 0)+(s2.discount || 0),
      
        easypaisa: (s1.easypaisa || 0) + (s2.easypaisa || 0),
    };

combined.closingCash =
    (
        combined.gameCollection +
        combined.canteenCollection +
        combined.advanceCollection
    )
    - combined.expenses
    - (combined.easypaisa || 0); 


    // 🔥🔥🔥 STEP 2: FIREBASE SAVE (PEHLE SAVE KARO)
    try {

       
// ==========================
// 🔥 DUPLICATE SHIFT CHECK (ADD THIS)
// ==========================


// 👉 identify shift (simple logic)


// 🔥 SAFE DATA CLEAN (VERY IMPORTANT)
const safeShift1 = JSON.parse(JSON.stringify(s1 || {}));
const safeShift2 = JSON.parse(JSON.stringify(s2 || {}));
const safeTables = JSON.parse(JSON.stringify(
    tables.map(t => ({
        table_id: t.name,
        // Sessions marked after Shift 2 Close are assigned to the next day.
        history: (t.history || []).filter(h => h.postShift2Close !== true)
    }))
));
const safeCombined = JSON.parse(JSON.stringify(combined || {}));

// =====================================================
// 🔒 DUPLICATE DAY CLOSE PROTECTION + RECOVERY
// =====================================================

const existingDayQuery = query(
    collection(window.db, "days"),
    where("branch", "==", BRANCH),
    where("day_id", "==", oldDayId)
);

const existingDaySnap =
    await getDocs(existingDayQuery);


// =====================================================
// 🟢 DAY ALREADY SAVED
// =====================================================

if (!existingDaySnap.empty) {

    console.warn(
        "⚠️ DAY ALREADY SAVED — RECOVERING NEW DAY:",
        oldDayId
    );

    // -----------------------------------------------
    // 🔥 IMPORTANT
    // Old day already exists in History.
    // Isko dobara save NAHI karna.
    // -----------------------------------------------

    const newDayId = Date.now();

    // 🔥 GET CENTRAL CURRENT DAY RECORDS
    const currentDayQuery = query(
        collection(window.db, "system"),
        where("branch", "==", BRANCH),
        where("type", "==", "current_day")
    );

    const currentDaySnap =
        await getDocs(currentDayQuery);


    // -----------------------------------------------
    // 🔥 MOVE CENTRAL DAY TO NEW ID
    // -----------------------------------------------

    if (!currentDaySnap.empty) {

        for (const d of currentDaySnap.docs) {

            await updateDoc(
                doc(window.db, "system", d.id),
                {
                    day_id: newDayId,
                    created_at:
                        new Date().toISOString()
                }
            );

        }

    } else {

        // Agar current_day record missing ho
        await addDoc(
            collection(window.db, "system"),
            {
                type: "current_day",
                branch: BRANCH,
                day_id: newDayId,
                created_at:
                    new Date().toISOString()
            }
        );

    }


    // -----------------------------------------------
    // 🔥 LOCAL DAY UPDATE
    // -----------------------------------------------

    window.currentDayId =
        newDayId;

    try {
        await carryForwardSessionsToDay(oldDayId, newDayId);
    } catch (carryError) {
        console.error("❌ RECOVERY CARRY-FORWARD FAILED:", carryError);
        alert("New day started, lekin kuch sessions move nahi ho sake. Console/error check karna zaroori hai.");
    }

    // 🔥 DAY-SCOPED REALTIME LISTENERS MUST FOLLOW THE NEW DAY.
    listenShiftsRealtime(true);
    listenHistoryRealtime(true);


    console.log(
        "✅ DAY CLOSE RECOVERY COMPLETE:",
        newDayId
    );


    // -----------------------------------------------
    // 🔥 RESET LOCAL SHIFT VARIABLES
    // -----------------------------------------------

    shift1 = null;
    shift2 = null;


    // -----------------------------------------------
    // 🔥 RELOAD SHIFTS FOR NEW DAY
    // -----------------------------------------------

    loadShiftsFromFirebase();


    // -----------------------------------------------
    // 🔥 CLOSE POPUP
    // -----------------------------------------------

    hidePopup("shiftSummaryPopup");


    // -----------------------------------------------
    // 🔥 UPDATE BUTTON
    // -----------------------------------------------

    const shiftBtn =
        document.getElementById("shiftCloseBtn");

    if (shiftBtn) {
        shiftBtn.innerText =
            "Shift 1 Close";
    }


    // -----------------------------------------------
    // 🔓 RELEASE LOCK
    // -----------------------------------------------

    window._dayCloseInProgress = false;


    alert(
        "Day was already saved.\n" +
        "New day started successfully ✅"
    );

    return;
}

await addDoc(collection(window.db, "days"), {
    tables: safeTables,
    date: today,
    day_id: window.currentDayId, // 🔥 ADD THIS
    branch: BRANCH,
    shift: "day",

    shift1: safeShift1,
    shift2: safeShift2,
    combined: safeCombined,

    created_at: new Date().toISOString()
});

// 🔥 FINAL SAFE DATA (DIRECT FROM SHIFT OBJECTS)
let printData = {
    gameTotal: (s1?.gameTotal || 0) + (s2?.gameTotal || 0),
    canteenTotal: (s1?.canteenTotal || 0) + (s2?.canteenTotal || 0),

    gameCollection: (s1?.gameCollection || 0) + (s2?.gameCollection || 0),
    canteenCollection: (s1?.canteenCollection || 0) + (s2?.canteenCollection || 0),

  // 🔥 BOOKING ADVANCE
advanceCollection:
    Number(s1?.advanceCollection || 0) +
    Number(s2?.advanceCollection || 0),

    expenses: (s1?.expenses || 0) + (s2?.expenses || 0),
  easypaisa: (s1?.easypaisa || 0) + (s2?.easypaisa || 0),
};

printData.closingCash =
    (
        printData.gameCollection +
        printData.canteenCollection +
        printData.advanceCollection
    )
    - printData.expenses
    - (printData.easypaisa || 0);

// 🔥 DEBUG (optional)
console.log("🔥 DAY PRINT DATA:", printData);

// 🔥 PRINT FORMAT AS DAY HISTORY PRINT
printDayHistoryThermal({
    date: today,
    shift1: shift1,
    shift2: shift2,
    combined: {
        gameTotal: printData.gameTotal,
        canteenTotal: printData.canteenTotal,
        gameCollection: printData.gameCollection,
        canteenCollection: printData.canteenCollection,
        advanceCollection: printData.advanceCollection,
        gameBalance: (shift1?.gameBalance || 0) + (shift2?.gameBalance || 0),
        canteenBalance: (shift1?.canteenBalance || 0) + (shift2?.canteenBalance || 0),
        expenses: printData.expenses,
        closingCash: printData.closingCash
    }
});

} catch (err) {

    console.error(
        "❌ ERROR SAVING DAY DATA:",
        err
    );

    alert(
        "Error saving day data ❌\n\n" +
        (err?.message || err)
    );

    // 🔓 RELEASE DAY CLOSE LOCK
    window._dayCloseInProgress = false;

    return;
}


// =====================================================
// 🔥 UPDATE CENTRAL DAY — SAFE + FULLY AWAITED
// =====================================================

const q = query(
    collection(window.db, "system"),
    where("branch", "==", BRANCH),
    where("type", "==", "current_day")
);

const snap =
    await getDocs(q);

const newDayId =
    Date.now();


// =====================================================
// 🆕 CURRENT DAY RECORD MISSING
// =====================================================

if (snap.empty) {

    await addDoc(
        collection(window.db, "system"),
        {
            type: "current_day",
            branch: BRANCH,
            day_id: newDayId,
            created_at:
                new Date().toISOString()
        }
    );

}


// =====================================================
// 🔥 CURRENT DAY RECORD EXISTS
// =====================================================

else {

    for (const d of snap.docs) {

        await updateDoc(
            doc(window.db, "system", d.id),
            {
                day_id: newDayId,
                created_at:
                    new Date().toISOString()
            }
        );

    }

}


// =====================================================
// 🔥 LOCAL CURRENT DAY
// =====================================================

window.currentDayId =
    newDayId;

// ======================================================
// ======================================================
// 🔥 CARRY FORWARD RUNNING + POST-SHIFT2 SESSIONS
// Running timers keep their original start_time. Sessions
// already checked out after Shift 2 Close also move to the
// new day so their bill is included in next-day history.
// ======================================================
try {
    await carryForwardSessionsToDay(oldDayId, newDayId);
} catch (carryForwardError) {
    console.error("❌ SESSION CARRY-FORWARD FAILED:", carryForwardError);
    alert(
        "New day started, but some running/post-Shift-2 sessions could not be moved. " +
        "Please check the console/error before continuing."
    );
}

// 🔥 DAY-SCOPED REALTIME LISTENERS MUST FOLLOW THE NEW DAY.
listenShiftsRealtime(true);
listenHistoryRealtime(true);

console.log(
    "✅ CENTRAL DAY MOVED TO:",
    newDayId
);

// ======================================================
// 🔥 DAY CLOSE — PRESERVE RUNNING TABLES
// Completed tables reset hongi.
// Running tables bilkul touch nahi hongi.
// ======================================================

tables.forEach(t => {

    // ------------------------------------------
    // 🟢 RUNNING TABLE
    // ------------------------------------------
    if (t.isRunning) {

        console.log(
            "🔥 DAY CLOSE — TABLE STILL RUNNING:",
            t.name
        );

        // IMPORTANT:
        // isRunning
        // checkinTime
        // playSeconds
        // liveAmount
        // canteenTotal
        // canteenItems
        //
        // kuch bhi reset NAHI karna.

        return;
    }

    // ------------------------------------------
    // ⚪ FREE / COMPLETED TABLE
    // ------------------------------------------
    t.history = [];
    t.isRunning = false;
    t.checkinTime = null;
    t.checkoutTime = null;
    t.playSeconds = 0;
    t.liveAmount = 0;
    t.canteenTotal = 0;
    t.canteenItems = {};

});

     
    renderTables();

    document.getElementById("shiftCloseBtn").innerText = "Shift 1 Close";

    hidePopup("shiftSummaryPopup");

    shift1 = null;
    shift2 = null;

alert("Day Closed Successfully & Saved in Day History!");

setTimeout(autoRefreshUI, 1200);

window._dayCloseInProgress = false;
}


/******************************************************
 * SHIFT HELPERS
 ******************************************************/


// =====================================================
// 🔥 BOOKING ADVANCE COLLECTION FOR SHIFT
// =====================================================
// =====================================================
// 🔥 BOOKING ADVANCE COLLECTION FOR SHIFT - FIXED
// =====================================================
async function getBookingAdvanceCollection(
    startTime,
    endTime,
    shiftNumber,
    targetDayId = null
) {

    let totalAdvance = 0;

    // Same booking ka advance dobara count na ho
    const countedBookings = new Set();

    try {

        const effectiveDayId =
            Number(targetDayId ?? window.currentDayId);

        const q = query(
            collection(window.db, "sessions"),
            where("branch", "==", BRANCH),
            where("day_id", "==", effectiveDayId)
        );

        const snap = await getDocs(q);

        console.log(
            "🔎 ADVANCE CHECK — sessions found:",
            snap.size
        );

        snap.forEach(docSnap => {

            const s = docSnap.data();

            // Deleted session ignore
            if (s.is_deleted === true) {
                return;
            }

            // Sirf current operational day
            if (
                String(s.day_id || "") !==
                String(targetDayId ?? window.currentDayId)
            ) {
                return;
            }

            // Booking identify
            const bookingId =
                s.booking_id ||
                s.bookingId ||
                null;

            const isBooking =
                s.from_booking === true ||
                s.fromBooking === true ||
                !!bookingId ||
                !!s.booking_advance_paid_at ||
                !!s.bookingAdvancePaidAt;

            if (!isBooking) {
                return;
            }

            // Advance amount
            const advance = Number(
                s.booking_advance ??
                s.bookingAdvance ??
                s.advance_payment ??
                s.advancePayment ??
                s.advance ??
                0
            );

            if (advance <= 0) {
                return;
            }

            // Payment time
            let paidAt = 0;

            const rawPaidAt =
                s.booking_advance_paid_at ??
                s.bookingAdvancePaidAt ??
                s.paidAt ??
                null;

            if (rawPaidAt) {

                if (
                    typeof rawPaidAt === "object" &&
                    typeof rawPaidAt.toMillis === "function"
                ) {
                    paidAt = rawPaidAt.toMillis();

                } else if (
                    typeof rawPaidAt === "object" &&
                    rawPaidAt.seconds
                ) {
                    paidAt = rawPaidAt.seconds * 1000;

                } else {
                    paidAt = new Date(rawPaidAt).getTime();
                }
            }

            console.log("🔎 ADVANCE SESSION:", {
                id: docSnap.id,
                day_id: s.day_id,
                booking_id: bookingId,
                advance,
                paidAt
            });

            /*
             * IMPORTANT:
             *
             * Shift 1:
             * Current operational day ka advance agar
             * Shift 1 start hone se pehle receive hua ho,
             * to bhi Shift 1 mein count hoga.
             *
             * Shift 2:
             * Sirf Shift 2 ke actual time ke andar
             * receive hua advance count hoga.
             */

            let includeAdvance = false;

const isShift1 = Number(shiftNumber) === 1;

            if (isShift1) {

                // Current day ka advance Shift 1 end tak
                if (
                    !paidAt ||
                    paidAt <= Number(endTime)
                ) {
                    includeAdvance = true;
                }

            } else {

                // Shift 2 / normal time range
                if (
                    paidAt &&
                    paidAt >= Number(startTime) &&
                    paidAt <= Number(endTime)
                ) {
                    includeAdvance = true;
                }
            }

            if (!includeAdvance) {
                return;
            }

            // Same booking duplicate protection
            const uniqueKey =
                bookingId
                    ? String(bookingId)
                    : docSnap.id;

            if (countedBookings.has(uniqueKey)) {

                console.log(
                    "⚠️ DUPLICATE ADVANCE SKIPPED:",
                    uniqueKey
                );

                return;
            }

            countedBookings.add(uniqueKey);

            totalAdvance += advance;

            console.log(
                "✅ ADVANCE INCLUDED:",
                advance,
                "BOOKING:",
                uniqueKey,
                "TOTAL:",
                totalAdvance
            );

        });

    } catch (error) {

        console.error(
            "❌ BOOKING ADVANCE SHIFT ERROR:",
            error
        );
    }

    console.log(
        "💰 BOOKING ADVANCE COLLECTION:",
        totalAdvance
    );

    return totalAdvance;
}


function getGameTotal() {
    return tables.reduce((sum, t) => sum + t.liveAmount, 0);
}

function getTotalCollection() {
    return tables.reduce((sum, t) => sum + (t.liveAmount + t.canteenTotal), 0);
}

// SHIFT TABLE-WISE GAME BILL TOTALS (canteen excluded)
function sortGameBillLocations(items) {
    const getGroup = name => {
        const label = String(name || "").trim().toLowerCase();
        if (/^rooms?\b/.test(label)) return 1;
        if (/^pools?\b/.test(label)) return 2;
        return 0; // Tables first
    };

    return [...(items || [])].sort((a, b) => {
        const nameA = String(a.table_id || "").trim();
        const nameB = String(b.table_id || "").trim();

        const groupDifference = getGroup(nameA) - getGroup(nameB);
        if (groupDifference !== 0) return groupDifference;

        const numberA = Number(nameA.match(/\d+/)?.[0] || 0);
        const numberB = Number(nameB.match(/\d+/)?.[0] || 0);
        if (numberA !== numberB) return numberA - numberB;

        return nameA.localeCompare(nameB, undefined, { numeric: true });
    });
}

// Premium category icons used in Day History table-wise game bills.
function getGameBillLocationIcon(name) {
    const label = String(name || "").trim().toLowerCase();
    if (/^rooms?\b/.test(label)) return "🚪";
    if (/^pools?\b/.test(label)) return "🎱";
    return "🔴";
}


function calculateShiftTableGameTotals(startTime, endTime, shiftNumber, dayId) {
    const targetDayId = Number(dayId ?? window.currentDayId);
    const totals = tables.map(t => {
        const total = (t.history || []).reduce((sum, h) => {
            const checkout = Number(h.checkout || 0);
            const carriedIntoShift1 = h.carryForwardFromShift2 === true && Number(h.dayId) === targetDayId && Number(h.shiftNumber) === 1 && Number(shiftNumber) === 1;
            const belongsToShift = (checkout >= Number(startTime) && checkout <= Number(endTime)) || carriedIntoShift1;
            return belongsToShift ? sum + Number(h.originalAmount || h.amount || 0) : sum;
        }, 0);
        return { table_id: t.name, total };
    });
    return sortGameBillLocations(totals);
}

function buildShiftTableBreakdownHtml(shiftLabel, tableTotals, expenses, shiftOpenMs, shiftCloseMs, shiftCloseLabel) {
    const rows = sortGameBillLocations(tableTotals).map(item => '<tr><td style="text-align:center !important">' + getGameBillLocationIcon(item.table_id) + ' ' + item.table_id + '</td><td style="text-align:center !important">' + Number(item.total || 0).toLocaleString('en-PK') + '</td></tr>').join('');
    const grandTotal = (tableTotals || []).reduce((sum, item) => sum + Number(item.total || 0), 0);
    const expenseTotal = Number(expenses || 0);
    const netCash = grandTotal - expenseTotal;
    const formatShiftClock = timestamp => timestamp
        ? new Date(timestamp).toLocaleTimeString('en-PK', {
            timeZone: 'Asia/Karachi',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
        })
        : '--:--';
    const closeIsRunning = String(shiftCloseLabel || '').toLowerCase() === 'running';
    const watermarkText = String(shiftLabel || 'SHIFT').toUpperCase() +
        '\nOPEN ' + formatShiftClock(shiftOpenMs) +
        '\nCLOSE ' + (closeIsRunning ? 'RUNNING' : formatShiftClock(shiftCloseMs));
    return '<section class="day-history-game-breakdown shared-game-bill" data-shift-watermark="' + watermarkText + '" style="margin-top:18px;padding:14px;border:1px solid rgba(0,220,190,.35);border-radius:12px;background:rgba(0,0,0,.16)">' +
      '<h3 style="margin:0 0 10px;color:#20d9c0">' + shiftLabel + ' — Table-wise Game Bill</h3>' +
      '<div class="table-mobile-wrapper"><table class="history-table neon-table day-history-bill-table"><colgroup><col style="width:50%"><col style="width:50%"></colgroup><thead><tr><th style="text-align:center !important">🔴 Table</th><th style="text-align:center !important">💰 Game Bill</th></tr></thead>' +
      '<tbody>' + rows + '</tbody><tfoot>' +
      '<tr><th style="text-align:center !important">🏆 Grand Total</th><th style="text-align:center !important">' + grandTotal.toLocaleString('en-PK') + '</th></tr>' +
      '<tr><td style="text-align:center !important">💸 Total Expenses</td><td style="text-align:center !important">− ' + expenseTotal.toLocaleString('en-PK') + '</td></tr>' +
      '<tr><th style="text-align:center !important">💵 Net Cash</th><th style="text-align:center !important;color:#20d9c0">' + netCash.toLocaleString('en-PK') + '</th></tr>' +
      '</tfoot></table></div></section>';
}

function calculateShiftSnapshot(
    startTime,
    endTime,
    shiftNumber = null,
    dayId = null
) {
    let gameTotal = 0;
    let canteenTotal = 0;
    let gameCollection = 0;
    let canteenCollection = 0;
    let gameBalance = 0;
    let canteenBalance = 0;
    let discount = 0;

    const targetAccountingDayId =
        Number(dayId ?? window.currentDayId);

        // =========================
    // 🔥 MANUAL SALE ACCOUNTING
    // =========================

    let manualGameTotal = 0;
    let manualCanteenTotal = 0;

    let manualGameCollection = 0;
    let manualCanteenCollection = 0;

    let manualGameBalance = 0;
    let manualCanteenBalance = 0;

    let manualEasyPaisa = 0;

    tables.forEach(t => {
        t.history.forEach(h => {

let originalGame =
Number(h.originalAmount || h.amount || 0);

let finalGame =
originalGame - Number(h.discount || 0);

let c = Number(h.canteenAmount || 0);

let d = Number(h.discount || 0);

 
 const carriedIntoShift1 =
    h.carryForwardFromShift2 === true &&
    Number(h.dayId) === targetAccountingDayId &&
    Number(h.shiftNumber) === 1 &&
    Number(shiftNumber) === 1;

 if (
    (h.checkout >= startTime && h.checkout <= endTime) ||
    carriedIntoShift1
 ) {
discount += d;

            // =========================
            // 🔥 TOTAL (checkout based)
            // =========================

              gameTotal += originalGame;
              
              canteenTotal += c;

                // ❗ UNPAID → balance
              // 🔥 ONLY UNPAID BILLS GO TO BALANCE
              if (!h.paid) {
              
                 gameBalance += Number(h.amount || 0);
              
                 canteenBalance += Number(h.canteenAmount || 0);
              }
            }

// =========================
// 🔥 COLLECTION (paidTime based)
// =========================
if (h.paid && h.paidTime) {

    const carriedPaymentIntoShift1 =
        h.carryForwardFromShift2 === true &&
        Number(h.dayId) === targetAccountingDayId &&
        Number(h.shiftNumber) === 1 &&
        Number(shiftNumber) === 1;

    if (
        (
            h.paidTime >= (startTime - 1000) &&
            h.paidTime <= endTime
        ) ||
        carriedPaymentIntoShift1
    ) {

        // ==========================================
        // BOOKING SESSION
        // Advance pehle receive ho chuka hai.
        // Paid button par sirf remaining collect hoga.
        // ==========================================
        if (h.fromBooking) {

            const remaining =
                Number(h.remainingPayment || 0);

            /*
             * Existing reports gameCollection +
             * canteenCollection ko separately use karte hain.
             *
             * Remaining ko game se pehle adjust karenge,
             * phir jo amount bache woh canteen collection.
             */

            const gameAfterAdvance =
                Math.max(
                    0,
                    remaining - c
                );

            const canteenPaid =
                Math.min(
                    c,
                    remaining
                );

            gameCollection += gameAfterAdvance;
            canteenCollection += canteenPaid;

        } else {

            // ======================================
            // NORMAL NON-BOOKING SESSION
            // Existing logic exactly same
            // ======================================
            gameCollection += finalGame;
            canteenCollection += c;
        }
    }
}

        });
    });


      // ==========================================
    // 🔥 MANUAL SALES
    // IMPORTANT:
    // Manual Sale shift time se nahi,
    // day_id + shift_number se identify hogi.
    // ==========================================

    const manualSalesForShift =
        firebaseManualSales.filter(sale => {

            return (
            Number(sale.day_id) ===
                Number(dayId ?? window.currentDayId) &&

                Number(sale.shift_number) ===
                    Number(shiftNumber)
            );

        });


    manualSalesForShift.forEach(sale => {

        const total =
            Number(sale.total_amount || 0);

        const received =
            Number(sale.received_amount || 0);

        const balance =
            Math.max(
                0,
                total - received
            );


        // ======================================
        // GAME MANUAL SALE
        // ======================================

        if (sale.sale_type === "game") {

            manualGameTotal += total;

            manualGameCollection += received;

            manualGameBalance += balance;

        }


        // ======================================
        // CANTEEN MANUAL SALE
        // ======================================

        if (sale.sale_type === "canteen") {

            manualCanteenTotal += total;

            manualCanteenCollection += received;

            manualCanteenBalance += balance;

        }


        // ======================================
        // EASYPAISA
        // Received EasyPaisa ko separate rakho
        // ======================================

        if (
            sale.payment_method ===
            "easypaisa"
        ) {

            manualEasyPaisa += received;

        }

    });



// =========================
// 🔥 EXPENSES — DAY + SHIFT SAFE
// =========================
let expenses = firebaseExpenses
.filter(e => {

    // Time
    let time = 0;

    if (e.created_at?.seconds) {
        time = e.created_at.seconds * 1000;
    } else if (e.created_at) {
        time = new Date(e.created_at).getTime();
    }

    if (!time) return false;

    // Time range
    if (time < startTime || time > endTime) {
        return false;
    }

    // 🔥 If expense has day_id, it MUST belong to current day
    if (
        e.day_id !== undefined &&
        e.day_id !== null &&
        Number(e.day_id) !== Number(dayId ?? window.currentDayId)
    ) {
        return false;
    }

    // 🔥 If expense has shift_number, it MUST belong to current shift
    if (
        e.shift_number !== undefined &&
        e.shift_number !== null &&
        Number(e.shift_number) !== Number(shiftNumber)
    ) {
        return false;
    }

    return true;
})
.reduce(
    (sum, e) => sum + Number(e.amount || 0),
    0
);
// =========================
// 🔥 EASYPAISA — DAY + SHIFT SAFE
// =========================
let easypaisa = firebaseEasy
.filter(e => {

    // Time
    let time = 0;

    if (e.created_at?.seconds) {
        time = e.created_at.seconds * 1000;
    } else if (e.created_at) {
        time = new Date(e.created_at).getTime();
    }

    if (!time) return false;

    // Time range
    if (time < startTime || time > endTime) {
        return false;
    }

    // 🔥 If EasyPaisa has day_id, it MUST belong to current day
    if (
        e.day_id !== undefined &&
        e.day_id !== null &&
        Number(e.day_id) !== Number(dayId ?? window.currentDayId)
    ) {
        return false;
    }

    // 🔥 If EasyPaisa has shift_number, it MUST belong to current shift
    if (
        e.shift_number !== undefined &&
        e.shift_number !== null &&
        Number(e.shift_number) !== Number(shiftNumber)
    ) {
        return false;
    }

    return true;
})
.reduce(
    (sum, e) => sum + Number(e.amount || 0),
    0
);

        // ==========================================
      // 🔥 ADD MANUAL SALE EASYPAISA
      // ==========================================
      
      easypaisa += manualEasyPaisa;

  
    // =========================
// 🔥 FINAL BALANCE FIX
// =========================
let closingCash =
    (
        gameCollection +
        canteenCollection +
        manualGameCollection +
        manualCanteenCollection
    )
    - expenses
    - easypaisa;

        return {
            gameTotal,
            canteenTotal,
            gameCollection,
            canteenCollection,
            gameBalance,
            canteenBalance,
        
            // 🔥 MANUAL SALE BREAKDOWN
            manualGameTotal,
            manualGameCollection,
            manualGameBalance,
        
            manualCanteenTotal,
            manualCanteenCollection,
            manualCanteenBalance,
        
            manualEasyPaisa,
        
            expenses,
            easypaisa,
            discount,
            closingCash
        };
}


// 🔥 REFRESH CURRENT DAY HISTORY
async function refreshCurrentDayHistory(dayId = null) {

    try {

        console.log("🔥 Refreshing current day history...");
window.historyData = [];
window.combinedHistoryData = [];

        // 🔥 GET CURRENT DAY
dayId = dayId || window.currentDayId;

const q = query(
    collection(window.db, "days"),
    where("branch", "==", BRANCH),
    where("day_id", "==", Number(dayId))
);

        const snap = await getDocs(q);

if (snap.empty) {

    console.log("⏳ Day history not created yet:", dayId);

    return;
}

        // 🔥 REBUILD TABLE HISTORY
        await rebuildSpecificDayHistory(dayId);

        // 🔥 GET SHIFTS
const shiftsQ = query(
    collection(window.db, "shifts"),
    where("branch", "==", BRANCH),
    where("day_id", "==", Number(dayId))
);

        const shiftsSnap = await getDocs(shiftsQ);

let latestShift1 = null;
let latestShift2 = null;

let latestShift1Doc = null;
let latestShift2Doc = null;

shiftsSnap.forEach(docSnap => {

    const d = docSnap.data();

    if (Number(d.shift_number) === 1) {
        latestShift1 = d;
        latestShift1Doc = docSnap;
    }

    if (Number(d.shift_number) === 2) {
        latestShift2 = d;
        latestShift2Doc = docSnap;
    }
});


// =====================================================
// 🔥 AT LEAST ONE SHIFT REQUIRED
// =====================================================

if (!latestShift1 && !latestShift2) {

    console.log("⚠️ No shift data found");

    return;
}

// 🔥 RECALCULATE
const newShift1 = latestShift1
    ? calculateShiftSnapshot(
        latestShift1.start_ms,
        latestShift1.end_ms,
        1,
        dayId
    )
    : null;


const newShift2 = latestShift2
    ? calculateShiftSnapshot(
        latestShift2.start_ms,
        latestShift2.end_ms,
        2,
        dayId
    )
    : null;

// ==========================================
// 🔥 ADD BOOKING ADVANCE TO CORRECT SHIFT
// Advance direct Firebase booking/session data
// se usi shift mein count hoga jisme receive hua
// ==========================================

const shift1BookingAdvance = latestShift1
    ? await getBookingAdvanceCollection(
        latestShift1.start_ms,
        latestShift1.end_ms,
        1,
        dayId
    )
    : 0;


const shift2BookingAdvance = latestShift2
    ? await getBookingAdvanceCollection(
        latestShift2.start_ms,
        latestShift2.end_ms,
        2,
        dayId
    )
    : 0;

// 🔥 ADVANCE COLLECTION SEPARATE
// 🔥 ADVANCE SEPARATE RAKHO
if (newShift1) {
    newShift1.advanceCollection =
        shift1BookingAdvance;
}

if (newShift2) {
    newShift2.advanceCollection =
        shift2BookingAdvance;
}

// =====================================================
// 🔥 FINAL CLOSING CASH
// =====================================================

if (newShift1) {

    newShift1.closingCash =
        (
            Number(newShift1.gameCollection || 0) +
            Number(newShift1.canteenCollection || 0) +
            Number(newShift1.manualGameCollection || 0) +
            Number(newShift1.manualCanteenCollection || 0) +
            Number(shift1BookingAdvance || 0)
        )
        -
        Number(newShift1.expenses || 0)
        -
        Number(newShift1.easypaisa || 0);

}

if (newShift2) {

    newShift2.closingCash =
        (
            Number(newShift2.gameCollection || 0) +
            Number(newShift2.canteenCollection || 0) +
            Number(newShift2.manualGameCollection || 0) +
            Number(newShift2.manualCanteenCollection || 0) +
            Number(shift2BookingAdvance || 0)
        )
        -
        Number(newShift2.expenses || 0)
        -
        Number(newShift2.easypaisa || 0);

}
// =====================================================
// 🔥 COMBINED
// =====================================================

const combined = {

    gameTotal:
        Number(newShift1?.gameTotal || 0) +
        Number(newShift2?.gameTotal || 0),

    canteenTotal:
        Number(newShift1?.canteenTotal || 0) +
        Number(newShift2?.canteenTotal || 0),


    // 🔥 MANUAL GAME

    manualGameTotal:
        Number(newShift1?.manualGameTotal || 0) +
        Number(newShift2?.manualGameTotal || 0),

    manualGameCollection:
        Number(newShift1?.manualGameCollection || 0) +
        Number(newShift2?.manualGameCollection || 0),

    manualGameBalance:
        Number(newShift1?.manualGameBalance || 0) +
        Number(newShift2?.manualGameBalance || 0),


    // 🔥 MANUAL CANTEEN

    manualCanteenTotal:
        Number(newShift1?.manualCanteenTotal || 0) +
        Number(newShift2?.manualCanteenTotal || 0),

    manualCanteenCollection:
        Number(newShift1?.manualCanteenCollection || 0) +
        Number(newShift2?.manualCanteenCollection || 0),

    manualCanteenBalance:
        Number(newShift1?.manualCanteenBalance || 0) +
        Number(newShift2?.manualCanteenBalance || 0),


    // 🔥 MANUAL EASYPAISA

    manualEasyPaisa:
        Number(newShift1?.manualEasyPaisa || 0) +
        Number(newShift2?.manualEasyPaisa || 0),


    // 🔥 NORMAL COLLECTION

    gameCollection:
        Number(newShift1?.gameCollection || 0) +
        Number(newShift2?.gameCollection || 0),

    canteenCollection:
        Number(newShift1?.canteenCollection || 0) +
        Number(newShift2?.canteenCollection || 0),


    // 🔥 ADVANCE

    advanceCollection:
        Number(newShift1?.advanceCollection || 0) +
        Number(newShift2?.advanceCollection || 0),


    // 🔥 BALANCE

    gameBalance:
        Number(newShift1?.gameBalance || 0) +
        Number(newShift2?.gameBalance || 0),

    canteenBalance:
        Number(newShift1?.canteenBalance || 0) +
        Number(newShift2?.canteenBalance || 0),


    // 🔥 OTHER

    expenses:
        Number(newShift1?.expenses || 0) +
        Number(newShift2?.expenses || 0),

    easypaisa:
        Number(newShift1?.easypaisa || 0) +
        Number(newShift2?.easypaisa || 0),

    discount:
        Number(newShift1?.discount || 0) +
        Number(newShift2?.discount || 0),


    closingCash:
        Number(newShift1?.closingCash || 0) +
        Number(newShift2?.closingCash || 0)

};


// 🔥 UPDATE DAY HISTORY
for (const d of snap.docs) {

    await updateDoc(
        doc(window.db, "days", d.id),
        {

            shift1: newShift1
                ? {
                    ...latestShift1,
                    ...newShift1
                }
                : null,

            shift2: newShift2
                ? {
                    ...latestShift2,
                    ...newShift2
                }
                : null,

            combined

        }
    );
}


// =====================================================
// 🔥 UPDATE EXISTING SHIFT SNAPSHOTS
// Manual Sale / Manual Game / Manual Canteen / EasyPaisa
// sab existing SHIFT SNAPSHOT mein bhi update honge.
// =====================================================

if (latestShift1Doc && newShift1) {

    await updateDoc(
        latestShift1Doc.ref,
        {
            ...newShift1
        }
    );

}


if (latestShift2Doc && newShift2) {

    await updateDoc(
        latestShift2Doc.ref,
        {
            ...newShift2
        }
    );

}


// 🔥 UPDATE LIVE SHIFT VARIABLES
if (newShift1) {

    shift1 = {
        ...shift1,
        ...newShift1
    };

}


if (newShift2) {

    shift2 = {
        ...shift2,
        ...newShift2
    };

}

        console.log("✅ Day history updated");
      await loadShiftsFromFirebase();
      // 🔥 REFRESH DAY HISTORY CACHE
const latestDaysQ = query(
    collection(window.db, "days"),
    where("branch", "==", BRANCH)
);

const latestDaysSnap = await getDocs(latestDaysQ);

window._daysData = [];

latestDaysSnap.forEach(docSnap => {
    window._daysData.push(docSnap.data());
});

    } catch (err) {

        console.error("❌ refreshCurrentDayHistory:", err);
    }
}


/******************************************************
 * 🔥 MANUAL SALE — ADMIN ONLY
 ******************************************************/
function openManualSalePopup(targetDayId = null, targetShift = null) {

    if (ROLE !== "admin") {
        alert("Only admin can add Manual Sale ❌");
        return;
    }

    targetDayId =
        targetDayId ||
        window.selectedClosedDayId ||
        window.currentDayId;

 // =====================================================
// 🔥 SHIFT SELECTION
// Old Day History ke liye admin khud Shift select karega.
// Current Day ke liye current running shift default hoga.
// =====================================================

if (!targetShift) {

    if (
        Number(targetDayId) ===
        Number(window.currentDayId)
    ) {

        targetShift =
            getCurrentShiftNumber();

    } else {

        // OLD CLOSED DAY
        // Popup mein Shift 1 default rakho.
        targetShift = 1;

    }
}

    // Agar popup already bana hua hai to remove karo
    const oldPopup =
        document.getElementById("manualSalePopup");

    if (oldPopup) {
        oldPopup.remove();
    }

    const popup = document.createElement("div");

    popup.id = "manualSalePopup";

popup.className = "popup";

    popup.innerHTML = `

<div class="popup-box manual-sale-popup-box">

<h2>Manual Sale</h2>

            <label>Sale Type</label>

                <select id="manualSaleType">
                <option value="game">Game</option>
                <option value="canteen">Canteen</option>
            </select>


            <label>Day</label>

            <input
                id="manualSaleDayId"
                value="${targetDayId}"
                readonly
            >


            <label>Shift</label>

            <select id="manualSaleShift">

                <option value="1"
                    ${Number(targetShift) === 1 ? "selected" : ""}>
                    Shift 1
                </option>

                <option value="2"
                    ${Number(targetShift) === 2 ? "selected" : ""}>
                    Shift 2
                </option>

            </select>


            <label>Total Sale</label>

            <input
                id="manualSaleTotal"
                type="number"
                min="0"
                step="0.01"
                placeholder="Enter total sale"
            >


            <label>Received Amount</label>

            <input
                id="manualSaleReceived"
                type="number"
                min="0"
                step="0.01"
                placeholder="Enter received amount"
            >


            <label>Payment Method</label>

                <select id="manualSalePayment">

                <option value="cash">Cash</option>
                <option value="easypaisa">EasyPaisa</option>

            </select>


            <label>Note</label>

            <input
                id="manualSaleNote"
                type="text"
                placeholder="Optional note"
            >


              <div class="popup-buttons">
              
                  <button
                      id="cancelManualSaleBtn"
                      class="neon-btn red"
                  >
                      Cancel
                  </button>
              
                  <button
                      id="saveManualSaleBtn"
                      class="neon-btn"
                  >
                      Save Sale
                  </button>
              
              </div>

        </div>
    `;

    document.body.appendChild(popup);


    // CANCEL
    document.getElementById(
        "cancelManualSaleBtn"
    ).onclick = () => {
        popup.remove();
    };


    // SAVE
    document.getElementById(
        "saveManualSaleBtn"
    ).onclick = async () => {

        try {

            if (ROLE !== "admin") {
                alert("Only admin can add Manual Sale ❌");
                return;
            }


            const saleType =
                document.getElementById(
                    "manualSaleType"
                ).value;


            const dayId =
                Number(
                    document.getElementById(
                        "manualSaleDayId"
                    ).value
                );


            const shiftNumber =
                Number(
                    document.getElementById(
                        "manualSaleShift"
                    ).value
                );


            const totalAmount =
                Number(
                    document.getElementById(
                        "manualSaleTotal"
                    ).value
                );


            const receivedAmount =
                Number(
                    document.getElementById(
                        "manualSaleReceived"
                    ).value
                );


            const paymentMethod =
                document.getElementById(
                    "manualSalePayment"
                ).value;


            const note =
                document.getElementById(
                    "manualSaleNote"
                ).value.trim();


            // =========================
            // VALIDATION
            // =========================

            if (!dayId) {
                alert("Day ID missing ❌");
                return;
            }


            if (![1, 2].includes(shiftNumber)) {
                alert("Invalid shift ❌");
                return;
            }


            if (
                !Number.isFinite(totalAmount) ||
                totalAmount <= 0
            ) {
                alert("Enter valid Total Sale ❌");
                return;
            }


            if (
                !Number.isFinite(receivedAmount) ||
                receivedAmount < 0
            ) {
                alert("Enter valid Received Amount ❌");
                return;
            }


            if (receivedAmount > totalAmount) {
                alert(
                    "Received amount cannot be greater than Total Sale ❌"
                );
                return;
            }


            const balanceAmount =
                totalAmount - receivedAmount;


            // =========================
            // FIREBASE SAVE
            // =========================

            await addDoc(
                collection(
                    window.db,
                    "manual_sales"
                ),
                {

                    branch: BRANCH,

                    day_id: dayId,

                    shift_number: shiftNumber,

                    sale_type: saleType,

                    total_amount: totalAmount,

                    received_amount: receivedAmount,

                    balance_amount: balanceAmount,

                    payment_method: paymentMethod,

                    note: note,

                    created_by: ROLE,

                    created_at:
                        new Date().toISOString()

                }
            );


            alert(
                "Manual Sale added successfully ✅"
            );


            popup.remove();


            // 🔥 REFRESH
await refreshCurrentDayHistory(
    dayId
);

// 🔥 REFRESH DAY HISTORY CACHE
const latestDaysQ =
    query(
        collection(
            window.db,
            "days"
        ),
        where(
            "branch",
            "==",
            BRANCH
        )
    );

const latestDaysSnap =
    await getDocs(
        latestDaysQ
    );

window._daysData = [];

latestDaysSnap.forEach(
    docSnap => {

        window._daysData.push(
            docSnap.data()
        );

    }
);

// 🔥 SHOW UPDATED SELECTED DAY
if (
    document.getElementById(
        "dayHistoryDateSelect"
    )
) {

    loadDaySummaryFirebase();

}


        }
        catch (error) {

            console.error(
                "❌ MANUAL SALE SAVE ERROR:",
                error
            );

            alert(
                "Manual Sale save failed ❌"
            );

        }

    };

}


/******************************************************
 * HISTORY BUTTON BINDING
 ******************************************************/
function bindHistoryButtons() {

    // DAY HISTORY
    document.getElementById("dayHistoryBtn").onclick = openDayHistory;

    // 🔥 ADD THIS LINE (MAIN FIX)
    document.getElementById("tableHistoryBtn").onclick = openTableHistory;

    document.getElementById("cancelDayHistoryBtn").onclick =
        () => hidePopup("dayHistoryPopup");
    document.getElementById("cancelTableHistoryBtn").onclick =
        () => hidePopup("tableHistoryPopup");

    document.addEventListener("click", function(e) {

        if (e.target && e.target.id === "printDayHistoryBtn") {

            let index = document.getElementById("dayHistoryDateSelect").selectedIndex;
            let d = window._daysData[index];

            if (!d) {
                alert("No data found ❌");
                return;
            }

            printDayHistoryThermal(d);
        }

        if (e.target && e.target.id === "printTableHistoryBtn") {

            let tableId = document.getElementById("tableHistoryTableSelect").value;
            let dayIndex = document.getElementById("tableHistoryDateSelect").selectedIndex;

            if (!tableId || dayIndex < 0) {
                alert("Select table & date first ❌");
                return;
            }

            printTableHistoryThermal();
        }

    });
}

/******************************************************
 * 🔥 MANUAL SALE BUTTON — CURRENT DAY
 ******************************************************/
function bindManualSaleButton() {

    const existing =
        document.getElementById(
            "manualSaleCurrentBtn"
        );

    if (existing) {
        return;
    }

    if (ROLE !== "admin") {
        return;
    }

    const shiftBtn =
        document.getElementById(
            "shiftCloseBtn"
        );

    if (!shiftBtn) {
        return;
    }

const btn =
    document.createElement("button");

btn.id =
    "manualSaleCurrentBtn";

btn.className =
    "neon-btn add-table-btn";

btn.innerText =
    "+ Manual Sale";

    btn.onclick = () => {

        let targetShift = 1;

        if (shift1 && !shift2) {
            targetShift = 1;
        }
        else if (shift1 && shift2) {
            targetShift = 2;
        }

        openManualSalePopup(
            window.currentDayId,
            targetShift
        );

    };

    shiftBtn.parentElement.appendChild(btn);
}

/******************************************************
 * 🟢 OPEN DAY HISTORY POPUP
 ******************************************************/
async function openDayHistory() {

  const forceRefreshDay =
    localStorage.getItem("forceRefreshClosedDay");

if (forceRefreshDay) {

    console.log(
        "🔄 Force refreshing closed day:",
        forceRefreshDay
    );

    await refreshCurrentDayHistory(forceRefreshDay);

    localStorage.removeItem(
        "forceRefreshClosedDay"
    );
}

    const q = query(
        collection(window.db, "days"),
        where("branch", "==", BRANCH)
    );

    const snap = await getDocs(q);

    let sel = document.getElementById("dayHistoryDateSelect");
    sel.innerHTML = "";

    let days = [];

    snap.forEach(doc => {
    let d = doc.data();
    days.push(d);
});

// 🔥 SORT
days.sort((a, b) => {
    return new Date(b.created_at) - new Date(a.created_at);
});
  
  
// 🔥 AB DROPDOWN BANAO
days.forEach(d => {

  // ✅ OPERATIONAL DATE FIX
let operationalDate = d.shift1?.startMs
    ? new Date(d.shift1.startMs)
    : new Date(d.date);

    let openTime = d.shift1?.startMs 
        ? new Date(d.shift1.startMs).toLocaleTimeString('en-PK', {
    timeZone: 'Asia/Karachi',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
}) 
        : "-";

    let closeTime = d.shift2?.endMs 
        ? new Date(d.shift2.endMs).toLocaleTimeString('en-PK', {
    timeZone: 'Asia/Karachi',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
}) 
        : "-";

sel.innerHTML += `<option>${operationalDate.getFullYear()}-${String(operationalDate.getMonth() + 1).padStart(2, "0")}-${String(operationalDate.getDate()).padStart(2, "0")} (${openTime} → ${closeTime})</option>`;
});

    window._daysData = days;
  // 🔥 SAVE SELECTED CLOSED DAY
const daySelect =
document.getElementById(
    "dayHistoryDateSelect"
);

if (daySelect) {

    daySelect.onchange = () => {

        const index =
            daySelect.selectedIndex;

        const selectedDay =
            window._daysData[index];

        if (selectedDay?.day_id) {

            window.selectedClosedDayId =
                selectedDay.day_id;
        }
    };

    // 🔥 DEFAULT FIRST
    if (window._daysData[0]?.day_id) {

        window.selectedClosedDayId =
            window._daysData[0].day_id;
    }
}

loadDaySummaryFirebase();

addManualSaleButtonToDayHistory();

document.getElementById(
    "dayHistoryDateSelect"
).onchange = () => {

    const index =
        document.getElementById(
            "dayHistoryDateSelect"
        ).selectedIndex;

    const selectedDay =
        window._daysData[index];

    if (selectedDay?.day_id) {

        window.selectedClosedDayId =
            selectedDay.day_id;

    }

    loadDaySummaryFirebase();
};

    showPopup("dayHistoryPopup");
}
async function loadDaySummaryFirebase() {

    const index =
        document.getElementById(
            "dayHistoryDateSelect"
        ).selectedIndex;

    const d =
        window._daysData[index];

    if (!d) return;

    const s1 = d.shift1 || {};
    const s2 = d.shift2 || {};
    const c  = d.combined || {};

    // Visual-only branch/date/operational-time watermark for Day History.
    const dayHistoryBox = document.querySelector("#dayHistoryPopup .popup-box");
    if (dayHistoryBox) {
        const operationalDate = s1.startMs
            ? new Date(s1.startMs)
            : new Date(d.date);
        const dateLabel = Number.isFinite(operationalDate.getTime())
            ? operationalDate.toLocaleDateString("en-PK", {
                timeZone: "Asia/Karachi",
                day: "2-digit",
                month: "short",
                year: "numeric"
            })
            : String(d.date || "DATE");

        const startLabel = s1.startMs
            ? new Date(s1.startMs).toLocaleTimeString("en-PK", {
                timeZone: "Asia/Karachi",
                hour: "2-digit",
                minute: "2-digit",
                hour12: true
            })
            : "--:--";
        const endLabel = s2.endMs
            ? new Date(s2.endMs).toLocaleTimeString("en-PK", {
                timeZone: "Asia/Karachi",
                hour: "2-digit",
                minute: "2-digit",
                hour12: true
            })
            : "--:--";

        dayHistoryBox.dataset.dayHistoryArt =
            String(BRANCH || "RASSON").toUpperCase() +
            "\n" + dateLabel +
            "\n" + startLabel + " – " + endLabel;
    }

    // Load historical table-wise GAME bills for the selected operational day.
    // This is read-only and follows the same checkout-window rules as Shift Snap.
    const selectedDayId = Number(d.day_id);
    const sessionsQuery = query(
        collection(window.db, "sessions"),
        where("branch", "==", BRANCH),
        where("day_id", "==", selectedDayId)
    );
    const sessionsSnap = await getDocs(sessionsQuery);
    const shift1Totals = new Map();
    const shift2Totals = new Map();

    sessionsSnap.forEach(sessionDoc => {
        const session = sessionDoc.data();

        if (session.is_deleted === true || !session.end_time) return;

        const checkoutMs = new Date(session.end_time).getTime();
        if (!Number.isFinite(checkoutMs)) return;

        // Resolve both legacy table IDs and current table names to the
        // visible table name used by Shift Close.
        const rawTableId = String(session.table_id || "").trim();
        const matchedTable = (tables || []).find(table =>
            String(table.name || "").trim() === rawTableId ||
            String(table.id || "").trim() === rawTableId
        );
        const tableName = matchedTable?.name || rawTableId || "Unknown Table";

        // final_amount can represent the customer's remaining payment.
        // Prefer the actual game amount fields, then fall back for legacy sessions.
        const gameAmount = Number(
            session.original_game_amount ??
            session.final_game_amount ??
            session.final_amount ??
            0
        );

        const carriedIntoShift1 =
            session.carry_forward_from_shift2 === true;

        if (
            (checkoutMs >= Number(s1.startMs || 0) &&
             checkoutMs <= Number(s1.endMs || 0)) ||
            carriedIntoShift1
        ) {
            shift1Totals.set(
                tableName,
                (shift1Totals.get(tableName) || 0) + gameAmount
            );
        } else if (
            checkoutMs >= Number(s2.startMs || 0) &&
            checkoutMs <= Number(s2.endMs || 0)
        ) {
            shift2Totals.set(
                tableName,
                (shift2Totals.get(tableName) || 0) + gameAmount
            );
        }
    });

    const makeDayTableTotals = totalsMap => {
        const names = (tables || []).map(table => table.name);
        totalsMap.forEach((value, name) => {
            if (!names.includes(name)) names.push(name);
        });
        return sortGameBillLocations(names.map(name => ({
            table_id: name,
            total: Number(totalsMap.get(name) || 0)
        })));
    };

    const dayShift1TableTotals = makeDayTableTotals(shift1Totals);
    const dayShift2TableTotals = makeDayTableTotals(shift2Totals);

    const shift1BreakdownHost = document.getElementById("dayShift1TableBreakdown");
    const shift2BreakdownHost = document.getElementById("dayShift2TableBreakdown");

    if (shift1BreakdownHost) {
        shift1BreakdownHost.innerHTML = buildShiftTableBreakdownHtml(
            "Shift 1",
            dayShift1TableTotals,
            s1.expenses || 0,
            s1.startMs,
            s1.endMs,
            s1.closeTime
        );
    }

    if (shift2BreakdownHost) {
        shift2BreakdownHost.innerHTML = buildShiftTableBreakdownHtml(
            "Shift 2",
            dayShift2TableTotals,
            s2.expenses || 0,
            s2.startMs,
            s2.endMs,
            s2.closeTime
        );
    }


    // Combined table-wise game bill with separate totals for both shifts.
    const combinedBillHost = document.getElementById("dayCombinedTableBreakdown");
    if (combinedBillHost) {
        const names = [...new Set([
            ...dayShift1TableTotals.map(item => item.table_id),
            ...dayShift2TableTotals.map(item => item.table_id)
        ])];
        const shift1ByName = new Map(dayShift1TableTotals.map(item => [item.table_id, Number(item.total || 0)]));
        const shift2ByName = new Map(dayShift2TableTotals.map(item => [item.table_id, Number(item.total || 0)]));
        const orderedNames = sortGameBillLocations(names.map(name => ({
            table_id: name,
            total: (shift1ByName.get(name) || 0) + (shift2ByName.get(name) || 0)
        })));
        const combinedRows = orderedNames.map(item =>
            '<tr><td style="text-align:center !important">' + getGameBillLocationIcon(item.table_id) + ' ' + item.table_id + '</td><td style="text-align:center !important">' +
            (shift1ByName.get(item.table_id) || 0).toLocaleString('en-PK') + '</td><td style="text-align:center !important">' +
            (shift2ByName.get(item.table_id) || 0).toLocaleString('en-PK') + '</td></tr>'
        ).join('');
        const shift1GrandTotal = dayShift1TableTotals.reduce((sum, item) => sum + Number(item.total || 0), 0);
        const shift2GrandTotal = dayShift2TableTotals.reduce((sum, item) => sum + Number(item.total || 0), 0);
        const shift1Expenses = Number(s1.expenses || 0);
        const shift2Expenses = Number(s2.expenses || 0);
        const shift1NetCash = shift1GrandTotal - shift1Expenses;
        const shift2NetCash = shift2GrandTotal - shift2Expenses;
        combinedBillHost.innerHTML =
            '<section class="day-history-game-breakdown shared-game-bill day-history-combined-bill" data-shift-watermark="SHIFT 1 &amp; SHIFT 2&#10;TABLE WISE GAME BILL">' +
            '<h3>Shift 1 &amp; Shift 2 — Table Wise Game Bill</h3>' +
            '<div class="table-mobile-wrapper"><table class="history-table neon-table day-history-bill-table day-history-combined-bill-table">' +
            '<colgroup><col style="width:33.333%"><col style="width:33.333%"><col style="width:33.333%"></colgroup><thead><tr><th style="text-align:center !important">🔴 Table</th><th style="text-align:center !important">🕐 Shift 1 Bill</th><th style="text-align:center !important">🕑 Shift 2 Bill</th></tr></thead>' +
            '<tbody>' + combinedRows + '</tbody>' +
            '<tfoot>' +
            '<tr class="game-bill-total-row"><th style="text-align:center !important">🏆 Total Game Bill</th><th style="text-align:center !important">' + shift1GrandTotal.toLocaleString('en-PK') +
            '</th><th style="text-align:center !important">' + shift2GrandTotal.toLocaleString('en-PK') + '</th></tr>' +
            '<tr class="game-bill-expense-row"><td style="text-align:center !important">💸 Total Expenses</td><td style="text-align:center !important">− ' + shift1Expenses.toLocaleString('en-PK') +
            '</td><td style="text-align:center !important">− ' + shift2Expenses.toLocaleString('en-PK') + '</td></tr>' +
            '<tr class="game-bill-net-row"><th style="text-align:center !important">💵 Net Cash</th><th style="text-align:center !important">' + shift1NetCash.toLocaleString('en-PK') +
            '</th><th style="text-align:center !important">' + shift2NetCash.toLocaleString('en-PK') + '</th></tr>' +
            '</tfoot>' +
            '</table></div></section>';
    }

    // =====================================================
    // 🔥 SHIFT 1
    // =====================================================

    document.getElementById(
        "dayShift1Body"
    ).innerHTML = `
    <tr>
        <td colspan="7">

            <div class="summary-box">

                <div class="summary-heading">
                    🌞 SHIFT 1
                </div>


                <div class="summary-section-title">
                    🎱 NORMAL SALES
                </div>

                <div class="summary-row">
                    <span>🎮 Game Total</span>
                    <span>${s1.gameTotal || 0}</span>
                </div>

                <div class="summary-row">
                    <span>🍔 Canteen Total</span>
                    <span>${s1.canteenTotal || 0}</span>
                </div>


                <div class="summary-section-title">
                    📝 MANUAL SALES
                </div>

                <div class="summary-row">
                    <span>🎮 Manual Game Total</span>
                    <span>${s1.manualGameTotal || 0}</span>
                </div>

                <div class="summary-row">
                    <span>💰 Manual Game Collection</span>
                    <span>${s1.manualGameCollection || 0}</span>
                </div>

                <div class="summary-row">
                    <span>⚖️ Manual Game Balance</span>
                    <span>${s1.manualGameBalance || 0}</span>
                </div>

                <div class="summary-row">
                    <span>🍔 Manual Canteen Total</span>
                    <span>${s1.manualCanteenTotal || 0}</span>
                </div>

                <div class="summary-row">
                    <span>💰 Manual Canteen Collection</span>
                    <span>${s1.manualCanteenCollection || 0}</span>
                </div>

                <div class="summary-row">
                    <span>⚖️ Manual Canteen Balance</span>
                    <span>${s1.manualCanteenBalance || 0}</span>
                </div>

                <div class="summary-row">
                    <span>📲 Manual EasyPaisa</span>
                    <span>${s1.manualEasyPaisa || 0}</span>
                </div>


                <div class="summary-section-title">
                    💵 COLLECTION
                </div>

                <div class="summary-row">
                    <span>💰 Game Collection</span>
                    <span>${s1.gameCollection || 0}</span>
                </div>

                <div class="summary-row">
                    <span>💵 Advance Collection</span>
                    <span>${s1.advanceCollection || 0}</span>
                </div>

                <div class="summary-row">
                    <span>🧾 Canteen Collection</span>
                    <span>${s1.canteenCollection || 0}</span>
                </div>


                <div class="summary-section-title">
                    📊 OTHER
                </div>

                <div class="summary-row">
                    <span>⚖️ Balance</span>
                    <span>
                        ${
                            Number(s1.gameBalance || 0) +
                            Number(s1.canteenBalance || 0)
                        }
                    </span>
                </div>

                <div class="summary-row">
                    <span>💸 Expenses</span>
                    <span>${s1.expenses || 0}</span>
                </div>

                <div class="summary-row">
                    <span>📲 EasyPaisa</span>
                    <span>${s1.easypaisa || 0}</span>
                </div>

                <div class="summary-row">
                    <span>🎁 Discount</span>
                    <span>${s1.discount || 0}</span>
                </div>

                <div class="summary-row total">
                    <span>💵 Cash</span>
                    <span>${s1.closingCash || 0}</span>
                </div>

            </div>

        </td>
    </tr>
    `;


    // =====================================================
    // 🔥 SHIFT 2
    // =====================================================

    document.getElementById(
        "dayShift2Body"
    ).innerHTML = `
    <tr>
        <td colspan="7">

            <div class="summary-box">

                <div class="summary-heading">
                    🌙 SHIFT 2
                </div>


                <div class="summary-section-title">
                    🎱 NORMAL SALES
                </div>

                <div class="summary-row">
                    <span>🎮 Game Total</span>
                    <span>${s2.gameTotal || 0}</span>
                </div>

                <div class="summary-row">
                    <span>🍔 Canteen Total</span>
                    <span>${s2.canteenTotal || 0}</span>
                </div>


                <div class="summary-section-title">
                    📝 MANUAL SALES
                </div>

                <div class="summary-row">
                    <span>🎮 Manual Game Total</span>
                    <span>${s2.manualGameTotal || 0}</span>
                </div>

                <div class="summary-row">
                    <span>💰 Manual Game Collection</span>
                    <span>${s2.manualGameCollection || 0}</span>
                </div>

                <div class="summary-row">
                    <span>⚖️ Manual Game Balance</span>
                    <span>${s2.manualGameBalance || 0}</span>
                </div>

                <div class="summary-row">
                    <span>🍔 Manual Canteen Total</span>
                    <span>${s2.manualCanteenTotal || 0}</span>
                </div>

                <div class="summary-row">
                    <span>💰 Manual Canteen Collection</span>
                    <span>${s2.manualCanteenCollection || 0}</span>
                </div>

                <div class="summary-row">
                    <span>⚖️ Manual Canteen Balance</span>
                    <span>${s2.manualCanteenBalance || 0}</span>
                </div>

                <div class="summary-row">
                    <span>📲 Manual EasyPaisa</span>
                    <span>${s2.manualEasyPaisa || 0}</span>
                </div>


                <div class="summary-section-title">
                    💵 COLLECTION
                </div>

                <div class="summary-row">
                    <span>💰 Game Collection</span>
                    <span>${s2.gameCollection || 0}</span>
                </div>

                <div class="summary-row">
                    <span>💵 Advance Collection</span>
                    <span>${s2.advanceCollection || 0}</span>
                </div>

                <div class="summary-row">
                    <span>🧾 Canteen Collection</span>
                    <span>${s2.canteenCollection || 0}</span>
                </div>


                <div class="summary-section-title">
                    📊 OTHER
                </div>

                <div class="summary-row">
                    <span>⚖️ Balance</span>
                    <span>
                        ${
                            Number(s2.gameBalance || 0) +
                            Number(s2.canteenBalance || 0)
                        }
                    </span>
                </div>

                <div class="summary-row">
                    <span>💸 Expenses</span>
                    <span>${s2.expenses || 0}</span>
                </div>

                <div class="summary-row">
                    <span>📲 EasyPaisa</span>
                    <span>${s2.easypaisa || 0}</span>
                </div>

                <div class="summary-row">
                    <span>🎁 Discount</span>
                    <span>${s2.discount || 0}</span>
                </div>

                <div class="summary-row total">
                    <span>💵 Cash</span>
                    <span>${s2.closingCash || 0}</span>
                </div>

            </div>

        </td>
    </tr>
    `;


    // =====================================================
    // 🔥 COMBINED
    // =====================================================

    document.getElementById(
        "dayCombinedBody"
    ).innerHTML = `
    <tr>
        <td colspan="7">

            <div class="summary-box">

                <div class="summary-heading">
                    📊 COMBINED — SHIFT 1 + SHIFT 2
                </div>


                <div class="summary-section-title">
                    🎱 NORMAL SALES
                </div>

                <div class="summary-row">
                    <span>🎮 Game Total</span>
                    <span>${c.gameTotal || 0}</span>
                </div>

                <div class="summary-row">
                    <span>🍔 Canteen Total</span>
                    <span>${c.canteenTotal || 0}</span>
                </div>


                <div class="summary-section-title">
                    📝 MANUAL SALES
                </div>

                <div class="summary-row">
                    <span>🎮 Manual Game Total</span>
                    <span>${c.manualGameTotal || 0}</span>
                </div>

                <div class="summary-row">
                    <span>💰 Manual Game Collection</span>
                    <span>${c.manualGameCollection || 0}</span>
                </div>

                <div class="summary-row">
                    <span>⚖️ Manual Game Balance</span>
                    <span>${c.manualGameBalance || 0}</span>
                </div>

                <div class="summary-row">
                    <span>🍔 Manual Canteen Total</span>
                    <span>${c.manualCanteenTotal || 0}</span>
                </div>

                <div class="summary-row">
                    <span>💰 Manual Canteen Collection</span>
                    <span>${c.manualCanteenCollection || 0}</span>
                </div>

                <div class="summary-row">
                    <span>⚖️ Manual Canteen Balance</span>
                    <span>${c.manualCanteenBalance || 0}</span>
                </div>

                <div class="summary-row">
                    <span>📲 Manual EasyPaisa</span>
                    <span>${c.manualEasyPaisa || 0}</span>
                </div>


                <div class="summary-section-title">
                    💵 COLLECTION
                </div>

                <div class="summary-row">
                    <span>💰 Game Collection</span>
                    <span>${c.gameCollection || 0}</span>
                </div>

                <div class="summary-row">
                    <span>💵 Advance Collection</span>
                    <span>${c.advanceCollection || 0}</span>
                </div>

                <div class="summary-row">
                    <span>🧾 Canteen Collection</span>
                    <span>${c.canteenCollection || 0}</span>
                </div>


                <div class="summary-section-title">
                    📊 OTHER
                </div>

                <div class="summary-row">
                    <span>⚖️ Game Balance</span>
                    <span>${c.gameBalance || 0}</span>
                </div>

                <div class="summary-row">
                    <span>⚖️ Canteen Balance</span>
                    <span>${c.canteenBalance || 0}</span>
                </div>

                <div class="summary-row">
                    <span>💸 Expenses</span>
                    <span>${c.expenses || 0}</span>
                </div>

                <div class="summary-row">
                    <span>📲 EasyPaisa</span>
                    <span>${c.easypaisa || 0}</span>
                </div>

                <div class="summary-row">
                    <span>🎁 Discount</span>
                    <span>${c.discount || 0}</span>
                </div>

                <div class="summary-row total">
                    <span>💵 Cash</span>
                    <span>${c.closingCash || 0}</span>
                </div>


                <!-- ============================================= -->
                <!-- ✅ MAIN FIX — PAKISTAN TIMEZONE -->
                <!-- ============================================= -->

                <div class="summary-section-title">
                    📅 DAY / SHIFT TIMING
                </div>

                <div class="summary-row">
                    <span>📅 Date</span>
                    <span>${d.date || "-"}</span>
                </div>

                <div class="summary-row">
                    <span>🕘 Shift 1 Start → Shift 2 End</span>

                    <span>
                        ${
                            s1.startMs
                                ? new Date(
                                    s1.startMs
                                ).toLocaleTimeString(
                                    'en-PK',
                                    {
                                        timeZone:
                                            'Asia/Karachi',
                                        hour:
                                            '2-digit',
                                        minute:
                                            '2-digit',
                                        hour12:
                                            true
                                    }
                                )
                                : "-"
                        }

                        →

                        ${
                            s2.endMs
                                ? new Date(
                                    s2.endMs
                                ).toLocaleTimeString(
                                    'en-PK',
                                    {
                                        timeZone:
                                            'Asia/Karachi',
                                        hour:
                                            '2-digit',
                                        minute:
                                            '2-digit',
                                        hour12:
                                            true
                                    }
                                )
                                : "-"
                        }
                    </span>
                </div>

            </div>

        </td>
    </tr>
`;
    
    // Give each Day History summary its own centered watermark.
    const daySummaryWatermarks = [
        ["dayShift1Body", "SHIFT 1\nSUMMARY"],
        ["dayShift2Body", "SHIFT 2\nSUMMARY"],
        ["dayCombinedBody", "COMBINED\nSUMMARY"]
    ];
    daySummaryWatermarks.forEach(([bodyId, watermark]) => {
        const summaryPanel = document.querySelector("#" + bodyId + " .summary-box");
        if (summaryPanel) summaryPanel.dataset.daySummaryArt = watermark;
    });

    // Keep the old popup-wide watermark empty; each summary panel owns its art.
    const dayHistoryPopupBox = document.querySelector("#dayHistoryPopup .popup-box");
    if (dayHistoryPopupBox) dayHistoryPopupBox.dataset.dayHistoryArt = "";

}

  


function addManualSaleButtonToDayHistory() {

    if (ROLE !== "admin") {
        return;
    }

    const popup =
        document.getElementById(
            "dayHistoryPopup"
        );

    if (!popup) {
        return;
    }

    let btn =
        document.getElementById(
            "manualSaleHistoryBtn"
        );

    if (btn) {
        return;
    }

    btn =
        document.createElement("button");

    btn.id =
        "manualSaleHistoryBtn";

    btn.innerText =
        "+ Manual Sale";

    btn.style.cssText = `
        margin: 10px;
        padding: 10px 18px;
        font-weight: 700;
        cursor: pointer;
        border-radius: 8px;
    `;

    btn.onclick = () => {

        const index =
            document.getElementById(
                "dayHistoryDateSelect"
            ).selectedIndex;

        const selectedDay =
            window._daysData[index];

        if (!selectedDay?.day_id) {

            alert(
                "Please select a Day first ❌"
            );

            return;
        }

        window.selectedClosedDayId =
            selectedDay.day_id;

        openManualSalePopup(
            selectedDay.day_id
        );
    };


    const dateSelect =
        document.getElementById(
            "dayHistoryDateSelect"
        );

    if (dateSelect) {

        dateSelect.parentElement
            .appendChild(btn);

    }
}

/******************************************************
 * 🟢 BUILD DAY SUMMARY (SHIFT 1 + SHIFT 2 + COMBINED)
 ******************************************************/


/******************************************************
 * 🟢 BUILD A SINGLE SUMMARY ROW
 ******************************************************/
function buildDayRow(s) {
    return `
        <tr>
            <td>${s.gameTotal}</td>
            <td>${s.canteenTotal}</td>
            <td>${s.gameCollection}</td>
            <td>${s.canteenCollection}</td>
            <td>${s.gameBalance}</td>
            <td>${s.canteenBalance}</td>
            <td>${s.expenses}</td>
            <td>${s.closingCash}</td>
        </tr>
    `;

}


/******************************************************
 * 🟢 OPEN TABLE HISTORY POPUP
 ******************************************************/
function openTableHistory() {

  if (!window._daysData || window._daysData.length === 0) {
    openDayHistory();

    setTimeout(() => {
        openTableHistory();
    }, 1000);

    return;
}

    let dateSel = document.getElementById("tableHistoryDateSelect");
    dateSel.innerHTML = "";

    // 🔥 Firebase day history use karo
    (window._daysData || []).forEach((d, i) => {

      // ✅ OPERATIONAL DATE FIX
let operationalDate = d.shift1?.startMs
    ? new Date(d.shift1.startMs)
    : new Date(d.date);
    
        let openTime = d.shift1?.startMs 
    ? new Date(d.shift1.startMs).toLocaleTimeString('en-PK', {
    timeZone: 'Asia/Karachi',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
}) 
    : "-";

let closeTime = d.shift2?.endMs 
    ? new Date(d.shift2.endMs).toLocaleTimeString('en-PK', {
    timeZone: 'Asia/Karachi',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
}) 
    : "-";

dateSel.innerHTML += `<option value="${i}">${operationalDate.getFullYear()}-${String(operationalDate.getMonth() + 1).padStart(2, "0")}-${String(operationalDate.getDate()).padStart(2, "0")} (${openTime} → ${closeTime})</option>`;
    });

    let tableSel = document.getElementById("tableHistoryTableSelect");
    const sortedHistoryTables = sortGameBillLocations(
        tables.map(t => ({ table_id: t.name, table: t }))
    );
    tableSel.innerHTML = sortedHistoryTables
        .map(item => `<option value="${item.table.id}">${item.table.name}</option>`)
        .join("");

    document.getElementById("tableHistoryBranch").innerText =
        (BRANCH || "Rasson1").toUpperCase().replace(/([A-Z]+)([0-9]+)/, "$1 $2") +
        "  •  TABLE PERFORMANCE RECORD";

    loadSelectedTableHistory();

    showPopup("tableHistoryPopup");

    document.getElementById("tableHistoryDateSelect").onchange = loadSelectedTableHistory;
    document.getElementById("tableHistoryTableSelect").onchange = loadSelectedTableHistory;
}

/******************************************************
 * 🟢 LOAD SUMMARY FOR SELECTED TABLE
 ******************************************************/
function loadSelectedTableHistory() {

    const tableId =
        document.getElementById("tableHistoryTableSelect").value;

    const t =
        tables.find(x => String(x.id) === String(tableId));

    const dayIndex =
        document.getElementById("tableHistoryDateSelect").selectedIndex;

    if (!t || !window._daysData || dayIndex < 0 || !window._daysData[dayIndex]) {
        return;
    }

    const selectedDay = window._daysData[dayIndex];

    const tableData =
        selectedDay.tables?.find(
            tb => String(tb.table_id) === String(t.name)
        );

    const history =
        Array.isArray(tableData?.history)
            ? [...tableData.history].sort(
                (a, b) => Number(b.checkout || 0) - Number(a.checkout || 0)
            )
            : [];

    document.getElementById("tableHistoryTitle").innerText =
        `History - ${t.name}`;

    const getShiftHistory = (shift) =>
        history.filter(h => Number(h.shiftNumber || 1) === shift);

    const s1 = getShiftHistory(1);
    const s2 = getShiftHistory(2);

    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };

    const count = arr => arr.length;
    const paidAmount = arr =>
        arr.filter(h => h.paid)
            .reduce((sum, h) => sum + Number(h.total || 0), 0);
    const unpaidAmount = arr =>
        arr.filter(h => !h.paid)
            .reduce((sum, h) => sum + Number(h.total || 0), 0);

    setText("tableHistoryShift1Game", count(s1));
    setText("tableHistoryShift2Game", count(s2));

    setText(
        "tableHistoryShift1Guest",
        s1.filter(h => !h.fromBooking).length
    );
    setText(
        "tableHistoryShift2Guest",
        s2.filter(h => !h.fromBooking).length
    );

    setText(
        "tableHistoryShift1Booking",
        s1.filter(h => h.fromBooking).length
    );
    setText(
        "tableHistoryShift2Booking",
        s2.filter(h => h.fromBooking).length
    );

    setText(
        "tableHistoryShift1Paid",
        s1.filter(h => h.paid).length
    );
    setText(
        "tableHistoryShift2Paid",
        s2.filter(h => h.paid).length
    );
    setText(
        "tableHistoryShift1PaidAmount",
        `Rs. ${paidAmount(s1).toLocaleString()}`
    );
    setText(
        "tableHistoryShift2PaidAmount",
        `Rs. ${paidAmount(s2).toLocaleString()}`
    );

    setText(
        "tableHistoryShift1Unpaid",
        s1.filter(h => !h.paid).length
    );
    setText(
        "tableHistoryShift2Unpaid",
        s2.filter(h => !h.paid).length
    );
    setText(
        "tableHistoryShift1UnpaidAmount",
        `Rs. ${unpaidAmount(s1).toLocaleString()}`
    );
    setText(
        "tableHistoryShift2UnpaidAmount",
        `Rs. ${unpaidAmount(s2).toLocaleString()}`
    );

    const body =
        document.getElementById("tableHistoryDetailBody");

    body.innerHTML = "";

    if (history.length === 0) {
        body.innerHTML = `
            <tr>
                <td colspan="12" style="text-align:center;">
                    No history found.
                </td>
            </tr>
        `;
        return;
    }

    history.forEach((h, index) => {

        const totalDisplay =
            h.fromBooking && Number(h.bookingAdvance || 0) > 0
                ? `
                    <div>${h.totalBillAmount || h.total || 0}</div>
                    <small style="color:#00ff9d;">
                        Advance: Rs ${h.bookingAdvance || 0}
                    </small>
                    <br>
                    <small style="color:#ffd700;">
                        Remaining: Rs ${h.remainingPayment || 0}
                    </small>
                  `
                : `${h.total || 0}`;

        body.innerHTML += `
            <tr>
                <td>${index + 1}</td>
                <td>
                    ${formatTime(h.checkin)}
                    ${h.fromBooking
                        ? `
                            <div style="
                                margin-top:4px;
                                display:inline-block;
                                background:#d4af37;
                                color:#000;
                                padding:2px 7px;
                                border-radius:5px;
                                font-size:10px;
                                font-weight:bold;
                            ">BOOKING</div>
                          `
                        : ""}
                </td>
                <td>${formatTime(h.checkout)}</td>
                <td>${formatSeconds(h.playSeconds)}</td>
                <td>${h.rate || 0}</td>
                <td>${h.originalAmount || h.amount || 0}</td>
                <td>${h.discount || 0}</td>
                <td>${h.canteenAmount || 0}</td>
                <td>${totalDisplay}</td>
                <td>
                    ${h.paid
                        ? '<button class="paid-btn" disabled>PAID</button>'
                        : '<button class="unpaid-btn" disabled>UNPAID</button>'}
                </td>
                <td>${h.paid ? '<span style="opacity:0.4;">✓</span>' : '-'}</td>
                <td>${ROLE === "admin" ? "-" : "-"}</td>
            </tr>
        `;
    });
}

/******************************************************
 * 🟢 CALCULATE TABLE SUMMARY FOR SPECIFIC SHIFT
 ******************************************************/
function getTableShiftTotalsFromDay(t, shiftData) {

    if (!shiftData || !shiftData.startMs || !shiftData.endMs) {
        return { time: 0, game: 0, canteen: 0, total: 0 };
    }

    let start = shiftData.startMs;
    let end = shiftData.endMs;

    let total = 0;
    let game = 0;
    let canteen = 0;
    let time = 0;

    t.history.forEach(h => {

        if (h.checkin >= start && h.checkout <= end) {

            total += Number(h.total || 0);
            game += Number(h.amount || 0);
            canteen += Number(h.canteenAmount || 0);
            time += Number(h.playSeconds || 0);
        }
    });

    return { total, game, canteen, time };
}


/******************************************************
 * 🟢 BUILD TABLE HISTORY ROW
 ******************************************************/
function buildTableHistoryRow(t, d) {
    return `
    <tr>
    <td colspan="4">
        <div class="history-box">

            <div class="history-title">
                🎱 ${t.name}
            </div>

            <div class="history-row">
                <span>⏱ Play Time</span>
                <span>${formatSeconds(d.time || 0)}</span>
            </div>

            <div class="history-row">
                <span>🎮 Game</span>
                <span>${d.game || 0}</span>
            </div>

            <div class="history-row">
                <span>🍔 Canteen</span>
                <span>${d.canteen || 0}</span>
            </div>

            <div class="history-row total">
                <span>💵 Total</span>
                <span>${d.total || 0}</span>
            </div>

        </div>
    </td>
    </tr>
    `;
}
/******************************************************
 * TABLE HISTORY PAGINATION (FINAL FIX)
 ******************************************************/

let historyPage = 1;
let historyPerPage = 100;


function renderHistoryPage() {

    let tableId = document.getElementById("tableHistoryTableSelect").value;
    let t = tables.find(x => String(x.id) === String(tableId));

    let body = document.getElementById("historyTableBody");
    body.innerHTML = "";

    if (!t || t.history.length === 0) {
        body.innerHTML = "<tr><td colspan='9'>No history found.</td></tr>";
        return;
    }

    let start = (historyPage - 1) * historyPerPage;
    let end = start + historyPerPage;

let selectedShift =
    document.getElementById("tableHistoryShiftSelect").value;

let history = [...t.history];

if (selectedShift === "1") {
    history = history.filter(h => Number(h.shiftNumber) === 1);
}
else if (selectedShift === "2") {
    history = history.filter(h => Number(h.shiftNumber) === 2);
}

// Combined = sab records

let pageRows = history.slice(start, end);

    pageRows.forEach((h, index) => {
        body.innerHTML += `
            <tr>
                <td>${start + index + 1}</td>
                <td>${formatTime(h.checkin)}</td>
                <td>${formatTime(h.checkout)}</td>
                <td>${formatSeconds(h.playSeconds)}</td>
                <td>${h.rate}</td>
                <td>${h.amount}</td>
                <td>${h.canteenAmount}</td>
                <td>${h.total}</td>
<td>
${h.paid
    ? `<button class="paid-btn" disabled>PAID</button>`
    : `<button class="unpaid-btn" onclick="openBillFromHistory('${tableId}', ${t.history.indexOf(h)})">UNPAID</button>`
}
</td>


            </tr>
        `;
    });
}

/******************************************************
 * 🟢 RESTORE TIMERS ON PAGE LOAD
 ******************************************************/
function restoreTimers() {

    tables.forEach(t => {

        if (t.isRunning) {
            runTimer(t.id);
        }

        updateDisplay(t.id);
        if (t.isRunning) {
    updateButtons(t.id, "running");
}
else if (t.afterCheckout) {
    updateButtons(t.id, "afterCheckout");   // ✅ FIX
}
else {
    updateButtons(t.id, "idle");
}
    });
}

// ===============================================
// AUTO SYNC OFFLINE QUEUE EVERY 5 SEC
// ===============================================



// ✅ FIX: HTML BUTTON ACCESS
window.checkIn = checkIn;
window.checkOut = checkOut;
window.setBookedTime = setBookedTime;
window.openHistory = openHistory;
window.editTable = editTable;
window.deleteTableOpen = deleteTableOpen;
window.openCanteen = openCanteen;
window.openTableShift = openTableShift;
window.showBill = showBill;
window.handleRateChange = handleRateChange;
// 🔥 ADD THIS
window.addItem = addItem;
window.removeItem = removeItem;
window.openBillFromHistory = openBillFromHistory;
window.softDeleteSession = softDeleteSession;


//thernal bill print 
function printThermalBill(id, historyData = null, existingWindow = null) {

    let t = tables.find(x => String(x.id) === String(id));
    let h = historyData;
    if (!t) return;

    let academy = "Rasson Snooker Academy";
    let branch = BRANCH || "rasson1";

    let checkin = h ? formatTime(h.checkin) : (t.checkinTime ? formatTime(t.checkinTime) : "--");
    let checkout = h ? formatTime(h.checkout) : (t.checkoutTime ? formatTime(t.checkoutTime) : "--");
    let playtime = h ? formatSeconds(h.playSeconds) : formatSeconds(t.finalSeconds || t.playSeconds);

    let originalAmount =
Number(
h
? (h.originalAmount || h.amount)
: (t.finalAmount || t.liveAmount)
) || 0;

let discount =
Number(
h
? (h.discount || 0)
: (t.discount || 0)
);

let gameAmount =
originalAmount - discount;

    let itemsSource = h ? h.canteenItems : t.canteenItems;

    let canteenHTML = "";
    let canteenTotal = 0;

    Object.values(itemsSource || {}).forEach(item => {

        let qty = Number(item.qty) || 0;
        let price = Number(item.price) || 0;
        let total = qty * price;

        canteenTotal += total;

        canteenHTML += `
        <div class="row">
            <span>${item.name} x${qty}</span>
            <span>Rs ${total}</span>
        </div>`;
    });

    if (!canteenHTML) {
        canteenHTML = `<div class="center">No items</div>`;
    }

    let finalTotal = gameAmount + canteenTotal;

let win = existingWindow;

if (!win) {
    win = window.open("", "_blank", "width=300,height=600");
}

if (!win) {
    alert("Print popup blocked ❌\nBrowser mein popups allow karo.");
    console.error("❌ printThermalBill: window.open() returned null");
    return;
}

win.document.open();

win.document.write(`
<html>
<head>
<style>
body {
    font-family: monospace;
    width: 260px;
    margin:auto;
    text-align:center;
}

.line {
    border-top:1px dashed #000;
    margin:6px 0;
}

.row {
    display:flex;
    justify-content:space-between;
}

.big {
    font-size:16px;
    font-weight:bold;
}

.logo {
    width:100px;
    margin-bottom:5px;
}
</style>
</head>

<body>

<img src="${window.location.origin}/assets/bill-logo.png" class="logo">

<div class="big">${academy.toUpperCase()}</div>
<div>${branch.toUpperCase()}</div>

<div class="line"></div>

<div class="row"><span>Table</span><span>${t.name}</span></div>
<div class="row"><span>In</span><span>${checkin}</span></div>
<div class="row"><span>Out</span><span>${checkout}</span></div>
<div class="row"><span>Time</span><span>${playtime}</span></div>
<div class="row">
<span>Play Type</span>
<span>${h ? (h.playType || 'Frame') : (t.selectedPlayType || t.playType || 'frame')}</span>
</div>

<div class="row">
<span>Rate</span>
<span>Rs ${h ? (h.rate || 0) : (t.selectedRate || 0)}</span>
</div>

<div class="line"></div>

<div class="big">GAME</div>

<div>Original: Rs ${originalAmount}</div>

<div>Discount: Rs ${discount}</div>

<div>Final: Rs ${gameAmount}</div>

<div class="line"></div>

<div class="big">CANTEEN</div>

${canteenHTML}

<div class="line"></div>

<div class="big">TOTAL</div>
<div class="big">Rs ${finalTotal}</div>

<div class="line"></div>

<img src="${window.location.origin}/assets/QR-bill.png" width="90">
<br>
Scan & Pay

<div class="line"></div>

<div>Thanks ❤️</div>

<script>
window.onload = function () {

    setTimeout(() => {
        window.print();
    }, 300);

};
</script>

</body>
</html>
`);

    win.document.close();
}

// 👥 SAVE PLAYER NAMES IN RUNNING SESSION
window.savePlayerNames = async function(tableId) {

    const t = tables.find(x => String(x.id) === String(tableId));
    if (!t) return;

    const p1Input = document.getElementById(`player1-${tableId}`);
    const p2Input = document.getElementById(`player2-${tableId}`);

    const player1 = p1Input ? p1Input.value.trim() : "";
    const player2 = p2Input ? p2Input.value.trim() : "";

    // local state update
    t.player1 = player1;
    t.player2 = player2;

    // sirf running session mein Firebase update
    if (!t.isRunning) return;

    try {

        const q = query(
            collection(window.db, "sessions"),
            where("branch", "==", BRANCH),
            where("table_id", "==", t.name),
            where("end_time", "==", null)
        );

        const snap = await getDocs(q);

        if (snap.empty) {
            console.log("⚠️ Running session not found for player names:", t.name);
            return;
        }

        for (const docSnap of snap.docs) {

            await updateDoc(docSnap.ref, {
                player1_name: player1,
                player2_name: player2
            });

        }

        console.log("👥 PLAYER NAMES SAVED:", t.name, player1, player2);

    } catch (err) {

        console.error("❌ PLAYER NAME SAVE ERROR:", err);

    }
};



async function restoreRunningTables() {

    const q = query(
        collection(window.db, "sessions"),
        where("branch", "==", BRANCH),
        where("end_time", "==", null)
    );

    const snap = await getDocs(q);

    snap.forEach(docSnap => {

        const s = docSnap.data();

        let t = tables.find(x => x.name === s.table_id);
        if (!t) return;

let start = new Date(s.start_time).getTime();

// 🔥 CARRY FORWARD / LONG RUNNING SESSION
// Session Firebase mein active hai to restore hogi.
// 12-hour limit nahi hogi.

if (!start || Number.isNaN(start)) {
    console.warn("⚠️ INVALID SESSION START:", s);
    return;
}

t.isRunning = true;
t.checkinTime = start;
t.activeSessionId = docSnap.id;
t.bookedDurationSeconds = Number(s.booked_duration_seconds) || null;
t.bookedEndTime = s.booked_end_time ? new Date(s.booked_end_time).getTime() : null;
t._oneMinuteAnnounced = !!s.one_minute_announced;
t._thirtySecondPopupOpened = !!s.thirty_second_popup_opened;

// 👥 RESTORE PLAYER NAMES FROM SESSION
t.player1 = s.player1_name || "";
t.player2 = s.player2_name || "";

// 🔥 IMPORTANT RESET
t.afterCheckout = false;

runTimer(t.id);
    });

    renderTables();
}



function listenRunningSessionsRealtime() {


    const q = query(
    collection(window.db, "sessions"),
    where("branch", "==", BRANCH),
    where("end_time", "==", null),
    where("is_deleted", "==", false)
);

    onSnapshot(q, (snapshot) => {

        // 🔄 reset all tables first
        let activeTables = new Set();

snapshot.forEach(docSnap => {
    const s = docSnap.data();
    activeTables.add(s.table_id);
});

tables.forEach(t => {

    if (t.afterCheckout) return;

    if (activeTables.has(t.name)) {
        t.isRunning = true;
    } else {
        t.isRunning = false;
    }

});
        snapshot.forEach(docSnap => {

            const s = docSnap.data();

            let t = tables.find(x => x.name === s.table_id);
            if (!t) return;

let start = new Date(s.start_time).getTime();

// 🔥 LONG RUNNING / CARRY-FORWARD SESSION
// Firebase mein end_time null hai to session active hai.

if (!start || Number.isNaN(start)) {
    console.warn("⚠️ INVALID RUNNING SESSION:", s);
    return;
}

            // ❌ AGAR CHECKOUT HO CHUKA HAI TO IGNORE
if (t.afterCheckout) return;

t.isRunning = true;
t.checkinTime = start;
t.activeSessionId = docSnap.id;
t.bookedDurationSeconds = Number(s.booked_duration_seconds) || null;
t.bookedEndTime = s.booked_end_time ? new Date(s.booked_end_time).getTime() : null;
t._oneMinuteAnnounced = !!s.one_minute_announced;
t._thirtySecondPopupOpened = !!s.thirty_second_popup_opened;

// 👥 REALTIME PLAYER NAMES
t.player1 = s.player1_name || "";
t.player2 = s.player2_name || "";

runTimer(t.id);
        });

        renderTables();

// 🔥 FORCE STATE FROM SESSIONS
setTimeout(() => {

    tables.forEach(t => {

        // 🔥 AGAR SESSION ACTIVE HAI → FORCE RUNNING
        if (activeTables.has(t.name)) {
    t.isRunning = true;
} else {
    t.isRunning = false;
}

        updateDisplay(t.id);

        if (t.afterCheckout) {
            updateButtons(t.id, "afterCheckout");
        }
        else if (t.isRunning) {
            updateButtons(t.id, "running");
        }
        else {
            updateButtons(t.id, "idle");
        }

    });

}, 100);

}); // ✅ YE MISSING THA
}


// 🔥 REALTIME HISTORY SYNC
function listenHistoryRealtime(forceRestart = false) {

    if (forceRestart && historyUnsubscribe) {
        historyUnsubscribe();
        historyUnsubscribe = null;
    }

    if (historyUnsubscribe) {
        return;
    }

    const q = query(
        collection(window.db, "sessions"),
        where("branch", "==", BRANCH),
        where("day_id", "==", Number(window.currentDayId))
    );

    historyUnsubscribe = onSnapshot(q, async (snapshot) => {

        console.log(
            "🔥 HISTORY REALTIME UPDATE:",
            snapshot.size,
            "current-day sessions"
        );

        // 🔥 REBUILD HISTORY USING THE SNAPSHOT WE ALREADY RECEIVED.
        // This prevents a duplicate getDocs() read on every session update.
        await rebuildHistoryFromSessions(snapshot);

        // 🔥 REFRESH UI
        renderTables();

        // 🔥 AGAR HISTORY POPUP OPEN HAI
        const popup =
            document.getElementById("historyPopup");

        if (
            popup &&
            !popup.classList.contains("hidden")
        ) {

            const title =
                document.getElementById("historyTableTitle")
                ?.innerText || "";

            const tableName =
                title.replace("History - ", "").trim();

            const table =
                tables.find(t => t.name === tableName);

            if (table) {
                openHistory(table.id);
            }
        }

    });

}


function printShiftThermal(title, data, s1 = {}, s2 = {}) {

    if (!data) {
        alert("No data to print ❌");
        return;
    }

    let win = window.open("", "_blank", "width=300,height=600");

    if (!win) {
        alert("Popup blocked ❌");
        return;
    }

    let html = `
    <html>
    <head>
        <title>Print</title>
        <style>
            body { font-family: monospace; width: 250px; margin:auto; }
            .center { text-align:center; }
            .row { display:flex; justify-content:space-between; }
            hr { border:1px dashed #000; }
            .small { font-size:12px; }
        </style>
    </head>
    <body>

        <div class="center">
            <h3>${title}</h3>
            <small>${BRANCH}</small>
        </div>

        <hr>

        <div>
            <b>Shift 1</b><br>
            <span class="small">
                ${s1.openTime || "-"} <br>
                → ${s1.closeTime || "-"}
            </span>
        </div>

        <hr>

        <div>
            <b>Shift 2</b><br>
            <span class="small">
                ${s2.openTime || "-"} <br>
                → ${s2.closeTime || "-"}
            </span>
        </div>

        <hr>

        <div class="row"><span>Game Total</span><span>${data.gameTotal || 0}</span></div>
        <div class="row"><span>Canteen</span><span>${data.canteenTotal || 0}</span></div>

        <hr>

        <div class="row"><span>Game Collection</span><span>${data.gameCollection || 0}</span></div>
        <div class="row"><span>Canteen Collection</span><span>${data.canteenCollection || 0}</span></div>

        <hr>

        <div class="row"><span>Expenses</span><span>${data.expenses || 0}</span></div>

        <hr>

        <div class="row"><b>Closing Cash</b><b>${data.closingCash || 0}</b></div>

        <hr>

        <div class="center">
          ${new Date().toLocaleString('en-PK', {
    timeZone: 'Asia/Karachi'
})}
        </div>

    </body>
    </html>
    `;

    win.document.open();
    win.document.write(html);
    win.document.close();

    let checkReady = setInterval(() => {
        if (win.document.readyState === "complete") {
            clearInterval(checkReady);

            win.focus();

            setTimeout(() => {
            
                win.print();
            
                setTimeout(() => {
                    win.close();
                }, 800);
            
            }, 300);
        }
    }, 50);
}

/// day history thermal print

function printDayHistoryThermal(d) {

    let s1 = d.shift1 || {};
    let s2 = d.shift2 || {};
    let c = d.combined || {};

    let openTime = s1.startMs 
        ? new Date(s1.startMs).toLocaleTimeString('en-PK', {
    timeZone: 'Asia/Karachi',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
}) 
        : "-";

    let closeTime = s2.endMs 
        ? new Date(s2.endMs).toLocaleTimeString('en-PK', {
    timeZone: 'Asia/Karachi',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
}) 
        : "-";

    let win = window.open("", "_blank", "width=300,height=600");

    let html = `
    <html>
    <head>
        <style>
            body { 
                font-family: monospace; 
                width: 250px; 
                margin:auto; 
                text-align:center;
            }
            .row { text-align:center; margin:3px 0; }
.line { border-top:1px dashed #000; margin:6px 0; }
.big { font-size:16px; font-weight:bold; }
            hr { border:1px dashed #000; }
        </style>
    </head>
    <body>

    <div class="big">DAY HISTORY</div>
    <div>${BRANCH.toUpperCase()}</div>

    <hr>

    <div>
        ${d.date}<br>
        (${openTime} → ${closeTime})
    </div>

    <hr>

<b>Shift 1</b>
<div class="row">
    <span>${s1.startMs ? new Date(s1.startMs).toLocaleTimeString('en-PK',{timeZone:'Asia/Karachi',hour:'2-digit',minute:'2-digit',hour12:true}) : "-"}</span>
    <span>To</span>
    <span>${s1.endMs ? new Date(s1.endMs).toLocaleTimeString('en-PK',{timeZone:'Asia/Karachi',hour:'2-digit',minute:'2-digit',hour12:true}) : "-"}</span>
</div>
<div class="row">Game : Rs ${s1.gameTotal || 0}</div>
<div class="row">Canteen : Rs ${s1.canteenTotal || 0}</div>
<div class="row">Game Collection : Rs ${s1.gameCollection || 0}</div>
<div class="row">Advance Collection : Rs ${s1.advanceCollection || 0}</div>
<div class="row">Canteen Collection : Rs ${s1.canteenCollection || 0}</div>
<div class="row">Balance : Rs ${(s1.gameBalance || 0)+(s1.canteenBalance || 0)}</div>
<div class="row">Expenses : Rs ${s1.expenses || 0}</div>
<div class="row">EasyPaisa : Rs ${s1.easypaisa || 0}</div>

<div class="row">Discount : Rs ${s1.discount || 0}</div>

<div class="row"><b>Cash</b><b>Rs ${s1.closingCash || 0}</b></div>

<hr>

<b>Shift 2</b>
<div class="row">
    <span>${s2.startMs ? new Date(s2.startMs).toLocaleTimeString('en-PK',{timeZone:'Asia/Karachi',hour:'2-digit',minute:'2-digit',hour12:true}) : "-"}</span>
    <span>To</span>
    <span>${s2.endMs ? new Date(s2.endMs).toLocaleTimeString('en-PK',{timeZone:'Asia/Karachi',hour:'2-digit',minute:'2-digit',hour12:true}) : "-"}</span>
</div>
<div class="row">Game : Rs ${s2.gameTotal || 0}</div>
<div class="row">Canteen : Rs ${s2.canteenTotal || 0}</div>
<div class="row">Game Collection : Rs ${s2.gameCollection || 0}</div>
<div class="row">Advance Collection : Rs ${s2.advanceCollection || 0}</div>
<div class="row">Canteen Collection : Rs ${s2.canteenCollection || 0}</div>
<div class="row">Balance : Rs ${(s2.gameBalance || 0)+(s2.canteenBalance || 0)}</div>
<div class="row">Expenses : Rs ${s2.expenses || 0}</div>
<div class="row">EasyPaisa : Rs ${s2.easypaisa || 0}</div>

<div class="row">Discount : Rs ${s2.discount || 0}</div>

<div class="row"><b>Cash</b><b>Rs ${s2.closingCash || 0}</b></div>

<hr>

<b>Combined</b>
<div class="row">
    <span>${s1.startMs ? new Date(s1.startMs).toLocaleTimeString('en-PK',{timeZone:'Asia/Karachi',hour:'2-digit',minute:'2-digit',hour12:true}) : "-"}</span>
    <span>To</span>
    <span>${s2.endMs ? new Date(s2.endMs).toLocaleTimeString('en-PK',{timeZone:'Asia/Karachi',hour:'2-digit',minute:'2-digit',hour12:true}) : "-"}</span>
</div>
<div class="row"><span>Game : Rs ${c.gameTotal || 0}</div>
<div class="row"><span>Canteen : Rs ${c.canteenTotal || 0}</div>
<div class="row"><span>Collection : Rs ${(c.gameCollection||0)+(c.canteenCollection||0)}</div>
<div class="row"><span>Advance Collection : Rs ${c.advanceCollection || 0}</div>
<div class="row"><span>Balance : Rs ${(c.gameBalance||0)+(c.canteenBalance||0)}</div>
<div class="row"><span>Expenses : Rs ${c.expenses || 0}</div>
<div class="row"><span>EasyPaisa : Rs ${c.easypaisa || 0}</div>

<div class="row"><span>Discount : Rs ${c.discount || 0}</div>

<hr>

<div class="line"></div>
<div class="big">FINAL CASH<br>Rs ${c.closingCash || 0}</div>
<div class="line"></div>

    <hr>

    <div>${new Date().toLocaleString('en-PK', {
    timeZone: 'Asia/Karachi'
})}</div>

    </body>
    </html>
    `;

    win.document.open();
    win.document.write(html);
    win.document.close();

    setTimeout(() => {
    
        win.print();
    
        setTimeout(() => {
            win.close();
        }, 800);
    
    }, 300);
}

/// table history thermal print

function printTableHistoryThermal() {

    let tableId = document.getElementById("tableHistoryTableSelect").value;
    let t = tables.find(x => String(x.id) === String(tableId));

    let dayIndex = document.getElementById("tableHistoryDateSelect").selectedIndex;
    let d = window._daysData[dayIndex];

    if (!t || !d) {
        alert("No data found ❌");
        return;
    }

    let tableData = d.tables?.find(tb => tb.table_id === t.name);

    let total = 0;
    let game = 0;
    let canteen = 0;
    let time = 0;

    (tableData?.history || []).forEach(h => {
        total += Number(h.total || 0);
        game += Number(h.amount || 0);
        canteen += Number(h.canteenAmount || 0);
        time += Number(h.playSeconds || 0);
    });

    let win = window.open("", "_blank", "width=300,height=600");

    let html = `
    <html>
    <head>
        <style>
            body { 
                font-family: monospace; 
                width: 250px; 
                margin:auto; 
                text-align:center;
            }
            .line { border-top:1px dashed #000; margin:6px 0; }
            .big { font-size:18px; font-weight:bold; }
        </style>
    </head>
    <body>

    <div class="big">TABLE HISTORY</div>
    <div>${BRANCH.toUpperCase()}</div>

    <div class="line"></div>

    <div>
        ${t.name}<br>
        ${d.date}
    </div>

    <div class="line"></div>

    <div>Play Time : ${formatSeconds(time)}</div>
    <div>Game : Rs ${game}</div>
    <div>Canteen : Rs ${canteen}</div>

    <div class="line"></div>

    <div class="big">TOTAL<br>Rs ${total}</div>

    <div class="line"></div>

    <div>
        ${new Date().toLocaleString('en-PK', {
            timeZone: 'Asia/Karachi'
        })}
    </div>

    </body>
    </html>
    `;

    win.document.write(html);
    win.document.close();

      setTimeout(() => {
      
          win.print();
      
          setTimeout(() => {
              win.close();
          }, 800);
      
      }, 300);
}

async function rebuildHistoryFromSessions(preloadedSnapshot = null) {

    // 🔥 Always use the latest operational day before rebuilding history
    if (!window.currentDayId) {
        await initCurrentDay();
    }

    if (!window.currentDayId) {
        console.warn("⛔ HISTORY ABORTED: currentDayId missing");
        return;
    }

    const q = query(
        collection(window.db, "sessions"),
        where("branch", "==", BRANCH),
        where("day_id", "==", Number(window.currentDayId))
    );

    const snap = preloadedSnapshot || await getDocs(q);

    // 🔥 RESET ALL HISTORY
    tables.forEach(t => t.history = []);

    snap.forEach(docSnap => {

        const s = docSnap.data();
      const sessionDocId = docSnap.id;
      // 🔥 skip deleted
if (s.is_deleted === true) {
    return;
}

        console.log("🔥 SESSION:", s);

        // ❌ ignore running sessions
        if (!s.end_time) return;

        const currentDayId = String(window.currentDayId || "").trim();
        const sessionDayId = String(s.day_id || "").trim();

// ✅ STRICT CURRENT DAY FILTER
// Sirf current open day ke sessions allow honge.
// Missing day_id aur kisi doosre day ke sessions reject honge.

if (!currentDayId) {
    console.warn("⛔ CURRENT DAY ID MISSING");
    return;
}

if (!sessionDayId || sessionDayId !== currentDayId) {
    return;
}

        let t = tables.find(x => x.name === s.table_id);
      
        if (!t) {
            console.log("⛔ TABLE NOT FOUND:", s.table_id);
            return;
        }


        // ==========================================
// DUPLICATE HISTORY PROTECTION
// ==========================================

const alreadyExists = t.history.some(h =>
    String(h.sessionId) === String(sessionDocId)
);

if (alreadyExists) {
    console.warn(
        "⚠️ DUPLICATE SESSION SKIPPED:",
        sessionDocId,
        t.name
    );
    return;
}
      console.log(
    "SESSION SHIFT:",
    s.table_id,
    s.shift_number,
    s.start_time,
    s.end_time
);

        t.history.push({
            sessionId: sessionDocId,

            dayId: Number(s.day_id || 0),
            postShift2Close: s.post_shift2_close === true,
            carryForwardFromShift2: s.carry_forward_from_shift2 === true,

            shiftNumber: Number(s.shift_number || 1),

            checkin: new Date(s.start_time).getTime(),
            checkout: new Date(s.end_time).getTime(),

            playSeconds: s.final_seconds || 0,
            originalAmount:
s.original_game_amount ||
s.final_amount ||
0,

discount:
s.discount || 0,

amount:
s.final_game_amount ||
s.final_amount ||
0,

            canteenAmount: s.canteen_total || 0,

            total:
    Number(
        s.total_bill_amount ??
        (
            Number(s.final_game_amount || s.final_amount || 0)
            +
            Number(s.canteen_total || 0)
        )
    ),

            paid: s.paid === true,

            paidTime: s.paid_time
                ? new Date(s.paid_time).getTime()
                : null,

          bookingAdvance:
    Number(s.booking_advance || 0),

          bookingAdvancePaymentStatus:
    s.booking_advance_payment_status || "unpaid",

bookingAdvancePaidAt:
    s.booking_advance_paid_at
        ? new Date(s.booking_advance_paid_at).getTime()
        : null,

remainingPayment:
    Number(
        s.remaining_payment ??
        Math.max(
            0,
            (
                Number(s.final_game_amount || s.final_amount || 0)
                +
                Number(s.canteen_total || 0)
            )
            -
            Number(s.booking_advance || 0)
        )
    ),

totalBillAmount:
    Number(
        s.total_bill_amount ??
        (
            Number(s.final_game_amount || s.final_amount || 0)
            +
            Number(s.canteen_total || 0)
        )
    ),

fromBooking:
    s.from_booking === true ||
    !!s.booking_id,

rate:
    s.selected_rate ||
    (
        s.play_type === "century"
            ? s.century_rate
            : s.frame_rate
    ),

playType:
    s.selected_play_type ||
    s.play_type ||
    "frame",

canteenItems: s.canteen_items || {}
        });

      console.log(
    "HISTORY SHIFT:",
    t.name,
    Number(s.shift_number || 1)
);

        console.log("✅ HISTORY PUSHED:", t.name);

    });

    console.log("🔥 ONLY TODAY HISTORY LOADED");
}

// 🔥 LOAD ALL HISTORY FOR DAY RECALC
async function rebuildSpecificDayHistory(dayId) {

    if (!dayId) {
        console.warn("⛔ SPECIFIC DAY HISTORY ABORTED: dayId missing");
        return;
    }

    const q = query(
        collection(window.db, "sessions"),
        where("branch", "==", BRANCH),
        where("day_id", "==", Number(dayId))
    );

    const snap = await getDocs(q);

    // 🔥 RESET
    tables.forEach(t => t.history = []);

    snap.forEach(docSnap => {
      

        const s = docSnap.data();
        const sessionDocId = docSnap.id;
      

        // 🔥 SKIP DELETED
        if (s.is_deleted === true) return;

        // 🔥 SKIP RUNNING
        if (!s.end_time) return;

        // 🔥 IMPORTANT
        if (String(s.day_id) !== String(dayId)) return;

        let t = tables.find(x => x.name === s.table_id);

        if (!t) return;

      t.history.push({
          sessionId: docSnap.id,
      
          shiftNumber: Number(s.shift_number || 1),
      
          checkin: new Date(s.start_time).getTime(),
          checkout: new Date(s.end_time).getTime(),

            playSeconds: s.final_seconds || 0,
            originalAmount:
s.original_game_amount ||
s.final_amount ||
0,

discount:
s.discount || 0,

amount:
s.final_game_amount ||
s.final_amount ||
0,

            canteenAmount: s.canteen_total || 0,

total:
    Number(
        s.total_bill_amount ??
        (
            Number(s.final_game_amount || s.final_amount || 0)
            +
            Number(s.canteen_total || 0)
        )
    ),

            paid: s.paid === true,

            paidTime: s.paid_time
                ? new Date(s.paid_time).getTime()
                : null,

          bookingAdvance:
    Number(s.booking_advance || 0),

          bookingAdvancePaymentStatus:
    s.booking_advance_payment_status || "unpaid",

bookingAdvancePaidAt:
    s.booking_advance_paid_at
        ? new Date(s.booking_advance_paid_at).getTime()
        : null,

remainingPayment:
    Number(
        s.remaining_payment ??
        Math.max(
            0,
            (
                Number(s.final_game_amount || s.final_amount || 0)
                +
                Number(s.canteen_total || 0)
            )
            -
            Number(s.booking_advance || 0)
        )
    ),

totalBillAmount:
    Number(
        s.total_bill_amount ??
        (
            Number(s.final_game_amount || s.final_amount || 0)
            +
            Number(s.canteen_total || 0)
        )
    ),

fromBooking:
    s.from_booking === true ||
    !!s.booking_id,

rate:
    s.selected_rate ||
    (
        s.play_type === "century"
        ? s.century_rate
        : s.frame_rate
    ),

playType:
    s.selected_play_type ||
    s.play_type ||
    "frame",

            canteenItems: s.canteen_items || {}
        });

    });

    console.log("✅ SPECIFIC DAY HISTORY LOADED:", dayId);
}


/******************************************************
 * SOFT DELETE SESSION
 ******************************************************/
/******************************************************
 * SOFT DELETE SESSION — EXACT FIRESTORE DOC
 ******************************************************/
async function softDeleteSession(tableId, historyIndex) {

    if (ROLE !== "admin") {
        alert("Only admin can delete ❌");
        return false;
    }

    const t = tables.find(
        x => String(x.id) === String(tableId)
    );

    if (!t) {
        console.error("❌ Table not found:", tableId);
        return false;
    }

    const h = t.history[historyIndex];

    if (!h) {
        console.error("❌ History not found:", historyIndex);
        return false;
    }

    // 🔥 EXACT FIRESTORE SESSION DOCUMENT ID
    const sessionId = h.sessionId;

    console.log("🔥 DELETE HISTORY:", h);
    console.log("🔥 EXACT SESSION ID:", sessionId);

    if (!sessionId) {
        console.error("❌ sessionId missing from history:", h);
        alert("Session ID not found ❌");
        return false;
    }

    try {

        // 🔥 NO QUERY
        // 🔥 NO TIME MATCHING
        // 🔥 DIRECT EXACT DOCUMENT
        const sessionRef = doc(
            window.db,
            "sessions",
            sessionId
        );

        await updateDoc(sessionRef, {
            is_deleted: true,
            deleted_at: new Date().toISOString(),
            deleted_by: ROLE
        });

        console.log(
            "✅ EXACT SESSION SOFT DELETED:",
            sessionId
        );

        // 🔥 REMOVE FROM LOCAL HISTORY
        t.history.splice(historyIndex, 1);

        return true;

    } catch (err) {

        console.error(
            "❌ SOFT DELETE FAILED:",
            sessionId,
            err
        );

        alert("Delete failed ❌");
        return false;
    }
}
//fix deployment issues
