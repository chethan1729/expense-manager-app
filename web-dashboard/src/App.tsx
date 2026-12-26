import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  Activity, ArrowDownRight, ArrowLeft, ArrowUpRight, Banknote, Bitcoin, Building2, Calendar, CalendarDays,
  AlertTriangle, ArrowRight, ChartLine, Check, ChevronDown, ChevronLeft, ChevronRight, CircleDollarSign, Coins,
  ExternalLink, Eye, FileText, FolderOpen, Gem, HandCoins, HeartPulse, Landmark, Layers, LayoutGrid, List,
  Lock, LockKeyhole, LogOut, MapPin, Phone, PiggyBank, PieChart as PieIcon, RefreshCw,
  ShieldCheck, Target, TrendingDown, TrendingUp, UserRound, UsersRound, Wallet, X, AlertCircle,
} from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie,
  PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { INDIA_MAP, US_MAP } from "./countryMaps";

type AnyRecord = Record<string, any>;
type Snapshot = {
  preferences?: Record<string, any>;
  localStorage?: Record<string, any>;
  syncedAt?: string;
};
type Section = { id: string; name: string; budget?: number; expenses?: AnyRecord[]; investmentItems?: AnyRecord[] };
type Transaction = { id: string; date: string; fundId: string; amount: number; description?: string; paymentMode?: string };

type View = "Overview" | "Spending" | "Investments" | "Goals" | "Debts" | "Properties" | "Insurance" | "Profile" | "Availability" | "Savings" | "Assets";
const NAVIGATION: { name: View; icon: typeof Activity; label: string }[] = [
  { name: "Overview", icon: Activity, label: "Overview" },
  { name: "Spending", icon: Wallet, label: "Spending" },
  { name: "Investments", icon: TrendingUp, label: "Investments" },
  { name: "Savings", icon: PiggyBank, label: "Savings (FD/PF)" },
  { name: "Goals", icon: Target, label: "Goals" },
  { name: "Debts", icon: Landmark, label: "Debts & Loans" },
  { name: "Properties", icon: Building2, label: "Properties" },
  { name: "Insurance", icon: HeartPulse, label: "Insurance" },
  { name: "Profile", icon: UserRound, label: "Profile" },
  { name: "Availability", icon: PieIcon, label: "Availability" },
  { name: "Assets", icon: CircleDollarSign, label: "Assets" },
];

const CHART_COLORS = ["#1f8068", "#e4ad55", "#5c91bd", "#d98062", "#8c78b4", "#55a8a0", "#cf7187", "#4f98ca", "#a267ac"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const SNAPSHOT_TABLE = "expense_manager_snapshots";
const SNAPSHOT_KEY = "full_snapshot";
const MONTHLY_DATA_KEY = "expense-manager-monthly-v1";
const TRANSACTIONS_KEY = "expense-manager-transactions-v1";
const BALANCE_TRACKING_FUNDS = ["hobby-fund", "loan-fund", "wishlist-fund", "learning-fund", "emergency-fund", "saving-fund"];

const currency = (value: number) => `₹${Math.round(Number(value) || 0).toLocaleString("en-IN")}`;
const percent = (value: number) => `${Math.round(Number(value) || 0)}%`;

function getData<T>(preferences: Record<string, any>, key: string, localStorageData: Record<string, any>, localKey?: string): T {
  return (preferences[key] ?? (localKey ? localStorageData[localKey] : undefined) ?? {}) as T;
}

function formatMonth(monthKey: string) {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

function formatMonthShort(monthKey: string) {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [year, month] = monthKey.split("-").map(Number);
  return `${MONTHS[month - 1]} ${year}`;
}

function formatMonthAxis(monthKey: string) {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [year, month] = monthKey.split("-").map(Number);
  return `${MONTHS[month - 1]} '${String(year).slice(2)}`;
}

function monthKeyFromDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function addMonths(monthKey: string, count: number) {
  const [year, month] = monthKey.split("-").map(Number);
  return monthKeyFromDate(new Date(year, month - 1 + count, 1));
}

function monthsBetween(startKey: string, endKey: string) {
  const [startYear, startMonth] = startKey.split("-").map(Number);
  const [endYear, endMonth] = endKey.split("-").map(Number);
  return (endYear - startYear) * 12 + (endMonth - startMonth);
}

function compactCurrency(value: number) {
  const amount = Number(value) || 0;
  if (Math.abs(amount) >= 10000000) return `₹${(amount / 10000000).toFixed(1)}Cr`;
  if (Math.abs(amount) >= 100000) return `₹${(amount / 100000).toFixed(1)}L`;
  if (Math.abs(amount) >= 1000) return `₹${(amount / 1000).toFixed(0)}k`;
  return `₹${Math.round(amount)}`;
}

function getGoalStatus(goal: AnyRecord) {
  if (goal.progress >= 100) return { label: "Achieved", hex: "#10b981", tagClass: "status-achieved" };
  if (goal.monthsLeft <= 0) return { label: "Overdue", hex: "#ef4444", tagClass: "status-overdue" };
  if (goal.progress >= 60) return { label: "On Track", hex: "#10b981", tagClass: "status-ontrack" };
  if (goal.progress >= 30) return { label: "Behind", hex: "#f59e0b", tagClass: "status-behind" };
  return { label: "At Risk", hex: "#f97316", tagClass: "status-atrisk" };
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem("expense-dashboard-access-code") || "");
  const [tokenInput, setTokenInput] = useState("");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [view, setView] = useState<View>("Overview");
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState("");

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  const configured = Boolean(supabaseUrl && supabaseAnonKey);

  const connectAndLoad = useCallback(async (accessCode: string) => {
    if (!configured) {
      setError("The dashboard is not configured with Supabase yet.");
      return;
    }
    if (!accessCode.trim()) {
      setError("Enter the website access code from the app's Backup & Restore page.");
      return;
    }

    setLoading(true);
    setError("");
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { "x-expense-view-token": accessCode.trim() } },
    });
    const { data, error: queryError } = await supabase
      .from(SNAPSHOT_TABLE)
      .select("payload, updated_at")
      .eq("snapshot_key", SNAPSHOT_KEY)
      .maybeSingle();

    if (queryError || !data?.payload) {
      setError(queryError
        ? `Supabase lookup failed (${queryError.code || "unknown"}): ${queryError.message}`
        : "No snapshot is available for this access code yet. Open the app's Backup & Restore page and tap Sync now.");
      setLoading(false);
      return;
    }

    localStorage.setItem("expense-dashboard-access-code", accessCode.trim());
    setToken(accessCode.trim());
    setClient(supabase);
    setSnapshot(data.payload as Snapshot);
    setLastUpdated(data.updated_at || data.payload.syncedAt || "");
    setLoading(false);
  }, [configured, supabaseAnonKey, supabaseUrl]);

  useEffect(() => {
    if (token && configured) void connectAndLoad(token);
  }, [token, configured, connectAndLoad]);

  useEffect(() => {
    if (!client || !token) return;
    const refreshTimer = window.setInterval(() => void connectAndLoad(token), 60000);
    return () => window.clearInterval(refreshTimer);
  }, [client, token, connectAndLoad]);

  const disconnect = () => {
    localStorage.removeItem("expense-dashboard-access-code");
    setToken("");
    setTokenInput("");
    setClient(null);
    setSnapshot(null);
    setLastUpdated("");
    setError("");
  };

  if (!snapshot) {
    return (
      <main className="connect-shell">
        <section className="connect-panel">
          <div className="brand-mark"><Wallet size={22} /></div>
          <p className="eyebrow">PRIVATE FINANCE VIEW</p>
          <h1>Your money,<br /><em>in clear view.</em></h1>
          <p className="connect-copy">Connect to your Expense Manager snapshot to view your budgets, spending, investments, loans, and goals. This website is read-only.</p>
          {!configured ? (
            <div className="notice notice-warning">Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel project settings to enable the viewer.</div>
          ) : (
            <form onSubmit={(event) => { event.preventDefault(); void connectAndLoad(tokenInput); }} className="connect-form">
              <label htmlFor="access-code">Website access code</label>
              <input id="access-code" type="password" autoComplete="current-password" value={tokenInput} onChange={(event) => setTokenInput(event.target.value)} placeholder="Paste your private sync code" />
              {error && <p className="form-error">{error}</p>}
              <button type="submit" disabled={loading}>{loading ? <><RefreshCw size={16} className="spin" /> Connecting…</> : "Open my dashboard"}</button>
              <p className="privacy-note"><LockKeyhole size={13} /> The access code is stored only in this browser.</p>
            </form>
          )}
          <div className="connect-foot"><ShieldCheck size={15} /> Private snapshot · View only · No edits or deletions</div>
        </section>
        <div className="connect-art" aria-hidden="true"><div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" /><div className="art-card"><span>MONTHLY OVERVIEW</span><strong>₹ 1,24,850</strong><div className="art-bars"><i /><i /><i /><i /><i /><i /><i /></div><small>Spending steady this month</small></div><div className="art-note note-top">Budget on track <Check size={14} /></div><div className="art-note note-bottom"><TrendingUp size={15} /> Investments growing</div></div>
      </main>
    );
  }

  return <FinanceDashboard snapshot={snapshot} selectedMonth={selectedMonth} onMonthChange={setSelectedMonth} view={view} onViewChange={setView} lastUpdated={lastUpdated} loading={loading} error={error} onRefresh={() => void connectAndLoad(token)} onDisconnect={disconnect} />;
}

