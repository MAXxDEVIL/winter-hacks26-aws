/* Profile placeholder screen */
import { useNavigate } from 'react-router';
import { ChevronLeft, User, Settings, LogOut } from 'lucide-react';
import BottomNav from '@/components/layout/EatwiseLayout';
import { PillButton } from '@/components/eatwise';

export default function ProfilePage() {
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
        <div className="flex items-center gap-4 mb-8">
          <div className="size-16 radius-pill bg-mint flex items-center justify-center text-white font-bold text-2xl">E</div>
          <div>
            <h2 className="text-2xl font-bold">You</h2>
            <p className="text-muted text-sm">Weekly goal: 1,750 kcal</p>
          </div>
        </div>
        <div className="space-y-3">
          <button className="flex items-center justify-between w-full px-5 py-4 radius-xl bg-card border border-[#2F7D4F]/20 shadow-card text-left text-forest font-semibold hover:bg-[#2F7D4F]/5">
            <span className="flex items-center gap-2"><Settings className="size-5" /> Preferences</span>
            <ChevronLeft className="size-4" />
          </button>
          <button className="flex items-center justify-between w-full px-5 py-4 radius-xl bg-card border border-[#2F7D4F]/20 shadow-card text-left text-forest font-semibold hover:bg-[#2F7D4F]/5">
            <span className="flex items-center gap-2"><User className="size-5" /> Account</span>
            <ChevronLeft className="size-4" />
          </button>
          <PillButton variant="outline" className="w-full mt-6" onClick={() => navigate('/eatwise/onboarding')}>
            <LogOut className="size-5" /> Start over
          </PillButton>
        </div>
        <div className="h-[120px]" />
      </main>
      <BottomNav active="profile" />
    </div>
  );
}
