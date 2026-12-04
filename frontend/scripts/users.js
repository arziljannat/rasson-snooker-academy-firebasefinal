import {
    collection,
    addDoc,
    updateDoc,
    deleteDoc,
    doc,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

console.log("USERS FIREBASE FINAL LOADED");

// ==========================
const role = sessionStorage.getItem("role");
const branch = sessionStorage.getItem("branch");

let users = [];
let selectedId = null;

// ==========================
// ACCESS CONTROL
// ==========================
if (role !== "admin" && role !== "super_admin") {
    alert("Access Denied");
    window.location.href = "dashboard.html";
}

// ==========================
// LOAD USERS REALTIME
// ==========================
document.addEventListener("DOMContentLoaded", () => {
    loadUsers();
});

// Branch labels Firebase/session mein mukhtalif format mein ho sakte hain:
// "Rasson 4", "rasson4" aur "RASSON4" ko same samjha jayega.
function normalizeBranch(value) {
    return String(value || "").toLowerCase().replace(/\\s+/g, "").trim();
}

async function loadUsers() {
    const body = document.getElementById("usersBody");

    if (!normalizeBranch(branch)) {
        body.innerHTML = '<tr><td colspan="5">Branch session nahi mili. Logout karke dobara login karein.</td></tr>';
        console.error("Users page: sessionStorage branch missing");
        return;
    }

    body.innerHTML = '<tr><td colspan="5">Loading users...</td></tr>';

    // Firebase config module initialize hone ka wait.
    for (let attempt = 0; attempt < 50 && !window.db; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 100));
    }

    if (!window.db) {
        body.innerHTML = '<tr><td colspan="5">Firebase connection initialize nahi hui. Page refresh karein.</td></tr>';
        console.error("Users page: window.db is not initialized");
        return;
    }

    onSnapshot(
        collection(window.db, "users"),
        (snap) => {
            users = [];

            snap.forEach(docSnap => {
                const u = docSnap.data();

                // Sirf selected branch ke users show honge.
                if (normalizeBranch(u.branch) !== normalizeBranch(branch)) return;

                users.push({
                    id: docSnap.id,
                    ...u
                });
            });

            renderUsers();

            if (!users.length) {
                body.innerHTML = '<tr><td colspan="5">Is branch ke liye koi user record nahi mila.</td></tr>';
            }
        },
        (error) => {
            console.error("Users Firestore load error:", error);
            body.innerHTML = '<tr><td colspan="5">Users load nahi ho sake: ' +
                (error.code || error.message || "Unknown Firebase error") +
                '</td></tr>';
        }
    );
}

// ==========================
// RENDER
// ==========================
function renderUsers() {

    const body = document.getElementById("usersBody");
    body.innerHTML = "";

    users.forEach(u => {

        body.innerHTML += `
        <tr>
            <td>${u.username}</td>
            <td>${u.role === "admin" || u.role === "super_admin" ? "👑 Admin" : "👤 Staff"}</td>
            <td>${u.status}</td>
            <td>
${u.created_at 
    ? new Date(u.created_at).toLocaleString() 
    : "—"}
</td>
            <td class="admin-only">
                <button class="popup-btn" onclick="openEditUser('${u.id}')">✏️ Edit</button>
<button class="popup-btn delete" onclick="openDeleteUser('${u.id}')">🗑️ Delete</button>
            </td>
        </tr>
        `;
    });
}

// ==========================
// ADD USER
// ==========================
window.openAddUser = () => {
    document.getElementById("addUserPopup").style.display = "flex";
};

window.closeAddUser = () => {
    document.getElementById("addUserPopup").style.display = "none";
};

window.saveNewUser = async () => {

    const username = document.getElementById("newUsername").value.trim();
    const password = document.getElementById("newPassword").value.trim();
    const roleVal = document.getElementById("newRole").value;
    const status = document.getElementById("newStatus").value;

    if (!username || !password) {
        alert("Fill all fields");
        return;
    }

    await addDoc(collection(window.db, "users"), {
        username,
        password,
        role: roleVal,
        status,
        branch,
        created_at: Date.now()
    });

    closeAddUser();
};

// ==========================
// EDIT USER
// ==========================
window.openEditUser = (id) => {

    selectedId = id;

    const u = users.find(x => x.id === id);

    document.getElementById("editUsername").value = u.username || "";
    // Existing password is populated from the current users document.
    document.getElementById("editPassword").value = u.password || "";
    const passwordToggle = document.querySelector("#editUserPopup .password-toggle");
    if (passwordToggle) {
        document.getElementById("editPassword").type = "password";
        passwordToggle.textContent = "👁️";
        passwordToggle.setAttribute("aria-label", "Show password");
    }
    document.getElementById("editRole").value = u.role;
    document.getElementById("editStatus").value = u.status;

    document.getElementById("editUserPopup").style.display = "flex";
};

window.closeEditUser = () => {
    document.getElementById("editUserPopup").style.display = "none";
};

window.updateUser = async () => {

    const username = document.getElementById("editUsername").value;
    const password = document.getElementById("editPassword").value;
    const roleVal = document.getElementById("editRole").value;
    const status = document.getElementById("editStatus").value;

    let data = {
        username,
        role: roleVal,
        status
    };

    if (password) data.password = password;

    await updateDoc(doc(window.db, "users", selectedId), data);

    closeEditUser();
};

// ==========================
// DELETE USER
// ==========================
window.openDeleteUser = (id) => {
    selectedId = id;
    document.getElementById("deleteUserPopup").style.display = "flex";
};

window.closeDeleteUser = () => {
    document.getElementById("deleteUserPopup").style.display = "none";
};

window.confirmDeleteUser = async () => {

    await deleteDoc(doc(window.db, "users", selectedId));

    closeDeleteUser();
};

// Password visibility toggle for Add and Edit popups.
window.togglePasswordVisibility = (inputId, button) => {
    const input = document.getElementById(inputId);
    if (!input) return;
    const isHidden = input.type === "password";
    input.type = isHidden ? "text" : "password";
    button.textContent = isHidden ? "🙈" : "👁️";
    button.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
};
