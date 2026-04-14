/* =============================================
   NutriGuide – Main Application JavaScript
   USDA FoodData Central API Integration
   ============================================= */

// ===== CONFIGURATION =====
const CONFIG = {
  USDA_BASE: 'https://api.nal.usda.gov/fdc/v1',
  DEFAULT_API_KEY: 'DEMO_KEY',  // Replace with your own key in Settings
  DEMO_KEY_NOTICE: true
};

// ===== STATE =====
let state = {
  user: null,         // { email, firstName, lastName, passwordHash }
  profile: null,      // diet profile
  apiKey: null,
  darkMode: false,
  currentPage: 'page-splash',
  currentTab: 'tab-dashboard',
  foodLog: {},        // { 'YYYY-MM-DD': { breakfast: [], lunch: [], dinner: [], snacks: [] } }
  waterToday: 0,
  scanPage: 1,
  scanQuery: '',
  scanDataType: '',
  scanTotalPages: 1,
  selectedFoodData: null,   // for modal
  currentLogMeal: 'breakfast', // target meal for log modal
  dietTags: [],
  allergyTags: [],
  conditionTags: [],
  selectedActivity: '',
  selectedGoal: '',
};

// ===== PERSISTENCE =====
function saveState() {
  const toSave = {
    user: state.user,
    profile: state.profile,
    apiKey: state.apiKey,
    darkMode: state.darkMode,
    foodLog: state.foodLog,
  };
  localStorage.setItem('nutriguide_state', JSON.stringify(toSave));
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem('nutriguide_state') || '{}');
    if (saved.user) state.user = saved.user;
    if (saved.profile) state.profile = saved.profile;
    if (saved.apiKey) state.apiKey = saved.apiKey;
    if (saved.darkMode) state.darkMode = saved.darkMode;
    if (saved.foodLog) state.foodLog = saved.foodLog;
  } catch (e) { }
}

// ===== INIT =====
document.addEventListener('DOMContentLoaded', () => {
  loadState();
  if (state.darkMode) {
    document.body.classList.add('dark-mode');
    const tog = document.getElementById('dark-mode-toggle');
    if (tog) tog.checked = true;
  }
  // Load API key input
  const apiKeyInput = document.getElementById('api-key-input');
  if (apiKeyInput && state.apiKey) apiKeyInput.value = state.apiKey;

  if (state.user && state.profile) {
    launchApp();
  } else if (state.user && !state.profile) {
    showPage('page-profile-setup');
  } else {
    showPage('page-splash');
  }
});

// ===== PAGE NAVIGATION =====
function showPage(pageId) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const page = document.getElementById(pageId);
  if (page) page.classList.add('active');
  state.currentPage = pageId;
  window.scrollTo(0, 0);
}

function launchApp() {
  populateSidebarUser();
  showPage('page-app');
  switchTab(document.querySelector('[data-tab="tab-dashboard"]'));
  initDashboard();
}

// ===== SIDEBAR =====
function toggleSidebar() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  const isOpen = sidebar.classList.contains('open');
  sidebar.classList.toggle('open', !isOpen);
  overlay.classList.toggle('visible', !isOpen);
}

function switchTab(el) {
  if (!el) return;
  const tabId = el.getAttribute('data-tab');
  document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const tab = document.getElementById(tabId);
  if (tab) tab.classList.add('active');
  el.classList.add('active');
  state.currentTab = tabId;
  const titles = {
    'tab-dashboard': 'Dashboard',
    'tab-scan': 'Food Scanner',
    'tab-search': 'Food Search',
    'tab-meal-plan': 'Meal Plans',
    'tab-tracker': 'Food Log',
    'tab-profile': 'My Profile',
    'tab-settings': 'Settings'
  };
  const title = document.getElementById('topbar-title');
  if (title) title.textContent = titles[tabId] || '';

  // Init tab-specific
  if (tabId === 'tab-dashboard') initDashboard();
  if (tabId === 'tab-meal-plan') generateMealPlan();
  if (tabId === 'tab-profile') renderProfile();
  if (tabId === 'tab-tracker') initTracker();
  if (tabId === 'tab-settings') loadSettingsPage();

  // Close sidebar on mobile
  if (window.innerWidth < 768) toggleSidebar();
}

// ===== AUTH =====
function simpleHash(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return hash.toString(36);
}

function doLogin(e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim().toLowerCase();
  const pass = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');

  // Check stored users
  const users = JSON.parse(localStorage.getItem('nutriguide_users') || '{}');
  const u = users[email];
  if (!u) {
    showError(errEl, 'No account found with this email.');
    return;
  }
  if (u.passwordHash !== simpleHash(pass)) {
    showError(errEl, 'Incorrect password.');
    return;
  }
  state.user = u;
  // Load user-specific profile
  const profileKey = `nutriguide_profile_${email}`;
  const savedProfile = JSON.parse(localStorage.getItem(profileKey) || 'null');
  state.profile = savedProfile;
  const logKey = `nutriguide_log_${email}`;
  state.foodLog = JSON.parse(localStorage.getItem(logKey) || '{}');

  saveState();
  hideError(errEl);
  if (state.profile) {
    launchApp();
  } else {
    showPage('page-profile-setup');
  }
}

function doRegister(e) {
  e.preventDefault();
  const fname = document.getElementById('reg-fname').value.trim();
  const lname = document.getElementById('reg-lname').value.trim();
  const email = document.getElementById('reg-email').value.trim().toLowerCase();
  const pass = document.getElementById('reg-password').value;
  const confirm = document.getElementById('reg-confirm').value;
  const errEl = document.getElementById('reg-error');

  if (pass !== confirm) { showError(errEl, 'Passwords do not match.'); return; }
  if (pass.length < 6) { showError(errEl, 'Password must be at least 6 characters.'); return; }

  const users = JSON.parse(localStorage.getItem('nutriguide_users') || '{}');
  if (users[email]) { showError(errEl, 'An account with this email already exists.'); return; }

  const user = { email, firstName: fname, lastName: lname, passwordHash: simpleHash(pass) };
  users[email] = user;
  localStorage.setItem('nutriguide_users', JSON.stringify(users));

  state.user = user;
  state.profile = null;
  state.foodLog = {};
  saveState();
  hideError(errEl);
  showPage('page-profile-setup');
}

function doLogout() {
  // Save user-specific data
  if (state.user) {
    const profileKey = `nutriguide_profile_${state.user.email}`;
    if (state.profile) localStorage.setItem(profileKey, JSON.stringify(state.profile));
    const logKey = `nutriguide_log_${state.user.email}`;
    localStorage.setItem(logKey, JSON.stringify(state.foodLog));
  }
  state.user = null;
  state.profile = null;
  state.foodLog = {};
  saveState();
  showPage('page-splash');
}

function showError(el, msg) { el.textContent = msg; el.classList.remove('hidden'); }
function hideError(el) { el.classList.add('hidden'); }

function togglePwd(inputId, btn) {
  const inp = document.getElementById(inputId);
  if (!inp) return;
  const isPass = inp.type === 'password';
  inp.type = isPass ? 'text' : 'password';
  btn.innerHTML = isPass ? '<i class="fas fa-eye-slash"></i>' : '<i class="fas fa-eye"></i>';
}

// ===== PROFILE SETUP =====
let currentSetupStep = 1;
const setupData = {};

function nextStep(step) {
  if (!validateStep(currentSetupStep)) return;
  collectStepData(currentSetupStep);
  currentSetupStep = step;
  updateSetupSteps(step);
}

function prevStep(step) {
  collectStepData(currentSetupStep);
  currentSetupStep = step;
  updateSetupSteps(step);
}

function updateSetupSteps(active) {
  document.querySelectorAll('.setup-step').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(`setup-step-${active}`);
  if (el) el.classList.add('active');
  document.querySelectorAll('.step').forEach(s => {
    const n = parseInt(s.getAttribute('data-step'));
    s.classList.remove('active', 'completed');
    if (n === active) s.classList.add('active');
    else if (n < active) s.classList.add('completed');
  });
}

function validateStep(step) {
  const errEl = document.getElementById('setup-error');
  if (step === 1) {
    const dob = document.getElementById('s-dob').value;
    const gender = document.getElementById('s-gender').value;
    if (!dob) { if (errEl) showError(errEl, 'Please enter your date of birth.'); alert('Please enter your date of birth.'); return false; }
    return true;
  }
  if (step === 2) {
    const h = document.getElementById('s-height').value;
    const w = document.getElementById('s-weight').value;
    if (!h || !w) { alert('Please enter your height and weight.'); return false; }
    if (!state.selectedActivity) { alert('Please select your activity level.'); return false; }
    return true;
  }
  return true;
}

