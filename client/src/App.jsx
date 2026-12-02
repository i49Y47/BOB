import { BrowserRouter as Router, Routes, Route, Link, useLocation } from 'react-router-dom';
import AddRecord from './pages/AddRecord';
import SearchRecord from './pages/SearchRecord';
import { Database, Search } from 'lucide-react';
import clsx from 'clsx';

function Navbar() {
  const location = useLocation();
  const isAddPage = location.pathname === '/add';

  return (
    <nav className="clay-card w-full max-w-7xl px-4 py-3 sm:px-6 sm:py-4 flex flex-col sm:flex-row justify-between items-center gap-3 sm:gap-4 mb-5 sm:mb-8">
      <Link to="/" className="flex items-center gap-3 w-full sm:w-auto justify-center sm:justify-start">
        <img
          src="/Bank-of-Baroda-icon.png"
          alt="Bank of Baroda Logo"
          className="h-8 sm:h-10 object-contain drop-shadow-md shrink-0"
        />
        <h1 className="text-lg sm:text-2xl font-bold text-[var(--bob-blue)] truncate">
          Record Room Manager
        </h1>
      </Link>

      <div className="grid grid-cols-2 sm:flex gap-2.5 sm:gap-3 w-full sm:w-auto">
        <Link to="/add" className="w-full sm:w-auto">
          <button
            type="button"
            className={clsx(
              'clay-btn clay-btn-blue px-3 sm:px-6 py-2.5 sm:py-2 flex items-center justify-center gap-2 w-full text-sm sm:text-base whitespace-nowrap',
              isAddPage && 'ring-2 ring-blue-300 ring-offset-2'
            )}
          >
            <Database size={18} />
            <span>Add Record</span>
          </button>
        </Link>
        <Link to="/" className="w-full sm:w-auto">
          <button
            type="button"
            className={clsx(
              'clay-btn clay-btn-orange px-3 sm:px-6 py-2.5 sm:py-2 flex items-center justify-center gap-2 w-full text-sm sm:text-base whitespace-nowrap',
              !isAddPage && 'ring-2 ring-orange-300 ring-offset-2'
            )}
          >
            <Search size={18} />
            <span>Search</span>
          </button>
        </Link>
      </div>
    </nav>
  );
}

function App() {
  return (
    <Router>
      <div className="min-h-screen px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8 flex flex-col items-center">
        <Navbar />

        {/* Main Content Area */}
        <main className="w-full max-w-7xl flex-1">
          <Routes>
            <Route path="/" element={<SearchRecord />} />
            <Route path="/add" element={<AddRecord />} />
          </Routes>
        </main>
      </div>
    </Router>
  );
}

export default App;
