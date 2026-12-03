
console.log("NAVBAR JS LOADED");

// 🔒 PAGE PROTECTION (ADD HERE)
const username = sessionStorage.getItem("username");

if (!username) {
    alert("Session expired, login again");
    window.location.href = "../index.html";
}
// ✅ DEFAULT BRANCH FIX (SAFE ADD)
let savedBranch = sessionStorage.getItem("branch");

if (!savedBranch) {
    console.warn("No branch found → redirecting to login");
    window.location.href = "../index.html";
}
document.addEventListener("DOMContentLoaded", () => {

    let role = (sessionStorage.getItem("role") || "").trim().toLowerCase();
    let branch = sessionStorage.getItem("branch");

    // ✅ FIRST define, then use
    if (!branch) {
        console.error("Branch missing — redirecting to login");
        window.location.href = "../index.html";
        return;
    }

    console.log("CURRENT BRANCH:", branch);

    const branchSelect = document.getElementById("branchSelect");

    // =========================
    // STAFF RESTRICTIONS (FIXED)
    // =========================
    if (role === "staff") {

        // delay taake navbar load ho jaye
        setTimeout(() => {
            document.querySelectorAll(".admin-only").forEach(el => {
                el.style.display = "none";
            });
        }, 300);

    }

    // =========================
    // SET SELECTED BRANCH
    // =========================
if (branch && branchSelect) {
    // DB → UI format convert
    let displayBranch = branch.replace(/(\D+)(\d+)/, "$1 $2");
    branchSelect.value = displayBranch;
}

    // =========================
    // BRANCH CHANGE (ADMIN ONLY)
    // =========================
if (branchSelect) {
    branchSelect.addEventListener("change", () => {
        if (role === "admin" || role === "super_admin") {

            const selected = branchSelect.value.replace(/\s+/g, "").trim();

            console.log("NEW SELECTED BRANCH:", selected);

            if (!selected) {
                alert("Invalid branch");
                return;
            }

            // ✅ SAVE + RELOAD (FINAL FIX)
            sessionStorage.setItem("branch", selected);
            window.location.reload();
        }
    });
}

    // =========================
    // ACTIVE NAV HIGHLIGHT
    // =========================
    let currentPage = window.location.pathname.split("/").pop().replace(".html", "");
    document.querySelectorAll(".nav-btn").forEach(btn => {
        if (btn.dataset.page === currentPage) btn.classList.add("active-nav");
    });

});

// =========================
// NAVIGATION
// =========================
function goTo(page) {
    window.location.href = `../html/${page}.html`;
}

// ⏰ AUTO LOGOUT (12 hours)
const loginTime = sessionStorage.getItem("loginTime");

if (!loginTime) {
    sessionStorage.setItem("loginTime", Date.now());
} else {
    let diff = Date.now() - Number(loginTime);

    if (diff > 12 * 60 * 60 * 1000) {
        sessionStorage.removeItem("username");
        sessionStorage.removeItem("role");
        sessionStorage.removeItem("branch");
        sessionStorage.removeItem("loginTime");
        alert("Session expired");
        window.location.href = "../index.html";
    }
}


// =========================
// DIGITAL CLOCK (12 HOURS)
// Update only the clock text spans. Never replace the clock container,
// because it also contains the crown and decorative clock icon.
// =========================
function updateClock() {
    const clockTime = document.getElementById("clockTime");
    const clockPeriod = document.getElementById("clockPeriod");

    if (!clockTime || !clockPeriod) return;

    const now = new Date();
    let hours = now.getHours();
    const ampm = hours >= 12 ? "PM" : "AM";

    hours = hours % 12 || 12;
    hours = String(hours).padStart(2, "0");
    const minutes = String(now.getMinutes()).padStart(2, "0");
    const seconds = String(now.getSeconds()).padStart(2, "0");

    clockTime.textContent = `${hours}:${minutes}:${seconds}`;
    clockPeriod.textContent = ampm;
}

// Navbar markup is injected asynchronously, so update safely after it exists.
window.addEventListener("load", () => {
    updateClock();
    setInterval(updateClock, 1000);
});

// =========================================
// PREMIUM NAV ICONS (SVG, no external library)
// Icons are added without changing navigation or permissions.
// =========================================
document.addEventListener("DOMContentLoaded", () => {
    const navIcons = {
        dashboard: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>',
        overview: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>',
        inventory: '<path d="m4 7 8-4 8 4-8 4-8-4Z"/><path d="M4 7v10l8 4 8-4V7M12 11v10"/>',
        reports: '<path d="M4 19V5M4 19h17"/><path d="M8 15v-4M13 15V7M18 15v-7"/>',
        users: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
        cameras: '<rect x="3" y="6" width="14" height="12" rx="2"/><path d="m17 10 4-3v10l-4-3"/><circle cx="10" cy="12" r="3"/>',
        camera: '<rect x="3" y="6" width="14" height="12" rx="2"/><path d="m17 10 4-3v10l-4-3"/><circle cx="10" cy="12" r="3"/>',
        history: '<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
        booking: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
        bookings: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
        expenses: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>',
        settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z"/>',
        logout: '<path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/>'
    };

    function iconKey(button) {
        const page = (button.dataset.page || "").toLowerCase();
        const label = (button.textContent || "").trim().toLowerCase();
        const combined = page + " " + label;
        return Object.keys(navIcons).find(key => combined.includes(key)) || "";
    }

    document.querySelectorAll(".nav-btn, .logout-btn").forEach(button => {
        if (button.querySelector(".nav-icon")) return;
        const key = button.classList.contains("logout-btn") ? "logout" : iconKey(button);
        if (!key) return;

        const icon = document.createElement("span");
        icon.className = "nav-icon";
        icon.setAttribute("aria-hidden", "true");
        icon.innerHTML = '<svg viewBox="0 0 24 24" focusable="false">' + navIcons[key] + '</svg>';
        button.insertBefore(icon, button.firstChild);
    });
});
