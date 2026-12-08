/* ============================================================
   Nexi app — PDF & Exam Date-driven study studio
   ============================================================ */
const $ = id => document.getElementById(id);
const $$ = sel => Array.from(document.querySelectorAll(sel));
const esc = s => String(s).replace(/[&<>"']/g, m => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[m]));
const shuffle = a => {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--){
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const todayStr = () => iso(new Date());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fmtDate = s => new Date(s + 'T00:00:00').toLocaleDateString(undefined, { weekday:'short', month:'short', day:'numeric' });
const daysUntil = s => Math.round((new Date(s + 'T00:00:00') - new Date(todayStr() + 'T00:00:00')) / 864e5);

const STORE_KEY = 'nexi.studio.v2';
const SUBJECTS = DATA.subjects;
const YEARS = [2024, 2023, 2022, 2021];
const EXAMS = ['Sem Exam', 'GATE', 'Placement', 'Uni Test', 'PDF'];
const LETTERS = ['A', 'B', 'C', 'D'];
const TITLES = ['Curious Learner','Note Taker','Concept Builder','Problem Solver','Quiz Hunter','Streak Keeper','Exam Ace','Grand Scholar'];

const DECK_STOP = new Set(('the a an and or but if then of in on at to for from by with as is are was were be been being ' +
  'this that these those it its we our you your i he she they them their his her not no can could may might will would must ' +
  'have has had do does did what which who whom when where why how about into over under between than so such more most ' +
  'other some any each every all both few many much own same also very just one two get got make made like well even').split(' '));

let state = null;
const defaults = () => ({
  xp: 0, streak: 0, lastDay: null,
  done: 0, right: 0,
  bySubj: {}, byTopic: {}, wrong: [], history: [],
  known: [],
  plan: null,
  pomo: { day: todayStr(), sessions: 0, totalMin: 0, totalXp: 0 },
  notes: [],
  decks: [], deckId: null,
  ai: { mode:'demo', provider:'openai', key:'', model:'', base:'', auto:false, log:[] }
});

function load(){
  try { state = Object.assign(defaults(), JSON.parse(localStorage.getItem(STORE_KEY) || 'null')); }
  catch (e){ state = defaults(); }
  state.decks = Array.isArray(state.decks) ? state.decks : [];
  state.wrong = Array.isArray(state.wrong) ? state.wrong : [];
  state.known = Array.isArray(state.known) ? state.known : [];
  state.history = Array.isArray(state.history) ? state.history : [];
  state.notes = Array.isArray(state.notes) ? state.notes : [];
  if (!state.pomo || state.pomo.day !== todayStr()) state.pomo = { day: todayStr(), sessions: 0, totalMin: 0, totalXp: 0 };
}
function save(){ try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e){} }

/* ---------------- toast, streak & XP ---------------- */
let toastTimer;
function showToast(msg){
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}
const levelOf = xp => Math.floor(Math.sqrt(xp / 40)) + 1;
const xpForLevel = lvl => 40 * (lvl - 1) * (lvl - 1);

function addXP(pts, reason){
  const before = levelOf(state.xp);
  state.xp += pts;
  const after = levelOf(state.xp);
  save();
  updateChrome();
  if (after > before) showToast('🎉 Level ' + after + ' — ' + (TITLES[after - 1] || 'Scholar') + '!');
  else if (reason) showToast('+' + pts + ' XP · ' + reason);
}
function ensureDay(){
  const t = todayStr();
  if (state.lastDay === t) return;
  if (!state.lastDay) state.streak = 1;
  else {
    const diff = Math.round((new Date(t + 'T00:00:00') - new Date(state.lastDay + 'T00:00:00')) / 864e5);
    state.streak = diff === 1 ? state.streak + 1 : 1;
  }
  state.lastDay = t;
  save();
}
function computeReadiness(){
  const totalTasks = state.plan ? state.plan.days.reduce((a, d) => a + d.tasks.length, 0) : 0;
  const doneTasks = state.plan ? state.plan.days.reduce((a, d) => a + d.tasks.filter(t => t.done).length, 0) : 0;
  const planPct = totalTasks ? (doneTasks / totalTasks) * 50 : 0;
  const accPct = state.done ? (state.right / state.done) * 35 : 0;
  const cards = getAllFlashcardPool().length;
  const cardPct = cards ? Math.min(15, (state.known.length / cards) * 15) : 0;
  return Math.min(100, Math.round(planPct + accPct + cardPct));
}
function updateChrome(){
  const lvl = levelOf(state.xp), cur = xpForLevel(lvl), next = xpForLevel(lvl + 1);
  const pct = Math.max(0, Math.min(100, Math.round(((state.xp - cur) / Math.max(1, next - cur)) * 100)));
  $('streakVal').textContent = state.streak;
  $('xpVal').textContent = state.xp;
  $('lvlVal').textContent = lvl;
  $('sideFoot').innerHTML = '🔥 <b>' + state.streak + '</b>-day streak<br>⭐ Level <b>' + lvl + '</b> · ' + (TITLES[lvl - 1] || 'Scholar');
  if ($('lvlFill')){
    $('lvlFill').style.width = pct + '%';
    $('lvlNote').textContent = 'Level ' + lvl + ' · ' + state.xp + ' XP (' + (next - state.xp) + ' XP to Level ' + (lvl + 1) + ')';
  }
  if ($('readinessLabel')) $('readinessLabel').textContent = 'Exam Readiness: ' + computeReadiness() + '%';
  if ($('examCountdownPill')){
    if (state.plan && state.plan.exam){
      const d = daysUntil(state.plan.exam);
      $('examCountdownPill').textContent = d > 0 ? '⏳ ' + d + 'd to exam' : (d === 0 ? '🚨 Exam today!' : '📅 Exam passed');
    } else {
      $('examCountdownPill').textContent = '⏳ No exam date';
    }
  }
  if ($('pomoCount')){
    $('pomoCount').textContent = state.pomo.sessions || 0;
    $('pomoTotal').textContent = state.pomo.totalMin || 0;
    $('pomoXp').textContent = state.pomo.totalXp || 0;
  }
}

/* ---------------- navigation ---------------- */
const VIEW_META = {
  home:['Dashboard', renderHome],
  deck:['PDFs & Notes', renderDeck],
  planner:['Study Plan', renderPlan],
  quiz:['Quiz Arena', renderQuizSetup],
  flash:['Flashcards', renderFlashSetup],
  pyq:['PYQ & Bank', renderPyq],
  analysis:['Readiness & Stats', renderAnalysis],
  nexi:['Nexi AI', renderNexiView],
  revise:['Weak Topics', renderRevise],
  pomodoro:['Pomodoro', pomoPaint],
  notes:['My Notes', renderNotes]
};
function go(view, subtab){
  if (!VIEW_META[view]) view = 'home';
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
  $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $('pageTitle').textContent = VIEW_META[view][0];
  $('sidebar').classList.remove('open');
  if (view === 'nexi' && subtab) switchTab(subtab);
  const fn = VIEW_META[view][1];
  if (fn) fn();
  window.scrollTo({ top:0, behavior:'smooth' });
}
$('nav').addEventListener('click', e => { const b = e.target.closest('.nav-btn'); if (b) go(b.dataset.view); });
$('hamburger').addEventListener('click', () => $('sidebar').classList.toggle('open'));
document.addEventListener('click', e => {
  if ($('sidebar').classList.contains('open') && !e.target.closest('#sidebar') && !e.target.closest('#hamburger'))
    $('sidebar').classList.remove('open');
});
document.body.addEventListener('click', e => { const q = e.target.closest('[data-go]'); if (q) go(q.dataset.go); });

/* ---------------- PDF & content helpers ---------------- */
const isPdfDeck = d => !!(d && (d.kind === 'pdf' || /\.pdf$/i.test(d.name || '')));
const getPdfDecks = () => (state.decks || []).filter(isPdfDeck);
function getActiveSubjectNames(){
  const decks = state.decks || [];
  const names = (getPdfDecks().length ? getPdfDecks() : decks).map(d => d.name).filter(Boolean);
  return names.length ? Array.from(new Set(names)) : SUBJECTS;
}
function deckSentenceList(text){
  const out = [];
  String(text || '').split(/\n+/).forEach(line => {
    const trimmed = line.replace(/^[•·\-–\s]+/, '').trim();
    if (!trimmed) return;
    const parts = trimmed.match(/[^.!?]+[.!?]+/g) || [trimmed];
    parts.forEach(p => { const t = p.trim(); if (t.length >= 20) out.push(t); });
  });
  return out;
}
function deckTokenize(s){
  return String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !DECK_STOP.has(w));
}
function deckKeyTerms(deck){
  const freq = {};
  (deck.slides || []).forEach(s => deckTokenize(s.text).forEach(w => {
    if (w.length >= 4 && !DECK_STOP.has(w)) freq[w] = (freq[w] || 0) + 1;
  }));
  return Object.keys(freq).filter(w => freq[w] >= 2).sort((a, b) => freq[b] - freq[a]);
}
function extractDeckLessons(deck){
  if (!deck || !Array.isArray(deck.slides)) return [];
  const isPdf = isPdfDeck(deck);
  const unitLabel = isPdf ? 'Page' : 'Section';
  const lessons = [];
  let cur = null;
  deck.slides.forEach((s, idx) => {
    const cleanTitle = String(s.title || (unitLabel + ' ' + (idx + 1))).replace(/\s+/g, ' ').trim();
    const maxGroup = isPdf ? 2 : 3;
    const starts = idx === 0 || /^(unit|module|chapter|lesson|lecture|part|topic|section)\s*\d*/i.test(cleanTitle) || !cur || cur.slides.length >= maxGroup;
    if (starts){
      cur = {
        id: deck.id + '_l' + lessons.length,
        deckId: deck.id,
        unitLabel,
        subject: deck.name || 'Uploaded PDF',
        title: cleanTitle.slice(0, 75),
        slides: [s.n],
        excerpt: String(s.text || '').slice(0, 260)
      };
      lessons.push(cur);
    } else {
      cur.slides.push(s.n);
      if (cur.excerpt.length < 320) cur.excerpt += ' ' + String(s.text || '').slice(0, 120);
    }
  });
  return lessons;
}
function getAllUploadedLessons(deckId){
  const decks = Array.isArray(state.decks) ? state.decks : [];
  const src = deckId ? decks.filter(d => d.id === deckId) : (getPdfDecks().length ? getPdfDecks() : decks);
  const out = [];
  src.forEach(d => extractDeckLessons(d).forEach(l => out.push(l)));
  return out;
}
function getAllQuestionPool(){
  const deckQs = [];
  (state.decks || []).forEach(d => {
    const unit = isPdfDeck(d) ? 'Page' : 'Section';
    const qs = (Array.isArray(d.quiz) && d.quiz.length) ? d.quiz : localDeckQuiz(d, 10);
    qs.forEach(q => deckQs.push(Object.assign({}, q, {
      subject: d.name,
      topic: q.topic || (unit + ' 1'),
      year: q.year || new Date().getFullYear(),
      exam: isPdfDeck(d) ? 'PDF' : 'Deck'
    })));
  });
  return deckQs.length ? deckQs.concat(DATA.questions) : DATA.questions;
}
function getAllFlashcardPool(){
  const cards = [];
  (state.decks || []).forEach(d => {
    const unit = isPdfDeck(d) ? 'Page' : 'Section';
    (d.slides || []).forEach((s, idx) => {
      const sents = deckSentenceList(s.text);
      const back = sents.slice(0, 2).join(' ').slice(0, 260) || String(s.text || '').slice(0, 220);
      if (back.trim().length >= 15){
        cards.push({
          id: 'dfc_' + d.id + '_' + s.n + '_' + idx,
          subject: d.name,
          front: (s.title || (unit + ' ' + s.n)) + ' [' + unit + ' ' + s.n + ']',
          back
        });
      }
    });
  });
  return cards.length ? cards.concat(DATA.flashcards) : DATA.flashcards;
}
function getAllLessonPool(){
  const lessons = getAllUploadedLessons().map(l => {
    const ref = l.slides.length > 1 ? (l.unitLabel + 's ' + l.slides[0] + '–' + l.slides[l.slides.length - 1]) : (l.unitLabel + ' ' + l.slides[0]);
    const deck = (state.decks || []).find(d => d.id === l.deckId);
    const sents = deck ? deck.slides.filter(s => l.slides.includes(s.n)).flatMap(s => deckSentenceList(s.text)) : [];
    return {
      id: l.id,
      subject: l.subject,
      topic: ref,
      title: l.title,
      intro: l.excerpt || ('Key material from ' + l.subject + ' (' + ref + ').'),
      steps: [
        ['Core concept (' + ref + ')', sents[0] || l.excerpt || l.title],
        ['Important detail', sents[1] || sents[0] || 'Check definitions and conditions on ' + ref + '.'],
        ['Exam focus', sents[2] || 'Test this section in Quiz Arena.']
      ],
      example: sents[3] || (l.subject + ' · ' + ref + ': ' + l.title),
      keys: deckTokenize(l.title + ' ' + l.excerpt)
    };
  });
  return lessons.length ? lessons.concat(DATA.lessons) : DATA.lessons;
}

/* ---------------- study plan builder & self-aware rescheduler ---------------- */
function unevenTopicQuota(dayIndex, totalDays, remaining){
  if (remaining <= 0) return 0;
  if (dayIndex === totalDays - 1) return Math.min(1, remaining);
  const daysLeft = Math.max(1, totalDays - dayIndex);
  const avg = Math.max(1, Math.ceil(remaining / daysLeft));
  const wave = (DATA.plannerConfig && DATA.plannerConfig.unevenPattern[dayIndex % DATA.plannerConfig.unevenPattern.length]) || 2;
  const q = avg === 1 ? (wave === 3 ? 2 : wave) : Math.max(1, avg + (wave - 2));
  return Math.min(q, remaining);
}

function buildLessonStudyPlan(examDateStr, selectedSubjects, focusDeckId){
  const diff = daysUntil(examDateStr);
  if (diff < 0 || diff > 180) return null;
  const today = new Date(todayStr() + 'T00:00:00');
  let lessons = getAllUploadedLessons(focusDeckId || null);
  if (!focusDeckId && selectedSubjects && selectedSubjects.length){
    const matched = lessons.filter(l => selectedSubjects.includes(l.subject));
    if (matched.length) lessons = matched;
  }

  const queue = [];
  if (lessons.length){
    lessons.forEach(l => {
      const ref = l.slides.length > 1 ? (l.unitLabel + 's ' + l.slides[0] + '–' + l.slides[l.slides.length - 1]) : (l.unitLabel + ' ' + l.slides[0]);
      queue.push({ subject: l.subject, label: l.title + ' (' + ref + ')' });
    });
  } else {
    const subs = (selectedSubjects && selectedSubjects.length) ? selectedSubjects : SUBJECTS.slice(0, 3);
    for (let i = 0; i < Math.max(diff * 2, subs.length * 2); i++){
      const sub = subs[i % subs.length];
      const matches = DATA.lessons.filter(x => x.subject === sub);
      const pick = matches.length ? matches[i % matches.length] : null;
      queue.push({ subject: sub, label: pick ? pick.title : (sub + ' — core concepts & PYQs') });
    }
  }

  const subjectOrder = Array.from(new Set(queue.map(q => q.subject)));
  const days = [];
  let qIdx = 0;

  for (let i = 0; i <= diff; i++){
    const dstr = iso(addDays(today, i));
    const tasks = [];
    if (i === diff){
      tasks.push({ section: 'Exam Day Prep', t: '📖 Light review only — skim PDF summary notes, key terms & formulas', done: false });
    } else {
      const quota = unevenTopicQuota(i, diff + 1, queue.length - qIdx);
      const dayItems = [];
      const rotated = subjectOrder.length
        ? subjectOrder.slice(i % subjectOrder.length).concat(subjectOrder.slice(0, i % subjectOrder.length))
        : [];
      for (let k = 0; k < quota && qIdx < queue.length; k++){
        const targetSub = rotated.length ? rotated[k % rotated.length] : null;
        let found = -1;
        if (targetSub){
          for (let s = qIdx; s < queue.length; s++){
            if (queue[s].subject === targetSub){ found = s; break; }
          }
        }
        if (found > qIdx){
          const [moved] = queue.splice(found, 1);
          queue.splice(qIdx, 0, moved);
        }
        dayItems.push(queue[qIdx++]);
      }
      dayItems.forEach(it => {
        tasks.push({ section: it.subject, t: '[' + it.subject + '] Study ' + it.label, done: false });
      });
      if (dayItems.length && i % 2 === 1){
        tasks.push({ section: 'Active Recall', t: '[' + dayItems[0].subject + '] Run a quick quiz & review flashcards on today\'s pages', done: false });
      }
      if (i > 0 && i % 3 === 0){
        tasks.push({ section: 'Revision', t: '🔁 Revisit weak spots & missed questions', done: false });
      }
      if (!tasks.length){
        tasks.push({ section: 'Revision', t: '🔁 Recap completed PDF notes & practice quiz', done: false });
      }
    }
    days.push({ d: dstr, tasks });
  }

  return {
    exam: examDateStr,
    subs: subjectOrder.length ? subjectOrder : (selectedSubjects || []),
    created: Date.now(),
    lastSelfCheck: null,
    days
  };
}

function rescheduleMissed(){
  const p = state.plan;
  if (!p || !Array.isArray(p.days)) return null;
  const today = todayStr();
  if (p.exam < today) return null;
  const missedDays = new Set();
  const moved = [];
  p.days.forEach(d => {
    if (d.d >= today) return;
    const rem = (d.tasks || []).filter(t => !t.done);
    if (rem.length){
      missedDays.add(d.d);
      d.tasks = (d.tasks || []).filter(t => t.done);
      rem.forEach(t => moved.push({ section: t.section || 'Carried Over', t: t.t, done: false, fromDay: t.fromDay || d.d }));
    }
  });
  if (!moved.length) return null;
  let targets = p.days.filter(d => d.d >= today && d.d < p.exam);
  if (!targets.length) targets = p.days.filter(d => d.d >= today);
  if (!targets.length) return null;
  const maxPerDay = (DATA.plannerConfig && DATA.plannerConfig.maxCarryoverPerDay) || 4;
  moved.forEach(item => {
    const pool = targets.filter(d => d.tasks.filter(x => !x.done).length < maxPerDay);
    const pickFrom = pool.length ? pool : targets;
    let best = pickFrom[0];
    let minLoad = best.tasks.filter(x => !x.done).length;
    pickFrom.forEach(d => {
      const load = d.tasks.filter(x => !x.done).length;
      if (load < minLoad){ best = d; minLoad = load; }
    });
    best.tasks.push(item);
  });
  p.lastSelfCheck = { at: today, missedDays: Array.from(missedDays).sort(), movedCount: moved.length };
  save();
  return p.lastSelfCheck;
}

function selfAwareBannerHTML(){
  const info = state.plan && state.plan.lastSelfCheck;
  if (!info || !info.movedCount) return '';
  return '<div class="q-why" style="margin-bottom:12px"><b>🧠 Auto-rescheduled</b>: Moved <b>' + info.movedCount + '</b> unfinished task(s) from <b>' +
    esc(info.missedDays.map(fmtDate).join(', ')) + '</b> onto upcoming days.</div>';
}

/* ---------------- full PDF + Exam Date pipeline ---------------- */
function syncAllControls(){
  renderQuizSetup();
  renderFlashSetup();
  renderPlanChips();
  refreshSubjectFilter();
  refreshNoteSubjectOptions();
  fillTopicSelect();
  updateChrome();
}

function generateFullPdfSuite(examDateStr){
  const dStr = examDateStr || $('quickExamDate').value || $('examDate').value || iso(addDays(new Date(todayStr() + 'T00:00:00'), 14));
  const diff = daysUntil(dStr);
  if (diff < 0){ showToast('Pick an exam date today or in the future'); return false; }
  if (diff > 180){ showToast('Pick an exam date within 180 days'); return false; }

  (state.decks || []).forEach(d => {
    if (!d.notes) d.notes = localDeckNotes(d);
    if (!d.notesBy) d.notesBy = 'Instant · ' + new Date().toLocaleDateString();
    if (!Array.isArray(d.quiz) || !d.quiz.length) d.quiz = localDeckQuiz(d, 10);

    const noteId = 'pdf_note_' + d.id;
    const cleanBody = String(d.notes || '').replace(/\*\*/g, '').replace(/^- /gm, '• ').slice(0, 2200);
    if (cleanBody.trim()){
      const idx = state.notes.findIndex(n => n.id === noteId);
      const obj = { id: noteId, title: 'PDF Notes: ' + d.name, subject: d.name, body: cleanBody, ts: Date.now() };
      if (idx >= 0) state.notes[idx] = obj;
      else state.notes.unshift(obj);
    }
  });

  const subs = getActiveSubjectNames();
  chosenSubs = new Set(subs);
  const plan = buildLessonStudyPlan(dStr, subs, null);
  if (plan) state.plan = plan;

  $('quickExamDate').value = dStr;
  $('examDate').value = dStr;
  if ($('modalExamDate')) $('modalExamDate').value = dStr;

  save();
  syncAllControls();
  renderHome();
  renderPlan();
  renderDeck();
  renderNotes();
  addXP(20, 'PDF study suite generated');
  showToast('⚡ Notes, flashcards, quiz & study plan updated!');
  return true;
}

function exportStudyBundle(){
  const payload = {
    exportedAt: new Date().toISOString(),
    examDate: state.plan ? state.plan.exam : ($('quickExamDate').value || null),
    readiness: computeReadiness(),
    decks: (state.decks || []).map(d => ({
      name: d.name,
      kind: d.kind,
      units: d.slides.length,
      notes: d.notes || localDeckNotes(d),
      quizCount: (d.quiz || []).length
    })),
    plan: state.plan,
    notes: state.notes
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'nexi-study-pack-' + todayStr() + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('💾 Study pack exported');
}

/* ---------------- dashboard ---------------- */
function weakTopics(){
  return Object.entries(state.byTopic)
    .map(([key, v]) => {
      const [subject, topic] = key.split('::');
      return { subject, topic, n:v.n, r:v.r, acc: v.n ? Math.round((v.r / v.n) * 100) : 0 };
    })
    .filter(x => x.acc < 60)
    .sort((a, b) => a.acc - b.acc);
}

function renderHome(){
  rescheduleMissed();
  updateChrome();

  const pdfs = getPdfDecks();
  const decks = state.decks || [];
  const activeDocs = pdfs.length ? pdfs : decks;
  const lessons = getAllUploadedLessons();
  const totalTasks = state.plan ? state.plan.days.reduce((a, d) => a + d.tasks.length, 0) : 0;
  const doneTasks = state.plan ? state.plan.days.reduce((a, d) => a + d.tasks.filter(t => t.done).length, 0) : 0;
  const covPct = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const dLeft = state.plan && state.plan.exam ? daysUntil(state.plan.exam) : null;
  $('statDaysLeft').textContent = dLeft === null ? '—' : Math.max(0, dLeft);
  $('statExamSub').textContent = state.plan && state.plan.exam ? 'Exam on ' + fmtDate(state.plan.exam) : 'set exam date';
  $('statPdfCov').textContent = covPct + '%';
  $('statPdfSub').textContent = lessons.length ? (doneTasks + '/' + totalTasks + ' plan tasks done') : 'upload PDFs to map';
  $('statAcc').textContent = state.done ? Math.round((state.right / state.done) * 100) + '%' : '—';
  $('statAccSub').textContent = state.done ? (state.right + '/' + state.done + ' right') : 'no quizzes yet';
  $('statCards').textContent = state.known.length;
  $('statPomoSub').textContent = (state.pomo.sessions || 0) + ' focus sessions';

  $('dashPdfCount').textContent = activeDocs.length;
  $('dashPdfChips').innerHTML = activeDocs.length
    ? activeDocs.map(d => '<button type="button" class="pdf-tag" data-open-deck="' + esc(d.id) + '">📄 ' + esc(d.name) + ' (' + d.slides.length + ')</button>').join('')
    : '<span class="mut">No PDFs uploaded yet</span>';

  $('heroSub').textContent = activeDocs.length
    ? 'Active study pack: ' + activeDocs.map(d => d.name).join(', ') + (state.plan ? ' · Target exam: ' + fmtDate(state.plan.exam) : '.')
    : 'Upload your subject PDFs and set your exam date to generate structured notes, a countdown study plan, flashcards, and practice quizzes.';

  const today = todayStr();
  const day = state.plan && state.plan.days.find(d => d.d === today);
  if (!state.plan){
    $('homePlan').innerHTML = '<p class="mut">No study plan yet — set an exam date above and click <b>Sync Plan</b>.</p>';
  } else if (!day){
    $('homePlan').innerHTML = '<p class="mut">No tasks scheduled for today (' + fmtDate(state.plan.exam) + ').</p>';
  } else {
    $('homePlan').innerHTML = selfAwareBannerHTML() + day.tasks.map((t, i) =>
      '<label class="task ' + (t.done ? 'done' : '') + '"><input type="checkbox" data-i="' + i + '"' + (t.done ? ' checked' : '') + '/><span>' + esc(t.t) + '</span></label>'
    ).join('');
    $('homePlan').querySelectorAll('input').forEach(cb => cb.addEventListener('change', () => toggleTask(today, +cb.dataset.i, cb.checked)));
  }

  if (!activeDocs.length){
    $('homePdfOverview').innerHTML = '<p class="mut">Upload one or more PDFs to generate structured concept notes and topic breakdowns.</p>';
  } else {
    $('homePdfOverview').innerHTML = activeDocs.slice(0, 4).map(d => {
      const unit = isPdfDeck(d) ? 'pages' : 'sections';
      return '<div class="weak-chip"><div><b>' + esc(d.name) + '</b> <span class="mut">(' + d.slides.length + ' ' + unit + ')</span></div>' +
        '<button type="button" class="linkbtn" data-open-deck="' + esc(d.id) + '">Notes →</button></div>';
    }).join('');
  }

  const weak = weakTopics().slice(0, 3);
  $('homeWeak').innerHTML = weak.length
    ? weak.map(w => '<div class="weak-chip"><div><b>' + w.acc + '%</b> · ' + esc(w.topic) + '</div><span class="badge subj">' + esc(w.subject) + '</span></div>').join('')
    : '<p class="mut">No weak spots recorded yet — run a quiz from your PDFs to identify tough topics.</p>';

  const terms = [];
  activeDocs.forEach(d => deckKeyTerms(d).slice(0, 4).forEach(t => terms.push({ term: t, subj: d.name })));
  $('homeKeyTerms').innerHTML = terms.length
    ? '<div class="chips">' + terms.slice(0, 10).map(x => '<span class="chip" title="' + esc(x.subj) + '">' + esc(x.term) + '</span>').join('') + '</div>'
    : '<p class="mut">Key terms extracted from your PDFs will appear here.</p>';
}

$('dashPdfChips').addEventListener('click', e => {
  const b = e.target.closest('[data-open-deck]');
  if (!b) return;
  state.deckId = b.dataset.openDeck;
  save();
  go('deck');
  switchDTab('notes');
});
$('homePdfOverview').addEventListener('click', e => {
  const b = e.target.closest('[data-open-deck]');
  if (!b) return;
  state.deckId = b.dataset.openDeck;
  save();
  go('deck');
  switchDTab('notes');
});
$('dashAddPdfBtn').addEventListener('click', () => $('deckFile').click());
$('dashGenerateBtn').addEventListener('click', () => generateFullPdfSuite($('quickExamDate').value));
$('quickApplyDateBtn').addEventListener('click', () => {
  if (!$('quickExamDate').value){ showToast('Pick an exam date first'); return; }
  generateFullPdfSuite($('quickExamDate').value);
});
$('exportBundleBtn').addEventListener('click', exportStudyBundle);
$('randomQuiz').addEventListener('click', () => {
  const qs = buildQuizFromPdfs(10);
  if (qs.length) startQuiz('PDF Quiz', qs);
  else startQuiz('Quick Bank', shuffle(DATA.questions).slice(0, 10));
  go('quiz');
});

/* ---------------- PYQ & question bank ---------------- */
function fillSelect(el, arr, allLabel){
  el.innerHTML = (allLabel ? '<option value="">' + allLabel + '</option>' : '') + arr.map(x => '<option>' + esc(x) + '</option>').join('');
}
function refreshSubjectFilter(){
  const subs = Array.from(new Set(getActiveSubjectNames().concat(SUBJECTS)));
  const cur = $('fSubject').value;
  fillSelect($('fSubject'), subs, 'All subjects & PDFs');
  if (cur && subs.includes(cur)) $('fSubject').value = cur;
}
function filteredPyq(){
  const s = $('fSubject').value, y = $('fYear').value, ex = $('fExam').value, q = $('fSearch').value.trim().toLowerCase();
  return getAllQuestionPool().filter(item =>
    (!s || item.subject === s) &&
    (!y || String(item.year) === y) &&
    (!ex || item.exam === ex) &&
    (!q || item.q.toLowerCase().includes(q) || String(item.topic || '').toLowerCase().includes(q) || String(item.subject || '').toLowerCase().includes(q))
  );
}
function renderPyq(){
  refreshSubjectFilter();
  const list = filteredPyq();
  $('pyqCount').textContent = list.length + (list.length === 1 ? ' question' : ' questions');
  $('pyqList').innerHTML = list.length ? list.map(item =>
    '<div class="q-card" data-id="' + esc(item.id) + '">' +
      '<div class="q-meta"><span class="badge subj">' + esc(item.subject) + '</span><span class="badge topic">' + esc(item.topic) + '</span><span class="badge year">' + esc(item.year) + '</span><span class="badge exam">' + esc(item.exam) + '</span></div>' +
      '<div class="q-text">' + esc(item.q) + '</div>' +
      '<ul class="opts">' + item.options.map((o, i) => '<li><span class="ol">' + LETTERS[i] + '</span><span>' + esc(o) + '</span></li>').join('') + '</ul>' +
      '<div class="q-actions"><button class="btn ghost small" data-act="ans">💡 Answer</button><button class="btn ghost small" data-act="try">⚔️ Practice</button></div>' +
      '<div class="q-why" hidden></div>' +
    '</div>').join('') : '<div class="empty"><span class="big">🔍</span>No matching questions.</div>';
}
$('pyqList').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const card = b.closest('.q-card');
  const item = getAllQuestionPool().find(x => x.id === card.dataset.id); if (!item) return;
  if (b.dataset.act === 'ans'){
    const box = card.querySelector('.q-why');
    const open = !box.hidden;
    box.hidden = open;
    b.textContent = open ? '💡 Answer' : '🙈 Hide';
    card.querySelectorAll('.opts li').forEach((li, i) => li.classList.toggle('right', !open && i === item.a));
    if (!open) box.innerHTML = '<b>Answer: ' + LETTERS[item.a] + '. ' + esc(item.options[item.a]) + '</b> — ' + esc(item.why);
  } else {
    startQuiz('Single Question', [item]);
    go('quiz');
  }
});
$('applyFilters').addEventListener('click', renderPyq);
$('fSearch').addEventListener('input', renderPyq);
$('resetFilters').addEventListener('click', () => { $('fSubject').value = $('fYear').value = $('fExam').value = $('fSearch').value = ''; renderPyq(); });
$('practiceSet').addEventListener('click', () => {
  const list = filteredPyq();
  if (!list.length){ showToast('No questions in filter'); return; }
  startQuiz('Filtered Set', shuffle(list).slice(0, 10));
  go('quiz');
});

