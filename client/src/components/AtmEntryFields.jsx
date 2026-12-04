import { expandAccountInput, sanitizeAccountInput } from '../utils/accountFormat';

export default function AtmEntryFields({ atmData, onChange }) {
  const handleCustomerIdChange = (e) => {
    const normalized = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    onChange({ ...atmData, customerId: normalized });
  };

  const handleCustomerNameChange = (e) => {
    onChange({ ...atmData, customerName: e.target.value.toUpperCase() });
  };

  const handleFullAccountChange = (e) => {
    const cleaned = sanitizeAccountInput(e.target.value);
    const updated = { ...atmData, fullAccountNumber: cleaned };
    const expanded = expandAccountInput(cleaned);

    if (expanded) {
      updated.accountLast4 = expanded.slice(-4);
    }

    onChange(updated);
  };

  const handleFullAccountBlur = () => {
    const expanded = expandAccountInput(atmData.fullAccountNumber);
    if (expanded && expanded !== atmData.fullAccountNumber) {
      onChange({
        ...atmData,
        fullAccountNumber: expanded,
        accountLast4: expanded.slice(-4)
      });
    }
  };

  const handleLast4Change = (e) => {
    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 4);
    onChange({ ...atmData, accountLast4: digitsOnly });
  };

  const handleTrackingIdChange = (e) => {
    const digitsOnly = e.target.value.replace(/\D/g, '');
    onChange({ ...atmData, trackingId: digitsOnly });
  };

  const expandedAccount = expandAccountInput(atmData.fullAccountNumber);
  const isFullAccountComplete = Boolean(expandedAccount);
  const isShorthandPreview =
    Boolean(expandedAccount) && atmData.fullAccountNumber.includes('/');

  return (
    <>
      <div className="flex flex-col gap-2">
        <label htmlFor="atm-customer-id" className="font-semibold text-gray-700">
          Customer ID (Alphanumeric)
        </label>
        <input
          id="atm-customer-id"
          required
          type="text"
          name="customerId"
          value={atmData.customerId}
          onChange={handleCustomerIdChange}
          autoCapitalize="characters"
          spellCheck={false}
          className="clay-input uppercase font-mono tracking-wider"
          placeholder="e.g. BOB12345"
        />
        <span className="text-xs text-gray-500">Auto-capitalised alphanumeric ID</span>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="atm-customer-name" className="font-semibold text-gray-700">
          Customer Name
        </label>
        <input
          id="atm-customer-name"
          required
          type="text"
          name="customerName"
          value={atmData.customerName}
          onChange={handleCustomerNameChange}
          autoCapitalize="characters"
          className="clay-input uppercase"
          placeholder="Enter customer full name"
        />
        <span className="text-xs text-gray-500">Auto-capitalised customer name</span>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="atm-full-account" className="font-semibold text-gray-700">
          Full Account Number (14 Digits or PP/XXXX)
        </label>
        <input
          id="atm-full-account"
          type="text"
          inputMode="text"
          name="fullAccountNumber"
          maxLength={14}
          value={atmData.fullAccountNumber}
          onChange={handleFullAccountChange}
          onBlur={handleFullAccountBlur}
          className="clay-input font-mono tracking-wider"
          placeholder="e.g. 81/565 or 07188100006420"
        />
        <span className="text-xs text-gray-500">
          {isShorthandPreview ? (
            <>
              Full A/C: <strong className="font-mono text-[var(--bob-blue)]">{expandedAccount}</strong> (auto-converts on leave/save)
            </>
          ) : (
            <>{atmData.fullAccountNumber.length}/14 &mdash; type 14 digits or PP/XXXX (e.g. 81/565)</>
          )}
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="atm-last4" className="font-semibold text-gray-700">
          Last 4 Digits of Account Number
        </label>
        <input
          id="atm-last4"
          required={!isFullAccountComplete}
          readOnly={isFullAccountComplete}
          type="text"
          inputMode="numeric"
          name="accountLast4"
          maxLength={4}
          value={atmData.accountLast4}
          onChange={handleLast4Change}
          className="clay-input font-mono tracking-widest"
          placeholder="e.g. 6420"
        />
        <span className="text-xs text-gray-500">
          {isFullAccountComplete
            ? 'Auto-filled from 14-digit account number (both saved)'
            : 'Required if full account number is not provided'}
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="atm-tracking-id" className="font-semibold text-gray-700">
          Tracking ID (Numeric)
        </label>
        <input
          id="atm-tracking-id"
          required
          type="text"
          inputMode="numeric"
          name="trackingId"
          value={atmData.trackingId}
          onChange={handleTrackingIdChange}
          className="clay-input font-mono tracking-wider"
          placeholder="e.g. 35000"
        />
        <span className="text-xs text-gray-500">
          Locker/storage ID used to sort and locate the ATM card (can be shared across product codes)
        </span>
      </div>
    </>
  );
}