function collectStepData(step) {
  if (step === 1) {
    setupData.dob = document.getElementById('s-dob').value;
    setupData.gender = document.getElementById('s-gender').value;
    setupData.phone = document.getElementById('s-phone').value;
  }
  if (step === 2) {
    setupData.height = parseFloat(document.getElementById('s-height').value) || 0;
    setupData.heightUnit = document.getElementById('s-height-unit').value;
    setupData.weight = parseFloat(document.getElementById('s-weight').value) || 0;
    setupData.weightUnit = document.getElementById('s-weight-unit').value;
    setupData.activity = state.selectedActivity;
  }
  if (step === 3) {
    setupData.diet = [...state.dietTags];
    setupData.allergies = [...state.allergyTags];
    setupData.conditions = [...state.conditionTags];
  }
  if (step === 4) {
    setupData.goal = state.selectedGoal;
    setupData.calorieAdj = parseInt(document.getElementById('s-calorie-adj').value) || 0;
  }
}

function calcBMI() {
  let heightCm = parseFloat(document.getElementById('s-height').value) || 0;
  let weightKg = parseFloat(document.getElementById('s-weight').value) || 0;
  const hUnit = document.getElementById('s-height-unit').value;
  const wUnit = document.getElementById('s-weight-unit').value;

  if (hUnit === 'ft') heightCm = heightCm * 30.48;
  if (wUnit === 'lbs') weightKg = weightKg * 0.453592;

  if (!heightCm || !weightKg) return;

  const bmi = weightKg / Math.pow(heightCm / 100, 2);
  const bmiRounded = Math.round(bmi * 10) / 10;

  let cat = '', catColor = '';
  if (bmi < 18.5) { cat = 'Underweight'; catColor = '#3b82f6'; }
  else if (bmi < 25) { cat = 'Normal weight ✓'; catColor = '#22c55e'; }
  else if (bmi < 30) { cat = 'Overweight'; catColor = '#f97316'; }
  else { cat = 'Obese'; catColor = '#ef4444'; }

  setupData.bmi = bmiRounded;
  document.getElementById('bmi-value').textContent = bmiRounded;
  document.getElementById('bmi-cat').textContent = cat;
  document.getElementById('bmi-cat').style.color = catColor;
  document.getElementById('bmi-display').classList.remove('hidden');
}

// Listen to height/weight changes
document.addEventListener('DOMContentLoaded', () => {
  const hInp = document.getElementById('s-height');
  const wInp = document.getElementById('s-weight');
  if (hInp) hInp.addEventListener('input', calcBMI);
  if (wInp) wInp.addEventListener('input', calcBMI);
});

function selectActivity(el) {
  document.querySelectorAll('.activity-card').forEach(c => c.classList.remove('selected'));
  el.classList.add('selected');
  state.selectedActivity = el.getAttribute('data-val');
}

function toggleTag(el, type) {
  const val = el.getAttribute('data-val');
  if (val === 'none') {
    // Deselect all others
    el.closest('.tag-grid').querySelectorAll('.tag-btn').forEach(t => t.classList.remove('selected'));
    el.classList.add('selected');
    if (type === 'diet') state.dietTags = ['none'];
    if (type === 'allergy') state.allergyTags = ['none'];
    if (type === 'condition') state.conditionTags = ['none'];
    return;
  }
  // Deselect "none"
  const noneBtn = el.closest('.tag-grid').querySelector('[data-val="none"]');
  if (noneBtn) noneBtn.classList.remove('selected');

  el.classList.toggle('selected');
  const arr = type === 'diet' ? state.dietTags : (type === 'allergy' ? state.allergyTags : state.conditionTags);
  const idx = arr.indexOf(val);
  if (idx > -1) arr.splice(idx, 1);
  else arr.push(val);
  // Remove 'none' from array
  const noneIdx = arr.indexOf('none');
  if (noneIdx > -1) arr.splice(noneIdx, 1);
}

function selectGoal(el) {
  document.querySelectorAll('.goal-card').forEach(c => c.classList.remove('selected'));
  el.classList.add('selected');
  state.selectedGoal = el.getAttribute('data-val');
}

function updateCalorieAdj(val) {
  const el = document.getElementById('calorie-adj-val');
  const n = parseInt(val);
  if (el) el.textContent = n > 0 ? `+${n} kcal/day` : (n < 0 ? `${n} kcal/day` : '±0 kcal/day');
}

function saveProfile() {
  collectStepData(4);
  const errEl = document.getElementById('setup-error');
  if (!setupData.dob) { showError(errEl, 'Please complete all required steps.'); return; }
  if (!setupData.height || !setupData.weight) { showError(errEl, 'Please enter your height and weight.'); return; }
  if (!setupData.goal) { showError(errEl, 'Please select your primary goal.'); return; }

  // Calculate age
  const dob = new Date(setupData.dob);
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;

  // Normalize to metric
  let heightCm = setupData.height;
  let weightKg = setupData.weight;
  if (setupData.heightUnit === 'ft') heightCm = setupData.height * 30.48;
  if (setupData.weightUnit === 'lbs') weightKg = setupData.weight * 0.453592;

  const bmi = weightKg / Math.pow(heightCm / 100, 2);

  // Calculate TDEE
  const tdee = calcTDEE(weightKg, heightCm, age, setupData.gender, setupData.activity || 'moderate');
  const dailyCals = Math.round(tdee + (setupData.calorieAdj || 0));

  state.profile = {
    ...setupData,
    age,
    heightCm: Math.round(heightCm),
    weightKg: Math.round(weightKg * 10) / 10,
    bmi: Math.round(bmi * 10) / 10,
    tdee: Math.round(tdee),
    dailyCalories: dailyCals,
    macros: calcMacros(dailyCals, setupData.goal || 'maintain'),
    completedAt: new Date().toISOString()
  };

  // Save profile under user key
  if (state.user) {
    const profileKey = `nutriguide_profile_${state.user.email}`;
    localStorage.setItem(profileKey, JSON.stringify(state.profile));
  }
  saveState();
  launchApp();
}

function calcTDEE(kg, cm, age, gender, activity) {
  // Mifflin-St Jeor BMR
  let bmr;
  if (gender === 'female') {
    bmr = 10 * kg + 6.25 * cm - 5 * age - 161;
  } else {
    bmr = 10 * kg + 6.25 * cm - 5 * age + 5;
  }
  const multipliers = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    active: 1.725,
    very_active: 1.9
  };
  return bmr * (multipliers[activity] || 1.55);
}

function calcMacros(calories, goal) {
  // Protein 25–35%, Carbs 40–55%, Fat 20–35%
  let pRatio = 0.30, cRatio = 0.45, fRatio = 0.25;
  if (goal === 'gain_muscle') { pRatio = 0.35; cRatio = 0.45; fRatio = 0.20; }
  if (goal === 'lose_weight') { pRatio = 0.35; cRatio = 0.40; fRatio = 0.25; }
  if (goal === 'keto' || (state.profile && state.profile.diet && state.profile.diet.includes('keto'))) {
    pRatio = 0.30; cRatio = 0.05; fRatio = 0.65;
  }
  return {
    protein: Math.round((calories * pRatio) / 4),
    carbs: Math.round((calories * cRatio) / 4),
    fat: Math.round((calories * fRatio) / 9),
    fiber: 28
  };
}

// ===== SIDEBAR USER =====
function populateSidebarUser() {
  if (!state.user) return;
  const fullName = `${state.user.firstName} ${state.user.lastName}`;
  const initials = (state.user.firstName[0] + (state.user.lastName[0] || '')).toUpperCase();
  setText('sidebar-name', fullName);
  setText('sidebar-email', state.user.email);
  setContent('sidebar-avatar', initials);
  setContent('topbar-avatar', initials);
}

function setText(id, val) { const el = document.getElementById(id); if (el) el.textContent = val; }
function setContent(id, val) { const el = document.getElementById(id); if (el) el.textContent = val; }

// ===== DASHBOARD =====
function initDashboard() {
  if (!state.user || !state.profile) return;

  // Welcome message
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  setText('welcome-msg', `${greeting}, ${state.user.firstName}! 👋`);
  setText('welcome-sub', `Daily goal: ${state.profile.dailyCalories} kcal. You're doing great!`);

  // Today date
  const today = getTodayStr();
  const el = document.getElementById('today-date');
  if (el) el.textContent = formatDate(today);

  // Calorie goal
  setText('cal-goal', state.profile.dailyCalories);

  // Load today's log totals
  updateCalorieSummary();

  // Water
  const waterKey = `nutriguide_water_${today}`;
  state.waterToday = parseInt(localStorage.getItem(waterKey) || '0');
  renderWater();

  // Recommendations
  renderRecommendations();
}