/* ---------------- quiz arena ---------------- */
let quiz = null;
const SECS = 40;

function renderQuizSetup(){
  const decks = state.decks || [];
  const pdfs = decks.filter(isPdfDeck);
  const opts = [];
  if (pdfs.length){
    opts.push('<option value="__PDF_ALL__">📄 All Uploaded PDFs (' + pdfs.length + ')</option>');
    pdfs.forEach(d => opts.push('<option value="DECK::' + esc(d.id) + '">📄 ' + esc(d.name) + '</option>'));
  } else if (decks.length){
    opts.push('<option value="__DECK_ALL__">📑 Uploaded Files (' + decks.length + ')</option>');
  }
  opts.push('<option value="">Mixed (PDFs + Bank)</option>');
  SUBJECTS.forEach(s => opts.push('<option value="' + esc(s) + '">' + esc(s) + '</option>'));
  $('quizSubject').innerHTML = opts.join('');
}

function buildQuizFromPdfs(count, specificDeckId){
  const n = count || 10;
  const decks = state.decks || [];
  const targets = specificDeckId ? decks.filter(d => d.id === specificDeckId) : (getPdfDecks().length ? getPdfDecks() : decks);
  const pool = [];
  targets.forEach(d => {
    const unit = isPdfDeck(d) ? 'Page' : 'Section';
    if (Array.isArray(d.quiz) && d.quiz.length){
      d.quiz.forEach(q => pool.push(Object.assign({}, q, { subject: d.name, exam: isPdfDeck(d) ? 'PDF' : 'Deck' })));
    }
    localDeckQuiz(d, n).forEach(q => {
      q.subject = d.name;
      q.topic = unit + ' ' + String(q.topic || '').replace(/^(Page|Slide|Section)\s*/i, '');
      pool.push(q);
    });
  });
  return shuffle(pool).slice(0, n);
}

