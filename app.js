const API_URL = "https://script.google.com/macros/s/AKfycbywoqrGJYdtHCR-wz0AegRoaBFL1HLjHKbh_U-e5Ez6HXx_-lkYhKehz6Kl6HWncDDyzA/exec";

// Cloud Synchronized Database Engine (Optimistic UI)
const DB = {
    cache: {
        userAccounts: [],
        activities: [],
        participants: [],
        records: []
    },
    
    isReady: false,

    async init() {
        try {
            const loginBtn = document.getElementById('login-btn');
            loginBtn.innerText = "連線到 Google 試算表中...";
            loginBtn.disabled = true;
            
            const res = await fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({ action: "getAll" })
            });
            const data = await res.json();
            
            this.cache.userAccounts = data.userAccounts || [];
            this.cache.activities = data.activities || [];
            this.cache.participants = data.participants || [];
            this.cache.records = data.records || [];
            
            this.isReady = true;
            loginBtn.innerText = "登入系統";
            loginBtn.disabled = false;
        } catch(e) {
            console.error("DB Init Error:", e);
            alert("雲端資料庫連線失敗，請檢查網址或稍後再試！");
            document.getElementById('login-btn').innerText = "登入系統 (連線錯誤)";
        }
    },

    getRecords() { return this.cache.records; },
    getActivities() { return this.cache.activities; },
    getParticipants() { return this.cache.participants; },

    saveRecord(record) {
        this.cache.records.push(record);
        this.sync("insert", { table: "records", row: record });
    },
    saveActivity(activity) {
        this.cache.activities.push(activity);
        this.sync("insert", { table: "activities", row: activity });
    },
    saveParticipant(p) {
        this.cache.participants.push(p);
        this.sync("insert", { table: "participants", row: p });
    },
    updateActivityMaterials(actId, materials) {
        let idx = this.cache.activities.findIndex(a => String(a.id) === String(actId));
        if (idx !== -1) { 
            this.cache.activities[idx].materials = materials; 
            this.sync("update", { table: "activities", idCol: "id", idVal: actId, updateKey: "materials", updateVal: materials });
        }
    },
    updateParticipantVerified(partId, isVerified) {
        let idx = this.cache.participants.findIndex(p => String(p.id) === String(partId));
        if (idx !== -1) {
            this.cache.participants[idx].isVerified = isVerified;
            this.sync("update", { table: "participants", idCol: "id", idVal: partId, updateKey: "isVerified", updateVal: isVerified });
        }
    },
    
    sync(action, payload) {
        // Fire and forget (Optimistic UI)
        fetch(API_URL, {
            method: "POST", 
            body: JSON.stringify({ action, payload })
        }).catch(e => console.error("Sync error:", e));
    }
};

// Start initialization exactly when app loads!
DB.init();

let currentUser = null;
let currentCategory = "全部";

// Elements
const els = {
    loginView: document.getElementById('login-view'),
    mainView: document.getElementById('main-view'),
    loginForm: document.getElementById('login-form'),
    tabs: document.querySelectorAll('.tab-pane'),
    navItems: document.querySelectorAll('.nav-item'),
    headerTitle: document.getElementById('header-title'),
    logoutBtn: document.getElementById('logout-btn')
};

// Nav
els.navItems.forEach(item => {
    item.addEventListener('click', () => {
        els.navItems.forEach(n => n.classList.remove('active'));
        els.tabs.forEach(t => {
            t.classList.add('hidden');
            t.classList.remove('active-tab');
        });
        item.classList.add('active');
        
        const targetTab = document.getElementById(item.dataset.target);
        targetTab.classList.remove('hidden');
        targetTab.classList.add('active-tab');
        
        els.headerTitle.innerText = item.dataset.title;
        refreshData();
    });
});

els.logoutBtn.addEventListener('click', () => {
    currentUser = null;
    els.mainView.classList.remove('active-view');
    els.loginView.classList.add('active-view');
});

// Category Filter
document.querySelectorAll('.filter-chip').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentCategory = btn.dataset.cat;
        renderPortfolio();
    });
});

// Login
els.loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if(!DB.isReady) {
        alert("正在為您從雲端同步最新資料 (Google Sheet) 中，請稍候再登入...");
        return;
    }
    currentUser = document.getElementById('username').value;
    els.loginView.classList.remove('active-view');
    els.mainView.classList.add('active-view');
    handleURL();
    refreshData();
});

