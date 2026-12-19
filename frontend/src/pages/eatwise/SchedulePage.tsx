/* Schedule screen — weekly calorie progress, date strip, meal slots */
import React from 'react';
import { useNavigate } from 'react-router';
import { Calendar, ChevronLeft, Clock, Plus } from 'lucide-react';
import { ProgressBar, PillButton, AvatarRow } from '@/components/eatwise';
import BottomNav from '@/components/layout/EatwiseLayout';
import { cn } from '@/lib/utils';

type Range = 'week' | 'month' | 'all';

const RANGES: Array<{ label: string; value: Range }> = [
  { label: 'Last week', value: 'week' },
  { label: 'This week', value: 'month' },
  { label: 'All time', value: 'all' },
];

type Meal = {
  name: string;
  time: string;
  range: string;
  icon: React.ElementType;
};

const MEALS: Meal[] = [
  { name: 'Breakfast', time: '7:00–9:00', range: '300–500 kcal', icon: Clock },
  { name: 'Lunch', time: '12:00–2:00', range: '500–700 kcal', icon: Clock },
  { name: 'Dinner', time: '7:00–9:00', range: '400–600 kcal', icon: Clock },
];

export default function SchedulePage() {
  const navigate = useNavigate();
  const [range, setRange] = React.useState<Range>('week');
  const [date, setDate] = React.useState('Wed 19');

  return (
    <div className="flex min-h-screen flex-col bg-sage-bg text-ink">
      <header className="sticky top-0 z-40 bg-sage-bg/90 backdrop-blur border-b border-[#2F7D4F]/10 px-5 py-4">
        <div className="flex items-center justify-between">
          <button
            onClick={() => navigate('/eatwise')}
            className="flex items-center gap-2 radius-pill px-3 py-2 bg-card shadow-card text-forest font-semibold hover:bg-[#2F7D4F]/5 transition-colors"
          >
            <ChevronLeft className="size-4" /> Back
          </button>
          <div className="flex items-center gap-2">
            <Calendar className="size-5 text-forest" />
            <span className="text-sm font-semibold">{date}</span>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-5 py-4">
        {/* Range toggle */}
        <section className="mb-5">
          <div className="flex gap-2 radius-pill bg-card border border-[#2F7D4F]/20 shadow-card p-1">
            {RANGES.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setRange(opt.value)}
                className={cn(
                  'px-4 py-1.5 radius-pill text-xs font-semibold transition-colors',
                  range === opt.value
                    ? 'bg-forest text-white shadow-soft'
                    : 'text-muted hover:text-forest',
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <ProgressBar value={72} label="This week vs goal (1,750 kcal)" />
        </section>

        {/* Date strip */}
        <section className="mb-5">
          <div className="flex gap-2 overflow-x-auto scroll-smooth snap-x pr-1 scrollbar-hide">
            {['Mon 17', 'Tue 18', 'Wed 19', 'Thu 20', 'Fri 21', 'Sat 22', 'Sun 23'].map((d) => (
              <button
                key={d}
                onClick={() => setDate(d)}
                className={cn(
                  'snap-start shrink-0 px-4 py-2 radius-xl text-sm font-semibold border-2 transition-colors',
                  d === date
                    ? 'bg-forest text-white border-forest shadow-soft'
                    : 'border-transparent text-muted hover:border-[#2F7D4F]/30 hover:bg-[#2F7D4F]/5',
                )}
              >
                {d}
              </button>
            ))}
          </div>
        </section>

        {/* Meal slots */}
        <section>
          {MEALS.map((meal) => {
            const Icon = meal.icon;
            const filled = meal.name === 'Lunch';
            return (
              <MealSlot key={meal.name} meal={meal} Icon={Icon} filled={filled} />
            );
          })}
          <div className="h-[120px]" /> {/* bottom nav clearance */}
        </section>
      </main>

      <BottomNav active="schedule" />
    </div>
  );
}

function MealSlot({
  meal,
  Icon,
  filled,
}: {
  meal: Meal;
  Icon: React.ElementType;
  filled: boolean;
}) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 px-4 py-4 radius-xl bg-card border-2 shadow-card transition-colors',
        filled
          ? 'border-forest bg-[#2F7D4F]/5'
          : 'border-[#2F7D4F]/20 hover:border-[#2F7D4F]/40 hover:bg-[#2F7D4F]/3',
      )}
    >
      <div className="flex items-center gap-3">
        <div className="size-11 radius-pill bg-[#2F7D4F]/10 flex shrink-0 items-center justify-center text-forest font-bold text-sm">
          <Icon className="size-5" />
        </div>
        <div>
          <div className="font-semibold text-sm">{meal.name}</div>
          <div className="text-[11px] text-muted">{meal.time}</div>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-[11px] font-bold text-muted">{meal.range}</span>
        <AvatarRow items={filled ? [{ name: 'Dal', color: 'bg-mint' }] : undefined} />
        <PillButton variant="outline" onClick={() => {}} className="px-3 py-1.5 text-xs">
          <Plus className="size-4" /> Add
        </PillButton>
      </div>
    </div>
  );
}