function startQuiz(label, qs){
  quiz = { label, qs: shuffle(qs), idx: 0, score: 0, correct: 0, wrong: 0, left: SECS, iv: null, answered: false };
  $('quizSetup').hidden = $('quizResult').hidden = true;
  $('quizPlay').hidden = false;
  $('qTotal').textContent = quiz.qs.length;
  $('qModeTag').textContent = label;
  $('qScore').textContent = 0;
  showQ();
}
function showQ(){
  const q = quiz.qs[quiz.idx];
  quiz.answered = false;
  quiz.left = SECS;
  $('qNow').textContent = quiz.idx + 1;
  $('qFeedback').innerHTML = '';
  $('nextQ').hidden = true;
  $('qMeta').innerHTML = '<span class="badge subj">' + esc(q.subject) + '</span><span class="badge topic">' + esc(q.topic) + '</span><span class="badge year">' + esc(q.year) + '</span>';
  $('qText').textContent = q.q;
  $('qOpts').innerHTML = q.options.map((o, i) => '<button class="opt" data-i="' + i + '"><span class="ol">' + LETTERS[i] + '</span><span>' + esc(o) + '</span></button>').join('');
  paintTimer();
  clearInterval(quiz.iv);
  quiz.iv = setInterval(() => { quiz.left--; paintTimer(); if (quiz.left <= 0){ clearInterval(quiz.iv); pick(-1); } }, 1000);
}
function paintTimer(){
  $('qTimer').textContent = quiz.left;
  $('qTimer').classList.toggle('low', quiz.left <= 8);
  $('timerFill').style.width = (quiz.left / SECS * 100) + '%';
}
function record(q, ok){
  state.done++;
  if (ok) state.right++;
  const s = state.bySubj[q.subject] || (state.bySubj[q.subject] = { n:0, r:0 });
  s.n++; if (ok) s.r++;
  const tk = q.subject + '::' + q.topic;
  const t = state.byTopic[tk] || (state.byTopic[tk] = { n:0, r:0 });
  t.n++; if (ok) t.r++;
  if (!ok && !state.wrong.includes(q.id)) state.wrong.push(q.id);
  if (ok) state.wrong = state.wrong.filter(id => id !== q.id);
  save();
}
function pick(choice){
  if (quiz.answered) return;
  quiz.answered = true;
  clearInterval(quiz.iv);
  const q = quiz.qs[quiz.idx], ok = choice === q.a;
  $$('#qOpts .opt').forEach((b, i) => {
    b.disabled = true;
    if (i === q.a) b.classList.add('correct');
    else if (i === choice) b.classList.add('wrong');
  });
  record(q, ok);
  if (ok){
    const pts = 10 + Math.round(quiz.left / 4);
    quiz.score += pts; quiz.correct++;
    $('qScore').textContent = quiz.score;
    $('qFeedback').innerHTML = '<div class="fb ok"><span class="pts">+' + pts + ' pts</span><b>✅ Correct!</b> ' + esc(q.why) + '</div>';
    addXP(10, 'correct answer');
  } else {
    quiz.wrong++;
    const why = choice < 0 ? "Time's up! " + q.why : q.why;
    $('qFeedback').innerHTML = '<div class="fb no"><b>' + (choice < 0 ? '⏰ Time up — ' : '❌ Not quite — ') + '</b>Answer: <b>' + LETTERS[q.a] + '. ' + esc(q.options[q.a]) + '</b>. ' + esc(why) + '</div>';
  }
  $('nextQ').textContent = quiz.idx + 1 >= quiz.qs.length ? 'See results →' : 'Next question →';
  $('nextQ').hidden = false;
}
$('qOpts').addEventListener('click', e => { const b = e.target.closest('.opt'); if (b) pick(+b.dataset.i); });
$('nextQ').addEventListener('click', () => { quiz.idx++; if (quiz.idx >= quiz.qs.length) finishQuiz(); else showQ(); });
function finishQuiz(){
  $('quizPlay').hidden = true;
  $('quizResult').hidden = false;
  const pct = Math.round((quiz.correct / quiz.qs.length) * 100);
  const msg = pct >= 80 ? '🏆 Great run!' : pct >= 50 ? '💪 Solid progress.' : '🌱 Good practice — review weak spots next.';
  state.history.push({ d:todayStr(), label:quiz.label, pct, score:quiz.score });
  if (state.history.length > 20) state.history.shift();
  save();
  addXP(20, 'quiz completed');
  $('quizResult').innerHTML =
    '<h2>' + msg + '</h2><p class="mut">' + esc(quiz.label) + '</p>' +
    '<div class="score-big">' + pct + '%</div>' +
    '<div class="res-break"><span>✅ ' + quiz.correct + ' right</span><span>❌ ' + quiz.wrong + ' missed</span><span>⚡ ' + quiz.score + ' pts</span></div>' +
    '<div class="btn-row center mt"><button class="btn" id="againBtn">🔁 Play again</button><button class="btn ghost" data-go="analysis">📊 Stats</button><button class="btn ghost" data-go="revise">🔁 Weak topics</button></div>';
  $('againBtn').addEventListener('click', () => startQuiz(quiz.label, quiz.qs));
}
$('startQuiz').addEventListener('click', () => {
  const s = $('quizSubject').value, n = +$('quizCount').value;
  if (s === '__PDF_ALL__' || s === '__DECK_ALL__'){
    const qs = buildQuizFromPdfs(n);
    if (!qs.length){ showToast('Upload a PDF first'); return; }
    startQuiz('PDF Quiz', qs);
    return;
  }
  if (s && s.startsWith('DECK::')){
    const did = s.slice(6);
    const dk = (state.decks || []).find(x => x.id === did);
    const qs = buildQuizFromPdfs(n, did);
    if (!qs.length){ showToast('Not enough quiz material in this PDF'); return; }
    startQuiz('PDF · ' + (dk ? dk.name.slice(0, 18) : 'Quiz'), qs);
    return;
  }
  const pool = s ? getAllQuestionPool().filter(q => q.subject === s) : getAllQuestionPool();
  startQuiz(s || 'Mixed Quiz', shuffle(pool).slice(0, n));
});