// Initiate Activity
document.getElementById('initiate-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('act-name').value;
    const host = document.getElementById('act-host').value;
    const location = document.getElementById('act-location').value;
    
    // Format datetime string
    let timeStr = document.getElementById('act-time').value || "";
    if(timeStr) { timeStr = timeStr.replace('T', ' '); }
    
    const isPublic = document.getElementById('act-public').checked;
    
    const activity = { 
        id: Date.now().toString(), 
        name, host, location, 
        time: timeStr, 
        isPublic, 
        ownerAccount: currentUser, 
        materials: "" 
    };
    DB.saveActivity(activity);
    
    // Deep Link generating
    const url = new URL(window.location.href.split('?')[0]);
    url.searchParams.set('action', 'checkin');
    url.searchParams.set('name', name);
    url.searchParams.set('host', host);
    url.searchParams.set('acc', currentUser);
    
    const link = url.toString();
    document.getElementById('qr-url-display').innerText = link;
    document.getElementById('qr-result-box').classList.remove('hidden');
    
    QRCode.toCanvas(document.getElementById('qrcode-canvas'), link, { width: 220, margin: 2, scale: 5 });
    
    document.getElementById('test-deeplink-btn').onclick = () => window.location.href = link;
});

// Deep Link Parsing
function handleURL() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') === 'checkin' && currentUser) {
        showCheckInModal(
            params.get('name') || "", 
            params.get('host') || "", 
            params.get('acc') || ""
        );
        window.history.replaceState({}, document.title, window.location.pathname);
    }
}

// Check In Modal
const checkinModal = document.getElementById('checkin-modal');
let checkinHostAcc = "", checkinActName = "", checkinActHost = "";

function showCheckInModal(actName, actHost, hostAcc) {
    checkinActName = actName; checkinActHost = actHost; checkinHostAcc = hostAcc;
    document.getElementById('checkin-act-name').innerText = actName;
    document.getElementById('checkin-act-host').innerText = actHost;
    checkinModal.classList.remove('hidden');
}

document.getElementById('close-modal-btn').onclick = () => checkinModal.classList.add('hidden');

document.getElementById('checkin-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const sid = document.getElementById('checkin-id').value;
    const sname = document.getElementById('checkin-name').value;
    const dept = document.getElementById('checkin-dept').value;
    const ref = document.getElementById('checkin-reflection').value;
    
    DB.saveRecord({
        id: Date.now().toString(), 
        ownerAccount: currentUser, 
        title: checkinActName,
        category: "活動", 
        content: `【主辦單位】${checkinActHost}\n參加者學號：${sid}\n參加者姓名：${sname}\n系級：${dept}`,
        reflection: ref,
        date: new Date().toLocaleString()
    });
    
    DB.saveParticipant({
        id: Date.now().toString(), 
        attendeeAccount: currentUser, 
        hostAccount: checkinHostAcc,
        activityName: checkinActName, 
        studentID: sid, 
        studentName: sname, 
        department: dept,
        reflection: ref, 
        isVerified: false
    });
    
    alert("🎉 簽到成功！資料已立即自動同步匯入至 Google 雲端試算表中！");
    checkinModal.classList.add('hidden');
    refreshData();
});

// Rendering UI
function refreshData() {
    renderPortfolio();
    renderResources();
    renderDashboard();
}

function renderPortfolio() {
    const list = document.getElementById('portfolio-list');
    let records = DB.getRecords().filter(r => String(r.ownerAccount) === String(currentUser));
    
    if(currentCategory !== "全部") {
        records = records.filter(r => r.category === currentCategory);
    }
    
    if (!records.length) { 
        list.innerHTML = `<p style="color:gray;">無歷程紀錄。</p>`; 
        return; 
    }
    // 反轉陣列，最新的資料在最上面
    list.innerHTML = [...records].reverse().map(r => `
        <div class="card">
            <div class="card-header">
                <span class="card-title">${r.title || '未知'}</span>
                <span class="badge ${r.category==='活動'?'public':'private'}">${r.category || '未分類'}</span>
            </div>
            <div class="card-text">${(r.content || "").replace(/\n/g, '<br>')}</div>
            <div class="card-text" style="color:var(--text-secondary); font-style:italic; font-size:0.9em; margin-top:8px;">心得反思: ${r.reflection || ""}</div>
        </div>
    `).join('');
}

