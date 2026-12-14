import type { IngredientTag } from "@hara/core";

/**
 * Ingredient values per 100 g, keyed to a USDA FoodData Central SR Legacy food by its
 * exact description (public domain, CC0). Values were entered by AI, then checked with
 * scripts/import-usda.ts against the official SR Legacy CSV (2018-04) on 2026-12-13:
 * rows within 2% were kept, rows outside were replaced by the official values.
 * Ingredients in UNVERIFIED have no confirmed SR Legacy entry yet.
 */
export interface Ingredient {
  id: string;
  name_vi: string;
  name_en: string;
  usda: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sodium_mg: number;
  tags: IngredientTag[];
  verified: boolean;
}

type Row = [id: string, vi: string, en: string, usda: string, kcal: number, p: number, c: number, f: number, fiber: number, sodiumMg: number, tags?: IngredientTag[]];

// Rows not yet checked against the SR Legacy CSV with scripts/import-usda.ts.
const UNVERIFIED = new Set<string>([
  "wheat_flour", "butter", "pate", "mayonnaise", "instant_noodle", "coffee", "tea", "cola", "ice_cream", "cassava", "avocado", "watermelon", "orange", "guava", "jackfruit", "longan", "lychee", "apple", "durian", "coconut_meat", "sesame", "cauliflower", "loofah", "bottle_gourd", "jicama", "seaweed", "chicken_wing", "snail", "frog", "goat", "eel",
]);

