import {
    collection,
    getDocs,
    query,
    where
}
from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const branches = ["rasson1","rasson2","rasson3","rasson4","rasson5","rasson6","rasson7","rasson8"];
const branchVariants = branches.flatMap(branch => [branch, branch.charAt(0).toUpperCase() + branch.slice(1), branch.toUpperCase()]);

document.addEventListener("DOMContentLoaded", async () => {
    const container = document.getElementById("overviewContainer");
    if (!container) return;
    container.innerHTML = "";

    try {
        const tablesQuery = query(collection(window.db, "tables"), where("branch", "in", branchVariants));
        const sessionsQuery = query(collection(window.db, "sessions"), where("branch", "in", branchVariants));
        const systemQuery = query(collection(window.db, "system"), where("branch", "in", branchVariants));

        const [tablesSnap, sessionsSnap, systemSnap] = await Promise.all([
            getDocs(tablesQuery), getDocs(sessionsQuery), getDocs(systemQuery)
        ]);

        const tables = [];
        const sessions = [];
        tablesSnap.forEach(doc => tables.push(doc.data()));
        sessionsSnap.forEach(doc => {
            const session = doc.data();
            if (session.is_deleted !== true) sessions.push(session);
        });

        const currentOperationalMap = {};
        systemSnap.forEach(doc => {
            const data = doc.data();
            if (data.type !== "current_day") return;
            const branch = (data.branch || "").toLowerCase();
            if (branch) currentOperationalMap[branch] = String(data.day_id || "");
        });

        branches.forEach(branch => {
            const rawBranchTables = tables.filter(table => (table.branch || "").toLowerCase() === branch);
            const uniqueTablesMap = {};
            rawBranchTables.forEach(table => {
                const tableName = (table.table_id || table.name || "").trim().toLowerCase();
                if (tableName) uniqueTablesMap[tableName] = table;
            });

            const branchTables = Object.values(uniqueTablesMap);
            let activeTables = 0;
            let html = "";

            branchTables.sort((a, b) => {
                const aName = a.table_id || "";
                const bName = b.table_id || "";
                const aRoom = aName.toLowerCase().includes("room");
                const bRoom = bName.toLowerCase().includes("room");
                if (aRoom && !bRoom) return 1;
                if (!aRoom && bRoom) return -1;
                const aNum = parseInt(aName.match(/\d+/)?.[0] || 0);
                const bNum = parseInt(bName.match(/\d+/)?.[0] || 0);
                return aNum - bNum;
            });

            branchTables.forEach(table => {
                const tableName = table.table_id || table.name || "Table";
                const running = sessions.some(session =>
                    (session.branch || "").toLowerCase() === branch &&
                    (session.table_id === tableName || session.table === tableName) &&
                    (session.check_in_time || session.start_time) &&
                    !session.end_time && !session.checkout_time && !session.close_time
                );
                if (running) activeTables++;
                html += `<div class="table-box ${running ? "table-active" : "table-free"}"><h2>${tableName}</h2><p>${running ? "ACTIVE" : "FREE"}</p></div>`;
            });

            const freeTables = branchTables.length - activeTables;
            container.innerHTML += `
                <div class="branch-card">
                    <div class="branch-title">${branch.toUpperCase()}</div>
                    <div class="branch-stats">
                        <div class="stat-box"><h3>Total Tables</h3><p>${branchTables.length}</p></div>
                        <div class="stat-box"><h3>Active Tables</h3><p>${activeTables}</p></div>
                        <div class="stat-box"><h3>Free Tables</h3><p>${freeTables}</p></div>
                    </div>
                    <div class="tables-grid">${html}</div>
                </div>`;
        });
    } catch (error) {
        console.error("OVERVIEW FIRESTORE LOAD ERROR:", error);
        container.innerHTML = `<div class="branch-card"><div class="branch-title">Overview temporarily unavailable</div><p>Firebase data limit ya connection issue ki wajah se data load nahi ho saka. Thori dair baad refresh karein.</p></div>`;
    }
});
