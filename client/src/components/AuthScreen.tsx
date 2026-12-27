import { useState } from 'react';
import { ArrowRight, ArrowUp, Check, Menu, Search, ShieldCheck, Sparkles, Star, X } from 'lucide-react';
import { api, setStoredToken } from '../api';
import { getDishImage } from '../dishImages';
import type { DietType, UserProfile } from '../types';
import BlurText from './reactbits/BlurText';
import SpotlightCard from './reactbits/SpotlightCard';

interface AuthScreenProps {
  onAuthenticated: (user: UserProfile, starterPrompt?: string) => void;
}

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

const SIGNATURE_DISHES = [
  { name: 'Mysore Masala Dosa', price: 272, city: 'Bengaluru', tag: 'Veg · Spice 4/5', rating: 4.8 },
  { name: 'Hyderabadi Chicken Biryani', price: 320, city: 'Hyderabad', tag: 'Bestseller', rating: 4.9 },
  { name: 'Paneer Butter Masala', price: 285, city: 'Delhi', tag: 'Veg · Rich', rating: 4.7 },
  { name: 'Pav Bhaji', price: 180, city: 'Mumbai', tag: 'Street Classic', rating: 4.6 },
  { name: 'Veg Hakka Noodles', price: 230, city: 'Pune', tag: 'Veg · Wok Toss', rating: 4.5 },
  { name: 'Gulab Jamun', price: 149, city: 'Chennai', tag: 'Jain · Sweet', rating: 4.8 },
];

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('demo@twiggy.in');
  const [password, setPassword] = useState('TwiggyDemo123!');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState<DietType>('veg');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [budget, setBudget] = useState(500);
  const [heroPrompt, setHeroPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const toggleAllergen = (item: string) => {
    setAllergens((prev) => (prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.signup({ email, password, name, city, address, diet, allergens, budget });
      setStoredToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLaunch = async (starterPrompt?: string) => {
    setError('');
    setLoading(true);
    try {
      const res = await api.login('demo@twiggy.in', 'TwiggyDemo123!');
      setStoredToken(res.token);
      onAuthenticated(res.user, starterPrompt?.trim() || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
      setAuthModalOpen(true);
    } finally {
      setLoading(false);
    }
  };

  const openAuth = (nextMode: 'login' | 'signup') => {
    setMode(nextMode);
    setError('');
    setAuthModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#1C1C1C] overflow-x-hidden">
      {/* Dribbble 27854465 Navbar in Swiggy Palette */}
      <header className="mx-auto max-w-7xl px-6 sm:px-10 pt-6 pb-4 flex items-center justify-between gap-4">
        <span className="font-display text-2xl sm:text-3xl font-black tracking-tight text-[#FF5200] uppercase select-none">
          TWIGGY GENIE
        </span>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => openAuth('login')}
            aria-label="Sign in"
            className="h-10 w-10 rounded-full border-[1.5px] border-[#1C1C1C] flex items-center justify-center text-[#1C1C1C] hover:bg-[#1C1C1C] hover:text-white transition"
          >
            <Search className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => handleDemoLaunch()}
            disabled={loading}
            className="rounded-full bg-[#FF5200] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04800] transition disabled:opacity-50"
          >
            TRY DEMO
          </button>
          <button
            type="button"
            onClick={() => openAuth('login')}
            className="rounded-full border-[1.5px] border-[#1C1C1C] px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-[#1C1C1C] hover:bg-[#1C1C1C] hover:text-white transition inline-flex items-center gap-2"
          >
            SIGN IN
            <Menu className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Layered Poster Hero with Real Food Photography */}
      <section className="relative mx-auto max-w-7xl px-6 sm:px-10 pt-6 pb-16">
        <svg
          viewBox="0 0 1200 420"
          className="pointer-events-none absolute inset-x-0 top-10 w-full h-auto"
          fill="none"
        >
          <path
            d="M-60 320 C 180 120, 460 380, 740 160 C 960 -10, 1140 240, 1280 110"
            stroke="#FFF2EB"
            strokeWidth="92"
            strokeLinecap="round"
          />
        </svg>

        <div className="relative z-10 space-y-8">
          <div className="relative max-w-4xl mx-auto text-center pt-2">
            <div className="hidden sm:inline-flex absolute right-0 -top-2 rotate-6 rounded-full bg-[#1C1C1C] px-4 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-white shadow-sm">
              6 CITIES · 3K DISHES
            </div>

            <BlurText
              text="BECAUSE YOU"
              animateBy="words"
              direction="top"
              delay={45}
              className="font-display text-5xl sm:text-7xl lg:text-8xl font-black uppercase tracking-tight text-[#FF5200] justify-center leading-[0.94]"
            />
            <h1 className="font-display text-5xl sm:text-7xl lg:text-8xl font-black uppercase tracking-tight text-[#1C1C1C] leading-[0.94]">
              WANT TO
            </h1>
          </div>

          {/* Centerpiece Real Photo Feast + Floating Dish Cards + Starburst */}
          <div className="relative mx-auto max-w-4xl flex flex-col items-center">
            <div className="relative flex items-center justify-center w-full">
              {/* Floating Left Dish Card */}
              <div className="hidden lg:flex items-center gap-3 absolute left-2 top-8 rounded-2xl border border-[#1C1C1C]/10 bg-white p-2.5 pr-4 shadow-[0_16px_40px_-14px_rgba(28,28,28,0.18)] -rotate-3">
                <img
                  src={getDishImage('Masala Dosa')}
                  alt="Masala Dosa"
                  className="h-14 w-14 rounded-xl object-cover"
                />
                <div>
                  <div className="text-xs font-extrabold text-[#1C1C1C]">Masala Dosa</div>
                  <div className="text-[11px] font-bold text-[#FF5200]">₹272 · 24 min</div>
                </div>
              </div>

              {/* Center Photo Bowl + Starburst + Sparkles */}
              <div className="relative w-64 h-64 sm:w-76 sm:h-76">
                <div className="hidden sm:flex absolute -left-8 top-6 z-20 h-20 w-20 -rotate-12 items-center justify-center drop-shadow-sm">
                  <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full fill-[#FC8019]">
                    <polygon points="50,2 61,18 80,10 80,29 98,35 88,52 98,69 80,75 80,94 61,86 50,100 39,86 20,94 20,75 2,69 12,52 2,35 20,29 20,10 39,18" />
                  </svg>
                  <span className="relative text-center text-[11px] font-extrabold uppercase leading-tight text-white">
                    UNDER
                    <br />
                    ₹300
                  </span>
                </div>

                <svg
                  viewBox="0 0 40 40"
                  className="hidden sm:block absolute -right-10 bottom-10 w-9 h-9 fill-[#FF5200]"
                >
                  <path d="M20 0 L24 16 L40 20 L24 24 L20 40 L16 24 L0 20 L16 16 Z" />
                </svg>
                <svg
                  viewBox="0 0 40 40"
                  className="hidden sm:block absolute -right-4 bottom-20 w-5 h-5 fill-[#FC8019]"
                >
                  <path d="M20 0 L24 16 L40 20 L24 24 L20 40 L16 24 L0 20 L16 16 Z" />
                </svg>

                <div className="w-full h-full rounded-full bg-[#FFF2EB] border-[6px] border-white shadow-[0_28px_60px_-18px_rgba(255,82,0,0.34)] overflow-hidden">
                  <img
                    src={getDishImage('Hyderabadi Chicken Biryani')}
                    alt="Twiggy Genie curated feast"
                    className="w-full h-full object-cover scale-105"
                  />
                </div>
              </div>

              {/* Floating Right Dish Card */}
              <div className="hidden lg:flex items-center gap-3 absolute right-2 bottom-6 rounded-2xl border border-[#1C1C1C]/10 bg-white p-2.5 pr-4 shadow-[0_16px_40px_-14px_rgba(28,28,28,0.18)] rotate-3">
                <img
                  src={getDishImage('Paneer Butter Masala')}
                  alt="Paneer Butter Masala"
                  className="h-14 w-14 rounded-xl object-cover"
                />
                <div>
                  <div className="text-xs font-extrabold text-[#1C1C1C]">Paneer Masala</div>
                  <div className="text-[11px] font-bold text-[#1BA672]">Veg · Peanut-free</div>
                </div>
              </div>
            </div>

            {/* Interactive Prompt Bar inside Hero */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleDemoLaunch(heroPrompt || 'Order something spicy under ₹300 arriving in 30 mins');
              }}
              className="mt-7 w-full max-w-xl"
            >
              <div className="flex items-center gap-2 rounded-full border-2 border-[#1C1C1C] bg-white p-1.5 pl-4 shadow-[4px_4px_0px_#FF5200]">
                <Sparkles className="h-4 w-4 text-[#FF5200] shrink-0" />
                <input
                  type="text"
                  value={heroPrompt}
                  onChange={(e) => setHeroPrompt(e.target.value)}
                  placeholder='Ask Genie... e.g. "spicy veg under ₹300 in 30 mins"'
                  className="flex-1 bg-transparent text-xs sm:text-sm font-medium text-[#1C1C1C] placeholder:text-zinc-400 outline-none"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] px-4 py-2 text-xs font-extrabold uppercase text-white hover:bg-[#E04800] transition shrink-0"
                >
                  {loading ? 'Opening...' : 'Ask Genie'}
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
              </div>
            </form>
          </div>

          {/* Bottom Hero Corner Anchors */}
          <div className="pt-4 grid grid-cols-1 md:grid-cols-12 gap-6 items-end">
            <div className="md:col-span-6 space-y-4">
              <p className="font-display text-base sm:text-lg font-extrabold text-[#1C1C1C] leading-snug max-w-md">
                Our AI-native MCP platform brings verified menus, allergen safety, and live delivery tracking to every craving.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleDemoLaunch()}
                  disabled={loading}
                  className="rounded-full bg-[#FF5200] px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04800] transition inline-flex items-center gap-2"
                >
                  ORDER NOW <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openAuth('signup')}
                  className="rounded-full border-[1.5px] border-[#1C1C1C] px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-[#1C1C1C] hover:bg-[#1C1C1C] hover:text-white transition"
                >
                  CREATE ACCOUNT
                </button>
              </div>
            </div>

            <div className="md:col-span-6 flex md:justify-end">
              <div className="space-y-2 md:text-right">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#1C1C1C]">
                  120+ PARTNER KITCHENS
                </div>
                <div className="flex items-center md:justify-end -space-x-2">
                  <span className="h-9 w-9 rounded-full border-2 border-white bg-[#FF5200] text-[10px] font-extrabold text-white flex items-center justify-center">
                    BLR
                  </span>
                  <span className="h-9 w-9 rounded-full border-2 border-white bg-[#FC8019] text-[10px] font-extrabold text-white flex items-center justify-center">
                    MUM
                  </span>
                  <span className="h-9 w-9 rounded-full border-2 border-white bg-[#1C1C1C] text-[10px] font-extrabold text-white flex items-center justify-center">
                    DEL
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Melting Wavy Swiggy-Orange Divider (#FF5200 -> #FFF2EB) */}
      <div className="w-full bg-[#FF5200] pt-3">
        <svg viewBox="0 0 1440 70" className="w-full h-10 sm:h-14 block fill-[#FFF2EB]" preserveAspectRatio="none">
          <path d="M0,16 C180,68 320,0 520,38 C720,76 860,6 1060,42 C1240,74 1360,18 1440,34 L1440,70 L0,70 Z" />
        </svg>
      </div>

      {/* Swiggy Salt (#FFF2EB) Section: Mission + Real Photo City Cards + Dish Gallery + Bento */}
      <div className="bg-[#FFF2EB]">
        <section className="mx-auto max-w-7xl px-6 sm:px-10 py-14 space-y-10">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-end">
            <div className="md:col-span-7 space-y-1">
              <div className="font-display text-3xl sm:text-5xl font-black uppercase text-[#1C1C1C] leading-tight">
                WE BELIEVE THAT
              </div>
              <div className="inline-block rounded-[22px] bg-[#FF5200] px-5 py-1.5 font-display text-3xl sm:text-5xl font-black uppercase text-white">
                FREEDOM CAN
              </div>
              <div className="font-display text-3xl sm:text-5xl font-black uppercase text-[#1C1C1C] leading-tight">
                BE DELIVERED
              </div>
            </div>

            <div className="md:col-span-5 space-y-4">
              <p className="font-display text-base sm:text-lg font-extrabold text-[#1C1C1C] leading-snug">
                Order what you want, whenever you want—with allergens, Jain rules, and delivery ETAs verified in code.
              </p>
              <button
                type="button"
                onClick={() => handleDemoLaunch()}
                className="rounded-full bg-[#FF5200] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04800] transition"
              >
                EXPLORE MENUS
              </button>
            </div>
          </div>

          {/* 3 Photo-Top + Swiggy Color-Blocked City Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                city: 'BENGALURU',
                bg: 'bg-[#FF5200]',
                img: getDishImage('Masala Dosa'),
                count: 20,
                desc: 'South Indian dosa icons, artisanal filter coffee, and spicy late-night bowls across Indiranagar.',
              },
              {
                city: 'MUMBAI',
                bg: 'bg-[#FC8019]',
                img: getDishImage('Pav Bhaji'),
                count: 20,
                desc: 'Jain-friendly kitchens, Bandra street chaat, and fresh coastal specials delivered hot.',
              },
              {
                city: 'DELHI',
                bg: 'bg-[#1C1C1C]',
                img: getDishImage('Butter Chicken'),
                count: 20,
                desc: 'Rich North Indian curries, sizzling tandoor platters, and fast delivery across NCR.',
              },
            ].map((c) => (
              <div
                key={c.city}
                className="group rounded-[24px] overflow-hidden border border-[#1C1C1C]/10 bg-white shadow-sm flex flex-col"
              >
                <div className="relative h-52 w-full overflow-hidden">
                  <img
                    src={c.img}
                    alt={c.city}
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
                  <span className="absolute top-3.5 right-3.5 rounded-full bg-white/95 px-3 py-1 text-xs font-extrabold text-[#1C1C1C] tabular-nums shadow-xs">
                    {c.count} Kitchens
                  </span>
                </div>
                <div className={`${c.bg} p-6 text-white flex-1 space-y-2`}>
                  <h3 className="font-display text-2xl font-black uppercase tracking-tight">{c.city}</h3>
                  <p className="text-sm font-medium leading-snug text-white/95">{c.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Popular Signature Dishes Strip with Real Photos */}
        <section className="mx-auto max-w-7xl px-6 sm:px-10 pb-14 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-widest text-[#FF5200]">
                3,000+ CURATED DISHES
              </span>
              <h2 className="font-display text-2xl sm:text-4xl font-black uppercase text-[#1C1C1C] mt-1">
                CRAVE-WORTHY PICKS
              </h2>
            </div>
            <button
              type="button"
              onClick={() => handleDemoLaunch()}
              className="rounded-full border-[1.5px] border-[#1C1C1C] px-4 py-2 text-xs font-extrabold uppercase text-[#1C1C1C] hover:bg-[#1C1C1C] hover:text-white transition"
            >
              Browse All 3,000 Dishes →
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {SIGNATURE_DISHES.map((dish) => (
              <button
                key={dish.name}
                type="button"
                onClick={() => handleDemoLaunch(`Order ${dish.name}`)}
                className="group rounded-2xl bg-white border border-[#1C1C1C]/10 overflow-hidden text-left shadow-2xs hover:shadow-md hover:-translate-y-0.5 transition"
              >
                <div className="relative h-32 w-full overflow-hidden bg-zinc-100">
                  <img
                    src={getDishImage(dish.name)}
                    alt={dish.name}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  <span className="absolute bottom-2 left-2 inline-flex items-center gap-0.5 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-extrabold text-[#1C1C1C]">
                    <Star className="h-2.5 w-2.5 fill-[#1BA672] text-[#1BA672]" /> {dish.rating}
                  </span>
                </div>
                <div className="p-3 space-y-1">
                  <div className="text-xs font-bold text-[#1C1C1C] truncate">{dish.name}</div>
                  <div className="text-[10px] font-medium text-zinc-500">{dish.tag}</div>
                  <div className="text-xs font-extrabold text-[#FF5200] tabular-nums">₹{dish.price}</div>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Bento Showcase (Dribbble 27854465 Asymmetric Grid in Swiggy Palette) */}
        <section className="mx-auto max-w-7xl px-6 sm:px-10 pb-16 space-y-8">
          <div className="text-center space-y-1">
            <span className="inline-block rounded-[20px] bg-[#FF5200] px-5 py-1 font-display text-2xl sm:text-4xl font-black text-white">
              Built For Safe
            </span>
            <h2 className="font-display text-3xl sm:text-5xl font-black uppercase text-[#1C1C1C]">
              AI Ordering
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            {/* Left Tall Card (#1C1C1C Charcoal) */}
            <div className="md:col-span-6 rounded-[24px] bg-[#1C1C1C] p-8 text-white flex flex-col justify-between min-h-[320px] relative overflow-hidden">
              <div className="space-y-2 relative z-10 text-center">
                <h3 className="font-display text-2xl font-black uppercase text-[#FC8019]">
                  STREAMABLE MCP
                </h3>
                <p className="text-sm font-medium text-white/85 max-w-md mx-auto">
                  8 typed MCP tools over <code className="font-mono text-[#FC8019]">/mcp</code>—works seamlessly with Claude Desktop, Claude Code, Cursor, MCP Inspector, and Genie AI.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 relative z-10 my-4">
                {['search_restaurants', 'get_menu', 'add_to_cart', 'preview_order', 'place_order', 'track_order'].map((t) => (
                  <code key={t} className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-mono text-white/90">
                    {t}
                  </code>
                ))}
              </div>
              <div className="text-center relative z-10">
                <button
                  type="button"
                  onClick={() => handleDemoLaunch()}
                  className="rounded-full bg-[#FF5200] px-6 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04800] transition"
                >
                  TRY MCP NOW
                </button>
              </div>
            </div>

            {/* Right Stacked Cards with Food Photo */}
            <div className="md:col-span-6 grid grid-rows-2 gap-6">
              <div className="rounded-[24px] bg-white border border-[#1C1C1C]/10 p-5 flex items-center gap-5">
                <img
                  src={getDishImage('Veg Thali (Coastal)')}
                  alt="Safe Curated Thali"
                  className="h-28 w-28 rounded-2xl object-cover shrink-0 hidden sm:block"
                />
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-xl font-black uppercase text-[#1C1C1C]">
                      ZERO ALLERGEN SLIPS
                    </h3>
                    <span className="rounded-full bg-[#1BA672]/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-[#1BA672]">
                      IN CODE
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm font-medium text-[#1C1C1C]/75">
                    Server-side guardrails block peanut, dairy, shellfish, soy, egg, gluten, tree nut, and non-Jain items before anything enters your cart.
                  </p>
                </div>
              </div>

              <div className="rounded-[24px] bg-[#FC8019] p-5 text-white flex items-center gap-5">
                <img
                  src={getDishImage('Paneer Biryani')}
                  alt="Paneer Biryani"
                  className="h-28 w-28 rounded-2xl object-cover shrink-0 border-2 border-white/40 hidden sm:block"
                />
                <div className="space-y-2">
                  <h3 className="font-display text-xl font-black uppercase">
                    PREVIEW &amp; ₹2K GUARD
                  </h3>
                  <p className="text-xs sm:text-sm font-medium text-white/95">
                    Every order requires a single-use <code className="font-mono bg-black/15 px-1.5 py-0.5 rounded">confirmation_id</code> from <code className="font-mono bg-black/15 px-1.5 py-0.5 rounded">preview_order</code>, plus double confirmation above ₹2,000.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Full-Bleed Swiggy Orange Band + Dark Charcoal Footer */}
      <section className="bg-[#FF5200] text-white">
        <svg viewBox="0 0 1440 50" className="w-full h-8 sm:h-12 fill-[#FFF2EB]" preserveAspectRatio="none">
          <path d="M0,0 L1440,0 L1440,22 C1220,50 1000,4 740,32 C480,58 240,8 0,34 Z" />
        </svg>
        <div className="mx-auto max-w-4xl px-6 py-12 text-center space-y-5">
          <h2 className="font-display text-4xl sm:text-5xl font-black uppercase tracking-tight">
            DELIVERING FREEDOM
          </h2>
          <p className="text-base sm:text-lg font-medium text-white/95 max-w-2xl mx-auto">
            From Bengaluru dosas to Hyderabad biryani—chat naturally in English or Hinglish and let Twiggy Genie handle the rest.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => handleDemoLaunch()}
              className="rounded-full bg-white px-7 py-3 text-xs font-extrabold uppercase tracking-wider text-[#1C1C1C] hover:bg-[#FFF2EB] transition"
            >
              LAUNCH LIVE DEMO
            </button>
            <button
              type="button"
              onClick={() => openAuth('signup')}
              className="rounded-full border-2 border-white px-7 py-3 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-white/10 transition"
            >
              SIGN UP
            </button>
          </div>
        </div>

        <footer className="bg-gradient-to-b from-[#231F20] to-[#111113] px-6 sm:px-10 pt-10 pb-8">
          <div className="mx-auto max-w-7xl space-y-8">
            <div className="font-display text-4xl sm:text-7xl lg:text-8xl font-black uppercase tracking-tight text-white text-center leading-none">
              TWIGGY <span className="text-[#FF5200]">GENIE</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/15 pt-5 text-xs text-white/75">
              <span>Copyright © 2026 Twiggy Genie · India AI Open Round 2</span>
              <span>Bengaluru · Mumbai · Delhi · Hyderabad · Chennai · Pune</span>
            </div>
          </div>
        </footer>
      </section>

      {/* Clean Light Minimalistic Auth Modal */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-xs p-4">
          <SpotlightCard
            theme="light"
            spotlightColor="rgba(255, 82, 0, 0.08)"
            className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl relative"
          >
            <button
              type="button"
              onClick={() => setAuthModalOpen(false)}
              aria-label="Close"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="mb-4">
              <h2 className="text-base font-semibold text-zinc-950">
                {mode === 'login' ? 'Sign in to Twiggy Genie' : 'Create your safety profile'}
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Every cart, order, and MCP token is scoped to your account.
              </p>
            </div>

            <div className="flex rounded-lg bg-zinc-100 p-1 mb-5">
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); }}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition ${
                  mode === 'login' ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => { setMode('signup'); setError(''); }}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition ${
                  mode === 'signup' ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                Create account
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    name="name"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Riya Verma"
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-orange-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Email</label>
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Password</label>
                <input
                  type="password"
                  name="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-orange-500"
                />
              </div>

              {mode === 'signup' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 mb-1">City</label>
                      <select
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-orange-500"
                      >
                        {CITIES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 mb-1">Diet</label>
                      <select
                        value={diet}
                        onChange={(e) => setDiet(e.target.value as DietType)}
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-orange-500"
                      >
                        <option value="veg">Veg</option>
                        <option value="jain">Jain</option>
                        <option value="eggetarian">Eggetarian</option>
                        <option value="nonveg">Non-Veg</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label className="block text-xs font-medium text-zinc-700 mb-1">Delivery Address</label>
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Optional street address"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 mb-1">Budget (₹)</label>
                      <input
                        type="number"
                        min={100}
                        value={budget}
                        onChange={(e) => setBudget(Number(e.target.value))}
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1.5">Allergens to Block</label>
                    <div className="flex flex-wrap gap-1.5">
                      {ALLERGEN_OPTIONS.map((a) => {
                        const active = allergens.includes(a);
                        return (
                          <button
                            key={a}
                            type="button"
                            onClick={() => toggleAllergen(a)}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium border transition ${
                              active
                                ? 'border-[#FF5200] bg-[#FFF2EB] text-[#FF5200]'
                                : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300'
                            }`}
                          >
                            {active && <Check className="h-3 w-3" />}
                            {a.replace('_', ' ')}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#FF5200] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#E04800] disabled:opacity-50"
              >
                {loading ? 'Please wait...' : mode === 'login' ? 'Sign in to Genie' : 'Create profile'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {mode === 'login' && (
              <div className="mt-4 pt-4 border-t border-zinc-100 space-y-2">
                <button
                  type="button"
                  onClick={() => handleDemoLaunch()}
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 transition"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#FF5200] shrink-0" />
                  Demo Login · Aarav (Bengaluru · Veg · No Peanut)
                </button>
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#1BA672]" />
                  <span>Code-enforced diet &amp; allergen guardrails</span>
                </div>
              </div>
            )}
          </SpotlightCard>
        </div>
      )}
    </div>
  );
}
