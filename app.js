const storageKey = "personal-finance-web-regions-v1";
const defaultSavingsGoals = { taiwan: 0, malaysia: 0 };
const supabaseClient = window.supabase?.createClient(
  window.SUPABASE_CONFIG?.url,
  window.SUPABASE_CONFIG?.publishableKey
);
let currentUser = null;
let toastTimer;

function showToast(message) {
  const toast = document.getElementById("app-toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 3000);
}

let activeAmountCalculatorInput = null;
let amountCalculatorOriginalValue = "";

function isAmountCalculatorInput(element) {
  return element instanceof HTMLInputElement && element.matches(
    "[data-amount-input], .inline-amount-input, #credit-card-bill-amount, .savings-goal-edit-form input"
  );
}

function evaluateAmountExpression(rawExpression) {
  const source = String(rawExpression || "").trim().replace(/[×xX]/g, "*").replace(/÷/g, "/");
  if (!source) throw new Error("请输入算式。");
  if (!/^[0-9+\-*/().\s]+$/.test(source)) throw new Error("只可使用数字、括号与四则运算。");

  let index = 0;
  const skipSpaces = () => { while (/\s/.test(source[index] || "")) index += 1; };
  const parseFactor = () => {
    skipSpaces();
    if (source[index] === "+" || source[index] === "-") {
      const operator = source[index++];
      const value = parseFactor();
      return operator === "-" ? -value : value;
    }
    if (source[index] === "(") {
      index += 1;
      const value = parseExpression();
      skipSpaces();
      if (source[index] !== ")") throw new Error("括号未完成。");
      index += 1;
      return value;
    }
    const match = source.slice(index).match(/^(?:\d+(?:\.\d*)?|\.\d+)/);
    if (!match) throw new Error("算式格式不正确。");
    index += match[0].length;
    return Number(match[0]);
  };
  const parseTerm = () => {
    let value = parseFactor();
    while (true) {
      skipSpaces();
      const operator = source[index];
      if (operator !== "*" && operator !== "/") break;
      index += 1;
      const next = parseFactor();
      if (operator === "/" && next === 0) throw new Error("不可除以 0。");
      value = operator === "*" ? value * next : value / next;
    }
    return value;
  };
  const parseExpression = () => {
    let value = parseTerm();
    while (true) {
      skipSpaces();
      const operator = source[index];
      if (operator !== "+" && operator !== "-") break;
      index += 1;
      const next = parseTerm();
      value = operator === "+" ? value + next : value - next;
    }
    return value;
  };

  const result = parseExpression();
  skipSpaces();
  if (index !== source.length) throw new Error("算式格式不正确。");
  if (!Number.isFinite(result)) throw new Error("计算结果无效。");
  if (result < 0) throw new Error("金额不可小于 0。");
  return result;
}

function formatCalculatedAmount(value) {
  const rounded = Number(Number(value).toFixed(10));
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

function updateAmountCalculator() {
  if (!activeAmountCalculatorInput) return;
  const expression = activeAmountCalculatorInput.value.trim();
  const expressionElement = document.getElementById("amount-calculator-expression");
  const resultElement = document.getElementById("amount-calculator-result");
  expressionElement.textContent = expression || "0";
  if (!expression) {
    resultElement.textContent = "输入算式";
    activeAmountCalculatorInput.removeAttribute("aria-invalid");
    return;
  }
  try {
    resultElement.textContent = "＝ " + formatCalculatedAmount(evaluateAmountExpression(expression));
    activeAmountCalculatorInput.removeAttribute("aria-invalid");
  } catch (error) {
    resultElement.textContent = error.message;
    activeAmountCalculatorInput.setAttribute("aria-invalid", "true");
  }
}

function positionAmountCalculator() {
  if (!activeAmountCalculatorInput) return;
  const calculator = document.getElementById("amount-calculator");
  const rect = activeAmountCalculatorInput.getBoundingClientRect();
  const margin = 12;
  const width = Math.min(328, window.innerWidth - margin * 2);
  const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
  calculator.style.width = width + "px";
  calculator.style.left = left + "px";
  calculator.style.top = Math.min(window.innerHeight - calculator.offsetHeight - margin, Math.max(margin, rect.bottom + 8)) + "px";
  if (calculator.getBoundingClientRect().bottom > window.innerHeight - margin && rect.top > calculator.offsetHeight + margin) {
    calculator.style.top = Math.max(margin, rect.top - calculator.offsetHeight - 8) + "px";
  }
}

function closeAmountCalculator(restoreOriginalValue = false) {
  if (restoreOriginalValue && activeAmountCalculatorInput?.isConnected) {
    activeAmountCalculatorInput.value = amountCalculatorOriginalValue;
    activeAmountCalculatorInput.removeAttribute("aria-invalid");
  }
  activeAmountCalculatorInput?.classList.remove("is-calculator-active");
  activeAmountCalculatorInput = null;
  document.getElementById("amount-calculator").hidden = true;
}

function openAmountCalculator(input) {
  if (activeAmountCalculatorInput === input) return;
  closeAmountCalculator(false);
  activeAmountCalculatorInput = input;
  amountCalculatorOriginalValue = input.value;
  input.classList.add("is-calculator-active");
  const calculator = document.getElementById("amount-calculator");
  calculator.hidden = false;
  updateAmountCalculator();
  requestAnimationFrame(positionAmountCalculator);
}

function applyAmountCalculator() {
  if (!activeAmountCalculatorInput) return;
  try {
    const value = formatCalculatedAmount(evaluateAmountExpression(activeAmountCalculatorInput.value));
    const input = activeAmountCalculatorInput;
    input.value = value;
    input.removeAttribute("aria-invalid");
    closeAmountCalculator(false);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  } catch (error) {
    document.getElementById("amount-calculator-result").textContent = error.message;
    activeAmountCalculatorInput.setAttribute("aria-invalid", "true");
  }
}

function setupAmountCalculator() {
  const calculator = document.getElementById("amount-calculator");
  document.addEventListener("focusin", (event) => {
    if (isAmountCalculatorInput(event.target) && !event.target.readOnly && !event.target.disabled) openAmountCalculator(event.target);
  });
  document.addEventListener("input", (event) => {
    if (event.target === activeAmountCalculatorInput) updateAmountCalculator();
  });
  document.addEventListener("keydown", (event) => {
    if (event.target !== activeAmountCalculatorInput || event.isComposing) return;
    if (event.key === "Enter" || event.key === "=") {
      event.preventDefault();
      event.stopImmediatePropagation();
      applyAmountCalculator();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeAmountCalculator(true);
    }
  }, true);
  document.addEventListener("pointerdown", (event) => {
    if (!activeAmountCalculatorInput || calculator.contains(event.target) || event.target === activeAmountCalculatorInput) return;
    const savingUnbilled = activeAmountCalculatorInput.id === "credit-card-unbilled-amount" &&
      event.target.closest("#credit-card-save-unbilled");
    closeAmountCalculator(!savingUnbilled);
  });
  calculator.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || !activeAmountCalculatorInput) return;
    const action = button.dataset.calculatorAction;
    if (action === "cancel") return closeAmountCalculator(true);
    if (action === "clear") activeAmountCalculatorInput.value = "";
    else if (action === "backspace") activeAmountCalculatorInput.value = activeAmountCalculatorInput.value.slice(0, -1);
    else if (action === "equals") return applyAmountCalculator();
    else activeAmountCalculatorInput.value += button.dataset.calculatorValue || "";
    updateAmountCalculator();
    activeAmountCalculatorInput.focus({ preventScroll: true });
  });
  window.addEventListener("resize", positionAmountCalculator);
  window.addEventListener("scroll", positionAmountCalculator, true);
}
let cloudSyncTimer;
let automaticSync = false;
let cloudSyncInProgress = false;
let pendingSignOut = false;
let cloudSyncBaseline = null;
let localChangeVersion = 0;
let creditCardSchemaReady = true;
let creditCardSettingsEditing = false;
let unbilledSchemaReady = true;
const primaryCreditCardId = "primary";
const taipeiMonthFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Taipei", year: "numeric", month: "2-digit",
});
const taipeiUpdateFormatter = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei", dateStyle: "medium", timeStyle: "short",
});

function queueCloudSync() {
  if (pendingSignOut || !currentUser || !localStorage.getItem(`personal-finance-cloud-imported-${currentUser.id}`)) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => {
    if (pendingSignOut || !currentUser || cloudSyncInProgress) return;
    automaticSync = true;
    document.getElementById("import-local-data").click();
  }, 1200);
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || "");
}

function makeDatabaseIds(data = financeData) {
  const collections = ["assets", "income", "expenses", "personalExpenses", "liabilities"];
  const card = data.creditCard;
  Object.entries(data.months).forEach(([month, monthRegions]) => {
    ["taiwan", "malaysia"].forEach((country) => {
      const region = monthRegions[country];
      collections.forEach((collection) => {
        region[collection].forEach((item) => {
          if (isUuid(item.id)) return;
          const oldId = item.id;
          item.id = globalThis.crypto.randomUUID();
          if (!oldId || !card || country !== "taiwan") return;
          if (collection === "assets" && card.setting?.paymentAssetId === oldId) {
            card.setting.paymentAssetId = item.id;
          }
          for (const bill of card.bills || []) {
            if (bill.statementMonth !== month) continue;
            if (collection === "assets" && bill.paymentAssetId === oldId) bill.paymentAssetId = item.id;
            if (collection === "liabilities" && bill.liabilityRecordId === oldId) bill.liabilityRecordId = item.id;
          }
        });
      });
    });
  });
  return data;
}

function getCloudRecords(userId, data = financeData) {
  const typeMap = {
    assets: "asset",
    income: "income",
    expenses: "expense",
    personalExpenses: "personal_expense",
    liabilities: "liability",
  };
  const records = [];
  Object.entries(data.months).forEach(([monthKey, monthRegions]) => {
    ["taiwan", "malaysia"].forEach((country) => {
      const region = monthRegions[country];
      Object.entries(typeMap).forEach(([collection, recordType]) => {
        region[collection].forEach((item) => {
          records.push({
            id: item.id,
            user_id: userId,
            month_key: monthKey,
            country,
            record_type: recordType,
            category: recordType === "asset" ? item.category || null : null,
            institution: recordType === "asset" ? item.institution || null : null,
            ownership: recordType === "asset" ? item.ownership || "owned" : "owned",
            name: item.name,
            currency: region.currency,
            amount: Number(item.amount),
            note: recordType === "asset" ? item.note || null : null,
          });
        });
      });
    });
  });
  return records;
}

function defaultCreditCardData() {
  return { setting: null, bills: [], unbilled: {} };
}

function getTaipeiMonth(now = new Date()) {
  const parts = taipeiMonthFormatter.formatToParts(now);
  return parts.find((part) => part.type === "year").value + "-" +
    parts.find((part) => part.type === "month").value;
}

function unbilledLiabilities(id, month, data = financeData) {
  if (id !== "taiwan" || month !== getTaipeiMonth()) return 0;
  return Object.values(data.creditCard?.unbilled || {}).reduce((sum, entry) => sum + entry.amount, 0);
}

function totalLiabilitiesFor(id, month, region) {
  return total(region.liabilities) + unbilledLiabilities(id, month);
}

function creditCardLiabilityName(setting, statementMonth) {
  return `${setting?.cardName || "信用卡"} 待付款（${statementMonth}）`;
}

// A card bill and its liability are one logical record. Older local data could
// contain duplicate liabilities when a database write failed after the
// liability had already been saved. Keep one, repair its link, and remove only
// the card-generated duplicates.
function normaliseCreditCardData(data = financeData) {
  data.creditCard = data.creditCard || defaultCreditCardData();
  const card = data.creditCard;
  card.bills = Array.isArray(card.bills) ? card.bills : [];
  let changed = false;
  const seenMonths = new Set();
  const uniqueBills = [];

  card.bills.forEach((bill) => {
    const key = `${bill.country || "taiwan"}:${bill.statementMonth || ""}`;
    if (!bill.statementMonth || seenMonths.has(key)) {
      changed = true;
      return;
    }
    seenMonths.add(key);
    uniqueBills.push(bill);
  });
  if (uniqueBills.length !== card.bills.length) card.bills = uniqueBills;
  if (!card.setting) return changed;

  card.bills.forEach((bill) => {
    if ((bill.country || "taiwan") !== "taiwan") return;
    if (!data.months[bill.statementMonth]) {
      data.months[bill.statementMonth] = createEmptyRegions();
      changed = true;
    }
    const liabilities = data.months[bill.statementMonth].taiwan.liabilities;
    const expectedName = creditCardLiabilityName(card.setting, bill.statementMonth);
    const linked = liabilities.find((item) => item.id === bill.liabilityRecordId);
    const sameName = liabilities.filter((item) => item.name === expectedName);

    if (bill.status === "paid") {
      const remaining = liabilities.filter((item) => item.id !== bill.liabilityRecordId && item.name !== expectedName);
      if (remaining.length !== liabilities.length) {
        data.months[bill.statementMonth].taiwan.liabilities = remaining;
        changed = true;
      }
      return;
    }

    let primary = linked || sameName[0];
    if (!primary) {
      primary = {
        id: bill.liabilityRecordId || globalThis.crypto.randomUUID(),
        name: expectedName,
        amount: Number(bill.amount),
      };
      liabilities.push(primary);
      changed = true;
    }
    if (bill.liabilityRecordId !== primary.id) {
      bill.liabilityRecordId = primary.id;
      changed = true;
    }
    if (primary.name !== expectedName || Number(primary.amount) !== Number(bill.amount)) {
      primary.name = expectedName;
      primary.amount = Number(bill.amount);
      changed = true;
    }
    const remaining = liabilities.filter((item) => item === primary || item.name !== expectedName);
    if (remaining.length !== liabilities.length) {
      data.months[bill.statementMonth].taiwan.liabilities = remaining;
      changed = true;
    }
  });
  return changed;
}

function creditCardBillForLiability(recordId) {
  return (financeData.creditCard?.bills || []).find((bill) => bill.liabilityRecordId === recordId && bill.status === "open") || null;
}

function cloneCloudData(data) {
  return structuredClone({
    months: data.months || {},
    savingsGoals: { ...defaultSavingsGoals, ...(data.savingsGoals || {}) },
    creditCard: { ...defaultCreditCardData(), ...(data.creditCard || {}) },
  });
}

function createCloudData(records, settings, goals, cardSetting, cardBills) {
  const months = {};
  const ensureMonth = (monthKey) => {
    if (!months[monthKey]) months[monthKey] = createEmptyRegions();
    return months[monthKey];
  };
  const collectionMap = { asset: "assets", income: "income", expense: "expenses", personal_expense: "personalExpenses", liability: "liabilities" };
  records.forEach((record) => {
    const region = ensureMonth(record.month_key)[record.country];
    if (!region || !collectionMap[record.record_type]) return;
    region.currency = record.currency;
    region[collectionMap[record.record_type]].push({
      id: record.id, category: record.category || undefined, institution: record.institution || undefined,
      ownership: record.record_type === "asset" ? record.ownership || "owned" : undefined,
      name: record.name, amount: Number(record.amount), note: record.note || undefined,
    });
  });
  settings.forEach((setting) => {
    const region = ensureMonth(setting.month_key)[setting.country];
    if (!region) return;
    region.managedAmount = Number(setting.managed_amount || 0);
    region.note = setting.note || "";
  });
  const savingsGoals = { ...defaultSavingsGoals };
  goals.forEach((goal) => { if (goal.country in savingsGoals) savingsGoals[goal.country] = Number(goal.target_amount || 0); });
  return {
    months,
    savingsGoals,
    creditCard: {
      setting: cardSetting ? {
        cardName: cardSetting.card_name,
        country: cardSetting.country,
        statementDay: Number(cardSetting.statement_day),
        recordDay: Number(cardSetting.record_day),
        paymentDay: Number(cardSetting.payment_day),
        paymentAssetId: cardSetting.payment_asset_id || "",
      } : null,
      bills: cardBills.map((bill) => ({
        id: bill.id,
        country: bill.country,
        statementMonth: bill.statement_month,
        amount: Number(bill.amount),
        status: bill.status,
        liabilityRecordId: bill.liability_record_id,
        paymentAssetId: bill.payment_asset_id || "",
        paidAt: bill.paid_at || null,
      })),
    },
  };
}