/* ---------------- readiness & stats ---------------- */
function renderAnalysis(){
  const acc = state.done ? Math.round((state.right / state.done) * 100) : 0;
  const topics = Object.entries(state.byTopic).map(([k, v]) => ({
    sub: k.split('::')[0], name: k.split('::')[1], n:v.n, r:v.r, acc: Math.round((v.r / v.n) * 100)
  })).sort((a, b) => a.acc - b.acc);
  const weakN = topics.filter(t => t.acc < 60).length, strongN = topics.filter(t => t.acc >= 80).length;

  $('anaStats').innerHTML =
    '<div class="card stat"><span>Exam Readiness</span><b>' + computeReadiness() + '%</b><i>plan + accuracy + cards</i></div>' +
    '<div class="card stat"><span>Quiz Accuracy</span><b>' + (state.done ? acc + '%' : '—') + '</b><i>' + state.right + ' of ' + state.done + ' right</i></div>' +
    '<div class="card stat"><span>Strong Topics</span><b style="color:var(--good)">' + strongN + '</b><i>≥ 80% accuracy</i></div>' +
    '<div class="card stat"><span>Weak Topics</span><b style="color:var(--bad)">' + weakN + '</b><i>&lt; 60% accuracy</i></div>';

  const activeSubs = Array.from(new Set(getActiveSubjectNames().concat(Object.keys(state.bySubj || {})))).slice(0, 8);
  const rows = activeSubs.map(s => { const v = state.bySubj[s] || { n:0, r:0 }; return { name:s.slice(0, 12), pct: v.n ? Math.round((v.r / v.n) * 100) : 0, n:v.n }; });
  const W = 500, H = 205, padL = 36, padB = 34, gap = (W - padL - 16) / rows.length, bw = Math.min(28, gap * 0.56);
  let bars = '<line x1="' + padL + '" y1="16" x2="' + padL + '" y2="' + (H - padB) + '" stroke="#ffffff22"/><line x1="' + padL + '" y1="' + (H - padB) + '" x2="' + (W - 10) + '" y2="' + (H - padB) + '" stroke="#ffffff22"/>';
  rows.forEach((r, i) => {
    const x = padL + i * gap + (gap - bw) / 2, bh = Math.round((r.pct / 100) * (H - padB - 26)), y = H - padB - bh;
    const fill = !r.n ? '#ffffff1a' : r.pct >= 75 ? '#34d399' : r.pct >= 50 ? '#fbbf24' : '#f87171';
    bars += '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + bh + '" rx="6" fill="' + fill + '"/>' +
            '<text class="val" x="' + (x + bw / 2) + '" y="' + (y - 5) + '" text-anchor="middle">' + (r.n ? r.pct + '%' : '·') + '</text>' +
            '<text class="lbl" x="' + (x + bw / 2) + '" y="' + (H - 12) + '" text-anchor="middle">' + esc(r.name) + '</text>';
  });
  $('chartSubjects').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '">' + bars + '</svg>';

  const tr = state.history.slice(-8);
  if (!tr.length){
    $('chartTrend').innerHTML = '<div class="empty"><span class="big">📈</span>Complete a quiz to track your score trend.</div>';
  } else {
    const TW = 500, TH = 205, pL = 34, pR = 16, pT = 20, pB = 32, plotW = TW - pL - pR, plotH = TH - pT - pB;
    const pts = tr.map((h, i) => ({
      x: pL + (tr.length === 1 ? plotW / 2 : i * (plotW / (tr.length - 1))),
      y: pT + plotH - (h.pct / 100) * plotH,
      pct: h.pct,
      d: h.d.slice(5)
    }));
    const grid = [0, 50, 100].map(g => {
      const gy = pT + plotH - (g / 100) * plotH;
      return '<line x1="' + pL + '" y1="' + gy + '" x2="' + (TW - pR) + '" y2="' + gy + '" stroke="#ffffff14" stroke-dasharray="4 4"/><text class="lbl" x="' + (pL - 7) + '" y="' + (gy + 4) + '" text-anchor="end">' + g + '%</text>';
    }).join('');
    const poly = pts.map(p => p.x + ',' + p.y).join(' ');
    const area = pL + ',' + (pT + plotH) + ' ' + poly + ' ' + pts[pts.length - 1].x + ',' + (pT + plotH);
    const dots = pts.map(p => '<circle cx="' + p.x + '" cy="' + p.y + '" r="5" fill="#38bdf8" stroke="#090d1a" stroke-width="2"/><text class="val" x="' + p.x + '" y="' + (p.y - 10) + '" text-anchor="middle">' + p.pct + '%</text><text class="lbl" x="' + p.x + '" y="' + (TH - 9) + '" text-anchor="middle">' + p.d + '</text>').join('');
    $('chartTrend').innerHTML = '<svg viewBox="0 0 ' + TW + ' ' + TH + '">' + grid + '<polygon points="' + area + '" fill="#38bdf81f"/><polyline fill="none" stroke="#38bdf8" stroke-width="2.5" points="' + poly + '"/>' + dots + '</svg>';
  }

  $('topicList').innerHTML = topics.length ? topics.map(t => {
    const [cls, tag, col] = t.acc >= 80 ? ['strong','Strong','#34d399'] : t.acc >= 60 ? ['steady','Steady','#fbbf24'] : ['weak','Weak','#f87171'];
    return '<div class="trow"><div class="tn"><b>' + esc(t.name) + '</b><span>' + esc(t.sub) + ' · ' + t.r + '/' + t.n + '</span></div><div class="tbar"><i style="width:' + t.acc + '%;background:' + col + '"></i></div><div class="tp" style="color:' + col + '">' + t.acc + '%</div><span class="tag ' + cls + '">' + tag + '</span></div>';
  }).join('') : '<div class="empty"><span class="big">🎯</span>No topic stats yet.</div>';
}

