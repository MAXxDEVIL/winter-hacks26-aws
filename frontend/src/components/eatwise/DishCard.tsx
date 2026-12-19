/* Dish card — carousel item with healthy (green) / indulgent (peach) color coding */
import { Link } from 'react-router';
import { Heart, Clock } from 'lucide-react';
import { Chip, PillButton } from '@/components/eatwise';

type Dish = {
  id: string;
  title: string;
  cuisine: string;
  price: string;
  rating: number;
  calories: number;
  healthy: boolean; // green row = healthy, peach row = indulgent
  image: string;
  prepMinutes: number;
};

export function DishCard({ dish, onAdd }: { dish: Dish; onAdd?: (id: string) => void }) {
  const rowColor = dish.healthy ? 'bg-[#A8D77E]/15 border-[#A8D77E]/40 text-forest' : 'bg-[#FFC98A]/15 border-[#FFC98A]/40 text-[#B45309]';
  return (
    <Link
      to={`/eatwise/dish/${dish.id}`}
      className="flex flex-col gap-2.5 w-[210px] shrink-0 radius-xl bg-card border border-[#2F7D4F]/20 shadow-card overflow-hidden transition-transform hover:-translate-y-1 hover:shadow-forest/20 group"
    >
      <div className="relative aspect-[4/5] overflow-hidden bg-sage-bg">
        <img
          src={dish.image}
          alt={dish.title}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          loading="lazy"
        />
        <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1 radius-pill bg-white/85 backdrop-blur-sm border border-[#2F7D4F]/10">
          <span className={`size-1.5 ${dish.healthy ? 'bg-mint' : 'bg-peach'} radius-pill`} />
          <span className="text-[10px] font-bold text-forest">{dish.cuisine}</span>
        </div>
        <button
          aria-label={`Save ${dish.title}`}
          className="absolute top-3 right-3 size-8 radius-pill bg-white/90 shadow-card flex items-center justify-center text-forest hover:bg-mint transition-colors"
        >
          <Heart className="size-4" />
        </button>
      </div>
      <div className="px-3 pt-2 pb-2.5">
        <div className="flex items-baseline gap-1.5">
          <h3 className="font-display font-bold text-base text-ink leading-snug">{dish.title}</h3>
          <span className="ml-auto text-[11px] font-bold text-forest">{dish.price}</span>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-muted">
          <Clock className="size-3.5" />
          <span>{dish.prepMinutes} min</span>
          <span className="w-px bg-[#2F7D4F]/30 h-3 mx-1.5" />
          <span>{dish.rating} (120+)</span>
        </div>
        <div className={`text-[10px] font-semibold uppercase tracking-wider ${rowColor} radius-pill px-2.5 py-0.5 inline-block`}>
          {dish.healthy ? 'Healthy' : 'Indulgent'}
        </div>
        <div className="flex items-center justify-between mt-2">
          <Chip>{`${dish.calories} kcal`}</Chip>
          {onAdd ? (
            <PillButton variant="outline" onClick={(e) => { e.stopPropagation(); onAdd(dish.id); }}>
              +
            </PillButton>
          ) : null}
        </div>
      </div>
    </Link>
  );
}