function renderResources() {
    const pubList = document.getElementById('public-resources-list');
    const priList = document.getElementById('private-resources-list');
    
    // Google Sheets 回傳的 Boolean 可能是字串 "true", "TRUE", "false", 空白 或 boolean
    const isTrue = (val) => val === true || val === "true" || val === "TRUE";

    const acts = DB.getActivities();
    const myVerifiedNames = DB.getParticipants()
        .filter(p => String(p.attendeeAccount) === String(currentUser) && isTrue(p.isVerified))
        .map(p => String(p.activityName));
    
    const publics = acts.filter(a => isTrue(a.isPublic));
    const privates = acts.filter(a => !isTrue(a.isPublic) && myVerifiedNames.includes(String(a.name)));
    
    const rend = arr => arr.length === 0 ? `<p style="color:gray;font-size:0.9em;">查無相關資料。</p>` : [...arr].reverse().map(a => `
        <div class="card">
            <div class="card-header">
                <span class="card-title"><i class="fa-solid fa-folder"></i> ${a.name}</span>
                <span class="badge ${isTrue(a.isPublic)?'public':'private'}">${isTrue(a.isPublic)?'全系公開':'專屬解鎖'}</span>
            </div>
            <div class="card-subtitle">主辦：${a.host} • 地點：${a.location || '無'}</div>
            <div style="margin-top:10px; padding:10px; background:rgba(59,130,246,0.1); border-radius:8px; font-size:0.9em;">
                ${a.materials ? `<a href="${a.materials}" target="_blank" style="color:var(--accent); font-weight:600;">點擊開啟講義雲端連結</a>` : '<span style="color:gray;">主辦方尚未上傳講義...</span>'}
            </div>
        </div>
    `).join('');
    pubList.innerHTML = rend(publics);
    priList.innerHTML = rend(privates);
}

function renderDashboard() {
    const actList = document.getElementById('my-activities-list');
    const attList = document.getElementById('my-attendees-list');
    
    const isTrue = (val) => val === true || val === "true" || val === "TRUE";
    
    const myActs = DB.getActivities().filter(a => String(a.ownerAccount) === String(currentUser));
    const myActNames = myActs.map(a => String(a.name));
    const myAtts = DB.getParticipants().filter(p => myActNames.includes(String(p.activityName)));
    
    actList.innerHTML = myActs.length ? [...myActs].reverse().map(a => `
        <div class="card">
            <div class="card-header">
                <span class="card-title">${a.name}</span>
                <span class="badge ${isTrue(a.isPublic)?'public':'private'}">${isTrue(a.isPublic)?'預設公開':'私密管制'}</span>
            </div>
            <input type="text" placeholder="更新結案教材... (貼上 Google Drive 等連結)" value="${a.materials||''}" 
                onchange="DB.updateActivityMaterials('${a.id}', this.value); refreshData();"
                style="padding:10px; font-size:0.9em; background:rgba(255,255,255,0.05); margin-top:8px;">
        </div>`).join('') : `<p style="color:gray;">尚無舉行紀錄</p>`;
        
    attList.innerHTML = myAtts.length ? [...myAtts].reverse().map(p => {
        let vf = isTrue(p.isVerified);
        return `
        <div class="card" style="box-shadow: ${vf ? '0 0 15px rgba(16,185,129,0.3)' : 'none'}">
            <div class="card-header"><span class="card-subtitle">${p.activityName}</span>
                <button class="badge ${vf ? 'public':'private'}" style="cursor:pointer; border:none;" onclick="toggleVerified('${p.id}', ${!vf})">
                    ${vf ? '<i class="fa-solid fa-check"></i> 解鎖授權成功' : '尚未核准 (點擊核准解鎖)'}
                </button>
            </div>
            <div class="card-title">${p.studentName} (${p.studentID})</div>
            <div class="card-text" style="color:gray; font-size:0.85em;">心得: ${p.reflection}</div>
        </div>`;
    }).join('') : `<p style="color:gray;">尚無待審核報名表</p>`;
}

// Global UI Helper
window.toggleVerified = function(partId, newStatus) {
    DB.updateParticipantVerified(partId, newStatus);
    refreshData();
}
