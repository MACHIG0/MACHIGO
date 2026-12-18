-- Gift cards: catálogo base (oculto hasta que el administrador ponga su costo) con imágenes de cada marca.
alter table public.gc_products drop constraint gc_products_price_or_cost;
alter table public.gc_products add constraint gc_products_price_or_cost check (not active or price is not null or cost is not null);
insert into public.gc_products (brand, label, region, cost, price, week_limit, color, sort, active, image_url)
select b, l, 'USA', null, null, 50, c, s, false, 'https://machig0.github.io/MACHIGO/app/img/gc/' || f || '.jpg'
from (values
 ('Netflix','$25','#e50914',10,'netflix'),('Netflix','$50','#e50914',11,'netflix'),
 ('PlayStation','$10','#0070d1',20,'playstation'),('PlayStation','$25','#0070d1',21,'playstation'),('PlayStation','$50','#0070d1',22,'playstation'),
 ('Xbox','$15','#107c10',30,'xbox'),('Xbox','$25','#107c10',31,'xbox'),('Xbox','$50','#107c10',32,'xbox'),
 ('Steam','$20','#1b2838',40,'steam'),('Steam','$50','#1b2838',41,'steam'),
 ('Free Fire','520 diamantes','#f97316',50,'freefire'),('Free Fire','1060 diamantes','#f97316',51,'freefire'),
 ('Roblox','$10','#e2231a',60,'roblox'),('Roblox','$25','#e2231a',61,'roblox'),
 ('Spotify','$10','#1db954',70,'spotify'),('Spotify','$30','#1db954',71,'spotify'),
 ('Amazon','$10','#232f3e',80,'amazon'),('Amazon','$25','#232f3e',81,'amazon'),('Amazon','$50','#232f3e',82,'amazon'),
 ('Google Play','$10','#34a853',90,'googleplay'),('Google Play','$25','#34a853',91,'googleplay'),('Google Play','$50','#34a853',92,'googleplay'),
 ('Apple','$10','#1d1d1f',100,'apple'),('Apple','$25','#1d1d1f',101,'apple'),('Apple','$50','#1d1d1f',102,'apple')
) v(b,l,c,s,f);