function getTodayStr() {
  return new Date().toISOString().split('T')[0];
}

function formatDate(str) {
  return new Date(str + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function updateCalorieSummary() {
  const today = getTodayStr();
  const log = state.foodLog[today] || {};
  let totalCal = 0, totalProtein = 0, totalCarbs = 0, totalFat = 0, totalFiber = 0;

  ['breakfast', 'lunch', 'dinner', 'snacks'].forEach(meal => {
    (log[meal] || []).forEach(item => {
      const factor = (item.serving || 100) / 100;
      totalCal += (item.calories || 0) * factor;
      totalProtein += (item.protein || 0) * factor;
      totalCarbs += (item.carbs || 0) * factor;
      totalFat += (item.fat || 0) * factor;
      totalFiber += (item.fiber || 0) * factor;
    });
  });

  totalCal = Math.round(totalCal);
  const goal = state.profile ? state.profile.dailyCalories : 2000;
  const remaining = Math.max(0, goal - totalCal);

  setText('cal-consumed', totalCal);
  setText('cal-remaining', remaining);
  setText('water-count', state.waterToday);

  // Macro bars
  if (state.profile && state.profile.macros) {
    const m = state.profile.macros;
    setBarWidth('bar-protein', totalProtein, m.protein);
    setBarWidth('bar-carbs', totalCarbs, m.carbs);
    setBarWidth('bar-fat', totalFat, m.fat);
    setBarWidth('bar-fiber', totalFiber, m.fiber);
    setPct('pct-protein', totalProtein, m.protein);
    setPct('pct-carbs', totalCarbs, m.carbs);
    setPct('pct-fat', totalFat, m.fat);
    setPct('pct-fiber', totalFiber, m.fiber);
  }

  // Today's meals list
  renderTodayMeals(log);
}

function setBarWidth(id, consumed, goal) {
  const el = document.getElementById(id);
  if (el) el.style.width = Math.min(100, Math.round((consumed / (goal || 1)) * 100)) + '%';
}

function setPct(id, consumed, goal) {
  const el = document.getElementById(id);
  if (el) el.textContent = Math.min(100, Math.round((consumed / (goal || 1)) * 100)) + '%';
}

function renderTodayMeals(log) {
  const container = document.getElementById('today-meals');
  if (!container) return;
  const items = [];
  ['breakfast', 'lunch', 'dinner', 'snacks'].forEach(meal => {
    (log[meal] || []).forEach(item => {
      items.push({ ...item, meal });
    });
  });
  if (!items.length) {
    container.innerHTML = `<div class="empty-state"><i class="fas fa-bowl-food"></i><p>No meals logged today. Use the Food Log or search for foods!</p></div>`;
    return;
  }
  container.innerHTML = items.map(item => {
    const factor = (item.serving || 100) / 100;
    const cal = Math.round((item.calories || 0) * factor);
    return `<div class="meal-log-item">
      <div class="food-info">
        <div class="food-name">${escHtml(item.name)}</div>
        <div class="food-meta">${capitalize(item.meal)} · ${item.serving || 100}g</div>
      </div>
      <span class="food-cal-badge">${cal} kcal</span>
      <button class="delete-btn" onclick="removeFoodFromLog('${getTodayStr()}','${item.meal}','${item.id}')"><i class="fas fa-trash"></i></button>
    </div>`;
  }).join('');
}

// ===== WATER TRACKER =====
function renderWater() {
  const container = document.getElementById('water-glasses');
  if (!container) return;
  let html = '';
  for (let i = 0; i < 8; i++) {
    const filled = i < state.waterToday;
    html += `<div class="water-glass ${filled ? 'filled' : ''}" onclick="setWater(${i + 1})">
      <i class="fas fa-glass-water"></i>
    </div>`;
  }
  container.innerHTML = html;
  setText('water-count', state.waterToday);
}

function addWater() {
  if (state.waterToday < 12) {
    state.waterToday++;
    const key = `nutriguide_water_${getTodayStr()}`;
    localStorage.setItem(key, state.waterToday);
    renderWater();
  }
}

function resetWater() {
  state.waterToday = 0;
  const key = `nutriguide_water_${getTodayStr()}`;
  localStorage.setItem(key, 0);
  renderWater();
}

function setWater(n) {
  state.waterToday = n;
  const key = `nutriguide_water_${getTodayStr()}`;
  localStorage.setItem(key, n);
  renderWater();
}

// ===== FOOD RECOMMENDATIONS =====
const FOOD_LIBRARY = [
  // Format: { name, emoji, calories, protein, carbs, fat, fiber, tags, reason }
  { name: 'Grilled Chicken Breast', emoji: '🍗', calories: 165, protein: 31, carbs: 0, fat: 3.6, fiber: 0, tags: ['high-protein', 'low-carb'], reason: 'Excellent lean protein source' },
  { name: 'Brown Rice', emoji: '🍚', calories: 216, protein: 5, carbs: 45, fat: 1.8, fiber: 3.5, tags: ['whole-grain', 'complex-carbs'], reason: 'Slow-digesting complex carbs' },
  { name: 'Salmon Fillet', emoji: '🐟', calories: 208, protein: 28, carbs: 0, fat: 10, fiber: 0, tags: ['high-protein', 'omega-3'], reason: 'Rich in omega-3 fatty acids' },
  { name: 'Avocado', emoji: '🥑', calories: 160, protein: 2, carbs: 9, fat: 15, fiber: 7, tags: ['healthy-fat', 'fiber'], reason: 'Healthy monounsaturated fats' },
  { name: 'Greek Yogurt', emoji: '🥛', calories: 100, protein: 17, carbs: 6, fat: 0.7, fiber: 0, tags: ['high-protein', 'probiotic'], reason: 'High protein with probiotics' },
  { name: 'Spinach', emoji: '🥬', calories: 23, protein: 2.9, carbs: 3.6, fat: 0.4, fiber: 2.2, tags: ['low-calorie', 'iron', 'vitamins'], reason: 'Nutrient-dense leafy green' },
  { name: 'Almonds', emoji: '🌰', calories: 579, protein: 21, carbs: 22, fat: 50, fiber: 12.5, tags: ['healthy-fat', 'vitamin-e'], reason: 'Great source of vitamin E and healthy fats' },
  { name: 'Sweet Potato', emoji: '🍠', calories: 86, protein: 1.6, carbs: 20, fat: 0.1, fiber: 3, tags: ['vitamin-a', 'complex-carbs'], reason: 'Rich in beta-carotene and fiber' },
  { name: 'Eggs', emoji: '🥚', calories: 155, protein: 13, carbs: 1.1, fat: 11, fiber: 0, tags: ['complete-protein', 'b-vitamins'], reason: 'Complete amino acid profile' },
  { name: 'Oatmeal', emoji: '🥣', calories: 389, protein: 17, carbs: 66, fat: 7, fiber: 11, tags: ['fiber', 'complex-carbs', 'heart-healthy'], reason: 'Beta-glucan for heart health' },
  { name: 'Blueberries', emoji: '🫐', calories: 57, protein: 0.7, carbs: 14, fat: 0.3, fiber: 2.4, tags: ['antioxidants', 'low-calorie'], reason: 'Powerful antioxidants' },
  { name: 'Broccoli', emoji: '🥦', calories: 34, protein: 2.8, carbs: 7, fat: 0.4, fiber: 2.6, tags: ['vitamin-c', 'cruciferous'], reason: 'High in vitamin C and K' },
  { name: 'Quinoa', emoji: '🌾', calories: 368, protein: 14, carbs: 64, fat: 6, fiber: 7, tags: ['complete-protein', 'gluten-free'], reason: 'Complete protein grain' },
  { name: 'Banana', emoji: '🍌', calories: 89, protein: 1.1, carbs: 23, fat: 0.3, fiber: 2.6, tags: ['potassium', 'quick-energy'], reason: 'Quick energy with potassium' },
  { name: 'Lentils', emoji: '🫘', calories: 353, protein: 26, carbs: 60, fat: 1, fiber: 31, tags: ['plant-protein', 'fiber', 'iron'], reason: 'High fiber plant protein' },
  { name: 'Cottage Cheese', emoji: '🧀', calories: 98, protein: 11, carbs: 3.4, fat: 4.3, fiber: 0, tags: ['high-protein', 'low-fat'], reason: 'Low-fat high protein snack' },
  { name: 'Walnuts', emoji: '🌰', calories: 654, protein: 15, carbs: 14, fat: 65, fiber: 7, tags: ['omega-3', 'brain-health'], reason: 'Brain-boosting omega-3s' },
  { name: 'Tomatoes', emoji: '🍅', calories: 18, protein: 0.9, carbs: 3.9, fat: 0.2, fiber: 1.2, tags: ['lycopene', 'low-calorie'], reason: 'Lycopene antioxidant' },
  { name: 'Apple', emoji: '🍎', calories: 52, protein: 0.3, carbs: 14, fat: 0.2, fiber: 2.4, tags: ['fiber', 'vitamin-c', 'pectin'], reason: 'Dietary fiber and pectin' },
  { name: 'Tofu', emoji: '🫘', calories: 76, protein: 8, carbs: 1.9, fat: 4.8, fiber: 0.3, tags: ['plant-protein', 'calcium'], reason: 'Complete plant protein' },
  { name: 'Tuna (canned)', emoji: '🐟', calories: 132, protein: 29, carbs: 0, fat: 1, fiber: 0, tags: ['high-protein', 'low-fat'], reason: 'Lean protein powerhouse' },
  { name: 'Black Beans', emoji: '🫘', calories: 341, protein: 22, carbs: 63, fat: 1.4, fiber: 15, tags: ['plant-protein', 'fiber'], reason: 'High fiber plant protein' },
  { name: 'Kale', emoji: '🥬', calories: 35, protein: 2.9, carbs: 4.4, fat: 1.5, fiber: 4.1, tags: ['vitamin-k', 'calcium', 'superfood'], reason: 'Superfood packed with vitamins' },
  { name: 'Orange', emoji: '🍊', calories: 47, protein: 0.9, carbs: 12, fat: 0.1, fiber: 2.4, tags: ['vitamin-c', 'immune-boost'], reason: 'Immune-boosting vitamin C' },
  { name: 'Whole Grain Bread', emoji: '🍞', calories: 247, protein: 13, carbs: 41, fat: 3.4, fiber: 7, tags: ['fiber', 'whole-grain'], reason: 'Complex carbs with fiber' },
];

function renderRecommendations() {
  const container = document.getElementById('reco-foods');
  if (!container) return;
  const profile = state.profile;
  if (!profile) {
    container.innerHTML = `<div class="empty-state"><i class="fas fa-carrot"></i><p>Complete your profile to get personalized recommendations!</p></div>`;
    return;
  }

  const allergies = profile.allergies || [];
  const diet = profile.diet || [];
  const goal = profile.goal || 'maintain';
  const conditions = profile.conditions || [];

  // Filter and score foods
  let scored = FOOD_LIBRARY.map(food => {
    let score = 50;
    // Goal-based scoring
    if (goal === 'lose_weight') {
      score += (food.protein / 5);
      score -= (food.calories / 20);
      score += (food.fiber * 2);
    } else if (goal === 'gain_muscle') {
      score += (food.protein * 2);
      score += (food.carbs / 10);
    } else if (goal === 'boost_energy') {
      score += (food.carbs / 5);
      score += (food.fiber);
    } else {
      score += (food.fiber * 1.5);
    }

    // Allergy filter
    if (allergies.includes('milk') && (food.name.includes('Yogurt') || food.name.includes('Cheese'))) score -= 200;
    if (allergies.includes('eggs') && food.name.includes('Eggs')) score -= 200;
    if (allergies.includes('fish') && (food.name.includes('Salmon') || food.name.includes('Tuna'))) score -= 200;
    if (allergies.includes('tree_nuts') && (food.name.includes('Almonds') || food.name.includes('Walnuts'))) score -= 200;
    if (allergies.includes('soy') && food.name.includes('Tofu')) score -= 200;

    // Diet filter
    if (diet.includes('vegan') && (food.tags.includes('complete-protein') && (food.name.includes('Chicken') || food.name.includes('Salmon') || food.name.includes('Tuna') || food.name.includes('Eggs') || food.name.includes('Yogurt') || food.name.includes('Cheese')))) score -= 200;
    if (diet.includes('vegetarian') && (food.name.includes('Chicken') || food.name.includes('Salmon') || food.name.includes('Tuna'))) score -= 200;

    // Condition-based
    if (conditions.includes('diabetes')) {
      score -= (food.carbs / 3);
      score += (food.fiber * 2);
    }
    if (conditions.includes('hypertension')) {
      if (food.tags.includes('potassium')) score += 15;
    }
    if (conditions.includes('heart_disease')) {
      if (food.tags.includes('omega-3')) score += 15;
    }

    return { ...food, score };
  });

  // Sort and take top 12
  scored.sort((a, b) => b.score - a.score);
  const top = scored.filter(f => f.score > 0).slice(0, 12);

  container.innerHTML = top.map(f => `
    <div class="reco-card" onclick="showFoodDetailFromLib('${escAttr(f.name)}')">
      <div class="reco-emoji">${f.emoji}</div>
      <div class="reco-name">${escHtml(f.name)}</div>
      <div class="reco-cal">${f.calories} kcal/100g</div>
      <div class="reco-reason">${escHtml(f.reason)}</div>
      <div class="reco-tags">
        ${f.tags.slice(0, 3).map(t => `<span class="reco-tag">${t}</span>`).join('')}
      </div>
    </div>
  `).join('');
}

// ===== USDA API =====
function getApiKey() {
  return state.apiKey || CONFIG.DEFAULT_API_KEY;
}

async function searchUSDA(query, dataType = '', page = 1, pageSize = 20) {
  const key = getApiKey();
  const params = new URLSearchParams({
    query,
    api_key: key,
    pageNumber: page,
    pageSize,
  });
  if (dataType) params.append('dataType', dataType);

  const url = `${CONFIG.USDA_BASE}/foods/search?${params}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`USDA API error: ${res.status}`);
  return await res.json();
}

async function getFoodDetail(fdcId) {
  const key = getApiKey();
  const url = `${CONFIG.USDA_BASE}/food/${fdcId}?api_key=${key}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`USDA API error: ${res.status}`);
  return await res.json();
}

async function searchByBarcode(upc) {
  const key = getApiKey();
  const url = `${CONFIG.USDA_BASE}/foods/search?query=${encodeURIComponent(upc)}&dataType=Branded&api_key=${key}&pageSize=20`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`USDA API error: ${res.status}`);
  return await res.json();
}