function isMissingCreditCardSchema(error) {
  return ["PGRST205", "42P01"].includes(error?.code);
}

function isInvalidCreditCardMonthRule(error) {
  return error?.code === "23514" && (
    error?.constraint === "credit_card_bills_statement_month_check" ||
    String(error?.message || "").includes("credit_card_bills_statement_month_check")
  );
}

async function fetchCloudData(userId) {
  const [recordsResult, settingsResult, goalsResult, cardSettingResult, cardBillsResult, unbilledResult] = await Promise.all([
    supabaseClient.from("finance_records").select("*").eq("user_id", userId),
    supabaseClient.from("monthly_settings").select("*").eq("user_id", userId),
    supabaseClient.from("savings_goals").select("*").eq("user_id", userId),
    supabaseClient.from("credit_card_settings").select("*").eq("user_id", userId).maybeSingle(),
    supabaseClient.from("credit_card_bills").select("*").eq("user_id", userId),
    supabaseClient.from("credit_card_unbilled").select("card_id,amount,updated_at").eq("user_id", userId),
  ]);
  const error = recordsResult.error || settingsResult.error || goalsResult.error;
  if (error) throw error;
  const records = recordsResult.data || [];
  const settings = settingsResult.data || [];
  const goals = goalsResult.data || [];
  const cardError = cardSettingResult.error || cardBillsResult.error;
  if (cardError && !isMissingCreditCardSchema(cardError)) throw cardError;
  creditCardSchemaReady = !cardError;
  const cardSetting = cardError ? null : cardSettingResult.data;
  const cardBills = cardError ? [] : cardBillsResult.data || [];
  if (unbilledResult.error && !isMissingCreditCardSchema(unbilledResult.error)) throw unbilledResult.error;
  unbilledSchemaReady = !unbilledResult.error;
  const unbilledRows = unbilledResult.data || [];
  const data = createCloudData(records, settings, goals, cardSetting, cardBills);
  data.creditCard.unbilled = Object.fromEntries(unbilledRows.map((row) => [
    row.card_id, { amount: Number(row.amount), updatedAt: new Date(row.updated_at).toISOString() },
  ]));
  return {
    data,
    isEmpty: !records.length && !settings.length && !goals.length && !cardSetting && !cardBills.length && !unbilledRows.length,
  };
}

function applyCloudData(data) {
  const months = structuredClone(data.months);
  financeData.creditCard = structuredClone(data.creditCard || defaultCreditCardData());
  const availableMonths = Object.keys(months).sort();
  if (!availableMonths.length) {
    const emptyData = createInitialFinanceData();
    financeData.months = emptyData.months;
    financeData.savingsGoals = emptyData.savingsGoals;
    selectedMonth = emptyData.selectedMonth;
    financeData.selectedMonth = selectedMonth;
    regions = financeData.months[selectedMonth];
    pickerYear = Number(selectedMonth.slice(0, 4));
  } else {
    financeData.months = months;
    financeData.savingsGoals = { ...defaultSavingsGoals, ...data.savingsGoals };
    if (!financeData.months[selectedMonth]) selectedMonth = availableMonths.at(-1);
    financeData.selectedMonth = selectedMonth;
    regions = financeData.months[selectedMonth];
    pickerYear = Number(selectedMonth.slice(0, 4));
  }
  saveRegions(false);
  renderAll();
}

async function loadCloudData() {
  if (!currentUser) return null;
  try {
    const cloud = await fetchCloudData(currentUser.id);
    cloudSyncBaseline = cloneCloudData(cloud.data);
    applyCloudData(cloud.data);
    if (cloud.isEmpty) {
      localStorage.removeItem(`personal-finance-cloud-imported-${currentUser.id}`);
      return false;
    }
    localStorage.setItem(`personal-finance-cloud-imported-${currentUser.id}`, "true");
    return true;
  } catch {
    showToast("无法读取线上资料，已保留目前画面。");
    return null;
  }
}

const syncCollections = ["assets", "income", "expenses", "personalExpenses", "liabilities"];

function normaliseRecord(collection, item) {
  const base = { id: item.id, name: String(item.name || ""), amount: Number(item.amount || 0) };
  return collection === "assets"
    ? { ...base, category: item.category || "", institution: item.institution || "", ownership: item.ownership || "owned", note: item.note || "" }
    : base;
}

function cloudEntities(data) {
  const entities = new Map();
  Object.entries(data.months).forEach(([monthKey, monthRegions]) => {
    ["taiwan", "malaysia"].forEach((country) => {
      const region = monthRegions[country];
      if (!region) return;
      syncCollections.forEach((collection) => {
        (region[collection] || []).forEach((item) => {
          const value = normaliseRecord(collection, item);
          entities.set(`record:${item.id}`, { key: `record:${item.id}`, type: "record", monthKey, country, collection, value });
        });
      });
      const settingKey = `setting:${monthKey}:${country}`;
      entities.set(settingKey, {
        key: settingKey, type: "setting", monthKey, country,
        value: { managedAmount: Number(region.managedAmount || 0), note: String(region.note || "") },
      });
    });
  });
  ["taiwan", "malaysia"].forEach((country) => {
    entities.set(`goal:${country}`, {
      key: `goal:${country}`, type: "goal", country,
      value: { targetAmount: Number(data.savingsGoals[country] || 0) },
    });
  });
  const creditCard = data.creditCard || defaultCreditCardData();
  for (const [cardId, balance] of Object.entries(creditCard.unbilled || {})) {
    const key = "credit-card-unbilled:" + cardId;
    entities.set(key, {
      key, type: "creditCardUnbilled", cardId,
      value: { amount: balance.amount, updatedAt: balance.updatedAt },
    });
  }
  if (creditCard.setting) {
    entities.set("credit-card-setting", {
      key: "credit-card-setting", type: "creditCardSetting",
      value: {
        cardName: String(creditCard.setting.cardName || "信用卡"),
        country: "taiwan",
        statementDay: Number(creditCard.setting.statementDay || 3),
        recordDay: Number(creditCard.setting.recordDay || 14),
        paymentDay: Number(creditCard.setting.paymentDay || 18),
        paymentAssetId: creditCard.setting.paymentAssetId || "",
      },
    });
  }
  (creditCard.bills || []).forEach((bill) => {
    entities.set(`credit-card-bill:${bill.id}`, {
      key: `credit-card-bill:${bill.id}`, type: "creditCardBill",
      value: {
        id: bill.id, country: "taiwan", statementMonth: bill.statementMonth,
        amount: Number(bill.amount || 0), status: bill.status,
        liabilityRecordId: bill.liabilityRecordId, paymentAssetId: bill.paymentAssetId || "", paidAt: bill.paidAt || null,
      },
    });
  });
  return entities;
}

function sameSyncValue(first, second) {
  return JSON.stringify(first ?? null) === JSON.stringify(second ?? null);
}

function ensureSyncRegion(data, monthKey, country) {
  if (!data.months[monthKey]) data.months[monthKey] = createEmptyRegions();
  return data.months[monthKey][country];
}

function applySyncEntity(data, template, value) {
  if (template.type === "record") {
    const region = ensureSyncRegion(data, template.monthKey, template.country);
    const index = region[template.collection].findIndex((item) => item.id === template.value?.id);
    if (value === null) {
      if (index >= 0) region[template.collection].splice(index, 1);
      return;
    }
    const next = structuredClone(value);
    if (index >= 0) region[template.collection][index] = next;
    else region[template.collection].push(next);
    return;
  }
  if (template.type === "setting") {
    const region = ensureSyncRegion(data, template.monthKey, template.country);
    const next = value || { managedAmount: 0, note: "" };
    region.managedAmount = Number(next.managedAmount || 0);
    region.note = String(next.note || "");
    return;
  }
  if (template.type === "creditCardUnbilled") {
    data.creditCard ??= defaultCreditCardData();
    data.creditCard.unbilled ??= {};
    if (value === null) delete data.creditCard.unbilled[template.cardId];
    else data.creditCard.unbilled[template.cardId] = structuredClone(value);
    return;
  }
  if (template.type === "creditCardSetting") {
    data.creditCard = data.creditCard || defaultCreditCardData();
    data.creditCard.setting = value ? structuredClone(value) : null;
    return;
  }
  if (template.type === "creditCardBill") {
    data.creditCard = data.creditCard || defaultCreditCardData();
    const index = data.creditCard.bills.findIndex((bill) => bill.id === template.value?.id);
    if (value === null) {
      if (index >= 0) data.creditCard.bills.splice(index, 1);
    } else if (index >= 0) data.creditCard.bills[index] = structuredClone(value);
    else data.creditCard.bills.push(structuredClone(value));
    return;
  }
  data.savingsGoals[template.country] = Number(value?.targetAmount || 0);
}

function syncEntityLabel(entity) {
  const country = entity.country === "taiwan" ? "台湾" : "马来西亚";
  if (entity.type === "record") {
    const labels = { assets: "资产", income: "收入", expenses: "开销", personalExpenses: "个人开销", liabilities: "负债" };
    return `${country} ${entity.monthKey} ${labels[entity.collection]}：${entity.value?.name || "已删除项目"}`;
  }
  if (entity.type === "creditCardUnbilled") return "台湾信用卡未结账金额" +
    (entity.cardId === primaryCreditCardId ? "" : "（" + entity.cardId + "）");
  if (entity.type === "creditCardSetting") return "台湾信用卡设定";
  if (entity.type === "creditCardBill") return `台湾信用卡账单：${entity.value?.statementMonth || ""}`;
  return entity.type === "goal" ? `${country} 储蓄目标` : `${country} ${entity.monthKey} 月度备注／代管金额`;
}

function mergeCloudData(localData, remoteData) {
  const baseline = cloudSyncBaseline || { months: {}, savingsGoals: { ...defaultSavingsGoals } };
  const baseEntities = cloudEntities(baseline);
  const localEntities = cloudEntities(localData);
  const remoteEntities = cloudEntities(remoteData);
  const keys = new Set([...baseEntities.keys(), ...localEntities.keys(), ...remoteEntities.keys()]);
  const merged = cloneCloudData(remoteData);
  const conflicts = [];

  keys.forEach((key) => {
    const base = baseEntities.get(key);
    const local = localEntities.get(key);
    const remote = remoteEntities.get(key);
    const template = local || remote || base;
    const localChanged = !sameSyncValue(local?.value, base?.value);
    const remoteChanged = !sameSyncValue(remote?.value, base?.value);
    if (!localChanged) return;
    if (remoteChanged && !sameSyncValue(local?.value, remote?.value)) {
      conflicts.push({ template, localValue: local?.value ?? null, remoteValue: remote?.value ?? null });
      return;
    }
    applySyncEntity(merged, template, local?.value ?? null);
  });
  return { merged, conflicts };
}

function resolveCloudConflicts(merged, conflicts) {
  conflicts.forEach((conflict, index) => {
    const describeBalance = (value) => value ? money("NT$", value.amount) : "尚未填写";
    const balances = conflict.template.type === "creditCardUnbilled"
      ? `\n这台装置：${describeBalance(conflict.localValue)}\n线上：${describeBalance(conflict.remoteValue)}`
      : "";
    const useLocal = confirm(`发现同步冲突（${index + 1}／${conflicts.length}）：\n${syncEntityLabel(conflict.template)}${balances}\n\n确定：保留这台装置的版本\n取消：保留线上版本`);
    applySyncEntity(merged, conflict.template, useLocal ? conflict.localValue : conflict.remoteValue);
  });
}

function getMonthlySettings(userId, data) {
  return Object.entries(data.months).flatMap(([monthKey, monthRegions]) =>
    ["taiwan", "malaysia"].map((country) => ({
      user_id: userId, month_key: monthKey, country,
      managed_amount: Number(monthRegions[country].managedAmount || 0),
      note: monthRegions[country].note || null,
    }))
  );
}

function getSavingsGoals(userId, data) {
  return ["taiwan", "malaysia"].map((country) => ({
    user_id: userId, country, target_amount: Number(data.savingsGoals[country] || 0),
  }));
}

async function writeUnbilledBalances(userId, balances, remoteBalances) {
  if (!unbilledSchemaReady && Object.keys(balances).length) {
    throw new Error("请先在 Supabase 执行 supabase-credit-card-unbilled.sql，再同步未结账金额。");
  }
  const cardIds = new Set([...Object.keys(balances), ...Object.keys(remoteBalances)]);
  const concurrentChange = "线上未结账金额刚被其他装置更新，请再同步一次以选择要保留的版本。";
  for (const cardId of cardIds) {
    const remote = remoteBalances[cardId];
    const next = balances[cardId];
    if (sameSyncValue(next, remote)) continue;
    const table = supabaseClient.from("credit_card_unbilled");
    if (!remote) {
      const { error } = await table.insert({ user_id: userId, card_id: cardId, amount: next.amount, updated_at: next.updatedAt });
      if (error) throw error.code === "23505" ? new Error(concurrentChange) : error;
      continue;
    }
    const write = next ? table.update({ amount: next.amount, updated_at: next.updatedAt }) : table.delete();
    const { data, error } = await write.eq("user_id", userId).eq("card_id", cardId)
      .eq("amount", remote.amount).eq("updated_at", remote.updatedAt).select("card_id");
    if (error) throw error;
    if (!data.length) throw new Error(concurrentChange);
  }
}

