# VillaGo · base de datos (Supabase)

VillaGo usa **su propio proyecto de Supabase**, separado de MachiGo:

- Proyecto: `kposovkcvszltfhnwkrh` ("VillaGo")
- URL: https://kposovkcvszltfhnwkrh.supabase.co
- App: https://machig0.github.io/MACHIGO/villago/

El esquema es el mismo de MachiGo (`supabase/migrations/`, las 29 migraciones tal como se aplicaron),
con estos cambios de texto y datos al copiarlo:

- MachiGo → VillaGo, MachiPuntos → VillaPuntos, Machiques → Villa del Rosario
- Cupones de ejemplo: `VILLA50` (50 % primer viaje) y `VILLA10`
- Zona de moto: Villa del Rosario (10.3225, -72.316), radio 4 km
- Sin negocios ni lugares de ejemplo; Telegram/WhatsApp de atención vacíos; anuncio apagado

`functions/push/` es la función de notificaciones de VillaGo (desplegada con `verify_jwt` desactivado;
se protege con la clave `hook_secret` de la tabla `push_config`).

Si en el futuro cambias la base de MachiGo y quieres lo mismo en VillaGo, aplica la migración
también en este proyecto.
