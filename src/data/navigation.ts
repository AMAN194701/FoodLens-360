import { ChartNoAxesCombined, House, Leaf, Scale, ScanLine, ShoppingBasket, Sparkles, UserRound } from 'lucide-react';

export const navigation = [
  { to: '/', label: 'Home', icon: House },
  { to: '/scanner', label: 'Food Scanner', icon: ScanLine },
  { to: '/comparison', label: 'Product Comparison', icon: Scale },
  { to: '/freshness', label: 'Freshness Scanner', icon: Leaf },
  { to: '/nutrition', label: 'Nutrition Dashboard', icon: ChartNoAxesCombined },
  { to: '/basket', label: 'Smart Grocery Basket', icon: ShoppingBasket },
  { to: '/coach', label: 'AI Meal Coach', icon: Sparkles },
  { to: '/profile', label: 'User Profile', icon: UserRound },
] as const;
