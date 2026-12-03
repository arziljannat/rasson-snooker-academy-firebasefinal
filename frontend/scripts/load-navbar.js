
console.log("LOAD-NAVBAR JS LOADED");


let lastBookingIds = new Set();

document.addEventListener("DOMContentLoaded", () => {
    fetch("../html/navbar.html")
        .then(res => res.text())
        .then(html => {
            document.body.insertAdjacentHTML("afterbegin", html);
            initializeNavbar();
        });
});

function initializeNavbar() {

    let role = (sessionStorage.getItem("role") || "").trim().toLowerCase();
    let branch = sessionStorage.getItem("branch");

    if (!branch) {
        console.error("No branch → redirect login");
        window.location.href = "../index.html";
        return;
    }

    console.log("CURRENT BRANCH:", branch);

    let sel = document.getElementById("branchSelect");

    // ✅ SET BRANCH (SAFE MATCH)
    if (branch && sel) {
        const options = Array.from(sel.options);

        let match = options.find(opt =>
            opt.value.replace(/\s+/g, "").toLowerCase() === branch.toLowerCase()
        );

        if (match) {
            sel.value = match.value;
        } else {
            console.warn("Branch not found in dropdown:", branch);
        }
    }

    // ✅ BRANCH CHANGE
    if (sel) {
        sel.addEventListener("change", () => {

            const selected = sel.value.replace(/\s+/g, "").trim();

            console.log("NEW SELECTED BRANCH:", selected);

            if (!selected) {
                alert("Invalid branch");
                return;
            }

            sessionStorage.setItem("branch", selected);
            location.reload();
        });
    }

    // ✅ STAFF RESTRICTION
    if (role === "staff") {
        setTimeout(() => {
            document.querySelectorAll(".admin-only").forEach(el => {
                el.style.display = "none";
            });
        }, 300);
    }

    // ✅ NAV BUTTON ICONS — run after navbar.html is inserted into the page
    const navIconPaths = {
        overview: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>',
        dashboard: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
        tables: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 4v5m8-5v5M8 20v-4m8 4v-4"/>',
        bookings: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m4 4 2 2 4-4"/>',
        expenses: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>',
        easypaisa: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M10 6h4m-4 12h4"/>',
        customers: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 8v6m-3-3h6"/>',
        inventory: '<path d="m4 7 8-4 8 4-8 4-8-4Z"/><path d="M4 7v10l8 4 8-4V7M12 11v10"/>',
        reports: '<path d="M4 19V5M4 19h17"/><path d="M8 15v-4M13 15V7M18 15v-7"/>',
        users: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>'
    };

    document.querySelectorAll(".nav-btn").forEach(button => {
        if (button.querySelector(".nav-icon")) return;
        const key = (button.dataset.page || "").toLowerCase();
        const path = navIconPaths[key];
        if (!path) return;

        const icon = document.createElement("span");
        icon.className = "nav-icon";
        icon.setAttribute("aria-hidden", "true");
        icon.innerHTML = '<svg viewBox="0 0 24 24" focusable="false">' + path + '</svg>';
        button.insertBefore(icon, button.firstChild);
    });

    const logoutButton = document.getElementById("logoutBtn");
    if (logoutButton && !logoutButton.querySelector(".nav-icon")) {
        const icon = document.createElement("span");
        icon.className = "nav-icon";
        icon.setAttribute("aria-hidden", "true");
        icon.innerHTML = '<svg viewBox="0 0 24 24" focusable="false"><path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></svg>';
        logoutButton.insertBefore(icon, logoutButton.firstChild);
    }

    // Decorative triangular snooker-ball rack and cue placed AFTER (not inside) Logout.
    if (logoutButton && !document.querySelector(".logout-snooker-decoration")) {
        const decoration = document.createElement("span");
        decoration.className = "logout-snooker-decoration";
        decoration.setAttribute("aria-hidden", "true");
        decoration.innerHTML = '<svg viewBox="0 0 52 48" focusable="false"><path d="M24 4 5 37h38L24 4Z" fill="rgba(232,185,95,.08)" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="24" cy="11" r="3.1" fill="#F4F0E8" stroke="#B9B2A5"/><circle cx="19" cy="17.5" r="3.1" fill="#D92735" stroke="#FF8A8F"/><circle cx="29" cy="17.5" r="3.1" fill="#D92735" stroke="#FF8A8F"/><circle cx="14" cy="24" r="3.1" fill="#F2C94C" stroke="#FFE69A"/><circle cx="24" cy="24" r="3.1" fill="#2368D8" stroke="#8CB8FF"/><circle cx="34" cy="24" r="3.1" fill="#D92735" stroke="#FF8A8F"/><circle cx="9.5" cy="30.5" r="3.1" fill="#242424" stroke="#A8A8A8"/><circle cx="19" cy="30.5" r="3.1" fill="#D92735" stroke="#FF8A8F"/><circle cx="29" cy="30.5" r="3.1" fill="#D92735" stroke="#FF8A8F"/><circle cx="38.5" cy="30.5" r="3.1" fill="#D92735" stroke="#FF8A8F"/><path d="m43 43 6-30" stroke="#D9B477" stroke-width="2.5" stroke-linecap="round"/><path d="m48.4 12.8.7-3.2" stroke="#F4E4C4" stroke-width="1.4" stroke-linecap="round"/><circle cx="4.5" cy="42" r="3" fill="#F4F0E8" stroke="#B9B2A5"/></svg>';
        logoutButton.insertAdjacentElement("afterend", decoration);
    }

    // ✅ ACTIVE PAGE
    let current = window.location.pathname.split("/").pop().replace(".html", "");
    document.querySelectorAll(".nav-btn").forEach(btn => {
        if (btn.dataset.page === current) btn.classList.add("active-nav");
    });

    // ✅ LOGOUT
    document.getElementById("logoutBtn").addEventListener("click", () => {
        sessionStorage.removeItem("username");
        sessionStorage.removeItem("role");
        sessionStorage.removeItem("branch");
        sessionStorage.removeItem("loginTime");
        window.location.href = "../index.html";
    });

    // ✅ NAVIGATION
    window.goTo = function (page) {
        window.location.href = `../html/${page}.html`;
    };


    // ✅ PREMIUM DIGITAL CLOCK
    function updateClock() {
        const clockTime = document.getElementById("clockTime");
        const clockPeriod = document.getElementById("clockPeriod");
        if (!clockTime || !clockPeriod) return;

        const now = new Date();
        let hours = now.getHours();
        const period = hours >= 12 ? "PM" : "AM";
        hours = hours % 12 || 12;

        const formattedHours = String(hours).padStart(2, "0");
        const minutes = String(now.getMinutes()).padStart(2, "0");
        const seconds = String(now.getSeconds()).padStart(2, "0");

        clockTime.textContent = `${formattedHours}:${minutes}:${seconds}`;
        clockPeriod.textContent = period;
    }

    updateClock();
    setInterval(updateClock, 1000);

    startBookingNotificationListener();

}
function startBookingNotificationListener() {

    // Firebase ready hone ka wait
    if (!window.db || !window.fs) {

        console.log("Waiting for Firebase...");

        setTimeout(
            startBookingNotificationListener,
            500
        );

        return;
    }

    const db = window.db;

    const {
        collection,
        query,
        where,
        onSnapshot
    } = window.fs;

    const branch =
        (
            sessionStorage.getItem("branch") || ""
        )
        .replace(/\s+/g,"")
        .toLowerCase();

    const badge =
        document.getElementById(
            "bookingNotificationBadge"
        );

    const q = query(
        collection(db,"bookings"),

        where("branch","==",branch),

        where(
            "booking_source",
            "==",
            "online_customer"
        ),

        where(
            "notification_unread",
            "==",
            true
        )
    );

    onSnapshot(q,(snapshot)=>{

        const unread =
            snapshot.size;

        if(badge){

            badge.textContent =
                unread;

            badge.style.display =
                unread
                ? "flex"
                : "none";
        }

        snapshot.docChanges().forEach(change=>{

            if(change.type!=="added")
                return;

console.log(
    "🔔 NEW ONLINE BOOKING",
    change.doc.data()
);

if (!window.disableBookingNotificationPopup) {

    showBookingPopup(
        change.doc.data()
    );

}

        });

    });

}

function showBookingPopup(booking) {

    const container =
        document.getElementById(
            "bookingNotificationContainer"
        );

    if (!container) return;

    // 🔊 SOUND
    const sound =
        new Audio("../assets/notification.mp3");

    sound.volume = 0.9;

    sound.play().catch(() => {});

    const popup =
        document.createElement("div");

    popup.className =
        "booking-popup";

    popup.innerHTML = `
        <div class="booking-popup-title">
            🔔 NEW ONLINE BOOKING
        </div>

        <div class="booking-popup-row">
            👤 <b>${booking.customer_name || "-"}</b>
        </div>

        <div class="booking-popup-row">
            🎱 ${booking.resource_name || "-"}
        </div>

        <div class="booking-popup-row">
            👥 ${booking.players || 1} Players
        </div>

        <div class="booking-popup-row">
            ⏰ ${booking.start_time || "-"}
        </div>

        <button
            class="booking-popup-btn">
            View Booking
        </button>
    `;

    popup
        .querySelector("button")
        .onclick = () => {

            window.location.href =
                "../html/bookings.html";
        };

    container.prepend(popup);

    setTimeout(() => {

        popup.remove();

    }, 6000);

}