// Extract calories from nutrients array
function extractNutrient(nutrients, names) {
  if (!nutrients) return null;
  for (const n of nutrients) {
    if (names.some(name => (n.nutrientName || n.name || '').toLowerCase().includes(name.toLowerCase()))) {
      return n.value || n.amount || null;
    }
  }
  return null;
}

function parseUSDAFood(food) {
  const nutrients = food.foodNutrients || [];
  const calories = extractNutrient(nutrients, ['energy', 'calories']) ||
    extractNutrient(nutrients, ['Energy']) || 0;
  const protein = extractNutrient(nutrients, ['protein']) || 0;
  const carbs = extractNutrient(nutrients, ['carbohydrate']) || 0;
  const fat = extractNutrient(nutrients, ['total lipid', 'fat']) || 0;
  const fiber = extractNutrient(nutrients, ['fiber', 'dietary fiber']) || 0;
  const sugar = extractNutrient(nutrients, ['sugars', 'total sugars']) || 0;
  const sodium = extractNutrient(nutrients, ['sodium']) || 0;
  const calcium = extractNutrient(nutrients, ['calcium']) || 0;
  const iron = extractNutrient(nutrients, ['iron']) || 0;
  const vitC = extractNutrient(nutrients, ['vitamin c']) || 0;

  return {
    fdcId: food.fdcId,
    name: food.description || food.lowercaseDescription || 'Unknown',
    brand: food.brandOwner || food.brandName || food.additionalDescriptions || '',
    dataType: food.dataType || '',
    calories: Math.round(calories),
    protein: Math.round(protein * 10) / 10,
    carbs: Math.round(carbs * 10) / 10,
    fat: Math.round(fat * 10) / 10,
    fiber: Math.round(fiber * 10) / 10,
    sugar: Math.round(sugar * 10) / 10,
    sodium: Math.round(sodium),
    calcium: Math.round(calcium),
    iron: Math.round(iron * 10) / 10,
    vitC: Math.round(vitC * 10) / 10,
    gtin: food.gtinUpc || '',
    ingredients: food.ingredients || ''
  };
}

// ===== FOOD SCANNER =====
let scanDebounce;
function debouncedScanSearch(val) {
  clearTimeout(scanDebounce);
  if (val.length < 2) return;
  scanDebounce = setTimeout(() => doScanSearch(), 500);
}

