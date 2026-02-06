// State
let allData = [];
let filteredData = [];
let chartInstances = {};
let currentPage = 1;
const itemsPerPage = 10;
let currentSort = { column: null, direction: 'asc' };
let currentUser = sessionStorage.getItem('airbnb_user') || null;
// Lazy Rendering State
let currentTab = 'overview'; // Default tab
let renderFlags = {
    overview: true,
    charts: true,
    table: true,
    cleaning: true,
    authors: true
};

// Register Chart Plugin
// Chart.register(ChartDataLabels); // Removed as requested

// Pastel Palette
const pastelColors = [
    '#FF9AA2', '#FFB7B2', '#FFDAC1', '#E2F0CB', '#B5EAD7', '#C7CEEA',
    '#90E0EF', '#CAF0F8', '#F9DCC4', '#FEC89A'
];

// Common Chart Options with Data Labels
const commonChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
        legend: { display: false }
        // datalabels removed
    }
};

// DOM Elements
const elements = {
    loadingOverlay: document.getElementById('loadingOverlay'),
    // Page Containers
    loginPage: document.getElementById('loginPage'),
    dashboardPage: document.getElementById('dashboardPage'),

    // Auth Elements
    loginForm: document.getElementById('loginForm'),
    logoutBtn: document.getElementById('logoutBtn'),
    userProfile: document.getElementById('userProfile'),
    userNameDisplay: document.getElementById('userNameDisplay'),

    filters: {
        city: document.getElementById('filterCity'),
        roomType: document.getElementById('filterRoomType'),
        propertyType: document.getElementById('filterPropertyType'),
        priceMin: document.getElementById('priceMin'),
        priceMax: document.getElementById('priceMax'),
        clearBtn: document.getElementById('clearFiltersBtn')
    },
    kpi: {
        totalListings: document.getElementById('kpiTotalListings'),
        avgPrice: document.getElementById('kpiAvgPrice'),
        avgReviews: document.getElementById('kpiAvgReviews'),
        avgRating: document.getElementById('kpiAvgRating')
    },
    topCitiesList: document.getElementById('topCitiesList'),
    charts: {
        topCities: document.getElementById('chartTopCities'),
        avgPrice: document.getElementById('chartAvgPrice'),
        roomType: document.getElementById('chartRoomType'),
        propType: document.getElementById('chartPropType'),
        priceDist: document.getElementById('chartPriceDist'),
        ratingRoom: document.getElementById('chartRatingRoom')
    },
    table: {
        body: document.querySelector('#dataTable tbody'),
        countInfo: document.getElementById('tableCountInfo'),
        searchInput: document.getElementById('searchInput'),
        prevBtn: document.getElementById('prevPageBtn'),
        nextBtn: document.getElementById('nextPageBtn'),
        pageInfo: document.getElementById('pageInfo'),
        headers: document.querySelectorAll('#dataTable th')
    },
    exportBtn: document.getElementById('exportBtn'),
    tabs: document.querySelectorAll('.tab-btn'),
    tabContents: document.querySelectorAll('.tab-content')
};

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    // Check Auth Status First
    checkAuthStatus();

    // Always setup listeners
    setupEventListeners();
});

// 0. Authentication Logic
function checkAuthStatus() {
    if (currentUser) {
        showDashboard();
    } else {
        showLogin();
    }
}

function showLogin() {
    elements.loginPage.classList.remove('hidden');
    elements.dashboardPage.classList.add('hidden');
    // Hide loader if it was showing
    elements.loadingOverlay.style.display = 'none';
}

function showDashboard() {
    elements.loginPage.classList.add('hidden');
    elements.dashboardPage.classList.remove('hidden');
    elements.userNameDisplay.innerHTML = `<i class="fa-solid fa-user-circle"></i> ${currentUser}`;

    // Load Data only when entering dashboard
    if (allData.length === 0) {
        elements.loadingOverlay.style.display = 'flex';
        loadData();
    } else {
        // Just trigger a resize to fix chart rendering issues on hidden canvas
        window.dispatchEvent(new Event('resize'));
    }
}

