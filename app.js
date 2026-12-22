(function () {
  "use strict";

  const STORAGE_KEYS = {
    THEME: "sm_quiz_theme",
    PRACTICE_ANSWERS: "sm_quiz_practice_answers",
    MISTAKES: "sm_quiz_mistakes"
  };

  const PAGE_SIZE = 15;

  const state = {
    currentView: "home",
    practiceChapter: 1,
    practiceType: "all",
    practiceSearch: "",
    practicePage: 1,
    practiceAnswers: loadJSON(STORAGE_KEYS.PRACTICE_ANSWERS, {}),
    mistakes: loadJSON(STORAGE_KEYS.MISTAKES, []),
    exam: {
      questions: [],
      answers: {},
      mode: "immediate", // "immediate" | "deferred"
      timerEnabled: false,
      timerSecondsLeft: 0,
      timerInterval: null,
      submitted: false
    }
  };

  // ========================
  // Utilities
  // ========================
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota errors
    }
  }

  function showToast(msg) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  function getChapterQuestions(chId) {
    return (window.QUIZ_DATA && window.QUIZ_DATA[chId]) || [];
  }

  function getAllQuestions() {
    const all = [];
    (window.QUIZ_META?.chapters || []).forEach((ch) => {
      all.push(...getChapterQuestions(ch.id));
    });
    return all;
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function recordMistake(qId) {
    if (!state.mistakes.includes(qId)) {
      state.mistakes.push(qId);
      saveJSON(STORAGE_KEYS.MISTAKES, state.mistakes);
      updateMistakesBadge();
    }
  }

  function removeMistake(qId) {
    const idx = state.mistakes.indexOf(qId);
    if (idx !== -1) {
      state.mistakes.splice(idx, 1);
      saveJSON(STORAGE_KEYS.MISTAKES, state.mistakes);
      updateMistakesBadge();
    }
  }

  function updateMistakesBadge() {
    const badge = document.getElementById("mistakes-badge");
    if (badge) badge.textContent = state.mistakes.length;
  }

  // ========================
  // Theme (Light / Dark)
  // ========================
  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME) || "light";
    applyTheme(saved);

    document.getElementById("theme-toggle").addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme") || "light";
      const next = current === "light" ? "dark" : "light";
      applyTheme(next);
      localStorage.setItem(STORAGE_KEYS.THEME, next);
    });
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const icon = document.getElementById("theme-icon");
    const label = document.getElementById("theme-label");
    if (theme === "dark") {
      if (icon) icon.textContent = "☀️";
      if (label) label.textContent = "الوضع الفاتح";
    } else {
      if (icon) icon.textContent = "🌙";
      if (label) label.textContent = "الوضع الداكن";
    }
  }

  // ========================
  // Navigation
  // ========================
  function switchView(viewName) {
    state.currentView = viewName;
    document.querySelectorAll(".view").forEach((el) => el.classList.remove("active"));
    const target = document.getElementById(`view-${viewName}`);
    if (target) target.classList.add("active");

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });

    if (viewName === "practice") renderPracticeView();
    if (viewName === "exam-setup") updateExamDistributionPreview();
    if (viewName === "mistakes") renderMistakesView();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function initNavigation() {
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });
    document.getElementById("nav-brand").addEventListener("click", (e) => {
      e.preventDefault();
      switchView("home");
    });
    document.getElementById("btn-start-practice").addEventListener("click", () => switchView("practice"));
    document.getElementById("btn-start-exam").addEventListener("click", () => switchView("exam-setup"));
  }

  // ========================
  // Home View
  // ========================
  function renderHome() {
    const chapters = window.QUIZ_META?.chapters || [];
    const totalQuestions = getAllQuestions().length;
    const answeredCount = Object.keys(state.practiceAnswers).length;

    const statsEl = document.getElementById("home-stats");
    statsEl.innerHTML = `
      <div class="stat-pill"><strong>${chapters.length}</strong> فصول مقررة</div>
      <div class="stat-pill"><strong>${totalQuestions}</strong> سؤال متاح</div>
      <div class="stat-pill"><strong>${answeredCount}</strong> سؤال تم حله</div>
    `;

    const filteredAll = getFilteredCombinedQuestions();
    const solvedFilteredAll = filteredAll.filter((q) => state.practiceAnswers[q.id] !== undefined).length;

    const grid = document.getElementById("home-chapters-grid");
    grid.innerHTML =
      chapters
        .map((ch) => {
          const qs = getChapterQuestions(ch.id);
          const solved = qs.filter((q) => state.practiceAnswers[q.id] !== undefined).length;
          return `
          <div class="chapter-card" data-ch="${ch.id}">
            <div class="chapter-card-top">
              <span class="chapter-badge">${ch.shortTitle}</span>
            </div>
            <h3>${ch.title}</h3>
            <p>${ch.description}</p>
            <div class="chapter-meta-row">
              <span>${qs.length} سؤال</span>
              <span>تم حل ${solved}</span>
            </div>
            <button class="btn btn-primary btn-sm open-ch-btn" data-ch="${ch.id}">تدرب على الفصل</button>
          </div>
        `;
        })
        .join("") +
      `
        <div class="chapter-card" data-ch="all">
          <div class="chapter-card-top">
            <span class="chapter-badge">كل الفصول (مفلترة)</span>
          </div>
          <h3>تجميع كل الفصول (الأسئلة المفلترة)</h3>
          <p>أسئلة الفصول الخمسة ذات الإجابات المتقاربة في الحجم + أسئلة العلماء والشخصيات.</p>
          <div class="chapter-meta-row">
            <span>${filteredAll.length} سؤال</span>
            <span>تم حل ${solvedFilteredAll}</span>
          </div>
          <button class="btn btn-primary btn-sm open-ch-btn" data-ch="all">ابدأ التدريب المفلتر</button>
        </div>
      `;

    grid.querySelectorAll(".open-ch-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.practiceChapter = btn.dataset.ch === "all" ? "all" : Number(btn.dataset.ch);
        state.practicePage = 1;
        switchView("practice");
      });
    });
  }

  // ========================
  // Question Card Renderer
  // ========================
  function renderQuestionCard(q, selectedIdx, showFeedback, onSelectCallback) {
    const card = document.createElement("div");
    card.className = "question-card";
    card.dataset.qid = q.id;

    const typeLabel = q.type === "tf" ? "صح وخطأ" : "اختيار من متعدد";
    const letters = ["أ", "ب", "ج", "د"];

    const header = document.createElement("div");
    header.className = "q-header";
    header.innerHTML = `
      <span class="q-badge">الفصل ${q.chapter} • ${typeLabel}</span>
      <span class="q-section">${q.section || ""}</span>
    `;
    card.appendChild(header);

    const text = document.createElement("div");
    text.className = "q-text";
    text.textContent = `${q.num}. ${q.q}`;
    card.appendChild(text);

    const optionsWrap = document.createElement("div");
    optionsWrap.className = "q-options";

    q.options.forEach((optText, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-btn";

      if (showFeedback && selectedIdx !== undefined) {
        if (idx === q.answer) {
          btn.classList.add("correct");
        } else if (idx === selectedIdx && selectedIdx !== q.answer) {
          btn.classList.add("wrong");
        }
        btn.disabled = true;
      } else if (selectedIdx === idx) {
        btn.classList.add("selected");
      }

      const prefix = q.type === "tf" ? "" : `<span class="opt-letter">${letters[idx]}</span>`;
      btn.innerHTML = `${prefix}<span class="opt-text">${optText}</span>`;

      btn.addEventListener("click", () => onSelectCallback(q, idx));
      optionsWrap.appendChild(btn);
    });

    card.appendChild(optionsWrap);

    if (showFeedback && selectedIdx !== undefined) {
      const isCorrect = selectedIdx === q.answer;
      const exp = document.createElement("div");
      exp.className = `q-explanation ${isCorrect ? "exp-correct" : "exp-wrong"}`;
      exp.innerHTML = `
        <strong>${isCorrect ? "✓ إجابة صحيحة!" : "✗ إجابة غير صحيحة"}</strong>
        <p>${q.explanation || ""}</p>
      `;
      card.appendChild(exp);
    }

    return card;
  }

  function isScientistOrPersonalityQuestion(q) {
    const text = `${q.q} ${(q.options || []).join(" ")}`;
    const keywords = [
      "العالم", "الدكتور", "د.", "أرسطو", "سقراط", "أفلاطون", "نيوتن",
      "أينشتاين", "آينشتاين", "أديسون", "إديسون", "بافلوف", "خالد بن الوليد",
      "فيكتور فرانكل", "ستيفن كوفي", "نابليون هيل", "جابلونسكي", "ديمنج",
      "تايلور", "فورد", "ويبر", "بلاك وموتون", "كيفين إكينبري", "والاس",
      "سيمبسون", "عبد الله البريدي", "أرخميدس", "كبلر", "دي بونو", "أوزبورن",
      "التشلر", "ألتشولر", "عمر بن الخطاب", "أبو هريرة", "عثمان بن عفان",
      "علي بن أبي طالب", "ساكيشي", "كيشيرو", "الشخصيات", "ينسبه الكتاب إلى",
      "من أقوال", "مقولة", "تُنسب إلى"
    ];
    return keywords.some((kw) => text.includes(kw));
  }

  function hasBalancedOptionLengths(q) {
    if (q.type === "tf" || !q.options || q.options.length < 4) return true;
    const lengths = q.options.map((o) => o.trim().length).sort((a, b) => a - b);
    const thirdLongest = lengths[lengths.length - 2];
    const longest = lengths[lengths.length - 1];
    // استبعاد الأسئلة التي بها 3 إجابات قصيرة متقاربة وإجابة واحدة طويلة بشكل واضح
    if (longest > thirdLongest * 1.8 && longest - thirdLongest > 15) {
      return false;
    }
    return true;
  }

  function getFilteredCombinedQuestions() {
    return getAllQuestions().filter(
      (q) => isScientistOrPersonalityQuestion(q) || hasBalancedOptionLengths(q)
    );
  }

  // ========================
  // Chapter Practice View
  // ========================
  function initPracticeControls() {
    const pills = document.getElementById("practice-chapter-pills");
    const chapters = window.QUIZ_META?.chapters || [];
    pills.innerHTML =
      chapters
        .map(
          (ch) =>
            `<button class="ch-pill ${ch.id === state.practiceChapter ? "active" : ""}" data-ch="${ch.id}">${ch.shortTitle}</button>`
        )
        .join("") +
      `<button class="ch-pill ${state.practiceChapter === "all" ? "active" : ""}" data-ch="all">كل الفصول (مفلترة)</button>`;

    pills.querySelectorAll(".ch-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.practiceChapter = btn.dataset.ch === "all" ? "all" : Number(btn.dataset.ch);
        state.practicePage = 1;
        renderPracticeView();
      });
    });

    document.querySelectorAll("#practice-type-tabs .tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#practice-type-tabs .tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.practiceType = btn.dataset.type;
        state.practicePage = 1;
        renderPracticeView();
      });
    });

    document.getElementById("practice-search").addEventListener("input", (e) => {
      state.practiceSearch = e.target.value.trim();
      state.practicePage = 1;
      renderPracticeView();
    });

    document.getElementById("btn-reset-chapter").addEventListener("click", () => {
      const qs = state.practiceChapter === "all" ? getFilteredCombinedQuestions() : getChapterQuestions(state.practiceChapter);
      qs.forEach((q) => {
        delete state.practiceAnswers[q.id];
      });
      saveJSON(STORAGE_KEYS.PRACTICE_ANSWERS, state.practiceAnswers);
      state.practicePage = 1;
      renderPracticeView();
      renderHome();
      showToast("تمت إعادة تعيين الأسئلة بنجاح");
    });
  }

  function renderPracticeView() {
    if (state.practiceChapter === "all") {
      document.getElementById("practice-title").textContent = "كل الفصول (الأسئلة المفلترة)";
      document.getElementById("practice-subtitle").textContent =
        "تجميع لكل الفصول يشمل الأسئلة ذات الإجابات المتقاربة في الطول + أسئلة العلماء والشخصيات (مع استبعاد الأسئلة ذات الإجابة الواحدة الطويلة).";
    } else {
      const chMeta = (window.QUIZ_META?.chapters || []).find((c) => c.id === state.practiceChapter);
      if (chMeta) {
        document.getElementById("practice-title").textContent = chMeta.title;
        document.getElementById("practice-subtitle").textContent = chMeta.scopeNote || chMeta.description;
      }
    }

    document.querySelectorAll("#practice-chapter-pills .ch-pill").forEach((btn) => {
      const val = btn.dataset.ch === "all" ? "all" : Number(btn.dataset.ch);
      btn.classList.toggle("active", val === state.practiceChapter);
    });

    let questions =
      state.practiceChapter === "all"
        ? getFilteredCombinedQuestions()
        : getChapterQuestions(state.practiceChapter);
    if (state.practiceType !== "all") {
      questions = questions.filter((q) => q.type === state.practiceType);
    }
    if (state.practiceSearch) {
      const term = state.practiceSearch.toLowerCase();
      questions = questions.filter(
        (q) => q.q.toLowerCase().includes(term) || (q.section && q.section.toLowerCase().includes(term))
      );
    }

    const total = questions.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (state.practicePage > totalPages) state.practicePage = totalPages;

    const start = (state.practicePage - 1) * PAGE_SIZE;
    const pageItems = questions.slice(start, start + PAGE_SIZE);

    const solvedInFilter = questions.filter((q) => state.practiceAnswers[q.id] !== undefined).length;
    document.getElementById("practice-progress-info").textContent = `عرض ${pageItems.length} من ${total} سؤال (تم حل ${solvedInFilter})`;

    const listEl = document.getElementById("practice-questions-list");
    listEl.innerHTML = "";

    if (pageItems.length === 0) {
      listEl.innerHTML = `<div class="empty-state">لا توجد أسئلة مطابقة للبحث الحالي.</div>`;
    } else {
      pageItems.forEach((q) => {
        const selected = state.practiceAnswers[q.id];
        const card = renderQuestionCard(q, selected, true, (question, idx) => {
          state.practiceAnswers[question.id] = idx;
          saveJSON(STORAGE_KEYS.PRACTICE_ANSWERS, state.practiceAnswers);
          if (idx === question.answer) {
            removeMistake(question.id);
          } else {
            recordMistake(question.id);
          }
          renderPracticeView();
          renderHome();
        });
        listEl.appendChild(card);
      });
    }

    renderPagination(totalPages);
  }

  function renderPagination(totalPages) {
    const pagEl = document.getElementById("practice-pagination");
    if (totalPages <= 1) {
      pagEl.innerHTML = "";
      return;
    }

    let html = "";
    for (let i = 1; i <= totalPages; i++) {
      html += `<button class="page-btn ${i === state.practicePage ? "active" : ""}" data-page="${i}">${i}</button>`;
    }
    pagEl.innerHTML = html;
    pagEl.querySelectorAll(".page-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.practicePage = Number(btn.dataset.page);
        renderPracticeView();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });
  }

  // ========================
  // Comprehensive Exam Setup
  // ========================
  function initExamSetup() {
    const grid = document.getElementById("exam-chapters-grid");
    const chapters = window.QUIZ_META?.chapters || [];
    grid.innerHTML = chapters
      .map((ch) => {
        const count = getChapterQuestions(ch.id).length;
        return `
          <label class="exam-ch-checkbox">
            <input type="checkbox" class="exam-ch-input" value="${ch.id}" checked />
            <div class="exam-ch-box">
              <span class="ch-name">${ch.shortTitle}</span>
              <span class="ch-count">${count} سؤال متاح</span>
            </div>
          </label>
        `;
      })
      .join("");

    grid.querySelectorAll(".exam-ch-input").forEach((cb) => {
      cb.addEventListener("change", updateExamDistributionPreview);
    });

    document.getElementById("btn-select-all-ch").addEventListener("click", () => {
      grid.querySelectorAll(".exam-ch-input").forEach((cb) => (cb.checked = true));
      updateExamDistributionPreview();
    });

    document.getElementById("btn-clear-all-ch").addEventListener("click", () => {
      grid.querySelectorAll(".exam-ch-input").forEach((cb) => (cb.checked = false));
      updateExamDistributionPreview();
    });

    const rangeEl = document.getElementById("exam-count-range");
    const numEl = document.getElementById("exam-count-number");
    rangeEl.addEventListener("input", () => {
      numEl.value = rangeEl.value;
      updateExamDistributionPreview();
    });
    numEl.addEventListener("input", () => {
      rangeEl.value = Math.min(100, Math.max(5, Number(numEl.value) || 5));
      updateExamDistributionPreview();
    });

    const timerCheck = document.getElementById("exam-timer-enabled");
    const timerWrap = document.getElementById("timer-minutes-wrap");
    timerCheck.addEventListener("change", () => {
      timerWrap.style.display = timerCheck.checked ? "flex" : "none";
    });

    document.getElementById("btn-launch-exam").addEventListener("click", launchExam);
  }

  function getSelectedExamChapters() {
    return Array.from(document.querySelectorAll(".exam-ch-input:checked")).map((cb) => Number(cb.value));
  }

  function computeEqualDistribution(selectedChIds, totalRequested) {
    if (selectedChIds.length === 0) return {};
    const base = Math.floor(totalRequested / selectedChIds.length);
    let remainder = totalRequested % selectedChIds.length;
    const dist = {};
    selectedChIds.forEach((chId) => {
      const available = getChapterQuestions(chId).length;
      const target = base + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
      dist[chId] = Math.min(available, target);
    });
    return dist;
  }

  function updateExamDistributionPreview() {
    const selected = getSelectedExamChapters();
    const totalReq = Math.max(1, Number(document.getElementById("exam-count-number").value) || 20);
    const preview = document.getElementById("exam-distribution-preview");

    if (selected.length === 0) {
      preview.innerHTML = `<span class="danger-text">يرجى اختيار فصل واحد على الأقل.</span>`;
      return;
    }

    const dist = computeEqualDistribution(selected, totalReq);
    const actualTotal = Object.values(dist).reduce((a, b) => a + b, 0);
    const parts = selected.map((chId) => `الفصل ${chId}: <strong>${dist[chId]}</strong>`).join(" • ");
    preview.innerHTML = `التوزيع المتساوي (${actualTotal} سؤال): ${parts}`;
  }

  // ========================
  // Active Exam
  // ========================
  function launchExam() {
    const selected = getSelectedExamChapters();
    if (selected.length === 0) {
      showToast("يرجى اختيار فصل واحد على الأقل");
      return;
    }

    const totalReq = Math.max(1, Number(document.getElementById("exam-count-number").value) || 20);
    const dist = computeEqualDistribution(selected, totalReq);

    let examQuestions = [];
    selected.forEach((chId) => {
      const pool = shuffleArray(getChapterQuestions(chId));
      examQuestions.push(...pool.slice(0, dist[chId]));
    });
    examQuestions = shuffleArray(examQuestions).map((q, idx) => ({ ...q, num: idx + 1 }));

    const mode = document.querySelector('input[name="exam-mode"]:checked')?.value || "immediate";
    const timerEnabled = document.getElementById("exam-timer-enabled").checked;
    const timerMins = Math.max(1, Number(document.getElementById("exam-timer-minutes").value) || 20);

    clearInterval(state.exam.timerInterval);
    state.exam = {
      questions: examQuestions,
      answers: {},
      mode,
      timerEnabled,
      timerSecondsLeft: timerMins * 60,
      timerInterval: null,
      submitted: false
    };

    switchView("exam-active");
    renderActiveExam();

    if (timerEnabled) {
      startExamTimer();
    } else {
      document.getElementById("exam-timer-display").style.display = "none";
    }
  }

  function startExamTimer() {
    const timerEl = document.getElementById("exam-timer-display");
    timerEl.style.display = "inline-flex";
    updateTimerDisplay();

    state.exam.timerInterval = setInterval(() => {
      state.exam.timerSecondsLeft--;
      updateTimerDisplay();
      if (state.exam.timerSecondsLeft <= 0) {
        clearInterval(state.exam.timerInterval);
        showToast("انتهى وقت الامتحان! تم تسليم الإجابات تلقائياً.");
        finishExam();
      }
    }, 1000);
  }

  function updateTimerDisplay() {
    const secs = Math.max(0, state.exam.timerSecondsLeft);
    const m = String(Math.floor(secs / 60)).padStart(2, "0");
    const s = String(secs % 60).padStart(2, "0");
    const timerEl = document.getElementById("exam-timer-display");
    timerEl.textContent = `⏱ ${m}:${s}`;
    timerEl.classList.toggle("urgent", secs > 0 && secs <= 60);
  }

  function renderActiveExam() {
    const total = state.exam.questions.length;
    const answered = Object.keys(state.exam.answers).length;
    document.getElementById("exam-progress-text").textContent = `تمت الإجابة على ${answered} من ${total}`;
    const pct = total ? Math.round((answered / total) * 100) : 0;
    document.getElementById("exam-progress-fill").style.width = `${pct}%`;

    const listEl = document.getElementById("exam-questions-list");
    listEl.innerHTML = "";
    const showFeedback = state.exam.mode === "immediate";

    state.exam.questions.forEach((q) => {
      const selected = state.exam.answers[q.id];
      const card = renderQuestionCard(q, selected, showFeedback, (question, idx) => {
        if (state.exam.submitted) return;
        state.exam.answers[question.id] = idx;
        if (state.exam.mode === "immediate") {
          if (idx === question.answer) removeMistake(question.id);
          else recordMistake(question.id);
        }
        renderActiveExam();
      });
      listEl.appendChild(card);
    });
  }

  function finishExam() {
    clearInterval(state.exam.timerInterval);
    state.exam.submitted = true;

    let correctCount = 0;
    const byChapter = {};

    state.exam.questions.forEach((q) => {
      if (!byChapter[q.chapter]) byChapter[q.chapter] = { total: 0, correct: 0 };
      byChapter[q.chapter].total++;
      const ans = state.exam.answers[q.id];
      if (ans === q.answer) {
        correctCount++;
        byChapter[q.chapter].correct++;
        removeMistake(q.id);
      } else if (ans !== undefined) {
        recordMistake(q.id);
      }
    });

    const total = state.exam.questions.length;
    const pct = total ? Math.round((correctCount / total) * 100) : 0;

    const scoreCircle = document.getElementById("results-score-circle");
    scoreCircle.style.setProperty("--score-pct", pct);
    scoreCircle.style.setProperty(
      "--score-color",
      pct >= 65 ? "var(--success)" : pct >= 50 ? "var(--warning)" : "var(--danger)"
    );
    document.getElementById("results-percent").textContent = `${pct}%`;
    document.getElementById("results-fraction").textContent = `${correctCount} / ${total}`;
    document.getElementById("results-message").textContent =
      pct >= 85 ? "ممتاز! أداء رائع جداً." : pct >= 65 ? "جيد جداً، استمر في المراجعة." : "تحتاج لمزيد من التدريب والمراجعة.";

    const breakdownEl = document.getElementById("results-breakdown");
    breakdownEl.innerHTML = Object.keys(byChapter)
      .sort((a, b) => Number(a) - Number(b))
      .map((chId) => {
        const item = byChapter[chId];
        return `<div class="breakdown-pill">الفصل ${chId}: <strong>${item.correct} / ${item.total}</strong></div>`;
      })
      .join("");

    const reviewEl = document.getElementById("results-review-list");
    reviewEl.innerHTML = "";
    state.exam.questions.forEach((q) => {
      const selected = state.exam.answers[q.id];
      const card = renderQuestionCard(q, selected !== undefined ? selected : -1, true, () => {});
      reviewEl.appendChild(card);
    });

    switchView("exam-results");
  }

  function initExamActiveControls() {
    document.getElementById("btn-finish-exam").addEventListener("click", finishExam);
    document.getElementById("btn-quit-exam").addEventListener("click", () => {
      clearInterval(state.exam.timerInterval);
      switchView("exam-setup");
    });
    document.getElementById("btn-retry-exam").addEventListener("click", () => switchView("exam-setup"));
    document.getElementById("btn-results-home").addEventListener("click", () => switchView("home"));
  }

  // ========================
  // Mistakes Review View
  // ========================
  function renderMistakesView() {
    const listEl = document.getElementById("mistakes-questions-list");
    listEl.innerHTML = "";

    const allMap = new Map(getAllQuestions().map((q) => [q.id, q]));
    const mistakeQuestions = state.mistakes.map((id) => allMap.get(id)).filter(Boolean);

    if (mistakeQuestions.length === 0) {
      listEl.innerHTML = `<div class="empty-state">لا توجد أخطاء مسجلة حالياً. أحسنت! 🎉</div>`;
      return;
    }

    mistakeQuestions.forEach((q) => {
      const card = renderQuestionCard(q, undefined, false, (question, idx) => {
        if (idx === question.answer) {
          removeMistake(question.id);
          showToast("أحسنت! تمت إزالة السؤال من قائمة الأخطاء.");
          renderMistakesView();
        } else {
          const updated = renderQuestionCard(question, idx, true, () => {});
          card.replaceWith(updated);
        }
      });
      listEl.appendChild(card);
    });
  }

  function initMistakesControls() {
    document.getElementById("btn-clear-mistakes").addEventListener("click", () => {
      state.mistakes = [];
      saveJSON(STORAGE_KEYS.MISTAKES, []);
      updateMistakesBadge();
      renderMistakesView();
      showToast("تم مسح سجل الأخطاء");
    });
  }

  // ========================
  // Boot
  // ========================
  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    initNavigation();
    initPracticeControls();
    initExamSetup();
    initExamActiveControls();
    initMistakesControls();
    updateMistakesBadge();
    renderHome();
  });
})();
