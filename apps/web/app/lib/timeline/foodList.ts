import type { FoodName } from "@caretook/data/domain";

// Plain names of everyday foods and drinks, ours, with no numbers: what the food and drink form suggests and a scanned
// front is matched to. Loaded only there (`useFoodList`), never with the app's first screen.
// A line each: English | Spanish. "=": other words for it, matched and never offered. "~": as often a flavor.

const FOODS = `
Apple sauce=applesauce|Puré de manzana=compota de manzana
~Apple|Manzana
~Apricot|Chabacano=albaricoque
Avocado|Aguacate
Bacon|Tocino
Bagel|Bagel
Baked beans|Frijoles horneados
Baked potato|Papa al horno
~Banana|Plátano=banana
Banana bread|Pan de plátano
~Barbecue sauce=bbq sauce|Salsa barbacoa
Beans|Frijoles
~Beef|Carne de res
Beef jerky|Carne seca
Beef stew|Estofado de res=guiso de res
Biscuit|Bísquet
Black beans|Frijoles negros
~Blackberries|Moras=zarzamoras
~Blueberries|Arándanos=arándanos azules
Blueberry muffin|Panquecito de arándanos
Bread|Pan
Breakfast bar|Barra de desayuno
Breakfast sandwich|Sándwich de desayuno
Breakfast sausage|Salchicha de desayuno
Broccoli|Brócoli
Broth|Caldo
Brown rice|Arroz integral
Brownie|Brownie
Burrito|Burrito
~Butter|Mantequilla
Cabbage|Repollo
Cake|Pastel
Candy|Dulces
Candy bar|Barra de chocolate con relleno
Canned fruit=fruit cocktail|Fruta en lata=coctel de frutas
Cantaloupe|Melón
~Caramel|Caramelo
Carrots|Zanahorias
Casserole|Cacerola
Cauliflower|Coliflor
Celery|Apio
Cereal|Cereal
Cereal bar|Barra de cereal
~Cheddar cheese=cheddar|Queso cheddar
~Cheese|Queso
Cheese crackers|Galletas de queso
Cheese pizza|Pizza de queso
Cheese stick=string cheese|Palito de queso
Cheeseburger|Hamburguesa con queso
~Cheesecake|Pastel de queso
~Cherries|Cerezas
~Chicken|Pollo
Chicken and rice|Pollo con arroz=arroz con pollo
Chicken breast|Pechuga de pollo
Chicken broth|Caldo de pollo
Chicken noodle soup|Sopa de pollo con fideos
Chicken nuggets|Nuggets de pollo
Chicken pot pie=pot pie|Pastel de pollo
Chicken salad|Ensalada de pollo
Chicken soup|Sopa de pollo
Chicken tenders=chicken strips|Tiras de pollo
Chickpeas=garbanzo beans|Garbanzos
Chili|Chile con carne
Chips|Papitas
~Chocolate|Chocolate
Chocolate bar|Barra de chocolate
Chocolate cake|Pastel de chocolate
~Chocolate chip cookies|Galletas con chispas de chocolate
Chocolate pudding|Pudín de chocolate
~Cinnamon|Canela
Cinnamon roll|Rollo de canela
Clam chowder|Sopa de almejas
~Coconut|Coco
Coffee cake|Pastel para café
Coleslaw|Ensalada de repollo
Cookies|Galletas dulces
Corn|Elote=maíz
Corn chips|Totopos de maíz
Corn flakes|Hojuelas de maíz
Corn tortillas|Tortillas de maíz
Cornbread|Pan de maíz
Cottage cheese|Queso cottage=requesón
Crab cakes|Pastelitos de cangrejo
Crackers|Galletas saladas
~Cranberries|Arándanos rojos
Cranberry sauce|Salsa de arándanos rojos
Cream cheese|Queso crema
Cream of wheat|Crema de trigo
Croissant|Croissant
Cucumber|Pepino
Cupcake|Panquecito
Custard|Natilla
Dates|Dátiles
Deli turkey=sliced turkey|Pavo en rebanadas
Donut=doughnut|Dona
Dried fruit|Fruta seca
Dumplings|Empanaditas al vapor
Edamame|Edamame
Egg noodles|Fideos de huevo
Egg roll|Rollo primavera
Egg salad|Ensalada de huevo
~Eggs|Huevos
Enchiladas|Enchiladas
English muffin|Panecillo inglés
~Fish|Pescado
Fish sticks|Palitos de pescado
Flan|Flan
Flour tortillas|Tortillas de harina
French fries=fries|Papas fritas
French toast|Pan francés
Fried chicken|Pollo frito
Fried eggs|Huevos fritos
Fried rice|Arroz frito
Frozen dinner=tv dinner|Cena congelada
Frozen yogurt|Yogur helado
Fruit bar|Barra de fruta
Fruit cup|Vasito de fruta
Fruit salad|Ensalada de frutas
Fruit snacks|Gomitas de fruta
~Garlic|Ajo
Garlic bread|Pan de ajo
Gelatin=jello|Gelatina
~Ginger|Jengibre
Graham crackers|Galletas graham
Granola|Granola
Granola bar|Barra de granola
~Grapefruit|Toronja
~Grapes|Uvas
Gravy|Salsa de carne
Greek yogurt|Yogur griego
Green beans|Ejotes=judías verdes
Grilled cheese|Sándwich de queso a la plancha
Grits|Sémola de maíz
Guacamole|Guacamole
Gummies=gummy bears|Gomitas
~Ham|Jamón
Ham sandwich|Sándwich de jamón
Hamburger=burger|Hamburguesa
Hard-boiled egg=hard boiled eggs|Huevo duro
Hash browns|Papas hash brown
~Honey|Miel
Hot dog|Hot dog=perro caliente
Hummus|Hummus
Ice cream|Helado
Ice cream bar|Barra de helado
Ice cream sandwich|Sándwich de helado
Instant noodles=ramen|Fideos instantáneos
Jam=jelly=fruit spread|Mermelada
Ketchup|Cátsup
Kiwi|Kiwi
Lasagna|Lasaña
~Lemon|Limón amarillo
Lentil soup|Sopa de lentejas
Lentils|Lentejas
Lettuce|Lechuga
~Lime|Limón
Macaroni and cheese=mac and cheese=mac & cheese|Macarrones con queso
~Mango|Mango
~Maple syrup=maple|Miel de maple
Marshmallows|Malvaviscos
Mashed potatoes|Puré de papa
Mayonnaise=mayo|Mayonesa
Meatballs|Albóndigas
Meatloaf|Pastel de carne
Melon|Melón verde
Mixed nuts|Nueces mixtas
Mixed vegetables|Verduras mixtas
~Mozzarella cheese=mozzarella|Queso mozzarella
Muffin|Muffin=mantecada
~Mushrooms|Champiñones=hongos
~Mustard|Mostaza
Nachos|Nachos
Noodles|Fideos
Nutrition bar=meal bar|Barra nutritiva
~Oats|Avena en hojuelas
Oatmeal|Avena
Oatmeal cookies|Galletas de avena
~Olives|Aceitunas
Omelet|Omelet=tortilla de huevo
~Onion|Cebolla
Onion rings|Aros de cebolla
~Orange|Naranja
Pancakes|Panqueques=hotcakes
Papaya|Papaya
~Parmesan cheese=parmesan|Queso parmesano
Pasta|Pasta
Pasta salad|Ensalada de pasta
Pasta sauce=marinara|Salsa para pasta
Peaches and cream|Duraznos con crema
~Peach|Durazno=melocotón
~Peanut butter|Crema de cacahuate=mantequilla de maní
Peanut butter and jelly=pb&j|Sándwich de crema de cacahuate y mermelada
Peanut butter crackers|Galletas con crema de cacahuate
~Peanuts|Cacahuates=maní
~Pear|Pera
Peas|Chícharos=guisantes
~Pecans|Nueces pecanas
~Peppers|Pimientos
Pickles|Pepinillos
Pie|Pay=tarta
~Pineapple|Piña
Pinto beans|Frijoles pintos
~Pistachios|Pistaches
Pita bread=pita|Pan pita
Pizza|Pizza
Plantains|Plátano macho
Plum|Ciruela
~Popcorn|Palomitas
Popsicle=ice pop|Paleta de hielo
~Pork|Carne de cerdo
Pork chop|Chuleta de cerdo
Pot roast|Carne asada en olla
Potato|Papa
Potato chips|Papas de bolsa
Potato salad|Ensalada de papa
Potato soup|Sopa de papa
Pretzels|Pretzels
Protein bar|Barra de proteína
Protein powder|Proteína en polvo
Prunes|Ciruelas pasas
Pudding|Pudín
~Pumpkin|Calabaza
Pumpkin pie|Pay de calabaza
Quesadilla|Quesadilla
Quiche|Quiche
Quinoa|Quinoa
~Raisins|Pasas
~Ranch dressing=ranch|Aderezo ranch
~Raspberries|Frambuesas
Ravioli|Ravioles
Red beans and rice|Frijoles con arroz
Refried beans|Frijoles refritos
Rice|Arroz
Rice cakes|Tortitas de arroz inflado
Rice cereal|Cereal de arroz
Rice pudding|Arroz con leche
Roast beef|Rosbif
Roast chicken=rotisserie chicken|Pollo asado
Rolls=dinner rolls|Panecillos
Salad|Ensalada
Salad dressing|Aderezo para ensalada
~Salmon|Salmón
~Salsa|Salsa
Saltines=saltine crackers|Galletas saltinas
Sandwich|Sándwich
~Sausage|Salchicha
Scrambled eggs|Huevos revueltos
~Sesame seeds=sesame|Ajonjolí
Sherbet|Nieve
Shredded wheat|Trigo inflado en tiras
~Shrimp|Camarones
Snack mix|Mezcla de botanas
Sorbet|Sorbete
Soup|Sopa
~Sour cream|Crema agria
Spaghetti|Espagueti
Spaghetti and meatballs|Espagueti con albóndigas
~Spinach|Espinacas
Squash|Calabacita
Steak|Bistec
Stir fry|Salteado
~Strawberries|Fresas
Stuffing|Relleno de pan
Sunflower seeds|Semillas de girasol
Sushi|Sushi
~Sweet potato|Camote
Sweet potato fries|Papas fritas de camote
Swiss cheese|Queso suizo
Tacos|Tacos
Tamales|Tamales
Tapioca pudding=tapioca|Pudín de tapioca
Tater tots|Bolitas de papa
Toast|Pan tostado
Tofu|Tofu
~Tomato|Tomate=jitomate
Tomato sauce|Salsa de tomate
Tomato soup|Sopa de tomate
Tortilla chips|Totopos
Trail mix|Mezcla de nueces y frutas secas
~Tuna|Atún
Tuna salad|Ensalada de atún
Tuna sandwich|Sándwich de atún
~Turkey|Pavo
Turkey sandwich|Sándwich de pavo
~Vanilla|Vainilla
Vanilla ice cream|Helado de vainilla
Vegetable soup|Sopa de verduras
Vegetables|Verduras
Veggie burger|Hamburguesa vegetariana
Waffles|Waffles
~Walnuts|Nueces
~Almonds|Almendras
~Almond butter|Crema de almendra
~Cashews|Nueces de la India
~Watermelon|Sandía
Wheat bread=whole wheat bread|Pan integral
White bread|Pan blanco
White rice|Arroz blanco
Wrap|Wrap
Yogurt|Yogur=yogurt
Zucchini|Calabacín
`;

