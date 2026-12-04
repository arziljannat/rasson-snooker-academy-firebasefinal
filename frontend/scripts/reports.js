import {
  collection,
  getDocs,
  query,
  where,
  addDoc,
orderBy

} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";



function getDates() {

    const fromInput =
        document.getElementById("fromDate").value;

    const toInput =
        document.getElementById("toDate").value;


    if (!fromInput || !toInput) {

        alert("Select date range");

        return null;
    }


    // ==========================================
    // INPUT: YYYY-MM-DD
    // ==========================================

    const [fy, fm, fd] =
        fromInput.split("-").map(Number);

    const [ty, tm, td] =
        toInput.split("-").map(Number);


    // ==========================================
    // LOCAL CALENDAR DATE
    // ==========================================

    const from =
        new Date(
            fy,
            fm - 1,
            fd,
            0,
            0,
            0,
            0
        );


    const to =
        new Date(
            ty,
            tm - 1,
            td,
            23,
            59,
            59,
            999
        );


    return {

        from,
        to,

        // 🔥 DATE KEYS
        // Timezone ka issue nahi hoga

        fromKey:
            `${fy}-${String(fm).padStart(2, "0")}-${String(fd).padStart(2, "0")}`,

        toKey:
            `${ty}-${String(tm).padStart(2, "0")}-${String(td).padStart(2, "0")}`

    };
}


const branchLabel = document.getElementById("reportBranchName");
if (branchLabel) branchLabel.textContent = (sessionStorage.getItem("branch") || "Selected Branch").toUpperCase();

function setReportRange(range) {
    const now = new Date();
    const toKey = d => {
        const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
        return parts;
    };
    let from = new Date(now), to = new Date(now);
    if (range === "yesterday") {
        from.setDate(from.getDate() - 1);
        to = new Date(from);
    } else if (range === "month") {
        const todayKey = toKey(now).split("-");
        from = new Date(Number(todayKey[0]), Number(todayKey[1]) - 1, 1);
    } else if (range === "lastMonth") {
        const todayKey = toKey(now).split("-");
        from = new Date(Number(todayKey[0]), Number(todayKey[1]) - 2, 1);
        to = new Date(Number(todayKey[0]), Number(todayKey[1]) - 1, 0);
    }
    document.getElementById("fromDate").value = toKey(from);
    document.getElementById("toDate").value = toKey(to);
    document.querySelectorAll(".quick-filter").forEach(btn => btn.classList.toggle("active", btn.dataset.range === range));
}

document.querySelectorAll(".quick-filter").forEach(btn => btn.addEventListener("click", () => {
    if (btn.dataset.range === "custom") {
        document.querySelectorAll(".quick-filter").forEach(item => item.classList.toggle("active", item === btn));
        document.getElementById("fromDate").focus();
        return;
    }
    setReportRange(btn.dataset.range);
}));
document.getElementById("fromDate").addEventListener("change", () => document.querySelectorAll(".quick-filter").forEach(btn => btn.classList.toggle("active", btn.dataset.range === "custom")));
document.getElementById("toDate").addEventListener("change", () => document.querySelectorAll(".quick-filter").forEach(btn => btn.classList.toggle("active", btn.dataset.range === "custom")));
setReportRange("today");

const buttons = document.querySelectorAll(".report-btn");
let currentReport = "game";

const reportMeta = {
    game: { title: "🎱 Game Report", hint: "Shift-wise collection, balance, discount and closing cash" },
    expenses: { title: "💸 Expenses Report", hint: "Labour, Other Expenses and transaction details" },
    easypaisa: { title: "💳 EasyPaisa Report", hint: "EasyPaisa received entries with date, amount and note" },
    inventory: { title: "📦 Inventory Report", hint: "Stock additions, sales, deletions and current stock" },
    canteen: { title: "☕ Canteen Report", hint: "Canteen sales and item-wise details" }
};

function setCurrentReport(type) {
    if (!reportMeta[type]) return;
    currentReport = type;
    buttons.forEach(btn => btn.classList.toggle("active", btn.dataset.report === type));
    document.getElementById("activeReportTitle").textContent = reportMeta[type].title;
    document.getElementById("activeReportHint").textContent = reportMeta[type].hint;
    document.getElementById("reportOutput").innerHTML = '<div class="report-empty-state"><span>📊</span><strong>' + reportMeta[type].title + ' selected</strong><small>Date range select karke Generate Report dabayein</small></div>';
}

buttons.forEach(btn => btn.addEventListener("click", () => setCurrentReport(btn.dataset.report)));


let operationalDays = {};

