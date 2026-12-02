export default function AtmEntryFields({ atmData, onChange }) {
  const handleCustomerIdChange = (e) => {
    const normalized = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    onChange({ ...atmData, customerId: normalized });
  };

  const handleCustomerNameChange = (e) => {
    onChange({ ...atmData, customerName: e.target.value.toUpperCase() });
  };

  const handleFullAccountChange = (e) => {
    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 14);
    const updated = { ...atmData, fullAccountNumber: digitsOnly };

    if (digitsOnly.length === 14) {
      updated.accountLast4 = digitsOnly.slice(-4);
    }

    onChange(updated);
  };

  const handleLast4Change = (e) => {
    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 4);
    onChange({ ...atmData, accountLast4: digitsOnly });
  };

  const handleTrackingIdChange = (e) => {
    const digitsOnly = e.target.value.replace(/\D/g, '');
    onChange({ ...atmData, trackingId: digitsOnly });
  };

  const isFullAccountComplete = atmData.fullAccountNumber.length === 14;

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
          Full Account Number (14 Digits)
        </label>
        <input
          id="atm-full-account"
          type="text"
          inputMode="numeric"
          name="fullAccountNumber"
          maxLength={14}
          value={atmData.fullAccountNumber}
          onChange={handleFullAccountChange}
          className="clay-input font-mono tracking-wider"
          placeholder="e.g. 07188100006420 (optional)"
        />
        <span className="text-xs text-gray-500">
          {atmData.fullAccountNumber.length}/14 digits &mdash; optional if saving last 4 digits only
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
            : 'Required if 14-digit account number is not provided'}
        </span>
      </div>

      <div className="flex flex-col gap-2 md:col-span-2">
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
          className="clay-input font-mono tracking-wider md:max-w-xs"
          placeholder="e.g. 35000"
        />
        <span className="text-xs text-gray-500">
          Locker/storage ID used to sort and locate the ATM card (can be shared across product codes)
        </span>
      </div>
    </>
  );
}