const rows: Row[] = [
  ["pork_lean", "Thịt nạc heo", "Pork, lean", "Pork, fresh, loin, whole, separable lean only, raw", 143, 21.4, 0, 5.7, 0, 52],
  ["pork_belly", "Thịt ba chỉ", "Pork belly", "Pork, fresh, belly, raw", 518, 9.3, 0, 53, 0, 32],
  ["pork_ground", "Thịt heo xay", "Ground pork", "Pork, ground, 84% lean / 16% fat, raw", 218, 18, 0.44, 16, 0, 68],
  ["pork_ribs", "Sườn heo", "Pork spareribs", "Pork, fresh, spareribs, separable lean and fat, raw", 277, 15.5, 0, 23.4, 0, 81],
  ["pork_trotter", "Giò heo", "Pork feet", "Pork, fresh, variety meats and by-products, feet, raw", 212, 23.2, 0, 12.6, 0, 132],
  ["pork_liver", "Gan heo", "Pork liver", "Pork, fresh, variety meats and by-products, liver, raw", 134, 21.4, 2.5, 3.7, 0, 87, ["purine_avoid"]],
  ["beef_lean", "Thịt bò nạc", "Beef, lean", "Beef, round, top round steak, boneless, separable lean only, trimmed to 0\" fat, all grades, raw", 121, 23.59, 0, 2.94, 0, 54],
  ["beef_brisket", "Nạm bò", "Beef brisket", "Beef, brisket, flat half, boneless separable lean only, trimmed to 0\" fat, all grades, raw", 132, 21.47, 0, 5.11, 0, 83],
  ["beef_ground", "Bò xay", "Ground beef", "Beef, ground, 85% lean meat / 15% fat, raw", 215, 18.6, 0, 15, 0, 66],
  ["chicken_breast", "Ức gà", "Chicken breast", "Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw", 120, 22.5, 0, 2.62, 0, 45],
  ["chicken_thigh", "Đùi gà", "Chicken thigh", "Chicken, broilers or fryers, thigh, meat and skin, raw", 221, 16.52, 0.25, 16.61, 0, 81],
  ["chicken_whole", "Thịt gà (cả da)", "Chicken, meat and skin", "Chicken, broilers or fryers, meat and skin, raw", 215, 18.6, 0, 15.1, 0, 70],
  ["duck", "Thịt vịt", "Duck", "Duck, domesticated, meat and skin, raw", 404, 11.5, 0, 39.3, 0, 63],
  ["egg", "Trứng gà", "Egg", "Egg, whole, raw, fresh", 143, 12.6, 0.7, 9.5, 0, 142],
  ["quail_egg", "Trứng cút", "Quail egg", "Egg, quail, whole, fresh, raw", 158, 13.1, 0.4, 11.1, 0, 141],
  ["shrimp", "Tôm", "Shrimp", "Crustaceans, shrimp, raw", 85, 20.1, 0, 0.5, 0, 119, ["purine_limit"]],
  ["crab", "Cua", "Crab", "Crustaceans, crab, blue, raw", 87, 18.1, 0, 1.1, 0, 293, ["purine_limit"]],
  ["clam", "Nghêu", "Clam", "Mollusks, clam, mixed species, raw", 86, 14.7, 3.6, 1, 0, 601, ["purine_limit"]],
  ["squid", "Mực", "Squid", "Mollusks, squid, mixed species, raw", 92, 15.6, 3.1, 1.4, 0, 44, ["purine_limit"]],
  ["catfish", "Cá basa, cá tra", "Catfish", "Fish, catfish, channel, farmed, raw", 119, 15.2, 0, 5.9, 0, 98],
  ["tilapia", "Cá rô phi", "Tilapia", "Fish, tilapia, raw", 96, 20.1, 0, 1.7, 0, 52],
  ["mackerel", "Cá thu", "Mackerel", "Fish, mackerel, spanish, raw", 139, 19.3, 0, 6.3, 0, 59],
  ["salmon", "Cá hồi", "Salmon", "Fish, salmon, Atlantic, farmed, raw", 208, 20.4, 0, 13.4, 0, 59],
  ["sardine", "Cá mòi hộp", "Canned sardines", "Fish, sardine, Atlantic, canned in oil, drained solids with bone", 208, 24.6, 0, 11.5, 0, 307, ["purine_limit"]],
  ["tofu", "Đậu phụ", "Tofu", "Tofu, raw, firm, prepared with calcium sulfate", 144, 17.27, 2.78, 8.72, 2.3, 14],
  ["tofu_fried", "Đậu phụ chiên", "Fried tofu", "Tofu, fried", 270, 18.82, 8.86, 20.18, 3.9, 16],
  ["soy_milk", "Sữa đậu nành", "Soy milk", "Soymilk, original and vanilla, unfortified", 54, 3.3, 6.3, 1.8, 0.6, 51],
  ["milk", "Sữa tươi không đường", "Whole milk", "Milk, whole, 3.25% milkfat, with added vitamin D", 61, 3.2, 4.8, 3.3, 0, 43],
  ["yogurt", "Sữa chua không đường", "Plain yogurt", "Yogurt, plain, whole milk", 61, 3.5, 4.7, 3.3, 0, 46],
  ["condensed_milk", "Sữa đặc có đường", "Sweetened condensed milk", "Milk, canned, condensed, sweetened", 321, 7.9, 54.4, 8.7, 0, 127, ["free_sugar"]],
  ["sugar", "Đường", "Sugar", "Sugars, granulated", 387, 0, 100, 0, 0, 1, ["free_sugar"]],
  ["honey", "Mật ong", "Honey", "Honey", 304, 0.3, 82.4, 0, 0.2, 4, ["free_sugar"]],
  ["rice_cooked", "Cơm trắng", "Cooked white rice", "Rice, white, long-grain, regular, enriched, cooked", 130, 2.7, 28.2, 0.3, 0.4, 1],
  ["rice_brown_cooked", "Cơm gạo lứt", "Cooked brown rice", "Rice, brown, long-grain, cooked", 123, 2.7, 25.6, 1, 1.6, 4],
  ["sticky_rice_cooked", "Xôi nếp (chín)", "Cooked glutinous rice", "Rice, white, glutinous, unenriched, cooked", 97, 2.02, 21.09, 0.19, 1, 5],
  ["rice_noodle", "Bún, bánh phở (chín)", "Cooked rice noodles", "Rice noodles, cooked", 108, 1.79, 24.01, 0.2, 1, 19],
  ["egg_noodle", "Mì trứng (chín)", "Cooked egg noodles", "Noodles, egg, cooked, enriched, with added salt", 138, 4.54, 25.16, 2.07, 1.2, 165],
  ["glass_noodle", "Miến (khô)", "Dry glass noodles", "Noodles, chinese, cellophane or long rice (mung beans), dehydrated", 351, 0.2, 86.1, 0.1, 0.5, 10],
  ["bread", "Bánh mì", "Baguette", "Bread, french or vienna (includes sourdough)", 272, 10.8, 51.9, 2.4, 2.2, 602],
  ["rice_flour", "Bột gạo, bánh tráng", "Rice flour (also for rice paper)", "Rice flour, white, unenriched", 366, 6, 80.1, 1.4, 2.4, 0],
  ["tapioca", "Bột năng, bột báng", "Tapioca", "Tapioca, pearl, dry", 358, 0.2, 88.7, 0, 0.9, 1],
  ["oats", "Yến mạch", "Oats", "Cereals, oats, regular and quick, not fortified, dry", 379, 13.2, 67.7, 6.5, 10.1, 6],
  ["sweet_potato", "Khoai lang", "Sweet potato", "Sweet potato, raw, unprepared", 86, 1.6, 20.1, 0.1, 3, 55],
  ["potato", "Khoai tây", "Potato", "Potatoes, flesh and skin, raw", 77, 2, 17.5, 0.1, 2.1, 6],
  ["taro", "Khoai môn", "Taro", "Taro, raw", 112, 1.5, 26.5, 0.2, 4.1, 11],
  ["corn", "Bắp", "Sweet corn", "Corn, sweet, yellow, raw", 86, 3.3, 18.7, 1.4, 2, 15],
  ["mung_bean", "Đậu xanh (hạt khô)", "Mung beans, dry", "Mung beans, mature seeds, raw", 347, 23.9, 62.6, 1.2, 16.3, 15],
  ["black_bean", "Đậu đen (hạt khô)", "Black beans, dry", "Beans, black, mature seeds, raw", 341, 21.6, 62.4, 1.4, 15.5, 5],
  ["peanut", "Đậu phộng", "Peanuts", "Peanuts, all types, raw", 567, 25.8, 16.1, 49.2, 8.5, 18],
  ["water_spinach", "Rau muống", "Water spinach", "Water convolvulus,raw", 19, 2.6, 3.13, 0.2, 2.1, 113],
  ["bok_choy", "Cải thìa", "Bok choy", "Cabbage, chinese (pak-choi), raw", 13, 1.5, 2.2, 0.2, 1, 65],
  ["mustard_greens", "Cải bẹ xanh", "Mustard greens", "Mustard greens, raw", 27, 2.9, 4.7, 0.4, 3.2, 20],
  ["cabbage", "Bắp cải", "Cabbage", "Cabbage, raw", 25, 1.3, 5.8, 0.1, 2.5, 18],
  ["vine_spinach", "Mồng tơi", "Malabar spinach", "Vinespinach, (basella), raw", 19, 1.8, 3.4, 0.3, 0, 24],
  ["amaranth", "Rau dền", "Amaranth leaves", "Amaranth leaves, raw", 23, 2.5, 4, 0.3, 0, 20],
  ["sweet_potato_leaves", "Rau lang", "Sweet potato leaves", "Sweet potato leaves, raw", 42, 2.5, 8.8, 0.5, 5.3, 6],
  ["tomato", "Cà chua", "Tomato", "Tomatoes, red, ripe, raw, year round average", 18, 0.9, 3.9, 0.2, 1.2, 5],
  ["cucumber", "Dưa leo", "Cucumber", "Cucumber, with peel, raw", 15, 0.7, 3.6, 0.1, 0.5, 2],
  ["carrot", "Cà rốt", "Carrot", "Carrots, raw", 41, 0.9, 9.6, 0.2, 2.8, 69],
  ["onion", "Hành tây", "Onion", "Onions, raw", 40, 1.1, 9.3, 0.1, 1.7, 4],
  ["scallion", "Hành lá", "Scallion", "Onions, spring or scallions (includes tops and bulb), raw", 32, 1.8, 7.3, 0.2, 2.6, 16],
  ["shallot", "Hành tím", "Shallot", "Shallots, raw", 72, 2.5, 16.8, 0.1, 3.2, 12],
  ["garlic", "Tỏi", "Garlic", "Garlic, raw", 149, 6.4, 33.1, 0.5, 2.1, 17],
  ["ginger", "Gừng", "Ginger", "Ginger root, raw", 80, 1.8, 17.8, 0.8, 2, 13],
  ["lemongrass", "Sả", "Lemongrass", "Lemon grass (citronella), raw", 99, 1.8, 25.3, 0.5, 0, 6],
  ["chili", "Ớt", "Chili", "Peppers, hot chili, red, raw", 40, 1.9, 8.8, 0.4, 1.5, 9],
  ["bean_sprouts", "Giá đỗ", "Bean sprouts", "Mung beans, mature seeds, sprouted, raw", 30, 3, 5.9, 0.2, 1.8, 6],
  ["basil", "Húng quế, rau thơm", "Basil and herbs", "Basil, fresh", 23, 3.2, 2.7, 0.6, 1.6, 4],
  ["coriander", "Ngò", "Coriander", "Coriander (cilantro) leaves, raw", 23, 2.1, 3.7, 0.5, 2.8, 46],
  ["lettuce", "Xà lách", "Lettuce", "Lettuce, green leaf, raw", 15, 1.4, 2.9, 0.2, 1.3, 28],
  ["celery", "Cần tây", "Celery", "Celery, raw", 14, 0.7, 3, 0.2, 1.6, 80],
  ["eggplant", "Cà tím", "Eggplant", "Eggplant, raw", 25, 1, 5.9, 0.2, 3, 2],
  ["bitter_melon", "Khổ qua", "Bitter melon", "Balsam-pear (bitter gourd), pods, raw", 17, 1, 3.7, 0.2, 2.8, 5],
  ["pumpkin", "Bí đỏ", "Pumpkin", "Pumpkin, raw", 26, 1, 6.5, 0.1, 0.5, 1],
  ["winter_melon", "Bí đao", "Winter melon", "Waxgourd, (chinese preserving melon), raw", 13, 0.4, 3, 0.2, 2.9, 111],
  ["green_beans", "Đậu que", "Green beans", "Beans, snap, green, raw", 31, 1.8, 7, 0.2, 2.7, 6],
  ["broccoli", "Bông cải xanh", "Broccoli", "Broccoli, raw", 34, 2.8, 6.6, 0.4, 2.6, 33],
  ["okra", "Đậu bắp", "Okra", "Okra, raw", 33, 1.9, 7.5, 0.2, 3.2, 7],
  ["kohlrabi", "Su hào", "Kohlrabi", "Kohlrabi, raw", 27, 1.7, 6.2, 0.1, 3.6, 20],
  ["chayote", "Su su", "Chayote", "Chayote, fruit, raw", 19, 0.8, 4.5, 0.1, 1.7, 2],
  ["daikon", "Củ cải trắng", "Daikon", "Radishes, oriental, raw", 18, 0.6, 4.1, 0.1, 1.6, 21],
  ["mushroom", "Nấm", "Mushrooms", "Mushrooms, white, raw", 22, 3.1, 3.3, 0.3, 1, 5],
  ["shiitake", "Nấm đông cô (tươi)", "Shiitake", "Mushrooms, shiitake, raw", 34, 2.2, 6.8, 0.5, 2.5, 9],
  ["wood_ear", "Mộc nhĩ (khô)", "Dried wood ear", "Fungi, Cloud ears, dried", 284, 9.3, 73, 0.7, 70.1, 35],
  ["bamboo_shoot", "Măng", "Bamboo shoots", "Bamboo shoots, raw", 27, 2.6, 5.2, 0.3, 2.2, 4],
  ["pineapple", "Thơm", "Pineapple", "Pineapple, raw, all varieties", 50, 0.5, 13.1, 0.1, 1.4, 1],
  ["banana", "Chuối", "Banana", "Bananas, raw", 89, 1.1, 22.8, 0.3, 2.6, 1],
  ["papaya", "Đu đủ", "Papaya", "Papayas, raw", 43, 0.5, 10.8, 0.3, 1.7, 8],
  ["mango", "Xoài", "Mango", "Mangos, raw", 60, 0.8, 15, 0.4, 1.6, 1],
  ["lime", "Chanh (nước cốt)", "Lime juice", "Lime juice, raw", 25, 0.4, 8.4, 0.1, 0.4, 2],
  ["tamarind", "Me", "Tamarind", "Tamarinds, raw", 239, 2.8, 62.5, 0.6, 5.1, 28],
  ["coconut_milk", "Nước cốt dừa", "Coconut milk", "Nuts, coconut milk, raw (liquid expressed from grated meat and water)", 230, 2.3, 5.5, 23.8, 2.2, 15],
  ["coconut_water", "Nước dừa", "Coconut water", "Nuts, coconut water (liquid from coconuts)", 19, 0.7, 3.7, 0.2, 1.1, 105],
  ["fish_sauce", "Nước mắm", "Fish sauce", "Sauce, fish, ready-to-serve", 35, 5.1, 3.6, 0, 0, 7851],
  ["soy_sauce", "Nước tương", "Soy sauce", "Soy sauce made from soy and wheat (shoyu)", 53, 8.1, 4.9, 0.6, 0.8, 5493],
  ["oyster_sauce", "Dầu hào", "Oyster sauce", "Sauce, oyster, ready-to-serve", 51, 1.4, 10.9, 0.3, 0.3, 2733],
  ["hoisin", "Tương đen", "Hoisin sauce", "Sauce, hoisin, ready-to-serve", 220, 3.3, 44.1, 3.4, 2.8, 1615],
  ["salt", "Muối", "Salt", "Salt, table", 0, 0, 0, 0, 0, 38758],
  ["vinegar", "Giấm", "Vinegar", "Vinegar, distilled", 18, 0, 0, 0, 0, 2],
  ["pepper", "Tiêu", "Black pepper", "Spices, pepper, black", 251, 10.4, 64, 3.3, 25.3, 20],
  ["oil", "Dầu ăn", "Cooking oil", "Oil, soybean, salad or cooking", 884, 0, 0, 100, 0, 0],
  // Added 2026-12-14 (work/0036): AI-entered, verified only after the owner runs the check script.
  ["wheat_flour", "Bột mì", "Wheat flour", "Wheat flour, white, all-purpose, enriched, bleached", 364, 10.33, 76.31, 0.98, 2.7, 2],
  ["butter", "Bơ (lạt có muối)", "Butter", "Butter, salted", 717, 0.85, 0.06, 81.11, 0, 643],
  ["pate", "Pa tê gan", "Liver pâté", "Pate, liver, not specified, canned", 319, 14.2, 1.5, 28, 0, 697, ["purine_avoid"]],
  ["mayonnaise", "Sốt mayonnaise", "Mayonnaise", "Salad dressing, mayonnaise, regular", 680, 0.96, 0.57, 74.85, 0, 635],
  ["instant_noodle", "Mì gói (vắt khô kèm gói gia vị)", "Instant noodles", "Soup, ramen noodle, any flavor, dry", 440, 10.2, 60.3, 17.6, 2.3, 1855],
  ["coffee", "Cà phê pha", "Brewed coffee", "Beverages, coffee, brewed, prepared with tap water", 1, 0.12, 0, 0.02, 0, 2],
  ["tea", "Trà pha", "Brewed black tea", "Beverages, tea, black, brewed, prepared with tap water", 1, 0, 0.3, 0, 0, 3],
  ["cola", "Nước ngọt có ga", "Cola", "Beverages, carbonated, cola, regular", 37, 0.07, 9.56, 0.02, 0, 4, ["free_sugar"]],
  ["ice_cream", "Kem vani", "Vanilla ice cream", "Ice creams, vanilla", 207, 3.5, 23.6, 11, 0.7, 80, ["free_sugar"]],
  ["cassava", "Khoai mì", "Cassava", "Cassava, raw", 160, 1.36, 38.06, 0.28, 1.8, 14],
  ["avocado", "Bơ (trái)", "Avocado", "Avocados, raw, all commercial varieties", 160, 2, 8.53, 14.66, 6.7, 7],
  ["watermelon", "Dưa hấu", "Watermelon", "Watermelon, raw", 30, 0.61, 7.55, 0.15, 0.4, 1],
  ["orange", "Cam", "Orange", "Oranges, raw, all commercial varieties", 47, 0.94, 11.75, 0.12, 2.4, 0],
  ["guava", "Ổi", "Guava", "Guavas, common, raw", 68, 2.55, 14.32, 0.95, 5.4, 2],
  ["jackfruit", "Mít", "Jackfruit", "Jackfruit, raw", 95, 1.72, 23.25, 0.64, 1.5, 2],
  ["longan", "Nhãn", "Longan", "Longans, raw", 60, 1.31, 15.14, 0.1, 1.1, 0],
  ["lychee", "Vải", "Lychee", "Litchis, raw", 66, 0.83, 16.53, 0.44, 1.3, 1],
  ["apple", "Táo", "Apple", "Apples, raw, with skin", 52, 0.26, 13.81, 0.17, 2.4, 1],
  ["durian", "Sầu riêng", "Durian", "Durian, raw or frozen", 147, 1.47, 27.09, 5.33, 3.8, 2],
  ["coconut_meat", "Cơm dừa", "Coconut meat", "Nuts, coconut meat, raw", 354, 3.33, 15.23, 33.49, 9, 20],
  ["sesame", "Mè", "Sesame seeds", "Seeds, sesame seeds, whole, dried", 573, 17.73, 23.45, 49.67, 11.8, 11],
  ["cauliflower", "Súp lơ trắng", "Cauliflower", "Cauliflower, raw", 25, 1.92, 4.97, 0.28, 2, 30],
  ["loofah", "Mướp", "Loofah", "Gourd, dishcloth (towelgourd), raw", 20, 1.2, 4.36, 0.2, 1.1, 3],
  ["bottle_gourd", "Bầu", "Bottle gourd", "Gourd, white-flowered (calabash), raw", 14, 0.62, 3.39, 0.02, 0.5, 2],
  ["jicama", "Củ sắn", "Jicama", "Yambean (jicama), raw", 38, 0.72, 8.82, 0.09, 4.9, 4],
  ["seaweed", "Rong biển", "Seaweed", "Seaweed, wakame, raw", 45, 3.03, 9.14, 0.64, 0.5, 872],
  ["chicken_wing", "Cánh gà", "Chicken wing", "Chicken, broilers or fryers, wing, meat and skin, raw", 191, 17.52, 0, 12.85, 0, 73],
  ["snail", "Ốc", "Snails", "Mollusks, snail, raw", 90, 16.1, 2, 1.4, 0, 70, ["purine_limit"]],
  ["frog", "Ếch", "Frog legs", "Frog legs, raw", 73, 16.4, 0, 0.3, 0, 58],
  ["goat", "Thịt dê", "Goat", "Game meat, goat, raw", 109, 20.6, 0, 2.31, 0, 82],
  ["eel", "Lươn", "Eel", "Fish, eel, mixed species, raw", 184, 18.44, 0, 11.66, 0, 51, ["purine_limit"]],
];

export const ingredients: Ingredient[] = rows.map(([id, name_vi, name_en, usda, kcal, protein_g, carbs_g, fat_g, fiber_g, sodium_mg, tags = []]) => ({
  id, name_vi, name_en, usda, kcal, protein_g, carbs_g, fat_g, fiber_g, sodium_mg, tags, verified: !UNVERIFIED.has(id),
}));
