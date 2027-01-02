import type { FoodName } from "@caretook/data/domain";

// Plain names of everyday foods and drinks, ours, with no numbers: what the food and drink form suggests and a scanned
// front is matched to. Loaded only there (`useFoodList`), never with the app's first screen.
// A line each: English | Spanish. "=": other words for it, matched, and offered only to who
// types one. "~": as often a flavor.

const FOODS = `
Apple sauce=applesauce|Puré de manzana=compota de manzana
~Apple|Manzana
~Apricot|Chabacano=albaricoque=damasco
Avocado|Aguacate
Bacon|Tocino
Bagel|Bagel
Baked beans|Frijoles horneados
Baked potato|Papa al horno
~Banana|Banana=plátano=guineo=banano
Banana bread|Pan de plátano
~Barbecue sauce=BBQ sauce|Salsa barbacoa
Beans|Frijoles=habichuelas
~Beef|Carne de res
Beef jerky|Carne seca
Beef stew|Estofado de res=guiso de res=carne guisada
Biscuit|Bísquet
Black beans|Frijoles negros=habichuelas negras
~Blackberries|Zarzamoras=moras
~Blueberries|Arándanos azules=arándanos=moras azules
Blueberry muffin|Muffin de arándanos azules=muffin de arándanos=panquecito de arándanos=mantecada de arándanos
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
Cabbage|Repollo=col
Cake|Pastel=bizcocho=queque
Candy|Dulces
Candy bar|Barra de chocolate rellena=barra de dulce=barra de caramelo
Canned fruit=fruit cocktail|Fruta en lata=coctel de frutas
Cantaloupe|Melón cantaloupe=melón chino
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
~Cheesecake|Pastel de queso=pay de queso=tarta de queso
~Cherries|Cerezas
~Chicken|Pollo
Chicken and rice|Pollo con arroz=arroz con pollo
Chicken breast|Pechuga de pollo
Chicken broth|Caldo de pollo=consomé de pollo
Chicken noodle soup|Sopa de pollo con fideos=sopa de fideos con pollo
Chicken nuggets|Nuggets de pollo
Chicken pot pie=pot pie|Pastel de pollo
Chicken salad|Ensalada de pollo
Chicken soup|Sopa de pollo
Chicken tenders=chicken strips|Tiras de pollo
Chickpeas=garbanzo beans|Garbanzos
Chili|Chile con carne
Chips|Chips=frituras
~Chocolate|Chocolate
Chocolate bar|Barra de chocolate
Chocolate cake|Pastel de chocolate
~Chocolate chip cookies|Galletas con chispas de chocolate
Chocolate pudding|Pudín de chocolate
~Cinnamon|Canela
Cinnamon roll|Rollo de canela
Clam chowder|Sopa de almejas=crema de almejas
~Coconut|Coco
Coffee cake|Pastel para el café
Coleslaw|Ensalada de repollo=ensalada de col
Cookies|Galletas dulces=galletas=galletitas
Corn|Elote=maíz=mazorca=choclo
Corn chips|Frituras de maíz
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
Cupcake|Cupcake=panquecito=quequito
Custard|Natilla
Dates|Dátiles
Deli turkey=sliced turkey|Pavo en rebanadas
Donut=doughnut|Dona
Dried fruit|Fruta seca
Dumplings|Dumplings=empanaditas chinas=empanaditas al vapor
Edamame|Edamame
Egg noodles|Fideos de huevo
Egg roll|Rollo primavera
Egg salad|Ensalada de huevo
~Eggs|Huevos
Enchiladas|Enchiladas
English muffin|Panecillo inglés=muffin inglés
~Fish|Pescado
Fish sticks|Palitos de pescado=deditos de pescado
Flan|Flan
Flour tortillas|Tortillas de harina
French fries=fries|Papas fritas=papas a la francesa
French toast|Pan francés=tostadas francesas
Fried chicken|Pollo frito
Fried eggs|Huevos fritos
Fried rice|Arroz frito
Frozen dinner=TV dinner|Cena congelada
Frozen yogurt|Yogur helado=yogurt helado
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
Granola bar|Barra de granola=barrita de granola
~Grapefruit|Toronja=pomelo
~Grapes|Uvas
Gravy|Gravy=salsa gravy
Greek yogurt|Yogur griego=yogurt griego
Green beans|Ejotes=judías verdes=habichuelas tiernas=habichuelas verdes=vainitas
Grilled cheese|Sándwich de queso a la plancha
Grits|Sémola de maíz
Guacamole|Guacamole
Gummies=gummy bears|Gomitas
~Ham|Jamón
Ham sandwich|Sándwich de jamón
Hamburger=burger|Hamburguesa
Hard-boiled egg=hard boiled eggs|Huevo duro=huevo cocido=huevo hervido
Hash browns|Papas hash brown
~Honey|Miel
Hot dog|Hot dog=perro caliente
Hummus|Hummus
Ice cream|Helado=mantecado
Ice cream bar|Paleta de helado=barra de helado
Ice cream sandwich|Sándwich de helado
Instant noodles=ramen|Fideos instantáneos=sopa instantánea
Jam=jelly=fruit spread|Mermelada=jalea
Ketchup|Cátsup
Kiwi|Kiwi
Lasagna|Lasaña
~Lemon|Limón amarillo
Lentil soup|Sopa de lentejas
Lentils|Lentejas
Lettuce|Lechuga
~Lime|Limón=limón verde=lima
Macaroni and cheese=mac and cheese=mac & cheese|Macarrones con queso
~Mango|Mango
~Maple syrup=maple|Miel de maple=jarabe de maple=sirope de maple=jarabe de arce
Marshmallows|Malvaviscos
Mashed potatoes|Puré de papa=papa majada
Mayonnaise=mayo|Mayonesa
Meatballs|Albóndigas
Meatloaf|Pastel de carne
Melon|Melón=melón verde
Mixed nuts|Nueces mixtas
Mixed vegetables|Verduras mixtas=vegetales mixtos
~Mozzarella cheese=mozzarella|Queso mozzarella
Muffin|Muffin=mantecada
~Mushrooms|Champiñones=hongos=setas
~Mustard|Mostaza
Nachos|Nachos
Noodles|Fideos
Nutrition bar=meal bar|Barra nutritiva
~Oats|Avena en hojuelas
Oatmeal|Avena
Oatmeal cookies|Galletas de avena
~Olives|Aceitunas
Omelet|Omelet=omelette=tortilla de huevo
~Onion|Cebolla
Onion rings|Aros de cebolla
~Orange|Naranja
Pancakes|Panqueques=hotcakes=hot cakes
Papaya|Papaya=fruta bomba=lechosa
~Parmesan cheese=parmesan|Queso parmesano
Pasta|Pasta
Pasta salad|Ensalada de pasta
Pasta sauce=marinara|Salsa para pasta
Peaches and cream|Duraznos con crema
~Peach|Durazno=melocotón
~Peanut butter|Crema de cacahuate=mantequilla de maní=mantequilla de cacahuate=crema de maní
Peanut butter and jelly=pb&j|Sándwich de crema de cacahuate y mermelada=sándwich de mantequilla de maní y jalea
Peanut butter crackers|Galletas con crema de cacahuate=galletas con mantequilla de maní
~Peanuts|Cacahuates=maní=cacahuetes
~Pear|Pera
Peas|Chícharos=guisantes=arvejas=petit pois
~Pecans|Nueces pecanas=nuez pecana=pecanas
~Peppers|Pimientos=pimiento morrón=chile dulce
Pickles|Pepinillos
Pie|Pay=tarta
~Pineapple|Piña
Pinto beans|Frijoles pintos
~Pistachios|Pistaches=pistachos
Pita bread=pita|Pan pita
Pizza|Pizza
Plantains|Plátano macho=plátano maduro=plátano verde
Plum|Ciruela
~Popcorn|Palomitas=palomitas de maíz
Popsicle=ice pop|Paleta de hielo
~Pork|Carne de cerdo=cerdo=puerco=carne de puerco
Pork chop|Chuleta de cerdo=chuleta de puerco
Pot roast|Asado de res en olla=carne asada en olla
Potato|Papa
Potato chips|Papitas=papas de bolsa=hojuelas de papa=chips de papa
Potato salad|Ensalada de papa
Potato soup|Sopa de papa
Pretzels|Pretzels
Protein bar|Barra de proteína
Protein powder|Proteína en polvo
Prunes|Ciruelas pasas
Pudding|Pudín
~Pumpkin|Calabaza=auyama=ayote=zapallo
Pumpkin pie|Pay de calabaza=pastel de calabaza
Quesadilla|Quesadilla
Quiche|Quiche
Quinoa|Quinoa
~Raisins|Pasas=uvas pasas
~Ranch dressing=ranch|Aderezo ranch
~Raspberries|Frambuesas
Ravioli|Ravioles
Red beans and rice|Frijoles rojos con arroz=arroz con frijoles=arroz con habichuelas=habichuelas con arroz
Refried beans|Frijoles refritos
Rice|Arroz
Rice cakes|Tortitas de arroz inflado=galletas de arroz
Rice cereal|Cereal de arroz
Rice pudding|Arroz con leche
Roast beef|Rosbif
Roast chicken=rotisserie chicken|Pollo asado=pollo rostizado
Rolls=dinner rolls|Panecillos
Salad|Ensalada
Salad dressing|Aderezo para ensalada
~Salmon|Salmón
~Salsa|Salsa
Saltines=saltine crackers|Galletas saltinas=galletas de soda
Sandwich|Sándwich=emparedado
~Sausage|Salchicha
Scrambled eggs|Huevos revueltos=revoltillo
~Sesame seeds=sesame|Ajonjolí=sésamo
Sherbet|Sherbet=sorbete cremoso
Shredded wheat|Cereal de trigo desmenuzado=trigo desmenuzado
~Shrimp|Camarones=camarón
Snack mix|Mezcla de botanas
Sorbet|Sorbete=nieve
Soup|Sopa
~Sour cream|Crema agria
Spaghetti|Espagueti
Spaghetti and meatballs|Espagueti con albóndigas
~Spinach|Espinacas
Squash|Calabaza de invierno
Steak|Bistec
Stir fry|Salteado
~Strawberries|Fresas
Stuffing|Relleno de pan
Sunflower seeds|Semillas de girasol
Sushi|Sushi
~Sweet potato|Camote=batata=boniato
Sweet potato fries|Papas fritas de camote=camote frito=batatas fritas
Swiss cheese|Queso suizo
Tacos|Tacos
Tamales|Tamales
Tapioca pudding=tapioca|Pudín de tapioca
Tater tots|Bolitas de papa
Toast|Pan tostado
Tofu|Tofu
~Tomato|Tomate=jitomate
Tomato sauce|Salsa de tomate
Tomato soup|Sopa de tomate=crema de tomate
Tortilla chips|Totopos=totopos de maíz=chips de tortilla
Trail mix|Mezcla de nueces y frutas secas
~Tuna|Atún
Tuna salad|Ensalada de atún
Tuna sandwich|Sándwich de atún
~Turkey|Pavo
Turkey sandwich|Sándwich de pavo
~Vanilla|Vainilla
Vanilla ice cream|Helado de vainilla
Vegetable soup|Sopa de verduras=sopa de vegetales
Vegetables|Verduras=vegetales
Veggie burger|Hamburguesa vegetariana
Waffles|Waffles=wafles=gofres
~Walnuts|Nueces de Castilla=nuez de Castilla=nueces de nogal=nuez de nogal=nueces
~Almonds|Almendras
~Almond butter|Crema de almendra=mantequilla de almendra
~Cashews|Nueces de la India=nuez de la India=anacardos=marañones=marañón
~Watermelon|Sandía=melón de agua
Wheat bread=whole wheat bread|Pan integral
White bread|Pan blanco
White rice|Arroz blanco
Wrap|Wrap
Yogurt|Yogur=yogurt
Zucchini|Calabacita=calabacín
`;

