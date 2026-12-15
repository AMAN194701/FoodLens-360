import { House, Scale, ScanLine, Sparkles, UserRound } from 'lucide-react';

export const navigation = [
  { to: '/', label: 'Home', icon: House },
  { to: '/scanner', label: 'Food Scanner', icon: ScanLine },
  { to: '/comparison', label: 'Product Comparison', icon: Scale },
  { to: '/coach', label: 'AI Nutrition Coach', icon: Sparkles },
  { to: '/profile', label: 'Household Profiles', icon: UserRound },
] as const;
