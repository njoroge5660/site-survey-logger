"use client";

import { useState, useEffect, FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

interface HardwareItem {
  id: number;
  survey_id: number;
  item_type: string;
  label: string;
  cable_meters: number;
  installed: boolean;
}

interface SiteItem {
  id: number;
  user_id: string;
  site_name: string;
  client_name: string;
  client_phone: string;
  site_notes: string;
  job_type: string;
  cable_meters: number;
  status: "Surveyed" | "In Progress" | "Completed";
  hardware_items: HardwareItem[];
}

export default function HomePage() {
  // Auth state
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Sites & active selection state
  const [sites, setSites] = useState<SiteItem[]>([]);
  const [loadingSites, setLoadingSites] = useState(false);
  const [savingSite, setSavingSite] = useState(false);
  const [selectedSiteId, setSelectedSiteId] = useState<number | null>(null);
  const [copiedBomSiteId, setCopiedBomSiteId] = useState<number | null>(null);

  // New site form
  const [siteName, setSiteName] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [siteNotes, setSiteNotes] = useState("");
  const [jobType, setJobType] = useState("CCTV + Internet");
  const [cableMeters, setCableMeters] = useState("50");

  // New hardware item form
  const [itemType, setItemType] = useState("IP Camera");
  const [itemLabel, setItemLabel] = useState("");
  const [itemCable, setItemCable] = useState("25");
  const [savingItem, setSavingItem] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setAuthLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) {
      setSites([]);
      return;
    }

    async function fetchSites() {
      setLoadingSites(true);
      const { data, error } = await supabase
        .from("site_surveys")
        .select("*, hardware_items(*)")
        .order("id", { ascending: false });

      if (error) {
        console.error("Failed to fetch sites:", error.message);
      } else if (data) {
        const normalized = (data as SiteItem[]).map((s) => ({
          ...s,
          client_phone: s.client_phone || "",
          site_notes: s.site_notes || "",
          cable_meters: Number(s.cable_meters),
          hardware_items: (s.hardware_items || []).map((h) => ({
            ...h,
            cable_meters: Number(h.cable_meters),
          })),
        }));
        setSites(normalized);
        if (normalized.length > 0 && selectedSiteId === null) {
          setSelectedSiteId(normalized[0].id);
        }
      }
      setLoadingSites(false);
    }

    fetchSites();
  }, [user]);

  async function handleAuth(e: FormEvent) {
    e.preventDefault();
    setAuthError("");
    setAuthSubmitting(true);

    const { error } =
      authMode === "signup"
        ? await supabase.auth.signUp({ email: email.trim(), password })
        : await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });

    if (error) setAuthError(error.message);
    setAuthSubmitting(false);
  }

  async function handleAddSite(e: FormEvent) {
    e.preventDefault();
    if (!user || !siteName.trim() || !clientName.trim()) return;

    setSavingSite(true);
    const { data, error } = await supabase
      .from("site_surveys")
      .insert([
        {
          user_id: user.id,
          site_name: siteName.trim(),
          client_name: clientName.trim(),
          client_phone: clientPhone.trim(),
          site_notes: siteNotes.trim(),
          job_type: jobType,
          cable_meters: Number(cableMeters) || 0,
          status: "Surveyed",
        },
      ])
      .select()
      .single();

    if (error) {
      alert("Could not save site: " + error.message);
    } else if (data) {
      const created: SiteItem = {
        ...(data as SiteItem),
        client_phone: data.client_phone || "",
        site_notes: data.site_notes || "",
        cable_meters: Number(data.cable_meters),
        hardware_items: [],
      };
      setSites((prev) => [created, ...prev]);
      setSelectedSiteId(created.id);
      setSiteName("");
      setClientName("");
      setClientPhone("");
      setSiteNotes("");
      setCableMeters("50");
    }
    setSavingSite(false);
  }

  async function handleDeleteSite(siteId: number) {
    const ok = window.confirm(
      "Delete this site survey and all its logged hardware items?"
    );
    if (!ok) return;

    const { error } = await supabase
      .from("site_surveys")
      .delete()
      .eq("id", siteId);

    if (error) {
      alert("Could not delete site: " + error.message);
    } else {
      const remaining = sites.filter((s) => s.id !== siteId);
      setSites(remaining);
      if (selectedSiteId === siteId) {
        setSelectedSiteId(remaining[0]?.id ?? null);
      }
    }
  }

  async function handleStatusChange(
    siteId: number,
    nextStatus: SiteItem["status"]
  ) {
    setSites((prev) =>
      prev.map((s) => (s.id === siteId ? { ...s, status: nextStatus } : s))
    );

    const { error } = await supabase
      .from("site_surveys")
      .update({ status: nextStatus })
      .eq("id", siteId);

    if (error) {
      console.error("Failed to update status:", error.message);
    }
  }

  async function handleAddHardware(e: FormEvent) {
    e.preventDefault();
    if (!user || !selectedSiteId || !itemLabel.trim()) return;

    setSavingItem(true);
    const { data, error } = await supabase
      .from("hardware_items")
      .insert([
        {
          survey_id: selectedSiteId,
          user_id: user.id,
          item_type: itemType,
          label: itemLabel.trim(),
          cable_meters: Number(itemCable) || 0,
          installed: false,
        },
      ])
      .select()
      .single();

    if (error) {
      alert("Could not add item: " + error.message);
    } else if (data) {
      const saved: HardwareItem = {
        ...(data as HardwareItem),
        cable_meters: Number(data.cable_meters),
      };
      setSites((prev) =>
        prev.map((s) =>
          s.id === selectedSiteId
            ? { ...s, hardware_items: [...s.hardware_items, saved] }
            : s
        )
      );
      setItemLabel("");
      setItemCable("25");
    }
    setSavingItem(false);
  }

  async function handleToggleInstalled(item: HardwareItem) {
    const nextState = !item.installed;
    setSites((prev) =>
      prev.map((s) =>
        s.id === item.survey_id
          ? {
              ...s,
              hardware_items: s.hardware_items.map((h) =>
                h.id === item.id ? { ...h, installed: nextState } : h
              ),
            }
          : s
      )
    );

    const { error } = await supabase
      .from("hardware_items")
      .update({ installed: nextState })
      .eq("id", item.id);

    if (error) {
      console.error("Failed to update checklist:", error.message);
    }
  }

  async function handleDeleteHardware(siteId: number, itemId: number) {
    const { error } = await supabase
      .from("hardware_items")
      .delete()
      .eq("id", itemId);

    if (error) {
      alert("Could not delete item: " + error.message);
    } else {
      setSites((prev) =>
        prev.map((s) =>
          s.id === siteId
            ? {
                ...s,
                hardware_items: s.hardware_items.filter((h) => h.id !== itemId),
              }
            : s
        )
      );
    }
  }

  function handleCopyBom(site: SiteItem) {
    const loggedCable = site.hardware_items.reduce(
      (sum, h) => sum + h.cable_meters,
      0
    );
    const totalMeters = loggedCable > 0 ? loggedCable : site.cable_meters;
    const installedCount = site.hardware_items.filter((h) => h.installed).length;

    const countsByType = site.hardware_items.reduce<Record<string, number>>(
      (acc, h) => {
        acc[h.item_type] = (acc[h.item_type] || 0) + 1;
        return acc;
      },
      {}
    );

    const summaryLines = Object.entries(countsByType).map(
      ([type, count]) => `• ${type}: ${count}`
    );

    const detailLines = site.hardware_items.map(
      (h) =>
        `  - [${h.installed ? "DONE" : "TODO"}] ${h.label} (${h.item_type}, ${
          h.cable_meters
        }m)`
    );

    const clientLine = site.client_phone
      ? `Client: ${site.client_name} (${site.client_phone}) | Job: ${site.job_type} | Status: ${site.status}`
      : `Client: ${site.client_name} | Job: ${site.job_type} | Status: ${site.status}`;

    const text = [
      `BILL OF MATERIALS — ${site.site_name}`,
      clientLine,
      site.site_notes ? `Location / Notes: ${site.site_notes}` : null,
      summaryLines.length > 0
        ? `Equipment Summary:\n${summaryLines.join("\n")}`
        : null,
      detailLines.length > 0
        ? `Schedule & Cable Runs:\n${detailLines.join("\n")}`
        : null,
      `Total Cable Estimate: ${totalMeters} m (${installedCount}/${site.hardware_items.length} installed)`,
    ]
      .filter(Boolean)
      .join("\n\n");

    navigator.clipboard.writeText(text);
    setCopiedBomSiteId(site.id);
    setTimeout(() => setCopiedBomSiteId(null), 2500);
  }

  if (authLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading logger...
      </main>
    );
  }

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4 text-slate-900">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-xl font-bold tracking-tight">
            Site Survey & Installation Logger
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {authMode === "login"
              ? "Sign in to access your field site surveys"
              : "Create a technician account"}
          </p>

          {authError && (
            <div className="mt-3 rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuth} className="mt-4 space-y-3">
            <input
              type="email"
              required
              placeholder="technician@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder="Password (min 6 characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full rounded-lg bg-sky-600 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {authSubmitting
                ? "Please wait..."
                : authMode === "login"
                ? "Sign In"
                : "Create Account"}
            </button>
          </form>

          <p className="mt-4 text-center text-xs text-slate-500">
            {authMode === "login" ? (
              <>
                Need an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("signup");
                    setAuthError("");
                  }}
                  className="font-semibold text-sky-700 hover:underline"
                >
                  Sign up
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError("");
                  }}
                  className="font-semibold text-sky-700 hover:underline"
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </div>
      </main>
    );
  }

  const activeSite =
    sites.find((s) => s.id === selectedSiteId) ?? sites[0] ?? null;

  const totalCable = sites.reduce((sum, s) => {
    const loggedCable = s.hardware_items.reduce(
      (acc, h) => acc + h.cable_meters,
      0
    );
    return sum + (loggedCable > 0 ? loggedCable : s.cable_meters);
  }, 0);

  const completedCount = sites.filter((s) => s.status === "Completed").length;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight">
              Site Survey & Installation Logger
            </h1>
            <p className="text-xs text-slate-500">Signed in as {user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Log Out
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        {/* Quick Summary */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Total Sites</p>
            <p className="mt-1 text-2xl font-bold">{sites.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Completed Jobs</p>
            <p className="mt-1 text-2xl font-bold">{completedCount}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Total Cable Across Sites</p>
            <p className="mt-1 text-2xl font-bold">{totalCable} m</p>
          </div>
        </div>

        {/* Add Site Form */}
        <form
          onSubmit={handleAddSite}
          className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-6"
        >
          <input
            type="text"
            required
            placeholder="Site / Plot name"
            value={siteName}
            onChange={(e) => setSiteName(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
          />
          <input
            type="text"
            required
            placeholder="Client name"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="tel"
            placeholder="Client phone (e.g. 0712...)"
            value={clientPhone}
            onChange={(e) => setClientPhone(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={jobType}
            onChange={(e) => setJobType(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="CCTV + Internet">CCTV + Internet</option>
            <option value="CCTV Installation">CCTV Installation</option>
            <option value="Internet / Wi-Fi Setup">Internet / Wi-Fi Setup</option>
          </select>
          <input
            type="number"
            min={0}
            placeholder="Est. Cable (m)"
            value={cableMeters}
            onChange={(e) => setCableMeters(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Location / Survey notes (e.g., 3rd floor, conduit needed)"
            value={siteNotes}
            onChange={(e) => setSiteNotes(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-5"
          />
          <button
            type="submit"
            disabled={savingSite}
            className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
          >
            {savingSite ? "Saving..." : "+ Add Site"}
          </button>
        </form>

        {/* Two-Column Split: Sites List + Active Site Hardware Checklist */}
        {loadingSites ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
            Loading your site surveys...
          </div>
        ) : sites.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
            No sites logged yet. Use the form above to record your first survey.
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left: Sites List */}
            <div className="space-y-2.5 lg:col-span-5">
              {sites.map((site) => {
                const isSelected = activeSite?.id === site.id;
                const itemCable = site.hardware_items.reduce(
                  (sum, h) => sum + h.cable_meters,
                  0
                );
                return (
                  <div
                    key={site.id}
                    onClick={() => setSelectedSiteId(site.id)}
                    className={`cursor-pointer rounded-xl border p-4 transition ${
                      isSelected
                        ? "border-sky-500 bg-sky-50/40 ring-1 ring-sky-500"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold">{site.site_name}</div>
                        <div className="text-xs text-slate-500">
                          {site.client_name}
                          {site.client_phone ? ` (${site.client_phone})` : ""} •{" "}
                          {site.job_type}
                        </div>
                      </div>

                      <select
                        value={site.status}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          handleStatusChange(
                            site.id,
                            e.target.value as SiteItem["status"]
                          )
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                      >
                        <option value="Surveyed">Surveyed</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Completed">Completed</option>
                      </select>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                      <span>{site.hardware_items.length} hardware items</span>
                      <span>
                        {itemCable > 0 ? itemCable : site.cable_meters} m cable
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Right: Selected Site Hardware & Cable Checklist */}
            {activeSite && (
              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-base font-bold">
                      {activeSite.site_name} — Equipment & Cable Runs
                    </h2>
                    <p className="text-xs text-slate-500">
                      {activeSite.client_name}
                      {activeSite.client_phone && (
                        <>
                          {" • "}
                          <a
                            href={`tel:${activeSite.client_phone}`}
                            className="font-medium text-sky-700 hover:underline"
                          >
                            {activeSite.client_phone}
                          </a>
                        </>
                      )}
                      {" • "}
                      {
                        activeSite.hardware_items.filter((h) => h.installed)
                          .length
                      }{" "}
                      of {activeSite.hardware_items.length} installed •{" "}
                      {activeSite.hardware_items.reduce(
                        (sum, h) => sum + h.cable_meters,
                        0
                      )}{" "}
                      m logged cable
                    </p>
                    {activeSite.site_notes && (
                      <p className="mt-1 text-xs text-slate-600">
                        Notes: {activeSite.site_notes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyBom(activeSite)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      {copiedBomSiteId === activeSite.id
                        ? "BOM Copied!"
                        : "Copy BOM"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSite(activeSite.id)}
                      className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                    >
                      Delete Site
                    </button>
                  </div>
                </div>

                {/* Add Hardware Item Form */}
                <form
                  onSubmit={handleAddHardware}
                  className="grid gap-2 sm:grid-cols-12"
                >
                  <select
                    value={itemType}
                    onChange={(e) => setItemType(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs sm:col-span-3"
                  >
                    <option value="IP Camera">IP Camera</option>
                    <option value="NVR / DVR">NVR / DVR</option>
                    <option value="Router / AP">Router / AP</option>
                    <option value="PoE Switch">PoE Switch</option>
                    <option value="Cat6 / Fiber Run">Cat6 / Fiber Run</option>
                  </select>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Main Gate Bullet Cam"
                    value={itemLabel}
                    onChange={(e) => setItemLabel(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs sm:col-span-5"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="Meters"
                    value={itemCable}
                    onChange={(e) => setItemCable(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs sm:col-span-2"
                  />
                  <button
                    type="submit"
                    disabled={savingItem}
                    className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 sm:col-span-2"
                  >
                    {savingItem ? "..." : "+ Add"}
                  </button>
                </form>

                {/* Checklist */}
                <div className="space-y-2">
                  {activeSite.hardware_items.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-400">
                      No cameras, routers, or cable runs logged for this site
                      yet.
                    </p>
                  ) : (
                    activeSite.hardware_items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs hover:bg-slate-50"
                      >
                        <label className="flex flex-1 cursor-pointer items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={item.installed}
                            onChange={() => handleToggleInstalled(item)}
                            className="h-4 w-4 rounded border-slate-300 text-sky-600"
                          />
                          <span
                            className={
                              item.installed
                                ? "line-through text-slate-400"
                                : "font-medium text-slate-900"
                            }
                          >
                            {item.label}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                            {item.item_type}
                          </span>
                        </label>

                        <div className="flex items-center gap-3">
                          <span className="font-semibold text-slate-700">
                            {item.cable_meters} m
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleDeleteHardware(activeSite.id, item.id)
                            }
                            title="Remove item"
                            className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}