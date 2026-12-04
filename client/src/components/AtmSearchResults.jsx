import { useState } from 'react';
import { CreditCard, CheckCircle2, UserCheck, Loader2, ArrowUpDown, Trash2 } from 'lucide-react';
import clsx from 'clsx';

function formatCollectedDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function compareTrackingNumeric(a, b, direction = 'asc') {
  const rawA = String(a?.trackingId ?? '').trim();
  const rawB = String(b?.trackingId ?? '').trim();
  if (!rawA && !rawB) return 0;
  if (!rawA) return 1;
  if (!rawB) return -1;

  const diff = direction === 'asc' ? Number(rawA) - Number(rawB) : Number(rawB) - Number(rawA);
  if (diff !== 0) return diff;
  return String(a?.productCode ?? '').localeCompare(String(b?.productCode ?? ''));
}

function AccountNumberDisplay({ item }) {
  if (item.fullAccountNumber) {
    return (
      <span>
        {item.fullAccountNumber.slice(0, 10)}
        <span className="font-bold text-[var(--bob-orange)]">
          {item.fullAccountNumber.slice(-4)}
        </span>
      </span>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="text-gray-400">
        ••••••••••
        <span className="font-bold text-[var(--bob-orange)]">{item.accountLast4}</span>
      </span>
      <span className="text-[11px] font-sans font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">
        Last 4 only
      </span>
    </span>
  );
}

function CustodyBadge({ isCollected, collectedAt }) {
  if (isCollected) {
    return (
      <div className="flex flex-col gap-0.5">
        <span className="inline-flex items-center gap-1 font-semibold px-2.5 py-1 rounded-full text-xs bg-emerald-100 text-emerald-700 w-fit whitespace-nowrap">
          <CheckCircle2 size={14} />
          Collected by Customer
        </span>
        {collectedAt && (
          <span className="text-[11px] text-gray-500 whitespace-nowrap">
            {formatCollectedDate(collectedAt)}
          </span>
        )}
      </div>
    );
  }

  return (
    <span className="inline-flex items-center font-semibold px-2.5 py-1 rounded-full text-xs bg-amber-100 text-amber-800 whitespace-nowrap">
      In Custody
    </span>
  );
}

function AtmRowActions({
  item,
  isCollected,
  isUpdating,
  isDeleting,
  isConfirmingDelete,
  onMarkCollected,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
  fullWidthMobile = false
}) {
  if (isConfirmingDelete) {
    return (
      <div className={clsx('inline-flex items-center gap-2', fullWidthMobile && 'w-full justify-end')}>
        <button
          type="button"
          disabled={isDeleting}
          onClick={onCancelDelete}
          className="clay-btn px-3 py-1.5 text-xs text-gray-600 disabled:opacity-60"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={isDeleting}
          onClick={() => onConfirmDelete?.(item._id)}
          className="clay-btn bg-red-600 text-white px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
          <span>{isDeleting ? 'Deleting...' : 'Confirm Delete'}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={clsx(
        'inline-flex items-center gap-2',
        fullWidthMobile ? 'w-full flex-col sm:flex-row sm:justify-end' : 'justify-end'
      )}
    >
      {isCollected ? (
        <span className="text-xs font-medium text-gray-400 whitespace-nowrap">
          No longer in custody
        </span>
      ) : (
        <button
          type="button"
          disabled={isUpdating || isDeleting || !item._id}
          onClick={() => onMarkCollected?.(item._id)}
          title="Mark ATM as collected by customer (no longer under custody)"
          className={clsx(
            'clay-btn clay-btn-blue px-3.5 py-2 text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-60',
            fullWidthMobile && 'w-full sm:w-auto py-2.5 text-sm'
          )}
        >
          {isUpdating ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <UserCheck size={14} />
          )}
          <span>{isUpdating ? 'Updating...' : 'Mark Collected by Customer'}</span>
        </button>
      )}

      <button
        type="button"
        disabled={isUpdating || isDeleting || !item._id}
        onClick={() => onRequestDelete?.(item._id)}
        title="Delete entry from both MongoDB and Google Sheets"
        className={clsx(
          'clay-btn px-3 py-2 text-xs text-red-600 hover:bg-red-50 inline-flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-60',
          fullWidthMobile && 'w-full sm:w-auto py-2.5 text-sm'
        )}
      >
        <Trash2 size={14} />
        <span>Delete</span>
      </button>
    </div>
  );
}

export default function AtmSearchResults({
  records,
  onMarkCollected,
  collectingId,
  onDeleteRecord,
  deletingId
}) {
  const [custodyFilter, setCustodyFilter] = useState('all');
  const [sortBy, setSortBy] = useState('tracking_asc');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const inCustodyCount = records.filter((item) => item.status !== 'collected').length;
  const collectedCount = records.length - inCustodyCount;

  const filteredRecords = records.filter((item) => {
    const isCollected = item.status === 'collected';
    if (custodyFilter === 'in_custody') return !isCollected;
    if (custodyFilter === 'collected') return isCollected;
    return true;
  });

  const sortedRecords = [...filteredRecords].sort((a, b) => {
    if (sortBy === 'tracking_asc') return compareTrackingNumeric(a, b, 'asc');
    if (sortBy === 'tracking_desc') return compareTrackingNumeric(a, b, 'desc');
    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });

  return (
    <div className="clay-card p-4 sm:p-6 lg:p-8 animate-in fade-in zoom-in duration-500 mt-6 sm:mt-8">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b pb-4 mb-4">
        <h3 className="text-lg sm:text-xl font-bold text-gray-800 flex items-center gap-2">
          <CreditCard className="text-[var(--bob-orange)] shrink-0" />
          ATM Search Results
        </h3>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCustodyFilter('all')}
            className={clsx(
              'text-xs font-semibold px-3 py-1.5 rounded-full transition-colors cursor-pointer',
              custodyFilter === 'all'
                ? 'bg-[var(--bob-blue)] text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            )}
          >
            All ({records.length})
          </button>
          <button
            type="button"
            onClick={() => setCustodyFilter('in_custody')}
            className={clsx(
              'text-xs font-semibold px-3 py-1.5 rounded-full transition-colors cursor-pointer',
              custodyFilter === 'in_custody'
                ? 'bg-[var(--bob-orange)] text-white'
                : 'bg-orange-50 text-[var(--bob-orange)] hover:bg-orange-100'
            )}
          >
            In Custody ({inCustodyCount})
          </button>
          <button
            type="button"
            onClick={() => setCustodyFilter('collected')}
            className={clsx(
              'text-xs font-semibold px-3 py-1.5 rounded-full transition-colors cursor-pointer',
              custodyFilter === 'collected'
                ? 'bg-emerald-600 text-white'
                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            )}
          >
            Collected ({collectedCount})
          </button>

          <div className="flex items-center gap-1.5 sm:ml-1 w-full sm:w-auto mt-1 sm:mt-0">
            <ArrowUpDown size={14} className="text-gray-500 shrink-0" />
            <select
              aria-label="Sort ATM results"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="text-xs font-semibold bg-gray-100 text-gray-700 rounded-full px-3 py-1.5 border border-gray-200 focus:outline-none cursor-pointer w-full sm:w-auto"
            >
              <option value="tracking_asc">Tracking ID (Low &rarr; High)</option>
              <option value="tracking_desc">Tracking ID (High &rarr; Low)</option>
              <option value="newest">Newest First</option>
            </select>
          </div>
        </div>
      </div>

      {/* Desktop Table View (single row per record across full container width) */}
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-100 text-gray-700 text-sm">
              <th className="p-3.5 border-b">Tracking ID</th>
              <th className="p-3.5 border-b">Customer ID</th>
              <th className="p-3.5 border-b">Customer Name</th>
              <th className="p-3.5 border-b">Account Number</th>
              <th className="p-3.5 border-b">Last 4 Digits</th>
              <th className="p-3.5 border-b">Mobile</th>
              <th className="p-3.5 border-b">Custody Status</th>
              <th className="p-3.5 border-b text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {sortedRecords.map((item) => {
              const isCollected = item.status === 'collected';
              const isUpdating = collectingId === item._id;
              const isDeleting = deletingId === item._id;
              const isConfirmingDelete = confirmDeleteId === item._id;

              return (
                <tr
                  key={item._id || `${item.customerId}-${item.accountLast4}`}
                  className={clsx('border-b hover:bg-gray-50', isCollected && 'bg-emerald-50/30')}
                >
                  <td className="p-3.5">
                    {item.trackingId ? (
                      <span className="font-mono font-bold px-2.5 py-1 rounded-lg bg-orange-100 text-[var(--bob-orange)] tracking-wider whitespace-nowrap">
                        #{item.trackingId}
                      </span>
                    ) : (
                      <span className="text-gray-400 font-mono">-</span>
                    )}
                  </td>
                  <td className="p-3.5">
                    <span className="font-mono font-bold px-2.5 py-1 rounded-lg bg-blue-100 text-[var(--bob-blue)] tracking-wider whitespace-nowrap">
                      {item.customerId}
                    </span>
                  </td>
                  <td className="p-3.5 font-semibold text-gray-800">{item.customerName}</td>
                  <td className="p-3.5 font-mono text-gray-700 whitespace-nowrap">
                    <AccountNumberDisplay item={item} />
                  </td>
                  <td className="p-3.5 font-mono font-bold text-[var(--bob-orange)]">{item.accountLast4}</td>
                  <td className="p-3.5 font-mono text-gray-700 whitespace-nowrap">
                    {item.mobileNumber || <span className="text-gray-400">-</span>}
                  </td>
                  <td className="p-3.5">
                    <CustodyBadge isCollected={isCollected} collectedAt={item.collectedAt} />
                  </td>
                  <td className="p-3.5 text-right">
                    <AtmRowActions
                      item={item}
                      isCollected={isCollected}
                      isUpdating={isUpdating}
                      isDeleting={isDeleting}
                      isConfirmingDelete={isConfirmingDelete}
                      onMarkCollected={onMarkCollected}
                      onRequestDelete={setConfirmDeleteId}
                      onCancelDelete={() => setConfirmDeleteId(null)}
                      onConfirmDelete={async (id) => {
                        await onDeleteRecord?.(id);
                        setConfirmDeleteId(null);
                      }}
                    />
                  </td>
                </tr>
              );
            })}
            {sortedRecords.length === 0 && (
              <tr>
                <td colSpan="8" className="p-6 text-center text-gray-500">
                  No matching ATM records found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile & Tablet Multi-Row Card View (each entry spread cleanly across rows) */}
      <div className="lg:hidden space-y-4">
        {sortedRecords.map((item) => {
          const isCollected = item.status === 'collected';
          const isUpdating = collectingId === item._id;
          const isDeleting = deletingId === item._id;
          const isConfirmingDelete = confirmDeleteId === item._id;

          return (
            <div
              key={item._id || `${item.customerId}-${item.accountLast4}`}
              className={clsx(
                'rounded-2xl border p-4 space-y-3 shadow-sm transition-colors',
                isCollected ? 'bg-emerald-50/40 border-emerald-200' : 'bg-white/75 border-gray-200'
              )}
            >
              {/* Row 1: Primary Identifiers & Status */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-gray-100">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold px-2.5 py-1 rounded-lg bg-orange-100 text-[var(--bob-orange)] text-sm">
                    {item.trackingId ? `#${item.trackingId}` : 'No Tracking ID'}
                  </span>
                  <span className="font-mono font-bold px-2.5 py-1 rounded-lg bg-blue-100 text-[var(--bob-blue)] text-sm">
                    {item.customerId}
                  </span>
                </div>
                <CustodyBadge isCollected={isCollected} collectedAt={item.collectedAt} />
              </div>

              {/* Row 2: Customer Name, Account & Mobile Details */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                    Customer Name
                  </div>
                  <div className="font-bold text-gray-800 mt-0.5 break-words">{item.customerName}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                    Account Number (Last 4: <span className="text-[var(--bob-orange)]">{item.accountLast4}</span>)
                  </div>
                  <div className="font-mono text-gray-700 mt-0.5 break-all">
                    <AccountNumberDisplay item={item} />
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                    Mobile Number
                  </div>
                  <div className="font-mono text-gray-700 mt-0.5">
                    {item.mobileNumber || <span className="text-gray-400">-</span>}
                  </div>
                </div>
              </div>

              {/* Row 3: Custody & Delete Actions */}
              <div className="pt-2 border-t border-gray-100 flex justify-end">
                <AtmRowActions
                  item={item}
                  isCollected={isCollected}
                  isUpdating={isUpdating}
                  isDeleting={isDeleting}
                  isConfirmingDelete={isConfirmingDelete}
                  onMarkCollected={onMarkCollected}
                  onRequestDelete={setConfirmDeleteId}
                  onCancelDelete={() => setConfirmDeleteId(null)}
                  onConfirmDelete={async (id) => {
                    await onDeleteRecord?.(id);
                    setConfirmDeleteId(null);
                  }}
                  fullWidthMobile
                />
              </div>
            </div>
          );
        })}

        {sortedRecords.length === 0 && (
          <div className="p-6 text-center text-gray-500 bg-white/50 rounded-2xl border border-gray-100">
            No matching ATM records found.
          </div>
        )}
      </div>
    </div>
  );
}
