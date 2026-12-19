/* Onboarding / splash screen — dark-green gradient, hero food photo, value prop, circular next */
import { useNavigate } from 'react-router';
import { ArrowRight, Leaf } from 'lucide-react';

export default function OnboardingPage() {
  const navigate = useNavigate();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-forest text-white font-display px-6">
      <div className="relative w-full max-w-[430px] flex flex-col items-center justify-center gap-6 rounded-[40px] bg-gradient-to-br from-forest via-[#23613E] to-[#1A5238] shadow-forest/30 p-8 border border-[#2F7D4F]/20 overflow-hidden">
        {/* decorative gradient orbs */}
        <div className="absolute -top-20 -right-20 w-40 h-40 bg-[#A8D77E]/20 rounded-full blur-[100px]" />
        <div className="absolute -bottom-20 -left-20 w-40 h-40 bg-[#FFC98A]/20 rounded-full blur-[100px]" />
        <div className="absolute top-1/3 left-0 w-20 h-20 bg-white/10 rounded-full blur-[60px]" />

        <div className="flex items-center gap-2 z-10">
          <Leaf className="size-6 bg-white/15 p-1.5 radius-pill" />
          <h2 className="text-3xl font-bold tracking-tight">Eatwise</h2>
        </div>

        <img
          src="https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80"
          alt="Top-down salad on dark plate"
          className="z-10 w-[260px] h-[260px] object-cover rounded-[32px] shadow-soft border border-white/20"
        />

        <p className="z-10 text-mint/90 text-center text-lg leading-relaxed max-w-[260px]">
          Meals that fit your calorie goal, discovered and scheduled for your day.
        </p>

        <div className="z-10 flex flex-col items-center gap-4 w-full">
          <button
            onClick={() => navigate('/eatwise')}
            className="size-16 radius-pill bg-white text-forest font-bold shadow-soft flex items-center justify-center hover:bg-mint transition-colors active:scale-95"
            aria-label="Next"
          >
            <ArrowRight className="size-6" />
          </button>
          <p className="text-[13px] text-mint/60 text-center">Next</p>
          <button
            onClick={() => navigate('/eatwise')}
            className="py-2.5 radius-pill bg-transparent border border-white/20 text-white font-medium text-sm hover:bg-white/10 transition-colors"
          >
            I already have an account
          </button>
        </div>

        <div className="z-10 flex gap-1 text-[11px] text-mint/60">
          <span className="w-1.5 h-1.5 bg-white radius-pill" />
          <span className="w-1.5 h-1.5 bg-white/40 radius-pill" />
          <span className="w-1.5 h-1.5 bg-white/40 radius-pill" />
        </div>
      </div>
    </div>
  );
}
