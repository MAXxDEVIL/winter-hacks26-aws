/* Search placeholder screen */
import { useNavigate } from 'react-router';
import { ChevronLeft, Search } from 'lucide-react';
import BottomNav from '@/components/layout/EatwiseLayout';

export default function SearchPage() {
  const navigate = useNavigate();
  return (
    <div className="flex min-h-screen flex-col bg-sage-bg text-ink">
      <header className="sticky top-0 z-40 bg-sage-bg/90 backdrop-blur border-b border-[#2F7D4F]/10 px-5 py-4">
        <button
          onClick={() => navigate('/eatwise')}
          className="flex items-center gap-2 radius-pill px-3 py-2 bg-card shadow-card text-forest font-semibold hover:bg-[#2F7D4F]/5 transition-colors"
        >
          <ChevronLeft className="size-4" /> Back
        </button>
      </header>
      <main className="flex-1 px-5 py-6">
        <div className="flex items-center gap-2 mb-6">
          <Search className="size-6 text-forest" />
          <input
            placeholder="Search dishes, cuisines, places…"
            className="flex-1 text-lg font-bold bg-transparent border-b-2 border-forest focus:border-peach outline-none pb-1"
          />
        </div>
        <div className="text-muted text-center py-20">Search results appear here.</div>
        <div className="h-[120px]" />
      </main>
      <BottomNav active="search" />
    </div>
  );
}
