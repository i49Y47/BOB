import { AlertCircle } from 'lucide-react';

function formatAccountDisplay(record) {
  if (record.fullAccountNumber) {
    return record.fullAccountNumber;
  }
  return `••••••••••${record.accountLast4}`;
}

export default function AtmDuplicateModal({
  isOpen,
  existingRecords = [],
  newData,
  isSubmitting,
  onConfirm,
  onCancel
}) {
  if (!isOpen || !newData) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="atm-duplicate-title"
      className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200"
    >
      <div className="clay-card max-w-3xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 lg:p-8 animate-in zoom-in-95 duration-300">
        <div className="flex items-center gap-3 text-amber-600 mb-3">
          <AlertCircle size={28} />
          <h3 id="atm-duplicate-title" className="text-xl font-bold">
            Customer ID Already Exists!
          </h3>
        </div>

        <p className="text-gray-600 mb-6 leading-relaxed">
          Customer ID{' '}
          <strong className="font-mono text-[var(--bob-blue)]">{newData.customerId}</strong>{' '}
          already exists in ATM records. Review the previous data and new data below before adding another entry.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          {/* Previous Data */}
          <div className="rounded-2xl bg-white/70 border border-gray-200 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-gray-200 pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                Previous Data
              </span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                {existingRecords.length} {existingRecords.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
              {existingRecords.map((item, index) => (
                <div
                  key={item._id || index}
                  className="rounded-xl bg-gray-50 p-3 border border-gray-100 space-y-1.5 text-sm"
                >
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-gray-500">Tracking ID</span>
                    <span className="font-mono font-bold px-2 py-0.5 rounded-md bg-orange-100 text-[var(--bob-orange)]">
                      {item.trackingId ? `#${item.trackingId}` : '-'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-gray-500">Customer Name</span>
                    <span className="font-semibold text-gray-800 text-right">{item.customerName}</span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-gray-500">Account No.</span>
                    <span className="font-mono text-gray-700">{formatAccountDisplay(item)}</span>
                  </div>
                  {item.mobileNumber && (
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-gray-500">Mobile</span>
                      <span className="font-mono text-gray-700">{item.mobileNumber}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-gray-500">Status</span>
                    <span
                      className={
                        item.status === 'collected'
                          ? 'text-xs font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full'
                          : 'text-xs font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full'
                      }
                    >
                      {item.status === 'collected' ? 'Collected by Customer' : 'In Custody'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* New Data */}
          <div className="rounded-2xl bg-blue-50/70 border border-blue-200 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-blue-200 pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--bob-blue)]">
                New Data (To Be Added)
              </span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-[var(--bob-blue)]">
                New
              </span>
            </div>

            <div className="rounded-xl bg-white/80 p-3 border border-blue-100 space-y-2 text-sm">
              <div className="flex justify-between items-center gap-2">
                <span className="text-gray-500">Tracking ID</span>
                <span className="font-mono font-bold px-2 py-0.5 rounded-md bg-orange-100 text-[var(--bob-orange)]">
                  #{newData.trackingId}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-gray-500">Customer ID</span>
                <span className="font-mono font-bold text-[var(--bob-blue)]">{newData.customerId}</span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-gray-500">Customer Name</span>
                <span className="font-semibold text-gray-800 text-right">{newData.customerName}</span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-gray-500">Account No.</span>
                <span className="font-mono text-gray-700">{formatAccountDisplay(newData)}</span>
              </div>
              {newData.mobileNumber && (
                <div className="flex justify-between items-center gap-2">
                  <span className="text-gray-500">Mobile</span>
                  <span className="font-mono text-gray-700">{newData.mobileNumber}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-3">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="clay-btn px-6 py-3 text-gray-600 border border-transparent hover:border-gray-300 disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onConfirm}
            className="clay-btn clay-btn-orange px-6 py-3 disabled:opacity-60"
          >
            {isSubmitting ? 'Adding...' : 'Add anyway'}
          </button>
        </div>
      </div>
    </div>
  );
}
