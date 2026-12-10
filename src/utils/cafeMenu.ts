export interface DefaultCafeCategorySeed {
  name: string;
  items: readonly string[];
}

export const DEFAULT_CAFE_MENU: readonly DefaultCafeCategorySeed[] = [
  {
    name: 'Hot Beverages',
    items: [
      'Normal Tea',
      'Adrak Tea',
      'Elaichi Tea',
      'Lemon Tea',
      'Masala Tea',
      'Tulsi Tea',
      'Green Tea',
      'Hot Coffee'
    ]
  },
  {
    name: 'Coffee (Hot)',
    items: [
      'Classic Hot Coffee',
      'Cappuccino',
      'Caramel Coffee',
      'Hazelnut Coffee',
      'Vanilla Latte'
    ]
  },
  {
    name: 'Cold Coffee',
    items: [
      'Classic Cold Coffee',
      'Hazelnut Cold Coffee',
      'Caramel Cold Coffee'
    ]
  },
  {
    name: 'Mojitos',
    items: [
      'Classic Virgin Mojito',
      'Blue Lagoon Mojito',
      'Blueberry Mojito'
    ]
  },
  {
    name: 'Dessert Shake',
    items: [
      'Oreo Shake',
      'Nutella Shake',
      'Kit Kat Shake'
    ]
  },
  {
    name: 'X Factor Specials',
    items: [
      'Michelada Soda',
      'Mexican Nachos'
    ]
  },
  {
    name: 'Burgers',
    items: [
      'Veg Burger',
      'Tandoori Burger',
      'Peri Peri Burger'
    ]
  },
  {
    name: 'Sandwiches',
    items: [
      'Veg Cheese Grilled Sandwich',
      'Masala Sandwich',
      'Peri Peri Sandwich',
      'Peri Peri Paneer Sandwich',
      'Mexican Cheese Grilled Sandwich'
    ]
  },
  {
    name: 'Maggi',
    items: [
      'Maggi',
      'Cheese Maggi'
    ]
  },
  {
    name: 'French Fries',
    items: [
      'Salted Fries (Large)',
      'Peri Peri Fries (Large)',
      'Cheesy Fries (Large)',
      'Chilli Cheese Fries'
    ]
  },
  {
    name: 'Pizza',
    items: [
      'Paneer Tandoori Pizza',
      'Onion Capsicum Corn Pizza'
    ]
  }
];