async function writeCloudData(userId, data, remoteData) {
  await writeUnbilledBalances(userId, data.creditCard?.unbilled || {}, remoteData.creditCard?.unbilled || {});
  normaliseCreditCardData(data);
  makeDatabaseIds(data);
  // Write the card bill first. If the database migration is missing or invalid,
  // do not save the matching liability on its own and create an orphan.
  if (creditCardSchemaReady) {
    const card = data.creditCard || defaultCreditCardData();
    if (card.setting) {
      const { error } = await supabaseClient.from("credit_card_settings").upsert({
        user_id: userId,
        card_name: card.setting.cardName,
        country: "taiwan",
        statement_day: Number(card.setting.statementDay || 3),
        record_day: Number(card.setting.recordDay || 14),
        payment_day: Number(card.setting.paymentDay || 18),
        payment_asset_id: isUuid(card.setting.paymentAssetId) ? card.setting.paymentAssetId : null,
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id" });
      if (error) throw error;
    }
    if (card.bills.length) {
      const { error } = await supabaseClient.from("credit_card_bills").upsert(card.bills.map((bill) => ({
        id: bill.id, user_id: userId, country: "taiwan", statement_month: bill.statementMonth,
        amount: Number(bill.amount), status: bill.status, liability_record_id: bill.liabilityRecordId,
        payment_asset_id: isUuid(bill.paymentAssetId) ? bill.paymentAssetId : null, paid_at: bill.paidAt || null,
      })), { onConflict: "user_id,statement_month" });
      if (error) throw error;
    }
  }

  const records = getCloudRecords(userId, data);
  const recordsResult = records.length
    ? await supabaseClient.from("finance_records").upsert(records, { onConflict: "id" })
    : { error: null };
  if (recordsResult.error) throw recordsResult.error;

  const finalIds = new Set(records.map((record) => record.id));
  const remoteIds = getCloudRecords(userId, remoteData).map((record) => record.id);
  const removedIds = remoteIds.filter((id) => !finalIds.has(id));
  if (removedIds.length) {
    const { error } = await supabaseClient.from("finance_records").delete().eq("user_id", userId).in("id", removedIds);
    if (error) throw error;
  }

  for (const setting of getMonthlySettings(userId, data)) {
    const { data: existing, error: findError } = await supabaseClient
      .from("monthly_settings").select("id").eq("user_id", userId)
      .eq("month_key", setting.month_key).eq("country", setting.country).limit(1);
    if (findError) throw findError;
    const { error } = existing.length
      ? await supabaseClient.from("monthly_settings").update(setting).eq("id", existing[0].id).eq("user_id", userId)
      : await supabaseClient.from("monthly_settings").insert(setting);
    if (error) throw error;
  }

  for (const goal of getSavingsGoals(userId, data)) {
    const { data: existing, error: findError } = await supabaseClient
      .from("savings_goals").select("id").eq("user_id", userId).eq("country", goal.country).limit(1);
    if (findError) throw findError;
    const { error } = existing.length
      ? await supabaseClient.from("savings_goals").update(goal).eq("id", existing[0].id).eq("user_id", userId)
      : await supabaseClient.from("savings_goals").insert(goal);
    if (error) throw error;
  }
  return records.length;
}

function renderCloudSync() {
  const tools = document.getElementById("cloud-sync-tools");
  const status = document.getElementById("cloud-sync-status");
  const button = document.getElementById("import-local-data");
  tools.hidden = !currentUser;
  if (!currentUser) return;
  if (localStorage.getItem(`personal-finance-cloud-imported-${currentUser.id}`)) {
    status.textContent = "已连接线上资料库。修改资料后，按这里同步最新内容。";
    button.textContent = "同步最新资料";
    button.hidden = false;
  } else {
    status.textContent = "导入会保留本机资料，并建立第一份线上副本。";
    button.textContent = "导入本机资料";
    button.hidden = false;
  }
}

function setAccountButton() {
  const button = document.getElementById("account-button");
  document.body.classList.toggle("is-authenticated", Boolean(currentUser));
  button.textContent = currentUser ? `已登入：${currentUser.email}` : "登入／注册";
}

function setAuthMessage(message, isError = false) {
  const messageBox = document.getElementById("auth-message");
  messageBox.textContent = message;
  messageBox.style.color = isError ? "#dc2626" : "#527d30";
}

async function finishSignOut() {
  pendingSignOut = false;
  if (!currentUser) return;
  clearTimeout(cloudSyncTimer);
  automaticSync = false;
  const { error } = await supabaseClient.auth.signOut();
  if (error) {
    showToast("登出失败，请稍后再试。");
    return;
  }
  currentUser = null;
  cloudSyncBaseline = null;
  setAccountButton();
  renderCloudSync();
  showToast("已安全登出。");
}

async function refreshAccount() {
  if (!supabaseClient) return;
  const previousUserId = currentUser?.id;
  const { data } = await supabaseClient.auth.getUser();
  currentUser = data.user || null;
  if (!currentUser || currentUser.id !== previousUserId) cloudSyncBaseline = null;
  if (currentUser) await loadCloudData();
  setAccountButton();
  renderCloudSync();
}

function setupAuth() {
  const modal = document.getElementById("auth-modal");
  const emailInput = document.getElementById("auth-email");
  const passwordInput = document.getElementById("auth-password");

  document.getElementById("account-button").addEventListener("click", async () => {
    if (currentUser) {
      clearTimeout(cloudSyncTimer);
      automaticSync = false;
      if (cloudSyncInProgress) {
        pendingSignOut = true;
        showToast("正在完成同步，完成后会自动登出。");
        return;
      }
      await finishSignOut();
      return;
    }
    setAuthMessage("");
    modal.hidden = false;
  });

  document.getElementById("login-required-button").addEventListener("click", () => {
    document.getElementById("account-button").click();
  });

  document.getElementById("auth-close").addEventListener("click", () => {
    modal.hidden = true;
  });

  passwordInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    document.getElementById("auth-login").click();
  });

  document.getElementById("auth-login").addEventListener("click", async () => {
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    if (!email || !password) {
      setAuthMessage("请先填写 Email 和密码。", true);
      return;
    }
    setAuthMessage("正在登入…");
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) {
      setAuthMessage(error.message, true);
      return;
    }
    currentUser = data.user;
    modal.hidden = true;
    showToast("登入成功。正在载入线上资料…");
    const cloudDataLoaded = await loadCloudData();
    setAccountButton();
    renderCloudSync();
    if (cloudDataLoaded === true) showToast("线上资料已载入。");
    else if (cloudDataLoaded === false) showToast("登入成功。这个帐号尚无线上资料。");
    else showToast("登入成功，但线上资料暂时无法载入。");
  });

  document.getElementById("auth-signup").addEventListener("click", async () => {
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    if (!email || password.length < 6) {
      setAuthMessage("请填写 Email，并使用至少 6 个字的密码。", true);
      return;
    }
    setAuthMessage("正在建立账号…");
    const { error } = await supabaseClient.auth.signUp({ email, password });
    if (error) {
      setAuthMessage(error.message, true);
      return;
    }
    setAuthMessage("账号已建立。请到 Email 收件箱确认后，再回来登入。");
  });

}

function setupCloudImport() {
  document.getElementById("import-local-data").addEventListener("click", async () => {
    if (!currentUser) return alert("请先登入。");
    if (cloudSyncInProgress) return;
    const userId = currentUser.id;
    const isFirstCloudImport = !localStorage.getItem(`personal-finance-cloud-imported-${userId}`);
    const isAutomatic = automaticSync;
    automaticSync = false;
    const recordCount = getCloudRecords(userId).length;
    if (isFirstCloudImport && !isAutomatic && !confirm(`即将把这台电脑目前的资料复制到：\n${currentUser.email}\n\n资产／收支／负债：${recordCount} 笔\n\n确定导入吗？`)) return;

    cloudSyncInProgress = true;
    const syncStartChangeVersion = localChangeVersion;
    let scheduleFollowUpSync = false;
    const button = document.getElementById("import-local-data");
    const status = document.getElementById("cloud-sync-status");
    button.disabled = true;
    status.textContent = isAutomatic ? "正在自动同步…" : "正在安全同步资料…";
    try {
      const remote = await fetchCloudData(userId);
      const local = cloneCloudData(financeData);
      let merged = cloneCloudData(local);
      let conflicts = [];
      if (!isFirstCloudImport) ({ merged, conflicts } = mergeCloudData(local, remote.data));
      else {
        // First import may run on a device that has not seen a balance another
        // device already saved. Preserve that balance unless explicitly chosen.
        const remoteBalances = remote.data.creditCard.unbilled;
        const localBalances = local.creditCard.unbilled;
        merged.creditCard.unbilled = { ...remoteBalances, ...localBalances };
        for (const [cardId, localValue] of Object.entries(localBalances)) {
          const remoteValue = remoteBalances[cardId];
          if (remoteValue && !sameSyncValue(localValue, remoteValue)) {
            conflicts.push({ template: { type: "creditCardUnbilled", cardId }, localValue, remoteValue });
          }
        }
      }
      if (conflicts.length) resolveCloudConflicts(merged, conflicts);
      const savedCount = await writeCloudData(userId, merged, remote.data);
      const latest = await fetchCloudData(userId);
      cloudSyncBaseline = cloneCloudData(latest.data);
      if (localChangeVersion === syncStartChangeVersion) {
        applyCloudData(latest.data);
      } else {
        if (sameSyncValue(financeData.creditCard.unbilled || {}, local.creditCard.unbilled)) {
          financeData.creditCard.unbilled = latest.data.creditCard.unbilled;
        }
        scheduleFollowUpSync = true;
        saveRegions(false);
      }
      localStorage.setItem(`personal-finance-cloud-imported-${userId}`, "true");
      renderCloudSync();
      if (isAutomatic) {
        const syncedAt = new Date().toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
        status.textContent = scheduleFollowUpSync
          ? `同步期间有新修改，正在继续同步 · ${syncedAt}`
          : conflicts.length ? `已同步，并处理 ${conflicts.length} 个冲突 · ${syncedAt}` : `已自动同步到线上 · ${syncedAt}`;
      } else {
        alert(scheduleFollowUpSync
          ? "本次同步完成；同步期间的新修改会继续安全同步。"
          : conflicts.length ? `同步完成：已处理 ${conflicts.length} 个冲突。` : `同步完成：${savedCount} 笔资料已安全保存到线上。`);
      }
    } catch (error) {
      status.textContent = "同步未完成，本机资料仍保留。";
      if (pendingSignOut) showToast("同步未完成，已保留本机资料。正在登出。");
      else if (isInvalidCreditCardMonthRule(error)) {
        creditCardSchemaReady = false;
        renderAll();
        alert("信用卡资料表仍在使用旧的月份检查规则。请在 Supabase SQL Editor 重新执行 supabase-credit-card-setup.sql，再重新整理网页。");
      } else alert(`同步失败：${error.message || "请检查网络后再试。"}`);
    } finally {
      cloudSyncInProgress = false;
      button.disabled = false;
      if (scheduleFollowUpSync) queueCloudSync();
      if (pendingSignOut) await finishSignOut();
    }
  });
}

function createRecordId(prefix) {
  const uniquePart = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${uniquePart}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

const incomeNameCategories = [
  "工資", "獎金", "反饋", "交易", "股息", "租金", "投資", "其他", "旅游預算",
];

const expenseNameCategories = [
  "早餐", "午餐", "晚餐", "宵夜", "饮品", "点心", "食材", "酒类",
  "交通", "购物", "娱乐", "日用品", "房租", "医疗", "社交", "礼物",
  "数码", "其他", "倉鼠", "捐款", "學習", "電子發票", "健身",
];

function transactionNameOptions(type, selectedName = "") {
  const categories = type === "income" ? incomeNameCategories : expenseNameCategories;
  const names = selectedName && !categories.includes(selectedName)
    ? [selectedName, ...categories]
    : categories;
  return `<option value="">请选择项目名称</option>${names.map((name) => `<option value="${escapeHtml(name)}"${name === selectedName ? " selected" : ""}>${escapeHtml(name)}</option>`).join("")}`;
}

function createEmptyRegions() {
  return {
    malaysia: {
      currency: "RM",
      income: [],
      expenses: [],
      personalExpenses: [],
      note: "",
      assets: [],
      liabilities: [],
      managedAmount: 0,
    },
    taiwan: {
      currency: "NT$",
      income: [],
      expenses: [],
      personalExpenses: [],
      note: "",
      assets: [],
      liabilities: [],
      managedAmount: 0,
    },
  };
}

function createInitialFinanceData() {
  const today = new Date();
  const currentMonth = monthKey(today.getFullYear(), today.getMonth() + 1);
  return {
    selectedMonth: currentMonth,
    months: { [currentMonth]: createEmptyRegions() },
    savingsGoals: { ...defaultSavingsGoals },
    creditCard: defaultCreditCardData(),
  };
}

function loadFinanceData() {
  try {
    const savedData = localStorage.getItem(storageKey);
    if (!savedData) {
      return createInitialFinanceData();
    }

    const parsedData = JSON.parse(savedData);
    if (parsedData.months) {
      return parsedData;
    }

    return { selectedMonth: "2026-08", months: { "2026-08": parsedData }, savingsGoals: { ...defaultSavingsGoals } };
  } catch {
    return createInitialFinanceData();
  }
}

function saveRegions(queueSync = true) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(financeData));
    if (queueSync) {
      localChangeVersion += 1;
      queueCloudSync();
    }
  } catch {
    // 浏览器不允许本机储存时，网页仍可继续使用当前画面。
  }
}

function downloadBackup() {
  const backup = {
    version: 2,
    exportedAt: new Date().toISOString(),
    selectedMonth: financeData.selectedMonth,
    months: financeData.months,
    savingsGoals: financeData.savingsGoals,
    creditCard: financeData.creditCard,
  };
  const backupFile = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const downloadUrl = URL.createObjectURL(backupFile);
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = `personal-finance-backup-${selectedMonth}.json`;
  link.click();
  URL.revokeObjectURL(downloadUrl);
}

function setExcelColumnWidths(sheet, widths) {
  sheet["!cols"] = widths.map((width) => ({ wch: width }));
}

function applyExcelNumberFormat(sheet, columnIndexes, firstDataRow, lastDataRow) {
  columnIndexes.forEach((columnIndex) => {
    for (let rowIndex = firstDataRow; rowIndex <= lastDataRow; rowIndex += 1) {
      const address = XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex });
      if (sheet[address] && sheet[address].t === "n") sheet[address].z = "#,##0.00";
    }
  });
}

function styleExcelExampleRow(sheet, rowIndex, columnCount) {
  for (let columnIndex = 0; columnIndex < columnCount; columnIndex += 1) {
    const address = XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex });
    if (!sheet[address]) continue;
    sheet[address].s = {
      font: {
        color: { rgb: "8A94A3" },
        italic: true,
      },
    };
  }
}