async function loadOperationalDays() {

    // ==========================================
    // RESULT
    // ==========================================

    const result = {};


    // ==========================================
    // CURRENT BRANCH
    // ==========================================

    const currentBranch =
        String(
            sessionStorage.getItem("branch") || ""
        )
        .trim();


    if (!currentBranch) {

        console.error(
            "❌ REPORT: branch missing"
        );

        return result;
    }


    // ==========================================
    // NORMALIZE BRANCH
    //
    // Rasson4
    // rasson4
    // RASSON4
    //
    // sab same maana jayega
    // ==========================================

    const normalizeBranch = value =>
        String(value || "")
            .trim()
            .toLowerCase();


    const targetBranch =
        normalizeBranch(currentBranch);


    console.log(
        "📊 REPORT CURRENT BRANCH:",
        currentBranch
    );

    console.log(
        "📊 REPORT NORMALIZED BRANCH:",
        targetBranch
    );


    // ==========================================
    // 🔥 LOAD DAYS COLLECTION
    //
    // IMPORTANT:
    // Branch ko Firebase query mein exact
    // match nahi karenge.
    //
    // Pehle days collection load karenge,
    // phir JS mein normalized branch match
    // karenge.
    //
    // Is se:
    //
    // Rasson4
    // rasson4
    //
    // dono mil jayenge.
    // ==========================================

    const snap =
        await getDocs(
            collection(
                window.db,
                "days"
            )
        );


    console.log(
        "📅 REPORT TOTAL FIREBASE DAYS:",
        snap.size
    );


    // ==========================================
    // READ EACH DAY
    // ==========================================

    snap.forEach(docSnap => {

        const d =
            docSnap.data();


        // ==========================================
        // BRANCH MATCH
        // ==========================================

        const documentBranch =
            normalizeBranch(
                d.branch
            );


        if (
            documentBranch !==
            targetBranch
        ) {

            return;

        }


        // ==========================================
        // DAY ID
        // ==========================================

        const dayId =
            String(
                d.day_id ||
                docSnap.id ||
                ""
            )
            .trim();


        if (!dayId) {

            return;

        }


        // ==========================================
        // 🔥 OPERATIONAL DATE
        //
        // SAME SOURCE AS DAY HISTORY
        //
        // Priority:
        //
        // 1. shift1.start_ms
        // 2. shift1.startMs
        // 3. shift2.start_ms
        // 4. shift2.startMs
        // 5. d.date
        // 6. d.start_time
        // 7. d.created_at
        // 8. day_id timestamp
        // ==========================================

        let date = null;


        // ==========================================
        // 1. SHIFT 1
        // ==========================================

        const shift1StartMs =
            Number(
                d.shift1?.start_ms ||
                d.shift1?.startMs ||
                0
            );


        if (
            shift1StartMs >
            1000000000000
        ) {

            date =
                new Date(
                    shift1StartMs
                );

        }


        // ==========================================
        // 2. SHIFT 2
        // ==========================================

        if (!date) {

            const shift2StartMs =
                Number(
                    d.shift2?.start_ms ||
                    d.shift2?.startMs ||
                    0
                );


            if (
                shift2StartMs >
                1000000000000
            ) {

                date =
                    new Date(
                        shift2StartMs
                    );

            }

        }


        // ==========================================
        // 3. SAVED DATE
        // ==========================================

        if (
            !date &&
            d.date
        ) {

            const testDate =
                new Date(
                    d.date
                );


            if (
                !isNaN(
                    testDate.getTime()
                )
            ) {

                date =
                    testDate;

            }

        }


        // ==========================================
        // 4. START TIME
        // ==========================================

        if (
            !date &&
            d.start_time
        ) {

            const testDate =
                new Date(
                    d.start_time
                );


            if (
                !isNaN(
                    testDate.getTime()
                )
            ) {

                date =
                    testDate;

            }

        }


        // ==========================================
        // 5. CREATED AT
        // ==========================================

        if (
            !date &&
            d.created_at
        ) {

            const testDate =
                new Date(
                    d.created_at
                );


            if (
                !isNaN(
                    testDate.getTime()
                )
            ) {

                date =
                    testDate;

            }

        }


        // ==========================================
        // 6. DAY ID TIMESTAMP
        // ==========================================

        if (!date) {

            const dayIdNumber =
                Number(
                    dayId
                );


            if (
                Number.isFinite(
                    dayIdNumber
                ) &&
                dayIdNumber >
                1000000000000
            ) {

                date =
                    new Date(
                        dayIdNumber
                    );

            }

        }


        // ==========================================
        // INVALID DATE
        // ==========================================

        if (
            !date ||
            isNaN(
                date.getTime()
            )
        ) {

            console.warn(
                "⚠️ REPORT: INVALID DAY",
                {
                    firestoreDocId:
                        docSnap.id,

                    dayId:
                        d.day_id,

                    branch:
                        d.branch,

                    date:
                        d.date
                }
            );

            return;

        }


        // ==========================================
        // SAVE DAY
        // ==========================================

        result[dayId] = {

            raw:
                d,

            firestoreDocId:
                docSnap.id,

            startDate:
                date

        };

    });


    console.log(
        "📊 REPORT MATCHED BRANCH DAYS:",
        Object.keys(result).length
    );


    console.log(
        "📊 REPORT OPERATIONAL DAYS:",
        result
    );


    return result;
}



document.getElementById("viewReportBtn").onclick = async () => {
    try {
        if (currentReport === "game") {
            const days = await loadOperationalDays();
            await loadReport(days);
        } else if (currentReport === "expenses") {
            await loadExpensesReport();
        } else if (currentReport === "easypaisa") {
            await loadEasyPaisaReport();
        } else if (currentReport === "inventory") {
            await loadInventoryReport();
        } else if (currentReport === "canteen") {
            await loadCanteenReport();
        }
    } catch (err) {
        console.error("❌ REPORT BUTTON ERROR:", err);
        document.getElementById("reportOutput").innerHTML = '<div class="report-error-state">⚠️ Report load nahi ho saki. Console mein error check karein.</div>';
    }
};


// ======================================================
// 🔥 REPORT OPERATIONAL DATE HELPER
// DAYS.DATE / DAY_ID PAR DEPEND NAHI KAREGA
// SHIFTS COLLECTION KE START_MS KO PREFER KAREGA
// ======================================================

async function getShiftTimesForDay(
    day,
    branch
) {

    const result = {
        shift1: null,
        shift2: null
    };


    if (
        !day ||
        !branch
    ) {

        return result;

    }


    try {

        // ==========================================
        // LOAD ALL SHIFTS FOR CURRENT BRANCH
        // ==========================================

        const shiftsSnap =
            await getDocs(

                query(
                    collection(
                        window.db,
                        "shifts"
                    ),
                    where(
                        "branch",
                        "==",
                        branch
                    )
                )

            );


        // ==========================================
        // DAY INFORMATION
        // ==========================================

        const d =
            day.raw || {};


        // ==========================================
        // TARGET OPERATIONAL DATE
        // ==========================================

        let targetDate =
            day.startDate
                ? new Date(
                    day.startDate
                )
                : null;


        if (
            !targetDate ||
            isNaN(
                targetDate.getTime()
            )
        ) {

            targetDate = null;

        }


        // ==========================================
        // TARGET DATE KEY
        // PAKISTAN TIME
        // ==========================================

        let targetKey = null;


        if (targetDate) {

            targetKey =
                new Intl.DateTimeFormat(
                    "en-CA",
                    {
                        timeZone:
                            "Asia/Karachi",

                        year:
                            "numeric",

                        month:
                            "2-digit",

                        day:
                            "2-digit"
                    }
                ).format(
                    targetDate
                );

        }


        // ==========================================
        // FALLBACK DAY ID
        // ==========================================

        const dayIdString =
            String(
                d.day_id ||
                ""
            ).trim();


        const dayIdNumber =
            Number(
                dayIdString
            );


        // ==========================================
        // MATCH EACH SHIFT
        // ==========================================

        shiftsSnap.forEach(
            docSnap => {

                const s =
                    docSnap.data();


                const shiftNumber =
                    Number(
                        s.shift_number
                    );


                if (
                    shiftNumber !== 1 &&
                    shiftNumber !== 2
                ) {

                    return;

                }


                // ======================================
                // SHIFT DAY ID MATCH
                // ======================================

                const shiftDayId =
                    String(
                        s.day_id ||
                        ""
                    ).trim();


                let matched =
                    false;


                // ======================================
                // METHOD 1
                // EXACT DAY ID
                // ======================================

                if (
                    dayIdString &&
                    shiftDayId &&
                    shiftDayId ===
                        dayIdString
                ) {

                    matched = true;

                }


                // ======================================
                // METHOD 2
                // NUMBER DAY ID
                // ======================================

                if (
                    !matched &&
                    Number.isFinite(
                        dayIdNumber
                    ) &&
                    Number.isFinite(
                        Number(
                            shiftDayId
                        )
                    ) &&
                    Number(
                        shiftDayId
                    ) ===
                        dayIdNumber
                ) {

                    matched = true;

                }


                // ======================================
                // METHOD 3
                // START TIME DATE MATCH
                //
                // 🔥 MAIN FIX FOR OLD DATA
                // ======================================

                if (
                    !matched &&
                    targetKey
                ) {

                    const shiftStartMs =
                        Number(
                            s.start_ms ||
                            s.startMs ||
                            0
                        );


                    if (
                        shiftStartMs >
                        1000000000000
                    ) {

                        const shiftDate =
                            new Date(
                                shiftStartMs
                            );


                        const shiftKey =
                            new Intl.DateTimeFormat(
                                "en-CA",
                                {
                                    timeZone:
                                        "Asia/Karachi",

                                    year:
                                        "numeric",

                                    month:
                                        "2-digit",

                                    day:
                                        "2-digit"
                                }
                            ).format(
                                shiftDate
                            );


                        if (
                            shiftKey ===
                            targetKey
                        ) {

                            matched = true;

                        }

                    }

                }


                // ======================================
                // SAVE MATCH
                // ======================================

                if (
                    matched
                ) {

                    if (
                        shiftNumber === 1
                    ) {

                        // Prefer first valid Shift 1

                        if (
                            !result.shift1
                        ) {

                            result.shift1 =
                                s;

                        }

                    }


                    if (
                        shiftNumber === 2
                    ) {

                        if (
                            !result.shift2
                        ) {

                            result.shift2 =
                                s;

                        }

                    }

                }

            }
        );


        console.log(
            "📊 REPORT SHIFT MATCH:",
            {
                dayId:
                    d.day_id,

                targetDate:
                    targetKey,

                branch,

                shift1Found:
                    !!result.shift1,

                shift2Found:
                    !!result.shift2
            }
        );


    } catch (err) {

        console.error(
            "❌ REPORT SHIFT LOAD ERROR:",
            err
        );

    }


    return result;
}






