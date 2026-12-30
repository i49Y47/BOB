import { useState } from 'react';
import {
  CreditCard,
  CheckCircle2,
  UserCheck,
  Loader2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Trash2
} from 'lucide-react';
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

function compareEmptyLast(valA, valB, compareFn, direction) {
  if (!valA && !valB) return 0;
  if (!valA) return 1;
  if (!valB) return -1;
  const result = compareFn(valA, valB);
  return direction === 'asc' ? result : -result;
}

function compareAtmRecords(a, b, sortConfig) {
  const { field, direction } = sortConfig;
  if (!field || !direction) return 0;

  if (field === 'trackingId') {
    const valA = String(a?.trackingId ?? '').trim();
    const valB = String(b?.trackingId ?? '').trim();
    return compareEmptyLast(valA, valB, (x, y) => Number(x) - Number(y), direction);
  }

  if (field === 'customerId') {
    const valA = String(a?.customerId ?? '').trim();
    const valB = String(b?.customerId ?? '').trim();
    return compareEmptyLast(
      valA,
      valB,
      (x, y) => x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' }),
      direction
    );
  }

  if (field === 'accountNumber') {
    const valA = String(a?.fullAccountNumber || a?.accountLast4 || '').trim();
    const valB = String(b?.fullAccountNumber || b?.accountLast4 || '').trim();
    return compareEmptyLast(
      valA,
      valB,
      (x, y) => x.localeCompare(y, undefined, { numeric: true }),
      direction
    );
  }

  return 0;
}

function SortIndicator({ active, direction }) {
  if (!active || !direction) {
    return <ArrowUpDown size={14} className="text-gray-400 shrink-0" />;
  }
  if (direction === 'asc') {
    return <ArrowUp size={14} className="text-[var(--bob-blue)] shrink-0" />;
  }
  return <ArrowDown size={14} className="text-[var(--bob-orange)] shrink-0" />;
}

function SortableColumnHeader({ field, label, sortConfig, onToggle }) {
  const isActive = sortConfig.field === field;
  return (
    <th className="p-3.5 border-b">
      <button
        type="button"
        onClick={() => onToggle(field)}
        title="Click to cycle sort: Ascending, Descending, No sorting"
        className={clsx(
          'inline-flex items-center gap-1.5 font-bold cursor-pointer hover:text-[var(--bob-blue)] transition-colors',
          isActive && 'text-[var(--bob-blue)]'
        )}
      >
        <span>{label}</span>
        <SortIndicator active={isActive} direction={sortConfig.direction} />
      </button>
    </th>
  );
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

  if (!item.accountLast4) {
    return <span className="text-gray-400">-</span>;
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

const SORTABLE_COLUMNS = [
  { key: 'trackingId', label: 'Tracking ID' },
  { key: 'customerId', label: 'Customer ID' },
  { key: 'accountNumber', label: 'Account Number' }
];

export default function AtmSearchResults({
  records,
  onMarkCollected,
  collectingId,
  onDeleteRecord,
  deletingId
}) {
  const [custodyFilter, setCustodyFilter] = useState('all');
  const [sortConfig, setSortConfig] = useState({ field: null, direction: null });
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const handleToggleSort = (field) => {
    setSortConfig((prev) => {
      if (prev.field !== field) {
        return { field, direction: 'asc' };
      }
      if (prev.direction === 'asc') {
        return { field, direction: 'desc' };
      }
      return { field: null, direction: null };
    });
  };

  const inCustodyCount = records.filter((item) => item.status !== 'collected').length;
  const collectedCount = records.length - inCustodyCount;

  const filteredRecords = records.filter((item) => {
    const isCollected = item.status === 'collected';
    if (custodyFilter === 'in_custody') return !isCollected;
    if (custodyFilter === 'collected') return isCollected;
    return true;
  });

  const sortedRecords =
    sortConfig.field && sortConfig.direction
      ? [...filteredRecords].sort((a, b) => compareAtmRecords(a, b, sortConfig))
      : filteredRecords;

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
        </div>
      </div>

      {/* Mobile & Tablet Sort Controls (tap title to cycle: No sort -> Asc -> Desc -> No sort) */}
      <div className="lg:hidden flex flex-wrap items-center gap-2 mb-4">
        <span className="text-xs font-semibold text-gray-500">Sort:</span>
        {SORTABLE_COLUMNS.map(({ key, label }) => {
          const isActive = sortConfig.field === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => handleToggleSort(key)}
              className={clsx(
                'text-xs font-semibold px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 border transition-colors cursor-pointer',
                isActive
                  ? 'bg-blue-50 border-blue-200 text-[var(--bob-blue)]'
                  : 'bg-gray-100 border-gray-200 text-gray-600 hover:bg-gray-200'
              )}
            >
              <span>{label}</span>
              <SortIndicator active={isActive} direction={sortConfig.direction} />
            </button>
          );
        })}
      </div>

      {/* Desktop Table View (single row per record across full container width) */}
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-100 text-gray-700 text-sm">
              <SortableColumnHeader
                field="trackingId"
                label="Tracking ID"
                sortConfig={sortConfig}
                onToggle={handleToggleSort}
              />
              <SortableColumnHeader
                field="customerId"
                label="Customer ID"
                sortConfig={sortConfig}
                onToggle={handleToggleSort}
              />
              <th className="p-3.5 border-b">Customer Name</th>
              <SortableColumnHeader
                field="accountNumber"
                label="Account Number"
                sortConfig={sortConfig}
                onToggle={handleToggleSort}
              />
              <th className="p-3.5 border-b">Last 4 Digits</th>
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
                  <td className="p-3.5 font-mono font-bold text-[var(--bob-orange)]">
                    {item.accountLast4 || <span className="text-gray-400">-</span>}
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
                <td colSpan="7" className="p-6 text-center text-gray-500">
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

              {/* Row 2: Customer Name & Account Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                    Customer Name
                  </div>
                  <div className="font-bold text-gray-800 mt-0.5 break-words">{item.customerName}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                    Account Number (Last 4: <span className="text-[var(--bob-orange)]">{item.accountLast4 || '-'}</span>)
                  </div>
                  <div className="font-mono text-gray-700 mt-0.5 break-all">
                    <AccountNumberDisplay item={item} />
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