function login(username) {
    currentUser = username;
    sessionStorage.setItem('airbnb_user', username);
    showDashboard();
}

function logout() {
    currentUser = null;
    sessionStorage.removeItem('airbnb_user');
    showLogin();
}

// 1. Data Loading & Cleaning
function loadData() {
    console.time('parse');
    Papa.parse('assets/data/California_airbnb2.csv', {
        download: true,
        header: true,
        worker: false, // Worker cannot handle functions (transformHeader), so we disable it. 
        skipEmptyLines: true,
        transformHeader: h => h.trim(),
        complete: (results) => {
            console.timeEnd('parse');
            processData(results.data);
            elements.loadingOverlay.style.display = 'none';
        },
        error: (err) => {
            console.timeEnd('parse');
            console.error('Error loading CSV:', err);
            alert('ไม่สามารถโหลดไฟล์ CSV ได้ กรุณาตรวจสอบว่าไฟล์อยู่ใน assets/data/');
            elements.loadingOverlay.style.display = 'none';
        }
    });
}

function processData(rawData) {
    allData = rawData.map(row => {
        const cleanRow = {};
        for (let key in row) {
            cleanRow[key.trim()] = row[key];
        }

        let price = 0;
        if (cleanRow.price) {
            price = parseFloat(cleanRow.price.toString().replace(/[$,]/g, ''));
        }

        const reviews = parseInt(cleanRow.number_of_reviews) || 0;
        const rating = parseFloat(cleanRow.review_scores_rating) || 0;
        const city = cleanRow.City || 'Unknown';
        const roomType = cleanRow.room_type || 'Unknown';
        const propertyType = cleanRow.property_type || 'Unknown';

        return {
            ...cleanRow,
            price: isNaN(price) ? 0 : price,
            number_of_reviews: reviews,
            review_scores_rating: rating,
            City: city,
            room_type: roomType,
            property_type: propertyType
        };
    }).filter(row => row.price > 0);

    filteredData = [...allData];
    populateFilters();

    // Initial Render: Force update all, then render current
    markAllAsDirty();

    console.time('render');
    renderCurrentTab();
    console.timeEnd('render');
}

// 2. Filters Logic
function populateFilters() {
    const cities = [...new Set(allData.map(d => d.City))].sort();
    const roomTypes = [...new Set(allData.map(d => d.room_type))].sort();
    const propertyTypes = [...new Set(allData.map(d => d.property_type))].sort();

    fillSelect(elements.filters.city, cities);
    fillSelect(elements.filters.roomType, roomTypes);
    fillSelect(elements.filters.propertyType, propertyTypes);
}

function fillSelect(selectElement, items) {
    items.forEach(item => {
        const option = document.createElement('option');
        option.value = item;
        option.textContent = item;
        selectElement.appendChild(option);
    });
}

function applyFilters() {
    const cityVal = elements.filters.city.value;
    const roomTypeVal = elements.filters.roomType.value;
    const propTypeVal = elements.filters.propertyType.value;
    const minPrice = parseFloat(elements.filters.priceMin.value) || 0;
    const maxPrice = parseFloat(elements.filters.priceMax.value) || Infinity;

    filteredData = allData.filter(item => {
        return (cityVal === 'all' || item.City === cityVal) &&
            (roomTypeVal === 'all' || item.room_type === roomTypeVal) &&
            (propTypeVal === 'all' || item.property_type === propTypeVal) &&
            (item.price >= minPrice && item.price <= maxPrice);
    });

    currentPage = 1;

    // When filters change, everything needs to be updated eventually
    markAllAsDirty();
    // But we only immediately update what the user sees
    renderCurrentTab();
}