/* ---------------- Nexi AI (Teacher + Doubt + Live) ---------------- */
$$('.tab').forEach(t => t.addEventListener('click', () => switchTab(t.dataset.tab)));
function switchTab(name){
  $$('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === name));
  $('tab-teacher').hidden = name !== 'teacher';
  $('tab-doubt').hidden = name !== 'doubt';
  $('tab-live').hidden = name !== 'live';
  if (name === 'live'){ renderLiveLog(); paintLive(); }
}
function renderNexiView(){ fillTopicSelect(); }
function fillTopicSelect(){
  const pool = getAllLessonPool();
  $('nexiTopic').innerHTML = pool.map(l => '<option value="' + esc(l.id) + '">' + esc(l.subject + ' — ' + l.title) + '</option>').join('');
}
function explainLesson(id){
  const pool = getAllLessonPool();
  const l = pool.find(x => x.id === id) || pool[0];
  $('nexiTopic').value = l.id;
  $('nexiOut').innerHTML =
    '<div class="card"><div class="q-meta"><span class="badge subj">' + esc(l.subject) + '</span><span class="badge topic">' + esc(l.topic) + '</span></div>' +
    '<h3 style="margin-top:8px">' + esc(l.title) + '</h3><p class="mut">' + esc(l.intro) + '</p>' +
    l.steps.map((s, i) => '<div class="step"><div class="n">' + (i + 1) + '</div><div><b>' + esc(s[0]) + '</b><p>' + esc(s[1]) + '</p></div></div>').join('') +
    '<div class="example"><b>💡 Takeaway</b><p>' + esc(l.example) + '</p></div></div>';
  addXP(5, 'lesson explained');
}
$('explainBtn').addEventListener('click', () => explainLesson($('nexiTopic').value));
$('surpriseBtn').addEventListener('click', () => {
  const pool = getAllLessonPool();
  explainLesson(pool[Math.floor(Math.random() * pool.length)].id);
});

function botMsg(html, extraCls){
  const d = document.createElement('div');
  d.className = 'msg bot' + (extraCls ? ' ' + extraCls : '');
  d.innerHTML = html;
  $('chatLog').appendChild(d);
  $('chatLog').scrollTop = $('chatLog').scrollHeight;
  return d;
}
function answerDoubt(raw){
  const q = raw.toLowerCase().replace(/[^a-z0-9\s+]/g, ' ').trim();
  const words = q.split(/\s+/).filter(w => w.length > 2);
  if (!words.length) return null;

  for (const d of (state.decks || [])){
    const hits = deckRetrieve(d, raw, 2);
    if (hits.length){
      const lbl = isPdfDeck(d) ? 'Page' : 'Section';
      return 'From <b>' + esc(d.name) + '</b> (' + lbl + ' ' + hits[0].slide.n + '):<br>“' + esc(deckBestSnippet(d, hits[0].slide, raw)) + '”';
    }
  }
  for (const f of DATA.facts){
    if (f.k.some(k => q.includes(k))) return f.a;
  }
  return null;
}
async function sendDoubt(){
  const inp = $('doubtInput'), text = inp.value.trim(); if (!text) return;
  const me = document.createElement('div'); me.className = 'msg me'; me.textContent = text;
  $('chatLog').appendChild(me); inp.value = '';
  $('chatLog').scrollTop = $('chatLog').scrollHeight;
  const ans = answerDoubt(text);
  if (ans){ botMsg(ans); addXP(2, 'doubt answered'); return; }
  if (state.ai && state.ai.auto && navigator.onLine){
    const w = botMsg('<span class="typing"><i></i><i></i><i></i></span> <span class="kv-note">asking Live AI…</span>');
    let acc = '';
    try {
      await askLive(text, { onDelta: c => { acc += c; w.innerHTML = mdLite(acc) + '<span class="cursor"></span>'; $('chatLog').scrollTop = $('chatLog').scrollHeight; } });
      if (!acc.trim()) throw new Error('empty');
      w.innerHTML = mdLite(acc);
      return;
    } catch (e){ w.remove(); }
  }
  botMsg('Not found in your uploaded PDFs or quick reference — switch to <b>Live AI</b> or upload the relevant PDF.', 'idk');
}
$('doubtSend').addEventListener('click', sendDoubt);
$('doubtInput').addEventListener('keydown', e => { if (e.key === 'Enter') sendDoubt(); });

/* ---------------- revise weak ---------------- */
function renderRevise(){
  const weak = weakTopics();
  const wrongQs = getAllQuestionPool().filter(q => state.wrong.includes(q.id));
  if (!weak.length && !wrongQs.length){
    $('weakBox').innerHTML = '<div class="empty"><span class="big">🌟</span>No weak spots yet — take a quiz to track tricky topics.</div>';
    return;
  }
  $('weakBox').innerHTML =
    '<h3 class="mt">Weak Topics</h3>' +
    (weak.length ? weak.map(w => '<div class="weak-chip"><div><b>' + w.acc + '%</b> · ' + esc(w.topic) + ' <span class="mut">(' + w.r + '/' + w.n + ')</span></div><span class="badge subj">' + esc(w.subject) + '</span></div>').join('') : '<p class="mut">No topic below 60%.</p>') +
    '<p class="mut mt"><b>' + wrongQs.length + '</b> missed question(s) queued.</p>' +
    '<ul style="margin:8px 0 0 18px;color:var(--mut);font-size:13.5px">' + DATA.weakTips.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>';
}
$('startRevise').addEventListener('click', () => {
  const all = getAllQuestionPool();
  const weakNames = new Set(weakTopics().map(w => w.topic));
  const prio = all.filter(q => state.wrong.includes(q.id));
  const rest = shuffle(all.filter(q => !state.wrong.includes(q.id) && weakNames.has(q.topic)));
  const pool = prio.concat(rest);
  if (!pool.length){ showToast('Take a quiz first'); return; }
  startQuiz('Weak Drill', pool.slice(0, 10));
  go('quiz');
});

/* ---------------- flashcards ---------------- */
let deck = null;
function renderFlashSetup(){
  const subs = Array.from(new Set(getActiveSubjectNames().concat(SUBJECTS)));
  const cur = $('flashSubject').value;
  $('flashSubject').innerHTML = '<option value="">All decks</option>' + subs.map(s => '<option value="' + esc(s) + '">' + esc(s) + '</option>').join('');
  if (cur && subs.includes(cur)) $('flashSubject').value = cur;
}
$('flashStart').addEventListener('click', () => {
  const s = $('flashSubject').value;
  const all = getAllFlashcardPool();
  const cards = shuffle(s ? all.filter(c => c.subject === s) : all);
  deck = { cards, idx: 0, again: [], totalPool: all.length };
  $('flashDone').hidden = true;
  $('flashArea').hidden = false;
  showCard();
});
function showCard(){
  const c = deck.cards[deck.idx];
  $('flipCard').classList.remove('flipped');
  $('flashMeta').textContent = 'Card ' + (deck.idx + 1) + ' / ' + deck.cards.length;
  $('flashKnown').textContent = state.known.length + ' mastered';
  $('cardSubj').textContent = c.subject;
  $('cardFront').textContent = c.front;
  $('cardBack').textContent = c.back;
}
function flip(){ if (deck) $('flipCard').classList.toggle('flipped'); }
$('flipCard').addEventListener('click', flip);
document.addEventListener('keydown', e => {
  if (e.code === 'Space' && $('view-flash').classList.contains('active') && !$('flashArea').hidden){
    e.preventDefault();
    flip();
  }
});
function nextCard(known){
  const c = deck.cards[deck.idx];
  if (known){
    if (!state.known.includes(c.id)) state.known.push(c.id);
    save();
    addXP(4, 'card mastered');
  } else {
    deck.again.push(c);
  }
  deck.idx++;
  if (deck.idx < deck.cards.length) showCard();
  else if (deck.again.length){
    deck.cards = shuffle(deck.again);
    deck.again = [];
    deck.idx = 0;
    showToast('🔁 Reviewing ' + deck.cards.length + ' missed cards');
    showCard();
  } else {
    $('flashArea').hidden = true;
    $('flashDone').hidden = false;
    $('flashDone').innerHTML = '<h2>🎉 Deck finished!</h2><p class="mut">Mastered: <b>' + state.known.length + '</b> / ' + deck.totalPool + '</p><button class="btn big mt" onclick="$(\'flashStart\').click()">Practice again</button>';
  }
  updateChrome();
}
$('cardKnown').addEventListener('click', () => nextCard(true));
$('cardAgain').addEventListener('click', () => nextCard(false));

/* ---------------- study planner view ---------------- */
let chosenSubs = new Set(SUBJECTS.slice(0, 3));
function renderPlanChips(){
  const names = getActiveSubjectNames();
  const pool = Array.from(new Set(names.concat(SUBJECTS)));
  if (names.length && (!chosenSubs.size || Array.from(chosenSubs).every(s => !names.includes(s)))){
    chosenSubs = new Set(names);
  }
  $('planSubjects').innerHTML = pool.map(s => '<button type="button" class="chip ' + (chosenSubs.has(s) ? 'on' : '') + '">' + esc(s) + '</button>').join('');
}
$('planSubjects').addEventListener('click', e => {
  const c = e.target.closest('.chip'); if (!c) return;
  const s = c.textContent;
  if (chosenSubs.has(s)){
    if (chosenSubs.size === 1){ showToast('Keep at least one subject'); return; }
    chosenSubs.delete(s); c.classList.remove('on');
  } else {
    chosenSubs.add(s); c.classList.add('on');
  }
});
$('genPlan').addEventListener('click', () => {
  const dateStr = $('examDate').value;
  if (!dateStr){ showToast('Pick an exam date'); return; }
  const plan = buildLessonStudyPlan(dateStr, Array.from(chosenSubs), null);
  if (!plan){ showToast('Choose a date between today and 180 days'); return; }
  state.plan = plan;
  $('quickExamDate').value = dateStr;
  save();
  renderPlan();
  renderHome();
  addXP(15, 'study plan generated');
  showToast('🗓️ ' + plan.days.length + '-day plan ready!');
});
function toggleTask(dayStr, idx, done){
  const d = state.plan && state.plan.days.find(x => x.d === dayStr);
  if (!d || !d.tasks[idx]) return;
  const was = d.tasks[idx].done;
  d.tasks[idx].done = done;
  save();
  if (done && !was) addXP(8, 'task done');
  renderPlan();
  renderHome();
}
function renderPlan(){
  renderPlanChips();
  rescheduleMissed();
  const p = state.plan;
  if (!p){ $('planOut').hidden = true; return; }
  $('planOut').hidden = false;
  const today = todayStr();
  const left = Math.max(0, daysUntil(p.exam));
  const totalT = p.days.reduce((a, d) => a + d.tasks.length, 0);
  const doneT = p.days.reduce((a, d) => a + d.tasks.filter(t => t.done).length, 0);
  $('planTitle').textContent = 'Exam on ' + fmtDate(p.exam) + ' · ' + left + ' day(s) left';
  $('planSub').textContent = p.subs.join(' · ');
  $('planProgressBadge').textContent = (totalT ? Math.round((doneT / totalT) * 100) : 0) + '% done (' + doneT + '/' + totalT + ')';
  const show = p.days.filter(d => d.d >= today).slice(0, 35);
  $('planList').innerHTML = selfAwareBannerHTML() + (show.length ? show.map(d => {
    const isToday = d.d === today;
    return '<div class="pday ' + (isToday ? 'today' : '') + '" data-day="' + d.d + '">' +
      '<h4><span>' + (isToday ? '📍 Today · ' : '') + fmtDate(d.d) + '</span><span class="badge">' + d.tasks.filter(x => x.done).length + '/' + d.tasks.length + '</span></h4>' +
      d.tasks.map((t, i) => '<label class="task ' + (t.done ? 'done' : '') + '"><input type="checkbox" data-i="' + i + '"' + (t.done ? ' checked' : '') + '/><span>' + esc(t.t) + (t.fromDay ? ' <span class="badge topic">from ' + esc(fmtDate(t.fromDay)) + '</span>' : '') + '</span></label>').join('') +
      '</div>';
  }).join('') : '<p class="mut">No upcoming days in this plan.</p>');
  $('planList').querySelectorAll('input[type=checkbox]').forEach(cb => cb.addEventListener('change', () => {
    const dayEl = cb.closest('.pday');
    toggleTask((dayEl && dayEl.dataset.day) || todayStr(), +cb.dataset.i, cb.checked);
  }));
}
$('clearPlan').addEventListener('click', () => {
  state.plan = null;
  save();
  renderPlan();
  renderHome();
  showToast('Plan cleared');
});

/* ---------------- pomodoro ---------------- */
const POMO = { focusMin:25, breakMin:5, mode:'focus', left:25 * 60, running:false, endAt:0, iv:null };
const pomoTotalSec = () => (POMO.mode === 'focus' ? POMO.focusMin : POMO.breakMin) * 60;
function pomoPaint(){
  const m = Math.floor(POMO.left / 60), s = POMO.left % 60;
  $('pomoTime').textContent = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  $('pomoTaskView').textContent = $('pomoTask').value.trim() || (POMO.mode === 'focus' ? 'Focus session' : 'Break');
  const pct = Math.max(0, Math.min(100, (1 - POMO.left / pomoTotalSec()) * 100));
  const col = POMO.mode === 'focus' ? 'var(--acc)' : 'var(--good)';
  $('pomoRing').style.background = 'conic-gradient(' + col + ' ' + pct + '%, #ffffff14 0)';
  $('pomoStart').textContent = POMO.running ? '⏸ Pause' : '▶️ Start';
}
function pomoTick(){
  const remain = Math.max(0, Math.round((POMO.endAt - Date.now()) / 1000));
  POMO.left = remain;
  pomoPaint();
  if (remain <= 0){ clearInterval(POMO.iv); POMO.running = false; pomoComplete(); }
}
function pomoComplete(){
  if (POMO.mode === 'focus'){
    state.pomo.sessions = (state.pomo.sessions || 0) + 1;
    state.pomo.totalMin = (state.pomo.totalMin || 0) + POMO.focusMin;
    state.pomo.totalXp = (state.pomo.totalXp || 0) + 25;
    save();
    addXP(25, 'focus session');
    pomoSetMode('break', true);
  } else {
    pomoSetMode('focus', true);
  }
  updateChrome();
}
function pomoSetMode(mode, reset){
  clearInterval(POMO.iv); POMO.running = false;
  POMO.mode = mode;
  if (reset) POMO.left = pomoTotalSec();
  $$('.pomo-mode').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  pomoPaint();
}
$$('.pomo-mode').forEach(b => b.addEventListener('click', () => pomoSetMode(b.dataset.mode, true)));
$('pomoStart').addEventListener('click', () => {
  if (POMO.running){ clearInterval(POMO.iv); POMO.running = false; pomoPaint(); return; }
  POMO.running = true;
  POMO.endAt = Date.now() + POMO.left * 1000;
  POMO.iv = setInterval(pomoTick, 250);
  pomoPaint();
});
$('pomoReset').addEventListener('click', () => pomoSetMode(POMO.mode, true));
$('pomoTask').addEventListener('input', pomoPaint);

/* ---------------- notes ---------------- */
let editingNote = null;
function refreshNoteSubjectOptions(){
  const subs = ['General'].concat(getActiveSubjectNames(), SUBJECTS);
  const unique = Array.from(new Set(subs));
  const cur = $('noteSubject').value;
  $('noteSubject').innerHTML = unique.map(s => '<option value="' + esc(s) + '">' + esc(s) + '</option>').join('');
  if (cur && unique.includes(cur)) $('noteSubject').value = cur;
}
function renderNotes(){
  refreshNoteSubjectOptions();
  const q = $('noteSearch').value.trim().toLowerCase();
  const list = state.notes
    .filter(n => !q || n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q) || (n.subject || '').toLowerCase().includes(q))
    .sort((a, b) => b.ts - a.ts);
  $('noteList').innerHTML = list.length ? list.map(n =>
    '<div class="note" data-id="' + esc(n.id) + '"><h4>' + esc(n.title) + '</h4>' +
    '<div class="note-meta"><span class="badge subj">' + esc(n.subject || 'General') + '</span><span class="badge">' + new Date(n.ts).toLocaleDateString() + '</span></div>' +
    '<p>' + esc(n.body) + '</p>' +
    '<div class="note-actions"><button class="linkbtn" data-na="edit">✏️ Edit</button><button class="linkbtn del" data-na="del">🗑 Delete</button></div></div>'
  ).join('') : '<div class="empty"><span class="big">📝</span>No notes saved yet.</div>';
}
function resetNoteForm(){
  editingNote = null;
  $('noteTitle').value = '';
  $('noteBody').value = '';
  $('noteFormTitle').textContent = '✍️ New Note';
  $('cancelNote').hidden = true;
}
$('saveNote').addEventListener('click', () => {
  const title = $('noteTitle').value.trim(), body = $('noteBody').value.trim();
  if (!title || !body){ showToast('Enter a title and note text'); return; }
  const subject = $('noteSubject').value;
  if (editingNote){
    const n = state.notes.find(x => x.id === editingNote);
    if (n){ n.title = title; n.body = body; n.subject = subject; n.ts = Date.now(); }
    showToast('Note updated');
  } else {
    state.notes.push({ id:'n' + Date.now(), title, body, subject, ts:Date.now() });
    addXP(5, 'note saved');
  }
  save(); resetNoteForm(); renderNotes();
});
$('cancelNote').addEventListener('click', resetNoteForm);
$('noteSearch').addEventListener('input', renderNotes);
$('noteList').addEventListener('click', e => {
  const b = e.target.closest('[data-na]'); if (!b) return;
  const id = b.closest('.note').dataset.id;
  const n = state.notes.find(x => x.id === id); if (!n) return;
  if (b.dataset.na === 'edit'){
    editingNote = id;
    $('noteTitle').value = n.title;
    $('noteBody').value = n.body;
    $('noteSubject').value = n.subject || 'General';
    $('noteFormTitle').textContent = '✏️ Edit Note';
    $('cancelNote').hidden = false;
    window.scrollTo({ top:0, behavior:'smooth' });
  } else {
    state.notes = state.notes.filter(x => x.id !== id);
    if (editingNote === id) resetNoteForm();
    save(); renderNotes(); showToast('Note deleted');
  }
});

