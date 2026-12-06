import React, { useState, useEffect } from 'react';
import {
  Users,
  Calendar,
  Sparkles,
  Download,
  Search,
  Filter,
  Trash2,
  MessageCircle,
  RefreshCw,
  Lock,
  CheckCircle2,
  AlertCircle,
  Tablet,
  Smartphone,
  Check,
  X,
  FileSpreadsheet,
  FileText,
  Layers,
  ArrowUpDown
} from 'lucide-react';
import { Lead, LeadStats, BoothSettings, Language, EventConfig } from '../types/lead';
import { offlineDB } from '../services/db';
import { fetchLeads, fetchStats, deleteLeadApi, verifyAdminPinApi, fetchEventsApi } from '../services/api';
import { getAdminPin, setAdminPin } from '../services/adminSession';
import { exportToExcel as runExportToExcel, exportToPdf as runExportToPdf, exportToCsv as runExportToCsv } from '../services/exportService';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { useIsMobile } from '../hooks/useIsMobile';
import { DICT } from '../data/dictionary';

interface AdminDashboardProps {
  settings: BoothSettings;
  lang: Language;
  onOpenSettings: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  settings,
  lang,
  onOpenSettings
}) => {
  const t = DICT[lang];
  const isMobile = useIsMobile();

  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const [leads, setLeads] = useState<Lead[]>([]);
  const [stats, setStats] = useState<LeadStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedInterest, setSelectedInterest] = useState('all');
  const [selectedSource, setSelectedSource] = useState('all');
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const [isExporting, setIsExporting] = useState<'csv' | 'excel' | 'pdf' | null>(null);
  // '' = the active event; 'all' = every event
  const [selectedEventId, setSelectedEventId] = useState('');
  const [eventList, setEventList] = useState<EventConfig[]>([]);
  const effectiveEventId = selectedEventId || settings.event_id || '';

  const { isOnline, pendingCount } = useNetworkStatus();

  // Check initial authentication
  useEffect(() => {
    // The server never sends the PIN; a tab that already unlocked keeps it in sessionStorage.
    if (getAdminPin() !== null || settings.admin_pin_configured === false) {
      setIsAuthenticated(true);
      loadDashboardData();
    } else {
      setLoading(false);
    }
  }, [settings.admin_pin_configured]);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    // Checks with the server, or the last PIN verified on this device when offline.
    const valid = await verifyAdminPinApi(pinInput);
    if (valid) {
      setIsAuthenticated(true);
      setAdminPin(pinInput);
      loadDashboardData();
    } else {
      setPinError(lang === 'id' ? 'PIN Admin tidak valid (default: 1234)' : 'Invalid Admin PIN (default: 1234)');
    }
  };

  const loadDashboardData = async () => {
    setLoading(true);
    try {
      if (isOnline) {
        try {
          const leadsRes = await fetchLeads({
            search: searchQuery,
            interest: selectedInterest,
            source: selectedSource,
            event_id: effectiveEventId || undefined
          });
          const statsRes = await fetchStats(effectiveEventId || undefined);
          if (leadsRes.success) setLeads(leadsRes.data);
          if (statsRes.success) setStats(statsRes.data);
          setLoading(false);
          return;
        } catch (err) {
          console.warn('[Admin] Online fetch failed, loading local DB:', err);
        }
      }

      // Offline fallback: load from IndexedDB
      const allLocalLeads = await offlineDB.getLocalLeads();
      const localLeads =
        !effectiveEventId || effectiveEventId === 'all'
          ? allLocalLeads
          : allLocalLeads.filter((l) => (l.event_id || settings.event_id) === effectiveEventId);
      let filtered = localLeads;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        filtered = filtered.filter(
          (l) =>
            l.full_name.toLowerCase().includes(q) ||
            l.company.toLowerCase().includes(q) ||
            (l.city && l.city.toLowerCase().includes(q)) ||
            l.whatsapp.includes(q) ||
            (l.email && l.email.toLowerCase().includes(q))
        );
      }
      if (selectedInterest !== 'all') {
        filtered = filtered.filter((l) => l.interests?.includes(selectedInterest));
      }
      if (selectedSource !== 'all') {
        filtered = filtered.filter((l) => l.source === selectedSource);
      }
      setLeads(filtered);

      // Compute local stats
      const todayStr = new Date().toISOString().split('T')[0];
      const todayCount = localLeads.filter((l) => l.created_at.startsWith(todayStr)).length;
      const interestCounts: Record<string, number> = {};
      const sourceBreakdown = { kiosk_tablet: 0, mobile_qr: 0, manual_admin: 0 };

      localLeads.forEach((l) => {
        if (l.interests) {
          l.interests.forEach((i) => {
            interestCounts[i] = (interestCounts[i] || 0) + 1;
          });
        }
        if (l.source === 'kiosk_tablet') sourceBreakdown.kiosk_tablet++;
        else if (l.source === 'mobile_qr') sourceBreakdown.mobile_qr++;
        else sourceBreakdown.manual_admin++;
      });

      setStats({
        total: localLeads.length,
        today: todayCount,
        pendingCount,
        interestCounts,
        sourceBreakdown,
        hourlyTraffic: {}
      });
    } catch (err) {
      console.error('[Admin] Error loading leads:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      loadDashboardData();
    }
  }, [isAuthenticated, searchQuery, selectedInterest, selectedSource, isOnline, effectiveEventId]);

  // Event list for the event picker (needs the server)
  useEffect(() => {
    if (!isAuthenticated || !isOnline) return;
    fetchEventsApi()
      .then((res) => setEventList(res.data))
      .catch(() => setEventList([]));
  }, [isAuthenticated, isOnline, settings.event_id]);

  // Exports carry the name of the event being viewed.
  const viewedEvent = eventList.find((e) => e.id === effectiveEventId);
  const exportSettings: BoothSettings =
    effectiveEventId === 'all'
      ? { ...settings, company_name: lang === 'id' ? 'Semua Event' : 'All Events', kiosk_venue: '', booth_id: '' }
      : viewedEvent
      ? { ...settings, company_name: viewedEvent.name, kiosk_venue: viewedEvent.kiosk_venue, booth_id: viewedEvent.booth_id }
      : settings;
  const exportEventNames =
    effectiveEventId === 'all' ? Object.fromEntries(eventList.map((e) => [e.id, e.name])) : undefined;

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3000);
  };

  const handleDeleteLead = async (id: string) => {
    if (!window.confirm(t.confirmDelete)) return;
    try {
      await offlineDB.deleteLocalLead(id);
      if (isOnline) {
        try {
          await deleteLeadApi(id);
        } catch {}
      }
      showToast(lang === 'id' ? 'Data berhasil dihapus' : 'Lead deleted successfully');
      loadDashboardData();
    } catch (err) {
      showToast(lang === 'id' ? 'Gagal menghapus data' : 'Failed to delete lead');
    }
  };

  // \u2500\u2500 Data Export (CSV / Excel / PDF) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  const handleExportCsv = async () => {
    if (leads.length === 0) {
      showToast(t.noData);
      return;
    }
    setIsExporting('csv');
    try {
      const res = await runExportToCsv(leads, exportSettings, lang, exportEventNames);
      if (res.success) {
        showToast(lang === 'id' ? `File CSV berhasil diunduh (${res.filename})` : `CSV file downloaded (${res.filename})`);
      }
    } catch (err: any) {
      showToast(lang === 'id' ? 'Gagal mengekspor CSV' : 'Failed to export CSV');
    } finally {
      setIsExporting(null);
    }
  };

  const handleExportExcel = async () => {
    if (leads.length === 0) {
      showToast(t.noData);
      return;
    }
    setIsExporting('excel');
    try {
      const res = await runExportToExcel(leads, exportSettings, lang, exportEventNames);
      if (res.success) {
        showToast(lang === 'id' ? `File Excel (.xlsx) berhasil diunduh (${res.filename})` : `Excel (.xlsx) downloaded (${res.filename})`);
      }
    } catch (err: any) {
      showToast(lang === 'id' ? 'Gagal mengekspor Excel' : 'Failed to export Excel');
    } finally {
      setIsExporting(null);
    }
  };

  const handleExportPdf = async () => {
    if (leads.length === 0) {
      showToast(t.noData);
      return;
    }
    setIsExporting('pdf');
    try {
      const res = await runExportToPdf(leads, exportSettings, lang);
      if (res.success) {
        showToast(lang === 'id' ? `File PDF (.pdf) berhasil diunduh (${res.filename})` : `PDF (.pdf) downloaded (${res.filename})`);
      }
    } catch (err: any) {
      showToast(lang === 'id' ? 'Gagal mengekspor PDF' : 'Failed to export PDF');
    } finally {
      setIsExporting(null);
    }
  };

  const openWhatsAppChat = (lead: Lead) => {
    if (!lead.whatsapp?.trim()) return;
    let cleanPhone = lead.whatsapp.replace(/[^0-9]/g, '');
    if (cleanPhone.startsWith('0')) {
      cleanPhone = '62' + cleanPhone.substring(1);
    }
    const greeting = encodeURIComponent(
      `Hi ${lead.full_name}, greetings from the ${settings.company_name} team at booth ${settings.booth_id} ${settings.kiosk_venue ? `(${settings.kiosk_venue})` : ''}. Thank you for visiting and signing our guest book!`
    );
    window.open(`https://wa.me/${cleanPhone}?text=${greeting}`, '_blank');
  };

  // If PIN Locked
  if (!isAuthenticated) {
    return (
      <div
        style={{
          minHeight: '70vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px'
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '380px',
            backgroundColor: '#ffffff',
            borderRadius: '18px',
            border: '1px solid #e6e0cd',
            padding: '32px 28px',
            textAlign: 'center',
            boxShadow: '0 12px 36px rgba(15, 47, 61, 0.08)'
          }}
        >
          <div
            style={{
              width: '54px',
              height: '54px',
              borderRadius: '50%',
              backgroundColor: 'var(--sa-green-light)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--sa-green-dark)',
              margin: '0 auto 16px'
            }}
          >
            <Lock size={26} />
          </div>

          <div
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '21px',
              fontWeight: 600,
              color: 'var(--sa-navy)',
              marginBottom: '6px'
            }}
          >
            {t.navAdmin}
          </div>

          <p style={{ fontSize: '12px', color: '#8a8371', marginBottom: '20px' }}>
            {t.adminPinPrompt}
          </p>

          <form onSubmit={handlePinSubmit}>
            <input
              type="password"
              className="sa-input"
              style={{ textAlign: 'center', fontSize: '18px', letterSpacing: '4px', marginBottom: '14px' }}
              placeholder="••••"
              maxLength={8}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              autoFocus
            />

            {pinError && (
              <div style={{ color: '#b91c1c', fontSize: '11.5px', marginBottom: '12px' }}>
                {pinError}
              </div>
            )}

            <button type="submit" className="sa-btn-primary" style={{ width: '100%' }}>
              <span>{t.unlockAdmin}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Calculate percentages for interest breakdown & source
  const totalLeadsCount = stats?.total || leads.length || 1;
  const INTEREST_COLORS = ['var(--sa-green-dark)', 'var(--sa-gold)', 'var(--sa-green-emerald)', 'var(--sa-navy)', '#8a8371'];
  const interestRows = Object.entries(stats?.interestCounts || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count], i) => ({
      name,
      percent: Math.round((count / totalLeadsCount) * 100),
      color: INTEREST_COLORS[i % INTEREST_COLORS.length]
    }));

  const kioskCount = stats?.sourceBreakdown?.kiosk_tablet || 0;
  const hpCount = stats?.sourceBreakdown?.mobile_qr || 0;
  const kioskPercent = Math.round((kioskCount / totalLeadsCount) * 100);
  const hpPercent = Math.round((hpCount / totalLeadsCount) * 100);

  // Determine top interest text
  let topInterestText = t.statBalanced;
  if (stats?.interestCounts) {
    let maxI = 0;
    for (const [name, count] of Object.entries(stats.interestCounts)) {
      if (count > maxI) {
        maxI = count;
        topInterestText = name.split(' ')[0] || name;
      }
    }
  }

  return (
    <div
      style={{
        padding: '32px 20px 80px',
        display: 'flex',
        justifyContent: 'center'
      }}
    >
      <div style={{ width: '100%', maxWidth: '1180px', display: 'flex', flexDirection: 'column', gap: '22px' }}>
        {/* Toast Notification */}
        {toastMsg && (
          <div
            style={{
              position: 'fixed',
              bottom: '24px',
              right: '24px',
              backgroundColor: 'var(--sa-navy)',
              color: '#ffffff',
              padding: '12px 20px',
              borderRadius: '10px',
              boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
              zIndex: 100,
              fontSize: '13px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            <CheckCircle2 size={16} color="#4fd18f" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* EVENT PICKER */}
        {eventList.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--sa-navy)' }}>{lang === 'id' ? 'Event:' : 'Event:'}</span>
            <select
              className="sa-input"
              style={{ width: 'auto', minWidth: '220px', paddingBlock: '8px', fontSize: '12.5px', fontWeight: 600 }}
              value={effectiveEventId}
              onChange={(e) => setSelectedEventId(e.target.value === settings.event_id ? '' : e.target.value)}
            >
              {eventList.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}
                  {ev.id === settings.event_id ? (lang === 'id' ? ' (aktif)' : ' (active)') : ''} · {ev.lead_count || 0}
                </option>
              ))}
              <option value="all">{lang === 'id' ? 'Semua event' : 'All events'}</option>
            </select>
          </div>
        )}

        {/* TOP KPI STAT CARDS (Matching Mockup exactly) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))',
            gap: '14px'
          }}
        >
          {/* 1. Total Pengunjung */}
          <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', padding: '18px 20px', border: '1px solid #e6e0cd' }}>
            <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--sa-green-dark)', marginBottom: '10px' }} />
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(26px, 7vw, 32px)', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--sa-navy)', lineHeight: 1.1, minHeight: '36px', display: 'flex', alignItems: 'center' }}>
              {stats?.total ?? leads.length}
            </div>
            <div style={{ fontSize: '11.5px', color: '#8a8371', marginTop: '4px' }}>
              {t.statTotal}
            </div>
          </div>

          {/* 2. Hari Ini */}
          <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', padding: '18px 20px', border: '1px solid #e6e0cd' }}>
            <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--sa-gold)', marginBottom: '10px' }} />
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(26px, 7vw, 32px)', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--sa-navy)', lineHeight: 1.1, minHeight: '36px', display: 'flex', alignItems: 'center' }}>
              {stats?.today ?? 0}
            </div>
            <div style={{ fontSize: '11.5px', color: '#8a8371', marginTop: '4px' }}>
              {t.statToday}
            </div>
          </div>

          {/* 3. Menunggu Sync */}
          <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', padding: '18px 20px', border: '1px solid #e6e0cd' }}>
            <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#c9932e', marginBottom: '10px' }} />
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(26px, 7vw, 32px)', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--sa-navy)', lineHeight: 1.1, minHeight: '36px', display: 'flex', alignItems: 'center' }}>
              {pendingCount}
            </div>
            <div style={{ fontSize: '11.5px', color: '#8a8371', marginTop: '4px' }}>
              {t.statPending}
            </div>
          </div>

          {/* 4. Minat Terbanyak */}
          <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', padding: '18px 20px', border: '1px solid #e6e0cd' }}>
            <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--sa-green-emerald)', marginBottom: '10px' }} />
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '22px', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--sa-navy)', lineHeight: 1.2, minHeight: '36px', display: 'flex', alignItems: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {topInterestText}
            </div>
            <div style={{ fontSize: '11.5px', color: '#8a8371', marginTop: '4px' }}>
              {t.statTopInterest}
            </div>
          </div>
        </div>

        {/* MAIN SECTION: ANALYTICS ROW + FULL-WIDTH TABLE */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '18px'
          }}
        >
          {/* ANALYTICS PANELS (above the table) */}
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: '18px' }}>
            {/* Panel 1: Product Interest Breakdown */}
            <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', border: '1px solid #e6e0cd', padding: '18px 20px' }}>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '15px', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--sa-navy)', marginBottom: '14px' }}>
                {t.interestPanelTitle}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {interestRows.length === 0 ? (
                  <div style={{ fontSize: '11.5px', color: '#8a8371' }}>-</div>
                ) : (
                  interestRows.map((row) => (
                    <div key={row.name}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', fontSize: '11.5px', color: '#4a453a', marginBottom: '5px' }}>
                        <span>{row.name}</span>
                        <span style={{ flexShrink: 0 }}>{row.percent}%</span>
                      </div>
                      <div style={{ height: '7px', borderRadius: '4px', backgroundColor: '#f0ead8' }}>
                        <div style={{ height: '100%', width: `${row.percent}%`, borderRadius: '4px', backgroundColor: row.color }} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Panel 2: Data Source Breakdown */}
            <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', border: '1px solid #e6e0cd', padding: '18px 20px' }}>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '15px', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--sa-navy)', marginBottom: '14px' }}>
                {t.sourcePanelTitle}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#4a453a', marginBottom: '5px' }}>
                    <span>{t.sourceKioskLabel}</span>
                    <span>{kioskPercent}%</span>
                  </div>
                  <div style={{ height: '7px', borderRadius: '4px', backgroundColor: '#f0ead8' }}>
                    <div style={{ height: '100%', width: `${kioskPercent}%`, borderRadius: '4px', backgroundColor: 'var(--sa-green-emerald)' }} />
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#4a453a', marginBottom: '5px' }}>
                    <span>{t.sourceHpLabel}</span>
                    <span>{hpPercent}%</span>
                  </div>
                  <div style={{ height: '7px', borderRadius: '4px', backgroundColor: '#f0ead8' }}>
                    <div style={{ height: '100%', width: `${hpPercent}%`, borderRadius: '4px', backgroundColor: 'var(--sa-navy)' }} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* REAL-TIME VISITOR DATA TABLE (full width) */}
          <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', border: '1px solid #e6e0cd', overflow: 'hidden' }}>
            {/* Header & Controls */}
            <div
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid #e6e0cd',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '16px', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--sa-navy)' }}>
                  {t.tableTitle}
                </div>
                <div style={{ fontSize: '10.5px', color: 'var(--sa-green-emerald)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--sa-green-emerald)', display: 'inline-block', animation: 'sa-pulse 1.8s ease-in-out infinite' }} />
                  <span>{t.live}</span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '10.5px', fontWeight: 600, color: '#8a8371', marginRight: '2px' }}>
                  {t.exportLabel}:
                </span>
                {([
                  { key: 'csv', label: t.exportCsv, icon: <Download size={13} />, fn: handleExportCsv },
                  { key: 'excel', label: t.exportExcel, icon: <FileSpreadsheet size={13} />, fn: handleExportExcel },
                  { key: 'pdf', label: t.exportPdf, icon: <FileText size={13} />, fn: handleExportPdf }
                ] as const).map((btn) => (
                  <button
                    key={btn.key}
                    type="button"
                    disabled={isExporting !== null}
                    onClick={btn.fn}
                    style={{
                      padding: '8px 12px',
                      minHeight: '38px',
                      borderRadius: '8px',
                      border: '1px solid #d8d0b8',
                      backgroundColor: isExporting === btn.key ? '#f4f0e3' : '#ffffff',
                      color: 'var(--sa-navy)',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      cursor: isExporting !== null ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      opacity: isExporting && isExporting !== btn.key ? 0.6 : 1
                    }}
                  >
                    {isExporting === btn.key ? (
                      <RefreshCw size={13} style={{ animation: 'spin 1s linear infinite' }} />
                    ) : (
                      btn.icon
                    )}
                    <span>{btn.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Search & Filter Bar */}
            <div
              style={{
                padding: '12px 20px',
                borderBottom: '1px solid #eee9dc',
                backgroundColor: '#fbf9f4',
                display: 'flex',
                gap: '10px',
                flexWrap: 'wrap'
              }}
            >
              <div style={{ position: 'relative', flex: 1, minWidth: '180px' }}>
                <Search size={14} color="#8a8371" style={{ position: 'absolute', left: '10px', top: '10px' }} />
                <input
                  type="text"
                  className="sa-input"
                  style={{ paddingLeft: '32px', paddingBlock: '8px', fontSize: '12px' }}
                  placeholder={t.searchPlaceholder}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <select
                className="sa-input"
                style={{ width: 'auto', paddingBlock: '8px', fontSize: '12px' }}
                value={selectedSource}
                onChange={(e) => setSelectedSource(e.target.value)}
              >
                <option value="all">{t.allSources}</option>
                <option value="kiosk_tablet">Kiosk Tablet</option>
                <option value="mobile_qr">Mobile QR</option>
              </select>
            </div>

            {/* Table */}
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', minWidth: '760px', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f4f0e3', textAlign: 'left' }}>
                    <th style={{ padding: '10px 16px', fontSize: '10.5px', letterSpacing: '0.4px', textTransform: 'uppercase', color: '#8a8371' }}>{t.colName}</th>
                    <th style={{ padding: '10px 16px', fontSize: '10.5px', letterSpacing: '0.4px', textTransform: 'uppercase', color: '#8a8371' }}>{t.colCompany}</th>
                    <th style={{ padding: '10px 16px', fontSize: '10.5px', letterSpacing: '0.4px', textTransform: 'uppercase', color: '#8a8371' }}>{t.colCity}</th>
                    <th style={{ padding: '10px 16px', fontSize: '10.5px', letterSpacing: '0.4px', textTransform: 'uppercase', color: '#8a8371' }}>{t.colContact}</th>
                    <th style={{ padding: '10px 16px', fontSize: '10.5px', letterSpacing: '0.4px', textTransform: 'uppercase', color: '#8a8371' }}>{t.colInterest}</th>
                    <th style={{ padding: '10px 16px', fontSize: '10.5px', letterSpacing: '0.4px', textTransform: 'uppercase', color: '#8a8371' }}>{t.colSource}</th>
                    <th style={{ padding: '10px 16px', fontSize: '10.5px', letterSpacing: '0.4px', textTransform: 'uppercase', color: '#8a8371' }}>{t.colSync}</th>
                    <th style={{ padding: '10px 16px', fontSize: '10.5px', letterSpacing: '0.4px', textTransform: 'uppercase', color: '#8a8371', textAlign: 'right' }}>{t.colAction}</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ padding: '32px 20px', textAlign: 'center', color: '#8a8371', fontSize: '13px' }}>
                        {t.noData}
                      </td>
                    </tr>
                  ) : (
                    leads.map((row, idx) => {
                      const isKiosk = row.source === 'kiosk_tablet';
                      const isSynced = row.sync_status === 'synced';
                      return (
                        <tr
                          key={row.id}
                          style={{
                            backgroundColor: idx % 2 ? '#fbf9f4' : '#ffffff',
                            borderBottom: '1px solid #f0ead8'
                          }}
                        >
                          <td style={{ padding: '10px 16px', color: '#1c2b28', fontWeight: 600 }}>
                            {row.full_name}
                          </td>
                          <td style={{ padding: '10px 16px', color: '#4a453a' }}>
                            {row.company || '-'}
                          </td>
                          <td style={{ padding: '10px 16px', color: '#4a453a' }}>
                            {row.city || '-'}
                          </td>
                          <td style={{ padding: '10px 16px', maxWidth: '230px' }}>
                            {row.whatsapp || row.email ? (
                              <>
                                {row.whatsapp && (
                                  <div style={{ color: '#1c2b28', whiteSpace: 'nowrap' }}>{row.whatsapp}</div>
                                )}
                                {row.email && (
                                  <div
                                    title={row.email}
                                    style={{ color: '#8a8371', fontSize: '11px', marginTop: row.whatsapp ? '2px' : 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                                  >
                                    {row.email}
                                  </div>
                                )}
                              </>
                            ) : (
                              <span style={{ color: '#8a8371' }}>-</span>
                            )}
                          </td>
                          <td style={{ padding: '10px 16px', color: '#4a453a' }}>
                            {(row.interests || []).join(', ') || '-'}
                          </td>
                          <td style={{ padding: '10px 16px' }}>
                            <span
                              style={{
                                display: 'inline-block',
                                whiteSpace: 'nowrap',
                                padding: '3px 9px',
                                borderRadius: '6px',
                                fontSize: '10.5px',
                                fontWeight: 600,
                                backgroundColor: isKiosk ? '#e6eef2' : 'var(--sa-green-light)',
                                color: isKiosk ? 'var(--sa-navy)' : 'var(--sa-green-dark)'
                              }}
                            >
                              {isKiosk ? t.badgeKiosk : t.badgeHp}
                            </span>
                          </td>
                          <td style={{ padding: '10px 16px' }}>
                            <span
                              style={{
                                display: 'inline-block',
                                whiteSpace: 'nowrap',
                                padding: '3px 9px',
                                borderRadius: '6px',
                                fontSize: '10.5px',
                                fontWeight: 600,
                                backgroundColor: isSynced ? 'var(--sa-green-light)' : '#fff4de',
                                color: isSynced ? 'var(--sa-green-dark)' : '#8a5a00'
                              }}
                            >
                              {isSynced ? t.badgeSynced : t.badgePending}
                            </span>
                          </td>
                          <td style={{ padding: '10px 16px', textAlign: 'right' }}>
                            <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                onClick={() => openWhatsAppChat(row)}
                                disabled={!row.whatsapp?.trim()}
                                title="Chat WhatsApp"
                                style={{
                                  padding: '8px',
                                  minWidth: '34px',
                                  minHeight: '34px',
                                  borderRadius: '6px',
                                  border: 'none',
                                  backgroundColor: 'var(--sa-green-light)',
                                  color: 'var(--sa-green-dark)',
                                  cursor: row.whatsapp?.trim() ? 'pointer' : 'not-allowed',
                                  opacity: row.whatsapp?.trim() ? 1 : 0.4,
                                  display: 'flex',
                                  alignItems: 'center'
                                }}
                              >
                                <MessageCircle size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteLead(row.id)}
                                title={t.deleteLead}
                                style={{
                                  padding: '8px',
                                  minWidth: '34px',
                                  minHeight: '34px',
                                  borderRadius: '6px',
                                  border: 'none',
                                  backgroundColor: '#fee2e2',
                                  color: '#b91c1c',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center'
                                }}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