function markAllAsDirty() {
    renderFlags.overview = true;
    renderFlags.charts = true;
    renderFlags.table = true;
    renderFlags.cleaning = true;
    renderFlags.authors = true;
}

// 3. Render Orchestrator (Lazy Loading)
function renderCurrentTab() {
    // 1. Always update KPIs/Overview stats if they are dirty? 
    // Actually, users usually want to see KPIs updated immediately even if on other tabs? 
    // No, "If a page is not open, don't load data".
    // So we firmly respect currentTab.

    switch (currentTab) {
        case 'overview':
            if (renderFlags.overview) {
                updateKPIs();
                updateTopCities();
                renderFlags.overview = false;
            }
            break;
        case 'charts':
            if (renderFlags.charts) {
                updateCharts();
                renderFlags.charts = false;
            }
            break;
        case 'table':
            if (renderFlags.table) {
                updateTable();
                renderFlags.table = false;
            }
            break;
        case 'cleaning':
        case 'authors':
            // Static content mostly, but good practice to have the hook
            renderFlags[currentTab] = false;
            break;
    }
}

function updateKPIs() {
    const total = filteredData.length;
    const totalRevenue = filteredData.reduce((sum, item) => sum + item.price, 0);
    const avgPrice = total ? (totalRevenue / total).toFixed(2) : 0;
    const totalReviews = filteredData.reduce((sum, item) => sum + item.number_of_reviews, 0);
    const avgReviews = total ? (totalReviews / total).toFixed(0) : 0;
    const totalRating = filteredData.reduce((sum, item) => sum + item.review_scores_rating, 0);
    const avgRating = total ? (totalRating / total).toFixed(2) : 0;

    elements.kpi.totalListings.textContent = total.toLocaleString();
    elements.kpi.avgPrice.textContent = `$${parseFloat(avgPrice).toLocaleString()}`;
    elements.kpi.avgReviews.textContent = parseInt(avgReviews).toLocaleString();
    elements.kpi.avgRating.textContent = avgRating;
}

function updateTopCities() {
    const cityCounts = {};
    filteredData.forEach(d => {
        cityCounts[d.City] = (cityCounts[d.City] || 0) + 1;
    });

    const sortedCities = Object.entries(cityCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);

    elements.topCitiesList.innerHTML = sortedCities.map((city, index) => `
        <div class="city-item">
            <div class="city-rank">#${index + 1}</div>
            <div class="city-name">${city[0]}</div>
            <div class="city-count">${city[1].toLocaleString()} Listings</div>
        </div>
    `).join('');
}

