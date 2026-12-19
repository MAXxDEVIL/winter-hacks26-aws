/* Dish detail screen — hero photo, name, price, status dot, nutrition chips,
   description, mini map, Add to schedule button */
import { useNavigate } from 'react-router';
import { MapPin, Flame, Plus, ChevronLeft } from 'lucide-react';
import { Chip, StatusDot, MapPlaceholder, PillButton, AvatarRow } from '@/components/eatwise';
import BottomNav from '@/components/layout/EatwiseLayout';

export default function DetailPage() {
  const navigate = useNavigate();
  const dish = {
    id: 'd3',
    title: 'Butter Chicken',
    cuisine: 'North Indian',
    price: '₹290',
    status: 'open' as const,
    calories: 560,
    protein: '24 g',
    carbs: '38 g',
    fat: '22 g',
    healthy: false,
    image: 'https://images.unsplash.com/photo-1588636937176-20ae7b993090?auto=format&fit=crop&w=900&q=80',
    description:
      'Tender chicken simmered in a rich, creamy tomato-and-butter gravy with fenugreek and garam masala. Served with garlic naan. A comforting indulgent classic — best enjoyed as an occasional treat within your weekly calorie budget.',
  };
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

      <main className="flex-1 overflow-y-auto px-5 py-4">
        {/* Hero image */}
        <div className="relative h-[320px] w-full radius-[32px] overflow-hidden shadow-soft mb-4 bg-sage-bg">
          <img
            src={dish.image}
            alt={dish.title}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-forest/60 via-transparent to-transparent" />
          <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between">
            <div>
              <div className="flex items-center gap-2">
                <StatusDot status={dish.status} />
                <span className="text-sm font-semibold text-white">
                  {dish.status === 'open' ? 'Open • Delivers' : 'Closed'}
                </span>
              </div>
              <h1 className="text-3xl font-bold text-white mt-1 leading-snug">{dish.title}</h1>
              <div className="flex items-center gap-2 text-white/90 text-sm mt-1">
                <Flame className="size-4" /> {dish.calories} kcal
              </div>
            </div>
            <span className="text-xl font-bold text-white bg-[#2F7D4F]/80 px-3 py-1.5 radius-pill backdrop-blur">
              {dish.price}
            </span>
          </div>
        </div>

        {/* Nutrition chips row */}
        <div className="flex gap-2 mb-5">
          <Chip>{`🔥 ${dish.calories} kcal`}</Chip>
          <Chip>{`💪 Protein ${dish.protein}`}</Chip>
          <Chip>{`🍞 Carbs ${dish.carbs}`}</Chip>
          <Chip>{`🧈 Fat ${dish.fat}`}</Chip>
        </div>

        {/* Description */}
        <section className="mb-5">
          <h2 className="text-xl font-bold mb-2">About this dish</h2>
          <p className="text-muted leading-relaxed text-sm max-w-[430px]">
            {dish.description}
          </p>
        </section>

        {/* Mini map */}
        <section className="mb-6">
          <div className="flex items-center gap-2 mb-2">
            <MapPin className="size-5 text-forest" />
            <h2 className="text-xl font-bold">Where to find it</h2>
          </div>
          <MapPlaceholder className="w-full" />
        </section>

        {/* Recommended dishes avatars */}
        <section className="mb-6">
          <h2 className="text-xl font-bold mb-3">Goes well with</h2>
          <AvatarRow />
        </section>

        {/* Primary CTA */}
        <div className="px-5 py-6 mb-8">
          <PillButton
            onClick={() => navigate('/eatwise/schedule')}
            className="w-full bg-forest text-white text-lg shadow-soft hover:bg-[#2F7D4F]/90 active:scale-95"
          >
            <Plus className="size-5" /> Add to schedule
          </PillButton>
          <p className="text-[11px] text-muted text-center mt-3">
            Adds this meal to today's dinner slot and updates your weekly calorie progress.
          </p>
        </div>
      </main>

      <BottomNav active="schedule" />
    </div>
  );
}
