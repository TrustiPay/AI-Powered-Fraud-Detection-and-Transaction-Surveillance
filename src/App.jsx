import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";

// Base URL for backend API (FastAPI running locally)
const API = "http://127.0.0.1:8000";

import logo from "./assets/TrustiPay.png";

/**
 * Badge component:
 * - Used to show decision labels like APPROVE / OTP / BLOCK
 * - Used to show risk labels like LOW / MEDIUM / HIGH
 * - Color is picked based on the text value
 */
function Badge({ text }) {
  const cls = {
    APPROVE: "bg-emerald-500/90 text-white",
    OTP: "bg-amber-400/90 text-black",
    BLOCK: "bg-rose-500/90 text-white",
    LOW: "bg-emerald-500/90 text-white",
    MEDIUM: "bg-amber-400/90 text-black",
    HIGH: "bg-rose-500/90 text-white",
  }[text];

  return (
    <span
      className={
        "inline-flex items-center rounded-full px-3 py-1 text-xs font-black tracking-wide shadow " +
        (cls || "bg-slate-500/80 text-white")
      }
    >
      {text || "—"}
    </span>
  );
}

/**
 * StatCard component:
 * - Shows a single numeric/stat metric with a label
 * - tone controls background highlight: good / warn / bad / neutral
 */
function StatCard({ label, value, tone = "neutral" }) {
  const toneCls =
    tone === "good"
      ? "bg-emerald-400/10 ring-emerald-300/20"
      : tone === "warn"
      ? "bg-amber-400/10 ring-amber-300/20"
      : tone === "bad"
      ? "bg-rose-400/10 ring-rose-300/20"
      : "bg-white/8 ring-white/10";

  return (
    <div className={`rounded-2xl p-4 ring-1 ${toneCls}`}>
      <div className="text-xs font-black text-white/70">{label}</div>
      <div className="mt-2 text-xl font-extrabold text-white">{value}</div>
    </div>
  );
}

/**
 * StagePill component:
 * - Represents one pipeline stage in the horizontal pipeline flow
 * - active highlights currently selected stage
 * - status shows OK / FLAG for quick visual scanning
 */
