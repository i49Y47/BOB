import { useState, useMemo } from 'react';
import axios from 'axios';
import { Lock, ShieldCheck, Save, RefreshCw, ArrowLeft, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import clsx from 'clsx';
import { expandAccountInput, sanitizeAccountInput } from '../utils/accountFormat';

function toEditableDraft(record) {
  const rawMobile = String(record.mobileNumber || '').trim();
  const mobileDigits = rawMobile.startsWith('+91') ? rawMobile.slice(3) : rawMobile.replace(/\D/g, '').slice(-10);
  return {
    _id: String(record._id),
    trackingId: String(record.trackingId || ''),
    customerId: String(record.customerId || ''),
    customerName: String(record.customerName || ''),
    mobileNumber: mobileDigits,
    fullAccountNumber: String(record.fullAccountNumber || ''),
    accountLast4: String(record.accountLast4 || '')
  };
}

function isDraftModified(draft, original) {
  if (!draft || !original) return false;
  return (
    draft.trackingId !== original.trackingId ||
    draft.customerId !== original.customerId ||
    draft.customerName !== original.customerName ||
    draft.mobileNumber !== original.mobileNumber ||
    draft.fullAccountNumber !== original.fullAccountNumber ||
    draft.accountLast4 !== original.accountLast4
  );
}

function normalizeForSave(draft) {
  const trackingId = draft.trackingId.trim();
  const customerId = draft.customerId.trim().toUpperCase();
  const customerName = draft.customerName.trim().toUpperCase();
  const mobileDigits = draft.mobileNumber.trim();
  const expandedFull = expandAccountInput(draft.fullAccountNumber);

  if (!trackingId || !/^\d+$/.test(trackingId)) {
    return { error: `${customerId || 'Record'}: Tracking ID must be numeric.` };
  }
  if (!customerId || !/^[A-Z0-9]+$/.test(customerId)) {
    return { error: `Tracking #${trackingId}: Customer ID must be alphanumeric.` };
  }
  if (!customerName) {
    return { error: `${customerId}: Customer Name is required.` };
  }
  if (mobileDigits && !/^\d{10}$/.test(mobileDigits)) {
    return { error: `${customerId}: Mobile Number must be 10 digits (after +91).` };
  }
  if (expandedFull === null) {
    return {
      error: `${customerId}: Account Number must be 14 digits or PP/XXXX shorthand (e.g. 81/565).`
    };
  }

  const effectiveLast4 = expandedFull ? expandedFull.slice(-4) : draft.accountLast4.trim();
  if (effectiveLast4 && !/^\d{4}$/.test(effectiveLast4)) {
    return { error: `${customerId}: Last 4 digits must be exactly 4 digits.` };
  }

  return {
    data: {
      _id: draft._id,
      trackingId,
      customerId,
      customerName,
      mobileNumber: mobileDigits ? `+91${mobileDigits}` : '',
      fullAccountNumber: expandedFull,
      accountLast4: effectiveLast4
    }
  };
}

export default function AtmAdminPanel({ onBack }) {
  const [passwordInput, setPasswordInput] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [unlocked, setUnlocked] = useState(false);

  const [originals, setOriginals] = useState({});
  const [drafts, setDrafts] = useState({});
  const [orderedIds, setOrderedIds] = useState([]);

  const [searchFilter, setSearchFilter] = useState('');
  const [viewFilter, setViewFilter] = useState('all');
  const [status, setStatus] = useState({ type: '', message: '' });
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const hydrateRecords = (records) => {
    const nextOriginals = {};
    const nextDrafts = {};
    const ids = [];

    for (const rec of records) {
      const draft = toEditableDraft(rec);
      nextOriginals[draft._id] = draft;
      nextDrafts[draft._id] = { ...draft };
      ids.push(draft._id);
    }

    setOriginals(nextOriginals);
    setDrafts(nextDrafts);
    setOrderedIds(ids);
  };

  const fetchAdminRecords = async (pwd) => {
    setIsLoading(true);
    setStatus({ type: '', message: '' });
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5050';
      const response = await axios.get(`${API_URL}/api/atm/admin/records`, {
        headers: { 'x-admin-password': pwd }
      });
      hydrateRecords(response.data?.records || []);
      setAdminPassword(pwd);
      setUnlocked(true);
    } catch (error) {
      setStatus({
        type: 'error',
        message: error.response?.data?.error || 'Failed to unlock Admin Panel'
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleUnlockSubmit = async (e) => {
    e.preventDefault();
    if (!passwordInput) {
      setStatus({ type: 'error', message: 'Please enter the admin password.' });
      return;
    }
    await fetchAdminRecords(passwordInput);
  };

  const handleLock = () => {
    setUnlocked(false);
    setAdminPassword('');
    setPasswordInput('');
    setOriginals({});
    setDrafts({});
    setOrderedIds([]);
    setStatus({ type: '', message: '' });
  };

  const updateField = (id, field, value) => {
    setDrafts((prev) => {
      const current = prev[id];
      if (!current) return prev;
      const updated = { ...current };

      if (field === 'trackingId') {
        updated.trackingId = value.replace(/\D/g, '');
      } else if (field === 'customerId') {
        updated.customerId = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      } else if (field === 'customerName') {
        updated.customerName = value.toUpperCase();
      } else if (field === 'mobileNumber') {
        let digits = value.replace(/\D/g, '');
        if (digits.length > 10 && digits.startsWith('91')) {
          digits = digits.slice(2);
        }
        updated.mobileNumber = digits.slice(0, 10);
      } else if (field === 'fullAccountNumber') {
        const cleaned = sanitizeAccountInput(value);
        updated.fullAccountNumber = cleaned;
        const expanded = expandAccountInput(cleaned);
        if (expanded) {
          updated.accountLast4 = expanded.slice(-4);
        }
      } else if (field === 'accountLast4') {
        updated.accountLast4 = value.replace(/\D/g, '').slice(0, 4);
      }

      return { ...prev, [id]: updated };
    });
  };

  const handleAccountBlur = (id) => {
    setDrafts((prev) => {
      const current = prev[id];
      if (!current) return prev;
      const expanded = expandAccountInput(current.fullAccountNumber);
      if (expanded && expanded !== current.fullAccountNumber) {
        return {
          ...prev,
          [id]: {
            ...current,
            fullAccountNumber: expanded,
            accountLast4: expanded.slice(-4)
          }
        };
      }
      return prev;
    });
  };

  const dirtyIds = useMemo(
    () => orderedIds.filter((id) => isDraftModified(drafts[id], originals[id])),
    [orderedIds, drafts, originals]
  );

  const missingDetailsCount = useMemo(
    () =>
      orderedIds.filter((id) => {
        const d = drafts[id];
        return d && (!d.mobileNumber || (!d.fullAccountNumber && !d.accountLast4));
      }).length,
    [orderedIds, drafts]
  );

  const visibleIds = useMemo(() => {
    const query = searchFilter.trim().toLowerCase();
    return orderedIds.filter((id) => {
      const d = drafts[id];
      if (!d) return false;

      if (viewFilter === 'missing' && d.mobileNumber && (d.fullAccountNumber || d.accountLast4)) {
        return false;
      }
      if (viewFilter === 'dirty' && !isDraftModified(d, originals[id])) {
        return false;
      }

      if (!query) return true;
      return (
        d.trackingId.toLowerCase().includes(query) ||
        d.customerId.toLowerCase().includes(query) ||
        d.customerName.toLowerCase().includes(query) ||
        d.fullAccountNumber.toLowerCase().includes(query) ||
        d.accountLast4.toLowerCase().includes(query) ||
        d.mobileNumber.toLowerCase().includes(query)
      );
    });
  }, [orderedIds, drafts, originals, searchFilter, viewFilter]);

  const handleSaveAll = async () => {
    if (dirtyIds.length === 0) return;

    const payloads = [];
    for (const id of dirtyIds) {
      const validated = normalizeForSave(drafts[id]);
      if (validated.error) {
        setStatus({ type: 'error', message: validated.error });
        return;
      }
      payloads.push(validated.data);
    }

    setIsSaving(true);
    setStatus({ type: '', message: '' });
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5050';
      const response = await axios.patch(
        `${API_URL}/api/atm/admin/bulk`,
        { records: payloads },
        { headers: { 'x-admin-password': adminPassword } }
      );

      const updatedList = response.data?.records || [];
      setOriginals((prev) => {
        const next = { ...prev };
        for (const rec of updatedList) {
          const fresh = toEditableDraft(rec);
          next[fresh._id] = fresh;
        }
        return next;
      });
      setDrafts((prev) => {
        const next = { ...prev };
        for (const rec of updatedList) {
          const fresh = toEditableDraft(rec);
          next[fresh._id] = { ...fresh };
        }
        return next;
      });

      const count = response.data?.updatedCount ?? updatedList.length;
      setStatus({
        type: 'success',
        message: `Updated ${count} ATM ${count === 1 ? 'record' : 'records'} successfully!`
      });
    } catch (error) {
      setStatus({
        type: 'error',
        message: error.response?.data?.error || 'Failed to save changes'
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (!unlocked) {
    return (
      <div className="space-y-6 animate-in fade-in duration-300">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xl font-bold text-[var(--bob-blue)] flex items-center gap-2">
            <Lock className="text-[var(--bob-orange)]" size={22} />
            Admin Panel Access
          </h3>
          <button
            type="button"
            onClick={onBack}
            className="clay-btn px-4 py-2 text-sm text-gray-600 inline-flex items-center gap-1.5"
          >
            <ArrowLeft size={16} />
            <span>Back to Add Entry</span>
          </button>
        </div>

        {status.message && (
          <div className="p-4 rounded-xl bg-red-100 text-red-700 flex items-center gap-2 text-sm font-medium">
            <AlertCircle size={18} />
            {status.message}
          </div>
        )}

        <form
          onSubmit={handleUnlockSubmit}
          className="max-w-md mx-auto rounded-2xl bg-white/70 border border-gray-200 p-6 space-y-4 shadow-sm"
        >
          <p className="text-sm text-gray-600">
            Enter the admin password to view and bulk-edit ATM records (Mobile Number, Account Number, Customer details, and Tracking ID).
          </p>
          <div className="flex flex-col gap-2">
            <label htmlFor="atm-admin-password" className="font-semibold text-gray-700 text-sm">
              Admin Password
            </label>
            <input
              id="atm-admin-password"
              autoFocus
              required
              type="password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              className="clay-input"
              placeholder="Enter password"
            />
          </div>
          <button
            type="submit"
            disabled={isLoading}
            className="clay-btn clay-btn-blue w-full py-3 flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {isLoading ? <Loader2 size={18} className="animate-spin" /> : <ShieldCheck size={18} />}
            <span>{isLoading ? 'Verifying...' : 'Unlock Admin Panel'}</span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* Header Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-gray-200 pb-4">
        <div>
          <h3 className="text-xl font-bold text-[var(--bob-blue)] flex items-center gap-2">
            <ShieldCheck className="text-[var(--bob-orange)]" size={22} />
            ATM Admin Panel
          </h3>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Edit multiple entries below (supports <span className="font-mono">PP/XXXX</span> shorthand) and click Save Changes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={dirtyIds.length === 0 || isSaving}
            onClick={handleSaveAll}
            className="clay-btn clay-btn-orange px-4 py-2 text-sm inline-flex items-center gap-2 disabled:opacity-50"
          >
            {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            <span>
              {isSaving ? 'Saving...' : `Save Changes${dirtyIds.length > 0 ? ` (${dirtyIds.length})` : ''}`}
            </span>
          </button>
          <button
            type="button"
            disabled={isLoading || isSaving}
            onClick={() => fetchAdminRecords(adminPassword)}
            className="clay-btn px-3.5 py-2 text-sm text-[var(--bob-blue)] inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw size={15} className={clsx(isLoading && 'animate-spin')} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleLock}
            className="clay-btn px-3.5 py-2 text-sm text-gray-600 inline-flex items-center gap-1.5"
          >
            <Lock size={15} />
            <span>Lock</span>
          </button>
          <button
            type="button"
            onClick={onBack}
            className="clay-btn px-3.5 py-2 text-sm text-gray-700 inline-flex items-center gap-1.5"
          >
            <ArrowLeft size={15} />
            <span>Back</span>
          </button>
        </div>
      </div>

      {status.message && (
        <div
          className={clsx(
            'p-3.5 rounded-xl flex items-center gap-2 text-sm font-medium',
            status.type === 'error' ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
          )}
        >
          {status.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
          <span>{status.message}</span>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <input
          type="text"
          value={searchFilter}
          onChange={(e) => setSearchFilter(e.target.value)}
          className="clay-input md:max-w-sm text-sm"
          placeholder="Filter by Tracking ID, Customer ID, Name, Account..."
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setViewFilter('all')}
            className={clsx(
              'text-xs font-semibold px-3 py-1.5 rounded-full cursor-pointer transition-colors',
              viewFilter === 'all'
                ? 'bg-[var(--bob-blue)] text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            )}
          >
            All ({orderedIds.length})
          </button>
          <button
            type="button"
            onClick={() => setViewFilter('missing')}
            className={clsx(
              'text-xs font-semibold px-3 py-1.5 rounded-full cursor-pointer transition-colors',
              viewFilter === 'missing'
                ? 'bg-[var(--bob-orange)] text-white'
                : 'bg-orange-50 text-[var(--bob-orange)] hover:bg-orange-100'
            )}
          >
            Missing Mobile / A/C ({missingDetailsCount})
          </button>
          <button
            type="button"
            onClick={() => setViewFilter('dirty')}
            className={clsx(
              'text-xs font-semibold px-3 py-1.5 rounded-full cursor-pointer transition-colors',
              viewFilter === 'dirty'
                ? 'bg-emerald-600 text-white'
                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            )}
          >
            Edited ({dirtyIds.length})
          </button>
        </div>
      </div>

      {/* Desktop Editable Table */}
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-100 text-gray-700 text-xs uppercase tracking-wider">
              <th className="p-3 border-b w-28">Tracking ID</th>
              <th className="p-3 border-b w-36">Customer ID</th>
              <th className="p-3 border-b">Customer Name</th>
              <th className="p-3 border-b w-48">Mobile Number</th>
              <th className="p-3 border-b w-52">Account No. (14 / PP/XXXX)</th>
              <th className="p-3 border-b w-24">Last 4</th>
            </tr>
          </thead>
          <tbody>
            {visibleIds.map((id) => {
              const draft = drafts[id];
              const isDirty = isDraftModified(draft, originals[id]);
              const expanded = expandAccountInput(draft.fullAccountNumber);
              const isAccountFull = Boolean(expanded);
              const showShorthandPreview = isAccountFull && draft.fullAccountNumber.includes('/');

              return (
                <tr
                  key={id}
                  className={clsx('border-b', isDirty ? 'bg-amber-50/70' : 'hover:bg-gray-50/70')}
                >
                  <td className="p-2.5 align-top">
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label="Tracking ID"
                      value={draft.trackingId}
                      onChange={(e) => updateField(id, 'trackingId', e.target.value)}
                      className="clay-input !py-2 !px-2.5 font-mono text-sm"
                    />
                  </td>
                  <td className="p-2.5 align-top">
                    <input
                      type="text"
                      aria-label="Customer ID"
                      value={draft.customerId}
                      onChange={(e) => updateField(id, 'customerId', e.target.value)}
                      className="clay-input !py-2 !px-2.5 font-mono uppercase text-sm"
                    />
                  </td>
                  <td className="p-2.5 align-top">
                    <input
                      type="text"
                      aria-label="Customer Name"
                      value={draft.customerName}
                      onChange={(e) => updateField(id, 'customerName', e.target.value)}
                      className="clay-input !py-2 !px-2.5 uppercase text-sm"
                    />
                  </td>
                  <td className="p-2.5 align-top">
                    <div className="clay-input !py-0 !px-2.5 flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-[var(--bob-blue)] border-r border-gray-300 pr-1.5 py-2 select-none">
                        +91
                      </span>
                      <input
                        type="tel"
                        inputMode="numeric"
                        aria-label="Mobile Number"
                        maxLength={10}
                        value={draft.mobileNumber}
                        onChange={(e) => updateField(id, 'mobileNumber', e.target.value)}
                        className="w-full bg-transparent py-2 font-mono text-sm focus:outline-none"
                        placeholder="10 digits"
                      />
                    </div>
                  </td>
                  <td className="p-2.5 align-top">
                    <input
                      type="text"
                      inputMode="text"
                      aria-label="Account Number"
                      maxLength={14}
                      value={draft.fullAccountNumber}
                      onChange={(e) => updateField(id, 'fullAccountNumber', e.target.value)}
                      onBlur={() => handleAccountBlur(id)}
                      className="clay-input !py-2 !px-2.5 font-mono text-sm"
                      placeholder="14 digits or 81/565"
                    />
                    {showShorthandPreview && (
                      <div className="text-[11px] font-mono text-[var(--bob-blue)] mt-1 px-1">
                        &rarr; {expanded}
                      </div>
                    )}
                  </td>
                  <td className="p-2.5 align-top">
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label="Last 4 Digits"
                      readOnly={isAccountFull}
                      maxLength={4}
                      value={draft.accountLast4}
                      onChange={(e) => updateField(id, 'accountLast4', e.target.value)}
                      className="clay-input !py-2 !px-2.5 font-mono text-sm text-center"
                      placeholder="4 digits"
                    />
                  </td>
                </tr>
              );
            })}
            {visibleIds.length === 0 && (
              <tr>
                <td colSpan="6" className="p-6 text-center text-gray-500">
                  No matching ATM records found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile & Tablet Multi-Row Editable Cards */}
      <div className="lg:hidden space-y-4">
        {visibleIds.map((id) => {
          const draft = drafts[id];
          const isDirty = isDraftModified(draft, originals[id]);
          const expanded = expandAccountInput(draft.fullAccountNumber);
          const isAccountFull = Boolean(expanded);
          const showShorthandPreview = isAccountFull && draft.fullAccountNumber.includes('/');

          return (
            <div
              key={id}
              className={clsx(
                'rounded-2xl border p-4 space-y-3 shadow-sm',
                isDirty ? 'bg-amber-50/70 border-amber-300' : 'bg-white/75 border-gray-200'
              )}
            >
              {/* Row 1: Tracking ID & Customer ID */}
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-600">Tracking ID</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={draft.trackingId}
                    onChange={(e) => updateField(id, 'trackingId', e.target.value)}
                    className="clay-input !py-2 font-mono text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-600">Customer ID</label>
                  <input
                    type="text"
                    value={draft.customerId}
                    onChange={(e) => updateField(id, 'customerId', e.target.value)}
                    className="clay-input !py-2 font-mono uppercase text-sm"
                  />
                </div>
              </div>

              {/* Row 2: Customer Name & Mobile Number */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-600">Customer Name</label>
                  <input
                    type="text"
                    value={draft.customerName}
                    onChange={(e) => updateField(id, 'customerName', e.target.value)}
                    className="clay-input !py-2 uppercase text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-600">Mobile Number (Optional)</label>
                  <div className="clay-input !py-0 flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--bob-blue)] border-r border-gray-300 pr-2 py-2.5 select-none">
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={draft.mobileNumber}
                      onChange={(e) => updateField(id, 'mobileNumber', e.target.value)}
                      className="w-full bg-transparent py-2 font-mono text-sm focus:outline-none"
                      placeholder="10 digits"
                    />
                  </div>
                </div>
              </div>

              {/* Row 3: Account Number & Last 4 */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="flex flex-col gap-1 sm:col-span-2">
                  <label className="text-xs font-semibold text-gray-600">
                    Account Number (Optional &bull; 14 digits or PP/XXXX)
                  </label>
                  <input
                    type="text"
                    inputMode="text"
                    maxLength={14}
                    value={draft.fullAccountNumber}
                    onChange={(e) => updateField(id, 'fullAccountNumber', e.target.value)}
                    onBlur={() => handleAccountBlur(id)}
                    className="clay-input !py-2 font-mono text-sm"
                    placeholder="14 digits or 81/565"
                  />
                  {showShorthandPreview && (
                    <span className="text-xs font-mono text-[var(--bob-blue)]">
                      Expanded: {expanded}
                    </span>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-600">Last 4 Digits</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    readOnly={isAccountFull}
                    maxLength={4}
                    value={draft.accountLast4}
                    onChange={(e) => updateField(id, 'accountLast4', e.target.value)}
                    className="clay-input !py-2 font-mono text-sm"
                    placeholder="4 digits"
                  />
                </div>
              </div>
            </div>
          );
        })}

        {visibleIds.length === 0 && (
          <div className="p-6 text-center text-gray-500 bg-white/50 rounded-2xl border border-gray-100">
            No matching ATM records found.
          </div>
        )}
      </div>

      {dirtyIds.length > 0 && (
        <div className="flex justify-end pt-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSaveAll}
            className="clay-btn clay-btn-orange w-full sm:w-auto px-6 py-3 text-base inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {isSaving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
            <span>{isSaving ? 'Saving...' : `Save All Changes (${dirtyIds.length})`}</span>
          </button>
        </div>
      )}
    </div>
  );
}
