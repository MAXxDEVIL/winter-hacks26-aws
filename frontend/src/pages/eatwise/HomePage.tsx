/* Home screen — greeting + location, dish carousel, Popular near you, Eating history */
import { useNavigate } from 'react-router';
import { MapPin, Flame, Search, Menu } from 'lucide-react';
import { DishCard } from '@/components/eatwise/DishCard';
import BottomNav from '@/components/layout/EatwiseLayout';

type Dish = {
  id: string;
  title: string;
  cuisine: string;
  price: string;
  rating: number;
  calories: number;
  healthy: boolean;
  image: string;
  prepMinutes: number;
};

type Place = {
  name: string;
  cuisine: string;
  distance: string;
  healthy: boolean;
};

type HistoryItem = {
  name: string;
  calories: number;
  healthy: boolean;
  when: string;
};

const TODAY_DISHES: Dish[] = [
  {
    id: 'd1',
    title: 'Palak Paneer',
    cuisine: 'North Indian • 320 kcal',
    price: '₹220',
    rating: 4.8,
    calories: 320,
    healthy: true,
    prepMinutes: 22,
    image: 'https://images.unsplash.com/photo-1591706838878-eb5b99607642?auto=format&fit=crop&w=600&q=80',
  },
  {
    id: 'd2',
    title: 'Masala Dosa',
    cuisine: 'South Indian • 380 kcal',
    price: '₹180',
    rating: 4.9,
    calories: 380,
    healthy: true,
    prepMinutes: 18,
    image: 'https://images.unsplash.com/photo-1606778217628-697e77a95825?auto=format&fit=crop&w=600&q=80',
  },
  {
    id: 'd3',
    title: 'Butter Chicken',
    cuisine: 'North Indian • 560 kcal',
    price: '₹290',
    rating: 4.7,
    calories: 560,
    healthy: false,
    prepMinutes: 28,
    image: 'https://images.unsplash.com/photo-1588636937176-20ae7b993090?auto=format&fit=crop&w=600&q=80',
  },
];

const NEARBY: Place[] = [
  { name: 'Green Leaf Café', cuisine: 'Salads • Healthy', distance: '0.8 km', healthy: true },
  { name: 'Spice Street', cuisine: 'Street food • Indulgent', distance: '1.2 km', healthy: false },
  { name: 'Bowl & Co.', cuisine: 'Grain bowls • Healthy', distance: '1.6 km', healthy: true },
];

const HISTORY: HistoryItem[] = [
  { name: 'Chana Masala', calories: 290, healthy: true, when: 'Yesterday, Lunch' },
  { name: 'Samosa Chaat', calories: 340, healthy: false, when: 'Yesterday, Snack' },
  { name: 'Vegetable Pulao', calories: 310, healthy: true, when: '2 days ago, Dinner' },
];

export default function HomePage() {
  const navigate = useNavigate();
  return (
    <div className="flex min-h-screen flex-col bg-sage-bg text-ink">
      {/* Top bar */}
      <header className="sticky top-0 z-40 bg-sage-bg/90 backdrop-blur border-b border-[#2F7D4F]/10 px-5 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="size-5 text-forest" />
            <span className="text-sm font-semibold">Delhi, Connaught Place</span>
          </div>
          <button className="size-10 radius-pill bg-card shadow-card flex items-center justify-center text-forest hover:bg-[#2F7D4F]/5">
            <Menu className="size-5" />
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-5 py-6">
        {/* Greeting */}
        <div className="mb-5">
          <h1 className="text-3xl font-bold tracking-tight">Good morning 👋</h1>
          <p className="text-muted text-sm">Here's a suggestion that fits today's calorie goal.</p>
        </div>

        {/* Today's suggestion carousel */}
        <section className="mb-6">
          <h2 className="text-xl font-bold mb-3">Today's suggestion</h2>
          <div className="flex gap-3 overflow-x-auto scroll-smooth snap-x -mb-8 pb-8 pr-1 scrollbar-hide">
            <div className="flex shrink-0" />
            {TODAY_DISHES.map((dish) => (
              <DishCard
                key={dish.id}
                dish={dish}
                onAdd={(id: string) => navigate(`/eatwise/dish/${id}`)}
              />
            ))}
            <div className="flex shrink-0" />
          </div>
        </section>

        {/* Popular near you */}
        <section className="mb-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xl font-bold">Popular near you</h2>
            <PillNav label="See all" onClick={() => navigate('/eatwise/search')} />
          </div>
          <div className="space-y-2">
            {NEARBY.map((place) => (
              <PlaceRow key={place.name} {...place} />
            ))}
          </div>
        </section>

        {/* Eating history */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xl font-bold">Eating history</h2>
          </div>
          <div className="space-y-2">
            {HISTORY.map((item) => (
              <HistoryRow key={item.name} {...item} />
            ))}
          </div>
        </section>
        <div className="h-[120px]" /> {/* bottom nav clearance */}
      </main>

      <BottomNav active="home" />
    </div>
  );
}

function PillNav({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1 radius-pill px-3 py-1.5 text-xs font-bold bg-card border border-[#2F7D4F]/20 text-forest shadow-card hover:bg-[#A8D77E]/30 transition-colors"
    >
      {label} <Search className="size-3.5" />
    </button>
  );
}

function PlaceRow({ name, cuisine, distance, healthy }: Place) {
  const row = healthy ? 'bg-[#A8D77E]/20 border-[#A8D77E]/50 text-forest' : 'bg-[#FFC98A]/20 border-[#FFC98A]/50 text-[#B45309]';
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 radius-xl bg-card border border-[#2F7D4F]/20 shadow-card">
      <div className="flex items-center gap-3">
        <div className="size-10 radius-xl bg-[#2F7D4F]/10 flex items-center justify-center text-forest font-bold text-sm">
          {name.charAt(0)}
        </div>
        <div>
          <div className="font-semibold text-sm">{name}</div>
          <div className="text-[11px] text-muted">{cuisine}</div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className={`text-[10px] font-bold radius-pill px-2 py-0.5 ${row}`}>
          {healthy ? 'Healthy' : 'Indulgent'}
        </span>
        <span className="text-[11px] font-semibold text-ink">{distance}</span>
        <Flame className="size-4 text-peach" />
      </div>
    </div>
  );
}

function HistoryRow({ name, calories, healthy, when }: HistoryItem) {
  const row = healthy ? 'bg-[#A8D77E]/20 border-[#A8D77E]/50 text-forest' : 'bg-[#FFC98A]/20 border-[#FFC98A]/50 text-[#B45309]';
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 radius-xl bg-card border border-[#2F7D4F]/20 shadow-card">
      <div className="flex items-center gap-3">
        <div className="size-10 radius-xl bg-sage-bg flex items-center justify-center text-forest font-bold text-sm">
          {name.charAt(0)}
        </div>
        <div>
          <div className="font-semibold text-sm">{name}</div>
          <div className="text-[11px] text-muted">{when}</div>
        </div>
      </div>
      <div className="flex items-end gap-1">
        <span className="font-bold text-lg text-ink">{calories}</span>
        <span className="text-[10px] text-muted pb-1">kcal</span>
        <span className={`text-[10px] font-bold radius-pill px-2 py-0.5 ${row}`}>
          {healthy ? 'Healthy' : 'Indulgent'}
        </span>
      </div>
    </div>
  );
}