/* ---------------- live AI ---------------- */
const AI_PROVIDERS = {
  openai:     { label:'OpenAI',     base:'https://api.openai.com/v1',                         model:'gpt-4o-mini' },
  gemini:     { label:'Gemini',     base:'https://generativelanguage.googleapis.com/v1beta/openai', model:'gemini-2.5-flash' },
  groq:       { label:'Groq',       base:'https://api.groq.com/openai/v1',                    model:'llama-3.3-70b-versatile' },
  openrouter: { label:'OpenRouter', base:'https://openrouter.ai/api/v1',                      model:'deepseek/deepseek-chat-v3-0324:free' },
  custom:     { label:'Custom',     base:'',                                                  model:'' }
};
const AI_SYS = 'You are Nexi, a helpful engineering exam tutor. Answer clearly and concisely using short paragraphs or bullet points and **bold** terms.';
const LIVE_CHIPS = ['Explain deadlock with an example', 'Compare TCP vs UDP', 'How to normalize to 3NF?', 'Quick revision checklist'];
let liveBusy = false, liveAbort = null;

function aiCfg(){
  const a = state.ai || {};
  const p = AI_PROVIDERS[a.provider] || AI_PROVIDERS.openai;
  return {
    mode: a.mode || 'demo',
    provider: a.provider || 'openai',
    key: a.key || '',
    model: a.model || p.model || '',
    base: (a.base || p.base || '').replace(/\/+$/, '')
  };
}
function aiLabel(){
  const c = aiCfg();
  return c.mode === 'demo' ? '🌐 Demo' : '🔑 ' + (AI_PROVIDERS[c.provider] || {}).label + ' · ' + (c.model || 'model');
}
function paintLive(){
  if ($('livePill')) $('livePill').textContent = aiLabel();
  if ($('aiStatusLine')) $('aiStatusLine').textContent = navigator.onLine ? '● ready · ' + aiLabel() : '● offline';
}
function mdLite(t){
  let s = esc(t);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/^[-•]\s+/gm, '• ');
  s = s.replace(/\n/g, '<br>');
  return s;
}
function liveLogAppend(role, text){
  state.ai.log = state.ai.log || [];
  state.ai.log.push({ r: role, t: text });
  if (state.ai.log.length > 40) state.ai.log = state.ai.log.slice(-40);
  save();
  const d = document.createElement('div');
  d.className = 'msg ' + (role === 'me' ? 'me' : 'bot');
  d.innerHTML = role === 'me' ? esc(text) : mdLite(text);
  $('liveLog').appendChild(d);
  $('liveLog').scrollTop = $('liveLog').scrollHeight;
}
function renderLiveLog(){
  const box = $('liveLog'); if (!box) return;
  box.innerHTML = '';
  (state.ai.log || []).forEach(m => {
    const d = document.createElement('div');
    d.className = 'msg ' + (m.r === 'me' ? 'me' : 'bot');
    d.innerHTML = m.r === 'me' ? esc(m.t) : mdLite(m.t);
    box.appendChild(d);
  });
  box.scrollTop = box.scrollHeight;
}
function liveMessages(text){
  const msgs = [{ role:'system', content:AI_SYS }];
  ((state.ai && state.ai.log) || []).slice(-6).forEach(m => msgs.push({ role: m.r === 'me' ? 'user' : 'assistant', content: m.t }));
  msgs.push({ role:'user', content:text });
  return msgs;
}
async function callAI(system, msgs, cb){
  cb = cb || {};
  const c = aiCfg();
  if (!navigator.onLine) throw new Error('You are offline.');
  if (c.mode === 'key'){
    const key = String(c.key || '').replace(/\s+/g, '');
    if (!key) throw new Error('Add an API key in Settings or use Demo mode.');
    if (liveAbort && liveAbort.abort){ try { liveAbort.abort(); } catch (e){} }
    liveAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const messages = (msgs[0] && msgs[0].role === 'system') ? msgs : [{ role:'system', content:system }].concat(msgs);
    const res = await fetch(c.base + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type':'application/json', 'Authorization':'Bearer ' + key },
      body: JSON.stringify({ model: c.model, messages, stream: true }),
      signal: liveAbort ? liveAbort.signal : undefined
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '', full = '';
    while (true){
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream:true });
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines){
        const l = line.trim();
        if (!l.startsWith('data:')) continue;
        const d = l.slice(5).trim();
        if (d === '[DONE]') continue;
        try {
          const j = JSON.parse(d);
          const t = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
          if (t){ full += t; if (cb.onDelta) cb.onDelta(t); }
        } catch (e){}
      }
    }
    return full;
  }
  const q = msgs.filter(m => m.role !== 'system').map(m => (m.role === 'user' ? 'Student: ' : 'Nexi: ') + m.content).join('\n') + '\nNexi:';
  const res = await fetch('https://text.pollinations.ai/' + encodeURIComponent(q) + '?system=' + encodeURIComponent(system));
  if (!res.ok) throw new Error('Demo HTTP ' + res.status);
  const t = (await res.text()).trim();
  if (cb.onDelta) cb.onDelta(t);
  return t;
}
async function askLive(text, cb){ return callAI(AI_SYS, liveMessages(text), cb); }

async function sendLive(){
  if (liveBusy) return;
  const text = $('liveInput').value.trim();
  if (!text) return;
  $('liveInput').value = '';
  liveLogAppend('me', text);
  const bubble = document.createElement('div');
  bubble.className = 'msg bot';
  bubble.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
  $('liveLog').appendChild(bubble);
  $('liveLog').scrollTop = $('liveLog').scrollHeight;
  liveBusy = true;
  $('liveSend').disabled = true;
  $('liveStop').hidden = false;
  let acc = '';
  try {
    await askLive(text, { onDelta: chunk => {
      acc += chunk;
      bubble.innerHTML = mdLite(acc) + '<span class="cursor"></span>';
      $('liveLog').scrollTop = $('liveLog').scrollHeight;
    }});
    if (!acc.trim()) throw new Error('Empty response');
    bubble.innerHTML = mdLite(acc);
    state.ai.log.push({ r:'ai', t:acc });
    save();
  } catch (err){
    bubble.innerHTML = '<div class="fb no"><b>⚠️ Live AI error:</b> ' + esc(err.message) + '</div>';
  } finally {
    liveBusy = false;
    $('liveSend').disabled = false;
    $('liveStop').hidden = true;
  }
}

$('aiGear').addEventListener('click', () => { $('aiSettings').hidden = !$('aiSettings').hidden; });
$$('.ai-mode').forEach(b => b.addEventListener('click', () => {
  state.ai.mode = b.dataset.mode;
  save();
  $$('.ai-mode').forEach(x => x.classList.toggle('active', x === b));
  $('keyFields').hidden = state.ai.mode !== 'key';
  $('demoNote').hidden = state.ai.mode === 'key';
  paintLive();
}));
$('aiProvider').addEventListener('change', () => {
  const p = AI_PROVIDERS[$('aiProvider').value] || AI_PROVIDERS.openai;
  $('aiModel').value = p.model;
  $('aiBase').value = p.base;
  $('aiBaseField').hidden = $('aiProvider').value !== 'custom';
});
function aiReadFields(){
  state.ai.provider = $('aiProvider').value;
  state.ai.model = $('aiModel').value.trim() || (AI_PROVIDERS[state.ai.provider] || {}).model || '';
  state.ai.key = $('aiKey').value.replace(/\s+/g, '');
  state.ai.base = $('aiBase').value.trim();
  save();
  paintLive();
}
$('aiSave').addEventListener('click', () => { aiReadFields(); showToast('AI settings saved'); });
['aiKey','aiModel','aiBase'].forEach(id => $(id).addEventListener('input', aiReadFields));
$('aiProvider').addEventListener('change', aiReadFields);
$('aiTest').addEventListener('click', async () => {
  aiReadFields();
  $('aiTestOut').textContent = '⏳ Testing…';
  try {
    const r = await callAI(AI_SYS, [{ role:'user', content:'Reply OK' }]);
    $('aiTestOut').innerHTML = '<span style="color:var(--good)">✅ Connected: ' + esc(r.slice(0, 40)) + '</span>';
  } catch (e){
    $('aiTestOut').innerHTML = '<span style="color:var(--bad)">❌ ' + esc(e.message) + '</span>';
  }
});
$('aiClear').addEventListener('click', () => {
  state.ai.key = ''; $('aiKey').value = '';
  save(); paintLive(); showToast('Key cleared');
});
$('aiAuto').addEventListener('change', () => { state.ai.auto = $('aiAuto').checked; save(); });
$('liveSend').addEventListener('click', sendLive);
$('liveStop').addEventListener('click', () => { if (liveAbort) liveAbort.abort(); });
$('liveInput').addEventListener('keydown', e => { if (e.key === 'Enter') sendLive(); });
$('liveChips').addEventListener('click', e => { const c = e.target.closest('.chip'); if (c && !liveBusy){ $('liveInput').value = c.textContent; sendLive(); } });