// 4. Charts Logic
// 4. Charts Logic
function updateCharts() {
    // Check if charts tab is active to avoid unnecessary updates
    if (currentTab !== 'charts') {
        renderFlags.charts = true; // Mark as dirty ensuring update when tab is visited
        return;
    }

    const cityCounts = {};
    filteredData.forEach(d => cityCounts[d.City] = (cityCounts[d.City] || 0) + 1);
    const top10Cities = Object.entries(cityCounts).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const top10Labels = top10Cities.map(d => d[0]);
    const top10Data = top10Cities.map(d => d[1]);

    updateChart('topCities', 'bar', elements.charts.topCities, {
        labels: top10Labels,
        datasets: [{
            label: 'จำนวนที่พัก',
            data: top10Data,
            backgroundColor: pastelColors[0],
            borderRadius: 5
        }]
    }, commonChartOptions);


    // Chart 2: Avg Price by City
    const avgPriceByCity = top10Cities.map(cityData => {
        const city = cityData[0];
        const cityItems = filteredData.filter(d => d.City === city);
        const avg = cityItems.reduce((acc, curr) => acc + curr.price, 0) / cityItems.length;
        return avg;
    });

    updateChart('avgPrice', 'bar', elements.charts.avgPrice, {
        labels: top10Labels,
        datasets: [{
            label: 'ราคาเฉลี่ย ($)',
            data: avgPriceByCity,
            backgroundColor: pastelColors[1],
            borderRadius: 5
        }]
    }, commonChartOptions);


    // Chart 3: Room Type
    const roomTypeCounts = {};
    filteredData.forEach(d => roomTypeCounts[d.room_type] = (roomTypeCounts[d.room_type] || 0) + 1);

    updateChart('roomType', 'doughnut', elements.charts.roomType, {
        labels: Object.keys(roomTypeCounts),
        datasets: [{
            data: Object.values(roomTypeCounts),
            backgroundColor: [pastelColors[2], pastelColors[3], pastelColors[4], pastelColors[5]],
        }]
    }, {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { position: 'bottom' }
        }
    });


    // Chart 4: Top 5 Prop Types
    const propTypeCounts = {};
    filteredData.forEach(d => propTypeCounts[d.property_type] = (propTypeCounts[d.property_type] || 0) + 1);
    const top5Props = Object.entries(propTypeCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);

    updateChart('propType', 'bar', elements.charts.propType, {
        labels: top5Props.map(d => d[0]),
        datasets: [{
            label: 'จำนวนที่พัก',
            data: top5Props.map(d => d[1]),
            backgroundColor: pastelColors[5],
            borderRadius: 5
        }]
    }, {
        ...commonChartOptions,
        indexAxis: 'y',
        scales: {
            x: { beginAtZero: true },
            y: { grid: { display: false } }
        }
    });


    // Chart 5: Price Distribution (Horizontal Bar)
    const priceRanges = { '<$100': 0, '$100-200': 0, '$200-300': 0, '$300-500': 0, '>$500': 0 };
    filteredData.forEach(d => {
        if (d.price < 100) priceRanges['<$100']++;
        else if (d.price < 200) priceRanges['$100-200']++;
        else if (d.price < 300) priceRanges['$200-300']++;
        else if (d.price < 500) priceRanges['$300-500']++;
        else priceRanges['>$500']++;
    });

    updateChart('priceDist', 'bar', elements.charts.priceDist, {
        labels: Object.keys(priceRanges),
        datasets: [{
            label: 'จำนวนที่พัก',
            data: Object.values(priceRanges),
            backgroundColor: pastelColors.slice(0, 5),
            borderRadius: 5
        }]
    }, {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { display: false },
            datalabels: commonChartOptions.plugins.datalabels
        }
    });


    // Chart 6: Rating (Horizontal Bar)
    const ratingsByRoom = {};
    const roomCountsForRating = {};
    filteredData.forEach(d => {
        if (!ratingsByRoom[d.room_type]) {
            ratingsByRoom[d.room_type] = 0;
            roomCountsForRating[d.room_type] = 0;
        }
        if (d.review_scores_rating) {
            ratingsByRoom[d.room_type] += d.review_scores_rating;
            roomCountsForRating[d.room_type]++;
        }
    });

    const roomTypeLabels = Object.keys(ratingsByRoom);
    const avgRatings = roomTypeLabels.map(rt => {
        return roomCountsForRating[rt] ? (ratingsByRoom[rt] / roomCountsForRating[rt]).toFixed(2) : 0;
    });

    updateChart('ratingRoom', 'bar', elements.charts.ratingRoom, {
        labels: roomTypeLabels,
        datasets: [{
            label: 'Rating เฉลี่ย',
            data: avgRatings,
            backgroundColor: pastelColors[0],
            borderRadius: 5
        }]
    }, {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { display: false }
        },
        scales: {
            x: {
                min: 0,
                max: 5
            }
        }
    });
}

function updateChart(key, type, canvas, data, options) {
    if (chartInstances[key]) {
        // Update existing chart
        chartInstances[key].data = data;
        // Optionally update options if needed, but usually data is enough
        // chartInstances[key].options = options; 
        chartInstances[key].update();
    } else {
        // Create new chart
        chartInstances[key] = new Chart(canvas, {
            type: type,
            data: data,
            options: options
        });
    }
}