const DRINKS = `
Almond milk|Leche de almendra
Apple cider|Sidra de manzana
Apple juice|Jugo de manzana
Beer|Cerveza
Black coffee|Café negro
Buttermilk|Suero de leche
Cappuccino|Capuchino
Chamomile tea|Té de manzanilla
Chocolate milk|Leche con chocolate
Club soda|Agua mineral con gas
Coconut milk|Leche de coco
Coconut water|Agua de coco
~Coffee|Café
Coffee creamer=creamer|Crema para café
Coffee with milk|Café con leche
Cranberry juice|Jugo de arándano
Decaf coffee=decaf|Café descafeinado
Diet soda=diet cola|Refresco de dieta
Drinkable yogurt=yogurt drink|Yogur para beber
Eggnog|Rompope
Electrolyte drink|Bebida con electrolitos
Energy drink|Bebida energética
Fruit punch|Ponche de frutas
Fruit juice|Jugo de frutas
Ginger ale|Ginger ale
Grape juice|Jugo de uva
Grapefruit juice|Jugo de toronja
~Green tea|Té verde
Half and half|Mitad leche y mitad crema
Herbal tea|Té de hierbas
Horchata|Horchata
Hot chocolate=hot cocoa|Chocolate caliente
Hot tea|Té caliente
Ice water|Agua con hielo
Iced coffee|Café helado
Iced tea|Té helado
Juice|Jugo
Juice box|Jugo en cajita
Kefir|Kéfir
Kombucha|Kombucha
Latte|Latte
~Lemonade|Limonada
Low-fat milk=2% milk=1% milk=reduced fat milk|Leche baja en grasa
Meal replacement shake|Batido sustituto de comida
~Milk|Leche
Milkshake|Malteada
Mineral water|Agua mineral
Nutrition shake=nutritional shake=nutrition drink|Batido nutritivo
Oat milk|Leche de avena
Orange juice|Jugo de naranja
Orange soda|Refresco de naranja
Pineapple juice|Jugo de piña
Prune juice|Jugo de ciruela pasa
Protein shake=protein drink|Batido de proteína
Root beer|Cerveza de raíz
Seltzer|Agua con gas
Skim milk=fat free milk=nonfat milk|Leche descremada
Smoothie|Licuado
Soda=cola=soft drink|Refresco=gaseosa
Soy milk=soymilk|Leche de soya
Sparkling water|Agua con gas de sabor
Sports drink|Bebida deportiva
Sweet tea|Té dulce
Tea|Té
Thickened water|Agua espesada
Tomato juice|Jugo de tomate
Vegetable juice|Jugo de verduras
Water|Agua
Whole milk|Leche entera
Wine|Vino
`;

const named = (lines: string, item: FoodName["item"], spanish: boolean): FoodName[] =>
  lines
    .trim()
    .split("\n")
    .map((line) => {
      const [en, es] = line
        .replace(/^~/, "")
        .split("|")
        .map((names) => names.split("=")) as [[string, ...string[]], [string, ...string[]]];
      const name = (spanish ? es : en)[0];
      return {
        name,
        item,
        said: [...en, ...es].filter((one) => one !== name),
        ...(line.startsWith("~") && { flavor: true as const }),
      };
    });

/** The names in the app's language; a front is matched by both, whatever its own. */
export const foodList = (spanish: boolean): FoodName[] => [
  ...named(FOODS, "food", spanish),
  ...named(DRINKS, "drink", spanish),
];
