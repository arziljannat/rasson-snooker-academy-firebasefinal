import {
    collection,
    getDocs,
    query,
    where
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

console.log("LOGIN FIREBASE LOADED");

// ==========================
// LOGIN FUNCTION
// ==========================
window.loginUser = async function () {

    const username = document.getElementById("loginUserId").value.trim();
const password = document.getElementById("loginPassword").value.trim();
const branchInput = document.getElementById("branchCode").value.trim().toLowerCase();

    if (!username || !password || !branchInput) {
        alert("Please fill all fields");
        return;
    }

    try {

        // 🔥 query user
        const q = query(
    collection(window.db, "users"),
    where("username", "==", username.toLowerCase().trim())
);

        const snap = await getDocs(q);

        if (snap.empty) {
            alert("User not found ❌");
            return;
        }

        let userData = null;

        snap.forEach(doc => {
            userData = doc.data();
        });

        // ==========================
        // CHECK PASSWORD
        // ==========================
        if ((userData.password || "").trim() !== password.trim()){
            alert("Wrong password ❌");
            return;
        }

        // ==========================
        // CHECK STATUS
        // ==========================
        if (userData.status !== "active") {
            alert("User is inactive ❌");
            return;
        }

        // ==========================
        // CHECK BRANCH
        // ==========================
        if ((userData.branch || "").toLowerCase().trim() !== branchInput) {
            alert("Wrong branch ❌");
            return
        }

        // ==========================
        // SAVE SESSION
        // ==========================
        sessionStorage.setItem("username", userData.username);
        sessionStorage.setItem("role", userData.role);
        sessionStorage.setItem("branch",
    String(userData.branch || "")
        .toLowerCase()
        .replace(/\s+/g, "")
);
        sessionStorage.setItem("loginTime", Date.now());

        console.log("LOGIN SUCCESS:", userData);

        // ==========================
        // REDIRECT
        // ==========================
        window.location.href = "html/dashboard.html";

    } catch (err) {
        console.error("LOGIN ERROR:", err);
        alert("Login failed");
    }
};


// Login password visibility toggle (same eye behavior as Users page).
window.toggleLoginPassword = function () {
    const input = document.getElementById("loginPassword");
    const button = document.querySelector(".login-password-toggle");
    if (!input || !button) return;
    const isHidden = input.type === "password";
    input.type = isHidden ? "text" : "password";
    button.textContent = isHidden ? "🙈" : "👁️";
    button.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
    button.title = isHidden ? "Hide password" : "Show password";
};
