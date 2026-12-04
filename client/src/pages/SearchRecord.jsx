import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { Search, Loader2, MapPin, RefreshCw } from 'lucide-react';
import clsx from 'clsx';
import AtmSearchResults from '../components/AtmSearchResults';
import { ATM_MODULE_TYPE, DEFAULT_MODULE_TYPE, MODULE_OPTIONS } from '../constants/modules';

const ATM_SEARCH_PLACEHOLDERS = {
  all: 'Customer ID, Name, Last 4, or Tracking ID (empty for all)',
  customerId: 'Enter alphanumeric Customer ID',
  customerName: 'Enter customer name',
  account: 'Enter last 4 digits or 14-digit account number',
  trackingId: 'Enter numeric Tracking ID'
};

export default function SearchRecord() {
  const [searchParams] = useSearchParams();
  const initialModule = MODULE_OPTIONS.some(opt => opt.value === searchParams.get('module'))
    ? searchParams.get('module')
    : DEFAULT_MODULE_TYPE;

  const [accountNumber, setAccountNumber] = useState(
    initialModule === 'BC Module' ? '071881000' : initialModule === 'Personal Loan' ? '0718060000' : ''
  );
  const [moduleType, setModuleType] = useState(initialModule);
  const [atmQuery, setAtmQuery] = useState('');
  const [atmSearchBy, setAtmSearchBy] = useState('all');
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState({ type: '', message: '' });
  const [collectingId, setCollectingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [syncState, setSyncState] = useState({ loading: false, type: '', message: '' });

  const isAtmModule = moduleType === ATM_MODULE_TYPE;

  const handleModuleChange = (e) => {
    const newModule = e.target.value;
    setModuleType(newModule);
    setResult(null);
    setStatus({ type: '', message: '' });
    if (newModule === 'BC Module') {
      setAccountNumber('071881000');
    } else if (newModule === 'Personal Loan') {
      setAccountNumber('0718060000');
    } else {
      setAccountNumber('');
    }
  };

  const handleAtmQueryChange = (e) => {
    const value = e.target.value;
    setAtmQuery(atmSearchBy === 'customerId' ? value.toUpperCase() : value);
  };

  const handleSearch = async (e) => {
    e.preventDefault();

    setStatus({ type: 'loading', message: '' });
    setResult(null);

    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5050';
      if (isAtmModule) {
        const response = await axios.get(`${API_URL}/api/atm/search`, {
          params: { q: atmQuery.trim(), searchBy: atmSearchBy }
        });
        setResult(response.data);
        setStatus({ type: 'success', message: 'ATM record(s) found!' });
      } else {
        const response = await axios.get(`${API_URL}/api/records/search`, {
          params: { accountNumber: accountNumber.trim(), moduleType }
        });
        setResult(response.data);
        setStatus({ type: 'success', message: 'Record(s) found!' });
      }
    } catch (error) {
      setStatus({ type: 'error', message: error.response?.data?.error || 'Record not found' });
    }
  };

  const handleMarkCollected = async (recordId) => {
    setCollectingId(recordId);
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5050';
      const response = await axios.patch(`${API_URL}/api/atm/${recordId}/collect`);
      const updatedRecord = response.data;
      setResult((prev) => {
        if (!prev || prev.type !== 'atm') return prev;
        return {
          ...prev,
          data: prev.data.map((item) => (item._id === recordId ? updatedRecord : item))
        };
      });
    } catch (error) {
      setStatus({
        type: 'error',
        message: error.response?.data?.error || 'Failed to mark ATM as collected'
      });
    } finally {
      setCollectingId(null);
    }
  };

  const handleDeleteAtmRecord = async (recordId) => {
    setDeletingId(recordId);
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5050';
      await axios.delete(`${API_URL}/api/atm/${recordId}`);
      setResult((prev) => {
        if (!prev || prev.type !== 'atm') return prev;
        return {
          ...prev,
          data: prev.data.filter((item) => item._id !== recordId)
        };
      });
    } catch (error) {
      setStatus({
        type: 'error',
        message: error.response?.data?.error || 'Failed to delete ATM record'
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleSyncSheet = async () => {
    setSyncState({ loading: true, type: '', message: '' });
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5050';
      const response = await axios.post(`${API_URL}/api/atm/sync-from-sheet`);
      const { importedCount = 0, updatedCount = 0, deletedCount = 0, pushedCount = 0 } = response.data;
      setSyncState({
        loading: false,
        type: 'success',
        message: `Sheet synced: ${importedCount} added, ${updatedCount} updated, ${deletedCount} deleted, ${pushedCount} pushed to sheet.`
      });

      if (result?.type === 'atm') {
        const refreshed = await axios.get(`${API_URL}/api/atm/search`, {
          params: { q: atmQuery.trim(), searchBy: atmSearchBy }
        });
        setResult(refreshed.data);
      }
    } catch (error) {
      setSyncState({
        loading: false,
        type: 'error',
        message: error.response?.data?.error || 'Failed to sync with Google Sheet'
      });
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="clay-card p-4 sm:p-6 lg:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 sm:mb-6">
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--bob-blue)] flex items-center gap-2">
            <Search className="text-[var(--bob-orange)] shrink-0" />
            {isAtmModule ? 'ATM Search' : 'Find a Record'}
          </h2>

          {isAtmModule && (
            <button
              type="button"
              disabled={syncState.loading}
              onClick={handleSyncSheet}
              className="clay-btn px-4 py-2 text-xs sm:text-sm text-[var(--bob-blue)] inline-flex items-center justify-center gap-2 w-full sm:w-auto disabled:opacity-60"
            >
              <RefreshCw size={15} className={clsx(syncState.loading && 'animate-spin')} />
              <span>{syncState.loading ? 'Syncing Sheet...' : 'Sync Google Sheet'}</span>
            </button>
          )}
        </div>

        {isAtmModule && syncState.message && (
          <div
            className={clsx(
              'mb-5 p-3.5 rounded-xl text-sm font-medium',
              syncState.type === 'error' ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
            )}
          >
            {syncState.message}
          </div>
        )}

        <form onSubmit={handleSearch} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
          <div className={clsx('flex flex-col gap-2', isAtmModule ? 'lg:col-span-3' : 'lg:col-span-4')}>
            <label className="font-semibold text-gray-700 text-sm sm:text-base">Module Type</label>
            <select 
              value={moduleType} 
              onChange={handleModuleChange}
              className="clay-input"
            >
              {MODULE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          
          {isAtmModule ? (
            <>
              <div className="flex flex-col gap-2 lg:col-span-3">
                <label className="font-semibold text-gray-700 text-sm sm:text-base">Search By</label>
                <select
                  value={atmSearchBy}
                  onChange={(e) => setAtmSearchBy(e.target.value)}
                  className="clay-input"
                >
                  <option value="all">All Fields</option>
                  <option value="customerId">Customer ID</option>
                  <option value="customerName">Customer Name</option>
                  <option value="account">Last 4 / Account No.</option>
                  <option value="trackingId">Tracking ID</option>
                </select>
              </div>

              <div className="flex flex-col gap-2 sm:col-span-2 lg:col-span-4">
                <label className="font-semibold text-gray-700 text-sm sm:text-base">Search Query</label>
                <input
                  type="text"
                  value={atmQuery}
                  onChange={handleAtmQueryChange}
                  className={clsx('clay-input', atmSearchBy === 'customerId' && 'uppercase font-mono')}
                  placeholder={ATM_SEARCH_PLACEHOLDERS[atmSearchBy]}
                />
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-2 lg:col-span-6">
              <label className="font-semibold text-gray-700 text-sm sm:text-base">Account Number</label>
              <input 
                type="text" 
                value={accountNumber} 
                onChange={(e) => setAccountNumber(e.target.value)}
                className="clay-input"
                placeholder="Enter account number (leave empty for all)"
              />
            </div>
          )}

          <button 
            type="submit" 
            disabled={status.type === 'loading'}
            className="clay-btn clay-btn-blue px-6 py-3 h-[48px] flex items-center justify-center w-full sm:col-span-2 lg:col-span-2"
          >
            {status.type === 'loading' ? <Loader2 className="animate-spin" /> : 'Search'}
          </button>
        </form>

        <div className="mt-5 sm:mt-6 flex justify-center">
          <div className="w-full sm:w-auto flex flex-wrap sm:inline-flex items-center justify-center gap-3 sm:gap-6 px-4 sm:px-6 py-3 bg-gray-50/80 rounded-2xl border border-gray-100 shadow-sm text-center">
             <div>
               <div className="font-mono text-sm sm:text-base font-bold text-gray-600 tracking-widest">[ 1 2 3 4 ]</div>
               <div className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-gray-400 mt-1">Branch Code</div>
             </div>
             <div className="hidden sm:block text-gray-300 font-light text-lg">|</div>
             <div>
               <div className="font-mono text-sm sm:text-base font-bold text-gray-600 tracking-widest">[ 5 6 ]</div>
               <div className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-gray-400 mt-1">Product Code</div>
             </div>
             <div className="hidden sm:block text-gray-300 font-light text-lg">|</div>
             <div>
               <div className="font-mono text-sm sm:text-base font-bold text-gray-600 tracking-widest">[ 7 7 6 5 4 3 2 1 ]</div>
               <div className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-gray-400 mt-1">Your Unique Account Number</div>
             </div>
          </div>
        </div>

        {status.type === 'error' && (
          <div className="mt-6 p-4 bg-red-100 text-red-700 rounded-xl text-center font-medium">
            {status.message}
          </div>
        )}
      </div>

      {result && result.type === 'exact' && (() => {
        const exactResult = result.data;
        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 animate-in fade-in zoom-in duration-500">
            
            {/* Details Card */}
            <div className="clay-card p-5 sm:p-8 flex flex-col justify-center">
              <h3 className="text-lg sm:text-xl font-bold text-gray-800 border-b pb-4 mb-4 flex items-center gap-2">
                <MapPin className="text-[var(--bob-orange)]" /> Record Index Details
              </h3>
              
              <div className="space-y-3 sm:space-y-4 text-base sm:text-lg">
                <div className="flex justify-between items-center p-3 rounded-xl bg-white/40">
                  <span className="text-gray-500 font-medium">Module</span>
                  <span className="font-bold text-[var(--bob-blue)]">{exactResult.moduleType}</span>
                </div>
                <div className="flex justify-between items-center p-3 rounded-xl bg-white/40">
                  <span className="text-gray-500 font-medium">Row Position</span>
                  <span className={clsx(
                    "font-bold px-3 py-1 rounded-full text-sm",
                    exactResult.position === 'front' ? "bg-orange-100 text-[var(--bob-orange)]" : "bg-blue-100 text-[var(--bob-blue)]"
                  )}>
                    {exactResult.position === 'front' ? 'FRONT ROW' : 'REAR ROW'}
                  </span>
                </div>
                <div className="flex justify-between items-center p-3 rounded-xl bg-white/40">
                  <span className="text-gray-500 font-medium">File Tag</span>
                  <span className="font-bold text-[var(--bob-orange)]">{exactResult.fileTag}</span>
                </div>
                <div className="flex justify-between items-center p-3 rounded-xl bg-white/40">
                  <span className="text-gray-500 font-medium">Rack ID</span>
                  <span className="font-bold text-gray-800 text-2xl">{exactResult.rackId}</span>
                </div>
                <div className="flex justify-between items-center p-3 rounded-xl bg-white/40">
                  <span className="text-gray-500 font-medium">Shelf ID</span>
                  <span className="font-bold text-gray-800 text-2xl">{exactResult.shelfId}</span>
                </div>
                <div className="flex justify-between items-center p-3 rounded-xl bg-[var(--bob-blue)] text-white shadow-md">
                  <span className="font-medium text-blue-100">Record Index</span>
                  <span className="font-bold text-2xl">
                    {exactResult.accountNumbers ? exactResult.accountNumbers.indexOf(accountNumber.trim()) + 1 : '-'}
                  </span>
                </div>
              </div>
            </div>

            {/* Rack Visualizer */}
            <div className="clay-card p-5 sm:p-8 bg-[#e6ecf2] flex flex-col items-center">
              <h3 className="text-lg font-bold text-gray-700 mb-6 text-center">Visual Position</h3>
              
              <div className="pl-8 sm:pl-0 w-full flex justify-center">
                <div className="relative bg-gray-800 rounded-lg p-2 w-full max-w-[240px] shadow-2xl border-4 border-gray-700 mt-4">
                {/* Rack Label */}
                <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-gray-800 text-white text-xs font-bold px-3 py-1 rounded-t-lg whitespace-nowrap">
                  RACK: {exactResult.rackId}
                </div>

                {/* Generate 5 shelves visually from top to bottom (Top is 0) */}
                {(() => {
                  const startShelf = Math.max(0, exactResult.shelfId > 3 ? exactResult.shelfId - 2 : 0);
                  const shelves = Array.from({length: 5}, (_, i) => startShelf + i);
                  
                  return shelves.map((shelfIndex) => {
                    const isTargetSlab = shelfIndex === exactResult.shelfId;
                    
                    return (
                      <div key={shelfIndex} className="relative mb-6 last:mb-0">
                        {/* Slab Base */}
                        <div className={clsx(
                          "h-3 w-full rounded-sm shadow-md mt-12",
                          isTargetSlab ? "bg-[var(--bob-orange)]" : "bg-gray-400"
                        )}></div>
                        
                        {/* File Visualization on Slab */}
                        {isTargetSlab && (
                          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center justify-end h-12 w-full">
                            
                            {/* Rear Position Indicator */}
                            <div className={clsx(
                              "absolute w-16 h-10 rounded-t-sm border-2 border-dashed transition-all",
                              exactResult.position === 'rear' ? "bg-blue-200 border-blue-500 z-10 bottom-2" : "bg-transparent border-gray-400 opacity-30 bottom-2"
                            )}>
                              {exactResult.position === 'rear' && <div className="text-[10px] text-center mt-1 font-bold text-blue-800">REAR</div>}
                            </div>

                            {/* Front Position Indicator */}
                            <div className={clsx(
                              "absolute w-20 h-8 rounded-t-sm border-2 transition-all",
                              exactResult.position === 'front' ? "bg-orange-200 border-orange-500 shadow-lg z-20 bottom-0" : "bg-transparent border-dashed border-gray-400 opacity-30 bottom-0 z-20"
                            )}>
                              {exactResult.position === 'front' && <div className="text-[10px] text-center mt-1 font-bold text-orange-800">FRONT</div>}
                            </div>
                          </div>
                        )}

                        {/* Empty files for non-target slabs for visual context */}
                        {!isTargetSlab && (
                          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex space-x-1">
                            <div className="w-2 h-8 bg-gray-500/50 rounded-sm"></div>
                            <div className="w-2 h-8 bg-gray-500/50 rounded-sm"></div>
                            <div className="w-2 h-8 bg-gray-500/50 rounded-sm translate-y-1 rotate-12"></div>
                          </div>
                        )}

                        {/* Shelf Number Label */}
                        <div className={clsx(
                          "absolute -left-8 bottom-4 text-xs font-bold px-2 py-1 rounded shadow-sm whitespace-nowrap",
                          isTargetSlab ? "text-[var(--bob-orange)] bg-orange-100" : "text-gray-500 bg-gray-200"
                        )}>
                          SHELF: {shelfIndex}
                        </div>
                      </div>
                    );
                  });
                })()}
                </div>
              </div>
              
              <p className="text-sm text-gray-500 mt-6 text-center">
                Navigate to Rack {exactResult.rackId}, locate Shelf {exactResult.shelfId}, and look in the {exactResult.position} row.
              </p>
            </div>
          </div>
        );
      })()}

      {result && (result.type === 'all' || result.type === 'partial') && (
        <div className="clay-card p-4 sm:p-6 lg:p-8 animate-in fade-in zoom-in duration-500 mt-6 sm:mt-8">
          <h3 className="text-lg sm:text-xl font-bold text-gray-800 border-b pb-4 mb-4 flex items-center gap-2">
            <Search className="text-[var(--bob-orange)]" /> Search Results
          </h3>

          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-100 text-gray-700">
                  <th className="p-3.5 border-b">Rack ID</th>
                  <th className="p-3.5 border-b">Shelf ID</th>
                  <th className="p-3.5 border-b">File Tag</th>
                  <th className="p-3.5 border-b">Row Position</th>
                  {result.type === 'all' ? (
                    <th className="p-3.5 border-b">Total Account Numbers</th>
                  ) : (
                    <th className="p-3.5 border-b">Account Number</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {result.data.map((item, index) => (
                  <tr key={index} className="border-b hover:bg-gray-50">
                    <td className="p-3.5 font-semibold">{item.rackId}</td>
                    <td className="p-3.5">{item.shelfId}</td>
                    <td className="p-3.5 text-[var(--bob-orange)] font-medium">{item.fileTag}</td>
                    <td className="p-3.5">
                      <span className={clsx(
                        "font-bold px-2.5 py-1 rounded-full text-xs",
                        item.position === 'front' ? "bg-orange-100 text-[var(--bob-orange)]" : "bg-blue-100 text-[var(--bob-blue)]"
                      )}>
                        {item.position === 'front' ? 'FRONT ROW' : 'REAR ROW'}
                      </span>
                    </td>
                    {result.type === 'all' ? (
                      <td className="p-3.5 font-bold text-[var(--bob-blue)]">{item.totalAccounts}</td>
                    ) : (
                      <td className="p-3.5 font-bold text-[var(--bob-blue)] font-mono">{item.accountNumber}</td>
                    )}
                  </tr>
                ))}
                {result.data.length === 0 && (
                  <tr>
                    <td colSpan="5" className="p-4 text-center text-gray-500">
                      No matching records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Multi-Row Card View */}
          <div className="md:hidden space-y-3">
            {result.data.map((item, index) => (
              <div
                key={index}
                className="rounded-2xl bg-white/75 border border-gray-200 p-4 space-y-2.5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-gray-100">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="font-bold text-gray-800">Rack {item.rackId}</span>
                    <span className="text-gray-300">&bull;</span>
                    <span className="font-semibold text-gray-700">Shelf {item.shelfId}</span>
                  </div>
                  <span className={clsx(
                    "font-bold px-2.5 py-1 rounded-full text-xs",
                    item.position === 'front' ? "bg-orange-100 text-[var(--bob-orange)]" : "bg-blue-100 text-[var(--bob-blue)]"
                  )}>
                    {item.position === 'front' ? 'FRONT ROW' : 'REAR ROW'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                      File Tag
                    </div>
                    <div className="font-semibold text-[var(--bob-orange)] mt-0.5">{item.fileTag}</div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                      {result.type === 'all' ? 'Total Accounts' : 'Account Number'}
                    </div>
                    <div className="font-bold text-[var(--bob-blue)] font-mono mt-0.5 break-all">
                      {result.type === 'all' ? item.totalAccounts : item.accountNumber}
                    </div>
                  </div>
                </div>
              </div>
            ))}
            {result.data.length === 0 && (
              <div className="p-4 text-center text-gray-500 bg-white/50 rounded-2xl border border-gray-100">
                No matching records found.
              </div>
            )}
          </div>
        </div>
      )}
      {result && result.type === 'atm' && (
        <AtmSearchResults
          records={result.data}
          onMarkCollected={handleMarkCollected}
          collectingId={collectingId}
          onDeleteRecord={handleDeleteAtmRecord}
          deletingId={deletingId}
        />
      )}
    </div>
  );
}
