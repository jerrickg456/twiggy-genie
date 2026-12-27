const BASE_SLUGS: Record<string, string> = {
  'Aloo Paratha': 'aloo-paratha',
  'Bhel Puri': 'bhel-puri',
  'Butter Chicken': 'butter-chicken',
  'Chettinad Chicken': 'chettinad-chicken',
  'Chicken Kathi Roll': 'chicken-kathi-roll',
  'Chilli Paneer': 'chilli-paneer',
  'Chocolate Brownie': 'chocolate-brownie',
  'Chole Bhature': 'chole-bhature',
  'Crab Masala': 'crab-masala',
  Dabeli: 'dabeli',
  'Dal Makhani': 'dal-makhani',
  'Egg Biryani': 'egg-biryani',
  'Egg Fried Rice': 'egg-fried-rice',
  'Fish Fry': 'fish-fry',
  'Fruit Custard': 'fruit-custard',
  'Grilled Chicken Bowl': 'grilled-chicken-bowl',
  'Gulab Jamun': 'gulab-jamun',
  'Hyderabadi Chicken Biryani': 'hyderabadi-chicken-biryani',
  'Idli Sambar': 'idli-sambar',
  'Jeera Rice': 'jeera-rice',
  'Kadai Paneer': 'kadai-paneer',
  'Kung Pao Chicken': 'kung-pao-chicken',
  'Lemon Rice': 'lemon-rice',
  'Masala Dosa': 'masala-dosa',
  'Medu Vada': 'medu-vada',
  'Millet Khichdi': 'millet-khichdi',
  'Mutton Biryani': 'mutton-biryani',
  'Mysore Masala Dosa': 'mysore-masala-dosa',
  'Paneer Biryani': 'paneer-biryani',
  'Paneer Butter Masala': 'paneer-butter-masala',
  'Paneer Tikka Salad': 'paneer-tikka-salad',
  'Pani Puri': 'pani-puri',
  'Pav Bhaji': 'pav-bhaji',
  'Peanut Chikki': 'peanut-chikki',
  'Prawn Curry': 'prawn-curry',
  'Quinoa Salad': 'quinoa-salad',
  Rasmalai: 'rasmalai',
  'Rava Upma': 'rava-upma',
  'Rogan Josh': 'rogan-josh',
  'Schezwan Fried Rice': 'schezwan-fried-rice',
  'Sprouts Chaat': 'sprouts-chaat',
  'Vada Pav': 'vada-pav',
  'Veg Dum Biryani': 'veg-dum-biryani',
  'Veg Hakka Noodles': 'veg-hakka-noodles',
  'Veg Manchurian': 'veg-manchurian',
  'Veg Thali (Coastal)': 'veg-thali-coastal',
};

const CUISINE_DEFAULT: Record<string, string> = {
  'South Indian': 'masala-dosa',
  'North Indian': 'paneer-butter-masala',
  Biryani: 'hyderabadi-chicken-biryani',
  Chinese: 'veg-hakka-noodles',
  'Street Food': 'pav-bhaji',
  Healthy: 'quinoa-salad',
  Desserts: 'gulab-jamun',
  Seafood: 'prawn-curry',
};

export function getDishImage(dishName: string): string {
  const clean = dishName.replace(/\s+\((Combo|Large|Regular|Special)\)$/i, '').trim();
  const slug = BASE_SLUGS[clean];
  if (slug) return `/dishes/${slug}.jpg`;

  const lower = clean.toLowerCase();
  for (const [key, val] of Object.entries(BASE_SLUGS)) {
    if (lower.includes(key.toLowerCase())) return `/dishes/${val}.jpg`;
  }
  return '/dishes/paneer-butter-masala.jpg';
}

export function getRestaurantImage(cuisine: string): string {
  const slug = CUISINE_DEFAULT[cuisine] || 'veg-thali-coastal';
  return `/dishes/${slug}.jpg`;
}