async function doScanSearch() {
  const query = document.getElementById('scan-name-input').value.trim();
  const dataType = document.getElementById('scan-datatype').value;
  const pageSize = parseInt(document.getElementById('scan-pagesize').value) || 20;
  if (!query) return;
  state.scanQuery = query;
  state.scanDataType = dataType;
  state.scanPage = 1;
  await runScanSearch(query, dataType, 1, pageSize);
}

async function doBarcodeSearch() {
  const upc = document.getElementById('scan-barcode-input').value.trim();
  if (!upc) return;
  showLoading('scan-loading');
  hidePagination();
  try {
    const data = await searchByBarcode(upc);
    renderScanResults(data.foods || []);
  } catch (e) {
    renderScanError(e.message);
  } finally {
    hideLoading('scan-loading');
  }
}

async function runScanSearch(query, dataType, page, pageSize) {
  showLoading('scan-loading');
  hidePagination();
  clearScanResults();
  try {
    const data = await searchUSDA(query, dataType, page, pageSize);
    state.scanTotalPages = Math.ceil((data.totalHits || 0) / pageSize);
    renderScanResults(data.foods || []);
    renderPagination(page, state.scanTotalPages, pageSize);
  } catch (e) {
    renderScanError(e.message);
  } finally {
    hideLoading('scan-loading');
  }
}

