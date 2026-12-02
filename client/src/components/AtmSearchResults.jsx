import { useState } from 'react';
import { CreditCard, CheckCircle2, UserCheck, Loader2, ArrowUpDown } from 'lucide-react';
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

export default function AtmSearchResults({ records, onMarkCollected, collectingId }) {
  const [custodyFilter, setCustodyFilter] = useState('all');
  const [sortBy, setSortBy] = useState('tracking_asc');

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
    <div className="clay-card p-8 animate-in fade-in zoom-in duration-500 mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4 mb-4">
        <h3 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <CreditCard className="text-[var(--bob-orange)]" />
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

          <div className="flex items-center gap-1.5 ml-1">
            <ArrowUpDown size={14} className="text-gray-500" />
            <select
              aria-label="Sort ATM results"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="text-xs font-semibold bg-gray-100 text-gray-700 rounded-full px-3 py-1.5 border border-gray-200 focus:outline-none cursor-pointer"
            >
              <option value="tracking_asc">Tracking ID (Low &rarr; High)</option>
              <option value="tracking_desc">Tracking ID (High &rarr; Low)</option>
              <option value="newest">Newest First</option>
            </select>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-100 text-gray-700">
              <th className="p-3 border-b">Tracking ID</th>
              <th className="p-3 border-b">Customer ID</th>
              <th className="p-3 border-b">Customer Name</th>
              <th className="p-3 border-b">Account Number</th>
              <th className="p-3 border-b">Last 4 Digits</th>
              <th className="p-3 border-b">Product Code</th>
              <th className="p-3 border-b">Custody Status</th>
              <th className="p-3 border-b text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {sortedRecords.map((item) => {
              const isCollected = item.status === 'collected';
              const isUpdating = collectingId === item._id;

              return (
                <tr
                  key={item._id || `${item.customerId}-${item.accountLast4}`}
                  className={clsx('border-b hover:bg-gray-50', isCollected && 'bg-emerald-50/30')}
                >
                  <td className="p-3">
                    {item.trackingId ? (
                      <span className="font-mono font-bold px-2.5 py-1 rounded-lg bg-orange-100 text-[var(--bob-orange)] tracking-wider whitespace-nowrap">
                        #{item.trackingId}
                      </span>
                    ) : (
                      <span className="text-gray-400 font-mono">-</span>
                    )}
                  </td>
                  <td className="p-3">
                    <span className="font-mono font-bold px-2.5 py-1 rounded-lg bg-blue-100 text-[var(--bob-blue)] tracking-wider">
                      {item.customerId}
                    </span>
                  </td>
                  <td className="p-3 font-semibold text-gray-800">{item.customerName}</td>
                  <td className="p-3 font-mono text-gray-700">
                    {item.fullAccountNumber ? (
                      <span>
                        {item.fullAccountNumber.slice(0, 10)}
                        <span className="font-bold text-[var(--bob-orange)]">
                          {item.fullAccountNumber.slice(-4)}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-2">
                        <span className="text-gray-400">
                          ••••••••••
                          <span className="font-bold text-[var(--bob-orange)]">{item.accountLast4}</span>
                        </span>
                        <span className="text-[11px] font-sans font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">
                          Last 4 only
                        </span>
                      </span>
                    )}
                  </td>
                  <td className="p-3 font-mono font-bold text-[var(--bob-orange)]">{item.accountLast4}</td>
                  <td className="p-3">
                    {item.productCode ? (
                      <span className="font-mono font-bold px-2.5 py-1 rounded-full text-xs bg-orange-100 text-[var(--bob-orange)]">
                        {item.productCode}
                      </span>
                    ) : (
                      <span className="text-gray-400 font-mono">-</span>
                    )}
                  </td>
                  <td className="p-3">
                    {isCollected ? (
                      <div className="flex flex-col gap-0.5">
                        <span className="inline-flex items-center gap-1 font-semibold px-2.5 py-1 rounded-full text-xs bg-emerald-100 text-emerald-700 w-fit whitespace-nowrap">
                          <CheckCircle2 size={14} />
                          Collected by Customer
                        </span>
                        {item.collectedAt && (
                          <span className="text-[11px] text-gray-500 whitespace-nowrap">
                            {formatCollectedDate(item.collectedAt)}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="inline-flex items-center font-semibold px-2.5 py-1 rounded-full text-xs bg-amber-100 text-amber-800 whitespace-nowrap">
                        In Custody
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    {isCollected ? (
                      <span className="text-xs font-medium text-gray-400 whitespace-nowrap">
                        No longer in custody
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isUpdating || !item._id}
                        onClick={() => onMarkCollected?.(item._id)}
                        title="Mark ATM as collected by customer (no longer under custody)"
                        className="clay-btn clay-btn-blue px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                      >
                        {isUpdating ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <UserCheck size={14} />
                        )}
                        <span>{isUpdating ? 'Updating...' : 'Mark Collected by Customer'}</span>
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {sortedRecords.length === 0 && (
              <tr>
                <td colSpan="8" className="p-4 text-center text-gray-500">
                  No matching ATM records found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