function exportExcel() {
  if (!window.XLSX) {
    alert("Excel 功能载入失败，请确认网络连接后重新整理网页。");
    return;
  }

  const overviewRows = [[
    "月份", "地区", "币种", "总收入", "一般开销", "个人开销", "总支出",
    "总资产", "总负债", "净资产", "代管资产", "储蓄目标", "备注",
  ]];
  const assetRows = [["月份", "地区", "币种", "类别", "归属", "机构／平台", "账户／资产名称", "金额", "备注", "资料编号"]];
  const transactionRows = [["月份", "地区", "币种", "类型", "项目名称", "金额", "资料编号"]];
  const liabilityRows = [["月份", "地区", "币种", "债务名称", "金额", "资料编号"]];
  const regionLabels = { taiwan: "台湾", malaysia: "马来西亚" };
  const ownershipLabels = { owned: "自有资产", managed: "代管资产", foreign: "外币账户" };
  const transactionCollections = [
    ["income", "收入"],
    ["expenses", "一般开销"],
    ["personalExpenses", "个人开销"],
  ];

  Object.keys(financeData.months).sort().forEach((month) => {
    ["taiwan", "malaysia"].forEach((regionId) => {
      const region = financeData.months[month][regionId];
      const incomeTotal = total(region.income);
      const expenseTotal = total(region.expenses);
      const personalExpenseTotal = total(region.personalExpenses);
      const assetTotal = totalOwnedAssets(region);
      const liabilityTotal = total(region.liabilities);
      const managedAssetTotal = total(managedAssets(region));

      overviewRows.push([
        month,
        regionLabels[regionId],
        region.currency,
        incomeTotal,
        expenseTotal,
        personalExpenseTotal,
        expenseTotal + personalExpenseTotal,
        assetTotal,
        liabilityTotal,
        assetTotal - liabilityTotal,
        managedAssetTotal,
        Number(financeData.savingsGoals?.[regionId] || 0),
        region.note || "",
      ]);

      region.assets.forEach((asset) => {
        assetRows.push([
          month,
          regionLabels[regionId],
          region.currency,
          asset.category || "其他资产",
          ownershipLabels[asset.ownership || "owned"] || "自有资产",
          asset.institution || "",
          asset.name,
          asset.amount,
          asset.note || "",
          asset.id || "",
        ]);
      });

      transactionCollections.forEach(([collection, typeLabel]) => {
        region[collection].forEach((item) => {
          transactionRows.push([month, regionLabels[regionId], region.currency, typeLabel, item.name, item.amount, item.id || ""]);
        });
      });

      region.liabilities.forEach((liability) => {
        liabilityRows.push([month, regionLabels[regionId], region.currency, liability.name, liability.amount, liability.id || ""]);
      });
    });
  });

  const workbook = XLSX.utils.book_new();
  const overviewSheet = XLSX.utils.aoa_to_sheet(overviewRows);
  const assetSheet = XLSX.utils.aoa_to_sheet(assetRows);
  const transactionSheet = XLSX.utils.aoa_to_sheet(transactionRows);
  const liabilitySheet = XLSX.utils.aoa_to_sheet(liabilityRows);

  setExcelColumnWidths(overviewSheet, [12, 12, 8, 14, 14, 14, 14, 14, 14, 14, 14, 14, 30]);
  setExcelColumnWidths(assetSheet, [12, 12, 8, 16, 14, 22, 24, 14, 28, 38]);
  setExcelColumnWidths(transactionSheet, [12, 12, 8, 14, 20, 14, 38]);
  setExcelColumnWidths(liabilitySheet, [12, 12, 8, 24, 14, 38]);
  applyExcelNumberFormat(overviewSheet, [3, 4, 5, 6, 7, 8, 9, 10, 11], 1, overviewRows.length - 1);
  applyExcelNumberFormat(assetSheet, [7], 1, assetRows.length - 1);
  applyExcelNumberFormat(transactionSheet, [5], 1, transactionRows.length - 1);
  applyExcelNumberFormat(liabilitySheet, [4], 1, liabilityRows.length - 1);

  XLSX.utils.book_append_sheet(workbook, overviewSheet, "月度总览");
  XLSX.utils.book_append_sheet(workbook, assetSheet, "资产明细");
  XLSX.utils.book_append_sheet(workbook, transactionSheet, "收支明细");
  XLSX.utils.book_append_sheet(workbook, liabilitySheet, "负债明细");
  XLSX.writeFile(workbook, `personal-finance-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function downloadExcelTemplate() {
  if (!window.XLSX) {
    alert("Excel 功能载入失败，请确认网络连接后重新整理网页。");
    return;
  }

  const workbook = XLSX.utils.book_new();
  const instructionSheet = XLSX.utils.aoa_to_sheet([
    ["个人资产管理 Excel 模板"],
    [],
    ["使用方式", "依照各工作表的栏位填写资料。"],
    ["灰色范例", "每个工作表的第二行是灰色范例，可直接删除后填写。"],
    ["月份格式", "YYYY-MM，例如 2026-08"],
    ["金额格式", "只输入数字，不要加入币种符号。"],
    ["币种", "台湾使用 NT$，马来西亚使用 RM。"],
    ["提醒", "目前网页尚未支援从 Excel 导入；此模板用于 Excel 整理与记录。"],
  ]);
  const overviewSheet = XLSX.utils.aoa_to_sheet([
    [
      "月份", "地区", "币种", "总收入", "一般开销", "个人开销", "总支出",
      "总资产", "总负债", "净资产", "代管资产", "储蓄目标", "备注",
    ],
    ["2026-08", "台湾", "NT$", 65000, 12000, 3000, 15000, 205000, 0, 205000, 0, 90000, "范例：本月增加定期存款"],
  ]);
  const assetSheet = XLSX.utils.aoa_to_sheet([
    ["月份", "地区", "币种", "类别", "归属", "机构／平台", "账户／资产名称", "金额", "备注", "资料编号"],
    ["2026-08", "台湾", "NT$", "银行账户", "自有资产", "华南银行", "Saving Account", 120000, "范例资料", "范例编号"],
  ]);
  const transactionSheet = XLSX.utils.aoa_to_sheet([
    ["月份", "地区", "币种", "类型", "项目名称", "金额", "资料编号"],
    ["2026-08", "台湾", "NT$", "一般开销", "晚餐", 250, "范例编号"],
  ]);
  const liabilitySheet = XLSX.utils.aoa_to_sheet([
    ["月份", "地区", "币种", "债务名称", "金额", "资料编号"],
    ["2026-08", "台湾", "NT$", "信用卡账单", 3000, "范例编号"],
  ]);

  setExcelColumnWidths(instructionSheet, [18, 62]);
  setExcelColumnWidths(overviewSheet, [12, 12, 8, 14, 14, 14, 14, 14, 14, 14, 14, 14, 30]);
  setExcelColumnWidths(assetSheet, [12, 12, 8, 16, 14, 22, 24, 14, 28, 38]);
  setExcelColumnWidths(transactionSheet, [12, 12, 8, 14, 20, 14, 38]);
  setExcelColumnWidths(liabilitySheet, [12, 12, 8, 24, 14, 38]);
  styleExcelExampleRow(overviewSheet, 1, 13);
  styleExcelExampleRow(assetSheet, 1, 10);
  styleExcelExampleRow(transactionSheet, 1, 7);
  styleExcelExampleRow(liabilitySheet, 1, 6);
  applyExcelNumberFormat(overviewSheet, [3, 4, 5, 6, 7, 8, 9, 10, 11], 1, 1);
  applyExcelNumberFormat(assetSheet, [7], 1, 1);
  applyExcelNumberFormat(transactionSheet, [5], 1, 1);
  applyExcelNumberFormat(liabilitySheet, [4], 1, 1);

  XLSX.utils.book_append_sheet(workbook, instructionSheet, "使用说明");
  XLSX.utils.book_append_sheet(workbook, overviewSheet, "月度总览");
  XLSX.utils.book_append_sheet(workbook, assetSheet, "资产明细");
  XLSX.utils.book_append_sheet(workbook, transactionSheet, "收支明细");
  XLSX.utils.book_append_sheet(workbook, liabilitySheet, "负债明细");
  XLSX.writeFile(workbook, "personal-finance-template.xlsx");
}

function excelRows(workbook, sheetName) {
  const sheet = workbook.Sheets[sheetName];
  return sheet ? XLSX.utils.sheet_to_json(sheet, { defval: "", raw: true }) : [];
}

function isExcelExampleRow(row) {
  return Object.values(row).some((value) => String(value).trim() === "范例编号")
    || String(row["备注"] || "").trim().startsWith("范例：");
}

function excelMonth(value, sheetName, rowNumber) {
  const normalized = String(value ?? "").trim().replace("/", "-");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(normalized)) {
    throw new Error(`${sheetName} 第 ${rowNumber} 行的月份格式错误，请使用 YYYY-MM。`);
  }
  return normalized;
}

function excelRegion(value, sheetName, rowNumber) {
  const normalized = String(value ?? "").trim().toLowerCase();
  const aliases = {
    "台湾": "taiwan",
    "台灣": "taiwan",
    "taiwan": "taiwan",
    "taiwan（twd）": "taiwan",
    "taiwan (twd)": "taiwan",
    "马来西亚": "malaysia",
    "馬來西亞": "malaysia",
    "malaysia": "malaysia",
    "malaysia（myr）": "malaysia",
    "malaysia (myr)": "malaysia",
  };
  const regionId = aliases[normalized];
  if (!regionId) throw new Error(`${sheetName} 第 ${rowNumber} 行的地区必须是台湾或马来西亚。`);
  return regionId;
}

function excelAmount(value, sheetName, rowNumber, fieldName, allowZero = true) {
  if (value === "" || value === null || value === undefined) {
    throw new Error(`${sheetName} 第 ${rowNumber} 行缺少${fieldName}。`);
  }
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || (!allowZero && amount === 0)) {
    throw new Error(`${sheetName} 第 ${rowNumber} 行的${fieldName}必须是${allowZero ? "大于或等于 0" : "大于 0"}的数字。`);
  }
  return amount;
}

function validateExcelCurrency(value, regionId, sheetName, rowNumber) {
  const currency = String(value ?? "").trim();
  const expected = regionId === "taiwan" ? "NT$" : "RM";
  if (currency !== expected) {
    throw new Error(`${sheetName} 第 ${rowNumber} 行的币种应为 ${expected}。`);
  }
}

function parseExcelImport(workbook) {
  const requiredSheets = ["月度总览", "资产明细", "收支明细", "负债明细"];
  if (!requiredSheets.some((sheetName) => workbook.Sheets[sheetName])) {
    throw new Error("找不到系统使用的工作表，请先下载模板再填写。");
  }

  const importedMonths = {};
  const touchedRegions = new Set();
  const importedGoals = {};
  const regionLabels = { taiwan: "台湾", malaysia: "马来西亚" };

  const getImportedRegion = (month, regionId) => {
    if (!importedMonths[month]) importedMonths[month] = {};
    if (!importedMonths[month][regionId]) {
      importedMonths[month][regionId] = createEmptyRegions()[regionId];
    }
    touchedRegions.add(`${month}|${regionId}`);
    return importedMonths[month][regionId];
  };

  excelRows(workbook, "月度总览").forEach((row, index) => {
    if (isExcelExampleRow(row) || !String(row["月份"] || "").trim()) return;
    const rowNumber = index + 2;
    const month = excelMonth(row["月份"], "月度总览", rowNumber);
    const regionId = excelRegion(row["地区"], "月度总览", rowNumber);
    validateExcelCurrency(row["币种"], regionId, "月度总览", rowNumber);
    const region = getImportedRegion(month, regionId);
    region.note = String(row["备注"] || "").trim();
    if (row["储蓄目标"] !== "") {
      importedGoals[regionId] = excelAmount(row["储蓄目标"], "月度总览", rowNumber, "储蓄目标", true);
    }
  });

  excelRows(workbook, "资产明细").forEach((row, index) => {
    if (isExcelExampleRow(row) || !String(row["月份"] || "").trim()) return;
    const rowNumber = index + 2;
    const month = excelMonth(row["月份"], "资产明细", rowNumber);
    const regionId = excelRegion(row["地区"], "资产明细", rowNumber);
    validateExcelCurrency(row["币种"], regionId, "资产明细", rowNumber);
    const category = String(row["类别"] || "").trim();
    const institution = String(row["机构／平台"] || "").trim();
    const name = String(row["账户／资产名称"] || "").trim();
    if (!category || !institution || !name) throw new Error(`资产明细 第 ${rowNumber} 行缺少类别、机构或资产名称。`);
    const ownershipMap = { "": "owned", "自有资产": "owned", "代管资产": "managed", "外币账户": "foreign" };
    const ownershipLabel = String(row["归属"] || "").trim();
    const ownership = ownershipMap[ownershipLabel];
    if (!ownership) throw new Error(`资产明细 第 ${rowNumber} 行的归属格式错误。`);
    if (ownership === "foreign" && (regionId !== "taiwan" || category !== "银行账户")) {
      throw new Error(`资产明细 第 ${rowNumber} 行的外币账户只能用于台湾的银行账户。`);
    }
    getImportedRegion(month, regionId).assets.push({
      id: globalThis.crypto.randomUUID(),
      category,
      ownership,
      institution,
      name,
      amount: excelAmount(row["金额"], "资产明细", rowNumber, "金额"),
      note: String(row["备注"] || "").trim(),
    });
  });

  const transactionTypeMap = { "收入": "income", "一般开销": "expenses", "开销": "expenses", "个人开销": "personalExpenses" };
  excelRows(workbook, "收支明细").forEach((row, index) => {
    if (isExcelExampleRow(row) || !String(row["月份"] || "").trim()) return;
    const rowNumber = index + 2;
    const month = excelMonth(row["月份"], "收支明细", rowNumber);
    const regionId = excelRegion(row["地区"], "收支明细", rowNumber);
    validateExcelCurrency(row["币种"], regionId, "收支明细", rowNumber);
    const collection = transactionTypeMap[String(row["类型"] || "").trim()];
    const name = String(row["项目名称"] || "").trim();
    if (!collection || !name) throw new Error(`收支明细 第 ${rowNumber} 行的类型或项目名称错误。`);
    getImportedRegion(month, regionId)[collection].push({
      id: createRecordId(collection === "personalExpenses" ? "personal-expense" : collection),
      name,
      amount: excelAmount(row["金额"], "收支明细", rowNumber, "金额"),
    });
  });

  excelRows(workbook, "负债明细").forEach((row, index) => {
    if (isExcelExampleRow(row) || !String(row["月份"] || "").trim()) return;
    const rowNumber = index + 2;
    const month = excelMonth(row["月份"], "负债明细", rowNumber);
    const regionId = excelRegion(row["地区"], "负债明细", rowNumber);
    validateExcelCurrency(row["币种"], regionId, "负债明细", rowNumber);
    const name = String(row["债务名称"] || "").trim();
    if (!name) throw new Error(`负债明细 第 ${rowNumber} 行缺少债务名称。`);
    getImportedRegion(month, regionId).liabilities.push({
      id: createRecordId("liability"),
      name,
      amount: excelAmount(row["金额"], "负债明细", rowNumber, "金额"),
    });
  });

  if (!touchedRegions.size) throw new Error("没有找到可导入的资料。灰色范例不会被导入。");
  return { importedMonths, touchedRegions, importedGoals, regionLabels };
}

async function importExcel(file) {
  try {
    if (!window.XLSX) throw new Error("Excel 功能载入失败，请确认网络连接后重新整理网页。");
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const { importedMonths, touchedRegions, importedGoals, regionLabels } = parseExcelImport(workbook);
    const affected = [...touchedRegions]
      .sort()
      .map((key) => {
        const [month, regionId] = key.split("|");
        return `${month} ${regionLabels[regionId]}`;
      });
    if (!confirm(`导入会覆盖以下月份和地区的现有资料：\n\n${affected.join("\n")}\n\n若已登入，更新也会同步到线上。建议先下载资料备份。\n\n确定继续吗？`)) return;

    touchedRegions.forEach((key) => {
      const [month, regionId] = key.split("|");
      if (!financeData.months[month]) financeData.months[month] = createEmptyRegions();
      financeData.months[month][regionId] = importedMonths[month][regionId];
    });
    Object.assign(financeData.savingsGoals, importedGoals);
    selectedMonth = [...touchedRegions].map((key) => key.split("|")[0]).sort().at(-1);
    financeData.selectedMonth = selectedMonth;
    regions = financeData.months[selectedMonth];
    pickerYear = Number(selectedMonth.slice(0, 4));
    saveRegions();
    renderAll();
    alert(`Excel 导入完成，共更新 ${touchedRegions.size} 个月份／地区。`);
  } catch (error) {
    alert(`无法导入 Excel：${error.message || "档案格式错误。"}`);
  }
}

function isBackupData(data) {
  if (!data || typeof data !== "object" || !data.months || typeof data.months !== "object") {
    return "找不到月份资料。";
  }

  for (const [month, monthRegions] of Object.entries(data.months)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return `月份格式错误：${month}`;
    for (const [id, currency] of [["taiwan", "NT$"], ["malaysia", "RM"]]) {
      const region = monthRegions?.[id];
      if (!region || region.currency !== currency || !Array.isArray(region.assets) || !Array.isArray(region.income) || !Array.isArray(region.expenses) || !Array.isArray(region.personalExpenses) || !Array.isArray(region.liabilities)) {
        return `${month} 的${id === "taiwan" ? "台湾" : "马来西亚"}资料格式不完整。`;
      }
      const validAmount = (item) => item && typeof item.name === "string" && Number.isFinite(item.amount) && item.amount >= 0;
      const validAsset = (item) => validAmount(item)
        && typeof item.category === "string"
        && (!item.ownership || ["owned", "managed", "foreign"].includes(item.ownership))
        && (item.ownership !== "foreign" || (id === "taiwan" && item.category === "银行账户"));
      if (!region.assets.every(validAsset) || !region.income.every(validAmount) || !region.expenses.every(validAmount) || !region.personalExpenses.every(validAmount) || !region.liabilities.every(validAmount) || !Number.isFinite(Number(region.managedAmount || 0))) {
        return `${month} 的${id === "taiwan" ? "台湾" : "马来西亚"}资料包含无效金额或栏位。`;
      }
    }
  }
  if (data.savingsGoals && (!Number.isFinite(Number(data.savingsGoals.taiwan || 0)) || !Number.isFinite(Number(data.savingsGoals.malaysia || 0)))) {
    return "储蓄目标金额格式错误。";
  }
  const unbilled = data.creditCard?.unbilled;
  if (unbilled !== undefined && (!unbilled || typeof unbilled !== "object" || Array.isArray(unbilled) ||
    Object.entries(unbilled).some(([cardId, entry]) => !/^[a-z0-9-]{1,64}$/.test(cardId) ||
      !Number.isFinite(entry?.amount) || entry.amount < 0 || typeof entry.updatedAt !== "string" ||
      !Number.isFinite(Date.parse(entry.updatedAt)) || new Date(entry.updatedAt).toISOString() !== entry.updatedAt))) {
    return "信用卡未结账金额格式错误。";
  }
  return "";
}

function restoreBackup(file) {
  const reader = new FileReader();

  reader.addEventListener("load", () => {
    try {
      const backup = JSON.parse(reader.result);
      const validationError = isBackupData(backup);
      if (validationError) {
        alert(`无法还原备份：${validationError}`);
        return;
      }

      if (!confirm("还原会覆盖目前浏览器内的所有资料。确定继续吗？")) {
        return;
      }

      const availableMonths = Object.keys(backup.months);
      financeData.months = backup.months;
      financeData.savingsGoals = { ...defaultSavingsGoals, ...(backup.savingsGoals || {}) };
      const existingUnbilled = financeData.creditCard.unbilled || {};
      financeData.creditCard = structuredClone(backup.creditCard || defaultCreditCardData());
      financeData.creditCard.unbilled = backup.creditCard?.unbilled ?? existingUnbilled;
      selectedMonth = backup.selectedMonth && backup.months[backup.selectedMonth]
        ? backup.selectedMonth
        : availableMonths[0];
      financeData.selectedMonth = selectedMonth;
      saveRegions();
      renderAll();
      alert("资料已还原。");
    } catch {
      alert("无法读取这个备份档，请确认你选择了正确的档案。");
    }
  });

  reader.readAsText(file);
}

const financeData = loadFinanceData();
financeData.savingsGoals = { ...defaultSavingsGoals, ...(financeData.savingsGoals || {}) };
let selectedMonth = financeData.selectedMonth;
let regions = financeData.months[selectedMonth];
let pickerYear = Number(selectedMonth.slice(0, 4));
let selectedTrendRegion = "taiwan";

let migratedLocalData = false;
if (!financeData.creditCard || !Array.isArray(financeData.creditCard.bills)) {
  financeData.creditCard = defaultCreditCardData();
  migratedLocalData = true;
}
Object.values(financeData.months).forEach((monthRegions) => {
  Object.values(monthRegions).forEach((region) => {
    if ("previousMonthExpense" in region) {
      delete region.previousMonthExpense;
      migratedLocalData = true;
    }
    if (!Number.isFinite(region.managedAmount)) {
      region.managedAmount = 0;
      migratedLocalData = true;
    }
    [["assets", "asset"], ["income", "income"], ["expenses", "expense"], ["personalExpenses", "personal-expense"], ["liabilities", "liability"]].forEach(([collection, prefix]) => {
      if (!Array.isArray(region[collection])) return;
      region[collection].forEach((item) => {
        if (!item.id) {
          item.id = createRecordId(prefix);
          migratedLocalData = true;
        }
        if (collection === "assets" && !["owned", "managed", "foreign"].includes(item.ownership)) {
          item.ownership = "owned";
          migratedLocalData = true;
        }
      });
    });
  });
});
if (migratedLocalData) {
  saveRegions();
}

function getCurrentRegions() {
  return financeData.months[selectedMonth];
}

function formatMonth(month) {
  const [year, monthNumber] = month.split("-");
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(
    new Date(Number(year), Number(monthNumber) - 1, 1)
  );
}

function monthKey(year, month) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function renderMonthPicker() {
  const [selectedYear, selectedMonthNumber] = selectedMonth.split("-").map(Number);
  document.getElementById("selected-month-label").textContent = `${selectedYear} 年 ${selectedMonthNumber} 月`;
  document.getElementById("picker-year").textContent = `${pickerYear} 年`;
  document.getElementById("month-grid").innerHTML = Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const isSelected = pickerYear === selectedYear && month === selectedMonthNumber;
    return `<button type="button" class="month-option ${isSelected ? "is-selected" : ""}" data-picker-month="${month}">${month}月</button>`;
  }).join("");

  document.querySelectorAll("[data-picker-month]").forEach((button) => {
    button.addEventListener("click", () => {
      selectMonth(monthKey(pickerYear, Number(button.dataset.pickerMonth)));
      closeMonthPanel();
    });
  });
}

function closeMonthPanel() {
  const panel = document.getElementById("month-panel");
  panel.hidden = true;
  document.getElementById("month-toggle").setAttribute("aria-expanded", "false");
}

function selectMonth(newMonth) {
  if (!financeData.months[newMonth]) {
    financeData.months[newMonth] = createEmptyRegions();
  }

  selectedMonth = newMonth;
  pickerYear = Number(newMonth.slice(0, 4));
  financeData.selectedMonth = newMonth;
  saveRegions();
  renderAll();
}

function shiftMonth(amount) {
  const [year, month] = selectedMonth.split("-").map(Number);
  const next = new Date(year, month - 1 + amount, 1);
  selectMonth(monthKey(next.getFullYear(), next.getMonth() + 1));
}

function getPreviousMonthKey() {
  const [year, month] = selectedMonth.split("-").map(Number);
  const previous = new Date(year, month - 2, 1);
  return monthKey(previous.getFullYear(), previous.getMonth() + 1);
}

function copyPreviousAssets() {
  const previousMonth = getPreviousMonthKey();
  const previousRegions = financeData.months[previousMonth];

  if (!previousRegions) {
    alert(`找不到 ${previousMonth.replace("-", " 年 ")} 月的资料，无法复制资产。`);
    return;
  }

  if (!confirm(`会覆盖 ${selectedMonth.replace("-", " 年 ")} 月现有的 MYR 与 TWD 资产资料。\n不会复制收入、支出或负债。确定继续吗？`)) {
    return;
  }

  regions.malaysia.assets = (previousRegions.malaysia.assets || []).map((asset) => ({ ...structuredClone(asset), id: globalThis.crypto.randomUUID() }));
  const setting = financeData.creditCard?.setting;
  const previousPaymentAsset = taiwanPaymentAssets(previousMonth).find((asset) => asset.id === setting?.paymentAssetId);
  regions.taiwan.assets = (previousRegions.taiwan.assets || []).map((asset) => {
    const copied = { ...structuredClone(asset), id: globalThis.crypto.randomUUID() };
    if (asset === previousPaymentAsset) setting.paymentAssetId = copied.id;
    return copied;
  });
  saveRegions();
  renderAll();
  alert("已复制上个月资产资料。");
}

function copyPreviousTransactions() {
  const previousMonth = getPreviousMonthKey();
  const previousRegions = financeData.months[previousMonth];

  if (!previousRegions) {
    alert(`找不到 ${previousMonth.replace("-", " 年 ")} 月的资料，无法复制收支项目。`);
    return;
  }

  if (!confirm(`会覆盖 ${selectedMonth.replace("-", " 年 ")} 月现有的 MYR 与 TWD 收入、开销与个人开销项目。\n复制后的金额都会设为 0。\n不会影响资产、负债或备注。确定继续吗？`)) {
    return;
  }

  const transactionCollections = ["income", "expenses", "personalExpenses"];
  const recordPrefix = { income: "income", expenses: "expense", personalExpenses: "personal-expense" };
  ["malaysia", "taiwan"].forEach((country) => {
    transactionCollections.forEach((collection) => {
      regions[country][collection] = (previousRegions[country][collection] || []).map((item) => ({
        id: createRecordId(recordPrefix[collection]),
        name: item.name,
        amount: 0,
      }));
    });
  });

  saveRegions();
  renderAll();
  alert("已复制上个月收支项目，金额已设为 0。");
}

function total(items) {
  return items.reduce((sum, item) => sum + item.amount, 0);
}

function isManagedAsset(asset) {
  return asset.ownership === "managed";
}

function isForeignCurrencyAsset(asset) {
  return asset.ownership === "foreign";
}

function ownedAssets(region) {
  return region.assets.filter((asset) => !isManagedAsset(asset));
}

function managedAssets(region) {
  return region.assets.filter(isManagedAsset);
}

function totalOwnedAssets(region) {
  return total(ownedAssets(region));
}

function totalSavingsGoalAssets(id, region) {
  const eligibleAssets = id === "taiwan"
    ? ownedAssets(region).filter((asset) => !isForeignCurrencyAsset(asset))
    : ownedAssets(region);
  return total(eligibleAssets);
}

function money(currency, amount) {
  return `${escapeHtml(currency)}${amount.toLocaleString("en-US")}`;
}

function renderDashboard() {
  const dashboard = document.getElementById("dashboard-grid");
  dashboard.innerHTML = ["taiwan", "malaysia"]
    .map((id) => {
      const region = regions[id];
      const totalAssets = totalOwnedAssets(region);
      const totalLiabilities = totalLiabilitiesFor(id, selectedMonth, region);
      const netAssets = totalAssets - totalLiabilities;
      const regionTitle = id === "taiwan" ? "Taiwan（TWD）" : "Malaysia（MYR）";
      return `
        <section class="dashboard-region">
          <h3>${regionTitle}</h3>
          <div class="dashboard-metrics">
            <article class="metric-card">
              <p>总资产</p>
              <strong>${money(region.currency, totalAssets)}</strong>
            </article>
            <article class="metric-card liability-metric">
              <p>总负债</p>
              <strong>${money(region.currency, totalLiabilities)}</strong>
            </article>
            <article class="metric-card net-asset-metric">
              <p>净资产</p>
              <strong>${money(region.currency, netAssets)}</strong>
            </article>
          </div>
        </section>
      `;
    })
    .join("");
}

function renderAssetAllocation() {
  const allocationGrid = document.getElementById("asset-allocation-grid");
  const labels = { taiwan: "台湾", malaysia: "马来西亚" };

  allocationGrid.innerHTML = ["taiwan", "malaysia"]
    .map((id) => {
      const region = regions[id];
      const totalAssets = totalOwnedAssets(region);
      const categories = ownedAssets(region).reduce((groups, asset) => {
        const category = asset.category || "其他资产";
        groups[category] = (groups[category] || 0) + asset.amount;
        return groups;
      }, {});
      const rows = Object.entries(categories)
        .map(([category, amount]) => {
          const percentage = totalAssets ? (amount / totalAssets) * 100 : 0;
          return `<div class="allocation-row">
            <div class="allocation-row-details"><span>${escapeHtml(category)}</span><span>${money(region.currency, amount)} <b>${percentage.toFixed(1)}%</b></span></div>
            <div class="allocation-bar"><i style="width: ${percentage}%"></i></div>
          </div>`;
        })
        .join("");

      return `<article class="asset-allocation-card">
        <div class="asset-allocation-heading"><h3><i class="allocation-pie-icon" aria-hidden="true"></i>${labels[id]} 资产配置</h3><span>总计 ${money(region.currency, totalAssets)}</span></div>
        ${rows || `<div class="allocation-empty"><i class="allocation-empty-icon" aria-hidden="true"></i><strong>尚无自有资产资料</strong><span>新增自有资产后，这里会自动显示分类占比</span></div>`}
      </article>`;
    })
    .join("");
}

function renderSavingsGoals() {
  const goalCard = document.getElementById("savings-goals-card");
  const labels = { taiwan: "台湾", malaysia: "马来西亚" };
  const regionsOrder = ["taiwan", "malaysia"];

  goalCard.innerHTML = `<div class="savings-goals-heading"><h3><i class="savings-goal-icon" aria-hidden="true"></i>储蓄目标</h3><span>台湾外币账户不计入</span></div>
    <div class="savings-goals-regions">${regionsOrder.map((id) => {
      const region = regions[id];
      const goal = Number(financeData.savingsGoals[id]) || 0;
      const current = totalSavingsGoalAssets(id, region) - totalLiabilitiesFor(id, selectedMonth, region);
      const progress = goal > 0 ? Math.min(100, Math.max(0, (current / goal) * 100)) : 0;
      const remaining = goal - current;
      return `<article class="savings-goal-region">
        <div class="savings-goal-region-heading"><span>${labels[id]} 储蓄目标</span><button type="button" class="savings-goal-edit" data-savings-goal-region="${id}">设定</button></div>
        <strong>${goal > 0 ? money(region.currency, goal) : "尚未设定"}</strong>
        <div class="savings-goal-progress"><span>目前净资产：${money(region.currency, current)}</span><b>${goal > 0 ? `${progress.toFixed(1)}%` : "—"}</b></div>
        <div class="savings-goal-bar"><i style="width: ${progress}%"></i></div>
        ${goal > 0 ? (remaining > 0 ? `<p>距离目标尚差 <b>${money(region.currency, remaining)}</b></p>` : `<p class="goal-achieved">✓ 恭喜！已达成储蓄目标</p>`) : `<p>设定目标后，会自动显示完成进度</p>`}
      </article>`;
    }).join("")}</div>`;

  document.querySelectorAll("[data-savings-goal-region]").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.savingsGoalRegion;
      const region = regions[id];
      const target = button.closest(".savings-goal-region");
      target.innerHTML = `<div class="savings-goal-region-heading"><span>${labels[id]} 储蓄目标</span></div>
        <div class="savings-goal-edit-form"><span>${region.currency}</span><input type="text" inputmode="decimal" data-amount-input aria-label="${labels[id]}储蓄目标" value="${Number(financeData.savingsGoals[id]) || ""}" placeholder="输入目标金额"><button type="button" class="savings-goal-save">储存</button><button type="button" class="savings-goal-cancel">取消</button></div>
        <p>输入 0 可清除这个目标。</p>`;
      target.querySelector(".savings-goal-cancel").addEventListener("click", renderSavingsGoals);
      target.querySelector(".savings-goal-save").addEventListener("click", () => {
        const amount = Number(target.querySelector("input").value || 0);
        if (!Number.isFinite(amount) || amount < 0) {
          alert("储蓄目标必须是 0 或更大的数字。");
          return;
        }
        financeData.savingsGoals[id] = amount;
        saveRegions();
        renderAll();
      });
    });
  });
}

const expensePieColors = [
  "#5b9f3b", "#38bdf8", "#fbbf24", "#fb7185", "#a78bfa", "#2dd4bf",
  "#f472b6", "#818cf8", "#84cc16", "#fb923c", "#22d3ee", "#c084fc",
];

function renderExpensePieChart(region) {
  const groupedExpenses = [...region.expenses, ...region.personalExpenses].reduce((groups, item) => {
    const name = item.name || "其他";
    groups[name] = (groups[name] || 0) + item.amount;
    return groups;
  }, {});
  const entries = Object.entries(groupedExpenses).sort((a, b) => b[1] - a[1]);
  const expenseTotal = entries.reduce((sum, [, amount]) => sum + amount, 0);

  if (!expenseTotal) {
    return `<section class="expense-pie-section"><h4>支出项目分布</h4><div class="expense-pie-empty"><i aria-hidden="true"></i><span>尚无支出资料</span></div></section>`;
  }

  let currentPercent = 0;
  const slices = entries.map(([, amount], index) => {
    const start = currentPercent;
    currentPercent += (amount / expenseTotal) * 100;
    return `${expensePieColors[index % expensePieColors.length]} ${start.toFixed(2)}% ${currentPercent.toFixed(2)}%`;
  });
  const accessibleSummary = entries.map(([name, amount]) => `${name} ${((amount / expenseTotal) * 100).toFixed(1)}%`).join("、");
  const legend = entries.map(([name, amount], index) => {
    const percentage = (amount / expenseTotal) * 100;
    return `<div class="expense-pie-legend-row"><span><i style="background:${expensePieColors[index % expensePieColors.length]}"></i>${escapeHtml(name)}</span><b>${money(region.currency, amount)} · ${percentage.toFixed(1)}%</b></div>`;
  }).join("");

  return `<section class="expense-pie-section">
    <h4>支出项目分布</h4>
    <div class="expense-pie-content">
      <div class="expense-pie-chart" role="img" aria-label="${escapeHtml(accessibleSummary)}" style="background:conic-gradient(from -90deg, ${slices.join(",")})">
        <div class="expense-pie-center">
          <span>本月总支出</span>
          <b>${money(region.currency, expenseTotal)}</b>
        </div>
      </div>
      <div class="expense-pie-legend">${legend}</div>
    </div>
  </section>`;
}

function renderIncomeOverview() {
  const highlightGrid = document.getElementById("income-highlight-grid");
  const labels = { taiwan: "台湾", malaysia: "马来西亚" };
  const order = ["taiwan", "malaysia"];

  highlightGrid.innerHTML = order
    .map((id) => {
      const region = regions[id];
      const income = total(region.income);
      const expenses = total(region.expenses) + total(region.personalExpenses);
      const balance = income - expenses;
      return `
        <div class="income-region-group">
          <article class="income-highlight-card">
            <h3>⚖ ${labels[id]} 当月损益</h3>
            <div class="income-balance-box">
              <p>当月结余</p>
              <strong class="${balance < 0 ? "negative-balance" : ""}">${money(region.currency, balance)}</strong>
              <div class="income-balance-details">
                <span>↗ 总收入 <b>${money(region.currency, income)}</b></span>
                <span>↘ 总支出 <b>${money(region.currency, expenses)}</b></span>
              </div>
            </div>
            ${renderExpensePieChart(region)}
            <p class="income-help">总支出＝一般开销＋个人开销</p>
          </article>
          <div class="income-metric-grid">
            <article class="income-metric-card income-total-card"><p>${labels[id]}总收入</p><strong>${money(region.currency, income)}</strong></article>
            <article class="income-metric-card expense-total-card"><p>${labels[id]}总支出</p><strong>${money(region.currency, expenses)}</strong></article>
          </div>
        </div>
      `;
    })
    .join("");
}

function trendRegionButtons() {
  return `<div class="trend-region-buttons">
    <button type="button" class="${selectedTrendRegion === "taiwan" ? "is-selected" : ""}" data-trend-region="taiwan">台湾 TWD</button>
    <button type="button" class="${selectedTrendRegion === "malaysia" ? "is-selected" : ""}" data-trend-region="malaysia">马来西亚 MYR</button>
  </div>`;
}

function renderSingleTrendCard(months, subtitle, series) {
  const region = financeData.months[months[0]][selectedTrendRegion];
  const title = selectedTrendRegion === "taiwan" ? "台湾（TWD）" : "马来西亚（MYR）";
  return `<article class="trend-card trend-card-dark single-trend-card">
    <div class="single-trend-heading"><div><h4>↗ 历月趋势</h4><p>${subtitle} · ${title}</p></div>${trendRegionButtons()}</div>
    ${createLineChart(months, series, region.currency, `${title} ${subtitle}`)}
  </article>`;
}

function bindTrendRegionButtons() {
  document.querySelectorAll("[data-trend-region]").forEach((button) => {
    button.onclick = () => {
      selectedTrendRegion = button.dataset.trendRegion;
      renderNetAssetTrend();
      renderAssetLiabilityTrend();
      bindTrendRegionButtons();
    };
  });
}

function createLineChart(months, series, currency, summary) {
  const width = 460;
  const height = 250;
  const left = 68;
  const right = 20;
  const top = 22;
  const bottom = 42;
  const chartWidth = width - left - right;
  const chartHeight = height - top - bottom;
  const allValues = series.flatMap((item) => item.values);
  const minimum = Math.min(0, ...allValues);
  const maximum = Math.max(0, ...allValues);
  const range = maximum - minimum || 1;
  const y = (value) => top + ((maximum - value) / range) * chartHeight;
  const x = (index) =>
    months.length === 1 ? left + chartWidth / 2 : left + (index / (months.length - 1)) * chartWidth;
  const smoothPath = (values) => {
    if (values.length === 1) {
      return `M${x(0)},${y(values[0])}`;
    }

    let result = `M${x(0)},${y(values[0])}`;
    for (let index = 1; index < values.length; index += 1) {
      const previousX = x(index - 1);
      const previousY = y(values[index - 1]);
      const currentX = x(index);
      const currentY = y(values[index]);
      const middleX = (previousX + currentX) / 2;
      result += ` C${middleX},${previousY} ${middleX},${currentY} ${currentX},${currentY}`;
    }
    return result;
  };
  const compactMoney = (amount) => {
    const absoluteAmount = Math.abs(amount);
    if (absoluteAmount >= 1000000) return `${currency}${(amount / 1000000).toFixed(1)}M`;
    if (absoluteAmount >= 1000) return `${currency}${(amount / 1000).toFixed(1)}K`;
    return money(currency, Math.round(amount));
  };
  const gridValues = [maximum, minimum + range / 2, minimum];
  const grid = gridValues
    .map((value) => `<g><line x1="${left}" x2="${width - right}" y1="${y(value)}" y2="${y(value)}" class="chart-grid-line" /><text x="${left - 8}" y="${y(value) + 4}" text-anchor="end" class="chart-axis-text">${compactMoney(value)}</text></g>`)
    .join("");
  const xLabels = months
    .map((month, index) => `<text x="${x(index)}" y="${height - 16}" text-anchor="middle" class="chart-axis-text">${month.replace("-", "/")}</text>`)
    .join("");
  const lines = series
    .map(
      (item) =>
        `<path d="${smoothPath(item.values)}" class="chart-line ${item.className}" /><g>${item.values.map((value, index) => `<circle cx="${x(index)}" cy="${y(value)}" r="4" class="chart-point ${item.className}" data-tooltip="${item.name}：${money(currency, value)}" tabindex="0"><title>${item.name}：${money(currency, value)}</title></circle>`).join("")}</g>`
    )
    .join("");
  const legend = series.map((item) => `<span class="chart-legend-item"><i class="chart-swatch ${item.className}"></i>${item.name}</span>`).join("");

  return `
    <div class="chart-wrapper">
      <div class="chart-legend">${legend}</div>
      <div class="chart-tooltip" role="status" hidden></div>
      <svg class="line-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${summary}">
        <title>${summary}</title>
        ${grid}
        <line x1="${left}" x2="${width - right}" y1="${height - bottom}" y2="${height - bottom}" class="chart-axis-line" />
        ${xLabels}
        ${lines}
      </svg>
    </div>
  `;
}

function bindChartTooltips(container) {
  const wrapper = container.querySelector(".chart-wrapper");
  const tooltip = container.querySelector(".chart-tooltip");
  if (!wrapper || !tooltip) return;

  const showTooltip = (point) => {
    const wrapperRect = wrapper.getBoundingClientRect();
    const pointRect = point.getBoundingClientRect();
    tooltip.textContent = point.dataset.tooltip;
    tooltip.style.left = `${pointRect.left - wrapperRect.left + pointRect.width / 2}px`;
    tooltip.style.top = `${pointRect.top - wrapperRect.top - 8}px`;
    tooltip.hidden = false;
  };
  const hideTooltip = () => { tooltip.hidden = true; };

  container.querySelectorAll(".chart-point").forEach((point) => {
    point.addEventListener("pointerenter", () => showTooltip(point));
    point.addEventListener("focus", () => showTooltip(point));
    point.addEventListener("click", () => showTooltip(point));
    point.addEventListener("pointerleave", (event) => {
      if (event.pointerType !== "touch") hideTooltip();
    });
    point.addEventListener("blur", hideTooltip);
  });
}

function renderNetAssetTrend() {
  const months = Object.keys(financeData.months).sort();
  const trendGrid = document.getElementById("net-asset-trend-grid");
  const values = months.map((month) => {
    const region = financeData.months[month][selectedTrendRegion];
    return totalOwnedAssets(region) - totalLiabilitiesFor(selectedTrendRegion, month, region);
  });
  trendGrid.innerHTML = renderSingleTrendCard(months, "净资产趋势", [{ name: "净资产", values, className: "net-asset-series" }]);
  bindChartTooltips(trendGrid);
}

function renderAssetLiabilityTrend() {
  const months = Object.keys(financeData.months).sort();
  const trendGrid = document.getElementById("asset-liability-trend-grid");
  const assetValues = months.map((month) => totalOwnedAssets(financeData.months[month][selectedTrendRegion]));
  const liabilityValues = months.map((month) => totalLiabilitiesFor(selectedTrendRegion, month, financeData.months[month][selectedTrendRegion]));
  const series = [
    { name: "总资产", values: assetValues, className: "asset-series" },
    { name: "总负债", values: liabilityValues, className: "liability-series" },
  ];
  trendGrid.innerHTML = renderSingleTrendCard(months, "资产与负债趋势", series);
  bindChartTooltips(trendGrid);
}

function renderRegion(id, region) {
  const totalIncome = total(region.income);
  const totalExpenses = total(region.expenses);
  const totalPersonalExpenses = total(region.personalExpenses);
  const totalAssets = totalOwnedAssets(region);
  const totalLiabilities = totalLiabilitiesFor(id, selectedMonth, region);
  const netAssets = totalAssets - totalLiabilities;
  const previousRegion = financeData.months[getPreviousMonthKey()]?.[id];

  const renderTransactionChange = (type, name) => {
    if (!previousRegion) return `<em class="transaction-change no-previous-data">无上月资料</em>`;
    const currentAmount = region[type].filter((item) => item.name === name).reduce((sum, item) => sum + item.amount, 0);
    const previousAmount = previousRegion[type].filter((item) => item.name === name).reduce((sum, item) => sum + item.amount, 0);
    const difference = currentAmount - previousAmount;
    if (difference === 0) return `<em class="transaction-change transaction-unchanged" title="与上个月相同">— ${money(region.currency, 0)}</em>`;
    const isIncrease = difference > 0;
    const isFavorable = type === "income" ? isIncrease : !isIncrease;
    return `<em class="transaction-change ${isFavorable ? "transaction-favorable" : "transaction-unfavorable"}" title="比上个月${isIncrease ? "增加" : "减少"}">${isIncrease ? "↑" : "↓"} ${money(region.currency, Math.abs(difference))}</em>`;
  };

  const transactionRows = (items, label, className, type) =>
    [...items]
      .sort((first, second) => Number(second.amount) - Number(first.amount))
      .map(
        (item) =>
          `<div class="transaction-row example-row ${className}"><span>${label}：${escapeHtml(item.name)} — ${money(region.currency, item.amount)} ${renderTransactionChange(type, item.name)}</span><span class="row-actions"><button class="edit-button" data-edit-region="${id}" data-edit-collection="${type}" data-edit-id="${item.id}">修改</button></span></div>`
      )
      .join("");

  document.getElementById(`${id}-statement`).innerHTML = `
    ${transactionRows(region.income, "收入", "", "income")}
    ${transactionRows(region.expenses, "开销", "expense-row", "expenses")}
    ${transactionRows(region.personalExpenses, "个人开销", "personal-expense-row", "personalExpenses")}
    <div class="statement-totals">
      <p>总收入：${money(region.currency, totalIncome)}</p>
      <p>总开销：${money(region.currency, totalExpenses)}</p>
      <p>总个人开销：${money(region.currency, totalPersonalExpenses)}</p>
    </div>
  `;

  document.getElementById(`${id}-statement-summary`).innerHTML = `
    <p>当月结余</p>
    <strong class="${totalIncome - totalExpenses - totalPersonalExpenses < 0 ? "negative-balance" : ""}">${money(region.currency, totalIncome - totalExpenses - totalPersonalExpenses)}</strong>
    <div><span>总收入 ${money(region.currency, totalIncome)}</span><span>总支出 ${money(region.currency, totalExpenses + totalPersonalExpenses)}</span></div>
  `;

  const ownedAssetItems = ownedAssets(region);
  const managedAssetItems = managedAssets(region);
  const renderAssetGroups = (assets) => {
    const assetGroups = assets.reduce((groups, asset) => {
      const category = asset.category || "其他资产";
      if (!groups[category]) groups[category] = [];
      groups[category].push(asset);
      return groups;
    }, {});

    return Object.entries(assetGroups)
      .map(([category, groupedAssets]) => {
        const categoryTotal = total(groupedAssets);
        return `<section class="asset-category-group">
          <div class="asset-category-heading"><span><i class="asset-category-icon" aria-hidden="true"></i>${escapeHtml(category)} <em>${groupedAssets.length} 笔</em></span><strong>${money(region.currency, categoryTotal)}</strong></div>
          ${groupedAssets
            .map((asset) => {
              const percentage = totalAssets > 0 ? Math.round((asset.amount / totalAssets) * 100) : 0;
              const assetLabel = asset.institution ? `${escapeHtml(asset.institution)} ${escapeHtml(asset.name)}` : escapeHtml(asset.name);
              const noteLabel = asset.note ? `（备注：${escapeHtml(asset.note)}）` : "";
              const foreignBadge = isForeignCurrencyAsset(asset) ? `<em class="asset-ownership-badge foreign-asset-badge">外币账户</em>` : "";
              return `<div class="asset-row"><span>${assetLabel} — ${money(region.currency, asset.amount)}（${percentage}%）${foreignBadge}${noteLabel}</span><span class="row-actions"><button class="edit-button" data-edit-region="${id}" data-edit-collection="assets" data-edit-id="${asset.id}">修改</button></span></div>`;
            })
            .join("")}
        </section>`;
      })
      .join("");
  };

  const managedAssetsHtml = managedAssetItems.length
    ? `<section class="asset-category-group managed-assets-group">
        <div class="asset-category-heading"><span><i class="asset-category-icon" aria-hidden="true"></i>代管资产 <em>${managedAssetItems.length} 笔</em></span><strong>${money(region.currency, total(managedAssetItems))}</strong></div>
        ${managedAssetItems
          .map((asset) => {
            const assetLabel = asset.institution ? `${escapeHtml(asset.institution)} ${escapeHtml(asset.name)}` : escapeHtml(asset.name);
            const noteLabel = asset.note ? `（备注：${escapeHtml(asset.note)}）` : "";
            return `<div class="asset-row managed-asset-row"><span>${assetLabel} — ${money(region.currency, asset.amount)} <em class="asset-ownership-badge">代管</em>${noteLabel}</span><span class="row-actions"><button class="edit-button" data-edit-region="${id}" data-edit-collection="assets" data-edit-id="${asset.id}">修改</button></span></div>`;
          })
          .join("")}
      </section>`
    : "";

  document.getElementById(`${id}-assets`).innerHTML = ownedAssetItems.length
    ? `${renderAssetGroups(ownedAssetItems)}${managedAssetsHtml}`
    : `${managedAssetsHtml}<div class="empty-assets"><strong>尚无自有资产记录</strong><span>点击右上角新增第一笔自有资产</span><button type="button" class="open-asset-form" data-asset-form-region="${id}">＋ 新增资产</button></div>`;

  document.getElementById(`${id}-liabilities`).innerHTML = region.liabilities
    .map(
      (liability) =>
        `<div class="liability-row"><span>债务：${escapeHtml(liability.name)} — ${money(region.currency, liability.amount)}</span><span class="row-actions"><button class="edit-button" data-edit-region="${id}" data-edit-collection="liabilities" data-edit-id="${liability.id}">修改</button></span></div>`
    )
    .join("");

  document.getElementById(`${id}-liability-summary`).innerHTML = `
    <p>该地区总负债</p>
    <strong>${money(region.currency, totalLiabilities)}</strong>
    <span>共 ${region.liabilities.length} 笔负债</span>
    ${unbilledLiabilities(id, selectedMonth) > 0 ? `<span>另含信用卡未结账 ${money(region.currency, unbilledLiabilities(id, selectedMonth))}</span>` : ""}
  `;

  document.getElementById(`${id}-summary`).innerHTML = `
    <p>该地区自有总资产</p>
    <strong>${money(region.currency, totalAssets)}</strong>
    <span>共 ${ownedAssetItems.length} 笔自有资产</span>
    ${managedAssetItems.length ? `<span>另有 ${managedAssetItems.length} 笔代管资产，合计 ${money(region.currency, total(managedAssetItems))}</span>` : ""}
    <div><span>净资产（自有资产－负债）</span><b>${money(region.currency, netAssets)}</b></div>
  `;

  bindEditButtons(id, region);
  bindAssetPanelButtons();
  bindTransactionPanelButtons();
  bindLiabilityPanelButtons();
}

function bindLiabilityPanelButtons() {
  document.querySelectorAll(".open-liability-form").forEach((button) => {
    button.onclick = () => {
      document.getElementById(`${button.dataset.liabilityFormRegion}-liability-modal`).hidden = false;
    };
  });
}

function bindTransactionPanelButtons() {
  document.querySelectorAll(".open-transaction-form").forEach((button) => {
    button.onclick = () => {
      document.getElementById(`${button.dataset.transactionFormRegion}-transaction-modal`).hidden = false;
    };
  });
}

function bindAssetPanelButtons() {
  document.querySelectorAll(".open-asset-form").forEach((button) => {
    button.onclick = () => {
      document.getElementById(`${button.dataset.assetFormRegion}-asset-modal`).hidden = false;
    };
  });
}

function setupAssetForm(id, region) {
  const categoryInput = document.getElementById(`${id}-category`);
  const ownershipInput = document.getElementById(`${id}-ownership`);
  const institutionInput = document.getElementById(`${id}-institution`);
  const nameInput = document.getElementById(`${id}-name`);
  const amountInput = document.getElementById(`${id}-amount`);
  const noteInput = document.getElementById(`${id}-asset-note`);
  const addButton = document.getElementById(`${id}-add-asset`);

  if (id === "taiwan") {
    const foreignOption = ownershipInput.querySelector('option[value="foreign"]');
    const updateForeignOption = () => {
      const isBankAccount = categoryInput.value === "银行账户";
      foreignOption.hidden = !isBankAccount;
      if (!isBankAccount && ownershipInput.value === "foreign") ownershipInput.value = "owned";
    };
    categoryInput.addEventListener("change", updateForeignOption);
    updateForeignOption();
  }

  addButton.addEventListener("click", () => {
    const currentRegion = getCurrentRegions()[id];
    const institution = institutionInput.value.trim();
    const name = nameInput.value.trim();
    const amount = Number(amountInput.value);

    if (!institution || !name || amount <= 0) {
      alert("请先填写机构／平台、资产名称和大于 0 的金额。");
      return;
    }

    currentRegion.assets.push({
      id: globalThis.crypto.randomUUID(),
      category: categoryInput.value,
      ownership: ownershipInput.value,
      institution,
      name,
      amount,
      note: noteInput.value.trim(),
    });

    saveRegions();
    renderAll();
    institutionInput.value = "";
    ownershipInput.value = "owned";
    nameInput.value = "";
    amountInput.value = "";
    noteInput.value = "";
    document.getElementById(`${id}-asset-modal`).hidden = true;
  });
}

function setupAssetPanel(id) {
  document.querySelector(`[data-asset-form-region="${id}"].close-asset-form`).addEventListener("click", () => {
    document.getElementById(`${id}-asset-modal`).hidden = true;
  });
}

function setupTransactionForm(id, region) {
  const typeInput = document.getElementById(`${id}-transaction-type`);
  const nameInput = document.getElementById(`${id}-transaction-name`);
  const amountInput = document.getElementById(`${id}-transaction-amount`);
  const addButton = document.getElementById(`${id}-add-transaction`);
  const addAnotherButton = document.getElementById(`${id}-add-another-transaction`);
  const updateNameOptions = () => {
    nameInput.innerHTML = transactionNameOptions(typeInput.value);
  };
  typeInput.addEventListener("change", updateNameOptions);
  updateNameOptions();

  const saveTransaction = (keepFormOpen) => {
    const currentRegion = getCurrentRegions()[id];
    const name = nameInput.value.trim();
    const amount = Number(amountInput.value);

    if (!name || amount <= 0) {
      alert("请先填写项目名称和大于 0 的金额。");
      return;
    }

    currentRegion[typeInput.value].push({ id: createRecordId(typeInput.value), name, amount });
    saveRegions();
    renderAll();
    nameInput.value = "";
    amountInput.value = "";
    const modal = document.getElementById(`${id}-transaction-modal`);
    modal.hidden = !keepFormOpen;
    if (keepFormOpen) {
      nameInput.focus();
      showToast("已保存，可以继续记录下一笔。");
    }
  };

  addButton.addEventListener("click", () => saveTransaction(false));
  addAnotherButton.addEventListener("click", () => saveTransaction(true));
}

function setupTransactionPanel(id) {
  document.querySelector(`[data-transaction-form-region="${id}"].close-transaction-form`).addEventListener("click", () => {
    document.getElementById(`${id}-transaction-modal`).hidden = true;
  });
}

function bindEditButtons(id, region) {
  document.querySelectorAll(`[data-edit-region="${id}"]`).forEach((button) => {
    button.addEventListener("click", () => {
      const collection = button.dataset.editCollection;
      const recordId = button.dataset.editId;
      const item = region[collection].find((record) => record.id === recordId);
      if (!item) {
        renderAll();
        return;
      }
      const creditCardBill = id === "taiwan" && collection === "liabilities"
        ? creditCardBillForLiability(recordId)
        : null;
      const row = button.closest(".asset-row, .liability-row, .transaction-row");
      row.classList.add("is-editing");
      row.classList.toggle("asset-editing", collection === "assets");
      const ownershipField = collection === "assets"
        ? `<select class="inline-ownership-select" aria-label="资产归属"><option value="owned">自有资产</option><option value="managed">代管资产</option>${id === "taiwan" && item.category === "银行账户" ? '<option value="foreign">外币账户</option>' : ""}</select>`
        : "";
      const isTransaction = ["income", "expenses", "personalExpenses"].includes(collection);
      const nameField = isTransaction
        ? `<select class="inline-name-input" aria-label="修改项目名称">${transactionNameOptions(collection, item.name)}</select>`
        : `<input class="inline-name-input" type="text" aria-label="修改名称" placeholder="名称" />`;
      row.innerHTML = `
        ${nameField}
        <input class="inline-amount-input" type="text" inputmode="decimal" data-amount-input aria-label="修改金额" placeholder="金额" />
        ${ownershipField}
        <span class="row-actions">
          <button class="save-edit-button" type="button">储存</button>
          <button class="delete-edit-button" type="button">删除</button>
          <button class="cancel-edit-button" type="button">取消</button>
        </span>
      `;
      row.querySelector(".inline-name-input").value = item.name;
      row.querySelector(".inline-amount-input").value = item.amount;
      if (creditCardBill) {
        row.querySelector(".inline-name-input").readOnly = true;
        row.querySelector(".inline-name-input").title = "信用卡账单名称由信用卡设定管理";
      }
      if (collection === "assets") row.querySelector(".inline-ownership-select").value = item.ownership || "owned";

      row.querySelector(".cancel-edit-button").addEventListener("click", () => {
        renderRegion(id, region);
      });

      const saveEdit = () => {
        const newName = row.querySelector(".inline-name-input").value.trim();
        const newAmount = Number(row.querySelector(".inline-amount-input").value);

        if (!newName || !Number.isFinite(newAmount) || newAmount < 0) {
          alert("名称不可空白，金额必须是 0 或更大的数字。");
          return;
        }

        item.name = creditCardBill
          ? creditCardLiabilityName(financeData.creditCard?.setting, creditCardBill.statementMonth)
          : newName;
        item.amount = newAmount;
        if (creditCardBill) creditCardBill.amount = newAmount;
        if (collection === "assets") item.ownership = row.querySelector(".inline-ownership-select").value;
        saveRegions();
        renderAll();
      };

      row.querySelector(".save-edit-button").addEventListener("click", saveEdit);
      row.querySelector(".inline-amount-input").addEventListener("keydown", (event) => {
        if (event.key !== "Enter" || event.isComposing) return;
        event.preventDefault();
        saveEdit();
      });

      row.querySelector(".delete-edit-button").addEventListener("click", () => {
        if (creditCardBill) {
          alert("信用卡待付款负债不能直接删除。请在信用卡账单区块完成付款。");
          return;
        }
        if (!confirm(`确定删除「${item.name}」吗？`)) {
          return;
        }

        const recordIndex = region[collection].findIndex((record) => record.id === recordId);
        if (recordIndex >= 0) region[collection].splice(recordIndex, 1);
        saveRegions();
        renderAll();
      });
    });
  });
}

function setupLiabilityForm(id, region) {
  const nameInput = document.getElementById(`${id}-liability-name`);
  const amountInput = document.getElementById(`${id}-liability-amount`);
  const addButton = document.getElementById(`${id}-add-liability`);

  addButton.addEventListener("click", () => {
    const currentRegion = getCurrentRegions()[id];
    const name = nameInput.value.trim();
    const amount = Number(amountInput.value);

    if (!name || amount <= 0) {
      alert("请先填写债务名称和大于 0 的金额。");
      return;
    }

    currentRegion.liabilities.push({ id: createRecordId("liability"), name, amount });
    saveRegions();
    renderAll();
    nameInput.value = "";
    amountInput.value = "";
    document.getElementById(`${id}-liability-modal`).hidden = true;
  });
}

function setupLiabilityPanel(id) {
  document.querySelector(`[data-liability-form-region="${id}"].close-liability-form`).addEventListener("click", () => {
    document.getElementById(`${id}-liability-modal`).hidden = true;
  });
}

function setupNoteForm(id, context = "") {
  const noteInput = document.getElementById(`${id}${context ? `-${context}` : ""}-note`);
  const saveButton = document.getElementById(`${id}-save-${context ? `${context}-` : ""}note`);

  saveButton.addEventListener("click", () => {
    getCurrentRegions()[id].note = noteInput.value.trim();
    saveRegions();
    document.getElementById(`${id}-note`).value = getCurrentRegions()[id].note;
    document.getElementById(`${id}-income-note`).value = getCurrentRegions()[id].note;
    alert("本月备注已储存。");
  });
}

function taiwanPaymentAssets(month = selectedMonth) {
  return (financeData.months[month]?.taiwan.assets || []).filter((asset) => (asset.ownership || "owned") === "owned");
}

function paymentAssetLabel(asset) {
  return asset.institution ? asset.institution + " " + asset.name : asset.name;
}

function paymentAssetPicker(id, assets) {
  return `<select id="${id}" aria-label="选择本月扣款账户" ${assets.length ? "" : "disabled"}>
    <option value="">${assets.length ? "请选择本月扣款账户" : "本月没有可用的台湾自有资产"}</option>
    ${assets.map((asset) => `<option value="${escapeHtml(asset.id)}">${escapeHtml(paymentAssetLabel(asset))} · ${money("NT$", asset.amount)}</option>`).join("")}
  </select>`;
}

function getCreditCardPayment(billId, assetId) {
  const bill = financeData.creditCard?.bills.find((item) => item.id === billId);
  if (!bill || bill.status !== "open" || bill.statementMonth !== selectedMonth) {
    return { error: "找不到当前月份的待付款账单。" };
  }
  const region = financeData.months[bill.statementMonth]?.taiwan;
  const liabilityIndex = region?.liabilities.findIndex((item) => item.id === bill.liabilityRecordId) ?? -1;
  if (liabilityIndex < 0) return { error: "找不到这笔账单对应的信用卡负债。" };
  const asset = taiwanPaymentAssets(bill.statementMonth).find((item) => item.id === assetId);
  if (!asset) return { error: "请选择账单当月的台湾扣款账户。" };
  const amount = Number(bill.amount);
  const balance = Number(asset.amount);
  if (!Number.isFinite(amount) || amount < 0 || !Number.isFinite(balance) || balance < amount) {
    return { error: "付款金额无效，或所选账户余额不足。" };
  }
  return { bill, region, liabilityIndex, asset, amount, balance };
}

function recordCreditCardPayment(billId, assetId) {
  const payment = getCreditCardPayment(billId, assetId);
  if (payment.error) return alert(payment.error);
  const { amount, bill } = payment;
  const label = paymentAssetLabel(payment.asset);
  if (!confirm(`确定将 ${bill.statementMonth} 账单标记为已付款，并从「${label}」扣除 ${money("NT$", amount)} 吗？`)) return;

  const confirmed = getCreditCardPayment(billId, assetId);
  if (confirmed.error) return alert(confirmed.error);
  if (confirmed.amount !== amount || paymentAssetLabel(confirmed.asset) !== label) {
    return alert("付款资料已变更，请重新确认。");
  }
  confirmed.asset.amount = confirmed.balance - confirmed.amount;
  confirmed.region.liabilities.splice(confirmed.liabilityIndex, 1);
  confirmed.bill.paymentAssetId = confirmed.asset.id;
  confirmed.bill.status = "paid";
  confirmed.bill.paidAt = new Date().toISOString();
  saveRegions();
  renderAll();
  showToast("信用卡账单已标记为已付款。");
}

function renderUnbilledBalance(card) {
  const section = document.getElementById("credit-card-unbilled");
  if (selectedMonth !== getTaipeiMonth()) {
    section.textContent = "未结账金额仅显示在当前月份（台湾时间）。";
    return;
  }
  const balance = card.unbilled?.[primaryCreditCardId];
  section.innerHTML = `<h4>未结账金额</h4>
    <p><strong>${balance ? money("NT$", balance.amount) : "尚未填写"}</strong>
    ${balance ? `<time class="credit-card-unbilled-hint" datetime="${escapeHtml(balance.updatedAt)}"> · 更新于 ${taipeiUpdateFormatter.format(new Date(balance.updatedAt))}（台湾时间）</time>` : ""}</p>`;
  if (currentUser && !unbilledSchemaReady) {
    section.insertAdjacentHTML("beforeend", "<p>请在 Supabase 执行 supabase-credit-card-unbilled.sql 后同步，启用线上储存。</p>");
    return;
  }
  section.insertAdjacentHTML("beforeend", `
    <form class="credit-card-form">
      <input id="credit-card-unbilled-amount" type="text" inputmode="decimal" data-amount-input
        aria-label="未结账总额（NT$）" placeholder="输入未结账总额（NT$）" required>
      <button type="submit" id="credit-card-save-unbilled">储存未结账金额</button>
    </form>
    <p class="credit-card-unbilled-hint">填写银行 App 的未结账总额。用计算机输入算式时，先按「＝」套用。</p>`);
  const form = section.querySelector("form");
  const input = form.querySelector("input");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = input.value.trim();
    const amount = Number(value);
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) || !Number.isFinite(amount) || amount < 0) {
      alert("请输入大于或等于 0 的金额，或先套用计算结果。");
      return;
    }
    card.unbilled ??= {};
    card.unbilled[primaryCreditCardId] = { amount, updatedAt: new Date().toISOString() };
    saveRegions();
    renderAll();
    showToast("已储存未结账总额。");
  });
}

function renderCreditCard() {
  const cardSection = document.getElementById("taiwan-credit-card");
  if (!creditCardSchemaReady) {
    cardSection.innerHTML = `<h3>信用卡账单</h3><p>请先在 Supabase SQL Editor 执行 <code>supabase-credit-card-setup.sql</code>，再重新整理网页。</p>`;
    return;
  }

  if (normaliseCreditCardData()) {
    saveRegions();
    showToast("已自动合并重复的信用卡负债。请同步资料以完成线上清理。");
    renderAll();
    return;
  }

  const card = financeData.creditCard || defaultCreditCardData();
  const assets = taiwanPaymentAssets();
  if (!card.setting || creditCardSettingsEditing) {
    const setting = card.setting || { cardName: "信用卡", statementDay: 3, recordDay: 14, paymentDay: 18, paymentAssetId: "" };
    cardSection.innerHTML = `<h3>信用卡账单</h3>
      <p>管理每月 3 日结账、14 日登记账单、18 日付款。信用卡消费不会重复加入损益表。</p>
      <div class="credit-card-form">
        <input id="credit-card-name" type="text" placeholder="信用卡名称，例如：玉山信用卡" value="${escapeHtml(setting.cardName)}">
        <select id="credit-card-payment-asset" aria-label="信用卡默认付款账户">
          <option value="">请选择台湾付款资产账户</option>
          ${assets.map((asset) => `<option value="${escapeHtml(asset.id)}"${asset.id === setting.paymentAssetId ? " selected" : ""}>${escapeHtml(asset.institution ? `${asset.institution} ${asset.name}` : asset.name)}</option>`).join("")}
        </select>
        <input id="credit-card-statement-day" type="number" min="1" max="28" value="${Number(setting.statementDay || 3)}" placeholder="结账日" aria-label="信用卡结账日">
        <input id="credit-card-record-day" type="number" min="1" max="28" value="${Number(setting.recordDay || 14)}" placeholder="登记日" aria-label="信用卡登记日">
        <input id="credit-card-payment-day" type="number" min="1" max="28" value="${Number(setting.paymentDay || 18)}" placeholder="付款日" aria-label="信用卡付款日">
        <button type="button" id="credit-card-save-settings">${card.setting ? "储存设定" : "开始设定"}</button>
      </div>`;
    document.getElementById("credit-card-save-settings").addEventListener("click", () => {
      const cardName = document.getElementById("credit-card-name").value.trim();
      const paymentAssetId = document.getElementById("credit-card-payment-asset").value;
      const statementDay = Number(document.getElementById("credit-card-statement-day").value);
      const recordDay = Number(document.getElementById("credit-card-record-day").value);
      const paymentDay = Number(document.getElementById("credit-card-payment-day").value);
      if (!cardName || !paymentAssetId || ![statementDay, recordDay, paymentDay].every((day) => Number.isInteger(day) && day >= 1 && day <= 28)) {
        return alert("请填写信用卡名称、付款资产账户，以及 1 至 28 日之间的日期。");
      }
      financeData.creditCard = { ...card, setting: { cardName, country: "taiwan", statementDay, recordDay, paymentDay, paymentAssetId } };
      creditCardSettingsEditing = false;
      saveRegions();
      renderAll();
    });
    return;
  }

  const paymentAsset = assets.find((asset) => asset.id === card.setting.paymentAssetId);
  const currentBill = card.bills.find((bill) => bill.statementMonth === selectedMonth);
  const linkedPaymentAsset = currentBill && assets.find((asset) => asset.id === currentBill.paymentAssetId);
  const needsPaymentAccount = currentBill?.status === "open" && !linkedPaymentAsset;
  const billAccountPicker = needsPaymentAccount
    ? `<div class="credit-card-form">${paymentAssetPicker("credit-card-pay-account", assets)}</div>` : "";
  const registrationAccountPicker = !currentBill && !paymentAsset
    ? paymentAssetPicker("credit-card-register-account", assets) : "";
  const openBills = card.bills.filter((bill) => bill.status === "open").sort((first, second) => first.statementMonth.localeCompare(second.statementMonth));
  cardSection.innerHTML = `<div class="credit-card-heading"><div><h3>信用卡账单</h3><p>${escapeHtml(card.setting.cardName)} · 每月 ${card.setting.statementDay} 日结账／${card.setting.recordDay} 日登记／${card.setting.paymentDay} 日付款</p></div><button type="button" id="credit-card-change-settings">设定</button></div>
    <p class="credit-card-payment-account">默认付款账户：${paymentAsset ? escapeHtml(paymentAsset.institution ? `${paymentAsset.institution} ${paymentAsset.name}` : paymentAsset.name) : "未找到付款账户"}</p>
    <section class="credit-card-unbilled" id="credit-card-unbilled"></section>
    ${!currentBill ? `<p class="credit-card-unbilled-hint">登记前请核对银行 App，确认未结账总额已排除刚结账的消费。</p>` : ""}
    ${billAccountPicker}
    ${currentBill ? `<div class="credit-card-bill"><span>${escapeHtml(selectedMonth)} 已结账账单</span><strong>${money("NT$", currentBill.amount)}</strong><b class="${currentBill.status === "paid" ? "credit-card-paid" : "credit-card-open"}">${currentBill.status === "paid" ? "已付款" : "待付款"}</b>${currentBill.status === "open" ? `<button type="button" class="credit-card-pay" data-credit-card-bill-id="${escapeHtml(currentBill.id)}" ${needsPaymentAccount && !assets.length ? "disabled" : ""}>标记已付款</button>` : ""}</div>` : `<div class="credit-card-form"><input id="credit-card-bill-amount" type="text" inputmode="decimal" data-amount-input placeholder="输入 ${selectedMonth} 已结账账单总额（NT$）">${registrationAccountPicker}<button type="button" id="credit-card-register-bill" ${assets.length ? "" : "disabled"}>登记已结账账单</button></div>`}
    ${openBills.filter((bill) => bill.statementMonth !== selectedMonth).length ? `<div class="credit-card-open-list"><span>其他待付款账单</span>${openBills.filter((bill) => bill.statementMonth !== selectedMonth).map((bill) => `<p>${escapeHtml(bill.statementMonth)} · ${money("NT$", bill.amount)}</p>`).join("")}</div>` : ""}`;

  renderUnbilledBalance(card);
  document.getElementById("credit-card-change-settings").addEventListener("click", () => {
    creditCardSettingsEditing = true;
    renderAll();
  });
  document.getElementById("credit-card-register-bill")?.addEventListener("click", () => {
    const amount = Number(document.getElementById("credit-card-bill-amount").value);
    if (!Number.isFinite(amount) || amount <= 0) return alert("请输入大于 0 的已结账账单金额。");
    if (card.bills.some((bill) => bill.statementMonth === selectedMonth)) return alert("这个月份已经登记过信用卡账单。");
    const paymentAssetId = paymentAsset?.id || document.getElementById("credit-card-register-account")?.value;
    if (!taiwanPaymentAssets().some((asset) => asset.id === paymentAssetId)) return alert("请先选择账单当月的付款账户。");
    const liabilityRecordId = globalThis.crypto.randomUUID();
    regions.taiwan.liabilities.push({ id: liabilityRecordId, name: `${card.setting.cardName} 待付款（${selectedMonth}）`, amount });
    card.bills.push({
      id: globalThis.crypto.randomUUID(), country: "taiwan", statementMonth: selectedMonth, amount, status: "open",
      liabilityRecordId, paymentAssetId, paidAt: null,
    });
    saveRegions();
    renderAll();
    showToast("已登记信用卡账单；未新增损益表支出。");
  });
  const payButton = cardSection.querySelector(".credit-card-pay");
  payButton?.addEventListener("click", () => {
    const assetId = linkedPaymentAsset?.id || document.getElementById("credit-card-pay-account")?.value;
    recordCreditCardPayment(payButton.dataset.creditCardBillId, assetId);
  });
}

function renderAll() {
  closeAmountCalculator(false);
  regions = getCurrentRegions();
  renderMonthPicker();
  renderDashboard();
  renderIncomeOverview();
  renderNetAssetTrend();
  renderAssetLiabilityTrend();
  renderAssetAllocation();
  renderSavingsGoals();
  bindTrendRegionButtons();
  renderRegion("malaysia", regions.malaysia);
  renderRegion("taiwan", regions.taiwan);
  renderCreditCard();
  document.getElementById("malaysia-note").value = regions.malaysia.note || "";
  document.getElementById("taiwan-note").value = regions.taiwan.note || "";
  document.getElementById("malaysia-income-note").value = regions.malaysia.note || "";
  document.getElementById("taiwan-income-note").value = regions.taiwan.note || "";
}

document.getElementById("previous-month").addEventListener("click", () => shiftMonth(-1));
document.getElementById("next-month").addEventListener("click", () => shiftMonth(1));
document.getElementById("copy-previous-assets").addEventListener("click", copyPreviousAssets);
document.getElementById("copy-previous-transactions").addEventListener("click", copyPreviousTransactions);
document.getElementById("month-toggle").addEventListener("click", () => {
  const panel = document.getElementById("month-panel");
  panel.hidden = !panel.hidden;
  document.getElementById("month-toggle").setAttribute("aria-expanded", String(!panel.hidden));
  renderMonthPicker();
});
document.getElementById("previous-year").addEventListener("click", () => {
  pickerYear -= 1;
  renderMonthPicker();
});
document.getElementById("next-year").addEventListener("click", () => {
  pickerYear += 1;
  renderMonthPicker();
});
document.getElementById("month-today").addEventListener("click", () => {
  const today = new Date();
  selectMonth(monthKey(today.getFullYear(), today.getMonth() + 1));
  closeMonthPanel();
});
document.getElementById("month-current").addEventListener("click", () => {
  const today = new Date();
  selectMonth(monthKey(today.getFullYear(), today.getMonth() + 1));
  closeMonthPanel();
});

document.getElementById("download-backup").addEventListener("click", downloadBackup);
document.getElementById("download-excel-template").addEventListener("click", downloadExcelTemplate);
document.getElementById("import-excel").addEventListener("click", () => {
  document.getElementById("excel-import-file").click();
});
document.getElementById("excel-import-file").addEventListener("change", (event) => {
  const [file] = event.target.files;
  if (file) importExcel(file);
  event.target.value = "";
});
document.getElementById("export-excel").addEventListener("click", exportExcel);
document.getElementById("restore-backup").addEventListener("click", () => {
  document.getElementById("backup-file").click();
});
document.getElementById("backup-file").addEventListener("change", (event) => {
  const [file] = event.target.files;
  if (file) {
    restoreBackup(file);
  }
  event.target.value = "";
});

function setActiveTab(tab) {
  document.body.dataset.activeTab = tab;
  try { localStorage.setItem("personal-finance-web-active-tab", tab); } catch {}
  document.querySelectorAll(".tab-button").forEach((button) => {
    const isActive = button.dataset.tab === tab;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
}

function setTheme(theme) {
  const isDarkMode = theme === "dark";
  document.body.classList.toggle("dark-mode", isDarkMode);
  document.getElementById("theme-toggle").textContent = isDarkMode ? "☀ 浅色模式" : "☾ 深色模式";
  try {
    localStorage.setItem("personal-finance-web-theme", theme);
  } catch {
    // 浏览器不允许本机储存时，仍可在当前画面切换颜色。
  }
}

function loadTheme() {
  try {
    return localStorage.getItem("personal-finance-web-theme") || "light";
  } catch {
    return "light";
  }
}

function loadActiveTab() {
  try {
    return localStorage.getItem("personal-finance-web-active-tab") || "assets";
  } catch {
    return "assets";
  }
}

document.querySelectorAll(".tab-button").forEach((button) => {
  button.addEventListener("click", () => setActiveTab(button.dataset.tab));
});

document.getElementById("theme-toggle").addEventListener("click", () => {
  setTheme(document.body.classList.contains("dark-mode") ? "light" : "dark");
});

setupAmountCalculator();
renderAll();
let lastTaipeiMonth = getTaipeiMonth();
function refreshAfterTaipeiMonthChange() {
  const currentMonth = getTaipeiMonth();
  if (currentMonth === lastTaipeiMonth) return;
  lastTaipeiMonth = currentMonth;
  renderAll();
}
document.addEventListener("visibilitychange", refreshAfterTaipeiMonthChange);
setInterval(refreshAfterTaipeiMonthChange, 60_000);
setActiveTab(loadActiveTab());
setTheme(loadTheme());
setupAssetForm("malaysia", regions.malaysia);
setupAssetForm("taiwan", regions.taiwan);
setupAssetPanel("malaysia");
setupAssetPanel("taiwan");
setupTransactionForm("malaysia", regions.malaysia);
setupTransactionForm("taiwan", regions.taiwan);
setupTransactionPanel("malaysia");
setupTransactionPanel("taiwan");
setupLiabilityForm("malaysia", regions.malaysia);
setupLiabilityForm("taiwan", regions.taiwan);
setupLiabilityPanel("malaysia");
setupLiabilityPanel("taiwan");
setupNoteForm("malaysia");
setupNoteForm("taiwan");
setupNoteForm("malaysia", "income");
setupNoteForm("taiwan", "income");
setupAuth();
setupCloudImport();
refreshAccount();