// 5. Table Logic
function updateTable() {
    const searchText = elements.table.searchInput.value.toLowerCase();
    let tableData = filteredData.filter(d =>
        (d.name && d.name.toLowerCase().includes(searchText))
    );

    if (currentSort.column) {
        tableData.sort((a, b) => {
            let valA = a[currentSort.column];
            let valB = b[currentSort.column];
            if (typeof valA === 'string') {
                valA = valA.toLowerCase();
                valB = valB.toLowerCase();
            }
            if (valA < valB) return currentSort.direction === 'asc' ? -1 : 1;
            if (valA > valB) return currentSort.direction === 'asc' ? 1 : -1;
            return 0;
        });
    }

    const totalItems = tableData.length;
    const totalPages = Math.ceil(totalItems / itemsPerPage) || 1;
    currentPage = Math.min(currentPage, totalPages);

    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const currentData = tableData.slice(startIndex, endIndex);

    elements.table.body.innerHTML = currentData.map(d => `
        <tr>
            <td>${d.name || '-'}</td>
            <td>${d.City}</td>
            <td>${d.Zone || '-'}</td>
            <td>${d.room_type}</td>
            <td>${d.property_type}</td>
            <td>$${d.price.toLocaleString()}</td>
            <td>${d.number_of_reviews}</td>
            <td>${d.review_scores_rating}</td>
        </tr>
    `).join('');

    elements.table.countInfo.textContent = `แสดง ${Math.min(endIndex, totalItems)} จาก ${totalItems.toLocaleString()} รายการ`;
    elements.table.pageInfo.textContent = `หน้า ${currentPage} / ${totalPages}`;
    elements.table.prevBtn.disabled = currentPage === 1;
    elements.table.nextBtn.disabled = currentPage === totalPages;
}

// 6. UI Interaction
function setupEventListeners() {
    Object.values(elements.filters).forEach(el => {
        if (el && el.tagName === 'SELECT') el.addEventListener('change', applyFilters);
        if (el && el.tagName === 'INPUT') el.addEventListener('input', debounce(applyFilters, 300));
    });

    elements.filters.clearBtn.addEventListener('click', () => {
        elements.filters.city.value = 'all';
        elements.filters.roomType.value = 'all';
        elements.filters.propertyType.value = 'all';
        elements.filters.priceMin.value = '';
        elements.filters.priceMax.value = '';
        elements.table.searchInput.value = '';
        applyFilters();
    });

    elements.tabs.forEach(btn => {
        btn.addEventListener('click', () => {
            elements.tabs.forEach(b => b.classList.remove('active'));
            elements.tabContents.forEach(c => c.classList.remove('active'));
            btn.classList.add('active');

            const tabId = btn.getAttribute('data-tab');
            document.getElementById(tabId).classList.add('active');

            // Update state and Trigger lazy render
            currentTab = tabId;
            renderCurrentTab();
        });
    });

    elements.table.prevBtn.addEventListener('click', () => {
        if (currentPage > 1) {
            currentPage--;
            renderFlags.table = true; // Mark as needed for render (though we are already on table tab)
            updateTable();
        }
    });

    elements.table.nextBtn.addEventListener('click', () => {
        currentPage++;
        renderFlags.table = true;
        updateTable();
    });

    elements.table.searchInput.addEventListener('input', () => {
        currentPage = 1;
        renderFlags.table = true;
        updateTable();
    });

    elements.table.headers.forEach(th => {
        th.addEventListener('click', () => {
            const column = th.getAttribute('data-sort');
            if (currentSort.column === column) {
                currentSort.direction = currentSort.direction === 'asc' ? 'desc' : 'asc';
            } else {
                currentSort.column = column;
                currentSort.direction = 'asc';
            }
            renderFlags.table = true;
            updateTable();
        });
    });

    elements.exportBtn.addEventListener('click', exportDocx);

    // Auth Events
    elements.loginForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const username = document.getElementById('username').value;
        if (username) {
            login(username);
        }
    });

    elements.logoutBtn.addEventListener('click', logout);
}

