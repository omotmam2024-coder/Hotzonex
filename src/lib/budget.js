// Monthly budget maths, following the "Hotzonex Expense Tracker" workbook.
//
//   Area profit   = sales − feeding − other daily expenses − monthly expenses
//                   (monthly expenses = the area's own + its share of Shared)
//   Business profit = profit of every site together
//   Money left at month end = business profit − Household costs
import { LOCATIONS } from "./locations";
import { nv, statement } from "./ledger";

export const AREAS = [
  { id: "gorom", label: "Gorom" },
  { id: "jebel_iraq", label: "Jebel Iraq" },
];
export const AREA_LABEL = Object.fromEntries(AREAS.map((a) => [a.id, a.label]));

export const CHARGED_TO = [
  ["gorom", "Gorom"],
  ["jebel_iraq", "Jebel Iraq"],
  ["shared", "Shared (both areas)"],
  ["household", "Household (family)"],
];
export const CHARGED_LABEL = Object.fromEntries(CHARGED_TO);

export const EXPENSE_CATEGORIES = [
  "Food", "School fees", "Christmas", "Staff salaries", "Rent", "Transport", "Medical", "Family support", "Other",
];

export const BUDGET_DEFAULTS = {
  food_monthly: 800000, food_gorom_share: 50, school_fees_term: 800000, school_terms: 3, shared_gorom_share: 50,
};

// Lines worked out from the budget settings, like the workbook's pre-filled rows.
export function autoLines(settings) {
  const s = { ...BUDGET_DEFAULTS, ...settings };
  const food = nv(s.food_monthly);
  const goromFood = Math.round((food * nv(s.food_gorom_share)) / 100);
  const schoolMonth = Math.round((nv(s.school_fees_term) * nv(s.school_terms)) / 12);
  return [
    { key: "auto-food-gorom", auto: true, category: "Food", description: "Gorom site portion of food stuff", charged_to: "gorom", amount: goromFood },
    { key: "auto-food-home", auto: true, category: "Food", description: "Juba home portion of food stuff", charged_to: "household", amount: food - goromFood },
    { key: "auto-school", auto: true, category: "School fees", description: `Monthly set-aside (${fmtPlain(s.school_fees_term)} a term × ${nv(s.school_terms)} terms ÷ 12)`, charged_to: "household", amount: schoolMonth },
  ].filter((l) => l.amount > 0);
}
const fmtPlain = (n) => Math.round(nv(n)).toLocaleString("en-US");

// ledger: { daily, purchases, usd } for the whole month, all sites.
// lines: auto lines + entered monthly expenses.
export function monthSummary(ledger, lines, settings) {
  const sharedGorom = nv({ ...BUDGET_DEFAULTS, ...settings }.shared_gorom_share) / 100;
  const sumTo = (to) => lines.filter((l) => l.charged_to === to).reduce((s, l) => s + nv(l.amount), 0);
  const shared = sumTo("shared");
  const household = sumTo("household");

  const areaOf = Object.fromEntries(LOCATIONS.map((l) => [l.id, l.area]));
  const pick = (test) => ({
    daily: ledger.daily.filter((r) => test(areaOf[r.location])),
    purchases: ledger.purchases.filter((r) => test(areaOf[r.location])),
  });
  const column = (id, label, part, monthly) => {
    const st = statement(part);
    const feeding = st.costs.feeding;
    const otherDaily = st.running - feeding + st.purchases;
    const total = feeding + otherDaily + monthly;
    const profit = st.income - total;
    return { id, label, sales: st.income, feeding, otherDaily, monthly, total, profit, margin: st.income > 0 ? (profit / st.income) * 100 : null };
  };

  const cols = [
    column("gorom", "Gorom", pick((a) => a === "gorom"), sumTo("gorom") + shared * sharedGorom),
    column("jebel_iraq", "Jebel Iraq", pick((a) => a === "jebel_iraq"), sumTo("jebel_iraq") + shared * (1 - sharedGorom)),
  ];
  // Sites not yet put in an area still count in the business total.
  const loose = pick((a) => !a);
  if (loose.daily.length || loose.purchases.length) cols.push(column("none", "Other sites", loose, 0));
  const both = cols.reduce((t, c) => {
    for (const k of ["sales", "feeding", "otherDaily", "monthly", "total", "profit"]) t[k] += c[k];
    return t;
  }, { id: "all", label: "Both areas", sales: 0, feeding: 0, otherDaily: 0, monthly: 0, total: 0, profit: 0 });
  both.margin = both.sales > 0 ? (both.profit / both.sales) * 100 : null;
  if (cols.some((c) => c.id === "none")) both.label = "All sites";

  const byLocation = LOCATIONS.map((l) => {
    const sales = ledger.daily.filter((r) => r.location === l.id).reduce((s, r) => s + nv(r.income), 0);
    return { id: l.id, label: l.label, area: l.area, sales, pct: both.sales > 0 ? (sales / both.sales) * 100 : 0 };
  });

  return { cols, both, household, shared, moneyLeft: both.profit - household, byLocation };
}