function SosFlowLauncher({ profile, policies }: { profile: AnyRecord; policies: AnyRecord[] }) {
  const [open, setOpen] = useState(false);
  const [activeFlowId, setActiveFlowId] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const flows = Array.isArray(profile?.claimFlows) ? profile.claimFlows : [];
  const activeFlow = flows.find((flow: AnyRecord) => flow.id === activeFlowId);
  const activeStep = activeFlow?.steps?.[stepIndex];
  const policy = policies.find((item) => item.id === activeStep?.insurancePolicyId);

  const getPersonName = (id: string) => {
    if (id === "primary") return profile?.name || "Primary insured";
    return profile?.dependents?.find((dependent: AnyRecord) => dependent.id === id)?.name || "Unknown person";
  };
  const getFlowTitle = (flow: AnyRecord) => flow.eventType?.toLowerCase() === "death"
    ? `Death of ${getPersonName(flow.insuredPersonId)}`
    : `${getPersonName(flow.insuredPersonId)} is ${flow.eventType === "Hospitalization" ? "Hospitalized" : `affected by ${flow.eventType || "an emergency"}`}`;
  const close = () => {
    setOpen(false);
    setActiveFlowId(null);
    setStepIndex(0);
  };

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  return (
    <>
      <button className="sos-launch-button" onClick={() => setOpen(true)} aria-label="Open SOS emergency insurance help">
        <AlertTriangle size={15} /><span>SOS</span>
      </button>
      {open && (
        <div className="sos-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
          <section className="sos-modal" role="dialog" aria-modal="true" aria-labelledby="sos-modal-title">
            <header className="sos-modal-header">
              <div>
                <p className="sos-modal-eyebrow"><AlertTriangle size={13} /> EMERGENCY GUIDE</p>
                <h2 id="sos-modal-title">{activeFlow ? getFlowTitle(activeFlow) : "Insurance help"}</h2>
              </div>
              <button className="sos-close-button" onClick={close} aria-label="Close SOS help"><X size={18} /></button>
            </header>

            {!activeFlow ? (
              flows.length ? (
                <div className="sos-flow-list">
                  <p className="sos-modal-copy">Choose the situation to view its configured steps.</p>
                  {flows.map((flow: AnyRecord) => (
                    <button key={flow.id} className="sos-flow-option" onClick={() => { setActiveFlowId(flow.id); setStepIndex(0); }}>
                      <span><strong>{getFlowTitle(flow)}</strong><small>{flow.steps?.length || 0} insurance {(flow.steps?.length || 0) === 1 ? "step" : "steps"}</small></span>
                      <ArrowRight size={17} />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="sos-empty-state">
                  <ShieldCheck size={28} />
                  <strong>No emergency guides configured</strong>
                  <span>Configure claim flows in the app's Profile section. They will appear here after the next sync.</span>
                </div>
              )
            ) : activeStep ? (
              <div className="sos-journey-content">
                <div className="sos-journey-progress">
                  <span>Step {stepIndex + 1} of {activeFlow.steps.length}</span>
                  <div><i style={{ width: `${((stepIndex + 1) / activeFlow.steps.length) * 100}%` }} /></div>
                </div>
                <article className="sos-policy-card">
                  <div className="sos-policy-heading">
                    <div className="sos-policy-icon"><HeartPulse size={17} /></div>
                    <div><small>{policy?.type || "INSURANCE POLICY"}</small><strong>{policy?.name || "Policy unavailable"}</strong></div>
                  </div>
                  {activeStep.benefit && <div className="sos-selected-benefit"><small>SELECTED BENEFIT</small><strong>{activeStep.benefit}</strong></div>}
                  {activeStep.benefitDescription && <p className="sos-step-copy">{activeStep.benefitDescription}</p>}
                </article>
                {activeStep.description && <p className="sos-step-description">{activeStep.description}</p>}
                <div className="sos-journey-links">
                  {activeStep.linkUrl && <a href={activeStep.linkUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />Open configured link</a>}
                  {policy?.documentsUrl && <a href={policy.documentsUrl} target="_blank" rel="noopener noreferrer"><FileText size={14} />Policy documents</a>}
                  {policy?.appWebsiteUrl && <a href={policy.appWebsiteUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />Insurer app or website</a>}
                  {policy?.phoneNumber && <a href={`tel:${policy.phoneNumber}`}><Phone size={14} />Call {policy.phoneNumber}</a>}
                </div>
                <footer className="sos-journey-footer">
                  <button className="sos-secondary-button" onClick={() => stepIndex > 0 ? setStepIndex((current) => current - 1) : setActiveFlowId(null)}>
                    {stepIndex > 0 ? "Previous step" : "All situations"}
                  </button>
                  {stepIndex < activeFlow.steps.length - 1
                    ? <button className="sos-primary-button" onClick={() => setStepIndex((current) => current + 1)}>Next step <ArrowRight size={14} /></button>
                    : <button className="sos-primary-button" onClick={close}>Finish</button>}
                </footer>
              </div>
            ) : (
              <div className="sos-empty-state"><span>This guide has no steps. Configure it in the app's Profile section.</span><button className="sos-secondary-button" onClick={() => setActiveFlowId(null)}>Back to situations</button></div>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function FinanceDashboard({ snapshot, selectedMonth, onMonthChange, view, onViewChange, lastUpdated, loading, error, onRefresh, onDisconnect }: {
  snapshot: Snapshot;
  selectedMonth: string;
  onMonthChange: (month: string) => void;
  view: View;
  onViewChange: (view: View) => void;
  lastUpdated: string;
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onDisconnect: () => void;
}) {
  const preferences = snapshot.preferences || {};
  const localStore = snapshot.localStorage || {};
  const monthlyData = getData<Record<string, AnyRecord>>(preferences, MONTHLY_DATA_KEY, localStore);
  const transactionsByMonth = getData<Record<string, Transaction[]>>(preferences, TRANSACTIONS_KEY, localStore);
  const properties = getData<AnyRecord[]>(preferences, "expense-manager-properties", localStore);
  const insuranceData = getData<AnyRecord[]>(preferences, "expense-manager-insurance", localStore);
  const insurance = Array.isArray(insuranceData) ? insuranceData : [];
  const profileData = getData<AnyRecord>(preferences, "expense-manager-profile", localStore);
  const profile = profileData && typeof profileData === "object" ? profileData : { name: "", dependents: [] };
  const deposits = getData<AnyRecord>(preferences, "expense-manager-deposits-v1", localStore);
  const goals = getData<AnyRecord[]>(preferences, "expense-manager-goals", localStore);
  const debts = getData<AnyRecord[]>(preferences, "expense-manager-debts", localStore);
  const loans = getData<AnyRecord[]>(preferences, "expense-manager-loans", localStore);
  const investmentPlans = getData<AnyRecord[]>(preferences, "investment-diversification-plans", localStore);
  const metalItems = getData<AnyRecord[]>(preferences, "precious-metals", localStore, "precious-metals");
  const metalRates = getData<AnyRecord>(preferences, "metal-rates", localStore, "metal-rates");
  const netWorthHistoryRaw = getData<AnyRecord[]>(preferences, "net-worth-history", localStore, "net-worth-history");
  // Sanitize net worth history — clamp any spike above 2cr to the last good baseline
  const netWorthHistory = useMemo(() => {
    const SPIKE = 20_000_000;
    const normal = netWorthHistoryRaw.filter((s) => Number(s.netWorth) <= SPIKE);
    if (normal.length === 0) return netWorthHistoryRaw;
    const baseline = normal[normal.length - 1];
    return netWorthHistoryRaw.map((s) =>
      Number(s.netWorth) > SPIKE
        ? { ...s, netWorth: baseline.netWorth, netWorthWithLoans: baseline.netWorthWithLoans }
        : s
    );
  }, [netWorthHistoryRaw]);

  const monthRecord = monthlyData[selectedMonth];
  const sections: Section[] = monthRecord?.sections || [];
  const investmentSection = sections.find((section) => section.id === "investment-fund");
  const wifeInvestmentSection = sections.find((section) => section.id === "wife-investments");
  const monthTransactions = transactionsByMonth[selectedMonth] || [];
  const currentYear = selectedMonth.slice(0, 4);

  const monthlySummary = useMemo(() => {
    const totalSpent = sections.reduce((sum, section) => {
      if (section.id === "wife-investments") return sum;
      if (section.id === "investment-fund") return sum + (section.budget || 0);
      return sum + (section.expenses || []).reduce((subtotal, expense) => subtotal + (expense.spent || 0), 0);
    }, 0);
    const monthlyBudget = monthRecord?.totalBudget || 0;
    return { monthlyBudget, totalSpent, remaining: monthlyBudget - totalSpent };
  }, [monthRecord, sections]);

  const categorySpend = useMemo(() => sections
    .filter((section) => section.id !== "wife-investments")
    .map((section) => ({
      name: section.name.replace(/ Fund$/, ""),
      amount: section.id === "investment-fund"
        ? section.budget || 0
        : (section.expenses || []).reduce((sum, expense) => sum + (expense.spent || 0), 0),
    }))
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount), [sections]);

  const spendingTrend = useMemo(() => Array.from({ length: 12 }, (_, index) => {
    const monthKey = `${currentYear}-${String(index + 1).padStart(2, "0")}`;
    const data = monthlyData[monthKey];
    const monthSections: Section[] = data?.sections || [];
    return {
      month: MONTHS[index],
      spent: monthSections.reduce((sum, section) => section.id === "investment-fund"
        ? sum + (section.budget || 0)
        : section.id === "wife-investments" ? sum : sum + (section.expenses || []).reduce((sub, expense) => sub + (expense.spent || 0), 0), 0),
      budget: data?.totalBudget || 0,
    };
  }), [currentYear, monthlyData]);

  const investmentItems = investmentSection?.investmentItems || [];
  const investments = useMemo(() => investmentItems.map((item) => ({
    id: item.id,
    name: item.name,
    type: item.type || "Other",
    allocated: Number(item.allocated || 0),
    invested: Number(item.invested || 0),
    currentValue: Number(item.currentValue || 0),
    pl: Number(item.currentValue || 0) - Number(item.invested || 0),
    logo: item.logo || "",
    label: item.label || "",
    labelColor: item.labelColor || "bg-primary",
    lockedInAmount: Number(item.lockedInAmount || 0),
    isUS: Boolean(item.isUS),
    investedUSD: Number(item.investedUSD || 0),
    currentValueUSD: Number(item.currentValueUSD || 0),
    usdRate: Number(item.usdRate || 0),
  })), [investmentItems]);

  const wifeInvestments = useMemo(() => (wifeInvestmentSection?.investmentItems || []).map((item) => ({
    id: item.id,
    name: item.name,
    type: item.type || "Other",
    logo: item.logo || "",
  })), [wifeInvestmentSection]);

  const investmentYearData = useMemo(() => Array.from({ length: 12 }, (_, index) => {
    const monthKey = `${currentYear}-${String(index + 1).padStart(2, "0")}`;
    const section = (monthlyData[monthKey]?.sections || []).find((item: Section) => item.id === "investment-fund");
    return { month: MONTHS[index], allocated: Number(section?.budget || 0) };
  }), [currentYear, monthlyData]);

  const fundedGoals = useMemo(() => goals.map((goal) => {
    const funded = (goal.fundingSources || []).reduce((sum: number, funding: AnyRecord) => sum + Number(funding.allocatedAmount || 0), 0);
    const target = Number(goal.targetAmount || 0);
    const progress = target > 0 ? (funded / target) * 100 : 0;
    let monthsLeft = 0;
    if (goal.targetDate) {
      const [tYear, tMonth] = goal.targetDate.split("-").map(Number);
      const now = new Date();
      monthsLeft = (tYear - now.getFullYear()) * 12 + (tMonth - 1 - now.getMonth());
    }
    const remaining = Math.max(0, target - funded);
    const perMonth = monthsLeft > 0 ? remaining / monthsLeft : remaining;

    return {
      ...goal,
      funded,
      target,
      progress,
      monthsLeft,
      remaining,
      perMonth,
      image: goal.image || "",
      subTargets: goal.subTargets || [],
    };
  }), [goals]);

  const totalInvested = investments.reduce((sum, item) => sum + item.currentValue, 0);
  const totalFD = Number(deposits.totalFDAmount || (deposits.fds || []).reduce((sum: number, fd: AnyRecord) => sum + Number(fd.investedAmount || 0), 0));
  const totalEPF = Number(deposits.epf?.totalAccumulated || 0);
  const totalMetals = metalItems.reduce((sum, item) => {
    const rate = Number(item.type === "Gold 22K" ? metalRates.gold22k : item.type === "Gold 24K" ? metalRates.gold24k : item.type === "Silver" ? metalRates.silver : metalRates.platinum || 0);
    return sum + (Number(item.weight || 0) * rate);
  }, 0);

  const currentAssets = properties.filter((property) => !property.loanInProgress).reduce((sum, property) => sum + Number(property.totalSqft || 0) * Number(property.currentRatePerSqft || 0), 0)
    + totalFD
    + totalEPF
    + totalInvested
    + totalMetals;

  const debtTotals = debts.filter((debt) => debt.type === "owe").reduce((sum, debt) => sum + Number(debt.amount || 0), 0)
    + loans.reduce((sum, loan) => sum + Number(loan.totalOutstanding || 0), 0);

  // Availability calculations
  const totalSBBalance = useMemo(() => {
    let total = 0;
    sections.forEach((s) => {
      if (BALANCE_TRACKING_FUNDS.includes(s.id)) {
        (s.expenses || []).forEach((e) => {
          const currentBal = (Number(e.totalAllocated) || 0) - (Number(e.totalSpent) || 0);
          const fdBal = e.isFD ? (Number(e.preExistingFD) || 0) : 0;
          total += (currentBal - fdBal);
        });
      }
    });
    return Math.max(0, total);
  }, [sections]);

  const totalLockedIn = useMemo(() => {
    const investmentLocked = investments.reduce((sum, i) => sum + (i.lockedInAmount || 0), 0);
    const savingSection = sections.find((s) => s.id === "saving-fund");
    const savingLocked = savingSection ? (savingSection.expenses || []).reduce((sum, e) => sum + Number(e.lockedInAmount || 0), 0) : 0;
    const fdLocked = (deposits.fds || []).filter((fd: AnyRecord) => fd.isLockedIn).reduce((sum: number, fd: AnyRecord) => sum + Number(fd.investedAmount || 0), 0);
    const epfLocked = deposits.epf?.isLockedIn ? totalEPF : 0;
    return investmentLocked + savingLocked + fdLocked + epfLocked;
  }, [investments, sections, deposits, totalEPF]);

  const latestTransactions = [...monthTransactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
  const navLabel = formatMonth(selectedMonth);
  const updatedLabel = lastUpdated ? new Date(lastUpdated).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "Waiting for first sync";

  return (
    <div className="dashboard-shell">
      <aside className="sidebar">
        <a className="brand" href="#overview" onClick={(event) => { event.preventDefault(); onViewChange("Overview"); }}>
          <span className="brand-mark"><Wallet size={19} /></span>
          <span><b>pocket</b><small>Expense Manager</small></span>
        </a>
        <div className="sidebar-caption">YOUR FINANCES</div>
        <nav className="side-nav" aria-label="Dashboard sections">
          {NAVIGATION.map(({ name, icon: Icon, label }) => (
            <button key={name} onClick={() => onViewChange(name)} className={view === name ? "active" : ""}>
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sync-state"><span className="sync-dot" /> Read-only snapshot</div>
          <button className="disconnect-button" onClick={onDisconnect}><LogOut size={15} /> Disconnect</button>
        </div>
      </aside>

      <main className="dashboard-main">
        <header className="topbar">
          <div>
            <p className="eyebrow">YOUR FINANCIAL PICTURE</p>
            <h1>{NAVIGATION.find((n) => n.name === view)?.label || view}</h1>
          </div>
          <div className="topbar-actions">
            <label className="month-picker"><CalendarDays size={15} /><input type="month" value={selectedMonth} onChange={(event) => event.target.value && onMonthChange(event.target.value)} /></label>
            <button className="icon-button" onClick={onRefresh} disabled={loading} title="Refresh data"><RefreshCw size={16} className={loading ? "spin" : ""} /></button>
            <div className="profile-chip"><span className="profile-avatar">E</span><span><b>My finances</b><small>Private dashboard</small></span></div>
            <SosFlowLauncher profile={profile} policies={insurance} />
          </div>
        </header>
        {error && <div className="notice notice-warning">Refresh issue: {error}. Showing the last synced snapshot.</div>}
        <div className="snapshot-line"><span>Viewing {navLabel}</span><span>Last synced {updatedLabel}</span></div>

        {view === "Overview" && <OverviewView summary={monthlySummary} categorySpend={categorySpend} spendingTrend={spendingTrend} transactions={latestTransactions} currentAssets={currentAssets} totalDebt={debtTotals} netWorthHistory={netWorthHistory} onNavigate={onViewChange} />}
        {view === "Spending" && <SpendingView categorySpend={categorySpend} transactionsByMonth={transactionsByMonth} currentMonthKey={selectedMonth} summary={monthlySummary} />}
        {view === "Investments" && <InvestmentsView investments={investments} yearData={investmentYearData} plans={investmentPlans} goals={fundedGoals} />}
        {view === "Goals" && <GoalsView goals={fundedGoals} investments={investments} wifeInvestments={wifeInvestments} />}
        {view === "Debts" && <DebtsView debts={debts} loans={loans} />}
        {view === "Properties" && <PropertiesView properties={properties} />}
        {view === "Insurance" && <InsuranceView policies={insurance} profile={profile} />}
        {view === "Profile" && <ProfileView profile={profile} policies={insurance} />}
        {view === "Availability" && <AvailabilityView totalSB={totalSBBalance} totalFD={totalFD} totalEPF={totalEPF} totalInvested={totalInvested} totalLockedIn={totalLockedIn} sections={sections} />}
        {view === "Savings" && <SavingsView deposits={deposits} />}
        {view === "Assets" && <AssetsView properties={properties} deposits={deposits} metals={metalItems} metalRates={metalRates} investments={investments} totalSB={totalSBBalance} debts={debts} loans={loans} />}
        <footer className="dashboard-footer"><ShieldCheck size={14} /> This is a read-only view. Make changes in the Expense Manager app.</footer>
      </main>
    </div>
  );
}

function OverviewView({ summary, categorySpend, spendingTrend, transactions, currentAssets, totalDebt, netWorthHistory, onNavigate }: {
  summary: { monthlyBudget: number; totalSpent: number; remaining: number };
  categorySpend: { name: string; amount: number }[];
  spendingTrend: { month: string; spent: number; budget: number }[];
  transactions: Transaction[];
  currentAssets: number;
  totalDebt: number;
  netWorthHistory: AnyRecord[];
  onNavigate: (view: View) => void;
}) {
  const spendPercent = summary.monthlyBudget > 0 ? Math.min(100, (summary.totalSpent / summary.monthlyBudget) * 100) : 0;
  return (
    <div className="view-stack">
      <section className="metric-grid">
        <MetricCard label="Monthly budget" value={currency(summary.monthlyBudget)} icon={Wallet} tone="mint" note="Current selected month" />
        <MetricCard label="Spent / allocated" value={currency(summary.totalSpent)} icon={CircleDollarSign} tone="peach" note={`${Math.round(spendPercent)}% of monthly budget`} />
        <MetricCard label="Available" value={currency(summary.remaining)} icon={Activity} tone={summary.remaining >= 0 ? "blue" : "rose"} note="Budget less allocations and spend" />
        <MetricCard label="Tracked assets" value={currency(currentAssets)} icon={TrendingUp} tone="lavender" note={`Debt tracked ${currency(totalDebt)}`} />
      </section>
      <div className="chart-grid">
        <Panel title="Monthly cash flow" subtitle="Spending and budget through the selected year" action={<button className="text-action" onClick={() => onNavigate("Spending")}>View spending <ChevronDown size={14} className="rotate-[-90deg]" /></button>}>
          <div className="chart-area">
            <ResponsiveContainer width="100%" height="100%"><AreaChart data={spendingTrend} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <defs><linearGradient id="spentFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#23866d" stopOpacity={0.25} /><stop offset="95%" stopColor="#23866d" stopOpacity={0.02} /></linearGradient></defs>
              <CartesianGrid vertical={false} stroke="#e9eeeb" />
              <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#87928c", fontSize: 11 }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fill: "#87928c", fontSize: 10 }} tickFormatter={(value) => `${(value / 100000).toFixed(1)}L`} />
              <Tooltip formatter={(value: number) => currency(value)} contentStyle={{ borderRadius: 10, border: "1px solid #e6ece8" }} />
              <Area type="monotone" dataKey="budget" name="Budget" stroke="#d5a555" strokeDasharray="4 4" fill="transparent" strokeWidth={1.5} />
              <Area type="monotone" dataKey="spent" name="Spent / allocated" stroke="#23866d" fill="url(#spentFill)" strokeWidth={2.5} />
            </AreaChart></ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Where it went" subtitle="Selected month by fund">
          {categorySpend.length ? <div className="donut-layout">
            <div className="donut-chart"><ResponsiveContainer width="100%" height="100%"><PieChart margin={{ top: 8, right: 8, bottom: 8, left: 8 }}><Pie data={categorySpend} dataKey="amount" nameKey="name" innerRadius={48} outerRadius={70} paddingAngle={3} stroke="none">{categorySpend.map((item, index) => <Cell key={item.name} fill={CHART_COLORS[index % CHART_COLORS.length]} />)}</Pie><Tooltip formatter={(value: number) => currency(value)} /></PieChart></ResponsiveContainer></div>
            <div className="legend-list">{categorySpend.slice(0, 7).map((item, index) => <div className="legend-row" key={item.name}><i style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} /><span>{item.name}</span><b>{currency(item.amount)}</b></div>)}</div>
          </div> : <EmptyState message="No fund allocations recorded for this month." />}
        </Panel>
      </div>
      {netWorthHistory.length > 1 && <Panel title="Net worth trend" subtitle="Historical snapshots stored by the app"><div className="chart-area short-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={netWorthHistory} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}><CartesianGrid vertical={false} stroke="#e9eeeb" /><XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: "#87928c", fontSize: 10 }} tickFormatter={(value) => String(value).slice(5)} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#87928c", fontSize: 10 }} tickFormatter={(value) => `₹${(value / 100000).toFixed(1)}L`} /><Tooltip formatter={(value: number) => currency(value)} /><Line type="monotone" dataKey="netWorth" name="Net worth" stroke="#23866d" strokeWidth={2.5} dot={false} /><Line type="monotone" dataKey="netWorthWithLoans" name="Net worth after loans" stroke="#d5a555" strokeWidth={1.8} dot={false} /></LineChart></ResponsiveContainer></div></Panel>}
      <Panel title="Recent activity" subtitle="Transactions recorded in the selected month" action={<button className="text-action" onClick={() => onNavigate("Spending")}>All activity <ChevronDown size={14} className="rotate-[-90deg]" /></button>}>
        <TransactionTable transactions={transactions.slice(0, 6)} />
      </Panel>
    </div>
  );
}

// -------------------------------------------------------------
// 3. SPENDING VIEW WITH CALENDAR-WISE DATA (FROM REPORTS PAGE)
// -------------------------------------------------------------
function SpendingView({ categorySpend, transactionsByMonth, currentMonthKey, summary }: {
  categorySpend: { name: string; amount: number }[];
  transactionsByMonth: Record<string, Transaction[]>;
  currentMonthKey: string;
  summary: { monthlyBudget: number; totalSpent: number; remaining: number };
}) {
  const [activeMonthKey, setActiveMonthKey] = useState(currentMonthKey);
  const [filterDay, setFilterDay] = useState<string | null>(null);

  useEffect(() => {
    setActiveMonthKey(currentMonthKey);
    setFilterDay(null);
  }, [currentMonthKey]);

  const [calYear, calMonth] = useMemo(() => {
    const parts = activeMonthKey.split("-").map(Number);
    return [parts[0] || new Date().getFullYear(), (parts[1] || 1) - 1];
  }, [activeMonthKey]);

  const monthTransactions = transactionsByMonth[activeMonthKey] || [];

  const handlePrevMonth = () => {
    let y = calYear;
    let m = calMonth - 1;
    if (m < 0) { m = 11; y -= 1; }
    setActiveMonthKey(`${y}-${String(m + 1).padStart(2, "0")}`);
    setFilterDay(null);
  };

  const handleNextMonth = () => {
    let y = calYear;
    let m = calMonth + 1;
    if (m > 11) { m = 0; y += 1; }
    setActiveMonthKey(`${y}-${String(m + 1).padStart(2, "0")}`);
    setFilterDay(null);
  };

  // Daily totals
  const dailyTotals: Record<string, number> = useMemo(() => {
    const totals: Record<string, number> = {};
    monthTransactions.forEach((t) => {
      totals[t.date] = (totals[t.date] || 0) + Number(t.amount || 0);
    });
    return totals;
  }, [monthTransactions]);

  const monthTotal = useMemo(() => Object.values(dailyTotals).reduce((sum, v) => sum + v, 0), [dailyTotals]);
  const daysWithSpend = useMemo(() => Object.keys(dailyTotals).length, [dailyTotals]);
  const avgPerDay = daysWithSpend > 0 ? Math.ceil(monthTotal / daysWithSpend) : 0;

  // Payment mode breakdown
  const upiTotal = useMemo(() => monthTransactions.filter((t) => !t.paymentMode || t.paymentMode === "upi").reduce((sum, t) => sum + Number(t.amount || 0), 0), [monthTransactions]);
  const cardTotal = useMemo(() => monthTransactions.filter((t) => t.paymentMode === "credit-card").reduce((sum, t) => sum + Number(t.amount || 0), 0), [monthTransactions]);
  const cashTotal = useMemo(() => monthTransactions.filter((t) => t.paymentMode === "cash").reduce((sum, t) => sum + Number(t.amount || 0), 0), [monthTransactions]);

  // Calendar cells
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const firstDayOfWeek = new Date(calYear, calMonth, 1).getDay();
  const calendarCells = useMemo(() => {
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
    for (let i = 1; i <= daysInMonth; i++) cells.push(i);
    return cells;
  }, [daysInMonth, firstDayOfWeek]);

  const getHeatmapClass = (amount: number) => {
    if (amount <= 0) return "cal-cell-empty";
    if (amount <= 100) return "cal-heat-green";
    if (amount <= 1000) return "cal-heat-red-light";
    if (amount <= 5000) return "cal-heat-red-mid";
    return "cal-heat-red-heavy";
  };

  const displayedTransactions = useMemo(() => {
    if (!filterDay) return monthTransactions;
    return monthTransactions.filter((t) => t.date === filterDay);
  }, [monthTransactions, filterDay]);

  return (
    <div className="view-stack">
      <section className="metric-grid metric-grid-three">
        <MetricCard label="Budget" value={currency(summary.monthlyBudget)} icon={Wallet} tone="mint" />
        <MetricCard label="Spent / allocated" value={currency(summary.totalSpent)} icon={CircleDollarSign} tone="peach" />
        <MetricCard label="Remaining" value={currency(summary.remaining)} icon={Activity} tone="blue" />
      </section>

      {/* Calendar Breakdown Section */}
      <Panel
        title="Daily spending calendar"
        subtitle={`Heatmap and breakdown for ${MONTH_NAMES[calMonth]} ${calYear}`}
        action={
          <div className="calendar-nav-controls">
            <button className="icon-button-small" onClick={handlePrevMonth} title="Previous month"><ChevronLeft size={14} /></button>
            <span className="cal-nav-label">{MONTH_NAMES[calMonth].slice(0, 3)} {calYear}</span>
            <button className="icon-button-small" onClick={handleNextMonth} title="Next month"><ChevronRight size={14} /></button>
          </div>
        }
      >
        <div className="calendar-container">
          <div className="calendar-stats-row">
            <div className="cal-stat-card orange-tint">
              <span className="cal-stat-label">Total spent</span>
              <strong className="cal-stat-val text-orange">{currency(monthTotal)}</strong>
            </div>
            <div className="cal-stat-card blue-tint">
              <span className="cal-stat-label">Daily average</span>
              <strong className="cal-stat-val text-blue">{currency(avgPerDay)}</strong>
            </div>
            <div className="cal-stat-card green-tint">
              <span className="cal-stat-label">Active spend days</span>
              <strong className="cal-stat-val text-green">{daysWithSpend} days</strong>
            </div>
          </div>

          <div className="calendar-grid">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
              <div key={day} className="cal-day-header">{day}</div>
            ))}
            {calendarCells.map((dayNum, idx) => {
              if (dayNum === null) return <div key={`empty-${idx}`} className="cal-cell cal-cell-blank" />;
              const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
              const amount = dailyTotals[dateStr] || 0;
              const isSelected = filterDay === dateStr;
              return (
                <div
                  key={dateStr}
                  className={`cal-cell ${getHeatmapClass(amount)} ${isSelected ? "cal-cell-selected" : ""}`}
                  onClick={() => setFilterDay((prev) => (prev === dateStr ? null : dateStr))}
                  title={`${dateStr}: ${amount > 0 ? currency(amount) : "No spend"} (Click to filter)`}
                >
                  <span className="cal-date-num">{dayNum}</span>
                  {amount > 0 && <span className="cal-date-amt">₹{amount >= 100000 ? `${(amount/100000).toFixed(1)}L` : amount >= 1000 ? `${(amount/1000).toFixed(1)}k` : Math.ceil(amount).toLocaleString("en-IN")}</span>}
                </div>
              );
            })}
          </div>

          <div className="cal-payment-modes">
            <div className="mode-pill"><span>UPI / Bank</span><b>{currency(upiTotal)}</b></div>
            <div className="mode-pill"><span>Credit card</span><b>{currency(cardTotal)}</b></div>
            <div className="mode-pill"><span>Cash</span><b>{currency(cashTotal)}</b></div>
          </div>
        </div>
      </Panel>

      <Panel title="Spend by fund" subtitle="Amounts allocated / spent from the selected month">
        <div className="chart-area short-chart">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={categorySpend} margin={{ top: 8, right: 8, bottom: 20, left: 0 }}>
              <CartesianGrid vertical={false} stroke="#e9eeeb" />
              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#77837c", fontSize: 10 }} angle={-15} textAnchor="end" />
              <YAxis axisLine={false} tickLine={false} tick={{ fill: "#87928c", fontSize: 10 }} tickFormatter={(value) => `${(value / 1000).toFixed(0)}k`} />
              <Tooltip formatter={(value: number) => currency(value)} />
              <Bar dataKey="amount" name="Amount" fill="#23866d" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <Panel
        title={`Transactions ${filterDay ? `on ${filterDay}` : `for ${formatMonth(activeMonthKey)}`}`}
        subtitle={`${displayedTransactions.length} records`}
        action={filterDay && <button className="text-action" onClick={() => setFilterDay(null)}>Show all month <X size={12} /></button>}
      >
        <TransactionTable transactions={displayedTransactions} />
      </Panel>
    </div>
  );
}

// -------------------------------------------------------------
// 2 & 7. INVESTMENTS VIEW WITH LOGOS & CURRENT VALUE DOUGHNUT GRAPH
// -------------------------------------------------------------
type CountryMap = { d: string; width: number; height: number };

const REGION_META = [
  { key: "india", label: "India", color: "#23866d", tint: "#f1f8f4", map: INDIA_MAP as CountryMap },
  { key: "us", label: "United States", color: "#3b82f6", tint: "#f2f7fe", map: US_MAP as CountryMap },
  { key: "crypto", label: "Crypto", color: "#f59e0b", tint: "#fff8ec", map: null },
] as const;

const TYPE_META = [
  { key: "Equity", label: "Equity", color: "#23866d", tint: "#f1f8f4", icon: TrendingUp },
  { key: "Mutual Fund", label: "Mutual Funds", color: "#3d7ea6", tint: "#f2f7fe", icon: Layers },
  { key: "Crypto", label: "Crypto", color: "#f59e0b", tint: "#fff8ec", icon: Bitcoin },
  { key: "Other", label: "Other", color: "#7c6f9f", tint: "#f7f4fc", icon: Wallet },
] as const;

function RegionFlag({ region }: { region: string }) {
  if (region === "india") {
    return (
      <svg className="region-flag" viewBox="0 0 30 20" aria-hidden="true">
        <rect width="30" height="20" fill="#ffffff" />
        <rect width="30" height="6.67" fill="#ff9933" />
        <rect y="13.33" width="30" height="6.67" fill="#138808" />
        <circle cx="15" cy="10" r="2.4" fill="none" stroke="#000080" strokeWidth="0.8" />
        <circle cx="15" cy="10" r="0.55" fill="#000080" />
      </svg>
    );
  }
  if (region === "us") {
    return (
      <svg className="region-flag" viewBox="0 0 30 20" aria-hidden="true">
        <rect width="30" height="20" fill="#ffffff" />
        {[0, 1, 2, 3, 4, 5, 6].map((stripe) => (
          <rect key={stripe} y={stripe * 3.08} width="30" height="1.54" fill="#b22234" />
        ))}
        <rect width="12.6" height="10.78" fill="#3c3b6e" />
        {[0, 1, 2].map((row) =>
          [0, 1, 2, 3].map((col) => (
            <circle key={`${row}-${col}`} cx={1.9 + col * 3} cy={2 + row * 3.1} r="0.5" fill="#ffffff" />
          )),
        )}
      </svg>
    );
  }
  return <span className="region-flag-crypto">₿</span>;
}

function InvestmentProfileCard({ item, onShowGoals }: { item: AnyRecord; onShowGoals: (item: AnyRecord) => void }) {
  const isProfit = item.pl >= 0;
  const pct = item.invested > 0 ? (item.pl / item.invested) * 100 : 0;

  return (
    <div className="investment-profile-card" style={{ position: "relative" }}>
      <button
        className="card-eye-btn"
        title="See linked goals"
        onClick={() => onShowGoals(item)}
      ><Eye size={14} /></button>
      <div className="profile-card-top">
        <div className="profile-avatar-wrap">
          {item.logo ? (
            <img src={item.logo} alt={item.name} className="profile-logo-img" />
          ) : (
            <div className="profile-logo-placeholder">{String(item.name).slice(0, 2).toUpperCase()}</div>
          )}
        </div>
        <div className="profile-card-title">
          <h3>{item.name}</h3>
          <div className="profile-tags">
            <span className="type-tag">{item.type}</span>
            {item.label && item.label !== item.type && <span className="custom-label-tag">{item.label}</span>}
          </div>
        </div>
        {item.lockedInAmount > 0 && (
          <span className="lock-pill" title="Locked-in capital">
            <Lock size={10} /> {currency(item.lockedInAmount)}
          </span>
        )}
      </div>

      <div className="profile-metrics-row">
        <div>
          <span className="sub-label">Invested</span>
          <strong className="sub-val">{currency(item.invested)}</strong>
        </div>
        <div>
          <span className="sub-label">Current</span>
          <strong className="sub-val">{currency(item.currentValue)}</strong>
        </div>
        <div className="text-right">
          <span className="sub-label">Gain / Loss</span>
          <strong className={`sub-val ${isProfit ? "text-emerald" : "text-rose"}`}>
            {isProfit ? "+" : ""}{currency(item.pl)} <small>({pct.toFixed(1)}%)</small>
          </strong>
        </div>
      </div>
    </div>
  );
}

function InvestmentsView({ investments, yearData, plans, goals }: { investments: AnyRecord[]; yearData: { month: string; allocated: number }[]; plans: AnyRecord[]; goals: AnyRecord[] }) {
  const invested = investments.reduce((sum, item) => sum + item.invested, 0);
  const current = investments.reduce((sum, item) => sum + item.currentValue, 0);
  const profitLoss = current - invested;

  // View toggle: "all" | "split"
  const [profileView, setProfileView] = useState<"all" | "split">("all");
  // Modal state for investment → goals
  const [invModalItem, setInvModalItem] = useState<AnyRecord | null>(null);

  // Doughnut data based on current value
  const doughnutData = useMemo(() => {
    return investments
      .filter((item) => Number(item.currentValue || 0) > 0)
      .map((item) => ({
        name: item.name,
        value: Number(item.currentValue || 0),
        invested: Number(item.invested || 0),
        logo: item.logo,
        type: item.type,
      }))
      .sort((a, b) => b.value - a.value);
  }, [investments]);

  // Category distribution data (Mutual Fund, Equity, Crypto) based on invested amount
  const categoryDoughnutData = useMemo(() => {
    const cats: Record<string, { name: string; invested: number; currentValue: number; color: string }> = {
      "Mutual Fund": { name: "Mutual Fund", invested: 0, currentValue: 0, color: "#3d7ea6" },
      "Equity": { name: "Equity", invested: 0, currentValue: 0, color: "#23866d" },
      "Crypto": { name: "Crypto", invested: 0, currentValue: 0, color: "#f59e0b" },
    };

    investments.forEach((item) => {
      let catKey = "Other";
      const t = String(item.type || "").trim();
      if (t === "Mutual Fund") catKey = "Mutual Fund";
      else if (t === "Crypto") catKey = "Crypto";
      else if (t === "Equity" || t === "US Equity" || (!["Mutual Fund", "Crypto"].includes(t) && t !== "Other")) catKey = "Equity";
      else catKey = t;

      if (!cats[catKey]) {
        cats[catKey] = { name: catKey, invested: 0, currentValue: 0, color: "#7c6f9f" };
      }
      cats[catKey].invested += Number(item.invested || 0);
      cats[catKey].currentValue += Number(item.currentValue || 0);
    });

    return Object.values(cats)
      .filter((cat) => cat.invested > 0 || cat.currentValue > 0)
      .map((cat) => ({
        name: cat.name,
        value: cat.invested > 0 ? cat.invested : cat.currentValue,
        invested: cat.invested,
        currentValue: cat.currentValue,
        color: cat.color,
      }))
      .sort((a, b) => b.value - a.value);
  }, [investments]);

  const totalCategoryInvested = useMemo(() => {
    return categoryDoughnutData.reduce((sum, c) => sum + c.invested, 0);
  }, [categoryDoughnutData]);

  // Custom tooltip for category doughnut
  const CustomCategoryTooltip = ({ active, payload }: AnyRecord) => {
    if (!active || !payload?.length) return null;
    const item = payload[0].payload as AnyRecord;
    const pct = totalCategoryInvested > 0 ? ((item.invested / totalCategoryInvested) * 100).toFixed(1) : "0";
    const pl = item.currentValue - item.invested;
    const plPct = item.invested > 0 ? (pl / item.invested) * 100 : 0;
    return (
      <div style={{ background: "#fff", border: "1px solid #e0e8e3", borderRadius: 10, padding: "10px 13px", boxShadow: "0 4px 16px rgba(0,0,0,0.1)", zIndex: 100, minWidth: 180, position: "relative" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 7 }}>
          <span style={{ width: 10, height: 10, borderRadius: "50%", backgroundColor: item.color }} />
          <span style={{ fontSize: 12, fontWeight: 700, color: "#1e382f" }}>{item.name}</span>
        </div>
        <div style={{ fontSize: 13, fontWeight: 800, color: "#1f382e", marginBottom: 3 }}>
          Invested: {currency(item.invested)}
        </div>
        <div style={{ fontSize: 11, color: "#485c52" }}>
          Current: {currency(item.currentValue)}
        </div>
        <div style={{ fontSize: 10, color: pl >= 0 ? "#15803d" : "#b91c1c", fontWeight: 700, marginTop: 2 }}>
          {pl >= 0 ? "+" : ""}{currency(pl)} ({plPct.toFixed(1)}%)
        </div>
        <div style={{ fontSize: 10, color: "#87948d", marginTop: 2 }}>{pct}% of total invested</div>
      </div>
    );
  };

  // Custom tooltip for portfolio doughnut
  const CustomDonutTooltip = ({ active, payload }: AnyRecord) => {
    if (!active || !payload?.length) return null;
    const item = payload[0].payload as AnyRecord;
    const pct = current > 0 ? ((item.value / current) * 100).toFixed(1) : "0";
    const typeColor = item.type === "Crypto" ? "#f59e0b" : item.type?.includes("US") ? "#3b82f6" : "#10b981";
    return (
      <div style={{ background: "#fff", border: "1px solid #e0e8e3", borderRadius: 10, padding: "10px 13px", boxShadow: "0 4px 16px #0001", zIndex: 100, minWidth: 180, position: "relative" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 7 }}>
          {item.logo ? (
            <img src={item.logo} alt={item.name} style={{ width: 20, height: 20, borderRadius: 5, border: "1px solid #e0e7e2", objectFit: "cover" }} />
          ) : (
            <span style={{ width: 20, height: 20, borderRadius: 5, background: "#eaf2ed", color: "#23866d", fontSize: 8, fontWeight: 800, display: "grid", placeItems: "center" }}>{String(item.name).slice(0, 2).toUpperCase()}</span>
          )}
          <span style={{ fontSize: 11, fontWeight: 700, color: "#1e382f" }}>{item.name}</span>
          <span style={{ fontSize: 9, fontWeight: 700, color: "#fff", background: typeColor, padding: "1px 6px", borderRadius: 4 }}>{item.type || "Other"}</span>
        </div>
        <div style={{ fontSize: 13, fontWeight: 800, color: "#1f382e" }}>{currency(item.value)}</div>
        <div style={{ fontSize: 10, color: "#87948d" }}>{pct}% of portfolio</div>
      </div>
    );
  };

  // Bifurcated regions. An entry flagged "Invested in US" in the app only
  // ever appears under United States, even when its type is Crypto.
  const regions = useMemo(() => {
    const itemsByKey: Record<string, AnyRecord[]> = {
      india: investments.filter((i) => !i.isUS && i.type !== "Crypto"),
      us: investments.filter((i) => Boolean(i.isUS)),
      crypto: investments.filter((i) => !i.isUS && i.type === "Crypto"),
    };
    return REGION_META.map((meta) => {
      const items = itemsByKey[meta.key];
      const inv = items.reduce((s, i) => s + i.invested, 0);
      const cur = items.reduce((s, i) => s + i.currentValue, 0);
      const pl = cur - inv;
      const plPct = inv > 0 ? (pl / inv) * 100 : 0;
      return { ...meta, items, inv, cur, pl, plPct };
    });
  }, [investments]);

  // Standard view columns, grouped by investment type. "Other" only appears
  // when something actually falls into it.
  const typeColumns = useMemo(() => {
    return TYPE_META.map((meta) => {
      const items = investments.filter((i) => (i.type || "Other") === meta.key);
      const inv = items.reduce((s, i) => s + i.invested, 0);
      const cur = items.reduce((s, i) => s + i.currentValue, 0);
      const pl = cur - inv;
      const plPct = inv > 0 ? (pl / inv) * 100 : 0;
      return { ...meta, items, inv, cur, pl, plPct };
    }).filter((col) => col.key !== "Other" || col.items.length > 0);
  }, [investments]);

  // Goals linked to this investment
  const getLinkedGoals = (invName: string) => {
    return goals.filter((g) =>
      (g.fundingSources || []).some((fs: AnyRecord) =>
        fs.sourceName === invName || fs.name === invName || fs.sourceId === invName
      )
    );
  };

  return (
    <div className="view-stack">
      <section className="metric-grid metric-grid-three">
        <MetricCard label="Invested capital" value={currency(invested)} icon={CircleDollarSign} tone="mint" />
        <MetricCard label="Current value" value={currency(current)} icon={TrendingUp} tone="blue" />
        <MetricCard
          label="Total gain / loss"
          value={currency(profitLoss)}
          icon={profitLoss >= 0 ? ArrowUpRight : ArrowDownRight}
          tone={profitLoss >= 0 ? "lavender" : "rose"}
          valueColor={profitLoss >= 0 ? "#166534" : "#BE123C"}
          note={invested > 0 ? `${(profitLoss / invested * 100).toFixed(1)}% total returns` : ""}
        />      
        </section>

      {/* Doughnut Charts: Portfolio Distribution & Category Distribution (50% / 50%) */}
      {(doughnutData.length > 0 || categoryDoughnutData.length > 0) && (
        <div className="investment-charts-grid">
          {doughnutData.length > 0 && (
            <Panel title="Portfolio distribution" subtitle="Current value breakdown across investment profiles">
              <div className="investment-donut-grid">
               <div className="donut-chart-container">
                  <ResponsiveContainer width="100%" height={260}>
                    <PieChart>
                      <Pie
                        data={doughnutData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={65}
                        outerRadius={95}
                        paddingAngle={3}
                        stroke="none"
                      >
                        {doughnutData.map((item, index) => (
                          <Cell
                            key={item.name}
                            fill={CHART_COLORS[index % CHART_COLORS.length]}
                          />
                        ))}
                      </Pie>

                      <Tooltip
                        content={<CustomDonutTooltip />}
                        wrapperStyle={{
                          zIndex: 10,
                          pointerEvents: "none"
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>

                  <div
                    className="donut-center-info"
                    style={{
                      background: "rgba(255,255,255,0.92)",
                      borderRadius: 12,
                      padding: "6px 10px"
                    }}
                  >
                    <small>Total Value</small>
                    <strong>{currency(current)}</strong>
                  </div>
                </div>

                <div className="donut-legend-wrap">
                  {doughnutData.map((item, index) => {
                    const sharePct = current > 0 ? ((item.value / current) * 100).toFixed(1) : "0";
                    return (
                      <div key={item.name} className="investment-legend-row">
                        <div className="legend-profile-name">
                          <span className="legend-dot" style={{ backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }} />
                          {item.logo ? (
                            <img src={item.logo} alt={item.name} className="mini-profile-logo" />
                          ) : (
                            <span className="mini-profile-fallback">{item.name.slice(0, 2).toUpperCase()}</span>
                          )}
                          <span className="profile-label-text">{item.name}</span>
                          <span className={`profile-type-badge type-${String(item.type || "other").toLowerCase().replace(/\s+/g, "-")}`}>
                            {item.type || "Other"}
                          </span>
                        </div>
                        <div className="legend-values">
                          <b>{currency(item.value)}</b>
                          <small>{sharePct}%</small>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Panel>
          )}

          {categoryDoughnutData.length > 0 && (
            <Panel title="Category distribution" subtitle="Total invested across mutual fund, equity & crypto">
              <div className="investment-donut-grid">
                <div className="donut-chart-container">
                  <ResponsiveContainer width="100%" height={260}>
                    <PieChart>
                      <Pie
                        data={categoryDoughnutData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={65}
                        outerRadius={95}
                        paddingAngle={3}
                        stroke="none"
                      >
                        {categoryDoughnutData.map((item) => (
                          <Cell
                            key={item.name}
                            fill={item.color}
                          />
                        ))}
                      </Pie>

                      <Tooltip
                        content={<CustomCategoryTooltip />}
                        wrapperStyle={{
                          zIndex: 10,
                          pointerEvents: "none"
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>

                  <div
                    className="donut-center-info"
                    style={{
                      background: "rgba(255,255,255,0.92)",
                      borderRadius: 12,
                      padding: "6px 10px"
                    }}
                  >
                    <small>Total Invested</small>
                    <strong>{currency(totalCategoryInvested)}</strong>
                  </div>
                </div>

                <div className="donut-legend-wrap">
                  {categoryDoughnutData.map((item) => {
                    const sharePct = totalCategoryInvested > 0 ? ((item.invested / totalCategoryInvested) * 100).toFixed(1) : "0";
                    const pl = item.currentValue - item.invested;
                    const isProfit = pl >= 0;
                    return (
                      <div key={item.name} className="investment-legend-row">
                        <div className="legend-profile-name">
                          <span className="legend-dot" style={{ backgroundColor: item.color }} />
                          <span className="profile-label-text">{item.name}</span>
                        </div>
                        <div className="legend-values">
                          <b>{currency(item.invested)}</b>
                          <small>{sharePct}% · <span className={isProfit ? "text-emerald" : "text-rose"}>{isProfit ? "+" : ""}{currency(pl)}</span></small>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Panel>
          )}
        </div>
      )}

      {/* Investment Profiles with Logos + Eye modal + View toggle */}
      <Panel
        title="Investment profiles"
        subtitle={`${investments.length} profiles configured in app`}
        action={
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              className={`view-toggle-btn ${profileView === "all" ? "active" : ""}`}
              onClick={() => setProfileView("all")}
              title="Region view"
            ><LayoutGrid size={14} /></button>
            <button
              className={`view-toggle-btn ${profileView === "split" ? "active" : ""}`}
              onClick={() => setProfileView("split")}
              title="Investment type view"
            ><List size={14} /></button>
          </div>
        }
      >
        {profileView === "split" ? (
          <div className={`region-split-grid type-split-grid${typeColumns.length > 3 ? " cols-4" : ""}`}>
            {typeColumns.map((col) => {
              const isColProfit = col.pl >= 0;
              const TypeIcon = col.icon;
              return (
                <section key={col.key} className="region-column">
                  <div className="region-hero type-hero" style={{ background: col.tint }}>
                    <TypeIcon className="type-watermark" size={104} strokeWidth={1.4} style={{ color: col.color }} aria-hidden="true" />
                    <div className="region-hero-text">
                      <span className="region-country" style={{ color: col.color }}>
                        <TypeIcon size={13} strokeWidth={2.4} />{col.label}
                      </span>
                      <strong className="region-invested">{currency(col.inv)}</strong>
                      <span className="region-invested-label">total invested</span>
                    </div>
                  </div>

                  <div className="region-stats">
                    <div>
                      <span>Current</span>
                      <strong>{currency(col.cur)}</strong>
                    </div>
                    <div>
                      <span>Gain / loss</span>
                      <strong className={isColProfit ? "text-emerald" : "text-rose"}>
                        {isColProfit ? "+" : ""}{currency(col.pl)} <small>({col.plPct.toFixed(1)}%)</small>
                      </strong>
                    </div>
                    <div className="text-right">
                      <span>Profiles</span>
                      <strong>{col.items.length}</strong>
                    </div>
                  </div>

                  <div className="region-profiles">
                    {col.items.map((item) => (
                      <InvestmentProfileCard key={item.id || item.name} item={item} onShowGoals={setInvModalItem} />
                    ))}
                    {!col.items.length && (
                      <p className="region-empty">No {col.label.toLowerCase()} profiles in this month.</p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div className="region-split-grid">
            {regions.map((region) => {
              const isGroupProfit = region.pl >= 0;
              return (
                <section key={region.key} className="region-column">
                  <div className="region-hero" style={{ background: region.tint }}>
                    {region.map ? (
                      <svg
                        className="region-map"
                        viewBox={`0 0 ${region.map.width} ${region.map.height}`}
                        preserveAspectRatio="xMidYMid meet"
                        aria-hidden="true"
                      >
                        <path
                          d={region.map.d}
                          fill={region.color}
                          fillOpacity={0.16}
                          stroke={region.color}
                          strokeOpacity={0.55}
                          strokeWidth={1.2}
                          strokeLinejoin="round"
                        />
                      </svg>
                    ) : (
                      <span className="region-watermark" style={{ color: region.color }}>₿</span>
                    )}
                    <div className="region-hero-text">
                      <span className="region-country" style={{ color: region.color }}>
                        <RegionFlag region={region.key} />{region.label}
                      </span>
                      <strong className="region-invested">{currency(region.inv)}</strong>
                      <span className="region-invested-label">total invested</span>
                    </div>
                  </div>

                  <div className="region-stats">
                    <div>
                      <span>Current</span>
                      <strong>{currency(region.cur)}</strong>
                    </div>
                    <div>
                      <span>Gain / loss</span>
                      <strong className={isGroupProfit ? "text-emerald" : "text-rose"}>
                        {isGroupProfit ? "+" : ""}{currency(region.pl)} <small>({region.plPct.toFixed(1)}%)</small>
                      </strong>
                    </div>
                    <div className="text-right">
                      <span>Profiles</span>
                      <strong>{region.items.length}</strong>
                    </div>
                  </div>

                  <div className="region-profiles">
                    {region.items.map((item) => (
                      <InvestmentProfileCard key={item.id || item.name} item={item} onShowGoals={setInvModalItem} />
                    ))}
                    {!region.items.length && (
                      <p className="region-empty">No {region.label.toLowerCase()} investments in this month.</p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
        {!investments.length && <EmptyState message="No investment profiles recorded for this month." />}
      </Panel>

      <Panel title="Monthly investment allocation" subtitle="Investment Fund budget by month">
        <div className="chart-area short-chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={yearData} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="#e9eeeb" />
              <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#87928c", fontSize: 11 }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fill: "#87928c", fontSize: 10 }} tickFormatter={(value) => `₹${(value / 100000).toFixed(2)}L`} />
              <Tooltip formatter={(value: number) => currency(value)} />
              <Line type="monotone" dataKey="allocated" name="Allocated" stroke="#23866d" strokeWidth={2.5} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <Panel title="Diversification plans" subtitle={`${plans.length} saved strategies`}>
        <div className="table-scroll">
          <table>
            <thead>
              <tr><th>Plan</th><th>Budget</th><th>Assets</th><th>Invested</th><th>Current value</th></tr>
            </thead>
            <tbody>
              {plans.map((plan) => {
                const items = plan.items || [];
                const assets = items.reduce((count: number, item: AnyRecord) => count + (item.subAssets || []).length, 0);
                const planInvested = items.reduce((sum: number, item: AnyRecord) => sum + (item.subAssets || []).reduce((sub: number, asset: AnyRecord) => sub + Number(asset.invested || 0), 0), 0);
                const planValue = items.reduce((sum: number, item: AnyRecord) => sum + (item.subAssets || []).reduce((sub: number, asset: AnyRecord) => sub + Number(asset.currentValue || 0), 0), 0);
                return (
                  <tr key={plan.id}>
                    <td className="primary-cell">{plan.name}</td>
                    <td>{currency(plan.budget)}</td>
                    <td>{assets}</td>
                    <td>{currency(planInvested)}</td>
                    <td>{currency(planValue)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!plans.length && <EmptyState message="No diversification plans saved." />}
      </Panel>

      {/* Investment → Goals Modal */}
      {invModalItem && (
        <div className="modal-backdrop" onClick={() => setInvModalItem(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {invModalItem.logo ? (
                  <img src={invModalItem.logo} alt={invModalItem.name} style={{ width: 36, height: 36, borderRadius: 10, border: "1px solid #e0e7e2", objectFit: "cover" }} />
                ) : (
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: "#e7f3ec", color: "#23866d", fontWeight: 800, display: "grid", placeItems: "center", fontSize: 13 }}>{String(invModalItem.name).slice(0, 2).toUpperCase()}</div>
                )}
                <div>
                  <h3 style={{ margin: 0, fontSize: 15, color: "#1e382f" }}>{invModalItem.name}</h3>
                  <small style={{ color: "#87948d" }}>Goal allocations from this investment</small>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setInvModalItem(null)}><X size={18} /></button>
            </div>
            <div className="modal-body">
              {(() => {
                const linked = getLinkedGoals(invModalItem.name);
                if (!linked.length) return <EmptyState message="No goals are funded from this investment yet." />;
                return (
                  <div className="modal-goals-grid">
                    {linked.map((goal) => {
                      const fs = (goal.fundingSources || []).find((f: AnyRecord) => f.sourceName === invModalItem.name || f.name === invModalItem.name);
                      return (
                        <div key={goal.id} className="modal-goal-card">
                          {goal.image ? (
                            <div className="modal-goal-img-wrap">
                              <img src={goal.image} alt={goal.name} className="modal-goal-img" />
                              <div className="modal-goal-img-overlay" />
                              <span className="modal-goal-name-on-img">{goal.name}</span>
                            </div>
                          ) : (
                            <div className="modal-goal-plain-header">
                              <Target size={18} style={{ color: "#23866d" }} />
                              <span>{goal.name}</span>
                            </div>
                          )}
                          {fs && <div className="modal-goal-alloc">Allocated: <b>{currency(fs.allocatedAmount || 0)}</b></div>}
                          <div className="modal-goal-progress-wrap">
                            <div className="modal-goal-progress-bar" style={{ width: `${Math.min(100, goal.progress || 0)}%`, background: (goal.progress || 0) >= 60 ? "#10b981" : (goal.progress || 0) >= 30 ? "#f59e0b" : "#f97316" }} />
                          </div>
                          <small style={{ color: "#87948d", fontSize: 9 }}>{Math.round(goal.progress || 0)}% funded</small>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// -------------------------------------------------------------
// 4. GOALS VIEW WITH PHOTOS, ALIGNED CARDS & COLOR-CODED PROGRESS
// -------------------------------------------------------------
function GoalsView({ goals, investments, wifeInvestments }: { goals: AnyRecord[]; investments: AnyRecord[]; wifeInvestments: AnyRecord[] }) {
  const [goalModalItem, setGoalModalItem] = useState<AnyRecord | null>(null);
  const [goalViewMode, setGoalViewMode] = useState<"cards" | "timeline">("cards");

  const totalTarget = goals.reduce((sum, g) => sum + Number(g.target || 0), 0);
  const totalFunded = goals.reduce((sum, g) => sum + Number(g.funded || 0), 0);

  // Get investments that fund this goal
  const getGoalInvestments = (goal: AnyRecord): AnyRecord[] => {
    const sources: AnyRecord[] = goal.fundingSources || [];
    return sources.map((fs: AnyRecord): AnyRecord => {
      const pool = fs.sourceType === "wife-investment-profile" ? wifeInvestments : investments;
      const sourceName = String(fs.sourceName || fs.name || "");
      const inv = pool.find((i: AnyRecord) => Boolean(fs.sourceId) && i.id === fs.sourceId)
        || pool.find((i: AnyRecord) => i.name === sourceName || i.name === fs.name)
        || pool.find((i: AnyRecord) => Boolean(i.name) && sourceName.startsWith(`${i.name} - `))
        || pool.find((i: AnyRecord) => Boolean(i.name) && sourceName.startsWith(i.name));
      return { ...fs, logo: inv?.logo || fs.logo || "", type: inv?.type || fs.type || "", displayName: inv?.name || sourceName } as AnyRecord;
    }).filter((fs: AnyRecord) => Number(fs.allocatedAmount || 0) > 0);
  };

  return (
    <div className="view-stack">
      <section className="metric-grid metric-grid-three">
        <MetricCard label="Active goals" value={String(goals.length)} icon={Target} tone="mint" />
        <MetricCard label="Total target" value={currency(totalTarget)} icon={CircleDollarSign} tone="blue" />
        <MetricCard label="Total funded" value={currency(totalFunded)} icon={TrendingUp} tone="lavender" note={totalTarget > 0 ? `${percent((totalFunded / totalTarget) * 100)} accumulated` : ""} />
      </section>

      <Panel
        title="Financial goals"
        subtitle={goalViewMode === "timeline"
          ? "Goal deadlines, cumulative targets and current funding over time"
          : "Target dates, funded amounts and progress"}
        action={goals.length > 0 ? (
          <div className="goals-view-toggle" role="group" aria-label="Goal view">
            <button
              type="button"
              className={`view-toggle-btn ${goalViewMode === "cards" ? "active" : ""}`}
              onClick={() => setGoalViewMode("cards")}
              title="Card view"
              aria-label="Card view"
            ><LayoutGrid size={14} /></button>
            <button
              type="button"
              className={`view-toggle-btn ${goalViewMode === "timeline" ? "active" : ""}`}
              onClick={() => setGoalViewMode("timeline")}
              title="Timeline graph view"
              aria-label="Timeline graph view"
            ><ChartLine size={14} /></button>
          </div>
        ) : undefined}
      >
        {goalViewMode === "timeline" ? (
          <GoalTimelineChart goals={goals} onShowSources={setGoalModalItem} />
        ) : (
          <div className="goals-card-grid">
            {goals.map((goal) => (
              <GoalCard key={goal.id} goal={goal} onShowSources={setGoalModalItem} />
            ))}
          </div>
        )}
        {!goals.length && <EmptyState message="No goals recorded in this snapshot." />}
      </Panel>

      {/* Goal → Investments Modal */}
      {goalModalItem && (
        <div className="modal-backdrop" onClick={() => setGoalModalItem(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {goalModalItem.image ? (
                  <img src={goalModalItem.image} alt={goalModalItem.name} style={{ width: 40, height: 40, borderRadius: 10, objectFit: "cover", border: "1px solid #e0e7e2" }} />
                ) : (
                  <div style={{ width: 40, height: 40, borderRadius: 10, background: "#e7f3ec", color: "#23866d", display: "grid", placeItems: "center" }}><Target size={18} /></div>
                )}
                <div>
                  <h3 style={{ margin: 0, fontSize: 15, color: "#1e382f" }}>{goalModalItem.name}</h3>
                  <small style={{ color: "#87948d" }}>Funded by these investments</small>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setGoalModalItem(null)}><X size={18} /></button>
            </div>
            <div className="modal-body">
              {(() => {
                const sources = getGoalInvestments(goalModalItem);
                if (!sources.length) return <EmptyState message="No investment funding sources linked to this goal yet." />;
                return (
                  <div className="modal-inv-list">
                    {sources.map((fs, i) => (
                      <div key={i} className="modal-inv-row">
                        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                          {fs.logo ? (
                            <img src={fs.logo} alt={fs.sourceName || fs.name} style={{ width: 32, height: 32, borderRadius: 8, border: "1px solid #e0e7e2", objectFit: "cover" }} />
                          ) : (
                            <div style={{ width: 32, height: 32, borderRadius: 8, background: "#e7f3ec", color: "#23866d", fontWeight: 800, fontSize: 11, display: "grid", placeItems: "center" }}>{String(fs.sourceName || fs.name || "?").slice(0, 2).toUpperCase()}</div>
                          )}
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 700, color: "#1e382f" }}>{fs.displayName || fs.sourceName || fs.name}</div>
                            {fs.type && <div style={{ fontSize: 9, color: "#87948d", textTransform: "uppercase", fontWeight: 700 }}>{fs.type}</div>}
                          </div>
                        </div>
                        <strong style={{ fontSize: 13, color: "#23866d" }}>{currency(fs.allocatedAmount || 0)}</strong>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function GoalCard({ goal, onShowSources }: { goal: AnyRecord; onShowSources: (goal: AnyRecord) => void }) {
  const status = getGoalStatus(goal);
  const targetMonth = goal.targetDate ? formatMonth(goal.targetDate) : "";
  const clampedProgress = Math.min(100, Math.max(0, Number(goal.progress) || 0));

  return (
    <article className="goal-card" style={{ position: "relative" }}>
      <button className="card-eye-btn" title="See funding sources" onClick={() => onShowSources(goal)}><Eye size={14} /></button>
      {goal.image ? (
        <div className="goal-card-header-img">
          <img src={goal.image} alt={goal.name} />
          <div className="goal-img-overlay" />
          <div className="goal-img-content">
            <div>
              <h3>{goal.name}</h3>
              <div className="goal-meta-chips">
                {targetMonth && <span><Calendar size={11} /> {targetMonth}</span>}
                <span className={`goal-status-pill ${status.tagClass}`}>{status.label}</span>
              </div>
            </div>
            <div className="goal-percent-badge">{Math.round(goal.progress)}%</div>
          </div>
        </div>
      ) : (
        <div className="goal-card-header-plain">
          <div>
            <h3>{goal.name}</h3>
            <div className="goal-meta-chips">
              {targetMonth && <span><Calendar size={11} /> {targetMonth}</span>}
              <span className={`goal-status-pill ${status.tagClass}`}>{status.label}</span>
            </div>
          </div>
          <div className="goal-percent-badge-plain" style={{ color: status.hex }}>
            {Math.round(goal.progress)}%
          </div>
        </div>
      )}

      <div className="goal-card-body">
        <div className="goal-amounts-row">
          <div>
            <small>Funded</small>
            <strong>{currency(goal.funded)}</strong>
          </div>
          <div className="text-right">
            <small>Target</small>
            <strong>{currency(goal.target)}</strong>
          </div>
        </div>

        <div className="goal-progress-track">
          <div
            className="goal-progress-fill"
            style={{ width: `${clampedProgress}%`, backgroundColor: status.hex }}
          />
        </div>

        <div className="goal-footer-row">
          <span>Remaining {currency(goal.remaining)}</span>
          {goal.monthsLeft > 0 ? (
            <span className="timeline-hint">{goal.monthsLeft} mo left · Need {currency(goal.perMonth)}/mo</span>
          ) : (
            <span className="timeline-hint text-rose">Target date passed</span>
          )}
        </div>

        {goal.subTargets && goal.subTargets.length > 0 && (
          <div className="sub-targets-wrap">
            <small className="sub-target-header">Sub-targets</small>
            <div className="sub-target-tags">
              {goal.subTargets.map((st: AnyRecord) => (
                <span key={st.id || st.name} className="sub-target-chip">
                  {st.name} <b>{currency(st.amount)}</b>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

const GOAL_CHART_HEIGHT = 380;
const GOAL_CHART_MARGIN = { top: 64, right: 64, bottom: 30, left: 56 };
const GOAL_Y_AXIS_WIDTH = 52;
const GOAL_X_AXIS_HEIGHT = 30;

type GoalTimelinePoint = {
  key: string;
  label: string;
  target: number;
  funded: number;
  plan: number;
  allocation: number;
  goals: AnyRecord[];
};

function GoalTimelineChart({ goals, onShowSources }: { goals: AnyRecord[]; onShowSources: (goal: AnyRecord) => void }) {
  const chartRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(0);

  const totalFunded = goals.reduce((sum, goal) => sum + Number(goal.funded || 0), 0);

  const timeline = useMemo<GoalTimelinePoint[]>(() => {
    const datedGoals = goals
      .filter((goal) => /^\d{4}-\d{2}$/.test(String(goal.targetDate || "")))
      .sort((a, b) => String(a.targetDate).localeCompare(String(b.targetDate)));

    if (!datedGoals.length) return [];

    const nowKey = monthKeyFromDate(new Date());
    const lastTarget = String(datedGoals[datedGoals.length - 1].targetDate);
    const endKey = lastTarget > nowKey ? lastTarget : addMonths(nowKey, 1);
    const span = Math.max(1, monthsBetween(nowKey, endKey));

    const points = Array.from({ length: span + 1 }, (_, index) => {
      const key = addMonths(nowKey, index);
      const dueGoals = datedGoals.filter((goal) => String(goal.targetDate) <= key);
      const goalsDue = datedGoals.filter((goal) => String(goal.targetDate) === key
        || (index === 0 && String(goal.targetDate) < key));
      return {
        key,
        label: formatMonthAxis(key),
        target: dueGoals.reduce((sum, goal) => sum + Number(goal.target || 0), 0),
        funded: totalFunded,
        goals: goalsDue,
      };
    });

    // Build a savings plan: current funding grows month by month so that each
    // cumulative target is reached exactly on its deadline.
    const anchors: { index: number; value: number }[] = [
      { index: 0, value: Math.max(totalFunded, points[0].target) },
    ];
    points.forEach((point, index) => {
      if (index > 0 && point.goals.length) {
        anchors.push({ index, value: Math.max(totalFunded, point.target) });
      }
    });

    const plan = new Array(points.length).fill(0);
    for (let segment = 0; segment < anchors.length - 1; segment += 1) {
      const from = anchors[segment];
      const to = anchors[segment + 1];
      const months = Math.max(1, to.index - from.index);
      for (let index = from.index; index <= to.index; index += 1) {
        plan[index] = from.value + ((to.value - from.value) * (index - from.index)) / months;
      }
    }
    const lastAnchor = anchors[anchors.length - 1];
    for (let index = lastAnchor.index; index < points.length; index += 1) plan[index] = lastAnchor.value;

    const currentMonthly = anchors.length > 1
      ? (anchors[1].value - anchors[0].value) / Math.max(1, anchors[1].index - anchors[0].index)
      : 0;

    return points.map((point, index) => ({
      ...point,
      plan: plan[index],
      allocation: index === 0
        ? Math.max(0, currentMonthly)
        : Math.max(0, plan[index] - plan[index - 1]),
    }));
  }, [goals, totalFunded]);

  useEffect(() => {
    const element = chartRef.current;
    if (!element) return;
    const updateWidth = () => setChartWidth(element.clientWidth);
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(element);
    return () => observer.disconnect();
  }, [timeline.length]);

  if (!timeline.length) {
    return <EmptyState message="Add a target month to your goals to see the timeline." />;
  }

  const totalTarget = goals.reduce((sum, goal) => sum + Number(goal.target || 0), 0);
  const yMax = Math.max(1, totalTarget, totalFunded) * 1.12;
  const plotLeft = GOAL_CHART_MARGIN.left + GOAL_Y_AXIS_WIDTH;
  const plotWidth = Math.max(1, chartWidth - plotLeft - GOAL_CHART_MARGIN.right);
  const plotHeight = GOAL_CHART_HEIGHT - GOAL_CHART_MARGIN.top - GOAL_CHART_MARGIN.bottom - GOAL_X_AXIS_HEIGHT;
  const currentMonthly = timeline[0]?.allocation || 0;

  const pins = (() => {
    if (!chartWidth) return [];
    const raw: { goal: AnyRecord; left: number; top: number; order: number }[] = [];

    timeline.forEach((point, index) => {
      if (!point.goals.length) return;
      // Recharts uses a point scale, so the first point sits at the plot edge
      // and the last at the opposite edge. The Y axis consumes its own width.
      // The pin is translated upward by its full height, so its anchor dot's
      // centre sits 4px above the line point. Nudge it down to stay on the line.
      const left = plotLeft + plotWidth * (index / Math.max(1, timeline.length - 1));
      const top = GOAL_CHART_MARGIN.top + plotHeight * (1 - point.target / yMax) + 4;

      point.goals.forEach((goal, order) => {
        raw.push({ goal, left, top, order });
      });
    });

    raw.sort((a, b) => a.left - b.left || a.order - b.order);

    const placed: { left: number; top: number; lift: number }[] = [];
    return raw.map((pin) => {
      let lift = pin.order * 28;
      for (const previous of placed) {
        if (Math.abs(pin.left - previous.left) < 104) {
          const labelY = pin.top - lift;
          const previousLabelY = previous.top - previous.lift;
          if (Math.abs(labelY - previousLabelY) < 28) lift = Math.max(lift, previous.lift + 28);
        }
      }
      // Keep the label head inside the chart; the anchor always stays on the line.
      lift = Math.min(lift, Math.max(0, pin.top - 46));
      placed.push({ ...pin, lift });

      const cardColumns = Math.max(1, Math.floor((chartWidth + 14) / 334));
      const cardColumnWidth = (chartWidth - (cardColumns - 1) * 14) / cardColumns;
      const popupWidth = Math.min(420, Math.max(260, cardColumnWidth), Math.max(200, chartWidth - 16));
      const halfPopup = popupWidth / 2;
      const desiredLeft = Math.min(
        Math.max(pin.left - halfPopup, 8),
        Math.max(8, chartWidth - popupWidth - 8),
      );

      return {
        ...pin,
        lift,
        openBelow: pin.top < GOAL_CHART_HEIGHT * 0.45,
        popupShift: desiredLeft - pin.left,
        popupWidth,
      };
    });
  })();

  return (
    <div className="goal-timeline-shell">
      <div className="goal-timeline-chart-wrap" ref={chartRef} style={{ height: GOAL_CHART_HEIGHT }}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={timeline} margin={GOAL_CHART_MARGIN}>
            <defs>
              <linearGradient id="goalPlanFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#23866d" stopOpacity={0.22} />
                <stop offset="95%" stopColor="#23866d" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="#e9eeeb" />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#87928c", fontSize: 10 }}
              interval={Math.max(0, Math.ceil(timeline.length / 5) - 1)}
              minTickGap={18}
              padding={{ left: 0, right: 0 }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#87928c", fontSize: 10 }}
              tickFormatter={(value) => compactCurrency(value)}
              domain={[0, yMax]}
              width={GOAL_Y_AXIS_WIDTH}
            />
            <Tooltip
              formatter={(value: number) => currency(value)}
              contentStyle={{ borderRadius: 10, border: "1px solid #e6ece8" }}
            />
            <Area type="linear" dataKey="plan" name="Planned funding" stroke="#23866d" fill="url(#goalPlanFill)" strokeWidth={2.5} />
            <Area type="stepAfter" dataKey="target" name="Total target" stroke="#d5a555" strokeDasharray="5 5" fill="transparent" strokeWidth={1.8} />
            <Area type="linear" dataKey="funded" name="Funded today" stroke="#9ab3a6" strokeDasharray="2 4" fill="transparent" strokeWidth={1.5} />
          </AreaChart>
        </ResponsiveContainer>

        {pins.map((pin) => (
          <GoalTimelinePin
            key={pin.goal.id}
            goal={pin.goal}
            left={pin.left}
            top={pin.top}
            lift={pin.lift}
            openBelow={pin.openBelow}
            popupShift={pin.popupShift}
            popupWidth={pin.popupWidth}
            onShowSources={onShowSources}
          />
        ))}
      </div>

      <div className="goal-timeline-legend">
        <span><i className="legend-swatch dotted" /> Total target (cumulative)</span>
        <span><i className="legend-swatch solid" /> Planned funding (per-month plan)</span>
        <span><i className="legend-swatch actual" /> Funded today</span>
        <span className="goal-timeline-hint">Hover a goal pin to preview its card</span>
      </div>

      <div className="goal-allocation-block">
        <div className="goal-allocation-head">
          <div>
            <h4>Monthly goal allocation</h4>
            <p>Contribution needed each month to reach every goal by its deadline</p>
          </div>
          <strong>{currency(currentMonthly)}<small>/mo now</small></strong>
        </div>
        <div className="goal-allocation-chart">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={timeline} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="goalAllocationFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3d7ea6" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#3d7ea6" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#e9eeeb" />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#87928c", fontSize: 10 }}
                interval={Math.max(0, Math.ceil(timeline.length / 5) - 1)}
                minTickGap={18}
                padding={{ left: 0, right: 0 }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#87928c", fontSize: 10 }}
                tickFormatter={(value) => compactCurrency(value)}
                width={GOAL_Y_AXIS_WIDTH}
              />
              <Tooltip
                formatter={(value: number) => `${currency(value)} / month`}
                contentStyle={{ borderRadius: 10, border: "1px solid #e6ece8" }}
              />
              <Area type="stepAfter" dataKey="allocation" name="Monthly allocation" stroke="#3d7ea6" fill="url(#goalAllocationFill)" strokeWidth={2.2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

function GoalTimelinePin({ goal, left, top, lift, openBelow, popupShift, popupWidth, onShowSources }: {
  goal: AnyRecord;
  left: number;
  top: number;
  lift: number;
  openBelow: boolean;
  popupShift: number;
  popupWidth: number;
  onShowSources: (goal: AnyRecord) => void;
}) {
  const status = getGoalStatus(goal);
  const targetMonth = goal.targetDate ? formatMonthShort(goal.targetDate) : "";
  const pinClass = [
    "goal-timeline-pin",
    openBelow ? "pin-open-below" : "",
  ].filter(Boolean).join(" ");
  const pinStyle = { left, top, "--pin-shift": `${popupShift}px` } as React.CSSProperties;

  return (
    <div
      className={pinClass}
      style={pinStyle}
      tabIndex={0}
      role="button"
      aria-label={`${goal.name} goal, target ${targetMonth}`}
    >
      <div className="goal-pin-head">
        <span className="goal-pin-dot" style={{ backgroundColor: status.hex }} />
        <span className="goal-pin-name">{goal.name}</span>
        {targetMonth && <span className="goal-pin-date">{targetMonth}</span>}
      </div>
      {lift > 0 && <span className="goal-pin-lift" style={{ height: lift }} />}
      <span className="goal-pin-stem" />
      <span className="goal-pin-anchor" style={{ backgroundColor: status.hex }} />
      <div className="goal-pin-popup" style={{ width: popupWidth }}>
        <GoalCard goal={goal} onShowSources={onShowSources} />
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// 1. DEBTS & ACTIVE LOANS VIEW WITH LOAN PHOTOS & TRANSACTIONS
// -------------------------------------------------------------
function DebtsView({ debts, loans }: { debts: AnyRecord[]; loans: AnyRecord[] }) {
  const [selectedLoan, setSelectedLoan] = useState<AnyRecord | null>(null);
  const [txMonthFilter, setTxMonthFilter] = useState("all");
  const [txYearFilter, setTxYearFilter] = useState("all");
  const [txKindFilter, setTxKindFilter] = useState("all");

  const totalOwe = debts.filter((d) => d.type === "owe").reduce((s, d) => s + Number(d.amount || 0), 0);
  const totalOwed = debts.filter((d) => d.type === "owed").reduce((s, d) => s + Number(d.amount || 0), 0);
  const totalOutstandingLoans = loans.reduce((s, l) => s + Number(l.totalOutstanding || 0), 0);

  // If viewing a single loan's transactions
  if (selectedLoan) {
    const rawTx: AnyRecord[] = selectedLoan.transactions || [];
    const years = Array.from(new Set(rawTx.map((t) => String(t.date || "").slice(0, 4)).filter(Boolean))).sort().reverse();
    const filteredTx = rawTx
      .filter((t) => txMonthFilter === "all" || String(t.date).slice(5, 7) === txMonthFilter)
      .filter((t) => txYearFilter === "all" || String(t.date).slice(0, 4) === txYearFilter)
      .filter((t) => txKindFilter === "all" || t.kind === txKindFilter)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));

    const txTotalAmt = filteredTx.reduce((sum, t) => sum + Number(t.amount || 0), 0);
    const txPrincipal = filteredTx.reduce((sum, t) => sum + Number(t.principal || 0), 0);
    const txInterest = filteredTx.reduce((sum, t) => sum + Number(t.interest || 0), 0);

    return (
      <div className="view-stack">
        <button className="back-link-btn" onClick={() => setSelectedLoan(null)}>
          <ArrowLeft size={16} /> Back to Loans & Debts
        </button>

        <section className="loan-detail-hero">
          {selectedLoan.image && (
            <div className="loan-hero-img">
              <img src={selectedLoan.image} alt={selectedLoan.name} />
              <div className="loan-hero-overlay" />
            </div>
          )}
          <div className="loan-hero-content">
            <div className="loan-hero-title">
              <h2>{selectedLoan.name}</h2>
              <span className="loan-rate-pill">{selectedLoan.interestRate || 0}% p.a.</span>
            </div>
            <div className="loan-metrics-grid">
              <div><small>Sanctioned</small><strong>{currency(selectedLoan.totalSanctionedAmount || selectedLoan.sanctionedAmount)}</strong></div>
              <div><small>Disbursed</small><strong>{currency(selectedLoan.sanctionedAmount)}</strong></div>
              <div><small>Outstanding</small><strong className="text-rose">{currency(selectedLoan.totalOutstanding)}</strong></div>
              <div><small>Principal paid</small><strong className="text-emerald">{currency(selectedLoan.principalPaid)}</strong></div>
              <div><small>Interest paid</small><strong>{currency(selectedLoan.interestPaid)}</strong></div>
            </div>
          </div>
        </section>

        <Panel
          title="Loan payment transactions"
          subtitle={`${filteredTx.length} records in history`}
          action={
            <div className="loan-tx-filters">
              <select value={txMonthFilter} onChange={(e) => setTxMonthFilter(e.target.value)} className="filter-select">
                <option value="all">All months</option>
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i + 1} value={String(i + 1).padStart(2, "0")}>{MONTH_NAMES[i]}</option>
                ))}
              </select>
              <select value={txYearFilter} onChange={(e) => setTxYearFilter(e.target.value)} className="filter-select">
                <option value="all">All years</option>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
              <select value={txKindFilter} onChange={(e) => setTxKindFilter(e.target.value)} className="filter-select">
                <option value="all">All types</option>
                <option value="emi">EMI</option>
                <option value="pre-emi">Pre-EMI</option>
                <option value="lumpsum">Lumpsum</option>
                <option value="other">Other</option>
              </select>
            </div>
          }
        >
          <div className="loan-tx-summary-strip">
            <span>Filtered Paid: <b>{currency(txTotalAmt)}</b></span>
            <span>Principal: <b className="text-emerald">{currency(txPrincipal)}</b></span>
            <span>Interest: <b className="text-rose">{currency(txInterest)}</b></span>
          </div>

          <div className="table-scroll">
            <table>
              <thead>
                <tr><th>Date</th><th>Type</th><th>Principal</th><th>Interest</th><th>Total paid</th></tr>
              </thead>
              <tbody>
                {filteredTx.map((tx) => (
                  <tr key={tx.id || `${tx.date}-${tx.amount}`}>
                    <td>{tx.date}</td>
                    <td className="primary-cell">
                      <span className="tx-kind-tag">{tx.transactionType || tx.kind || "EMI"}</span>
                    </td>
                    <td className="text-emerald">{currency(tx.principal || 0)}</td>
                    <td className="text-rose">{currency(tx.interest || 0)}</td>
                    <td className="amount-cell">{currency(tx.amount || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!filteredTx.length && <EmptyState message="No transactions match the selected filters." />}
        </Panel>
      </div>
    );
  }

  return (
    <div className="view-stack">
      <section className="metric-grid">
        <MetricCard label="Active loans" value={String(loans.length)} icon={Landmark} tone="peach" />
        <MetricCard label="Loan outstanding" value={currency(totalOutstandingLoans)} icon={TrendingDown} tone="rose" />
        <MetricCard label="I owe (Personal)" value={currency(totalOwe)} icon={HandCoins} tone="peach" />
        <MetricCard label="Owed to me" value={currency(totalOwed)} icon={TrendingUp} tone="mint" />
      </section>

      {/* Active Loans Section */}
      <Panel title="Active loans" subtitle={`${loans.length} loans configured in app`}>
        <div className="loans-card-grid">
          {loans.map((loan) => {
            const principal = Number(loan.principalPaid || 0);
            const interest = Number(loan.interestPaid || 0);
            const totalPaid = principal + interest;
            const sanctioned = Number(loan.sanctionedAmount || loan.totalSanctionedAmount || 1);
            const progress = sanctioned > 0 ? Math.min(100, (principal / sanctioned) * 100) : 0;
            const txCount = (loan.transactions || []).length;

            return (
              <div key={loan.id} className="loan-card">
                {loan.image && (
                  <div className="loan-card-img-wrap">
                    <img src={loan.image} alt={loan.name} className="loan-card-img" />
                    <div className="loan-card-overlay" />
                    <div className="loan-overlay-title">
                      <h3>{loan.name}</h3>
                      <span className="rate-badge">{loan.interestRate || 0}% p.a.</span>
                    </div>
                  </div>
                )}

                <div className="loan-card-content">
                  {!loan.image && (
                    <div className="loan-card-plain-header">
                      <h3>{loan.name}</h3>
                      <span className="rate-badge">{loan.interestRate || 0}% p.a.</span>
                    </div>
                  )}

                  <div className="loan-stats-grid">
                    <div>
                      <small>Total sanctioned</small>
                      <strong>{currency(loan.totalSanctionedAmount || loan.sanctionedAmount)}</strong>
                    </div>
                    <div>
                      <small>Disbursed</small>
                      <strong>{currency(loan.sanctionedAmount)}</strong>
                    </div>
                    <div>
                      <small>Outstanding</small>
                      <strong className="text-rose">{currency(loan.totalOutstanding)}</strong>
                    </div>
                    <div>
                      <small>Total paid</small>
                      <strong className="text-emerald">{currency(totalPaid)}</strong>
                    </div>
                  </div>

                  <div className="loan-progress-wrap">
                    <div className="loan-progress-meta">
                      <span>Principal repayment progress</span>
                      <b>{Math.round(progress)}%</b>
                    </div>
                    <div className="loan-progress-bar">
                      <div className="loan-progress-fill" style={{ width: `${progress}%` }} />
                    </div>
                  </div>

                  <div className="loan-card-footer">
                    <span className="tx-count-pill">{txCount} transactions</span>
                    <button
                      className="view-tx-btn"
                      onClick={() => {
                        setSelectedLoan(loan);
                        setTxMonthFilter("all");
                        setTxYearFilter("all");
                        setTxKindFilter("all");
                      }}
                    >
                      <Eye size={13} /> View transactions
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {!loans.length && <EmptyState message="No active loans recorded in this snapshot." />}
      </Panel>

      {/* Personal Debts Section */}
      <Panel title="Personal debts" subtitle={`${debts.length} personal debt records`}>
        <div className="table-scroll">
          <table>
            <thead>
              <tr><th>Person</th><th>Type</th><th>Date</th><th>Description</th><th>Amount</th></tr>
            </thead>
            <tbody>
              {debts.map((d) => (
                <tr key={d.id}>
                  <td className="primary-cell">{d.personName}</td>
                  <td>
                    <span className={`debt-type-pill ${d.type === "owe" ? "owe-pill" : "owed-pill"}`}>
                      {d.type === "owe" ? "I Owe" : "Owed to Me"}
                    </span>
                  </td>
                  <td>{d.date}</td>
                  <td>{d.description || "—"}</td>
                  <td className={`amount-cell ${d.type === "owe" ? "negative" : "positive"}`}>
                    {currency(d.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!debts.length && <EmptyState message="No personal debts recorded." />}
      </Panel>
    </div>
  );
}

// -------------------------------------------------------------
// 5. PROPERTIES VIEW WITH PHOTOS & EXTERNAL LINKS
// -------------------------------------------------------------
function PropertiesView({ properties }: { properties: AnyRecord[] }) {
  const totalValue = properties.filter((p) => !p.loanInProgress).reduce((s, p) => s + (Number(p.totalSqft || 0) * Number(p.currentRatePerSqft || 0)), 0);
  const totalPurchase = properties.filter((p) => !p.loanInProgress).reduce((s, p) => s + (Number(p.totalSqft || 0) * Number(p.purchaseRatePerSqft || 0)), 0);
  const totalAppreciation = totalValue - totalPurchase;
  const totalSqft = properties.reduce((s, p) => s + Number(p.totalSqft || 0), 0);

  return (
    <div className="view-stack">
      <section className="metric-grid">
        <MetricCard label="Properties owned" value={String(properties.length)} icon={Building2} tone="mint" />
        <MetricCard label="Current valuation" value={currency(totalValue)} icon={CircleDollarSign} tone="blue" />
        <MetricCard label="Net appreciation" value={currency(totalAppreciation)} icon={totalAppreciation >= 0 ? TrendingUp : TrendingDown} tone={totalAppreciation >= 0 ? "lavender" : "rose"} note={totalPurchase > 0 ? `+${((totalAppreciation / totalPurchase) * 100).toFixed(1)}% total gain` : ""} />
        <MetricCard label="Total area" value={`${totalSqft.toLocaleString("en-IN")} sqft`} icon={Layers} tone="peach" />
      </section>

      <Panel title="Real estate portfolio" subtitle="Properties configured with photos, valuation rates, and document links">
        <div className="properties-card-grid">
          {properties.map((p) => {
            const purchaseVal = Number(p.totalSqft || 0) * Number(p.purchaseRatePerSqft || 0);
            const currentVal = Number(p.totalSqft || 0) * Number(p.currentRatePerSqft || 0);
            const appreciation = currentVal - purchaseVal;
            const pct = purchaseVal > 0 ? (appreciation / purchaseVal) * 100 : 0;

            return (
              <article key={p.id} className="property-card">
                {p.image ? (
                  <div className="property-img-wrap">
                    <img src={p.image} alt={p.name} className="property-img" />
                    <div className="property-img-overlay" />
                    <div className="property-img-title">
                      <h3>{p.name}</h3>
                      {p.description && <p>{p.description}</p>}
                    </div>
                  </div>
                ) : (
                  <div className="property-plain-header">
                    <h3>{p.name}</h3>
                    {p.description && <p>{p.description}</p>}
                  </div>
                )}

                <div className="property-card-body">
                  {p.loanInProgress && (
                    <div className="property-loan-banner">
                      <Lock size={12} /> Loan in progress · Excluded from active net worth
                    </div>
                  )}

                  <div className="property-metrics-row">
                    <div>
                      <small>Purchase value</small>
                      <strong>{currency(purchaseVal)}</strong>
                    </div>
                    <div>
                      <small>Current valuation</small>
                      <strong>{currency(currentVal)}</strong>
                    </div>
                    <div className="text-right">
                      <small>Appreciation</small>
                      <strong className={appreciation >= 0 ? "text-emerald" : "text-rose"}>
                        {appreciation >= 0 ? "+" : ""}{pct.toFixed(1)}%
                      </strong>
                    </div>
                  </div>

                  <p className="property-sqft-detail">
                    {p.totalSqft} sqft · ₹{Number(p.purchaseRatePerSqft || 0).toLocaleString("en-IN")}/sqft → ₹{Number(p.currentRatePerSqft || 0).toLocaleString("en-IN")}/sqft
                  </p>

                  {(p.locationUrl || p.driveUrl) && (
                    <div className="property-links-row">
                      {p.locationUrl && (
                        <a href={p.locationUrl} target="_blank" rel="noopener noreferrer" className="prop-link-pill link-maps">
                          <MapPin size={13} /> Location
                        </a>
                      )}
                      {p.driveUrl && (
                        <a href={p.driveUrl} target="_blank" rel="noopener noreferrer" className="prop-link-pill link-drive">
                          <FolderOpen size={13} /> Documents
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        {!properties.length && <EmptyState message="No properties recorded in this snapshot." />}
      </Panel>
    </div>
  );
}

// -------------------------------------------------------------
// 6. PROFILE VIEW
// -------------------------------------------------------------
function ProfileView({ profile, policies }: { profile: AnyRecord; policies: AnyRecord[] }) {
  const dependents = Array.isArray(profile?.dependents) ? profile.dependents : [];
  const aliases = Array.isArray(profile?.aliases) ? profile.aliases : [];
  const claimFlows = Array.isArray(profile?.claimFlows) ? profile.claimFlows : [];
  const personName = (id: string) => id === "primary" ? profile?.name || "Primary insured" : dependents.find((dependent: AnyRecord) => dependent.id === id)?.name || "Unknown person";
  const flowTitle = (flow: AnyRecord) => flow.eventType?.toLowerCase() === "death"
    ? `Death of ${personName(flow.insuredPersonId)}`
    : `${personName(flow.insuredPersonId)} is ${flow.eventType === "Hospitalization" ? "Hospitalized" : `affected by ${flow.eventType || "an emergency"}`}`;

  return (
    <div className="view-stack">
      <section className="metric-grid">
        <MetricCard label="Profile" value={profile?.name || "Not configured"} icon={UserRound} tone="mint" />
        <MetricCard label="Dependents" value={String(dependents.length)} icon={UsersRound} tone="lavender" />
      </section>

      <Panel title="My Profile" subtitle="Names and dependents configured in the app">
        <div className="profile-view-grid">
          <div className="profile-person-card">
            <div className="profile-avatar-large"><UserRound size={22} /></div>
            <div><small>Primary insured</small><strong>{profile?.name || "Not configured"}</strong></div>
          </div>
          <div className="profile-dependents-card">
            <h3>Other registered names</h3>
            {aliases.length ? <div className="profile-alias-list">{aliases.map((alias: string) => <span key={alias}>{alias}</span>)}</div> : <p className="profile-empty-copy">No alternate names configured.</p>}
          </div>
          <div className="profile-dependents-card">
            <h3>Dependents</h3>
            {dependents.length ? (
              <div className="profile-dependent-list">
                {dependents.map((dependent: AnyRecord) => (
                  <div key={dependent.id} className="profile-dependent-row">
                    <span className="profile-dependent-avatar"><UserRound size={14} /></span>
                    <div>
                      <strong>{dependent.name}</strong>
                      <small>{dependent.type}</small>
                      {(Array.isArray(dependent.aliases) ? dependent.aliases : []).map((alias: string) => <small key={alias}>Also known as {alias}</small>)}
                    </div>
                  </div>
                ))}
              </div>
            ) : <EmptyState message="No dependents configured in this snapshot." />}
          </div>
        </div>
      </Panel>

      <Panel title="Emergency claim flows" subtitle="Step-by-step guides configured in the app">
        {claimFlows.length ? (
          <div className="profile-flow-list">
            {claimFlows.map((flow: AnyRecord) => (
              <article key={flow.id} className="profile-flow-card">
                <h3>{flowTitle(flow)}</h3>
                {(Array.isArray(flow.steps) ? flow.steps : []).map((step: AnyRecord, index: number) => {
                  const policy = policies.find((item) => item.id === step.insurancePolicyId);
                  return (
                    <div key={step.id || index} className="profile-flow-step">
                      <strong>Step {index + 1}{policy ? ` · ${policy.name}` : ""}</strong>
                      {step.description && <p>{step.description}</p>}
                      {step.benefit && <p><b>{step.benefit}</b>{step.benefitDescription ? ` · ${step.benefitDescription}` : ""}</p>}
                      {step.linkUrl && <a href={step.linkUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} /> Open configured link</a>}
                    </div>
                  );
                })}
              </article>
            ))}
          </div>
        ) : <EmptyState message="No emergency flows configured in this snapshot." />}
      </Panel>
    </div>
  );
}

// -------------------------------------------------------------
// 7. INSURANCE VIEW WITH READ-ONLY POLICY DETAILS
// -------------------------------------------------------------
function InsuranceView({ policies, profile }: { policies: AnyRecord[]; profile: AnyRecord }) {
  const [typeFilter, setTypeFilter] = useState("All types");
  const [nameFilter, setNameFilter] = useState("All names");
  const [selectedBenefits, setSelectedBenefits] = useState<AnyRecord | null>(null);

  const types = ["All types", ...Array.from(new Set(policies.map((policy) => String(policy.type || "Other"))))];
  const aliases = Array.isArray(profile?.aliases) ? profile.aliases.filter((name: string) => name.trim()) : [];
  const mainNames = [...new Set([profile?.name, ...aliases].filter(Boolean))] as string[];
  const dependentNames = (Array.isArray(profile?.dependents) ? profile.dependents : []).flatMap((dependent: AnyRecord) => [dependent.name, ...(Array.isArray(dependent.aliases) ? dependent.aliases : [])]
    .filter(Boolean)
    .map((name: string) => ({ id: dependent.id, name })));
  const coveredPeople = [
    ...(profile?.name ? [{ id: "primary", name: profile.name, type: "Self", aliases }] : []),
    ...(Array.isArray(profile?.dependents) ? profile.dependents : []),
  ];
  const filteredPolicies = policies.filter((policy) => {
    const matchesType = typeFilter === "All types" || policy.type === typeFilter;
    const selectedIdentity = nameFilter.startsWith("primary:")
      ? "primary"
      : nameFilter.startsWith("dependent:") ? nameFilter.slice(10).split(":")[0] : nameFilter;
    const selectedPerson = coveredPeople.find((person: AnyRecord) => person.id === selectedIdentity);
    const selectedNames = selectedIdentity === "primary"
      ? mainNames
      : selectedPerson ? [selectedPerson.name, ...(Array.isArray(selectedPerson.aliases) ? selectedPerson.aliases : [])] : [];
    const coveredIds = Array.isArray(policy.coveredDependentIds) ? policy.coveredDependentIds : [];
    const coveredNames = policy.coveredDependentNames || {};
    const matchesName = nameFilter === "All names"
      || policy.primaryInsuredId === selectedIdentity
      || coveredIds.includes(selectedIdentity)
      || selectedNames.includes(policy.primaryInsuredName || "")
      || selectedNames.includes(coveredNames[selectedIdentity] || "");
    return matchesType && matchesName;
  });
  const totalSumInsured = policies.reduce((sum, policy) => sum + Number(policy.sumInsured || 0), 0);
  const totalMonthlyPremium = policies.reduce((sum, policy) => sum + Number(policy.monthlyPremium || 0), 0);
  const totalBenefits = policies.reduce((sum, policy) => sum + (Array.isArray(policy.benefits) ? policy.benefits.length : 0), 0);

  const getCoverageSummary = (policy: AnyRecord) => {
    const dependents = Array.isArray(profile?.dependents) ? profile.dependents : [];
    const primaryId = policy.primaryInsuredId || (profile?.name ? "primary" : "");
    const primaryName = policy.primaryInsuredName || (!primaryId || primaryId === "primary"
      ? (profile?.name || "")
      : dependents.find((dependent: AnyRecord) => dependent.id === primaryId)?.name || "");
    const covered = (Array.isArray(policy.coveredDependentIds) ? policy.coveredDependentIds : [])
      .map((id: string) => coveredPeople.find((person: AnyRecord) => person.id === id))
      .filter(Boolean);

    if (!primaryName) return "";
    if (!covered.length) return `Insured for ${primaryName} (Primary)`;
    const coveredNames = covered.map((dependent: AnyRecord) => `${policy.coveredDependentNames?.[dependent.id] || dependent.name} (${dependent.type})`).join(" and ");
    return `Insured for ${primaryName} (Primary) and ${coveredNames}`;
  };

  if (selectedBenefits) {
    const benefits = Array.isArray(selectedBenefits.benefits) ? selectedBenefits.benefits : [];
    return (
      <div className="view-stack">
        <button className="insurance-back-button" onClick={() => setSelectedBenefits(null)}>
          <ChevronLeft size={15} /> Back to Insurance
        </button>
        <Panel title={`${selectedBenefits.name || "Insurance"} benefits`} subtitle={selectedBenefits.type || "Insurance policy"}>
          <div className="insurance-benefits-list">
            {getCoverageSummary(selectedBenefits) && (
              <div className="insurance-benefit-row">
                <span className="insurance-benefit-check"><Check size={14} /></span>
                <span>{getCoverageSummary(selectedBenefits)}</span>
              </div>
            )}
            {benefits.map((benefit: string, index: number) => (
                <div key={`${benefit}-${index}`} className="insurance-benefit-row">
                  <span className="insurance-benefit-check"><Check size={14} /></span>
                  <span>{benefit}</span>
                </div>
            ))}
          </div>
          {!benefits.length && !getCoverageSummary(selectedBenefits) && <EmptyState message="No benefits have been recorded for this policy." />}
        </Panel>
      </div>
    );
  }

  return (
    <div className="view-stack">
      <section className="metric-grid">
        <MetricCard label="Policies" value={String(policies.length)} icon={ShieldCheck} tone="mint" />
        <MetricCard label="Total sum insured" value={currency(totalSumInsured)} icon={CircleDollarSign} tone="blue" />
        <MetricCard label="Monthly premium" value={currency(totalMonthlyPremium)} icon={Wallet} tone="rose" />
        <MetricCard label="Benefits listed" value={String(totalBenefits)} icon={HeartPulse} tone="lavender" />
      </section>

      <Panel
        title="My Insurance"
        subtitle="Insurance policies and coverage configured in the app"
        action={
          <div className="insurance-filter-row">
            <select className="filter-select" value={nameFilter} onChange={(event) => setNameFilter(event.target.value)} aria-label="Filter by insured name">
              <option value="All names">All names</option>
              {mainNames.map((name, index) => <option key={`${name}-${index}`} value={`primary:${index}`}>{name}</option>)}
              {dependentNames.map((dependent, index) => <option key={`${dependent.id}-${index}`} value={`dependent:${dependent.id}:${encodeURIComponent(dependent.name)}`}>{dependent.name}</option>)}
            </select>
            <select className="filter-select" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} aria-label="Filter by insurance type">
              {types.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </div>
        }
      >
        <div className="properties-card-grid">
          {filteredPolicies.map((policy) => (
            <article key={policy.id} className="property-card insurance-card">
              {policy.image ? (
                <div className="property-img-wrap">
                  <img src={policy.image} alt={policy.name || "Insurance policy"} className="property-img" />
                  <div className="property-img-overlay" />
                  <span className="insurance-type-badge">{policy.type || "Other"}</span>
                  <div className="property-img-title"><h3>{policy.name}</h3></div>
                </div>
              ) : (
                <div className="property-plain-header">
                  <span className="insurance-type-badge insurance-type-badge-inline">{policy.type || "Other"}</span>
                  <h3>{policy.name}</h3>
                </div>
              )}

              <div className="property-card-body">
                <div className="property-metrics-row insurance-metrics-row">
                  <div><small>Sum insured</small><strong>{currency(Number(policy.sumInsured || 0))}</strong></div>
                  <div><small>Monthly premium</small><strong>{currency(Number(policy.monthlyPremium || 0))}</strong></div>
                  <div className="text-right"><small>Benefits</small><strong>{Array.isArray(policy.benefits) ? policy.benefits.length : 0}</strong></div>
                </div>

                {policy.description && <p className="insurance-description">{policy.description}</p>}
                {policy.phoneNumber && <a href={`tel:${policy.phoneNumber}`} className="insurance-phone-link"><Phone size={13} /> {policy.phoneNumber}</a>}
                {getCoverageSummary(policy) && <p className="insurance-covered-label">{getCoverageSummary(policy)}</p>}
                {policy.phoneNumber && <a href={`tel:${policy.phoneNumber}`} className="insurance-phone-link"><Phone size={13} /> {policy.phoneNumber}</a>}

                <div className="property-links-row">
                  {policy.documentsUrl && (
                    <a href={policy.documentsUrl} target="_blank" rel="noopener noreferrer" className="prop-link-pill link-drive">
                      <FolderOpen size={13} /> Documents
                    </a>
                  )}
                  <button className="insurance-benefits-button" onClick={() => setSelectedBenefits(policy)}>
                    <Eye size={13} /> Benefits ({Array.isArray(policy.benefits) ? policy.benefits.length : 0})
                  </button>
                  {policy.appWebsiteUrl && (
                    <a href={policy.appWebsiteUrl} target="_blank" rel="noopener noreferrer" className="prop-link-pill link-drive">
                      <ExternalLink size={13} /> Open App/Website
                    </a>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
        {!policies.length && <EmptyState message="No insurance policies recorded in this snapshot." />}
        {policies.length > 0 && !filteredPolicies.length && <EmptyState message="No policies match these filters." />}
      </Panel>
    </div>
  );
}

// -------------------------------------------------------------
// 7. CURRENT AVAILABILITY REPORT AS A SEPARATE SECTION
// -------------------------------------------------------------
function AvailabilityView({ totalSB, totalFD, totalEPF, totalInvested, totalLockedIn, sections }: {
  totalSB: number;
  totalFD: number;
  totalEPF: number;
  totalInvested: number;
  totalLockedIn: number;
  sections: Section[];
}) {
  const totalTracked = totalSB + totalFD + totalEPF + totalInvested;
  const liquidAvailable = Math.max(0, totalTracked - totalLockedIn);

  const parkedData = useMemo(() => [
    { name: "Savings Bank", value: Math.max(0, totalSB), color: "#0284c7" },
    { name: "Fixed Deposits", value: totalFD, color: "#d97706" },
    { name: "EPF / PPF", value: totalEPF, color: "#059669" },
    { name: "Invested", value: totalInvested, color: "#7c3aed" },
  ].filter((d) => d.value > 0), [totalSB, totalFD, totalEPF, totalInvested]);

  const lockInData = useMemo(() => [
    { name: "Available (Liquid)", value: liquidAvailable, color: "#10b981" },
    { name: "Locked-In", value: totalLockedIn, color: "#ef4444" },
  ].filter((d) => d.value > 0), [liquidAvailable, totalLockedIn]);

  const fundBalances = useMemo(() => {
    return sections
      .filter((s) => s.id !== "investment-fund" && s.id !== "wife-investments")
      .map((s) => {
        const bal = (s.expenses || []).reduce((sum, e) => {
          const currentBal = (Number(e.totalAllocated) || 0) - (Number(e.totalSpent) || 0);
          return sum + Math.max(0, currentBal);
        }, 0);
        return { id: s.id, name: s.name.replace(/ Fund$/, ""), balance: bal };
      })
      .filter((f) => f.balance > 0);
  }, [sections]);

  return (
    <div className="view-stack">
      <section className="metric-grid">
        <MetricCard label="Savings Bank (SB)" value={currency(totalSB)} icon={Wallet} tone="blue" note="Liquid checking / balance funds" />
        <MetricCard label="Fixed Deposits (FD)" value={currency(totalFD)} icon={Landmark} tone="peach" note="Secured deposits" />
        <MetricCard label="Retirement (EPF/PPF)" value={currency(totalEPF)} icon={ShieldCheck} tone="mint" note="Provident funds" />
        <MetricCard label="Invested capital" value={currency(totalInvested)} icon={TrendingUp} tone="lavender" note="Market portfolios" />
      </section>

      <div className="chart-grid">
        <Panel title="Where your money is parked" subtitle="Asset allocation across liquid and locked funds">
          <div className="donut-layout">
            <div className="donut-chart">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
                  <Pie data={parkedData} dataKey="value" nameKey="name" innerRadius={46} outerRadius={68} paddingAngle={3} stroke="none">
                    {parkedData.map((item) => (
                      <Cell key={item.name} fill={item.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value: number) => currency(value)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="legend-list">
              {parkedData.map((item) => (
                <div className="legend-row" key={item.name}>
                  <i style={{ background: item.color }} />
                  <span>{item.name}</span>
                  <b>{currency(item.value)}</b>
                </div>
              ))}
            </div>
          </div>
        </Panel>

        <Panel title="Available vs. Locked-in" subtitle="Liquidity overview of your tracked wealth">
          <div className="donut-layout">
            <div className="donut-chart">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
                  <Pie data={lockInData} dataKey="value" nameKey="name" innerRadius={46} outerRadius={68} paddingAngle={3} stroke="none">
                    {lockInData.map((item) => (
                      <Cell key={item.name} fill={item.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value: number) => currency(value)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="legend-list">
              {lockInData.map((item) => (
                <div className="legend-row" key={item.name}>
                  <i style={{ background: item.color }} />
                  <span>{item.name}</span>
                  <b>{currency(item.value)}</b>
                </div>
              ))}
            </div>
          </div>
          {totalLockedIn > 0 && (
            <div className="locked-in-notice">
              <AlertCircle size={14} />
              <span>{currency(totalLockedIn)} is currently in lock-in period (FDs, locked investments or EPF).</span>
            </div>
          )}
        </Panel>
      </div>

      {fundBalances.length > 0 && (
        <Panel title="Fund balances" subtitle="Current reserves remaining across categorized funds">
          <div className="fund-balance-grid">
            {fundBalances.map((fund) => (
              <div key={fund.id} className="fund-balance-card">
                <span className="fund-name">{fund.name}</span>
                <strong className="fund-val">{currency(fund.balance)}</strong>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}

// -------------------------------------------------------------
// SAVINGS (FD / PF) VIEW
// -------------------------------------------------------------
function SavingsView({ deposits }: { deposits: AnyRecord }) {
  const fds: AnyRecord[] = deposits.fds || [];
  const epf = deposits.epf || null;
  const totalFD = fds.reduce((s, fd) => s + Number(fd.investedAmount || 0), 0);
  const totalEPF = Number(epf?.totalAccumulated || 0);
  const totalSavings = totalFD + totalEPF;

  return (
    <div className="view-stack">
      <section className="metric-grid metric-grid-three">
        <MetricCard label="Fixed Deposits" value={currency(totalFD)} icon={Landmark} tone="peach" note={`${fds.length} FDs configured`} />
        <MetricCard label="EPF / PPF" value={currency(totalEPF)} icon={ShieldCheck} tone="mint" note="Provident fund accumulation" />
        <MetricCard label="Total Savings" value={currency(totalSavings)} icon={PiggyBank} tone="blue" note="FD + EPF/PPF combined" />
      </section>

      {fds.length > 0 && (
        <Panel title="Fixed Deposits" subtitle={`${fds.length} FDs on record`}>
          <div className="savings-fd-grid">
            {fds.map((fd, i) => {
              const isLocked = fd.isLockedIn;
              const maturityDate = fd.maturityDate || fd.endDate || "";
              const invested = Number(fd.investedAmount || 0);
              const rate = Number(fd.interestRate || 0);
              const estimated = invested > 0 && rate > 0 && maturityDate
                ? invested * Math.pow(1 + rate / 100, 1) // simple 1-year estimate
                : 0;
              return (
                <div key={fd.id || i} className="fd-card">
                  <div className="fd-card-header">
                    <div>
                      <h3 className="fd-bank-name">{fd.bankName || fd.name || "FD"}</h3>
                      {fd.accountNumber && <small className="fd-acct">{fd.accountNumber}</small>}
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                      {rate > 0 && <span className="fd-rate-pill">{rate}% p.a.</span>}
                      {isLocked && <span className="fd-locked-pill"><Lock size={9} /> Locked</span>}
                    </div>
                  </div>
                  <div className="fd-metrics">
                    <div>
                      <span className="sub-label">Invested</span>
                      <strong className="sub-val">{currency(invested)}</strong>
                    </div>
                    {maturityDate && (
                      <div>
                        <span className="sub-label">Maturity</span>
                        <strong className="sub-val" style={{ fontSize: 11 }}>{maturityDate}</strong>
                      </div>
                    )}
                    {estimated > invested && (
                      <div>
                        <span className="sub-label">Est. returns</span>
                        <strong className="sub-val text-emerald">{currency(estimated - invested)}</strong>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      )}

      {epf && (
        <Panel title="EPF / PPF" subtitle="Provident fund details">
          <div className="epf-detail-card">
            <div className="epf-metrics-row">
              <div>
                <span className="sub-label">Total accumulated</span>
                <strong className="sub-val">{currency(epf.totalAccumulated || 0)}</strong>
              </div>
              {epf.employeeContribution > 0 && (
                <div>
                  <span className="sub-label">Employee contribution</span>
                  <strong className="sub-val">{currency(epf.employeeContribution)}</strong>
                </div>
              )}
              {epf.employerContribution > 0 && (
                <div>
                  <span className="sub-label">Employer contribution</span>
                  <strong className="sub-val">{currency(epf.employerContribution)}</strong>
                </div>
              )}
              {epf.interestEarned > 0 && (
                <div>
                  <span className="sub-label">Interest earned</span>
                  <strong className="sub-val text-emerald">{currency(epf.interestEarned)}</strong>
                </div>
              )}
              {epf.isLockedIn !== undefined && (
                <div>
                  <span className="sub-label">Status</span>
                  <strong className="sub-val">{epf.isLockedIn ? <span className="text-rose">Locked</span> : <span className="text-emerald">Liquid</span>}</strong>
                </div>
              )}
            </div>
          </div>
        </Panel>
      )}

      {!fds.length && !epf && <EmptyState message="No FD or EPF/PPF data found in this snapshot." />}
    </div>
  );
}

// -------------------------------------------------------------
// ASSETS & LIABILITIES VIEW
// -------------------------------------------------------------
// -------------------------------------------------------------
// 8. ASSETS VIEW — SEGMENT CARDS (CASH, METALS, PROPERTY, RETIREMENT, MARKET)
// -------------------------------------------------------------
function formatDateLabel(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

const METAL_META: Record<string, { label: string; from: string; to: string; icon: typeof Coins }> = {
  "Gold 22K": { label: "Gold 22K", from: "#a9741a", to: "#e2b552", icon: Coins },
  "Gold 24K": { label: "Gold 24K", from: "#8f6110", to: "#d8a93c", icon: Coins },
  Silver: { label: "Silver", from: "#5b6b7b", to: "#a9b8c6", icon: Gem },
  Platinum: { label: "Platinum", from: "#46566b", to: "#8b9cb1", icon: Gem },
};

const METAL_ORDER = ["Gold 22K", "Gold 24K", "Silver", "Platinum"];

function PropertyScene() {
  return (
    <svg className="property-scene" viewBox="0 0 320 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="psSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d5ebe0" />
          <stop offset="1" stopColor="#f7fbf8" />
        </linearGradient>
        <linearGradient id="psHill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c6dfd2" />
          <stop offset="1" stopColor="#a6cbb7" />
        </linearGradient>
      </defs>
      <rect width="320" height="150" fill="url(#psSky)" />
      <circle className="ps-sun" cx="262" cy="34" r="16" fill="#f7d488" />
      <g className="ps-cloud ps-cloud-a" fill="#ffffff" opacity="0.9">
        <ellipse cx="0" cy="0" rx="16" ry="7" />
        <ellipse cx="13" cy="-3" rx="11" ry="8" />
        <ellipse cx="-12" cy="1" rx="9" ry="6" />
      </g>
      <g className="ps-cloud ps-cloud-b" fill="#ffffff" opacity="0.7">
        <ellipse cx="0" cy="0" rx="13" ry="6" />
        <ellipse cx="11" cy="-2" rx="9" ry="6" />
      </g>
      <path d="M0 104 L34 88 L70 100 L108 82 L150 98 L192 84 L232 98 L268 86 L320 102 L320 150 L0 150 Z" fill="url(#psHill)" />
      <rect x="16" y="104" width="4" height="20" fill="#8aa898" />
      <circle cx="18" cy="100" r="11" fill="#6fa98c" />
      <rect x="294" y="106" width="4" height="18" fill="#8aa898" />
      <circle cx="296" cy="102" r="9" fill="#7fb497" />

      <rect x="118" y="52" width="56" height="76" rx="3" fill="#fdfefd" stroke="#d9e7df" />
      <rect x="118" y="52" width="56" height="7" rx="3" fill="#3c8a6d" />
      {[60, 74, 88, 102].map((y) =>
        [126, 142, 158].map((x) => (
          <rect key={`${x}-${y}`} className="ps-window" x={x} y={y} width="10" height="9" rx="1.5" fill="#b9d8c8" />
        )),
      )}

      <rect x="40" y="78" width="58" height="50" fill="#fdfefd" stroke="#d9e7df" />
      <path d="M34 80 L69 50 L104 80 Z" fill="#2f7f63" />
      {[48, 62, 76].map((x) => (
        <rect key={x} className="ps-window" x={x} y={90} width="10" height="12" rx="1.5" fill="#f6cd86" />
      ))}
      <rect x="64" y="110" width="12" height="18" rx="1.5" fill="#3c8a6d" />

      <rect x="192" y="86" width="76" height="42" fill="#fdfefd" stroke="#d9e7df" />
      <path d="M186 88 L230 58 L274 88 Z" fill="#37876b" />
      {[200, 218, 236, 254].map((x) => (
        <rect key={x} className="ps-window" x={x} y={96} width="12" height="11" rx="1.5" fill="#b9d8c8" />
      ))}
      <rect x="222" y="114" width="14" height="14" rx="1.5" fill="#3c8a6d" />

      <rect y="126" width="320" height="24" fill="#dcebe2" />
    </svg>
  );
}

function AssetCard({ title, meta, share, headerStyle, watermark, scene, metrics, extra, footer, className }: {
  title: string;
  meta?: React.ReactNode;
  share?: number;
  headerStyle?: React.CSSProperties;
  watermark?: React.ReactNode;
  scene?: React.ReactNode;
  metrics: { label: string; value: string; tone?: string }[];
  extra?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}) {
  return (
    <article className={`asset-card${className ? ` ${className}` : ""}`}>
      <div className="asset-card-header" style={headerStyle}>
        {scene}
        {watermark && <span className="asset-header-watermark">{watermark}</span>}
        <div className="asset-img-overlay" />
        <div className="asset-header-content">
          <div>
            <h3>{title}</h3>
            {meta && <div className="asset-meta-chips">{meta}</div>}
          </div>
          {typeof share === "number" && (
            <div className="asset-share-badge">{Math.round(share)}%</div>
          )}
        </div>
      </div>
      <div className="asset-card-body">
        <div className="asset-metrics-row">
          {metrics.map((metric) => (
            <div key={metric.label}>
              <small>{metric.label}</small>
              <strong className={metric.tone || ""}>{metric.value}</strong>
            </div>
          ))}
        </div>
        {extra}
        {footer && <div className="asset-footer-row">{footer}</div>}
      </div>
    </article>
  );
}

function AssetsView({ properties, deposits, metals, metalRates, investments, totalSB, debts, loans }: {
  properties: AnyRecord[];
  deposits: AnyRecord;
  metals: AnyRecord[];
  metalRates: AnyRecord;
  investments: AnyRecord[];
  totalSB: number;
  debts: AnyRecord[];
  loans: AnyRecord[];
}) {
  const fds: AnyRecord[] = deposits.fds || [];
  const otherSavings: AnyRecord[] = deposits.otherSavings || [];
  const epf = deposits.epf || null;

  const activeProperties = properties.filter((item) => !item.loanInProgress);
  const excludedProperties = properties.length - activeProperties.length;
  const propertyValue = activeProperties.reduce((sum, item) => sum + Number(item.totalSqft || 0) * Number(item.currentRatePerSqft || 0), 0);
  const propertyPurchase = activeProperties.reduce((sum, item) => sum + Number(item.totalSqft || 0) * Number(item.purchaseRatePerSqft || 0), 0);
  const propertySqft = activeProperties.reduce((sum, item) => sum + Number(item.totalSqft || 0), 0);
  const propertyGain = propertyValue - propertyPurchase;
  const propertyGainPct = propertyPurchase > 0 ? (propertyGain / propertyPurchase) * 100 : 0;

  const totalFD = fds.reduce((sum, fd) => sum + Number(fd.investedAmount || 0), 0);
  const fdMaturityValue = fds.reduce((sum, fd) => sum + Number(fd.maturityAmount || 0), 0);
  const fdLocked = fds.filter((fd) => fd.isLockedIn).reduce((sum, fd) => sum + Number(fd.investedAmount || 0), 0);
  const fdWeightedRate = totalFD > 0
    ? fds.reduce((sum, fd) => sum + Number(fd.rateOfInterest || 0) * Number(fd.investedAmount || 0), 0) / totalFD
    : 0;
  const nextFD = [...fds]
    .filter((fd) => fd.maturityDate)
    .sort((a, b) => String(a.maturityDate).localeCompare(String(b.maturityDate)))[0];

  const otherSavingsTotal = otherSavings.reduce((sum, item) => sum + Number(item.totalAmount || 0), 0);
  const cashAndBank = totalSB + otherSavingsTotal;
  const cashTotal = cashAndBank + totalFD;
  const totalEPF = Number(epf?.totalAccumulated || 0);

  const rateFor = (type: string) => Number(
    type === "Gold 22K" ? metalRates.gold22k
      : type === "Gold 24K" ? metalRates.gold24k
        : type === "Silver" ? metalRates.silver
          : metalRates.platinum || 0,
  );

  const metalGroups = METAL_ORDER.map((type) => {
    const items = metals.filter((item) => (item.type || "Gold 22K") === type);
    const weight = items.reduce((sum, item) => sum + Number(item.weight || 0), 0);
    const purchased = items.reduce((sum, item) => sum + Number(item.purchasedValue || 0), 0);
    const rate = rateFor(type);
    const value = weight * rate;
    const gain = value - purchased;
    const gainPct = purchased > 0 ? (gain / purchased) * 100 : 0;
    return { type, meta: METAL_META[type], items, weight, purchased, rate, value, gain, gainPct };
  }).filter((group) => group.items.length > 0);
  const metalsTotal = metalGroups.reduce((sum, group) => sum + group.value, 0);

  const marketCurrent = investments.reduce((sum, item) => sum + Number(item.currentValue || 0), 0);
  const marketInvested = investments.reduce((sum, item) => sum + Number(item.invested || 0), 0);
  const marketGain = marketCurrent - marketInvested;
  const marketGainPct = marketInvested > 0 ? (marketGain / marketInvested) * 100 : 0;
  const topHoldings = [...investments].sort((a, b) => Number(b.currentValue || 0) - Number(a.currentValue || 0)).slice(0, 3);

  const totalAssets = cashTotal + metalsTotal + propertyValue + totalEPF + marketCurrent;
  const cashInvestmentsTotal = cashTotal + totalEPF + marketCurrent;
  const liabilities = debts.filter((item) => item.type === "owe").reduce((sum, item) => sum + Number(item.amount || 0), 0)
    + loans.reduce((sum, item) => sum + Number(item.totalOutstanding || 0), 0);
  const netWorth = totalAssets - liabilities;
  const shareOf = (value: number) => (totalAssets > 0 ? (value / totalAssets) * 100 : 0);
  const gramLabel = (weight: number) => `${Number(weight.toFixed(2)).toLocaleString("en-IN")} g`;

  return (
    <div className="view-stack">
      <section className="metric-grid">
        <MetricCard
          label="Cash, Inv & Deposits"
          value={currency(cashInvestmentsTotal)}
          icon={Banknote}
          tone="blue"
          note={`Cash/FD ${currency(cashTotal)} · Market ${currency(marketCurrent)} · EPF ${currency(totalEPF)}`}
        />
        <MetricCard
          label="Precious metals"
          value={currency(metalsTotal)}
          icon={Coins}
          tone="peach"
          note="Gold, silver & platinum clubbed"
        />
        <MetricCard
          label="Immovables"
          value={currency(propertyValue)}
          icon={Building2}
          tone="mint"
          note={`${activeProperties.length} properties · ${propertySqft.toLocaleString("en-IN")} sqft`}
        />
        <MetricCard
          label="Total assets"
          value={currency(totalAssets)}
          icon={Landmark}
          tone="lavender"
          note={liabilities > 0 ? `Net ${currency(netWorth)} after ${currency(liabilities)} liabilities` : "No tracked liabilities"}
        />
      </section>

      <div className="assets-columns-grid">
        {/* Column 1: Cash, Investments and Deposits */}
        <Panel
          title="Cash, Investments and Deposits"
          subtitle="Savings bank, fixed deposits, provident fund & market portfolios"
          action={<span className="segment-total">{currency(cashInvestmentsTotal)}</span>}
        >
          {cashInvestmentsTotal > 0 ? (
            <div className="asset-col-cards">
              {cashAndBank > 0 && (
                <AssetCard
                  title="Cash & bank"
                  meta={(
                    <>
                      <span><Wallet size={10} /> Savings bank</span>
                      {otherSavings.length > 0 && <span>{otherSavings.length} other savings</span>}
                    </>
                  )}
                  headerStyle={{ background: "linear-gradient(135deg, #1f6f8b, #37a394)" }}
                  watermark={<Banknote size={96} strokeWidth={1.3} />}
                  share={shareOf(cashAndBank)}
                  metrics={[
                    { label: "Savings bank", value: currency(totalSB) },
                    { label: "Other savings", value: currency(otherSavingsTotal) },
                    { label: "Liquid cash", value: currency(cashAndBank) },
                  ]}
                  extra={otherSavings.length > 0 ? (
                    <div className="asset-chip-row">
                      {otherSavings.map((item) => (
                        <span key={item.id || item.name} className="asset-chip">
                          {item.name} <b>{currency(item.totalAmount)}</b>
                        </span>
                      ))}
                    </div>
                  ) : undefined}
                  footer={(
                    <>
                      <span>Tracking-fund balance</span>
                      <span className="asset-note">Available now</span>
                    </>
                  )}
                />
              )}

              {fds.length > 0 && (
                <AssetCard
                  title="Fixed deposits"
                  meta={(
                    <>
                      <span><Landmark size={10} /> {fds.length} {fds.length === 1 ? "deposit" : "deposits"}</span>
                      {fdWeightedRate > 0 && <span>{fdWeightedRate.toFixed(2)}% avg</span>}
                    </>
                  )}
                  headerStyle={{ background: "linear-gradient(135deg, #9a6224, #d5a25c)" }}
                  watermark={<Landmark size={96} strokeWidth={1.3} />}
                  share={shareOf(totalFD)}
                  metrics={[
                    { label: "Invested", value: currency(totalFD) },
                    { label: "Maturity value", value: currency(fdMaturityValue) },
                    { label: "Locked-in", value: currency(fdLocked) },
                  ]}
                  footer={(
                    <>
                      <span>{nextFD ? `Next maturity ${formatDateLabel(String(nextFD.maturityDate))}` : "No maturity date set"}</span>
                      <span className="asset-note">{fds.length} active</span>
                    </>
                  )}
                />
              )}

              {totalEPF > 0 && (
                <AssetCard
                  title="EPF / PF"
                  meta={(
                    <>
                      <span><ShieldCheck size={10} /> Provident fund</span>
                      <span>{epf?.isLockedIn ? "Locked" : "Unlocked"}</span>
                    </>
                  )}
                  headerStyle={{ background: "linear-gradient(135deg, #1f7a5c, #47b489)" }}
                  watermark={<ShieldCheck size={96} strokeWidth={1.3} />}
                  share={shareOf(totalEPF)}
                  metrics={[
                    { label: "Accumulated", value: currency(totalEPF) },
                    { label: "Lock-in", value: epf?.isLockedIn ? currency(totalEPF) : "—" },
                    { label: "Updated", value: epf?.lastUpdated ? formatDateLabel(String(epf.lastUpdated)) : "—" },
                  ]}
                  footer={(
                    <>
                      <span>Retirement corpus</span>
                      <span className="asset-note">{epf?.isLockedIn ? "Locked until retirement" : "Available balance"}</span>
                    </>
                  )}
                />
              )}

              {investments.length > 0 && (
                <AssetCard
                  title="Market investments"
                  meta={(
                    <>
                      <span><TrendingUp size={10} /> {investments.length} profiles</span>
                      <span>{investments.filter((item) => item.isUS).length > 0 ? "India + US" : "India"}</span>
                    </>
                  )}
                  headerStyle={{ background: "linear-gradient(135deg, #3b5fa8, #6b8fd6)" }}
                  watermark={<TrendingUp size={96} strokeWidth={1.3} />}
                  share={shareOf(marketCurrent)}
                  metrics={[
                    { label: "Invested", value: currency(marketInvested) },
                    { label: "Current value", value: currency(marketCurrent) },
                    {
                      label: "Gain / loss",
                      value: `${marketGain >= 0 ? "+" : ""}${currency(marketGain)} (${marketGainPct.toFixed(1)}%)`,
                      tone: marketGain >= 0 ? "text-emerald" : "text-rose",
                    },
                  ]}
                  extra={topHoldings.length > 0 ? (
                    <div className="asset-chip-row">
                      {topHoldings.map((item) => (
                        <span key={item.id || item.name} className="asset-chip">
                          {item.name} <b>{currency(item.currentValue)}</b>
                        </span>
                      ))}
                    </div>
                  ) : undefined}
                  footer={(
                    <>
                      <span>Equity · mutual funds · crypto</span>
                      <span className="asset-note">{investments.length} live profiles</span>
                    </>
                  )}
                />
              )}
            </div>
          ) : (
            <EmptyState message="No cash, investments or deposit balances in this snapshot." />
          )}
        </Panel>

        {/* Column 2: Precious Metals */}
        <Panel
          title="Precious metals"
          subtitle="Physical holdings valued at the latest stored rates"
          action={<span className="segment-total">{currency(metalsTotal)}</span>}
        >
          {metalGroups.length > 0 ? (
            <div className="asset-col-cards">
              {metalGroups.map((group) => {
                const MetalIcon = group.meta.icon;
                const isGain = group.gain >= 0;
                return (
                  <AssetCard
                    key={group.type}
                    title={group.meta.label}
                    meta={(
                      <>
                        <span><Coins size={10} /> {gramLabel(group.weight)}</span>
                        <span>{group.items.length} {group.items.length === 1 ? "item" : "items"}</span>
                      </>
                    )}
                    headerStyle={{ background: `linear-gradient(135deg, ${group.meta.from}, ${group.meta.to})` }}
                    watermark={<MetalIcon size={96} strokeWidth={1.3} />}
                    share={shareOf(group.value)}
                    metrics={[
                      { label: "Weight", value: gramLabel(group.weight) },
                      { label: "Rate / gram", value: currency(group.rate) },
                      { label: "Current value", value: currency(group.value) },
                    ]}
                    extra={group.items.length > 1 ? (
                      <div className="asset-chip-row">
                        {group.items.slice(0, 4).map((item) => (
                          <span key={item.id || item.name} className="asset-chip">
                            {item.name || group.meta.label} <b>{gramLabel(Number(item.weight || 0))}</b>
                          </span>
                        ))}
                      </div>
                    ) : undefined}
                    footer={(
                      <>
                        <span>Purchased {currency(group.purchased)}</span>
                        <span className={isGain ? "text-emerald" : "text-rose"}>
                          {isGain ? "+" : ""}{currency(group.gain)} ({group.gainPct.toFixed(1)}%)
                        </span>
                      </>
                    )}
                  />
                );
              })}
            </div>
          ) : (
            <EmptyState message="No precious metals recorded in this snapshot." />
          )}
        </Panel>

        {/* Column 3: Immovables */}
        <Panel
          title="Immovables"
          subtitle="Properties clubbed into a single holding at current valuation"
          action={<span className="segment-total">{currency(propertyValue)}</span>}
        >
          {activeProperties.length > 0 ? (
            <div className="asset-col-cards">
              <AssetCard
                title="Properties"
                meta={(
                  <>
                    <span><Building2 size={10} /> {activeProperties.length} {activeProperties.length === 1 ? "property" : "properties"}</span>
                    <span>{propertySqft.toLocaleString("en-IN")} sqft</span>
                    {excludedProperties > 0 && <span>{excludedProperties} excluded</span>}
                  </>
                )}
                scene={<PropertyScene />}
                share={shareOf(propertyValue)}
                metrics={[
                  { label: "Current valuation", value: currency(propertyValue) },
                  { label: "Purchase value", value: currency(propertyPurchase) },
                  {
                    label: "Appreciation",
                    value: `${propertyGain >= 0 ? "+" : ""}${currency(propertyGain)} (${propertyGainPct.toFixed(1)}%)`,
                    tone: propertyGain >= 0 ? "text-emerald" : "text-rose",
                  },
                ]}
                extra={(
                  <div className="asset-chip-row">
                    {activeProperties.map((item) => (
                      <span key={item.id || item.name} className="asset-chip">
                        {item.name} <b>{currency(Number(item.totalSqft || 0) * Number(item.currentRatePerSqft || 0))}</b>
                      </span>
                    ))}
                  </div>
                )}
                footer={(
                  <>
                    <span>{propertySqft.toLocaleString("en-IN")} sqft tracked</span>
                    <span className="asset-note">
                      {excludedProperties > 0 ? `${excludedProperties} loan-linked excluded` : "All properties counted"}
                    </span>
                  </>
                )}
              />
            </div>
          ) : (
            <EmptyState message="No properties recorded in this snapshot." />
          )}
        </Panel>
      </div>
    </div>
  );
}

function TransactionTable({ transactions }: { transactions: Transaction[] }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr><th>Date</th><th>Description</th><th>Fund</th><th>Payment</th><th>Amount</th></tr>
        </thead>
        <tbody>
          {transactions.map((item) => (
            <tr key={item.id}>
              <td>{item.date}</td>
              <td className="primary-cell">{item.description || "Expense"}</td>
              <td>{item.fundId.replace(/-/g, " ")}</td>
              <td>{item.paymentMode || "—"}</td>
              <td className="amount-cell">{currency(item.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!transactions.length && <EmptyState message="No transactions recorded in this period." />}
    </div>
  );
}

function MetricCard({ label, value, icon: Icon, tone, note, valueColor }: { label: string; value: string; icon: typeof Wallet; tone: string; note?: string, valueColor?: string }) {
  return (
    <article className={`metric-card tone-${tone}`}>
      <div className="metric-top"><span>{label}</span><i><Icon size={17} /></i></div>
      <strong style={{ color: valueColor }}>{value}</strong>
      {note && <small>{note}</small>}
    </article>
  );
}

function Panel({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="panel">
      <header className="panel-header">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="empty-state">
      <span><Activity size={18} /></span>
      <p>{message}</p>
    </div>
  );
}

export default App;