/* ---------------- file parsers (PDF, PPTX, DOCX) ---------------- */
function xmlUnesc(s){
  return String(s).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'")
    .replace(/&#(\d+);/g,(_,d)=>String.fromCharCode(+d)).replace(/&#x([0-9a-f]+);/gi,(_,x)=>String.fromCharCode(parseInt(x,16)))
    .replace(/&amp;/g,'&');
}
function slideParas(xml){
  const out = [], pre = /<a:p(?:\s[^>]*)?>([\s\S]*?)<\/a:p>/g; let m;
  while ((m = pre.exec(xml))){
    let t = ''; const tre = /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g; let tm;
    while ((tm = tre.exec(m[1]))) t += xmlUnesc(tm[1]);
    if (t.trim()) out.push(t.trim());
  }
  return out;
}
function docParas(xml){
  const out = [], pre = /<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g; let m;
  while ((m = pre.exec(xml))){
    let t = ''; const tre = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g; let tm;
    while ((tm = tre.exec(m[1]))) t += xmlUnesc(tm[1]);
    if (t.trim()) out.push(t.trim());
  }
  return out;
}
async function readZip(buf){
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--){
    if (dv.getUint32(i, true) === 0x06054b50){ eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Invalid zip archive.');
  const count = dv.getUint16(eocd + 10, true);
  let off = dv.getUint32(eocd + 16, true);
  const entries = {};
  for (let i = 0; i < count; i++){
    if (dv.getUint32(off, true) !== 0x02014b50) break;
    const method = dv.getUint16(off + 10, true);
    const csize = dv.getUint32(off + 20, true);
    const nlen = dv.getUint16(off + 28, true), elen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true);
    const lho = dv.getUint32(off + 42, true);
    const name = new TextDecoder().decode(u8.subarray(off + 46, off + 46 + nlen));
    entries[name] = { method, csize, lho };
    off += 46 + nlen + elen + clen;
  }
  return { u8, dv, entries };
}
async function zipText(z, name){
  const e = z.entries[name]; if (!e) return null;
  const { u8, dv } = z;
  const nlen = dv.getUint16(e.lho + 26, true), elen = dv.getUint16(e.lho + 28, true);
  const data = u8.subarray(e.lho + 30 + nlen + elen, e.lho + 30 + nlen + elen + e.csize);
  if (e.method === 0) return new TextDecoder().decode(data);
  if (e.method === 8){
    const ds = new DecompressionStream('deflate-raw');
    return await new Response(new Blob([data]).stream().pipeThrough(ds)).text();
  }
  throw new Error('Unsupported compression');
}
async function parsePptxBuffer(name, buf){
  const z = await readZip(buf);
  const files = Object.keys(z.entries).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => parseInt(a.replace(/\D/g, ''), 10) - parseInt(b.replace(/\D/g, ''), 10));
  if (!files.length) throw new Error('No slides found in PPTX.');
  const slides = [];
  for (let i = 0; i < files.length; i++){
    const paras = slideParas(await zipText(z, files[i]) || '');
    const title = (paras[0] && paras[0].length <= 90) ? paras[0] : ('Slide ' + (i + 1));
    slides.push({ n: i + 1, title, text: paras.join('\n').slice(0, 3000) });
  }
  return { id:'dk' + Date.now() + Math.floor(Math.random() * 999), kind:'pptx', name: name.replace(/\.(pptx|pptm|ppsx|ppt)$/i, ''), ts: Date.now(), slides, notes:'', quiz:[], chat:[] };
}
async function parseDocxBuffer(name, buf){
  const z = await readZip(buf);
  const paras = docParas(await zipText(z, 'word/document.xml') || '');
  if (!paras.length) throw new Error('No text found in DOCX.');
  const slides = [];
  let cur = null;
  paras.forEach(p => {
    if (!cur || cur.lines.length >= 10 || (p.length <= 80 && !/[.!?]$/.test(p) && cur.lines.length >= 2)){
      cur = { title: p.slice(0, 80), lines: [p] };
      slides.push(cur);
    } else cur.lines.push(p);
  });
  return {
    id:'dk' + Date.now() + Math.floor(Math.random() * 999),
    kind:'docx',
    name: name.replace(/\.docx$/i, ''),
    ts: Date.now(),
    slides: slides.slice(0, 200).map((s, i) => ({ n: i + 1, title: s.title || ('Section ' + (i + 1)), text: s.lines.join('\n').slice(0, 3000) })),
    notes:'', quiz:[], chat:[]
  };
}
function loadPdfJs(){
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      res(window.pdfjsLib);
    };
    s.onerror = () => rej(new Error('Could not load PDF reader library.'));
    document.head.appendChild(s);
  });
}
async function parsePdfBuffer(name, buf){
  const lib = await loadPdfJs();
  const pdf = await lib.getDocument({ data: new Uint8Array(buf) }).promise;
  const slides = [];
  const max = Math.min(pdf.numPages, 200);
  for (let i = 1; i <= max; i++){
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    let text = '';
    tc.items.forEach(it => { text += it.str + (it.hasEOL ? '\n' : ' '); });
    text = text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    const first = text.split('\n').map(x => x.trim()).find(x => x.length > 2);
    slides.push({ n: i, title: (first && first.length <= 90) ? first : ('Page ' + i), text: text.slice(0, 3000) });
  }
  if (!slides.some(s => s.text.length > 15)) throw new Error('PDF contains no selectable text.');
  return { id:'dk' + Date.now() + Math.floor(Math.random() * 999), kind:'pdf', name: name.replace(/\.pdf$/i, ''), ts: Date.now(), slides, notes:'', quiz:[], chat:[] };
}

/* ---------------- PDFs & Notes workspace ---------------- */
let deckTab = 'notes', deckBusy = false;
const DECK_CHIPS = ['Summarise this PDF', 'Key terms & definitions', 'Explain page 1', 'High-priority topics'];