function renderScanResults(foods) {
  const container = document.getElementById('scan-results');
  if (!container) return;
  if (!foods.length) {
    container.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><i class="fas fa-search"></i><p>No results found. Try a different search term or check your API key in Settings.</p></div>`;
    return;
  }
  container.innerHTML = foods.map(f => {
    const parsed = parseUSDAFood(f);
    return `<div class="food-result-card" onclick='showFoodModal(${JSON.stringify(parsed)})'>
      <div class="food-rc-name">${escHtml(parsed.name)}</div>
      ${parsed.brand ? `<div class="food-rc-brand">${escHtml(parsed.brand)}</div>` : ''}
      <div><span class="food-rc-cals">${parsed.calories}</span> <span class="food-rc-cal-label">kcal/100g</span></div>
      <div class="food-rc-macros">
        <span class="macro-chip p">P: ${parsed.protein}g</span>
        <span class="macro-chip c">C: ${parsed.carbs}g</span>
        <span class="macro-chip f">F: ${parsed.fat}g</span>
      </div>
      <span class="food-rc-type">${escHtml(parsed.dataType || 'USDA')}</span>
    </div>`;
  }).join('');
}

function renderScanError(msg) {
  const container = document.getElementById('scan-results');
  if (container) container.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><i class="fas fa-triangle-exclamation"></i><p>Error: ${escHtml(msg)}</p><p>If this is a rate limit issue, please get your own API key in Settings.</p></div>`;
}

function clearScanResults() {
  const el = document.getElementById('scan-results');
  if (el) el.innerHTML = '';
}

function showLoading(id) { const el = document.getElementById(id); if (el) el.classList.remove('hidden'); }
function hideLoading(id) { const el = document.getElementById(id); if (el) el.classList.add('hidden'); }

function renderPagination(current, total, pageSize) {
  const el = document.getElementById('scan-pagination');
  if (!el || total <= 1) { el && el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  let html = '';
  const start = Math.max(1, current - 2);
  const end = Math.min(total, current + 2);
  if (start > 1) html += `<button class="page-btn" onclick="goScanPage(1,${pageSize})">1</button>`;
  if (start > 2) html += `<span style="padding:7px 4px;color:var(--text-muted)">…</span>`;
  for (let i = start; i <= end; i++) {
    html += `<button class="page-btn ${i === current ? 'active' : ''}" onclick="goScanPage(${i},${pageSize})">${i}</button>`;
  }
  if (end < total - 1) html += `<span style="padding:7px 4px;color:var(--text-muted)">…</span>`;
  if (end < total) html += `<button class="page-btn" onclick="goScanPage(${total},${pageSize})">${total}</button>`;
  el.innerHTML = html;
}

function hidePagination() { const el = document.getElementById('scan-pagination'); if (el) el.classList.add('hidden'); }

async function goScanPage(page, pageSize) {
  state.scanPage = page;
  await runScanSearch(state.scanQuery, state.scanDataType, page, pageSize);
}

function switchScanTab(tab) {
  document.querySelectorAll('.scan-card').forEach(c => c.classList.remove('active'));
  document.querySelectorAll('.scan-section').forEach(s => s.classList.remove('active'));
  document.getElementById(`scan-tab-${tab}`).classList.add('active');
  document.getElementById(`scan-section-${tab}`).classList.add('active');
}

// ===== USDA SEARCH TAB =====
async function doUSDASearch() {
  const query = document.getElementById('usda-search-input').value.trim();
  if (!query) return;
  showLoading('usda-loading');
  document.getElementById('usda-results').innerHTML = '';
  try {
    const data = await searchUSDA(query, '', 1, 25);
    renderUSDAResults(data.foods || []);
  } catch (e) {
    document.getElementById('usda-results').innerHTML = `<div class="empty-state"><i class="fas fa-triangle-exclamation"></i><p>Error: ${escHtml(e.message)}</p></div>`;
  } finally {
    hideLoading('usda-loading');
  }
}

function renderUSDAResults(foods) {
  const container = document.getElementById('usda-results');
  if (!container) return;
  if (!foods.length) {
    container.innerHTML = `<div class="empty-state"><i class="fas fa-search"></i><p>No results found.</p></div>`;
    return;
  }
  container.innerHTML = foods.map(f => {
    const parsed = parseUSDAFood(f);
    return `<div class="usda-food-row" onclick='showFoodModal(${JSON.stringify(parsed)})'>
      <div>
        <div class="usda-food-name">${escHtml(parsed.name)}</div>
        ${parsed.brand ? `<div class="usda-food-meta">${escHtml(parsed.brand)}</div>` : ''}
      </div>
      <span class="usda-food-type">${escHtml(parsed.dataType || 'USDA')}</span>
      <span class="usda-food-cal">${parsed.calories} kcal</span>
    </div>`;
  }).join('');
}

// ===== FOOD DETAIL MODAL =====
function showFoodModal(foodData) {
  state.selectedFoodData = foodData;
  const modal = document.getElementById('modal-food');
  if (!modal) return;

  document.getElementById('modal-food-name').textContent = foodData.name;
  document.getElementById('modal-food-brand').textContent = foodData.brand || (foodData.dataType ? `Type: ${foodData.dataType}` : '');
  document.getElementById('modal-food-cal').textContent = foodData.calories || 0;

  // Macro detail
  document.getElementById('modal-macros').innerHTML = `
    <div class="macro-detail-item protein"><div class="macro-detail-val">${foodData.protein || 0}g</div><div class="macro-detail-label">Protein</div></div>
    <div class="macro-detail-item carbs"><div class="macro-detail-val">${foodData.carbs || 0}g</div><div class="macro-detail-label">Carbs</div></div>
    <div class="macro-detail-item fat"><div class="macro-detail-val">${foodData.fat || 0}g</div><div class="macro-detail-label">Fat</div></div>
    <div class="macro-detail-item fiber"><div class="macro-detail-val">${foodData.fiber || 0}g</div><div class="macro-detail-label">Fiber</div></div>
  `;

  // Nutrient list
  const nutrients = [];
  if (foodData.sugar) nutrients.push(['Sugar', `${foodData.sugar}g`]);
  if (foodData.sodium) nutrients.push(['Sodium', `${foodData.sodium}mg`]);
  if (foodData.calcium) nutrients.push(['Calcium', `${foodData.calcium}mg`]);
  if (foodData.iron) nutrients.push(['Iron', `${foodData.iron}mg`]);
  if (foodData.vitC) nutrients.push(['Vitamin C', `${foodData.vitC}mg`]);
  if (foodData.gtin) nutrients.push(['GTIN/UPC', foodData.gtin]);
  if (foodData.ingredients) nutrients.push(['Ingredients', foodData.ingredients.substring(0, 150) + (foodData.ingredients.length > 150 ? '…' : '')]);

  document.getElementById('modal-nutrients').innerHTML = nutrients.length
    ? `<h4>Additional Nutrients</h4>${nutrients.map(([k, v]) => `<div class="nutrient-row"><span class="nutrient-name">${k}</span><span class="nutrient-val">${v}</span></div>`).join('')}`
    : '';

  modal.classList.remove('hidden');
}

function showFoodDetailFromLib(name) {
  const food = FOOD_LIBRARY.find(f => f.name === name);
  if (!food) return;
  showFoodModal({
    name: food.name,
    calories: food.calories,
    protein: food.protein,
    carbs: food.carbs,
    fat: food.fat,
    fiber: food.fiber,
    brand: '',
    dataType: 'Local Library'
  });
}

function logFoodFromModal() {
  if (!state.selectedFoodData) return;
  const serving = parseFloat(document.getElementById('modal-serving').value) || 100;
  const meal = document.getElementById('modal-meal-type').value;
  const food = {
    ...state.selectedFoodData,
    id: generateId(),
    serving,
    loggedAt: new Date().toISOString()
  };
  addFoodToLog(getTodayStr(), meal, food);
  document.getElementById('modal-food').classList.add('hidden');
  updateCalorieSummary();
  showToast(`Added ${food.name} to ${capitalize(meal)}`);
}

function addFoodToLog(date, meal, food) {
  if (!state.foodLog[date]) state.foodLog[date] = { breakfast: [], lunch: [], dinner: [], snacks: [] };
  if (!state.foodLog[date][meal]) state.foodLog[date][meal] = [];
  state.foodLog[date][meal].push(food);
  persistFoodLog();
  updateCalorieSummary();
}

function removeFoodFromLog(date, meal, id) {
  if (!state.foodLog[date] || !state.foodLog[date][meal]) return;
  state.foodLog[date][meal] = state.foodLog[date][meal].filter(f => f.id !== id);
  persistFoodLog();
  updateCalorieSummary();
  if (state.currentTab === 'tab-tracker') initTracker();
}

function persistFoodLog() {
  if (state.user) {
    const logKey = `nutriguide_log_${state.user.email}`;
    localStorage.setItem(logKey, JSON.stringify(state.foodLog));
  }
  saveState();
}

function closeModal(id, event) {
  if (event.target.id === id) document.getElementById(id).classList.add('hidden');
}

// ===== QUICK SEARCH =====
let quickDebounce;
function quickSearch(val) {
  clearTimeout(quickDebounce);
  const container = document.getElementById('quick-search-results');
  if (!val || val.length < 2) { container && container.classList.add('hidden'); return; }
  quickDebounce = setTimeout(() => runQuickSearch(val), 400);
}

async function runQuickSearch(query) {
  const container = document.getElementById('quick-search-results');
  if (!container) return;
  container.classList.remove('hidden');
  container.innerHTML = '<div style="padding:12px;color:var(--text-muted);font-size:.85rem;"><i class="fas fa-spinner fa-spin"></i> Searching…</div>';
  try {
    const data = await searchUSDA(query, '', 1, 8);
    const foods = (data.foods || []).slice(0, 8);
    if (!foods.length) {
      // Fall back to local library
      const local = FOOD_LIBRARY.filter(f => f.name.toLowerCase().includes(query.toLowerCase())).slice(0, 6);
      if (local.length) {
        container.innerHTML = local.map(f => `
          <div class="quick-result-item" onclick="quickLogFood('${escAttr(f.name)}', ${f.calories}, ${f.protein}, ${f.carbs}, ${f.fat}, ${f.fiber})">
            <span class="food-desc">${escHtml(f.name)}</span>
            <span class="food-cal">${f.calories} kcal</span>
          </div>`).join('');
        return;
      }
      container.innerHTML = '<div style="padding:12px;color:var(--text-muted);font-size:.85rem;">No results found.</div>';
      return;
    }
    container.innerHTML = foods.map(f => {
      const p = parseUSDAFood(f);
      return `<div class="quick-result-item" onclick='quickLogFoodUSDA(${JSON.stringify(p)})'>
        <span class="food-desc">${escHtml(p.name.substring(0, 50))}</span>
        <span class="food-cal">${p.calories} kcal</span>
      </div>`;
    }).join('');
  } catch (e) {
    // Fall back to local
    const local = FOOD_LIBRARY.filter(f => f.name.toLowerCase().includes(query.toLowerCase())).slice(0, 6);
    container.innerHTML = local.length
      ? local.map(f => `<div class="quick-result-item" onclick="quickLogFood('${escAttr(f.name)}', ${f.calories}, ${f.protein}, ${f.carbs}, ${f.fat}, ${f.fiber})"><span class="food-desc">${escHtml(f.name)}</span><span class="food-cal">${f.calories} kcal</span></div>`).join('')
      : '<div style="padding:12px;color:var(--text-muted);font-size:.85rem;">No results. Check API key in Settings.</div>';
  }
}

function quickLogFood(name, cal, protein, carbs, fat, fiber) {
  const food = { name, calories: cal, protein, carbs, fat, fiber, id: generateId(), serving: 100, loggedAt: new Date().toISOString() };
  addFoodToLog(getTodayStr(), 'breakfast', food);
  document.getElementById('quick-search-inp').value = '';
  document.getElementById('quick-search-results').classList.add('hidden');
  showToast(`Logged ${name} (Breakfast)`);
}

function quickLogFoodUSDA(data) {
  const food = { ...data, id: generateId(), serving: 100, loggedAt: new Date().toISOString() };
  addFoodToLog(getTodayStr(), 'breakfast', food);
  document.getElementById('quick-search-inp').value = '';
  document.getElementById('quick-search-results').classList.add('hidden');
  showToast(`Logged ${data.name} (Breakfast)`);
}

// ===== MEAL PLAN GENERATOR =====
const MEAL_TEMPLATES = {
  lose_weight: {
    breakfast: [
      { name: 'Greek Yogurt Parfait', desc: 'Greek yogurt + blueberries + granola', cal: 280, protein: 22, carbs: 35, fat: 6 },
      { name: 'Veggie Omelette', desc: '2 eggs + spinach + mushrooms + peppers', cal: 250, protein: 20, carbs: 8, fat: 15 },
      { name: 'Overnight Oats', desc: 'Oats + almond milk + chia + banana', cal: 300, protein: 12, carbs: 50, fat: 6 }
    ],
    lunch: [
      { name: 'Grilled Chicken Salad', desc: 'Chicken breast + mixed greens + vinaigrette', cal: 350, protein: 35, carbs: 12, fat: 14 },
      { name: 'Lentil Soup', desc: 'Red lentils + vegetables + cumin', cal: 280, protein: 18, carbs: 45, fat: 3 },
      { name: 'Tuna & Avocado Wrap', desc: 'Whole grain wrap + tuna + avocado + lettuce', cal: 380, protein: 28, carbs: 35, fat: 14 }
    ],
    dinner: [
      { name: 'Baked Salmon', desc: 'Salmon fillet + roasted asparagus + lemon', cal: 420, protein: 38, carbs: 10, fat: 22 },
      { name: 'Turkey Stir-Fry', desc: 'Turkey mince + broccoli + bok choy + soy sauce', cal: 360, protein: 34, carbs: 18, fat: 12 },
      { name: 'Chicken & Veggie Bowl', desc: 'Grilled chicken + quinoa + roasted vegetables', cal: 450, protein: 40, carbs: 40, fat: 10 }
    ],
    snacks: [
      { name: 'Apple + Almond Butter', desc: '1 apple + 1 tbsp almond butter', cal: 180, protein: 4, carbs: 25, fat: 9 },
      { name: 'Cottage Cheese', desc: 'Low-fat cottage cheese + cucumber', cal: 150, protein: 18, carbs: 6, fat: 4 }
    ]
  },
  gain_muscle: {
    breakfast: [
      { name: 'Protein Oatmeal', desc: 'Oats + protein powder + banana + almond butter', cal: 520, protein: 38, carbs: 65, fat: 12 },
      { name: 'Egg & Quinoa Bowl', desc: '3 eggs + quinoa + spinach + avocado', cal: 580, protein: 34, carbs: 42, fat: 24 },
      { name: 'Smoothie Bowl', desc: 'Protein shake + frozen berries + granola + nuts', cal: 490, protein: 32, carbs: 58, fat: 14 }
    ],
    lunch: [
      { name: 'Beef & Rice', desc: 'Lean ground beef + brown rice + broccoli', cal: 620, protein: 48, carbs: 65, fat: 14 },
      { name: 'Chicken Pasta', desc: 'Grilled chicken + whole grain pasta + marinara', cal: 580, protein: 45, carbs: 62, fat: 10 },
      { name: 'Salmon Bowl', desc: 'Salmon + sushi rice + edamame + cucumber', cal: 560, protein: 42, carbs: 54, fat: 16 }
    ],
    dinner: [
      { name: 'Steak & Potatoes', desc: 'Lean steak + sweet potatoes + green beans', cal: 650, protein: 52, carbs: 55, fat: 18 },
      { name: 'Chicken Thighs & Rice', desc: 'Baked chicken thighs + basmati rice + vegetables', cal: 680, protein: 50, carbs: 62, fat: 20 },
      { name: 'Tuna Pasta', desc: 'Whole grain pasta + tuna + olive oil + vegetables', cal: 590, protein: 48, carbs: 60, fat: 12 }
    ],
    snacks: [
      { name: 'Protein Shake + Banana', desc: 'Whey protein + banana + milk', cal: 310, protein: 28, carbs: 38, fat: 4 },
      { name: 'Nuts & Dried Fruit', desc: 'Mixed nuts + raisins + dates', cal: 280, protein: 8, carbs: 32, fat: 16 }
    ]
  },
  maintain: {
    breakfast: [
      { name: 'Avocado Toast', desc: 'Whole grain toast + avocado + poached egg', cal: 380, protein: 16, carbs: 35, fat: 20 },
      { name: 'Yogurt & Fruit', desc: 'Greek yogurt + mixed berries + honey + granola', cal: 350, protein: 18, carbs: 50, fat: 8 },
      { name: 'Veggie Scramble', desc: '2 eggs + vegetables + whole grain toast', cal: 360, protein: 22, carbs: 32, fat: 14 }
    ],
    lunch: [
      { name: 'Mediterranean Bowl', desc: 'Falafel + hummus + tabbouleh + pita', cal: 480, protein: 18, carbs: 62, fat: 18 },
      { name: 'Grilled Chicken Sandwich', desc: 'Whole grain bread + chicken + avocado + salad', cal: 450, protein: 38, carbs: 40, fat: 16 },
      { name: 'Quinoa Salad', desc: 'Quinoa + chickpeas + vegetables + tahini dressing', cal: 420, protein: 18, carbs: 55, fat: 14 }
    ],
    dinner: [
      { name: 'Salmon & Vegetables', desc: 'Baked salmon + roasted veggies + wild rice', cal: 520, protein: 40, carbs: 48, fat: 18 },
      { name: 'Chicken Stir-Fry', desc: 'Chicken + colorful veggies + brown rice + ginger', cal: 490, protein: 38, carbs: 54, fat: 12 },
      { name: 'Lentil Dal', desc: 'Red lentil dal + basmati rice + naan bread', cal: 480, protein: 22, carbs: 80, fat: 8 }
    ],
    snacks: [
      { name: 'Fruit & Nut Mix', desc: 'Apple + handful of mixed nuts', cal: 220, protein: 5, carbs: 28, fat: 12 },
      { name: 'Hummus & Veggies', desc: 'Hummus + carrots + cucumber + bell pepper', cal: 180, protein: 6, carbs: 22, fat: 8 }
    ]
  }
};

function generateMealPlan() {
  const container = document.getElementById('meal-plan-container');
  if (!container) return;
  const days = parseInt(document.getElementById('plan-days').value) || 3;
  const goal = state.profile ? (state.profile.goal || 'maintain') : 'maintain';
  const targetKey = ['lose_weight', 'gain_muscle'].includes(goal) ? goal : 'maintain';
  const templates = MEAL_TEMPLATES[targetKey] || MEAL_TEMPLATES['maintain'];

  let html = '';
  const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const today = new Date();

  for (let d = 0; d < days; d++) {
    const dayName = d === 0 ? 'Today' : (d === 1 ? 'Tomorrow' : dayNames[(today.getDay() + d) % 7]);
    const b = templates.breakfast[d % templates.breakfast.length];
    const l = templates.lunch[d % templates.lunch.length];
    const din = templates.dinner[d % templates.dinner.length];
    const s = templates.snacks[d % templates.snacks.length];
    const total = b.cal + l.cal + din.cal + s.cal;
    const totalProt = b.protein + l.protein + din.protein + s.protein;
    const totalCarbs = b.carbs + l.carbs + din.carbs + s.carbs;
    const totalFat = b.fat + l.fat + din.fat + s.fat;

    html += `<div class="plan-day-card">
      <div class="plan-day-header">
        <span>📅 ${dayName}</span>
        <span class="plan-day-total">${total} kcal · P:${totalProt}g · C:${totalCarbs}g · F:${totalFat}g</span>
      </div>
      <div class="plan-meals">
        ${renderMealRow('fas fa-sun', 'Breakfast', b)}
        ${renderMealRow('fas fa-cloud-sun', 'Lunch', l)}
        ${renderMealRow('fas fa-moon', 'Dinner', din)}
        ${renderMealRow('fas fa-cookie', 'Snack', s)}
      </div>
    </div>`;
  }
  container.innerHTML = html;
}

function renderMealRow(icon, type, meal) {
  return `<div class="plan-meal-row">
    <div class="plan-meal-icon"><i class="${icon}"></i></div>
    <div class="plan-meal-info">
      <div class="plan-meal-type">${type}</div>
      <div class="plan-meal-name">${meal.name}</div>
      <div class="plan-meal-details">${meal.desc}</div>
      <div class="plan-meal-details">P: ${meal.protein}g · C: ${meal.carbs}g · F: ${meal.fat}g</div>
    </div>
    <div class="plan-meal-cals">${meal.cal} kcal</div>
  </div>`;
}

// ===== FOOD LOG / TRACKER =====
let currentLogDate = getTodayStr();
let targetMealForLog = 'breakfast';

function initTracker() {
  const dateEl = document.getElementById('log-date');
  if (dateEl) { dateEl.value = currentLogDate; }
  renderTrackerLog();
}

function loadLogDate(date) {
  currentLogDate = date;
  renderTrackerLog();
}

function renderTrackerLog() {
  const log = state.foodLog[currentLogDate] || {};
  // Summary strip
  let totalCal = 0, totalProtein = 0, totalCarbs = 0, totalFat = 0;
  ['breakfast', 'lunch', 'dinner', 'snacks'].forEach(meal => {
    (log[meal] || []).forEach(item => {
      const factor = (item.serving || 100) / 100;
      totalCal += (item.calories || 0) * factor;
      totalProtein += (item.protein || 0) * factor;
      totalCarbs += (item.carbs || 0) * factor;
      totalFat += (item.fat || 0) * factor;
    });
  });
  document.getElementById('log-summary').innerHTML = `
    <div class="log-sum-chip cals"><i class="fas fa-fire"></i> ${Math.round(totalCal)} kcal</div>
    <div class="log-sum-chip protein"><i class="fas fa-drumstick-bite"></i> Protein ${Math.round(totalProtein)}g</div>
    <div class="log-sum-chip carbs"><i class="fas fa-wheat-awn"></i> Carbs ${Math.round(totalCarbs)}g</div>
    <div class="log-sum-chip fat"><i class="fas fa-droplet"></i> Fat ${Math.round(totalFat)}g</div>
  `;

  ['breakfast', 'lunch', 'dinner', 'snacks'].forEach(meal => {
    const container = document.getElementById(`${meal}-items`);
    if (!container) return;
    const items = log[meal] || [];
    if (!items.length) { container.innerHTML = ''; return; }
    container.innerHTML = items.map(item => {
      const factor = (item.serving || 100) / 100;
      const cal = Math.round((item.calories || 0) * factor);
      return `<div class="log-food-item">
        <div>
          <div class="lf-name">${escHtml(item.name)}</div>
          <div class="lf-serving">${item.serving || 100}g · P:${Math.round((item.protein || 0) * factor)}g C:${Math.round((item.carbs || 0) * factor)}g F:${Math.round((item.fat || 0) * factor)}g</div>
        </div>
        <span class="lf-cals">${cal} kcal</span>
        <button class="lf-del" onclick="removeFoodFromLog('${currentLogDate}','${meal}','${item.id}')"><i class="fas fa-trash"></i></button>
      </div>`;
    }).join('');
  });
}

function showLogModal(meal) {
  targetMealForLog = meal || 'breakfast';
  document.getElementById('modal-log').classList.remove('hidden');
  document.getElementById('modal-log-search').value = '';
  document.getElementById('modal-log-results').innerHTML = '';
}

let modalDebounce;
function debouncedModalSearch(val) {
  clearTimeout(modalDebounce);
  if (val.length < 2) return;
  modalDebounce = setTimeout(() => runModalSearch(val), 450);
}

async function runModalSearch(query) {
  const container = document.getElementById('modal-log-results');
  if (!container) return;
  container.innerHTML = '<div style="padding:12px;color:var(--text-muted);font-size:.85rem;"><i class="fas fa-spinner fa-spin"></i> Searching…</div>';
  try {
    const data = await searchUSDA(query, '', 1, 10);
    const foods = data.foods || [];
    if (!foods.length) {
      const local = FOOD_LIBRARY.filter(f => f.name.toLowerCase().includes(query.toLowerCase())).slice(0, 8);
      container.innerHTML = local.map(f => `<div class="modal-result-item" onclick="logFoodFromModalSearch('${escAttr(f.name)}', ${f.calories}, ${f.protein}, ${f.carbs}, ${f.fat}, ${f.fiber})"><span class="mri-name">${escHtml(f.name)}</span><span class="mri-cal">${f.calories} kcal</span></div>`).join('') || '<div style="padding:12px;color:var(--text-muted)">No results found.</div>';
      return;
    }
    container.innerHTML = foods.map(f => {
      const p = parseUSDAFood(f);
      return `<div class="modal-result-item" onclick='logFoodFromModalUSDA(${JSON.stringify(p)})'>
        <span class="mri-name">${escHtml(p.name.substring(0, 60))}</span>
        <span class="mri-cal">${p.calories} kcal</span>
      </div>`;
    }).join('');
  } catch (e) {
    const local = FOOD_LIBRARY.filter(f => f.name.toLowerCase().includes(query.toLowerCase())).slice(0, 8);
    container.innerHTML = local.map(f => `<div class="modal-result-item" onclick="logFoodFromModalSearch('${escAttr(f.name)}', ${f.calories}, ${f.protein}, ${f.carbs}, ${f.fat}, ${f.fiber})"><span class="mri-name">${escHtml(f.name)}</span><span class="mri-cal">${f.calories} kcal</span></div>`).join('') || '<div style="padding:12px;color:var(--text-muted)">Error searching. Try again.</div>';
  }
}

function logFoodFromModalSearch(name, cal, protein, carbs, fat, fiber) {
  const food = { name, calories: cal, protein, carbs, fat, fiber, id: generateId(), serving: 100, loggedAt: new Date().toISOString() };
  addFoodToLog(currentLogDate, targetMealForLog, food);
  document.getElementById('modal-log').classList.add('hidden');
  renderTrackerLog();
  showToast(`Logged ${name} to ${capitalize(targetMealForLog)}`);
}

function logFoodFromModalUSDA(data) {
  const food = { ...data, id: generateId(), serving: 100, loggedAt: new Date().toISOString() };
  addFoodToLog(currentLogDate, targetMealForLog, food);
  document.getElementById('modal-log').classList.add('hidden');
  renderTrackerLog();
  showToast(`Logged ${data.name} to ${capitalize(targetMealForLog)}`);
}

// ===== PROFILE PAGE =====
function renderProfile() {
  const p = state.profile;
  const u = state.user;
  if (!p || !u) return;

  const fullName = `${u.firstName} ${u.lastName}`;
  const initials = (u.firstName[0] + (u.lastName[0] || '')).toUpperCase();
  document.getElementById('profile-avatar-big').textContent = initials;
  document.getElementById('profile-full-name').textContent = fullName;
  document.getElementById('profile-email-disp').textContent = u.email;
  document.getElementById('profile-bmi-badge').textContent = `BMI: ${p.bmi || '—'}`;

  // Personal
  document.getElementById('profile-personal').innerHTML = `
    ${detailItem('Age', p.age ? `${p.age} years` : '—')}
    ${detailItem('Gender', capitalize(p.gender || '—'))}
    ${detailItem('Date of Birth', p.dob || '—')}
    ${detailItem('Phone', p.phone || '—')}
  `;

  // Health
  const bmiClass = p.bmi < 18.5 ? 'Underweight' : p.bmi < 25 ? 'Normal' : p.bmi < 30 ? 'Overweight' : 'Obese';
  document.getElementById('profile-health').innerHTML = `
    ${detailItem('Height', p.heightCm ? `${p.heightCm} cm` : '—')}
    ${detailItem('Weight', p.weightKg ? `${p.weightKg} kg` : '—')}
    ${detailItem('BMI', p.bmi ? `${p.bmi} (${bmiClass})` : '—')}
    ${detailItem('Activity Level', capitalize((p.activity || '').replace('_', ' ') || '—'))}
    ${detailItem('Daily Calories', p.dailyCalories ? `${p.dailyCalories} kcal` : '—')}
    ${detailItem('TDEE', p.tdee ? `${p.tdee} kcal` : '—')}
  `;

  // Diet
  const diet = (p.diet || []).join(', ') || 'No restriction';
  const allergies = (p.allergies || []).join(', ') || 'None';
  const conditions = (p.conditions || []).join(', ') || 'None';
  document.getElementById('profile-diet').innerHTML = `
    ${detailItem('Dietary Preference', diet)}
    ${detailItem('Allergies', allergies)}
    ${detailItem('Conditions', conditions)}
    ${p.macros ? detailItem('Protein Goal', `${p.macros.protein}g/day`) : ''}
    ${p.macros ? detailItem('Carbs Goal', `${p.macros.carbs}g/day`) : ''}
    ${p.macros ? detailItem('Fat Goal', `${p.macros.fat}g/day`) : ''}
  `;

  // Goals
  const goalLabels = { lose_weight: 'Lose Weight', maintain: 'Maintain Weight', gain_muscle: 'Gain Muscle', boost_energy: 'Boost Energy', improve_health: 'Improve Health', manage_condition: 'Manage Condition' };
  document.getElementById('profile-goals').innerHTML = `
    ${detailItem('Primary Goal', goalLabels[p.goal] || p.goal || '—')}
    ${detailItem('Calorie Adjustment', p.calorieAdj ? `${p.calorieAdj > 0 ? '+' : ''}${p.calorieAdj} kcal/day` : '±0 kcal/day')}
  `;
}

function detailItem(label, val) {
  return `<div class="detail-item"><div class="detail-label">${label}</div><div class="detail-val">${val}</div></div>`;
}

// ===== SETTINGS =====
function loadSettingsPage() {
  const inp = document.getElementById('api-key-input');
  if (inp && state.apiKey) inp.value = state.apiKey;
  const tog = document.getElementById('dark-mode-toggle');
  if (tog) tog.checked = state.darkMode;
}

function saveApiKey() {
  const val = document.getElementById('api-key-input').value.trim();
  state.apiKey = val || CONFIG.DEFAULT_API_KEY;
  saveState();
  const status = document.getElementById('api-key-status');
  status.className = 'api-status success';
  status.textContent = `✓ API key saved: ${val ? 'Custom key' : 'Using DEMO_KEY'}`;
  status.classList.remove('hidden');
}

async function testApiKey() {
  const key = document.getElementById('api-key-input').value.trim() || CONFIG.DEFAULT_API_KEY;
  const status = document.getElementById('api-key-status');
  status.className = 'api-status';
  status.textContent = '⏳ Testing API key…';
  status.classList.remove('hidden');
  try {
    const url = `${CONFIG.USDA_BASE}/foods/search?query=apple&api_key=${key}&pageSize=1`;
    const res = await fetch(url);
    if (res.ok) {
      status.className = 'api-status success';
      status.textContent = '✓ API key is valid and working!';
    } else {
      status.className = 'api-status error';
      status.textContent = `✗ API error: ${res.status} ${res.statusText}`;
    }
  } catch (e) {
    status.className = 'api-status error';
    status.textContent = `✗ Connection error: ${e.message}`;
  }
}

function toggleDarkMode(on) {
  state.darkMode = on;
  document.body.classList.toggle('dark-mode', on);
  saveState();
}

function clearAllData() {
  if (!confirm('This will permanently delete all your data. Are you sure?')) return;
  if (state.user) {
    localStorage.removeItem(`nutriguide_profile_${state.user.email}`);
    localStorage.removeItem(`nutriguide_log_${state.user.email}`);
  }
  state.profile = null;
  state.foodLog = {};
  saveState();
  doLogout();
}

// ===== TOAST NOTIFICATION =====
function showToast(msg, type = 'success') {
  const existing = document.getElementById('toast-container');
  if (existing) existing.remove();
  const div = document.createElement('div');
  div.id = 'toast-container';
  div.style.cssText = `position:fixed;bottom:24px;right:24px;z-index:9999;background:${type === 'success' ? 'var(--primary)' : 'var(--red)'};color:white;padding:12px 20px;border-radius:12px;font-size:.88rem;font-weight:600;box-shadow:0 4px 16px rgba(0,0,0,.2);animation:fadeInUp .3s ease;max-width:300px;`;
  div.innerHTML = `<i class="fas fa-${type === 'success' ? 'check' : 'exclamation-triangle'}"></i> ${escHtml(msg)}`;
  document.body.appendChild(div);
  const style = document.createElement('style');
  style.textContent = '@keyframes fadeInUp{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:translateY(0)}}';
  document.head.appendChild(style);
  setTimeout(() => div.remove(), 3000);
}

// ===== UTILS =====
function generateId() {
  return Math.random().toString(36).substring(2) + Date.now().toString(36);
}

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function escHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function escAttr(str) {
  return String(str || '').replace(/'/g, "\\'").replace(/"/g, '\\"');
}
