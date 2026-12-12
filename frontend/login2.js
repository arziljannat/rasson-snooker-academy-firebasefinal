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


// Display one red snooker ball for each password character while hidden.
function refreshLoginPasswordMask() {
    const input = document.getElementById("loginPassword");
    const mask = document.querySelector(".password-ball-mask");
    if (!input || !mask) return;
    mask.textContent = input.type === "password"
        ? Array.from(input.value).map(() => "🔴").join(" ")
        : "";
    mask.classList.toggle("visible", input.type === "password" && input.value.length > 0);
}

const loginPasswordInput = document.getElementById("loginPassword");
if (loginPasswordInput) {
    loginPasswordInput.addEventListener("input", refreshLoginPasswordMask);
    loginPasswordInput.addEventListener("change", refreshLoginPasswordMask);
}

// Eye button toggles between red-ball masking and the real password.
window.toggleLoginPassword = function () {
    const input = document.getElementById("loginPassword");
    const button = document.querySelector(".login-password-toggle");
    if (!input || !button) return;
    const isHidden = input.type === "password";
    input.type = isHidden ? "text" : "password";
    input.classList.toggle("password-visible", isHidden);

    // Force readable text when shown; restore transparent text for red-ball masking.
    if (isHidden) {
        input.style.setProperty("color", "#ffffff", "important");
        input.style.setProperty("-webkit-text-fill-color", "#ffffff", "important");
        input.style.setProperty("caret-color", "#f3cd78", "important");
    } else {
        input.style.removeProperty("color");
        input.style.removeProperty("-webkit-text-fill-color");
        input.style.setProperty("caret-color", "#f3cd78", "important");
    }

    button.textContent = isHidden ? "🙈" : "👁️";
    button.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
    button.title = isHidden ? "Hide password" : "Show password";
    refreshLoginPasswordMask();
    input.focus();
};