async function loadReport(days) {

    if (!days) {

        console.error(
            "❌ REPORT: days data missing"
        );

        return;
    }


    let dates = getDates();

    if (!dates) return;

    const branch =
    String(
        sessionStorage.getItem("branch") || ""
    ).trim();

    let box =
        document.getElementById("reportOutput");

    box.innerHTML = "Loading...";

    try {

        // ==========================================
        // MONEY FORMAT
        // ==========================================

        const money = (value) => {

            return Number(value || 0)
                .toLocaleString("en-PK");

        };


        // ==========================================
        // DATE FORMAT
        // ==========================================

        const formatDate = (date) => {

            return date.toLocaleDateString(
                "en-PK",
                {
                    timeZone: "Asia/Karachi",
                    day: "2-digit",
                    month: "long",
                    year: "numeric"
                }
            );

        };


        // ==========================================
        // TIME FORMAT
        // ==========================================

        const formatTime = (ms) => {

            if (!ms) return "-";

            return new Date(ms).toLocaleTimeString(
                "en-PK",
                {
                    timeZone: "Asia/Karachi",
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: true
                }
            );

        };


        // ==========================================
        // MONTH TITLE
        // ==========================================

        const formatMonthRange = (from, to) => {

            const fromMonth =
                from.toLocaleDateString(
                    "en-PK",
                    {
                        month: "long",
                        year: "numeric",
                        timeZone: "Asia/Karachi"
                    }
                );

            const toMonth =
                to.toLocaleDateString(
                    "en-PK",
                    {
                        month: "long",
                        year: "numeric",
                        timeZone: "Asia/Karachi"
                    }
                );

            if (fromMonth === toMonth) {

                return fromMonth;

            }

            return `${fromMonth} → ${toMonth}`;

        };


        // ==========================================
        // REPORT ROWS
        // ==========================================

        let rows = [];


        for (const day of Object.values(days || {})) {

            const d =
                day.raw || {};

console.log(
    "🔎 REPORT DAY CHECK:",
    {
        dayId: d.day_id,
        branch: d.branch,
        shift1StartMs: d.shift1?.startMs,
        date: d.date,
        start_time: d.start_time,
        created_at: d.created_at,

calculatedDate:
    Number(d.day_id) > 1000000000000
        ? new Date(
            Number(d.day_id)
          ).toLocaleString(
            "en-PK",
            {
                timeZone: "Asia/Karachi"
            }
          )
        : (
            d.shift1?.startMs
                ? new Date(
                    Number(d.shift1.startMs)
                  ).toLocaleString(
                    "en-PK",
                    {
                        timeZone: "Asia/Karachi"
                    }
                  )
                : d.date || null
          )
    }
);
        
// ==========================================
// 🔥 SHIFT DATA
//
// DIRECTLY DAYS COLLECTION SE
// DAY HISTORY KI TARAH
// ==========================================

const s1 =
    d.shift1 ||
    {};

const s2 =
    d.shift2 ||
    {};

const combined =
    d.combined ||
    {};



  // ======================================
// 🔥 ACTUAL OPERATIONAL DATE
// SHIFT 1 / SHIFT 2 START SE DATE
// ======================================

let operationalDate = null;


// ======================================
// 1. SHIFT 1 START
// ======================================

const actualShift1StartMs =
    Number(
        s1.start_ms ||
        s1.startMs ||
        0
    );


// ======================================
// 2. SHIFT 2 START
// ======================================

const actualShift2StartMs =
    Number(
        s2.start_ms ||
        s2.startMs ||
        0
    );


// ======================================
// 3. SHIFT 1 KO FIRST PRIORITY
// ======================================

if (
    actualShift1StartMs >
    1000000000000
) {

    operationalDate =
        new Date(
            actualShift1StartMs
        );

}


// ======================================
// 4. SHIFT 2 FALLBACK
// ======================================

if (
    !operationalDate &&
    actualShift2StartMs >
    1000000000000
) {

    operationalDate =
        new Date(
            actualShift2StartMs
        );

}


// ======================================
// 5. DAYS KA CALCULATED DATE FALLBACK
// ======================================

if (
    !operationalDate &&
    day.startDate
) {

    operationalDate =
        new Date(
            day.startDate
        );

}        


// ======================================
// INVALID
// ======================================

if (
    !operationalDate ||
    isNaN(
        operationalDate.getTime()
    )
) {

    console.warn(
        "⚠️ REPORT: No valid operational date",
        {
            dayId: d.day_id,
            branch: d.branch,
            shift1: s1,
            shift2: s2
        }
    );

    continue;

}

            // ======================================
            // CALENDAR DATE FILTER
            // TIME IGNORE KARO
            // ======================================
            
            const operationalKey =
                new Intl.DateTimeFormat(
                    "en-CA",
                    {
                        timeZone: "Asia/Karachi",
                        year: "numeric",
                        month: "2-digit",
                        day: "2-digit"
                    }
                ).format(operationalDate);
            
            
            if (
                operationalKey < dates.fromKey ||
                operationalKey > dates.toKey
            ) {
            
                continue;
            
            }


            // ======================================
            // SHIFT 1
            // GAME VALUES ONLY
            // CANTEEN SEPARATE REPORT MEIN HAI
            // ======================================

            const shift1Collection =
                Number(
                    s1.gameCollection || 0
                );

            const shift1Balance =
                Number(
                    s1.gameBalance || 0
                );

            const shift1Discount =
                Number(
                    s1.discount || 0
                );

            const shift1Expense =
                Number(
                    s1.expenses || 0
                );


            // ======================================
            // SHIFT 2
            // GAME VALUES ONLY
            // ======================================

            const shift2Collection =
                Number(
                    s2.gameCollection || 0
                );

            const shift2Balance =
                Number(
                    s2.gameBalance || 0
                );

            const shift2Discount =
                Number(
                    s2.discount || 0
                );

            const shift2Expense =
                Number(
                    s2.expenses || 0
                );


            // ======================================
            // TOTALS OF BOTH SHIFTS
            // ======================================

            const totalCollection =
                shift1Collection +
                shift2Collection;


            const totalBalance =
                shift1Balance +
                shift2Balance;


            const totalDiscount =
                shift1Discount +
                shift2Discount;


            const totalExpense =
                shift1Expense +
                shift2Expense;


            // ======================================
            // EASYPAISA
            // COMBINED VALUE
            // ======================================

            const easypaisa =
                Number(
                    combined.easypaisa || 0
                );


            // ======================================
            // NET CASH
            //
            // Total Collection
            // - Total Balance
            // - Total Discount
            // - Total Expense
            // - EasyPaisa
            // ======================================
            
            const finalClosingCash =
                totalCollection -
                totalBalance -
                totalDiscount -
                totalExpense -
                easypaisa;


            // ======================================
            // COMBINED TIMING
            //
            // SHIFT 1 START
            //       ↓
            // SHIFT 2 CLOSE
            // ======================================

            let combinedTiming = "-";

if (
    Number(s1.start_ms || s1.startMs || 0) > 0 &&
    Number(s2.end_ms || s2.endMs || 0) > 0
) {

    const startMs =
        Number(
            s1.start_ms ||
            s1.startMs ||
            0
        );

    const endMs =
        Number(
            s2.end_ms ||
            s2.endMs ||
            0
        );

    combinedTiming =
        `${formatTime(startMs)} → ${formatTime(endMs)}`;

}


            // ======================================
            // SAVE ROW
            // ======================================

            rows.push({

                date:
                    formatDate(
                        operationalDate
                    ),

                dateMs:
                    operationalDate.getTime(),


                // SHIFT 1
                shift1Collection,
                shift1Balance,
                shift1Discount,
                shift1Expense,


                // SHIFT 2
                shift2Collection,
                shift2Balance,
                shift2Discount,
                shift2Expense,


                // BOTH SHIFTS TOTAL
                totalCollection,
                totalBalance,
                totalDiscount,
                totalExpense,


                // OTHER
                easypaisa,
                finalClosingCash,


                // TIMING
                combinedTiming,

                startMs:
                    Number(
                        s1.start_ms ||
                        s1.startMs ||
                        0
                    ),
                
                endMs:
                    Number(
                        s2.end_ms ||
                        s2.endMs ||
                        0
                    )

            });

        }


// ==========================================
// REMOVE DUPLICATE OPERATIONAL DAYS
//
// IMPORTANT:
// Ek operational date = ek report row.
//
// Agar Firebase days collection mein
// same operational date ka duplicate
// day record hai to report mein sirf
// ek row show hogi.
// ==========================================

const rowsBeforeDuplicateRemoval =
    rows.length;


const uniqueRows =
    new Map();


rows.forEach(row => {

    const dateKey =
        new Intl.DateTimeFormat(
            "en-CA",
            {
                timeZone:
                    "Asia/Karachi",

                year:
                    "numeric",

                month:
                    "2-digit",

                day:
                    "2-digit"
            }
        ).format(
            new Date(
                row.dateMs
            )
        );


    if (
        !uniqueRows.has(
            dateKey
        )
    ) {

        uniqueRows.set(
            dateKey,
            row
        );

    }

    else {

        console.warn(
            "⚠️ DUPLICATE OPERATIONAL DAY REMOVED:",
            dateKey
        );

    }

});


// ==========================================
// UNIQUE ROWS
// ==========================================

rows =
    Array.from(
        uniqueRows.values()
    );


// ==========================================
// SORT DATE
// ==========================================

rows.sort(
    (a, b) =>
        a.dateMs - b.dateMs
);


// ==========================================
// REPORT DEBUG
// ==========================================

console.log(
    "📊 REPORT FILTER RESULT:",
    {

        from:
            dates.fromKey,

        to:
            dates.toKey,

        availableDays:
            Object.keys(
                days || {}
            ).length,

        rowsBeforeDuplicateRemoval,

        uniqueOperationalDays:
            rows.length

    }
);

        // ==========================================
        // NO DATA
        // ==========================================

        if (rows.length === 0) {

            box.innerHTML = `

                <div
                    style="
                        text-align:center;
                        padding:35px;
                        color:#00ffcc;
                    "
                >

                    <h3>
                        No Report Data Found
                    </h3>

                    <p>
                        Selected date range mein
                        koi closed operational day nahi mila.
                    </p>

                </div>

            `;

            return;

        }


        // ==========================================
        // GRAND TOTALS
        // SELECTED DATES KA TOTAL
        // ==========================================

        let grandShift1Collection = 0;
        let grandShift2Collection = 0;
        let grandTotalCollection = 0;

        let grandShift1Balance = 0;
        let grandShift2Balance = 0;
        let grandTotalBalance = 0;

        let grandShift1Discount = 0;
        let grandShift2Discount = 0;
        let grandTotalDiscount = 0;

        let grandShift1Expense = 0;
        let grandShift2Expense = 0;
        let grandTotalExpense = 0;

        let grandEasyPaisa = 0;
        let grandClosingCash = 0;


        rows.forEach(row => {

            grandShift1Collection +=
                row.shift1Collection;

            grandShift2Collection +=
                row.shift2Collection;

            grandTotalCollection +=
                row.totalCollection;


            grandShift1Balance +=
                row.shift1Balance;

            grandShift2Balance +=
                row.shift2Balance;

            grandTotalBalance +=
                row.totalBalance;


            grandShift1Discount +=
                row.shift1Discount;

            grandShift2Discount +=
                row.shift2Discount;

            grandTotalDiscount +=
                row.totalDiscount;


            grandShift1Expense +=
                row.shift1Expense;

            grandShift2Expense +=
                row.shift2Expense;

            grandTotalExpense +=
                row.totalExpense;


            grandEasyPaisa +=
                row.easypaisa;


            grandClosingCash +=
                row.finalClosingCash;

        });


        // ==========================================
        // TOTAL SELECTED RANGE TIMING
        // ==========================================

        let totalTiming = "-";

        const firstRow =
            rows[0];

        const lastRow =
            rows[rows.length - 1];


        if (
            firstRow.startMs &&
            lastRow.endMs
        ) {

            totalTiming =
                `${formatTime(firstRow.startMs)} → ${formatTime(lastRow.endMs)}`;

        }


        // ==========================================
        // MONTH TITLE
        // ==========================================

        const monthTitle =
            formatMonthRange(
                dates.from,
                dates.to
            );


        // ==========================================
        // BUILD DAILY ROWS
        // ==========================================

        let rowsHtml = "";


        rows.forEach(row => {

            rowsHtml += `

                <tr>

                    <!-- DATE -->

                    <td class="report-center date-cell">

                        <strong>
                            ${row.date}
                        </strong>

                    </td>


                    <!-- SHIFT 1 COLLECTION -->

                    <td class="report-center">

                        Rs ${money(
                            row.shift1Collection
                        )}

                    </td>


                    <!-- SHIFT 2 COLLECTION -->

                    <td class="report-center">

                        Rs ${money(
                            row.shift2Collection
                        )}

                    </td>


                    <!-- TOTAL COLLECTION -->

                    <td
                        class="
                            report-center
                            total-column
                        "
                    >

                        <strong>
                            Rs ${money(
                                row.totalCollection
                            )}
                        </strong>

                    </td>


                    <!-- SHIFT 1 BALANCE -->

                    <td class="report-center">

                        Rs ${money(
                            row.shift1Balance
                        )}

                    </td>


                    <!-- SHIFT 2 BALANCE -->

                    <td class="report-center">

                        Rs ${money(
                            row.shift2Balance
                        )}

                    </td>


                    <!-- TOTAL BALANCE -->

                    <td
                        class="
                            report-center
                            total-column
                        "
                    >

                        <strong>
                            Rs ${money(
                                row.totalBalance
                            )}
                        </strong>

                    </td>


                    <!-- SHIFT 1 DISCOUNT -->

                    <td class="report-center">

                        Rs ${money(
                            row.shift1Discount
                        )}

                    </td>


                    <!-- SHIFT 2 DISCOUNT -->

                    <td class="report-center">

                        Rs ${money(
                            row.shift2Discount
                        )}

                    </td>


                    <!-- TOTAL DISCOUNT -->

                    <td
                        class="
                            report-center
                            total-column
                        "
                    >

                        <strong>
                            Rs ${money(
                                row.totalDiscount
                            )}
                        </strong>

                    </td>


                    <!-- SHIFT 1 EXPENSE -->

                    <td class="report-center">

                        Rs ${money(
                            row.shift1Expense
                        )}

                    </td>


                    <!-- SHIFT 2 EXPENSE -->

                    <td class="report-center">

                        Rs ${money(
                            row.shift2Expense
                        )}

                    </td>


                    <!-- TOTAL EXPENSE -->

                    <td
                        class="
                            report-center
                            total-column
                        "
                    >

                        <strong>
                            Rs ${money(
                                row.totalExpense
                            )}
                        </strong>

                    </td>


                    <!-- EASYPAISA -->

                    <td
                        class="
                            report-center
                            easypaisa-column
                        "
                    >
                    
                        <strong>
                            Rs ${money(
                                row.easypaisa
                            )}
                        </strong>
                    
                    </td>


                    <!-- FINAL CLOSING CASH -->

                    <td
                        class="
                            report-center
                            closing-cash-column
                        "
                    >

                        <strong>

                            Rs ${money(
                                row.finalClosingCash
                            )}

                        </strong>

                    </td>


                    <!-- COMBINED TIMING -->

                    <td
                        class="
                            report-center
                            combined-timing
                        "
                    >

                        ${row.combinedTiming}

                    </td>

                </tr>

            `;

        });


        // ==========================================
        // FINAL REPORT HTML
        // ==========================================

        box.innerHTML = `

            <style>

                /* =====================================
                   MAIN WRAPPER
                ===================================== */

                .game-report-wrapper {

                    width:100%;

                    overflow-x:auto;

                    margin-top:15px;

                    border-radius:14px;

                    background:
                        rgba(0,0,0,0.45);

                    border:
                        1px solid
                        rgba(0,255,204,0.25);

                }


                /* =====================================
                   MAIN TABLE
                ===================================== */

                .game-report-table {

                    width:100%;

                    min-width:2100px;

                    border-collapse:separate;

                    border-spacing:0;

                    table-layout:fixed;

                    color:#fff;

                }


                .game-report-table th {

                    padding:14px 8px;

                    text-align:center;

                    vertical-align:middle;

                    color:#00ffcc;

                    font-size:13px;

                    font-weight:800;

                    line-height:1.25;

                    background:
                        rgba(0,0,0,0.82);

                    border-right:
                        1px solid
                        rgba(0,255,204,0.22);

                    border-bottom:
                        1px solid
                        rgba(0,255,204,0.40);

                }


                .game-report-table td {

                    padding:13px 7px;

                    text-align:center;

                    vertical-align:middle;

                    font-size:13px;

                    font-weight:600;

                    background:
                        rgba(0,0,0,0.32);

                    border-right:
                        1px solid
                        rgba(0,255,204,0.15);

                    border-bottom:
                        1px solid
                        rgba(0,255,204,0.15);

                }


                .game-report-table tr:hover td {

                    background:
                        rgba(0,255,204,0.08);

                }


                /* =====================================
                   CENTER
                ===================================== */

                .report-center {

                    text-align:center !important;

                    vertical-align:middle !important;

                }


                .date-cell {

                    color:#fff;

                    font-weight:800;

                }


                /* =====================================
                   TOTAL COLUMNS
                ===================================== */

                .total-column {

                    color:#00ffcc;

                    font-weight:900 !important;

                    background:
                        rgba(0,255,204,0.06) !important;

                }

                /* =====================================
                   EASYPAISA HIGHLIGHT
                 ===================================== */
                
                .easypaisa-column {
                
                    color:#00ffcc !important;
                
                    font-weight:900 !important;
                
                    background:
                        rgba(0,255,204,0.06) !important;
                
                }


                /* =====================================
                   FINAL CASH
                ===================================== */

                .closing-cash-column {

                    color:#fff;

                    font-size:15px !important;

                    font-weight:900 !important;

                    background:
                        rgba(255,215,0,0.08) !important;

                }


                /* =====================================
                   COMBINED TIMING
                ===================================== */

                .combined-timing {

                    color:#00ffcc;

                    font-weight:800 !important;

                    line-height:1.4;

                }


                /* =====================================
                   TOTAL SUMMARY TITLE
                ===================================== */

                .report-total-title {

                    margin-top:25px;

                    padding:15px 18px;

                    border:
                        1px solid
                        rgba(0,255,204,0.35);

                    border-bottom:none;

                    border-radius:
                        12px 12px 0 0;

                    background:
                        rgba(0,0,0,0.72);

                    color:#00ffcc;

                    font-size:18px;

                    font-weight:900;

                    text-align:left;

                }


                /* =====================================
                   TOTAL SUMMARY TABLE
                ===================================== */

                .report-total-wrapper {

                    width:100%;

                    overflow-x:auto;

                    border-radius:
                        0 0 12px 12px;

                }


                .report-total-table {

                    width:100%;

                    min-width:2100px;

                    border-collapse:collapse;

                    table-layout:fixed;

                    color:#fff;

                }


                .report-total-table th {

                    padding:12px 7px;

                    text-align:center;

                    vertical-align:middle;

                    color:#00ffcc;

                    font-size:12px;

                    line-height:1.25;

                    background:
                        rgba(0,0,0,0.80);

                    border:
                        1px solid
                        rgba(0,255,204,0.25);

                }


                .report-total-table td {

                    padding:16px 7px;

                    text-align:center;

                    vertical-align:middle;

                    font-size:14px;

                    font-weight:900;

                    background:
                        rgba(0,255,204,0.05);

                    border:
                        1px solid
                        rgba(0,255,204,0.25);

                }


                .summary-total {

                    color:#00ffcc;

                    font-weight:900;

                }


                .summary-final {

                    color:#fff;

                    font-size:17px !important;

                    background:
                        rgba(255,215,0,0.08) !important;

                }


                /* =====================================
                   TOTAL TIMING
                ===================================== */

                .total-timing-box {

                    margin-top:12px;

                    padding:14px;

                    text-align:center;

                    border:
                        1px solid
                        rgba(0,255,204,0.30);

                    border-radius:10px;

                    background:
                        rgba(0,0,0,0.55);

                    color:#00ffcc;

                    font-weight:800;

                }


                /* =====================================
                   NOTE
                ===================================== */

                .report-note {

                    margin-top:12px;

                    padding:10px;

                    text-align:center;

                    color:#999;

                    font-size:12px;

                }

            </style>


            <!-- =====================================
                 TITLE
            ====================================== -->

            <h2
                style="
                    color:#00ffcc;
                    text-align:left;
                    margin-bottom:12px;
                "
            >
                🎟️ Game Report
            </h2>


            <!-- =====================================
                 DAILY REPORT
            ====================================== -->

            <div
                class="game-report-wrapper"
            >

                <table
                    class="game-report-table"
                >

                    <thead>

                        <tr>

                            <th>
                                Date
                            </th>


                            <th>
                                Shift 1<br>
                                Collection
                            </th>


                            <th>
                                Shift 2<br>
                                Collection
                            </th>


                            <th>
                                Total<br>
                                Collection
                            </th>


                            <th>
                                Shift 1<br>
                                Balance
                            </th>


                            <th>
                                Shift 2<br>
                                Balance
                            </th>


                            <th>
                                Total<br>
                                Balance
                            </th>


                            <th>
                                Shift 1<br>
                                Discount
                            </th>


                            <th>
                                Shift 2<br>
                                Discount
                            </th>


                            <th>
                                Total<br>
                                Discount
                            </th>


                            <th>
                                Shift 1<br>
                                Expense
                            </th>


                            <th>
                                Shift 2<br>
                                Expense
                            </th>


                            <th>
                                Total<br>
                                Expense
                            </th>


                            <th>
                                EasyPaisa
                            </th>


                            <th>
                                Final<br>
                                Closing Cash
                            </th>


                            <th>
                                Combined<br>
                                Timing
                            </th>

                        </tr>

                    </thead>


                    <tbody>

                        ${rowsHtml}

                    </tbody>

                </table>

            </div>


            <!-- =====================================
                 TOTAL SUMMARY
            ====================================== -->

            <div
                class="report-total-title"
            >

                📊 Total Summary
                (${monthTitle})

            </div>


            <div
                class="report-total-wrapper"
            >

                <table
                    class="report-total-table"
                >

                    <thead>

                        <tr>

                            <th>
                                Shift 1<br>
                                Collection
                            </th>

                            <th>
                                Shift 2<br>
                                Collection
                            </th>

                            <th>
                                Total<br>
                                Collection
                            </th>


                            <th>
                                Shift 1<br>
                                Balance
                            </th>

                            <th>
                                Shift 2<br>
                                Balance
                            </th>

                            <th>
                                Total<br>
                                Balance
                            </th>


                            <th>
                                Shift 1<br>
                                Discount
                            </th>

                            <th>
                                Shift 2<br>
                                Discount
                            </th>

                            <th>
                                Total<br>
                                Discount
                            </th>


                            <th>
                                Shift 1<br>
                                Expense
                            </th>

                            <th>
                                Shift 2<br>
                                Expense
                            </th>

                            <th>
                                Total<br>
                                Expense
                            </th>


                            <th>
                                EasyPaisa
                            </th>

                            <th>
                                Final<br>
                                Closing Cash
                            </th>

                        </tr>

                    </thead>


                    <tbody>

                        <tr>

                            <!-- COLLECTION -->

                            <td>
                                Rs ${money(
                                    grandShift1Collection
                                )}
                            </td>

                            <td>
                                Rs ${money(
                                    grandShift2Collection
                                )}
                            </td>

                            <td
                                class="
                                    summary-total
                                "
                            >
                                Rs ${money(
                                    grandTotalCollection
                                )}
                            </td>


                            <!-- BALANCE -->

                            <td>
                                Rs ${money(
                                    grandShift1Balance
                                )}
                            </td>

                            <td>
                                Rs ${money(
                                    grandShift2Balance
                                )}
                            </td>

                            <td
                                class="
                                    summary-total
                                "
                            >
                                Rs ${money(
                                    grandTotalBalance
                                )}
                            </td>


                            <!-- DISCOUNT -->

                            <td>
                                Rs ${money(
                                    grandShift1Discount
                                )}
                            </td>

                            <td>
                                Rs ${money(
                                    grandShift2Discount
                                )}
                            </td>

                            <td
                                class="
                                    summary-total
                                "
                            >
                                Rs ${money(
                                    grandTotalDiscount
                                )}
                            </td>


                            <!-- EXPENSE -->

                            <td>
                                Rs ${money(
                                    grandShift1Expense
                                )}
                            </td>

                            <td>
                                Rs ${money(
                                    grandShift2Expense
                                )}
                            </td>

                            <td
                                class="
                                    summary-total
                                "
                            >
                                Rs ${money(
                                    grandTotalExpense
                                )}
                            </td>


                            <!-- EASYPAISA -->

                            <td
                                class="
                                    summary-total
                                    easypaisa-column
                                "
                            >
                            
                                Rs ${money(
                                    grandEasyPaisa
                                )}
                            
                            </td>


                            <!-- FINAL CASH -->

                            <td
                                class="
                                    summary-final
                                "
                            >
                                Rs ${money(
                                    grandClosingCash
                                )}
                            </td>

                        </tr>

                    </tbody>

                </table>

            </div>


            <!-- =====================================
                 TOTAL TIMING
            ====================================== -->

            <div
                class="total-timing-box"
            >

                🕐 Selected Period Operational Timing

                <br>

                <span
                    style="
                        font-size:17px;
                        color:#fff;
                    "
                >
                    ${totalTiming}
                </span>

            </div>


            <div
                class="report-note"
            >

                ℹ️ Collection, Balance, Discount
                and Expenses are shown separately
                for Shift 1 and Shift 2.

            </div>

        `;


    } catch (err) {

        console.error(
            "❌ REPORT ERROR:",
            err
        );

        box.innerHTML = `

            <div
                style="
                    text-align:center;
                    padding:25px;
                    color:#ff6b6b;
                "
            >

                Error loading report ❌

            </div>

        `;

    }

}


