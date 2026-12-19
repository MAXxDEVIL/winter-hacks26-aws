/* Bottom navigation — Home, Search, Schedule (center, highlighted), Profile */
import { useNavigate } from 'react-router';
import { Home, Search, Calendar, User } from 'lucide-react';

const NAV = [
  { key: 'home', label: 'Home', icon: Home, path: '/eatwise' },
  { key: 'search', label: 'Search', icon: Search, path: '/eatwise/search' },
  { key: 'schedule', label: 'Schedule', icon: Calendar, path: '/eatwise/schedule' },
  { key: 'profile', label: 'Profile', icon: User, path: '/eatwise/profile' },
] as const;

export default function BottomNav({ active }: { active: string }) {
  const navigate = useNavigate();
  return (
    <nav
      className="fixed bottom-0 left-0 right-0 h-[80px] bg-card border-t-2 border-forest/10 shadow-soft z-50 px-4 pb-6"
      aria-label="Bottom navigation"
    >
      <div className="flex items-center justify-between">
        {NAV.map((item) => {
          const isActive = active === item.key;
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              onClick={() => navigate(item.path)}
              className={`
                flex flex-col items-center justify-center gap-1.5 p-2
                transition-colors duration-200
                ${isActive
                  ? 'text-forest bg-forest/10'
                  : 'text-muted hover:text-forest hover:bg-mint/20'}
                radius-xl
              `}
              aria-pressed={isActive}
              title={item.label}
            >
              <div className={`relative size-6`}>
                <Icon className={`size-5 ${isActive ? 'text-forest' : 'text-muted'}`} />
                {isActive && (
                  <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 size-2 bg-forest radius-pill" />
                )}
              </div>
              <span className="text-[10px] font-semibold tracking-tight uppercase">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