const DRINKS = `
Almond milk|Leche de almendra=bebida de almendra
Apple cider|Sidra de manzana sin alcohol=sidra de manzana
Apple juice|Jugo de manzana
Beer|Cerveza
Black coffee|Café negro
Buttermilk|Suero de leche
Cappuccino|Capuchino
Chamomile tea|Té de manzanilla
Chocolate milk|Leche con chocolate=leche de chocolate=leche chocolatada
Club soda|Club soda=agua de soda
Coconut milk|Leche de coco
Coconut water|Agua de coco
~Coffee|Café
Coffee creamer=creamer|Crema para café
Coffee with milk|Café con leche
Cranberry juice|Jugo de arándano rojo=jugo de arándano
Decaf coffee=decaf|Café descafeinado
Diet soda=diet cola|Refresco de dieta=refresco light=soda de dieta=gaseosa de dieta
Drinkable yogurt=yogurt drink|Yogur para beber=yogurt para beber=yogur bebible=yogurt bebible
Eggnog|Rompope=ponche de huevo
Electrolyte drink|Bebida con electrolitos=bebida de electrolitos=suero oral
Energy drink|Bebida energética=bebida energizante
Fruit punch|Ponche de frutas
Fruit juice|Jugo de frutas
Ginger ale|Ginger ale
Grape juice|Jugo de uva
Grapefruit juice|Jugo de toronja
~Green tea|Té verde
Half and half|Mitad leche y mitad crema=mitad y mitad
Herbal tea|Té de hierbas
Horchata|Horchata
Hot chocolate=hot cocoa|Chocolate caliente
Hot tea|Té caliente
Ice water|Agua con hielo
Iced coffee|Café helado=café frío=café con hielo
Iced tea|Té helado=té frío
Juice|Jugo
Juice box|Jugo en cajita
Kefir|Kéfir
Kombucha|Kombucha
Latte|Latte
~Lemonade|Limonada
Low-fat milk=2% milk=1% milk=reduced fat milk|Leche baja en grasa=leche semidescremada
Meal replacement shake|Batido sustituto de comida
~Milk|Leche
Milkshake|Malteada=batido de leche=batida
Mineral water|Agua mineral
Nutrition shake=nutritional shake=nutrition drink|Batido nutritivo=batido nutricional=malteada nutricional
Oat milk|Leche de avena=bebida de avena
Orange juice|Jugo de naranja=jugo de china
Orange soda|Refresco de naranja
Pineapple juice|Jugo de piña
Prune juice|Jugo de ciruela pasa=jugo de ciruela
Protein shake=protein drink|Batido de proteína=malteada de proteína=licuado de proteína
Root beer|Root beer=cerveza de raíz=zarzaparrilla
Seltzer|Agua seltzer=agua de Seltz
Skim milk=fat free milk=nonfat milk|Leche descremada=leche desnatada=leche sin grasa
Smoothie|Licuado
Soda=cola=soft drink|Refresco=gaseosa
Soy milk=soymilk|Leche de soya=leche de soja=bebida de soya
Sparkling water|Agua con gas=agua mineral con gas=agua gasificada=agua carbonatada
Sports drink|Bebida deportiva
Sweet tea|Té dulce
Tea|Té
Thickened water|Agua espesada=agua con espesante
Tomato juice|Jugo de tomate
Vegetable juice|Jugo de verduras=jugo de vegetales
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
      const [name, ...also] = spanish ? es : en;
      return {
        name,
        item,
        said: [...en, ...es].filter((one) => one !== name),
        ...(also.length && { also }),
        ...(line.startsWith("~") && { flavor: true as const }),
      };
    });

/** The names in the app's language; a front is matched by both, whatever its own. */
export const foodList = (spanish: boolean): FoodName[] => [
  ...named(FOODS, "food", spanish),
  ...named(DRINKS, "drink", spanish),
];