// ======================================================
// SIMPLE REPORT HELPERS + NEW TRANSACTION REPORTS
// ======================================================
function reportBranchKey(value) {
    return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function reportDateValue(value) {
    if (!value) return null;
    if (value.toDate && typeof value.toDate === "function") return value.toDate();
    if (value.seconds) return new Date(value.seconds * 1000);
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function reportDateKey(date) {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit"
    }).format(date);
}

function reportMoney(value) {
    return "Rs " + Number(value || 0).toLocaleString("en-PK");
}

function reportEscape(value) {
    return String(value ?? "-").replace(/[&<>"']/g, ch => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[ch]);
}

function reportDateTime(value) {
    const date = reportDateValue(value);
    return date ? date.toLocaleString("en-PK", { timeZone: "Asia/Karachi", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "-";
}

async function getBranchCollection(collectionName) {
    const snap = await getDocs(collection(window.db, collectionName));
    const branchKey = reportBranchKey(sessionStorage.getItem("branch"));
    const records = [];
    snap.forEach(docSnap => {
        const data = docSnap.data();
        if (reportBranchKey(data.branch) !== branchKey) return;
        if (data.is_deleted === true) return;
        records.push({ id: docSnap.id, ...data });
    });
    return records;
}

function reportRecordsInRange(records, dates) {
    return records.filter(record => {
        const date = reportDateValue(record.created_at || record.date || record.timestamp);
        if (!date) return false;
        const key = reportDateKey(date);
        return key >= dates.fromKey && key <= dates.toKey;
    }).sort((a, b) => {
        const da = reportDateValue(a.created_at || a.date || a.timestamp)?.getTime() || 0;
        const db = reportDateValue(b.created_at || b.date || b.timestamp)?.getTime() || 0;
        return db - da;
    });
}

function reportTable(headers, rows, emptyText) {
    return '<div class="report-table-wrap"><table class="report-table"><thead><tr>' +
        headers.map(h => '<th>' + h + '</th>').join("") +
        '</tr></thead><tbody>' +
        (rows.length ? rows.join("") : '<tr><td colspan="' + headers.length + '" class="report-no-data">' + emptyText + '</td></tr>') +
        '</tbody></table></div>';
}

function reportSummaryCard(icon, label, value) {
    return '<div class="report-summary-card"><span>' + icon + '</span><small>' + label + '</small><strong>' + value + '</strong></div>';
}

function reportPeriodHeader(title, dates) {
    const branch = sessionStorage.getItem("branch") || "Branch";
    return '<div class="report-result-heading"><div><h3>' + title + '</h3><p>🏢 ' +
        reportEscape(branch) + ' &nbsp;·&nbsp; 📅 ' + dates.fromKey + ' → ' + dates.toKey +
        '</p></div></div>';
}

async function loadExpensesReport() {
    const dates = getDates();
    if (!dates) return;
    const box = document.getElementById("reportOutput");
    box.innerHTML = '<div class="report-loading">⏳ Expenses load ho rahe hain...</div>';
    const records = reportRecordsInRange(await getBranchCollection("expenses"), dates);
    const total = records.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const labour = records.filter(item => String(item.category || "").toLowerCase() === "labour");
    const other = records.filter(item => String(item.category || "").toLowerCase() !== "labour");
    const rows = records.map(item => '<tr><td>' + reportDateTime(item.created_at) + '</td><td>' +
        reportEscape(item.title) + '</td><td>' + (String(item.category || "").toLowerCase() === "labour" ? "👷 Labour" : "🧾 Other Exp") +
        '</td><td>' + reportEscape(item.type || "-") + '</td><td>' + reportEscape(item.shift || "-") +
        '</td><td class="amount-cell">' + reportMoney(item.amount) + '</td></tr>');
    box.innerHTML = reportPeriodHeader("💸 Expenses Report", dates) +
        '<div class="report-summary-grid">' +
        reportSummaryCard("💰", "Total Expenses", reportMoney(total)) +
        reportSummaryCard("👷", "Labour", reportMoney(labour.reduce((s, x) => s + Number(x.amount || 0), 0))) +
        reportSummaryCard("🧾", "Other Expenses", reportMoney(other.reduce((s, x) => s + Number(x.amount || 0), 0))) +
        reportSummaryCard("🧮", "Entries", records.length.toLocaleString("en-PK")) +
        '</div><h4>📋 Expense Transactions</h4>' +
        reportTable(["📅 Date & Time", "🏷️ Title", "🗂️ Category", "🔁 Type", "🌙 Shift", "💵 Amount"], rows, "Is date range mein koi expense nahi mila.");
}

async function loadEasyPaisaReport() {
    const dates = getDates();
    if (!dates) return;
    const box = document.getElementById("reportOutput");
    box.innerHTML = '<div class="report-loading">⏳ EasyPaisa entries load ho rahi hain...</div>';
    const records = reportRecordsInRange(await getBranchCollection("easypaisa"), dates);
    const total = records.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const rows = records.map(item => '<tr><td>' + reportDateTime(item.created_at) + '</td><td>' +
        reportEscape(item.note || "-") + '</td><td class="amount-cell">' + reportMoney(item.amount) + '</td></tr>');
    box.innerHTML = reportPeriodHeader("💳 EasyPaisa Report", dates) +
        '<div class="report-summary-grid">' +
        reportSummaryCard("💳", "Total EasyPaisa", reportMoney(total)) +
        reportSummaryCard("🧾", "Transactions", records.length.toLocaleString("en-PK")) +
        '</div><h4>📋 EasyPaisa Transactions</h4>' +
        reportTable(["📅 Date & Time", "📝 Note", "💰 Amount"], rows, "Is date range mein koi EasyPaisa entry nahi mili.");
}

async function loadCanteenReport() {
    const dates = getDates();
    if (!dates) return;
    const box = document.getElementById("reportOutput");
    box.innerHTML = '<div class="report-empty-state"><span>☕</span><strong>Canteen data source abhi repository mein available nahi</strong><small>Current GitHub code mein canteen sales collection ya canteen module nahi mila. Is liye fake/zero sales report show nahi ki ja rahi.</small></div>';
}

// ======================================================
// END NEW TRANSACTION REPORTS
// ======================================================

/// PRINTING FUNCTION report thermal printer

function printReportThermal() {

    const report =
        document.getElementById("reportOutput");

    if (!report) {

        alert("Report not found ❌");

        return;

    }


    const content =
        report.innerHTML;


    const fromDate =
        document.getElementById("fromDate")?.value || "-";


    const toDate =
        document.getElementById("toDate")?.value || "-";


    const branch =
        sessionStorage.getItem("branch") ||
        "Branch";


    const win =
        window.open(
            "",
            "_blank",
            "width=1200,height=800"
        );


    if (!win) {

        alert(
            "Print popup blocked ❌\n\nBrowser mein popups allow karo."
        );

        return;

    }


    const printHTML = `

<!DOCTYPE html>

<html>

<head>

<meta charset="UTF-8">

<title>Rasson Snooker Academy Report</title>

<style>

@page {

    size: A4 landscape;

    margin: 10mm;

}


* {

    box-sizing: border-box;

}


body {

    margin: 0;

    padding: 0;

    background: white;

    color: black;

    font-family: Arial, Helvetica, sans-serif;

    font-size: 10px;

}


.print-header {

    text-align: center;

    border-bottom: 2px solid black;

    padding-bottom: 8px;

    margin-bottom: 10px;

}


.print-header h1 {

    margin: 0;

    font-size: 20px;

    font-weight: 900;

}


.print-header h2 {

    margin: 3px 0;

    font-size: 15px;

}


.print-header div {

    font-size: 10px;

    margin-top: 3px;

}


#reportOutput {

    width: 100% !important;

    max-width: 100% !important;

    min-width: 0 !important;

    padding: 0 !important;

    margin: 0 !important;

    background: white !important;

    color: black !important;

}


#reportOutput h2 {

    display: none !important;

}


.game-report-wrapper {

    width: 100% !important;

    max-width: 100% !important;

    min-width: 0 !important;

    overflow: visible !important;

    padding: 0 !important;

    margin: 0 !important;

    background: white !important;

    border: none !important;

    box-shadow: none !important;

}


.game-report-table {

    width: 100% !important;

    min-width: 0 !important;

    table-layout: fixed !important;

    border-collapse: collapse !important;

    background: white !important;

    color: black !important;

}


.game-report-table th {

    background: #e5e5e5 !important;

    color: black !important;

    border: 1px solid black !important;

    padding: 5px 3px !important;

    font-size: 8px !important;

    font-weight: 900 !important;

    text-align: center !important;

}


.game-report-table td {

    background: white !important;

    color: black !important;

    border: 1px solid #555 !important;

    padding: 5px 3px !important;

    font-size: 8px !important;

    font-weight: 600 !important;

    text-align: center !important;

}


.report-total-wrapper {

    width: 100% !important;

    min-width: 0 !important;

    padding: 0 !important;

    margin: 10px 0 0 0 !important;

    background: white !important;

    color: black !important;

    border: none !important;

    box-shadow: none !important;

}


.report-total-title {

    background: #e5e5e5 !important;

    color: black !important;

    border: 1px solid black !important;

    padding: 5px !important;

    margin: 8px 0 0 0 !important;

    font-size: 10px !important;

    font-weight: 900 !important;

}


.report-total-table {

    width: 100% !important;

    min-width: 0 !important;

    table-layout: fixed !important;

    border-collapse: collapse !important;

    background: white !important;

    color: black !important;

}


.report-total-table th {

    background: #e5e5e5 !important;

    color: black !important;

    border: 1px solid black !important;

    padding: 5px 3px !important;

    font-size: 8px !important;

    font-weight: 900 !important;

    text-align: center !important;

}


.report-total-table td {

    background: white !important;

    color: black !important;

    border: 1px solid black !important;

    padding: 5px 3px !important;

    font-size: 9px !important;

    font-weight: 800 !important;

    text-align: center !important;

}


.total-timing-box {

    margin-top: 8px !important;

    padding: 5px !important;

    background: white !important;

    color: black !important;

    border: 1px solid black !important;

    text-align: center !important;

    font-size: 8px !important;

}


.report-note {

    color: #333 !important;

    font-size: 8px !important;

    text-align: center !important;

    margin-top: 5px !important;

}


tr {

    page-break-inside: avoid;

}


</style>

</head>

<body>


<div class="print-header">

    <h1>Rasson Snooker Academy</h1>

    <h2>${reportMeta[currentReport]?.title || "Branch Report"}</h2>

    <div>Branch: ${branch}</div>

    <div>

        From: ${fromDate}

        &nbsp;&nbsp; → &nbsp;&nbsp;

        To: ${toDate}

    </div>

</div>


<div id="reportOutput">

    ${content}

</div>


<div style="

    margin-top:10px;

    padding-top:5px;

    border-top:1px solid black;

    text-align:center;

    font-size:8px;

">

    Printed:

    ${new Date().toLocaleString("en-PK", {

        timeZone: "Asia/Karachi"

    })}

</div>


</body>

</html>

`;


    win.document.open();

    win.document.write(printHTML);

    win.document.close();


    setTimeout(() => {

        win.focus();

        win.print();

    }, 700);

}
// =====================================
// Load Inventory Function
// =====================================
  
async function loadInventoryReport() {
    const dates = getDates();
    if (!dates) return;
    const box = document.getElementById("reportOutput");
    box.innerHTML = '<div class="report-loading">⏳ Inventory load ho rahi hai...</div>';

    try {
        const logs = reportRecordsInRange(await getBranchCollection("inventory_logs"), dates);
        const currentItems = await getBranchCollection("inventory");
        let added = 0, sold = 0, deleted = 0;
        const addedByItem = {}, soldByItem = {}, stockRows = [];

        logs.forEach(item => {
            const name = String(item.item_name || item.name || "Unknown Item");
            const qty = Number(item.qty || 0);
            if (item.type === "add") {
                added += qty;
                addedByItem[name] = (addedByItem[name] || 0) + qty;
            } else if (item.type === "sale") {
                sold += qty;
                soldByItem[name] = (soldByItem[name] || 0) + qty;
            } else if (item.type === "delete") {
                deleted += qty;
            }
        });

        currentItems.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
        currentItems.forEach(item => stockRows.push('<tr><td>' + reportEscape(item.name) +
            '</td><td>' + Number(item.stock || 0).toLocaleString("en-PK") +
            '</td><td>' + reportMoney(item.price) + '</td><td>' + reportMoney(item.selling_price) + '</td></tr>'));

        const addRows = Object.entries(addedByItem).sort((a,b) => b[1]-a[1]).map(([name, qty]) =>
            '<tr><td>' + reportEscape(name) + '</td><td>' + qty.toLocaleString("en-PK") + '</td></tr>');
        const soldRows = Object.entries(soldByItem).sort((a,b) => b[1]-a[1]).map(([name, qty]) =>
            '<tr><td>' + reportEscape(name) + '</td><td>' + qty.toLocaleString("en-PK") + '</td></tr>');

        box.innerHTML = reportPeriodHeader("📦 Inventory Report", dates) +
            '<div class="report-summary-grid">' +
            reportSummaryCard("➕", "Items Added", added.toLocaleString("en-PK")) +
            reportSummaryCard("🛒", "Items Sold", sold.toLocaleString("en-PK")) +
            reportSummaryCard("🗑️", "Items Deleted", deleted.toLocaleString("en-PK")) +
            reportSummaryCard("📦", "Current Stock Items", currentItems.length.toLocaleString("en-PK")) +
            '</div><h4>➕ Added Items (Selected Period)</h4>' +
            reportTable(["📦 Item", "🔢 Quantity"], addRows, "Is period mein koi stock add nahi hua.") +
            '<h4>🛒 Sold Items (Selected Period)</h4>' +
            reportTable(["📦 Item", "🔢 Quantity"], soldRows, "Is period mein koi inventory sale log nahi mila.") +
            '<h4>📦 Current Stock Snapshot</h4>' +
            reportTable(["📦 Item", "🔢 Current Stock", "🏷️ Cost Price", "💰 Selling Price"], stockRows, "Current inventory empty hai.") +
            '<p class="report-footnote">ℹ️ Current Stock aaj ka live snapshot hai, selected date ke historical closing stock ka figure nahi.</p>';
    } catch (err) {
        console.error("INVENTORY REPORT ERROR:", err);
        box.innerHTML = '<div class="report-error-state">⚠️ Inventory report load nahi ho saki.</div>';
    }
}

document.getElementById("printReportBtn").onclick = printReportThermal;
