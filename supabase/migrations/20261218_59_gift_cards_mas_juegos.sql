-- Gift cards: más juegos y montos desde $5 (ocultas hasta que el administrador ponga su costo).
insert into public.gc_products (brand, label, region, cost, price, week_limit, color, sort, active, image_url)
select b, l, 'USA', null, null, 50, c, s, false, 'https://machig0.github.io/MACHIGO/app/img/gc/' || f || '.jpg'
from (values
 ('Steam','$5','#1b2838',38,'steam'),('Steam','$10','#1b2838',39,'steam'),
 ('Xbox','$5','#107c10',28,'xbox'),('Xbox','$10','#107c10',29,'xbox'),
 ('Google Play','$5','#34a853',89,'googleplay'),('Amazon','$5','#232f3e',79,'amazon'),
 ('Free Fire','100 diamantes','#f97316',48,'freefire'),('Free Fire','310 diamantes','#f97316',49,'freefire'),
 ('Call of Duty Mobile','80 CP','#1f2937',110,'codm'),('Call of Duty Mobile','420 CP','#1f2937',111,'codm'),('Call of Duty Mobile','880 CP','#1f2937',112,'codm'),
 ('EA SPORTS FC Mobile (FIFA)','100 FC Points','#0f766e',120,'eafc'),('EA SPORTS FC Mobile (FIFA)','520 FC Points','#0f766e',121,'eafc'),('EA SPORTS FC Mobile (FIFA)','1070 FC Points','#0f766e',122,'eafc'),
 ('PUBG Mobile','60 UC','#ca8a04',130,'pubg'),('PUBG Mobile','325 UC','#ca8a04',131,'pubg'),('PUBG Mobile','660 UC','#ca8a04',132,'pubg'),
 ('Fortnite','1000 V-Bucks','#7c3aed',140,'fortnite'),('Fortnite','2800 V-Bucks','#7c3aed',141,'fortnite'),
 ('Mobile Legends','86 diamantes','#1d4ed8',150,'mlbb'),('Mobile Legends','172 diamantes','#1d4ed8',151,'mlbb')
) v(b,l,c,s,f);