function formatNotesHtml(raw){
  let s = esc(String(raw || ''));
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/^\s*[-•]\s+(.+)$/gm, '<div class="dn-li">• $1</div>');
  s = s.replace(/\n{2,}/g, '<div class="dn-gap"></div>');
  s = s.replace(/\n/g, '<br>');
  return s;
}
function localDeckNotes(deck){
  const unit = isPdfDeck(deck) ? 'Page' : 'Section';
  const terms = deckKeyTerms(deck).slice(0, 12);
  let out = '**' + deck.name + ' — Study Notes**\nGenerated from ' + deck.slides.length + ' ' + unit.toLowerCase() + 's\n';
  if (terms.length) out += '\n**Key terms:** ' + terms.join(', ') + '\n';
  let budget = 3600;
  (deck.slides || []).forEach(s => {
    if (budget <= 0) return;
    const sents = deckSentenceList(s.text).slice(0, 4);
    const lines = sents.length ? sents : [String(s.text || '').slice(0, 180)].filter(Boolean);
    let block = '\n**' + s.title + ' [' + unit + ' ' + s.n + ']**\n';
    lines.forEach(t => { block += '- ' + t + '\n'; });
    if (block.length > budget){ out += '\n- _(More details in Pages/Sections tab)_'; budget = 0; return; }
    out += block;
    budget -= block.length;
  });
  return out;
}
function localDeckQuiz(deck, n){
  n = n || 10;
  const unit = isPdfDeck(deck) ? 'Page' : 'Section';
  const terms = deckKeyTerms(deck);
  const sents = [];
  (deck.slides || []).forEach(s => deckSentenceList(s.text).forEach(t => sents.push({ s: t, n: s.n, title: s.title })));
  shuffle(sents);
  const picked = [], used = new Set();

  for (const st of sents){
    if (picked.length >= n) break;
    const term = terms.find(t => !used.has(t) && new RegExp('\\b' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(st.s));
    if (!term) continue;
    const blanked = st.s.replace(new RegExp('\\b' + term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i'), '______');
    const distractors = shuffle(terms.filter(t => t !== term && Math.abs(t.length - term.length) <= 8)).slice(0, 3);
    if (distractors.length < 3) continue;
    used.add(term);
    const opts = shuffle([term].concat(distractors));
    picked.push({
      id: 'dq_' + deck.id + '_' + picked.length,
      subject: deck.name,
      topic: unit + ' ' + st.n,
      year: new Date().getFullYear(),
      exam: isPdfDeck(deck) ? 'PDF' : 'Deck',
      q: '[' + deck.name + ' · ' + unit + ' ' + st.n + '] ' + blanked,
      options: opts,
      a: opts.indexOf(term),
      why: unit + ' ' + st.n + ': ' + st.s
    });
  }

  if (picked.length < Math.min(4, n) && (deck.slides || []).length >= 4){
    const valid = deck.slides.filter(s => String(s.text || '').trim().length >= 20);
    shuffle(valid);
    for (const s of valid){
      if (picked.length >= n) break;
      const others = shuffle(valid.filter(x => x.n !== s.n)).slice(0, 3);
      if (others.length < 3) continue;
      const rightTitle = (s.title || (unit + ' ' + s.n)).slice(0, 65);
      const opts = shuffle([rightTitle].concat(others.map(o => (o.title || (unit + ' ' + o.n)).slice(0, 65))));
      if (new Set(opts).size < 4) continue;
      picked.push({
        id: 'dq_t_' + deck.id + '_' + picked.length,
        subject: deck.name,
        topic: unit + ' ' + s.n,
        year: new Date().getFullYear(),
        exam: isPdfDeck(deck) ? 'PDF' : 'Deck',
        q: 'Which section in ' + deck.name + ' covers: “' + String(s.text || '').replace(/\s+/g, ' ').trim().slice(0, 160) + '”?',
        options: opts,
        a: opts.indexOf(rightTitle),
        why: unit + ' ' + s.n + ' is titled “' + rightTitle + '”.'
      });
    }
  }
  return picked;
}

function deckRetrieve(deck, q, k){
  k = k || 3;
  const qt = deckTokenize(q);
  if (!qt.length || !(deck.slides || []).length) return [];
  const N = deck.slides.length, df = {};
  const toks = deck.slides.map(s => {
    const t = deckTokenize(s.title + ' ' + s.title + ' ' + s.text);
    const set = new Set(t);
    qt.forEach(w => { if (set.has(w)) df[w] = (df[w] || 0) + 1; });
    return t;
  });
  return deck.slides.map((s, i) => {
    const tf = {}; toks[i].forEach(w => tf[w] = (tf[w] || 0) + 1);
    let sc = 0;
    qt.forEach(w => { if (tf[w]) sc += (1 + Math.log(tf[w])) * Math.log(1 + N / (1 + (df[w] || 0))); });
    return { slide: s, score: sc };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, k);
}
function deckBestSnippet(deck, slide, q){
  const qt = new Set(deckTokenize(q));
  const sents = deckSentenceList(slide.text);
  if (!sents.length) return String(slide.text || '').slice(0, 180);
  return sents.slice().sort((a, b) =>
    deckTokenize(b).reduce((acc, w) => acc + (qt.has(w) ? 1 : 0), 0) -
    deckTokenize(a).reduce((acc, w) => acc + (qt.has(w) ? 1 : 0), 0)
  )[0];
}

async function handleSingleFile(file){
  const nm = file.name || '';
  const isPdf = /\.pdf$/i.test(nm);
  const isDocx = /\.docx$/i.test(nm);
  const isPptx = /\.(pptx|pptm|ppsx|ppt)$/i.test(nm);
  if (!isPdf && !isDocx && !isPptx) throw new Error('Unsupported file type (use PDF, PPTX, or DOCX).');
  if (file.size > 40 * 1024 * 1024) throw new Error('File exceeds 40 MB limit.');
  const buf = await file.arrayBuffer();
  const deck = isPdf ? await parsePdfBuffer(nm, buf) : (isDocx ? await parseDocxBuffer(nm, buf) : await parsePptxBuffer(nm, buf));
  deck.notes = localDeckNotes(deck);
  deck.quiz = localDeckQuiz(deck, 10);
  return deck;
}

async function handleDeckFiles(fileList, examDateOverride){
  const files = Array.from(fileList || []).filter(Boolean);
  if (!files.length) return;
  if ($('deckStatus')) $('deckStatus').innerHTML = '<span class="kv-note">⏳ Processing ' + files.length + ' file(s)…</span>';
  let added = 0;
  for (const file of files){
    try {
      const deck = await handleSingleFile(file);
      state.decks.unshift(deck);
      state.deckId = deck.id;
      added++;
    } catch (err){
      if ($('deckStatus')) $('deckStatus').innerHTML = '<div class="fb no"><b>⚠️ ' + esc(file.name) + ':</b> ' + esc(err.message) + '</div>';
    }
  }
  if (!added) return;
  if (state.decks.length > 8) state.decks = state.decks.slice(0, 8);
  const targetDate = examDateOverride || ($('modalExamDate') && $('modalExamDate').value) || ($('quickExamDate') && $('quickExamDate').value) || ($('examDate') && $('examDate').value) || iso(addDays(new Date(todayStr() + 'T00:00:00'), 14));
  generateFullPdfSuite(targetDate);
  if ($('deckStatus')) $('deckStatus').innerHTML = '<span class="kv-note" style="color:var(--good)">✅ Added ' + added + ' file(s) and built notes, flashcards, quiz &amp; study plan.</span>';
  renderDeck();
  switchDTab('notes');
}

function currentDeck(){ return (state.decks || []).find(d => d.id === state.deckId) || (state.decks || [])[0] || null; }

function renderDeck(){
  const d = currentDeck();
  $('deckUpload').hidden = !!d;
  $('deckWork').hidden = !d;
  if (!d) return;
  state.deckId = d.id;
  const unit = isPdfDeck(d) ? 'pages' : 'sections';
  $('deckName').textContent = '📄 ' + d.name;
  $('deckMeta').textContent = d.slides.length + ' ' + unit + ' · ' + (d.quiz.length || 0) + ' quiz questions';
  const sw = $('deckSwitch');
  if (state.decks.length > 1){
    sw.hidden = false;
    sw.innerHTML = state.decks.map(x => '<option value="' + x.id + '"' + (x.id === d.id ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('');
  } else {
    sw.hidden = true;
  }
  renderDeckTab();
}
function switchDTab(name){
  deckTab = name;
  $$('.dtab').forEach(t => t.classList.toggle('active', t.dataset.dtab === name));
  ['notes','slides','quiz','plan','ask'].forEach(x => { const el = $('dtab-' + x); if (el) el.hidden = x !== name; });
  renderDeckTab();
}
function renderDeckTab(){
  const d = currentDeck(); if (!d) return;
  if (deckTab === 'notes'){
    if (!d.notes) d.notes = localDeckNotes(d);
    $('dNotes').innerHTML = formatNotesHtml(d.notes);
  }
  if (deckTab === 'slides'){
    const unit = isPdfDeck(d) ? 'pages' : 'sections';
    $('dSlidesCount').textContent = d.slides.length + ' ' + unit;
    $('dSlides').innerHTML = d.slides.map(s =>
      '<div class="pslide"><h4><span class="badge year">' + s.n + '</span> ' + esc(s.title) + '</h4><p>' + esc(s.text).replace(/\n/g, '<br>') + '</p></div>'
    ).join('');
  }
  if (deckTab === 'quiz'){
    if (!d.quiz.length) d.quiz = localDeckQuiz(d, 10);
    $('dqStart').hidden = !d.quiz.length;
    $('dQuizList').innerHTML = d.quiz.length
      ? d.quiz.map((q, i) => '<div class="dq"><b><span class="badge subj">Q' + (i + 1) + '</span> ' + esc(q.q) + '</b><span class="mut" style="font-size:13px">Answer: ' + LETTERS[q.a] + '. ' + esc(q.options[q.a]) + '</span></div>').join('')
      : '<p class="mut">No questions generated yet.</p>';
  }
  if (deckTab === 'plan'){
    if (!$('deckPlanDate').value) $('deckPlanDate').value = ($('examDate').value) || iso(addDays(new Date(todayStr() + 'T00:00:00'), 7));
    $('deckPlanDate').min = todayStr();
  }
  if (deckTab === 'ask'){
    renderDeckChat();
  }
}
function renderDeckChat(){
  const d = currentDeck(); const box = $('deckLog');
  box.innerHTML = '';
  (d.chat || []).forEach(m => {
    const div = document.createElement('div');
    div.className = 'msg ' + (m.r === 'me' ? 'me' : 'bot');
    div.innerHTML = m.r === 'me' ? esc(m.t) : mdLite(m.t);
    box.appendChild(div);
  });
  box.scrollTop = box.scrollHeight;
}
async function sendDeckAsk(){
  const d = currentDeck(); if (!d || deckBusy) return;
  const text = $('deckInput').value.trim(); if (!text) return;
  $('deckInput').value = '';
  d.chat = d.chat || [];
  d.chat.push({ r:'me', t:text });
  renderDeckChat();
  const hits = deckRetrieve(d, text, 2);
  let reply = hits.length
    ? hits.map(h => '<b>[' + (isPdfDeck(d) ? 'Page' : 'Section') + ' ' + h.slide.n + ' · ' + esc(h.slide.title) + ']</b><br>' + esc(deckBestSnippet(d, h.slide, text))).join('<br><br>')
    : 'No matching passage found in <b>' + esc(d.name) + '</b>.';
  if (navigator.onLine && hits.length){
    deckBusy = true;
    try {
      const ctx = hits.map(h => h.slide.title + ': ' + h.slide.text.slice(0, 700)).join('\n\n');
      const aiAns = await callAI('Answer concisely from the given PDF text.', [{ role:'user', content: ctx + '\n\nQuestion: ' + text }]);
      if (aiAns && aiAns.trim()) reply = aiAns.trim();
    } catch (e){}
    deckBusy = false;
  }
  d.chat.push({ r:'ai', t:reply });
  save();
  renderDeckChat();
}

$('deckPick').addEventListener('click', () => $('deckFile').click());
$('deckFile').addEventListener('change', e => { handleDeckFiles(e.target.files); e.target.value = ''; });
{
  const dz = $('deckDrop');
  ['dragenter','dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave','drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files.length) handleDeckFiles(e.dataTransfer.files); });
  dz.addEventListener('click', () => $('deckFile').click());
}
$$('.dtab').forEach(t => t.addEventListener('click', () => switchDTab(t.dataset.dtab)));
$('dSlides').addEventListener('click', e => { const s = e.target.closest('.pslide'); if (s) s.classList.toggle('open'); });
$('dtab-notes').addEventListener('click', e => {
  const b = e.target.closest('[data-dn]'); if (!b) return;
  const d = currentDeck(); if (!d) return;
  if (b.dataset.dn === 'local'){
    d.notes = localDeckNotes(d); save(); renderDeckTab(); showToast('Instant notes updated');
  } else if (b.dataset.dn === 'ai'){
    $('dnStatus').textContent = '✨ Generating AI notes…';
    const ctx = d.slides.slice(0, 25).map(s => s.title + ': ' + s.text.slice(0, 500)).join('\n\n').slice(0, 7500);
    callAI('Create structured exam study notes with **bold** headings and `- ` bullets.', [{ role:'user', content: ctx }])
      .then(txt => { if (txt){ d.notes = txt; save(); renderDeckTab(); } $('dnStatus').textContent = ''; })
      .catch(err => { $('dnStatus').innerHTML = '<span style="color:var(--bad)">' + esc(err.message) + '</span>'; });
  } else if (b.dataset.dn === 'saveNote'){
    state.notes.unshift({ id:'n' + Date.now(), title:'Notes: ' + d.name, subject:d.name, body:d.notes.replace(/\*\*/g, ''), ts:Date.now() });
    save(); renderNotes(); showToast('Saved to My Notes');
  } else if (b.dataset.dn === 'copy'){
    navigator.clipboard.writeText(d.notes || '').then(() => showToast('📋 Copied')).catch(() => showToast('Copy blocked'));
  }
});
$('dtab-quiz').addEventListener('click', e => {
  const b = e.target.closest('[data-dq]'); if (!b) return;
  const d = currentDeck(); if (!d) return;
  if (b.dataset.dq === 'local'){
    d.quiz = localDeckQuiz(d, 10); save(); renderDeckTab(); showToast('Generated ' + d.quiz.length + ' questions');
  } else if (b.dataset.dq === 'start'){
    const qs = d.quiz.length ? d.quiz : localDeckQuiz(d, 10);
    startQuiz('PDF · ' + d.name.slice(0, 18), qs);
    go('quiz');
  }
});
$('dpGen').addEventListener('click', () => {
  const d = currentDeck(); if (!d) return;
  const dateStr = $('deckPlanDate').value;
  if (!dateStr){ showToast('Pick a date'); return; }
  const plan = buildLessonStudyPlan(dateStr, [d.name], d.id);
  if (!plan){ showToast('Choose a date between today and 180 days'); return; }
  state.plan = plan; save(); renderPlan(); renderHome(); showToast('PDF study plan created');
});
$('deckAnother').addEventListener('click', () => $('deckFile').click());
$('deckRegenAll').addEventListener('click', () => generateFullPdfSuite($('examDate').value || $('quickExamDate').value));
$('deckSwitch').addEventListener('change', () => { state.deckId = $('deckSwitch').value; save(); renderDeck(); });
$('deckDelete').addEventListener('click', () => {
  state.decks = (state.decks || []).filter(x => x.id !== state.deckId);
  state.deckId = state.decks[0] ? state.decks[0].id : null;
  save(); syncAllControls(); renderDeck(); renderHome(); showToast('Removed');
});
$('deckAskSend').addEventListener('click', sendDeckAsk);
$('deckInput').addEventListener('keydown', e => { if (e.key === 'Enter') sendDeckAsk(); });
$('deckChips').addEventListener('click', e => { const c = e.target.closest('.chip'); if (c){ $('deckInput').value = c.textContent; sendDeckAsk(); } });

/* ---------------- setup modal ---------------- */
function openSetupModal(){
  const list = $('modalPdfList');
  if (list){
    list.innerHTML = (state.decks || []).length
      ? state.decks.map(d => '<div class="weak-chip"><b>📄 ' + esc(d.name) + '</b><span class="badge subj">' + d.slides.length + ' ' + (isPdfDeck(d) ? 'pages' : 'sections') + '</span></div>').join('')
      : '<p class="mut">No PDFs added yet.</p>';
  }
  const def = (state.plan && state.plan.exam) || $('quickExamDate').value || iso(addDays(new Date(todayStr() + 'T00:00:00'), 14));
  $('modalExamDate').min = todayStr();
  $('modalExamDate').value = def;
  $('setupModal').hidden = false;
}
function closeSetupModal(){ $('setupModal').hidden = true; }

$('openSetupModalBtn').addEventListener('click', openSetupModal);
$('closeSetupModalBtn').addEventListener('click', closeSetupModal);
$('modalSkipBtn').addEventListener('click', closeSetupModal);
$('modalDrop').addEventListener('click', () => $('deckFile').click());
['dragenter','dragover'].forEach(ev => $('modalDrop').addEventListener(ev, e => { e.preventDefault(); $('modalDrop').classList.add('over'); }));
['dragleave','drop'].forEach(ev => $('modalDrop').addEventListener(ev, e => { e.preventDefault(); $('modalDrop').classList.remove('over'); }));
$('modalDrop').addEventListener('drop', e => {
  if (e.dataTransfer && e.dataTransfer.files.length) handleDeckFiles(e.dataTransfer.files, $('modalExamDate').value);
});
$('modalGenerateBtn').addEventListener('click', () => {
  if (generateFullPdfSuite($('modalExamDate').value)) closeSetupModal();
});

/* ---------------- network & init ---------------- */
function netPaint(){
  const p = $('netPill');
  if (navigator.onLine){ p.textContent = '● Online'; p.classList.remove('off'); }
  else { p.textContent = '● Offline'; p.classList.add('off'); }
}
window.addEventListener('online', netPaint);
window.addEventListener('offline', netPaint);

function init(){
  load();
  fillSelect($('fYear'), YEARS.map(String), 'All years');
  fillSelect($('fExam'), EXAMS, 'All types');
  $('doubtChips').innerHTML = DATA.doubtChips.map(c => '<button class="chip">' + esc(c) + '</button>').join('');
  $('doubtChips').addEventListener('click', e => { const c = e.target.closest('.chip'); if (c){ $('doubtInput').value = c.textContent; sendDoubt(); } });
  $('deckChips').innerHTML = DECK_CHIPS.map(c => '<button class="chip">' + esc(c) + '</button>').join('');
  $('liveChips').innerHTML = LIVE_CHIPS.map(c => '<button class="chip">' + esc(c) + '</button>').join('');

  const defDate = (state.plan && state.plan.exam) || iso(addDays(new Date(todayStr() + 'T00:00:00'), 14));
  $('quickExamDate').min = todayStr();
  $('quickExamDate').value = defDate;
  $('examDate').min = todayStr();
  $('examDate').value = defDate;

  state.ai = Object.assign({ mode:'demo', provider:'openai', key:'', model:'', base:'', auto:false, log:[] }, state.ai || {});
  const cfg = aiCfg();
  $('aiProvider').value = cfg.provider;
  $('aiModel').value = cfg.model;
  $('aiKey').value = state.ai.key || '';
  $('aiBase').value = cfg.base || (AI_PROVIDERS[cfg.provider] || {}).base || '';
  $('aiBaseField').hidden = cfg.provider !== 'custom';
  $('aiAuto').checked = !!state.ai.auto;
  $$('.ai-mode').forEach(x => x.classList.toggle('active', x.dataset.mode === state.ai.mode));
  $('keyFields').hidden = state.ai.mode !== 'key';
  $('demoNote').hidden = state.ai.mode === 'key';
  renderLiveLog();
  paintLive();

  ensureDay();
  syncAllControls();
  pomoPaint();
  renderHome();
  renderPyq();
  renderDeck();
  renderNotes();
  botMsg('Hi! Ask a question from your uploaded PDFs or core concepts.');

  if (!state.decks.length && !state.plan) openSetupModal();
  if ('serviceWorker' in navigator && window.isSecureContext){
    try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e){}
  }
}
init();