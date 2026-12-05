import { useEffect, useMemo, useState } from "react";
import {
  deleteMonthlyExpense, fetchBudgetSettings, fetchLedger, fetchMonthlyExpenses,
  saveBudgetSettings, saveMonthlyExpense, saveSiteArea,
} from "../lib/api";
import { ALL_SITES, LOC, LOCATIONS, can, siteColor } from "../lib/locations";
import { START_DATE, daysInMonth, monthTitle, today as getToday } from "../lib/dates";
import { fmt, nv } from "../lib/ledger";
import { AREAS, AREA_LABEL, BUDGET_DEFAULTS, CHARGED_LABEL, CHARGED_TO, EXPENSE_CATEGORIES, autoLines, monthSummary } from "../lib/budget";
import { Banner, DeleteButton, Field, Icon, Loading, Stepper } from "../components/ui";

const pct = (p) => (p == null ? "–" : `${p < 0 ? "−" : ""}${Math.abs(p).toFixed(0)}%`);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const friendly = (msg) => (/monthly_expenses|schema cache|does not exist/i.test(msg)
  ? "The monthly budget isn't set up in the database yet. In Supabase → SQL Editor, run supabase/migrations/006_monthly_budget.sql, then refresh."
  : msg);

export default function Monthly({ profile, reloadKey, notify }) {
  const [month, setMonth] = useState(() => { const t = getToday(); return new Date(t.getFullYear(), t.getMonth(), 1); });
  const [result, setResult] = useState({ key: null, data: null, error: "" });
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState(null);
  const canEdit = can(profile, "canAdjust");
  const isAdmin = can(profile, "canManageUsers");

  const y = month.getFullYear(), m = month.getMonth();
  const reqKey = `${y}-${m}|${reloadKey}|${version}`;
  useEffect(() => {
    let live = true;
    const to = new Date(y, m, daysInMonth(m, y));
    Promise.all([fetchLedger(ALL_SITES, new Date(y, m, 1), to), fetchMonthlyExpenses(y, m + 1), fetchBudgetSettings()])
      .then(([ledger, expenses, settings]) => live && setResult({ key: reqKey, data: { ledger, expenses, settings }, error: "" }))
      .catch((e) => live && setResult({ key: reqKey, data: null, error: friendly(e.message) }));
    return () => { live = false; };
  }, [y, m, reqKey]);
  const data = result.key === reqKey ? result.data : null;
  const error = result.key === reqKey ? result.error : "";

  const settings = useMemo(() => ({ ...BUDGET_DEFAULTS, ...(data?.settings ?? {}) }), [data]);
  const lines = useMemo(() => (data ? [...autoLines(settings), ...data.expenses.map((e) => ({ ...e, key: `e${e.id}` }))] : []), [data, settings]);
  const sum = useMemo(() => (data ? monthSummary(data.ledger, lines, settings) : null), [data, lines, settings]);

  const t = getToday();
  const atLatest = y > t.getFullYear() || (y === t.getFullYear() && m >= t.getMonth());
  const atFirst = month <= START_DATE;
  const done = (msg) => { setEditing(null); notify(msg); setVersion((v) => v + 1); };
  const goto = (step) => { setEditing(null); setMonth(new Date(y, m + step, 1)); };

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1>Monthly budget</h1>
          <p>Profit for Gorom and Jebel Iraq after every cost, then what's left once the family's costs are paid.</p>
        </div>
        <Stepper title={monthTitle(month)} onPrev={() => goto(-1)} onNext={() => goto(1)} prevDisabled={atFirst} nextDisabled={atLatest}
          prevLabel="Previous month" nextLabel="Next month" />
      </div>
      <Banner>{error}</Banner>

      {!sum ? (!error && <Loading label="Loading the month…" />) : (
        <>
          <div className="kpis">
            <Card label="Sales" icon="wifi" color="var(--brand)" value={fmt(sum.both.sales)} sub="Both areas, from Hotzonex Cloud" />
            <Card label="Business profit" icon="trend" color={sum.both.profit < 0 ? "var(--red)" : "var(--green)"} value={fmt(sum.both.profit)}
              sub={`Profit margin ${pct(sum.both.margin)}`} />
            <Card label="Household costs" icon="cart" color="var(--orange)" value={fmt(sum.household)} sub="Family costs, paid from profit" />
            <Card label="Money left at month end" icon="cash" color={sum.moneyLeft < 0 ? "var(--red)" : "var(--green)"} value={fmt(sum.moneyLeft)}
              sub="Business profit − household costs" />
          </div>

          <section className="panel" aria-labelledby="area-h">
            <div className="panel-head">
              <h2 id="area-h">Profit by area</h2>
              <span className="soft">SSP</span>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Item</th>{sum.cols.map((c) => <th key={c.id} className="r">{c.label}</th>)}<th className="r">{sum.both.label}</th></tr></thead>
                <tbody>
                  <Row label="WiFi sales" k="sales" sum={sum} />
                  <Row label="Daily feeding" k="feeding" sum={sum} />
                  <Row label="Other daily expenses" hint="Starlink, power, wages and purchases" k="otherDaily" sum={sum} />
                  <Row label="Monthly expenses" hint={sum.shared > 0 ? `Includes a share of ${fmt(sum.shared)} shared costs` : "This area's own, plus its share of Shared"} k="monthly" sum={sum} />
                  <Row label="Total expenses" k="total" sum={sum} strong />
                </tbody>
                <tfoot>
                  <tr>
                    <td>Profit</td>
                    {[...sum.cols, sum.both].map((c) => <td key={c.id} className={`r ${c.profit < 0 ? "red" : "green"}`}>{fmt(c.profit)}</td>)}
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 500 }}>Profit margin</td>
                    {[...sum.cols, sum.both].map((c) => <td key={c.id} className="r" style={{ fontWeight: 500 }}>{pct(c.margin)}</td>)}
                  </tr>
                </tfoot>
              </table>
            </div>
            <table className="ledger" style={{ marginTop: 18 }}>
              <tbody>
                <tr><td>Business profit (all sites)</td><td>{fmt(sum.both.profit)}</td></tr>
                <tr><td>Less household (family) costs</td><td>−{fmt(sum.household)}</td></tr>
                <tr className="total"><td>Money left at month end</td><td className={sum.moneyLeft < 0 ? "red" : "green"}>{fmt(sum.moneyLeft)}</td></tr>
              </tbody>
            </table>
            {sum.cols.some((c) => c.id === "none") && (
              <p className="soft" style={{ marginTop: 12, fontSize: 13 }}>Some sites aren't in an area yet, so they're shown as "Other sites". The admin can choose their area under Budget settings below.</p>
            )}
          </section>

          <div className="grid-2">
            <section className="panel" aria-labelledby="exp-h">
              <div className="panel-head">
                <h2 id="exp-h">Monthly expenses</h2>
                <span className="soft">{fmt(lines.reduce((s, l) => s + nv(l.amount), 0))} SSP</span>
              </div>
              {lines.length === 0 ? <div className="empty"><p>No monthly expenses for {monthTitle(month)} yet.</p></div> : (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Expense</th><th>Charged to</th><th className="r">Amount</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
                    <tbody>
                      {lines.map((l) => (
                        <tr key={l.key} className={editing?.id && editing.id === l.id ? "is-editing" : ""}>
                          <td style={{ whiteSpace: "normal", minWidth: 200 }}>
                            <strong style={{ fontWeight: 600 }}>{l.category}</strong>
                            {l.description ? <span className="soft"> – {l.description}</span> : null}
                            {(l.paid_on || l.notes) && (
                              <span className="soft" style={{ display: "block", fontSize: 12 }}>
                                {l.paid_on ? `Paid ${new Date(`${l.paid_on}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}
                                {l.paid_on && l.notes ? " · " : ""}{l.notes}
                              </span>
                            )}
                          </td>
                          <td>{CHARGED_LABEL[l.charged_to]}</td>
                          <td className="r">{fmt(l.amount)}</td>
                          <td>
                            {l.auto ? <span className="soft" style={{ fontSize: 12 }}>From budget settings</span> : (
                              <div className="row-actions">
                                {canEdit && <button type="button" className="btn quiet small" onClick={() => setEditing(l)}>Edit</button>}
                                {isAdmin && <DeleteButton onDelete={async () => {
                                  try { await deleteMonthlyExpense(l.id); done("Expense deleted"); }
                                  catch (e) { setResult((r) => ({ ...r, error: e.message })); }
                                }} />}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="soft" style={{ marginTop: 12, fontSize: 13 }}>
                Starlink and anything entered in Hotzonex Cloud (power, feeding, salaries, purchases) are already counted in
                the daily figures. Don't add them here too, or they'll be counted twice.
              </p>
            </section>

            {canEdit && (
              <ExpenseForm key={editing?.id ?? `new-${y}-${m}`} editing={editing} year={y} month={m + 1}
                onDone={done} onCancel={() => setEditing(null)} />
            )}
          </div>

          <section className="panel" aria-labelledby="loc-h">
            <div className="panel-head"><h2 id="loc-h">Sales by location</h2></div>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Location</th><th>Area</th><th className="r">Sales</th><th className="r">% of total</th></tr></thead>
                <tbody>
                  {sum.byLocation.map((l) => (
                    <tr key={l.id}>
                      <td><span className="dot" style={{ background: siteColor(LOC[l.id]), display: "inline-block", marginRight: 8 }} />{l.label}</td>
                      <td>{AREA_LABEL[l.area] ?? <span className="soft">Not set</span>}</td>
                      <td className="r">{fmt(l.sales)}</td>
                      <td className="r">{sum.both.sales > 0 ? `${l.pct.toFixed(1)}%` : "–"}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td>Total</td><td /><td className="r">{fmt(sum.both.sales)}</td><td className="r">{sum.both.sales > 0 ? "100%" : "–"}</td></tr></tfoot>
              </table>
            </div>
          </section>

          <BudgetSettings settings={settings} isAdmin={isAdmin} onSaved={done} />
        </>
      )}
    </div>
  );
}

function Row({ label, hint, k, sum, strong }) {
  return (
    <tr>
      <td style={{ whiteSpace: "normal", fontWeight: strong ? 700 : undefined }}>
        {label}{hint && <span className="soft" style={{ display: "block", fontSize: 12, fontWeight: 400 }}>{hint}</span>}
      </td>
      {[...sum.cols, sum.both].map((c) => <td key={c.id} className="r" style={strong ? { fontWeight: 700 } : undefined}>{fmt(c[k])}</td>)}
    </tr>
  );
}

function Card({ label, icon, color, value, sub }) {
  return (
    <div className="kpi" style={{ "--kpi": color }}>
      <div className="kpi-top"><span className="kpi-label">{label}</span><span className="kpi-icon" aria-hidden="true"><Icon name={icon} size={17} /></span></div>
      <div className="kpi-value">{value}<small>SSP</small></div>
      <div className="kpi-sub">{sub}</div>
    </div>
  );
}

function MoneyInput({ id, value, onChange, disabled, max }) {
  return (
    <input id={id} inputMode="numeric" autoComplete="off" placeholder="0" disabled={disabled}
      value={value === "" ? "" : Number(value).toLocaleString("en-US")}
      onChange={(e) => {
        const digits = e.target.value.replace(/[^\d]/g, "");
        if (digits === "") return onChange("");
        onChange(String(max != null ? Math.min(Number(digits), max) : Number(digits)));
      }} />
  );
}

function ExpenseForm({ editing, year, month, onDone, onCancel }) {
  const [f, setF] = useState(() => editing
    ? { category: editing.category, description: editing.description ?? "", charged_to: editing.charged_to, amount: String(nv(editing.amount)), paid_on: editing.paid_on ?? "", notes: editing.notes ?? "" }
    : { category: EXPENSE_CATEGORIES[0], description: "", charged_to: "gorom", amount: "", paid_on: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const first = iso(new Date(year, month - 1, 1)), last = iso(new Date(year, month - 1, daysInMonth(month - 1, year)));
  const categories = EXPENSE_CATEGORIES.includes(f.category) ? EXPENSE_CATEGORIES : [f.category, ...EXPENSE_CATEGORIES];

  async function save(e) {
    e.preventDefault();
    if (nv(f.amount) <= 0) return setError("Enter the amount in SSP.");
    setBusy(true); setError("");
    try {
      await saveMonthlyExpense({
        year, month, category: f.category, description: f.description.trim(), charged_to: f.charged_to,
        amount: nv(f.amount), paid_on: f.paid_on || null, notes: f.notes.trim() || null,
      }, editing?.id);
      onDone(editing ? "Expense updated" : `Saved: ${fmt(nv(f.amount))} SSP for ${f.category.toLowerCase()}`);
    } catch (err) { setError(friendly(err.message)); setBusy(false); }
  }

  return (
    <form className="panel" onSubmit={save}>
      <h2 style={{ marginBottom: 4 }}>{editing ? "Change this expense" : "Add a monthly expense"}</h2>
      <p className="soft" style={{ marginBottom: 14, fontSize: 13 }}>
        Shared costs are split between Gorom and Jebel Iraq. Household costs come off after business profit.
      </p>
      <div className="fields">
        <div className="fields two">
          <Field label="Category">{(id) => (
            <select id={id} value={f.category} onChange={(e) => set("category")(e.target.value)}>
              {categories.map((c) => <option key={c}>{c}</option>)}
            </select>)}</Field>
          <Field label="Charged to">{(id) => (
            <select id={id} value={f.charged_to} onChange={(e) => set("charged_to")(e.target.value)}>
              {CHARGED_TO.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>)}</Field>
          <Field label="Amount (SSP)">{(id) => <MoneyInput id={id} value={f.amount} onChange={set("amount")} />}</Field>
          <Field label="Date paid (optional)">{(id) => <input id={id} type="date" min={first} max={last} value={f.paid_on} onChange={(e) => set("paid_on")(e.target.value)} />}</Field>
        </div>
        <Field label="Description (optional)">{(id) => <input id={id} value={f.description} placeholder="e.g. Office rent, Jebel Iraq" onChange={(e) => set("description")(e.target.value)} />}</Field>
        <Field label="Notes (optional)">{(id) => <input id={id} value={f.notes} onChange={(e) => set("notes")(e.target.value)} />}</Field>
      </div>
      <Banner>{error}</Banner>
      <div className="actions">
        <button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : editing ? "Update expense" : "Save expense"}</button>
        {editing && <button className="btn quiet" type="button" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

function BudgetSettings({ settings, isAdmin, onSaved }) {
  const [f, setF] = useState(() => Object.fromEntries(Object.keys(BUDGET_DEFAULTS).map((k) => [k, String(nv(settings[k]))])));
  const [areas, setAreas] = useState(() => Object.fromEntries(LOCATIONS.map((l) => [l.id, l.area ?? ""])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const school = Math.round((nv(f.school_fees_term) * nv(f.school_terms)) / 12);
  const goromFood = Math.round((nv(f.food_monthly) * nv(f.food_gorom_share)) / 100);

  async function save(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      await saveBudgetSettings(f);
      for (const l of LOCATIONS) {
        if ((l.area ?? "") !== areas[l.id]) {
          await saveSiteArea(l.id, areas[l.id]);
          l.area = areas[l.id] || null; // LOCATIONS is shared by every screen
        }
      }
      setBusy(false);
      onSaved("Budget settings saved");
    } catch (err) { setError(friendly(err.message)); setBusy(false); }
  }

  return (
    <form className="panel" onSubmit={save} aria-labelledby="set-h">
      <div className="panel-head">
        <h2 id="set-h">Budget settings</h2>
        {!isAdmin && <span className="soft">Only the admin can change these</span>}
      </div>
      <div className="fields">
        <div className="fields two" style={{ alignItems: "start" }}>
          <Field label="Food stuff for Gorom and Juba, a month (SSP)">{(id) => <MoneyInput id={id} disabled={!isAdmin} value={f.food_monthly} onChange={set("food_monthly")} />}</Field>
          <Field label="Share of food charged to Gorom (%)" hint={`${fmt(goromFood)} to Gorom, ${fmt(nv(f.food_monthly) - goromFood)} to the Juba home (household)`}>
            {(id) => <MoneyInput id={id} disabled={!isAdmin} max={100} value={f.food_gorom_share} onChange={set("food_gorom_share")} />}</Field>
          <Field label="School fees, a term (SSP)">{(id) => <MoneyInput id={id} disabled={!isAdmin} value={f.school_fees_term} onChange={set("school_fees_term")} />}</Field>
          <Field label="School terms a year" hint={`Sets aside ${fmt(school)} SSP every month`}>
            {(id) => <MoneyInput id={id} disabled={!isAdmin} max={12} value={f.school_terms} onChange={set("school_terms")} />}</Field>
          <Field label="Share of Shared costs charged to Gorom (%)" hint={`The other ${100 - Math.min(100, nv(f.shared_gorom_share))}% goes to Jebel Iraq`}>
            {(id) => <MoneyInput id={id} disabled={!isAdmin} max={100} value={f.shared_gorom_share} onChange={set("shared_gorom_share")} />}</Field>
        </div>
      </div>

      <h3 style={{ margin: "20px 0 10px", fontSize: 15 }}>Which area each site belongs to</h3>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Site</th><th>Area</th></tr></thead>
          <tbody>
            {LOCATIONS.map((l) => (
              <tr key={l.id}>
                <td><span className="dot" style={{ background: siteColor(l), display: "inline-block", marginRight: 8 }} />{l.label}</td>
                <td>
                  <label className="visually-hidden" htmlFor={`area-${l.id}`}>Area for {l.label}</label>
                  <select id={`area-${l.id}`} className="mini-select" disabled={!isAdmin} value={areas[l.id]}
                    onChange={(e) => setAreas((a) => ({ ...a, [l.id]: e.target.value }))}>
                    <option value="">Not set</option>
                    {AREAS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="soft" style={{ marginTop: 12, fontSize: 13 }}>
        Daily feeding is set per site under Automation → Fixed daily costs (for example 90,000 a day at HQ and 85,000 at
        the Sub-Office; Gorom's 85,000 split across Home Office, Main Office and Lologo One).
      </p>
      <Banner>{error}</Banner>
      {isAdmin && (
        <div className="actions">
          <button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : "Save budget settings"}</button>
        </div>
      )}
    </form>
  );
}