// 7. DOCX Export Logic (New)
// 7. DOCX Export Logic (New)
function exportDocx() {
    // Lazy load docx library if not present
    if (typeof docx === 'undefined') {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/docx@7.1.0/build/index.min.js';
        script.onload = () => {
            generateDocx(); // Call the actual generation logic after load
        };
        script.onerror = () => {
            alert('ไม่สามารถโหลดไลบรารีสำหรับสร้างรายงานได้ (docx) กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต');
        };
        document.head.appendChild(script);

        // Notify user loading is happening (optional, but good UX)
        const btn = elements.exportBtn;
        const originalText = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังโหลดไลบรารี...';
        btn.disabled = true;

        // Restore button state after some time or inside generateDocx
        // We will restore it inside generateDocx for precision
    } else {
        generateDocx();
    }
}

function generateDocx() {
    // Restore button state if it was loading
    elements.exportBtn.innerHTML = '<i class="fa-solid fa-file-word"></i> ส่งออกรายงาน (Docx)';
    elements.exportBtn.disabled = false;

    const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, HeadingLevel, AlignmentType } = docx;

    const date = new Date().toLocaleString('th-TH');
    const totalListings = elements.kpi.totalListings.textContent;
    const avgPrice = elements.kpi.avgPrice.textContent;
    const cityFilter = elements.filters.city.value;

    // Create KPI Table
    const kpiTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
            new TableRow({
                children: [
                    new TableCell({ children: [new Paragraph({ text: "หัวข้อ", bold: true })] }),
                    new TableCell({ children: [new Paragraph({ text: "รายละเอียด", bold: true })] }),
                ],
            }),
            new TableRow({ children: [new TableCell({ children: [new Paragraph("วันที่ดึงข้อมูล")] }), new TableCell({ children: [new Paragraph(date)] })] }),
            new TableRow({ children: [new TableCell({ children: [new Paragraph("ผู้ใช้งาน")] }), new TableCell({ children: [new Paragraph(currentUser || 'Guest')] })] }),
            new TableRow({ children: [new TableCell({ children: [new Paragraph("จำนวนรายการทั้งหมด")] }), new TableCell({ children: [new Paragraph(totalListings)] })] }),
            new TableRow({ children: [new TableCell({ children: [new Paragraph("ราคาเฉลี่ย")] }), new TableCell({ children: [new Paragraph(avgPrice)] })] }),
            new TableRow({ children: [new TableCell({ children: [new Paragraph("เงื่อนไขการกรอง (City)")] }), new TableCell({ children: [new Paragraph(cityFilter)] })] }),
        ],
    });

    // Create Document
    const doc = new Document({
        sections: [{
            properties: {},
            children: [
                new Paragraph({
                    text: "รายงานสรุปข้อมูล California Airbnb",
                    heading: HeadingLevel.TITLE,
                    alignment: AlignmentType.CENTER,
                }),
                new Paragraph({ text: "" }), // Spacer
                new Paragraph({
                    text: "สรุปข้อมูลภาพรวม (Overview)",
                    heading: HeadingLevel.HEADING_1,
                }),
                kpiTable,
                new Paragraph({ text: "" }), // Spacer
                // Footer
                new Paragraph({
                    children: [
                        new TextRun({
                            text: "รายงานนี้ถูกสร้างขึ้นอัตโนมัติจากระบบ California Airbnb Dashboard",
                            italics: true,
                            size: 20, // 10pt
                            color: "888888"
                        }),
                    ],
                    alignment: AlignmentType.CENTER,
                }),
            ],
        }],
    });

    // Generate and Download
    Packer.toBlob(doc).then((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "Airbnb_Report.docx";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    });
}

function debounce(func, wait) {
    let timeout;
    return function (...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(this, args), wait);
    };
}