function StagePill({ active, title, subtitle, status }) {
  const base =
    "min-w-[260px] rounded-2xl px-4 py-3 ring-1 transition-all cursor-pointer";
  const activeCls = active
    ? "bg-white/12 ring-white/20 shadow-[0_0_0_1px_rgba(255,255,255,0.10),0_12px_30px_rgba(0,0,0,0.35)]"
    : "bg-white/6 ring-white/10 hover:bg-white/10";

  const statusCls =
    status === "OK"
      ? "bg-emerald-500/20 text-emerald-100 ring-emerald-300/20"
      : status === "FLAG"
      ? "bg-rose-500/20 text-rose-100 ring-rose-300/20"
      : "bg-white/10 text-white/80 ring-white/10";

  return (
    <div className={`${base} ${activeCls}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-extrabold text-white">{title}</div>
          <div className="mt-1 text-xs font-semibold text-white/70">
            {subtitle}
          </div>
        </div>
        <span className={`rounded-full px-2 py-1 text-[10px] font-black ring-1 ${statusCls}`}>
          {status}
        </span>
      </div>
    </div>
  );
}

export default function App() {
  /**
   * cases: demo responses for APPROVE/OTP/BLOCK pulled from backend
   * selectedKey: which demo case is currently selected
   * tx: transaction payload (inputs) that will be sent to /api/score
   * result: current scoring output (either demo case or live API response)
   * stageIndex: which pipeline stage is currently selected in UI
   */
  const [cases, setCases] = useState(null); // {APPROVE, OTP, BLOCK}
  const [selectedKey, setSelectedKey] = useState("APPROVE");
  const [tx, setTx] = useState(null); // payload to /api/score
  const [result, setResult] = useState(null); // scored result (demo case or live)
  const [stageIndex, setStageIndex] = useState(0);

  // UI state for errors + loading spinner behavior
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  /**
   * Helper to update tx object fields safely (keeps other fields unchanged)
   */
  const setField = (k, v) => setTx((p) => ({ ...p, [k]: v }));

  /**
   * Load all demo cases from backend:
   * - /api/demo/cases returns a dictionary with APPROVE/OTP/BLOCK
   * - Set default view to APPROVE case
   */
  async function loadAll() {
    const c = await axios.get(`${API}/api/demo/cases`);
    setCases(c.data);

    const demo = c.data["APPROVE"];
    setSelectedKey("APPROVE");
    setTx({ ...demo.collected_inputs });
    setResult(demo);
    setStageIndex(0);
  }

  /**
   * Load selected demo case into UI without calling model:
   * - updates tx fields and sets result to the demo response
   */
  function loadDemo(key) {
    if (!cases) return;
    const demo = cases[key];
    setSelectedKey(key);
    setTx({ ...demo.collected_inputs });
    setResult(demo);
    setStageIndex(0);
    setErr("");
  }

  /**
   * Run model scoring for current tx:
   * POST /api/score with tx payload
   */
  async function runModel() {
    setLoading(true);
    setErr("");
    try {
      const r = await axios.post(`${API}/api/score`, tx);
      setResult(r.data);
      setStageIndex(0);
    } catch (e) {
      setErr(e?.response?.data?.detail || e.message);
    } finally {
      setLoading(false);
    }
  }

  /**
   * Simulate OTP verification:
   * - POST /api/otp/verify?transaction_id=...&success=true|false
   * - Then attempt to refresh result from /api/history/:id
   */
  async function otpVerify(success) {
    if (!result?.transaction_id) return;
    try {
      await axios.post(`${API}/api/otp/verify`, null, {
        params: { transaction_id: result.transaction_id, success },
      });

      // After OTP action, try re-fetching from history so UI reflects updated decision
      if (result?.transaction_id) {
        try {
          const r = await axios.get(`${API}/api/history/${result.transaction_id}`);
          setResult(r.data);
        } catch {
          // intentionally ignored: backend may not implement history yet
        }
      }
    } catch (e) {
      setErr(e?.response?.data?.detail || e.message);
    }
  }

  /**
   * On initial mount, auto-load demo cases
   */
  useEffect(() => {
    loadAll().catch((e) => setErr(e?.message || "Failed to load demo cases"));
  }, []);

  // Extract stages and scores from API result (if present)
  const stages = result?.stages || [];
  const stage = stages[stageIndex] || null;
  const scores = result?.scores || null;

  /**
   * Threshold + meter calculations used for decision visualization
   */
  const tReview = scores?.thresholds?.T_review ?? 0;
  const tBlock = scores?.thresholds?.T_block ?? 1;
  const finalScore = scores?.final_score ?? 0;

  // Meter scaling reference point
  const meterMax = Math.max(1, tBlock, finalScore);

  // Convert raw score into percent for positioning the meter markers
  const clampPct = (x) => Math.max(0, Math.min(100, (x / meterMax) * 100));
  const pctReview = clampPct(tReview);
  const pctBlock = clampPct(tBlock);
  const pctFinal = clampPct(finalScore);

  /**
   * Build UI-friendly stage labels and a simple "FLAG" vs "OK" indicator
   * - uses stages from backend if available
   * - otherwise uses a fallback stage list
   */
  const stageCards = useMemo(() => {
    const fallback = [
      { title: "Stage 1 — Inputs", subtitle: "Collect transaction + context", status: "OK" },
      { title: "Stage 2 — Stage2 RF", subtitle: "Initial fraud probability", status: "OK" },
      { title: "Stage 3 — Stage3 RF", subtitle: "Refined fraud probability", status: "OK" },
      { title: "Stage 4 — Anomaly", subtitle: "Unsupervised anomaly score", status: "OK" },
      { title: "Stage 5 — Decision", subtitle: "Hybrid score → bucket", status: "OK" },
    ];
    if (!stages?.length) return fallback;

    return stages.map((s, i) => {
      const name = String(s?.name || "");
      const stageNum = s?.stage ?? i + 1;

      // Determine if stage output indicates a flag-worthy event
      const out = s?.outputs || {};
      const maybeFlag =
        (typeof out?.flagged === "boolean" && out.flagged) ||
        (typeof out?.decision === "string" && out.decision === "BLOCK");

      // Default titles and subtitles (will be overwritten based on name matching)
      let title = `Stage ${stageNum}`;
      let subtitle = s?.name || "Pipeline step";

      // Heuristic mapping of backend stage names to friendly UX titles
      if (/collect|input/i.test(name)) {
        title = "Stage 1 — Inputs";
        subtitle = "Collect transaction + context";
      } else if (/stage2/i.test(name) || /rf.*2/i.test(name)) {
        title = "Stage 2 — Initial Fraud Scoring";
        subtitle = "Base RF probability";
      } else if (/stage3/i.test(name) || /rf.*3/i.test(name)) {
        title = "Stage 3 — Contextual Refinement";
        subtitle = "Second RF probability";
      } else if (/anom|isolation|unsuper/i.test(name)) {
        title = "Stage 4 — Anomaly Detection";
        subtitle = "Unsupervised anomaly score";
      } else if (/final|hybrid|decision/i.test(name)) {
        title = "Stage 5 — Final Decision";
        subtitle = "Hybrid score + thresholds";
      }

      return {
        title,
        subtitle,
        status: maybeFlag ? "FLAG" : "OK",
      };
    });
  }, [stages]);

  return (
    <div className="min-h-screen w-screen bg-gradient-to-br from-[#0f1730] via-[#102844] to-[#24154a]">

      {/* Decorative background glow blobs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-24 -left-24 h-[520px] w-[520px] rounded-full bg-cyan-400/20 blur-3xl" />
        <div className="absolute top-40 -right-28 h-[520px] w-[520px] rounded-full bg-fuchsia-500/20 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-[520px] w-[520px] rounded-full bg-emerald-400/10 blur-3xl" />
      </div>

      {/* Header section (title + logo) */}
      <header className="relative mx-auto flex w-full max-w-none items-center justify-between px-6 py-5">
        <div>
          <div className="text-4xl p-2 font-black tracking-tight text-white">
            Fraud Detection Component Demo
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:block text-right">
            {/* Optional space for user/metadata in future */}
          </div>

          {/* Logo container */}
          <div className="h-20  rounded-2xl  ring-1 ring-white/15">
            <img src={logo} alt="TrustiPay Logo" className="h-full w-full object-contain p-2" />
          </div>
        </div>
      </header>

      <main className="relative w-full px-6 pb-10">
        {/* Error alert box */}
        {err && (
          <div className="mb-4 rounded-2xl border border-rose-300/20 bg-rose-500/10 p-4 text-rose-100">
            <div className="font-black">Error</div>
            <div className="mt-1 text-sm text-rose-100/90">{err}</div>
          </div>
        )}

        {/* Demo selection controls + run model button */}
        <div className="mb-5 flex flex-wrap gap-3">
          <button
            onClick={() => loadDemo("APPROVE")}
            className="rounded-2xl bg-emerald-400/20 px-4 py-3 text-sm font-black text-emerald-100 ring-1 ring-emerald-300/20 hover:bg-emerald-400/25"
          >
            APPROVE Transaction
          </button>

          <button
            onClick={() => loadDemo("OTP")}
            className="rounded-2xl bg-amber-400/20 px-4 py-3 text-sm font-black text-amber-100 ring-1 ring-amber-300/20 hover:bg-amber-400/25"
          >
            CHALLENGED Transaction
          </button>

          <button
            onClick={() => loadDemo("BLOCK")}
            className="rounded-2xl bg-rose-400/20 px-4 py-3 text-sm font-black text-rose-100 ring-1 ring-rose-300/20 hover:bg-rose-400/25"
          >
            BLOCK Transaction
          </button>

          {/* Runs scoring model using current tx */}
          <button
            onClick={runModel}
            disabled={!tx || loading}
            className="ml-auto rounded-2xl bg-cyan-400/25 px-5 py-3 text-sm font-black text-cyan-50 ring-1 ring-cyan-300/25 hover:bg-cyan-400/30 disabled:opacity-50"
          >
            {loading ? "Running..." : "Run model on this transaction"}
          </button>
        </div>

        {/* Main 3-column layout: Inputs | Pipeline Flow | Decision Proof */}
        <div className="w-full overflow-x-auto pb-3">
          <div className="min-w-[1280px] grid grid-cols-3 gap-4">

            {/* LEFT: Collected Inputs (editable transaction payload fields) */}
            <section className="rounded-3xl bg-white/6 p-5 ring-1 ring-white/10 backdrop-blur">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-black text-white">1) Collected Inputs</h3>
              </div>

              {!tx ? (
                <div className="mt-6 text-white/60">Loading...</div>
              ) : (
                <div className="mt-5 grid grid-cols-2 gap-3">

                  {/* Transaction type selector */}
                  <label className="text-xs font-bold text-white/70">
                    Type
                    <select
                      value={tx.transaction_type}
                      onChange={(e) => setField("transaction_type", e.target.value)}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    >
                      <option className="text-black" value="TRANSFER">TRANSFER</option>
                      <option className="text-black" value="CASH_OUT">CASH_OUT</option>
                    </select>
                  </label>

                  {/* Amount */}
                  <label className="text-xs font-bold text-white/70">
                    Amount
                    <input
                      type="number"
                      value={tx.amount}
                      onChange={(e) => setField("amount", Number(e.target.value))}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    />
                  </label>

                  {/* Sender */}
                  <label className="text-xs font-bold text-white/70">
                    Sender ID
                    <input
                      value={tx.sender_id}
                      onChange={(e) => setField("sender_id", e.target.value)}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    />
                  </label>

                  {/* Receiver */}
                  <label className="text-xs font-bold text-white/70">
                    Receiver ID
                    <input
                      value={tx.receiver_id}
                      onChange={(e) => setField("receiver_id", e.target.value)}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    />
                  </label>

                  {/* Sender balances */}
                  <label className="text-xs font-bold text-white/70">
                    OldBal Sender
                    <input
                      type="number"
                      value={tx.oldbal_sender}
                      onChange={(e) => setField("oldbal_sender", Number(e.target.value))}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    />
                  </label>

                  <label className="text-xs font-bold text-white/70">
                    NewBal Sender
                    <input
                      type="number"
                      value={tx.newbal_sender}
                      onChange={(e) => setField("newbal_sender", Number(e.target.value))}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    />
                  </label>

                  {/* Receiver balances */}
                  <label className="text-xs font-bold text-white/70">
                    OldBal Receiver
                    <input
                      type="number"
                      value={tx.oldbal_receiver}
                      onChange={(e) => setField("oldbal_receiver", Number(e.target.value))}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    />
                  </label>

                  <label className="text-xs font-bold text-white/70">
                    NewBal Receiver
                    <input
                      type="number"
                      value={tx.newbal_receiver}
                      onChange={(e) => setField("newbal_receiver", Number(e.target.value))}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    />
                  </label>

                  {/* Geographic context */}
                  <label className="text-xs font-bold text-white/70">
                    Province
                    <input
                      value={tx.sender_home_province}
                      onChange={(e) => setField("sender_home_province", e.target.value)}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    />
                  </label>

                  {/* Bank context */}
                  <label className="text-xs font-bold text-white/70">
                    Sender Bank
                    <input
                      value={tx.sender_bank}
                      onChange={(e) => setField("sender_bank", e.target.value)}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    />
                  </label>

                  <label className="text-xs font-bold text-white/70">
                    Receiver Bank
                    <input
                      value={tx.receiver_bank}
                      onChange={(e) => setField("receiver_bank", e.target.value)}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    />
                  </label>

                  {/* Device context */}
                  <label className="text-xs font-bold text-white/70">
                    Device
                    <select
                      value={tx.device_type}
                      onChange={(e) => setField("device_type", e.target.value)}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    >
                      <option className="text-black">Android</option>
                      <option className="text-black">iOS</option>
                    </select>
                  </label>

                  {/* Network context */}
                  <label className="text-xs font-bold text-white/70">
                    Network
                    <select
                      value={tx.network_type}
                      onChange={(e) => setField("network_type", e.target.value)}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    >
                      <option className="text-black">2G</option>
                      <option className="text-black">3G</option>
                      <option className="text-black">4G</option>
                      <option className="text-black">5G</option>
                      <option className="text-black">WiFi</option>
                    </select>
                  </label>

                  {/* Risk feature flags (binary indicators) */}
                  <label className="text-md font-bold text-white/70">
                    Location Changed (0/1)
                    <input
                      type="number"
                      value={tx.location_changed}
                      onChange={(e) => setField("location_changed", Number(e.target.value))}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    />
                  </label>

                  <label className="text-md font-bold text-white/70">
                    Device Changed (0/1)
                    <input
                      type="number"
                      value={tx.device_changed}
                      onChange={(e) => setField("device_changed", Number(e.target.value))}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    />
                  </label>

                  <label className="text-md font-bold text-white/70">
                    New Device Flag (0/1)
                    <input
                      type="number"
                      value={tx.new_device_flag}
                      onChange={(e) => setField("new_device_flag", Number(e.target.value))}
                      className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-cyan-300/40"
                    />
                  </label>
                </div>
              )}
            </section>

            {/* MIDDLE: Pipeline flow + stage details */}
            <section className="rounded-3xl bg-white/6 p-5 ring-1 ring-white/10 backdrop-blur">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-black text-white">2) Pipeline Flow</h3>
              </div>

              {/* Horizontal stage selector */}
              <div className="mt-5 flex items-center gap-3 overflow-x-auto pb-2">
                {stageCards.map((s, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div onClick={() => setStageIndex(i)}>
                      <StagePill
                        active={i === stageIndex}
                        title={s.title}
                        subtitle={s.subtitle}
                        status={s.status}
                      />
                    </div>
                    {i < stageCards.length - 1 && (
                      <div className="h-[2px] w-10 bg-gradient-to-r from-cyan-300/60 to-fuchsia-300/60 rounded-full" />
                    )}
                  </div>
                ))}
              </div>

              {/* Selected stage details */}
              <div className="mt-5 rounded-2xl bg-white/8 p-4 ring-1 ring-white/10">
                {!stage ? (
                  <div className="text-white/60">
                    No stage data yet. Load a demo case or run the model.
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-lg font-extrabold text-white">
                          {stage.name || `Stage ${stage.stage}`}
                        </div>
                      </div>
                      <span className="rounded-full bg-white/10 px-3 py-1 text-[10px] font-black text-white/70 ring-1 ring-white/10">
                        Stage {stage.stage}
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-3">
                      <div>
                        <div className="text-xs font-black text-white/70">Inputs</div>
                        <pre className="mt-2 max-h-44 overflow-auto rounded-2xl bg-black/30 p-3 text-[11px] text-white/80 ring-1 ring-white/10">
                          {JSON.stringify(stage.inputs, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <div className="text-xs font-black text-white/70">Outputs</div>
                        <pre className="mt-2 max-h-56 overflow-auto rounded-2xl bg-black/30 p-3 text-[11px] text-white/80 ring-1 ring-white/10">
                          {JSON.stringify(stage.outputs, null, 2)}
                        </pre>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </section>

            {/* RIGHT: Decision proof (scores + threshold meter + explanations) */}
            <section className="rounded-3xl bg-white/6 p-5 ring-1 ring-white/10 backdrop-blur">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-black text-white">3) Decision Proof</h3>
                {scores ? (
                  <div className="flex items-center gap-2">
                    <Badge text={scores.decision} />
                    <Badge text={scores.risk_level} />
                  </div>
                ) : null}
              </div>

              {!scores ? (
                <div className="mt-6 text-white/60">
                  Load a demo case or run the model to see the decision.
                </div>
              ) : (
                <>
                  {/* Key score cards */}
                  <div className="mt-5 grid grid-cols-2 gap-3">
                    <StatCard
                      label="Stage2 Score"
                      value={Number(scores.stage2_score).toFixed(6)}
                      tone="neutral"
                    />
                    <StatCard
                      label="Stage3 Score"
                      value={Number(scores.stage3_score).toFixed(6)}
                      tone="neutral"
                    />
                    <StatCard
                      label="Anomaly Score"
                      value={Number(scores.anomaly_score).toFixed(6)}
                      tone="warn"
                    />
                    <StatCard
                      label="Final Score"
                      value={Number(scores.final_score).toFixed(6)}
                      tone={
                        scores.decision === "APPROVE"
                          ? "good"
                          : scores.decision === "OTP"
                          ? "warn"
                          : "bad"
                      }
                    />
                  </div>

                  {/* Visual meter showing thresholds + final score */}
                  <div className="mt-4 rounded-2xl bg-white/8 p-4 ring-1 ring-white/10">
                    <div className="flex items-center justify-between">
                      <div className="text-lg font-black text-white/70">Decision Meter</div>
                      <div className="text-lg text-white/70">
                        Final:{" "}
                        <span className="font-extrabold text-white">
                          {Number(finalScore).toFixed(6)}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3">
                      <div className="relative h-3 w-full overflow-hidden rounded-full bg-white/10 ring-1 ring-white/10">
                        {/* Gradient background showing safe→risky spectrum */}
                        <div className="absolute inset-0 bg-gradient-to-r from-emerald-400/50 via-amber-400/50 to-rose-400/50" />

                        {/* Review threshold marker */}
                        <div
                          className="absolute top-1/2 -translate-y-1/2"
                          style={{ left: `${pctReview}%` }}
                          title={`T_review = ${tReview}`}
                        >
                          <div className="h-5 w-[2px] bg-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.6)]" />
                        </div>

                        {/* Block threshold marker */}
                        <div
                          className="absolute top-1/2 -translate-y-1/2"
                          style={{ left: `${pctBlock}%` }}
                          title={`T_block = ${tBlock}`}
                        >
                          <div className="h-5 w-[2px] bg-rose-200 shadow-[0_0_12px_rgba(244,63,94,0.6)]" />
                        </div>

                        {/* Final score marker */}
                        <div
                          className="absolute top-1/2 -translate-y-1/2"
                          style={{ left: `${pctFinal}%` }}
                          title={`Final = ${finalScore}`}
                        >
                          <div className="h-6 w-6 -translate-x-1/2 rounded-full bg-white ring-2 ring-cyan-300/60 shadow-[0_0_25px_rgba(34,211,238,0.55)]" />
                        </div>
                      </div>

                      {/* Labels explaining the threshold regions */}
                      <div className="mt-3 grid grid-cols-3 text-xs text-white/75">
                        <div>
                          <span className="font-black text-emerald-200">Approve</span>
                          <div className="text-white/60">below review</div>
                        </div>

                        <div className="text-center">
                          <span className="font-black text-amber-200">OTP</span>
                          <div className="text-white/60">≥ {tReview}</div>
                        </div>

                        <div className="text-right">
                          <span className="font-black text-rose-200">Block</span>
                          <div className="text-white/60">≥ {tBlock}</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Threshold numbers + formula */}
                  <div className="mt-4 rounded-2xl bg-white/8 p-4 ring-1 ring-white/10">
                    <div className="text-md font-black text-white/70">Threshold logic</div>
                    <div className="mt-2 text-sm text-white/80">
                      <div>
                        <span className="font-extrabold text-white">Review threshold</span>{" "}
                        (OTP): <span className="font-bold">{tReview}</span>
                      </div>
                      <div className="mt-1">
                        <span className="font-extrabold text-white">Block threshold</span>{" "}
                        (Block): <span className="font-bold">{tBlock}</span>
                      </div>
                      <div className="mt-3 text-md text-white/70">
                        Action: <span className="font-black text-white">{scores.action}</span>
                      </div>
                      <div className="mt-2 text-md font-bold text-white">
                        Formula: {scores.hybrid_formula || "final = alpha*stage3 + (1-alpha)*anomaly"}
                      </div>
                    </div>
                  </div>

                  {/* Explainability reasons + OTP simulation buttons */}
                  <div className="mt-4 rounded-2xl bg-white/8 p-4 ring-1 ring-white/10">
                    <div className="text-md font-black text-white/70">Explainability</div>
                    <ul className="mt-2 list-disc pl-5 text-sm text-white">
                      {(result?.reasons || []).length ? (
                        result.reasons.map((r, i) => <li key={i}>{r}</li>)
                      ) : (
                        <li>No reasons returned (optional feature in backend).</li>
                      )}
                    </ul>

                    {/* OTP flow simulation only shown when decision is OTP */}
                    {scores.decision === "OTP" && result?.transaction_id && (
                      <div className="mt-4">
                        <div className="text-xs font-black text-white/70 mb-2">OTP Simulation</div>
                        <div className="flex gap-2">
                          <button
                            onClick={() => otpVerify(true)}
                            className="rounded-xl bg-emerald-400/20 px-4 py-2 text-sm font-black text-emerald-100 ring-1 ring-emerald-300/20 hover:bg-emerald-400/25"
                          >
                            OTP Success
                          </button>
                          <button
                            onClick={() => otpVerify(false)}
                            className="rounded-xl bg-rose-400/20 px-4 py-2 text-sm font-black text-rose-100 ring-1 ring-rose-300/20 hover:bg-rose-400/25"
                          >
                            OTP Fail → Block
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
