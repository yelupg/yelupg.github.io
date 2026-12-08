(() => {
  "use strict";

  document.documentElement.classList.add("js");
  document.documentElement.classList.remove("no-js");

  const STORAGE_KEY = "yelupg.translation-lab.v1";
  const MAX_TASKS = 20;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const apiMeta = document.querySelector('meta[name="translation-lab-api"]');
  const apiQuery = new URLSearchParams(window.location.search).get("api");
  const API_BASE = String(apiQuery || (apiMeta && apiMeta.content) || "")
    .trim()
    .replace(/\/+$/, "");
  const hasApi = /^https?:\/\//.test(API_BASE);

  const sourceLabels = {
    sample: "入门练习",
    article: "文章拆句",
    topic: "主题练习"
  };

  const topicLabels = {
    campus: "校园日常",
    tech: "科技与设备",
    society: "社会观察",
    self: "自我表达"
  };

  const sampleTasks = [
    {
      id: "sample-apples",
      prompt: "我喜欢每天早上吃新鲜的苹果。",
      reference: "I like to eat fresh apples every morning.",
      hints: ["like to ...", "every morning"],
      level: "basic",
      source: "sample"
    },
    {
      id: "sample-camera",
      prompt: "他花了一个下午才找到摄像头连接失败的原因。",
      reference:
        "It took him an afternoon to find out why the camera connection failed.",
      hints: ["It took him ... to ...", "connection"],
      level: "basic",
      source: "sample"
    },
    {
      id: "sample-stable",
      prompt:
        "真正的困难不是让设备运行起来，而是让它在不同环境中保持稳定。",
      reference:
        "The real challenge is not getting the device to work, but keeping it stable in different environments.",
      hints: ["not ..., but ...", "keep it stable"],
      level: "advanced",
      source: "sample"
    },
    {
      id: "sample-river",
      prompt:
        "如果明天天气好，我们打算去河边散步，顺便测试新做的设备。",
      reference:
        "If the weather is good tomorrow, we plan to take a walk by the river and test the new device.",
      hints: ["If ...", "take a walk"],
      level: "advanced",
      source: "sample"
    }
  ];

  const topicBank = {
    campus: [
      {
        prompt: "我每天早上七点半去图书馆，因为那时候人比较少。",
        reference:
          "I go to the library at 7:30 every morning because there are fewer people then.",
        hints: ["at 7:30", "fewer people"],
        level: "basic"
      },
      {
        prompt: "这周我准备把报告写完，然后周末去爬山。",
        reference:
          "I plan to finish the report this week and go hiking this weekend.",
        hints: ["plan to", "go hiking"],
        level: "basic"
      },
      {
        prompt: "老师建议我们交作业前先请同学检查一遍。",
        reference:
          "The teacher suggested that we ask a classmate to check our work before handing it in.",
        hints: ["suggested that", "before handing it in"],
        level: "basic"
      },
      {
        prompt:
          "我以前不太敢在课堂上发言，现在正在练习更清楚地表达自己的观点。",
        reference:
          "I used to be afraid to speak in class, but now I am practicing expressing my views more clearly.",
        hints: ["used to", "be afraid to"],
        level: "advanced"
      },
      {
        prompt:
          "如果我们只记住答案而不理解原因，下次遇到类似问题时还是会犯错。",
        reference:
          "If we only memorize answers without understanding the reasons, we will still make mistakes when we face similar problems next time.",
        hints: ["without understanding", "similar problems"],
        level: "advanced"
      },
      {
        prompt:
          "这次小组作业让我意识到，提前分工比最后临时赶工有效得多。",
        reference:
          "This group project made me realize that dividing the work in advance is much more effective than rushing at the last minute.",
        hints: ["made me realize", "in advance"],
        level: "advanced"
      }
    ],
    tech: [
      {
        prompt: "这个小设备可以记录温度，并把数据发送到手机上。",
        reference:
          "This small device can record temperature and send the data to a phone.",
        hints: ["record temperature", "send ... to ..."],
        level: "basic"
      },
      {
        prompt: "当网络断开时，系统会自动保存数据，等连接恢复后再上传。",
        reference:
          "When the network is disconnected, the system saves the data automatically and uploads it after the connection returns.",
        hints: ["When ...", "after the connection returns"],
        level: "basic"
      },
      {
        prompt: "我们花了一个下午才找到问题，原来只是一根线接错了。",
        reference:
          "It took us an afternoon to find the problem, and it turned out that one wire was connected incorrectly.",
        hints: ["It took us ... to ...", "turned out"],
        level: "basic"
      },
      {
        prompt:
          "真正困难的并不是让设备运行起来，而是让它在不同环境中都保持稳定。",
        reference:
          "The real challenge is not getting the device to work, but keeping it stable in different environments.",
        hints: ["not ..., but ...", "keep it stable"],
        level: "advanced"
      },
      {
        prompt:
          "在把一个想法做成原型之前，我们往往低估了细节所花费的时间。",
        reference:
          "Before turning an idea into a prototype, we often underestimate how much time the details will take.",
        hints: ["Before turning ...", "underestimate"],
        level: "advanced"
      },
      {
        prompt:
          "如果系统只在理想条件下工作，那么它离真正可用还有很长的距离。",
        reference:
          "If a system only works under ideal conditions, it is still a long way from being truly usable.",
        hints: ["ideal conditions", "a long way from"],
        level: "advanced"
      }
    ],
    society: [
      {
        prompt: "越来越多的人开始用手机支付，很少再带现金出门。",
        reference:
          "More and more people are starting to pay with their phones and rarely carry cash anymore.",
        hints: ["more and more", "rarely"],
        level: "basic"
      },
      {
        prompt: "有些人喜欢快速获得答案，但我更愿意先花时间理解问题。",
        reference:
          "Some people like to get answers quickly, but I prefer to spend time understanding the problem first.",
        hints: ["prefer to", "understanding the problem"],
        level: "basic"
      },
      {
        prompt: "技术让生活更方便，同时也让我们需要重新思考隐私和安全。",
        reference:
          "Technology makes life more convenient, but it also makes us rethink privacy and security.",
        hints: ["makes life more convenient", "rethink"],
        level: "basic"
      },
      {
        prompt:
          "一个工具是否有价值，不只取决于它有多先进，还取决于人们能不能真正使用它。",
        reference:
          "Whether a tool is valuable depends not only on how advanced it is, but also on whether people can actually use it.",
        hints: ["whether ...", "not only ... but also ..."],
        level: "advanced"
      },
      {
        prompt:
          "当我们习惯依赖推荐算法时，可能会慢慢失去主动选择的能力。",
        reference:
          "When we get used to relying on recommendation algorithms, we may gradually lose the ability to make choices actively.",
        hints: ["get used to", "lose the ability to"],
        level: "advanced"
      },
      {
        prompt:
          "面对新的技术，我们既不应该盲目拒绝，也不应该在没有理解风险之前就接受它。",
        reference:
          "When facing new technology, we should neither reject it blindly nor accept it before understanding the risks.",
        hints: ["neither ... nor ...", "before understanding"],
        level: "advanced"
      }
    ],
    self: [
      {
        prompt: "我喜欢把复杂的问题拆成几个小步骤，然后一个一个解决。",
        reference:
          "I like to break complex problems into small steps and solve them one by one.",
        hints: ["break ... into ...", "one by one"],
        level: "basic"
      },
      {
        prompt: "这个项目并不完美，但它让我学到了很多课堂上学不到的东西。",
        reference:
          "This project is not perfect, but it taught me many things I could not learn in class.",
        hints: ["not perfect", "learn in class"],
        level: "basic"
      },
      {
        prompt: "比起看起来很厉害，我更在意一件事能不能真正做出来。",
        reference:
          "Rather than looking impressive, I care more about whether something can actually be built.",
        hints: ["Rather than", "whether something can"],
        level: "basic"
      },
      {
        prompt:
          "我希望以后能做出既实用又有温度的产品，让技术真正帮助到别人。",
        reference:
          "I hope to create products that are both useful and thoughtful, so that technology can truly help others.",
        hints: ["both ... and ...", "so that"],
        level: "advanced"
      },
      {
        prompt:
          "我不喜欢为了显得努力而忙碌，我更希望把时间花在真正重要的事情上。",
        reference:
          "I don't like being busy just to look hardworking; I would rather spend my time on things that truly matter.",
        hints: ["I would rather", "truly matter"],
        level: "advanced"
      },
      {
        prompt:
          "成长并不意味着不再犯错，而是能更快地发现错误，并且知道怎样继续往前走。",
        reference:
          "Growth does not mean never making mistakes; it means recognizing them sooner and knowing how to keep moving forward.",
        hints: ["does not mean", "keep moving forward"],
        level: "advanced"
      }
    ]
  };

  const elements = {
    todayCount: document.querySelector("#todayCount"),
    sessionDoneCount: document.querySelector("#sessionDoneCount"),
    sessionDrawerMeta: document.querySelector("#sessionDrawerMeta"),
    sessionTitle: document.querySelector("#session-title"),
    practiceCard: document.querySelector(".practice-card"),
    taskSource: document.querySelector("#taskSource"),
    taskLevel: document.querySelector("#taskLevel"),
    taskCounter: document.querySelector("#taskCounter"),
    promptText: document.querySelector("#prompt-text"),
    hintButton: document.querySelector("#hintButton"),
    hintPanel: document.querySelector("#hintPanel"),
    answerInput: document.querySelector("#answerInput"),
    wordCount: document.querySelector("#wordCount"),
    draftState: document.querySelector("#draftState"),
    submitAnswer: document.querySelector("#submitAnswer"),
    nextTaskTop: document.querySelector("#nextTaskTop"),
    feedback: document.querySelector("#feedback"),
    feedbackDetails: document.querySelector("#feedbackDetails"),
    referenceStatus: document.querySelector("#referenceStatus"),
    retryGradeButton: document.querySelector("#retryGradeButton"),
    gradeError: document.querySelector("#gradeError"),
    editAnswerButton: document.querySelector("#editAnswerButton"),
    userAnswerDisplay: document.querySelector("#userAnswerDisplay"),
    referenceAnswer: document.querySelector("#referenceAnswer"),
    aiFeedback: document.querySelector("#aiFeedback"),
    meaningTag: document.querySelector("#meaningTag"),
    naturalTag: document.querySelector("#naturalTag"),
    aiCorrectedBlock: document.querySelector("#aiCorrectedBlock"),
    aiCorrected: document.querySelector("#aiCorrected"),
    grammarIssueList: document.querySelector("#grammarIssueList"),
    aiExplanation: document.querySelector("#aiExplanation"),
    aiAlternatives: document.querySelector("#aiAlternatives"),
    alternativeList: document.querySelector("#alternativeList"),
    prevTask: document.querySelector("#prevTask"),
    nextTask: document.querySelector("#nextTask"),
    progressLabel: document.querySelector("#progressLabel"),
    progressBar: document.querySelector("#progressBar"),
    taskList: document.querySelector("#taskList"),
    clearSession: document.querySelector("#clearSession"),
    openSourceDialog: document.querySelector("#openSourceDialog"),
    sourceDialog: document.querySelector("#sourceDialog"),
    closeSourceDialog: document.querySelector("#closeSourceDialog"),
    sourceForm: document.querySelector("#sourceForm"),
    modeTabs: Array.from(document.querySelectorAll(".mode-tab")),
    modePanels: Array.from(document.querySelectorAll(".mode-panel")),
    taskCount: document.querySelector("#taskCount"),
    articleText: document.querySelector("#articleText"),
    articleFile: document.querySelector("#articleFile"),
    fileName: document.querySelector("#fileName"),
    buildArticle: document.querySelector("#buildArticle"),
    buildTopic: document.querySelector("#buildTopic"),
    topicInput: document.querySelector("#topicInput"),
    formStatus: document.querySelector("#formStatus"),
    historyList: document.querySelector("#historyList"),
    historyCount: document.querySelector("#historyCount"),
    historyDialog: document.querySelector("#historyDialog"),
    historyCloseButton: document.querySelector("#historyCloseButton"),
    historyCloseFooter: document.querySelector("#historyCloseFooter"),
    historyDetailMeta: document.querySelector("#historyDetailMeta"),
    historyDetailPrompt: document.querySelector("#historyDetailPrompt"),
    historyDetailAnswer: document.querySelector("#historyDetailAnswer"),
    historyDetailReferenceBlock: document.querySelector("#historyDetailReferenceBlock"),
    historyDetailReference: document.querySelector("#historyDetailReference"),
    historyDetailReview: document.querySelector("#historyDetailReview"),
    historyMeaningTag: document.querySelector("#historyMeaningTag"),
    historyNaturalTag: document.querySelector("#historyNaturalTag"),
    historyCorrectedBlock: document.querySelector("#historyCorrectedBlock"),
    historyCorrected: document.querySelector("#historyCorrected"),
    historyIssueList: document.querySelector("#historyIssueList"),
    historyExplanation: document.querySelector("#historyExplanation"),
    historyOpenTask: document.querySelector("#historyOpenTask"),
    attemptHistory: document.querySelector("#attemptHistory"),
    attemptHistoryCount: document.querySelector("#attemptHistoryCount"),
    attemptHistoryList: document.querySelector("#attemptHistoryList"),
    toast: document.querySelector("#toast")
  };

  let toastTimer = 0;
  let draftTimer = 0;
  let activeHistoryItem = null;
  let state = loadState();

  function createInitialState() {
    return {
      tasks: sampleTasks.map((task) => ({ ...task })),
      activeIndex: 0,
      drafts: {},
      submissions: {},
      grades: {},
      history: [],
      sessionTitle: "入门练习",
      source: "sample",
      updatedAt: Date.now()
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.tasks) || !parsed.tasks.length) {
        return createInitialState();
      }

      return {
        tasks: parsed.tasks.filter(
          (task) => task && typeof task.prompt === "string" && task.prompt.trim()
        ),
        activeIndex: Number.isInteger(parsed.activeIndex)
          ? Math.max(0, Math.min(parsed.activeIndex, parsed.tasks.length - 1))
          : 0,
        drafts: parsed.drafts && typeof parsed.drafts === "object" ? parsed.drafts : {},
        submissions:
          parsed.submissions && typeof parsed.submissions === "object"
            ? parsed.submissions
            : {},
        grades: parsed.grades && typeof parsed.grades === "object" ? parsed.grades : {},
        history: Array.isArray(parsed.history) ? parsed.history : [],
        sessionTitle: parsed.sessionTitle || "练习",
        source: parsed.source || "sample",
        updatedAt: parsed.updatedAt || Date.now()
      };
    } catch {
      return createInitialState();
    }
  }

  function saveState() {
    state.updatedAt = Date.now();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast("浏览器没有保存空间，本次记录可能丢失");
    }
  }

  function currentTask() {
    return state.tasks[state.activeIndex];
  }

  function formatNumber(number) {
    return String(number).padStart(2, "0");
  }

  function countEnglishWords(value) {
    const matches = value.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g);
    return matches ? matches.length : 0;
  }

  const hintStopwords = new Set(
    "a an the and or but if because although though while when where which who what how to of in on at for from with without by as is are was were be been being it this that these those there their they them we our you your i me my he she his her do does did can could should would may might must will".split(
      " "
    )
  );

  function filterEnglishHints(rawHints) {
    if (!Array.isArray(rawHints)) return [];
    return rawHints
      .filter((hint) => typeof hint === "string")
      .map((hint) => hint.trim())
      .filter(
        (hint) =>
          hint &&
          /[A-Za-z]/.test(hint) &&
          !/[\u3400-\u9fff]/.test(hint)
      )
      .slice(0, 2);
  }

  function fallbackEnglishHints(reference) {
    const words =
      String(reference || "").match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) || [];
    const hints = [];
    const seen = new Set();

    for (const word of words) {
      const key = word.toLowerCase();
      if (key.length < 4 || hintStopwords.has(key) || seen.has(key)) continue;
      seen.add(key);
      hints.push(word);
      if (hints.length === 2) break;
    }
    return hints;
  }

  function resolveTaskHints(task) {
    const hints = filterEnglishHints(task && task.hints);
    if (hints.length) return hints;
    return fallbackEnglishHints(task && task.reference);
  }

  async function apiRequest(path, payload) {
    if (!hasApi) throw new Error("AI 接口尚未配置");

    const response = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(65000)
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const error = new Error(data.error || `请求失败 (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function wait(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  async function requestGradeWithRetry(payload) {
    let lastError;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (attempt > 0) await wait(900);
      try {
        return await apiRequest("/api/grade", payload);
      } catch (error) {
        lastError = error;
        const retryable =
          !error.status ||
          error.status === 408 ||
          error.status === 429 ||
          error.status >= 500;
        if (!retryable || attempt === 1) throw error;
      }
    }
    throw lastError;
  }

  function clearGradeFailure() {
    elements.gradeError.hidden = true;
    elements.gradeError.textContent = "";
    elements.retryGradeButton.hidden = true;
    elements.retryGradeButton.disabled = false;
    elements.retryGradeButton.textContent = "重新批改";
  }

  function setGradeFailure(message) {
    elements.gradeError.textContent = message;
    elements.gradeError.hidden = false;
    elements.retryGradeButton.hidden = false;
    elements.referenceStatus.textContent = "批改失败";
  }

  async function gradeCurrentAnswer(task, text, historyRecord) {
    if (!hasApi) {
      showToast("AI 接口尚未配置，暂时无法批改");
      return;
    }

    clearGradeFailure();
    elements.retryGradeButton.hidden = false;
    elements.retryGradeButton.disabled = true;
    elements.retryGradeButton.textContent = "批改中...";
    setButtonBusy(elements.submitAnswer, true, "AI 批改中...");
    elements.referenceStatus.textContent = "正在批改";

    try {
      const data = await requestGradeWithRetry({
        promptZh: task.prompt,
        referenceEn: task.reference || "",
        userAnswer: text,
        level: task.level
      });
      const grade = normalizeAiGrade(data.grade);
      state.grades[task.id] = grade;
      if (historyRecord) {
        historyRecord.grade = grade;
        historyRecord.reference = task.reference || historyRecord.reference || "";
      }
      saveState();
      renderFeedback();
      renderAttemptHistory();
      renderHistory();
      clearGradeFailure();
      showToast("AI 批改完成");
    } catch (error) {
      renderFeedback();
      setGradeFailure(`批改失败：${error.message}。答案已保存，可以点击“重新批改”。`);
      showToast(`AI 批改未完成：${error.message}`);
    } finally {
      setButtonBusy(elements.submitAnswer, false);
      elements.retryGradeButton.disabled = false;
      elements.retryGradeButton.textContent = "重新批改";
    }
  }

  function setButtonBusy(button, busy, busyLabel) {
    if (busy) {
      button.dataset.idleLabel = button.textContent;
      button.disabled = true;
      button.textContent = busyLabel;
      return;
    }
    button.disabled = false;
    if (button.dataset.idleLabel) button.textContent = button.dataset.idleLabel;
  }

  function normalizeAiTasks(rawTasks, source) {
    if (!Array.isArray(rawTasks)) return [];
    return rawTasks
      .map((task, index) => {
        const prompt =
          typeof task.promptZh === "string"
            ? task.promptZh.trim()
            : typeof task.prompt === "string"
              ? task.prompt.trim()
              : "";
        if (!prompt) return null;
        const reference =
          typeof task.referenceEn === "string"
            ? task.referenceEn.trim()
            : typeof task.reference === "string"
              ? task.reference.trim()
              : "";

        return {
          id: createTaskId(source, prompt, index),
          prompt,
          reference,
          hints: filterEnglishHints(task.hints),
          level: task.level === "advanced" ? "advanced" : "basic",
          focus: Array.isArray(task.focus)
            ? task.focus.filter((item) => typeof item === "string").slice(0, 2)
            : [],
          source
        };
      })
      .filter(Boolean);
  }

  function normalizeAiGrade(raw) {
    const grade = raw && typeof raw === "object" ? raw : {};
    return {
      meaning: ["complete", "partial", "incomplete"].includes(grade.meaning)
        ? grade.meaning
        : "partial",
      naturalness: ["natural", "understandable", "awkward"].includes(
        grade.naturalness
      )
        ? grade.naturalness
        : "understandable",
      corrected: typeof grade.corrected === "string" ? grade.corrected : "",
      grammarIssues: Array.isArray(grade.grammarIssues)
        ? grade.grammarIssues
            .filter((issue) => issue && typeof issue === "object")
            .slice(0, 6)
        : [],
      alternatives: Array.isArray(grade.alternatives)
        ? grade.alternatives
            .filter((alternative) => typeof alternative === "string")
            .slice(0, 2)
        : [],
      explanation:
        typeof grade.explanation === "string" ? grade.explanation : "",
      focus: Array.isArray(grade.focus) ? grade.focus.slice(0, 2) : []
    };
  }

  function isToday(timestamp) {
    if (!timestamp) return false;
    const date = new Date(timestamp);
    const today = new Date();
    return (
      date.getFullYear() === today.getFullYear() &&
      date.getMonth() === today.getMonth() &&
      date.getDate() === today.getDate()
    );
  }

  function getCompletedCount() {
    return state.tasks.filter((task) => Boolean(state.submissions[task.id])).length;
  }

  function renderStats() {
    const todayCount = state.history.filter((item) => isToday(item.submittedAt)).length;
    const completed = getCompletedCount();

    elements.todayCount.textContent = String(todayCount);
    elements.sessionDoneCount.textContent = `${completed}/${state.tasks.length}`;
    elements.sessionDrawerMeta.textContent =
      `${completed}/${state.tasks.length} 已完成`;
    renderHistory();
  }

  function renderSessionList() {
    const fragment = document.createDocumentFragment();

    state.tasks.forEach((task, index) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      const indexEl = document.createElement("span");
      const copyEl = document.createElement("span");
      const stateEl = document.createElement("span");
      const isDone = Boolean(state.submissions[task.id]);

      button.type = "button";
      button.className = "session-item";
      if (index === state.activeIndex) button.classList.add("is-active");
      button.dataset.index = String(index);
      button.setAttribute(
        "aria-label",
        `第 ${index + 1} 句，${task.prompt}${isDone ? "，已完成" : ""}`
      );

      indexEl.className = "session-index";
      indexEl.textContent = formatNumber(index + 1);
      copyEl.className = "session-copy";
      copyEl.textContent = task.prompt;
      stateEl.className = `session-state${isDone ? " is-done" : ""}`;
      stateEl.textContent = isDone ? "已写" : "未写";

      button.append(indexEl, copyEl, stateEl);
      item.append(button);
      fragment.append(item);
    });

    elements.taskList.replaceChildren(fragment);
  }

  function formatHistoryDate(timestamp) {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("zh-CN", {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(date);
  }

  function getHistoryKey(item, index = 0) {
    return String(
      item.historyId ||
        `${item.taskId || "history"}-${item.submittedAt || index}`
    );
  }

  function getHistoryAttempt(item) {
    if (Number.isInteger(item.attempt) && item.attempt > 0) {
      return item.attempt;
    }
    const attempts = state.history
      .filter((entry) => entry.taskId === item.taskId)
      .sort((a, b) => a.submittedAt - b.submittedAt);
    const index = attempts.findIndex(
      (entry) => getHistoryKey(entry) === getHistoryKey(item)
    );
    return index >= 0 ? index + 1 : 1;
  }

  function renderHistoryDetail(item) {
    if (!item) return;
    activeHistoryItem = item;

    const taskIndex = state.tasks.findIndex((task) => task.id === item.taskId);
    const task = taskIndex >= 0 ? state.tasks[taskIndex] : null;
    const grade = item.grade || state.grades[item.taskId] || null;
    const reference = item.reference || (task && task.reference) || "";
    const source = sourceLabels[item.source] || "练习";

    elements.historyDetailMeta.textContent =
      `${item.sessionTitle || "练习"} · ${source} · ${formatHistoryDate(item.submittedAt)}`;
    elements.historyDetailPrompt.textContent = item.prompt || "";
    elements.historyDetailAnswer.textContent = item.answer || "已完成";
    elements.historyDetailReferenceBlock.hidden = !reference;
    elements.historyDetailReference.textContent = reference;

    elements.historyDetailReview.hidden = !grade;
    const issueFragment = document.createDocumentFragment();
    if (grade) {
      const meaningLabels = {
        complete: ["意思完整", "is-positive"],
        partial: ["意思基本完整", "is-warning"],
        incomplete: ["有信息遗漏", "is-negative"]
      };
      const naturalLabels = {
        natural: ["表达自然", "is-positive"],
        understandable: ["表达可理解", "is-warning"],
        awkward: ["表达不够自然", "is-negative"]
      };
      const meaning = meaningLabels[grade.meaning] || meaningLabels.partial;
      const natural =
        naturalLabels[grade.naturalness] || naturalLabels.understandable;

      setFeedbackTag(elements.historyMeaningTag, meaning[0], meaning[1]);
      setFeedbackTag(elements.historyNaturalTag, natural[0], natural[1]);
      elements.historyCorrectedBlock.hidden = Boolean(reference);
      elements.historyCorrected.textContent = reference
        ? ""
        : grade.corrected || "保持当前表达即可。";
      elements.historyExplanation.textContent = grade.explanation || "";

      (grade.grammarIssues || []).forEach((issue) => {
        const listItem = document.createElement("li");
        const change = document.createElement("strong");
        const reason = document.createElement("span");
        change.textContent =
          `${issue.original || "原表达"} → ${issue.correction || "建议修改"}`;
        reason.textContent = issue.reason || "";
        listItem.append(change, reason);
        issueFragment.append(listItem);
      });
    }
    elements.historyIssueList.replaceChildren(issueFragment);

    elements.historyOpenTask.hidden = taskIndex < 0;
    if (taskIndex >= 0) {
      elements.historyOpenTask.dataset.index = String(taskIndex);
    } else {
      delete elements.historyOpenTask.dataset.index;
    }

    if (typeof elements.historyDialog.showModal === "function") {
      elements.historyDialog.showModal();
    } else {
      elements.historyDialog.setAttribute("open", "");
    }
  }

  function closeHistoryDialog() {
    activeHistoryItem = null;
    if (elements.historyDialog.open) elements.historyDialog.close();
    else elements.historyDialog.removeAttribute("open");
  }

  function renderHistory() {
    const history = state.history
      .slice()
      .sort((a, b) => b.submittedAt - a.submittedAt);
    elements.historyCount.textContent = `${state.history.length} 次`;

    if (!history.length) {
      const empty = document.createElement("li");
      empty.className = "history-empty";
      empty.textContent = "完成第一句后，练习记录会出现在这里。";
      elements.historyList.replaceChildren(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    history.forEach((item) => {
      const row = document.createElement("li");
      const button = document.createElement("button");
      const copy = document.createElement("div");
      const prompt = document.createElement("p");
      const meta = document.createElement("div");
      const answer = document.createElement("p");

      button.type = "button";
      button.className = "history-item";
      button.dataset.historyKey = getHistoryKey(item);
      button.setAttribute("aria-label", `查看历史记录：${item.prompt}`);
      prompt.className = "history-prompt";
      prompt.textContent = item.prompt;
      meta.className = "history-meta";
      meta.textContent =
        `${item.sessionTitle || "练习"} · 第 ${getHistoryAttempt(item)} 次 · ${formatHistoryDate(item.submittedAt)}`;
      copy.append(prompt, meta);

      answer.className = "history-answer";
      answer.textContent = item.answer || "已完成";
      button.append(copy, answer);
      row.append(button);
      fragment.append(row);
    });
    elements.historyList.replaceChildren(fragment);
  }

  function renderAttemptHistory() {
    const task = currentTask();
    if (!task) {
      elements.attemptHistory.hidden = true;
      return;
    }

    const attempts = state.history
      .filter((item) => item.taskId === task.id)
      .sort((a, b) => b.submittedAt - a.submittedAt);

    elements.attemptHistory.hidden = attempts.length === 0;
    elements.attemptHistoryCount.textContent = `${attempts.length} 次`;
    if (!attempts.length) {
      elements.attemptHistoryList.replaceChildren();
      return;
    }

    const fragment = document.createDocumentFragment();
    attempts.forEach((item, index) => {
      const row = document.createElement("li");
      const button = document.createElement("button");
      const copy = document.createElement("span");
      const meta = document.createElement("span");

      button.type = "button";
      button.className = "attempt-item";
      if (index === 0) button.classList.add("is-latest");
      button.dataset.historyKey = getHistoryKey(item);
      button.setAttribute("aria-label", `查看第 ${getHistoryAttempt(item)} 次作答`);

      copy.className = "attempt-copy";
      copy.textContent = item.answer || "已完成";
      meta.className = "attempt-meta";
      meta.textContent =
        `${index === 0 ? "最近一次 · " : ""}第 ${getHistoryAttempt(item)} 次 · ${formatHistoryDate(item.submittedAt)}`;

      button.append(copy, meta);
      row.append(button);
      fragment.append(row);
    });
    elements.attemptHistoryList.replaceChildren(fragment);
  }

  function setFeedbackTag(element, text, tone) {
    element.textContent = text;
    element.classList.remove("is-positive", "is-warning", "is-negative");
    if (tone) element.classList.add(tone);
  }

  function renderAiFeedback(grade) {
    if (!grade) {
      elements.aiFeedback.hidden = true;
      return;
    }

    const meaningLabels = {
      complete: ["意思完整", "is-positive"],
      partial: ["意思基本完整", "is-warning"],
      incomplete: ["有信息遗漏", "is-negative"]
    };
    const naturalLabels = {
      natural: ["表达自然", "is-positive"],
      understandable: ["表达可理解", "is-warning"],
      awkward: ["表达不够自然", "is-negative"]
    };
    const meaning = meaningLabels[grade.meaning] || meaningLabels.partial;
    const natural = naturalLabels[grade.naturalness] || naturalLabels.understandable;

    elements.aiFeedback.hidden = false;
    setFeedbackTag(elements.meaningTag, meaning[0], meaning[1]);
    setFeedbackTag(elements.naturalTag, natural[0], natural[1]);
    const task = currentTask();
    const showCorrected = !(task && task.reference);
    elements.aiCorrectedBlock.hidden = !showCorrected;
    elements.aiCorrected.textContent = showCorrected
      ? grade.corrected || "保持当前表达即可。"
      : "";

    const issueFragment = document.createDocumentFragment();
    grade.grammarIssues.forEach((issue) => {
      const item = document.createElement("li");
      const change = document.createElement("strong");
      const reason = document.createElement("span");
      const original = issue.original || "原表达";
      const correction = issue.correction || "建议修改";
      change.textContent = `${original} → ${correction}`;
      reason.textContent = issue.reason || "";
      item.append(change, reason);
      issueFragment.append(item);
    });
    elements.grammarIssueList.replaceChildren(issueFragment);

    elements.aiExplanation.textContent =
      grade.explanation || "AI 已完成语义、语法和自然度检查。";

    const alternatives = Array.isArray(grade.alternatives)
      ? grade.alternatives.filter(Boolean)
      : [];
    elements.aiAlternatives.hidden = alternatives.length === 0;
    const alternativeFragment = document.createDocumentFragment();
    alternatives.forEach((alternative) => {
      const item = document.createElement("li");
      item.textContent = alternative;
      alternativeFragment.append(item);
    });
    elements.alternativeList.replaceChildren(alternativeFragment);
  }

  function renderFeedback() {
    const task = currentTask();
    if (!task) {
      elements.feedback.hidden = true;
      elements.practiceCard.classList.remove("is-reviewing");
      return;
    }

    const submission = state.submissions[task.id];
    if (!submission) {
      elements.feedback.hidden = true;
      elements.practiceCard.classList.remove("is-reviewing");
      return;
    }

    elements.feedback.hidden = false;
    elements.practiceCard.classList.add("is-reviewing");
    elements.userAnswerDisplay.textContent = submission.text;
    elements.userAnswerDisplay.classList.toggle("is-empty", !submission.text);
    const grade = state.grades[task.id];

    if (task.reference) {
      elements.referenceStatus.textContent = grade ? "AI 批改" : "参考表达";
      elements.referenceAnswer.textContent = task.reference;
      elements.referenceAnswer.classList.remove("is-empty");
    } else {
      elements.referenceStatus.textContent = grade ? "AI 批改" : "自检模式";
      elements.referenceAnswer.textContent = "这组句子没有参考译文。";
      elements.referenceAnswer.classList.add("is-empty");
    }
    renderAiFeedback(grade);
    elements.feedbackDetails.open = !grade;
  }

  function renderHint() {
    const task = currentTask();
    const hints = resolveTaskHints(task);
    elements.hintButton.hidden = hints.length === 0;
    elements.hintButton.setAttribute("aria-expanded", "false");
    elements.hintButton.querySelector("span").textContent = "＋";
    elements.hintPanel.hidden = true;
    elements.hintPanel.textContent = hints.join(" · ");
  }

  function renderTask() {
    const task = currentTask();
    if (!task) return;

    clearGradeFailure();
    elements.sessionTitle.textContent = state.sessionTitle;
    elements.taskSource.textContent = sourceLabels[task.source] || "练习";
    elements.taskLevel.textContent = task.level === "advanced" ? "进阶" : "基础";
    elements.taskCounter.textContent = `${formatNumber(state.activeIndex + 1)} / ${formatNumber(state.tasks.length)}`;
    elements.promptText.textContent = task.prompt;
    elements.answerInput.value = state.drafts[task.id] || "";
    elements.wordCount.textContent = `${countEnglishWords(elements.answerInput.value)} words`;
    elements.draftState.textContent = state.drafts[task.id] ? "已自动保存" : "自动保存";

    elements.prevTask.disabled = state.activeIndex === 0;
    elements.nextTask.disabled = state.activeIndex === state.tasks.length - 1;
    elements.nextTaskTop.disabled = state.activeIndex === state.tasks.length - 1;

    const completed = getCompletedCount();
    const progress = state.tasks.length ? (completed / state.tasks.length) * 100 : 0;
    elements.progressLabel.textContent = `第 ${state.activeIndex + 1} 句，共 ${state.tasks.length} 句`;
    elements.progressBar.style.width = `${progress}%`;

    renderHint();
    renderFeedback();
    renderAttemptHistory();
    renderStats();
    renderSessionList();
  }

  function goToTask(index) {
    if (index < 0 || index >= state.tasks.length) return;
    state.activeIndex = index;
    saveState();
    renderTask();
    elements.answerInput.focus({ preventScroll: true });
    document.querySelector(".practice-card").scrollIntoView({
      behavior: reducedMotion.matches ? "auto" : "smooth",
      block: "start"
    });
  }

  function hideFeedback() {
    clearGradeFailure();
    elements.feedback.hidden = true;
    elements.practiceCard.classList.remove("is-reviewing");
  }

  function editCurrentAnswer() {
    hideFeedback();
    elements.answerInput.focus({ preventScroll: true });
    elements.answerInput.setSelectionRange(
      elements.answerInput.value.length,
      elements.answerInput.value.length
    );
    elements.practiceCard.scrollIntoView({
      behavior: reducedMotion.matches ? "auto" : "smooth",
      block: "start"
    });
  }

  function saveDraftSoon() {
    const task = currentTask();
    if (!task) return;
    const taskId = task.id;
    const value = elements.answerInput.value;

    window.clearTimeout(draftTimer);
    elements.draftState.textContent = "保存中";
    draftTimer = window.setTimeout(() => {
      state.drafts[taskId] = value;
      saveState();
      elements.draftState.textContent = "已自动保存";
      window.setTimeout(() => {
        elements.draftState.textContent = "自动保存";
      }, 1200);
    }, 260);
  }

  async function submitCurrentAnswer() {
    if (elements.submitAnswer.disabled) return;
    const task = currentTask();
    const text = elements.answerInput.value.trim();
    if (!task) return;
    if (!text) {
      showToast("先写一句英文再提交");
      elements.answerInput.focus();
      return;
    }

    const previous = state.submissions[task.id];
    const previousGrade = state.grades[task.id] || null;
    const changed = !previous || previous.text !== text;
    const submittedAt = Date.now();
    const historyId = `${task.id}-${submittedAt}`;
    const attempt =
      state.history.filter((item) => item.taskId === task.id).length + 1;
    state.drafts[task.id] = text;
    state.submissions[task.id] = {
      text,
      submittedAt
    };
    const historyRecord = {
      historyId,
      taskId: task.id,
      attempt,
      prompt: task.prompt,
      sessionTitle: state.sessionTitle,
      source: task.source,
      reference: task.reference || "",
      hints: Array.isArray(task.hints) ? task.hints : [],
      level: task.level,
      answer: text,
      submittedAt,
      grade: changed ? null : previousGrade
    };
    state.history.push(historyRecord);
    state.history = state.history.slice(-100);
    if (changed) {
      delete state.grades[task.id];
    }

    window.clearTimeout(draftTimer);
    elements.draftState.textContent = "已自动保存";
    saveState();
    renderFeedback();
    renderAttemptHistory();
    renderStats();
    renderSessionList();

    if (!hasApi) {
      showToast("已保存，当前使用本地自检");
      return;
    }

    await gradeCurrentAnswer(task, text, historyRecord);
  }

  function showToast(message) {
    window.clearTimeout(toastTimer);
    elements.toast.textContent = message;
    elements.toast.classList.add("is-visible");
    toastTimer = window.setTimeout(() => {
      elements.toast.classList.remove("is-visible");
    }, 2200);
  }

  function setFormStatus(message) {
    elements.formStatus.textContent = message;
  }

  function selectedTaskCount() {
    const value = Number(elements.taskCount.value);
    return Math.max(1, Math.min(20, Number.isFinite(value) ? value : 5));
  }

  function openSourceDialog() {
    setFormStatus("");
    if (typeof elements.sourceDialog.showModal === "function") {
      elements.sourceDialog.showModal();
    } else {
      elements.sourceDialog.setAttribute("open", "");
    }
    window.setTimeout(() => elements.articleText.focus(), 40);
  }

  function closeSourceDialog() {
    if (elements.sourceDialog.open) elements.sourceDialog.close();
    else elements.sourceDialog.removeAttribute("open");
  }

  function switchMode(mode) {
    elements.modeTabs.forEach((tab) => {
      const isActive = tab.dataset.mode === mode;
      tab.classList.toggle("is-active", isActive);
      tab.setAttribute("aria-selected", String(isActive));
    });
    elements.modePanels.forEach((panel) => {
      panel.hidden = panel.dataset.panel !== mode;
    });
    setFormStatus("");
  }

  function createTaskId(source, prompt, index) {
    let hash = 0;
    for (let i = 0; i < prompt.length; i += 1) {
      hash = (hash * 31 + prompt.charCodeAt(i)) >>> 0;
    }
    return `${source}-${hash.toString(36)}-${index}`;
  }

  function normalizePrompt(value) {
    return value
      .trim()
      .replace(/^\s*(?:[-*•]|\d+[.)、])\s*/, "")
      .replace(/\s+/g, " ");
  }

  function splitArticleSentences(text) {
    const pieces = [];
    text
      .replace(/\r/g, "")
      .split(/\n+/)
      .forEach((line) => {
        const matches = line.match(/[^。！？!?；;]+[。！？!?；;]?/g);
        if (matches) pieces.push(...matches);
      });

    return pieces
      .map(normalizePrompt)
      .filter((prompt) => prompt.length >= 8);
  }

  function sampleArticleSentences(text, count) {
    const sentences = splitArticleSentences(text);
    return shuffle(sentences).slice(0, Math.min(count, sentences.length, MAX_TASKS));
  }

  function shuffle(items) {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function buildTopicTasks(topic, level) {
    const bank = topicBank[topic] || topicBank.campus;
    const preferred = shuffle(bank.filter((task) => task.level === level));
    const secondary = shuffle(bank.filter((task) => task.level !== level));
    const selected = [...preferred, ...secondary].slice(0, 4);

    return selected.map((task, index) => ({
      ...task,
      id: createTaskId("topic", `${topic}-${task.prompt}`, index),
      source: "topic"
    }));
  }

  function setSession(tasks, title, source) {
    if (!tasks.length) {
      setFormStatus("没有找到可以练习的句子");
      return;
    }

    state = {
      tasks,
      activeIndex: 0,
      drafts: {},
      submissions: {},
      grades: {},
      history: state.history,
      sessionTitle: title,
      source,
      updatedAt: Date.now()
    };
    saveState();
    closeSourceDialog();
    renderTask();
    showToast(`已生成 ${tasks.length} 句练习`);
    document.querySelector(".practice-card").scrollIntoView({
      behavior: reducedMotion.matches ? "auto" : "smooth",
      block: "start"
    });
  }

  async function buildArticleSession() {
    const article = elements.articleText.value.trim();
    const count = selectedTaskCount();
    if (!article) {
      setFormStatus("请先粘贴中文或英文内容");
      return;
    }

    const sampledSentences = sampleArticleSentences(article, count);
    if (!sampledSentences.length) {
      setFormStatus("没有找到适合练习的完整句子");
      return;
    }

    if (hasApi) {
      setFormStatus(`AI 正在处理随机抽取的 ${sampledSentences.length} 句...`);
      setButtonBusy(elements.buildArticle, true, "AI 生成中...");
      try {
        const data = await apiRequest("/api/generate", {
          mode: "article",
          text: sampledSentences.join("\n"),
          count: sampledSentences.length
        });
        const tasks = normalizeAiTasks(data.tasks, "article");
        if (!tasks.length) throw new Error("AI 没有返回有效题目");
        setSession(tasks, `AI 文章练习 · ${tasks.length} 句`, "article");
        return;
      } catch (error) {
        showToast(`AI 生成失败，已使用本地拆句：${error.message}`);
      } finally {
        setButtonBusy(elements.buildArticle, false);
      }
    }

    const tasks = sampledSentences.map((prompt, index) => ({
      id: createTaskId("article", prompt, index),
      prompt,
      reference: "",
      hints: [],
      level: prompt.length > 38 ? "advanced" : "basic",
      source: "article"
    }));

    setSession(tasks, `文章拆句 · ${tasks.length} 句`, "article");
  }

  async function buildTopicSession() {
    const topic = elements.topicInput.value.trim();
    const level =
      document.querySelector('input[name="level"]:checked')?.value || "basic";
    const count = selectedTaskCount();
    const levelLabel = level === "advanced" ? "进阶" : "基础";
    if (!topic) {
      setFormStatus("请先输入一个想练的主题");
      elements.topicInput.focus();
      return;
    }

    if (hasApi) {
      setFormStatus(`AI 正在围绕主题生成 ${count} 道练习...`);
      setButtonBusy(elements.buildTopic, true, "AI 生成中...");
      try {
        const data = await apiRequest("/api/generate", {
          mode: "topic",
          topic,
          level,
          count
        });
        const tasks = normalizeAiTasks(data.tasks, "topic");
        if (!tasks.length) throw new Error("AI 没有返回有效题目");
        setSession(tasks, `${topic} · ${levelLabel}`, "topic");
        return;
      } catch (error) {
        showToast(`AI 生成失败，已使用本地题库：${error.message}`);
      } finally {
        setButtonBusy(elements.buildTopic, false);
      }
    }

    const topicCode = Object.keys(topicLabels).find(
      (key) => topicLabels[key] === topic
    );
    if (!topicCode) {
      setFormStatus("AI 暂不可用，自定义主题需要联网生成");
      return;
    }

    const tasks = buildTopicTasks(topicCode, level).slice(0, count);
    setSession(tasks, `${topic} · ${levelLabel}`, "topic");
  }

  function readArticleFile(file) {
    if (!file) {
      elements.fileName.textContent = "未选择文件";
      return;
    }
    if (file.size > 1024 * 1024) {
      setFormStatus("文件请控制在 1 MB 以内");
      return;
    }

    const reader = new FileReader();
    reader.addEventListener("load", () => {
      elements.articleText.value = String(reader.result || "");
      elements.fileName.textContent = file.name;
      setFormStatus("");
    });
    reader.addEventListener("error", () => {
      setFormStatus("文件读取失败");
    });
    reader.readAsText(file);
  }

  function clearCurrentSession() {
    const confirmed = window.confirm("清空本组的作答和草稿？句子列表会保留。");
    if (!confirmed) return;

    state.drafts = {};
    state.submissions = {};
    state.grades = {};
    const currentIds = new Set(state.tasks.map((task) => task.id));
    state.history = state.history.filter((item) => !currentIds.has(item.taskId));
    state.activeIndex = 0;
    saveState();
    renderTask();
    showToast("本组记录已清空");
  }

  function bindEvents() {
    elements.openSourceDialog.addEventListener("click", openSourceDialog);
    elements.closeSourceDialog.addEventListener("click", closeSourceDialog);
    elements.sourceForm.addEventListener("submit", (event) => event.preventDefault());

    elements.sourceDialog.addEventListener("click", (event) => {
      if (event.target === elements.sourceDialog) closeSourceDialog();
    });

    elements.modeTabs.forEach((tab) => {
      tab.addEventListener("click", () => switchMode(tab.dataset.mode));
    });

    elements.articleFile.addEventListener("change", () => {
      readArticleFile(elements.articleFile.files[0]);
    });

    elements.buildArticle.addEventListener("click", buildArticleSession);
    elements.buildTopic.addEventListener("click", buildTopicSession);
    document.querySelector(".topic-chips").addEventListener("click", (event) => {
      const button = event.target.closest("[data-topic]");
      if (!button) return;
      elements.topicInput.value = button.dataset.topic;
      setFormStatus("");
      elements.topicInput.focus();
    });
    elements.answerInput.addEventListener("input", () => {
      elements.wordCount.textContent = `${countEnglishWords(elements.answerInput.value)} words`;
      hideFeedback();
      saveDraftSoon();
    });

    elements.answerInput.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        submitCurrentAnswer();
      }
    });

    elements.submitAnswer.addEventListener("click", submitCurrentAnswer);
    elements.retryGradeButton.addEventListener("click", () => {
      const task = currentTask();
      const submission = task && state.submissions[task.id];
      if (!task || !submission) return;
      const historyRecord = state.history
        .filter((item) => item.taskId === task.id)
        .sort((a, b) => b.submittedAt - a.submittedAt)[0];
      gradeCurrentAnswer(task, submission.text, historyRecord);
    });
    elements.editAnswerButton.addEventListener("click", editCurrentAnswer);
    elements.prevTask.addEventListener("click", () => goToTask(state.activeIndex - 1));
    elements.nextTask.addEventListener("click", () => goToTask(state.activeIndex + 1));
    elements.nextTaskTop.addEventListener("click", () => goToTask(state.activeIndex + 1));

    elements.hintButton.addEventListener("click", () => {
      const expanded = elements.hintButton.getAttribute("aria-expanded") === "true";
      elements.hintButton.setAttribute("aria-expanded", String(!expanded));
      elements.hintButton.querySelector("span").textContent = expanded ? "＋" : "×";
      elements.hintPanel.hidden = expanded;
    });

    elements.taskList.addEventListener("click", (event) => {
      const button = event.target.closest(".session-item");
      if (!button) return;
      goToTask(Number(button.dataset.index));
    });

    const openHistoryRecord = (event) => {
      const button = event.target.closest("[data-history-key]");
      if (!button) return;
      const item = state.history.find(
        (entry) => getHistoryKey(entry) === button.dataset.historyKey
      );
      renderHistoryDetail(item);
    };

    elements.historyList.addEventListener("click", openHistoryRecord);
    elements.attemptHistoryList.addEventListener("click", openHistoryRecord);

    elements.historyCloseButton.addEventListener("click", closeHistoryDialog);
    elements.historyCloseFooter.addEventListener("click", closeHistoryDialog);
    elements.historyDialog.addEventListener("click", (event) => {
      if (event.target === elements.historyDialog) closeHistoryDialog();
    });
    elements.historyOpenTask.addEventListener("click", () => {
      if (!activeHistoryItem) return;
      const taskIndex = state.tasks.findIndex(
        (task) => task.id === activeHistoryItem.taskId
      );
      if (taskIndex < 0) return;
      closeHistoryDialog();
      goToTask(taskIndex);
    });

    elements.clearSession.addEventListener("click", clearCurrentSession);
  }

  bindEvents();
  renderTask();

  if (state.source === "sample") {
    window.setTimeout(openSourceDialog, 180);
  }
})();
